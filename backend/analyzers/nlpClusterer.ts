import type { ClassifiedLogRecord, ErrorCategory, ErrorGroup, LogSeverity } from '../types.ts';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'from', 'by',
  'is', 'are', 'was', 'were', 'be', 'been', 'and', 'or', 'as', 'that', 'this',
  'it', 'num', 'ts', 'ip', 'uuid', 'hex', 'val',
]);

function tokenize(normalizedText: string): string[] {
  const cleaned = normalizedText
    .toLowerCase()
    .replace(/<[a-z]+>/g, ' ')
    .replace(/[^a-z0-9_./:-]+/g, ' ');
  return cleaned
    .split(/\s+/)
    .map((t) => t.replace(/^[:./-]+|[:./-]+$/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function severityRank(sev: LogSeverity): number {
  switch (sev) {
    case 'Critical':
      return 5;
    case 'High':
      return 4;
    case 'Medium':
      return 3;
    case 'Low':
      return 2;
    default:
      return 1;
  }
}

export interface TfidfCorpusResult {
  vectors: Map<string, number>[];
  idfMap: Map<string, number>;
}

export function buildTfIdfVectors(texts: string[]): TfidfCorpusResult {
  const tokenizedDocs = texts.map(tokenize);
  const numDocs = tokenizedDocs.length;
  const docFreq = new Map<string, number>();

  for (const tokens of tokenizedDocs) {
    const unique = new Set(tokens);
    for (const token of unique) {
      docFreq.set(token, (docFreq.get(token) || 0) + 1);
    }
  }

  const idfMap = new Map<string, number>();
  for (const [term, df] of docFreq.entries()) {
    idfMap.set(term, Math.log((numDocs + 1) / (df + 1)) + 1);
  }

  const vectors: Map<string, number>[] = tokenizedDocs.map((tokens) => {
    const tf = new Map<string, number>();
    for (const token of tokens) {
      tf.set(token, (tf.get(token) || 0) + 1);
    }
    const vec = new Map<string, number>();
    let normSq = 0;
    for (const [term, count] of tf.entries()) {
      const weight = (1 + Math.log(count)) * (idfMap.get(term) || 1);
      vec.set(term, weight);
      normSq += weight * weight;
    }
    const norm = Math.sqrt(normSq);
    if (norm > 0) {
      for (const [term, weight] of vec.entries()) {
        vec.set(term, weight / norm);
      }
    }
    return vec;
  });

  return { vectors, idfMap };
}

export function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [term, val] of smaller.entries()) {
    const other = larger.get(term);
    if (other !== undefined) {
      dot += val * other;
    }
  }
  return dot;
}

export function groupSimilarErrors(records: ClassifiedLogRecord[]): {
  errorGroups: ErrorGroup[];
  warningGroups: ErrorGroup[];
  allIssueGroups: ErrorGroup[];
  idfMap: Map<string, number>;
} {
  // Build TF-IDF across all records so anomaly detector can also reuse token IDF rarity
  const allCorpus = buildTfIdfVectors(records.map((r) => r.normalizedSignature));

  const issueIndices: number[] = [];
  records.forEach((rec, idx) => {
    if (rec.kind === 'error' || rec.kind === 'warning') {
      issueIndices.push(idx);
    }
  });

  if (issueIndices.length === 0) {
    return {
      errorGroups: [],
      warningGroups: [],
      allIssueGroups: [],
      idfMap: allCorpus.idfMap,
    };
  }

  interface ClusterAccumulator {
    memberIndices: number[];
    centroid: Map<string, number>;
    kind: 'error' | 'warning';
    category: ErrorCategory;
    exactSignatures: Set<string>;
  }

  const clusters: ClusterAccumulator[] = [];
  const SIMILARITY_THRESHOLD = 0.72;

  for (const idx of issueIndices) {
    const rec = records[idx];
    const vec = allCorpus.vectors[idx];
    const recKind = rec.kind === 'warning' ? 'warning' : 'error';
    const recCategory: ErrorCategory = rec.category || 'Unknown / Other Errors';

    let bestCluster: ClusterAccumulator | null = null;
    let bestScore = -1;

    for (const cluster of clusters) {
      if (cluster.kind !== recKind) continue;
      // Do not mix distinct error categories unless one is Unknown
      if (
        cluster.category !== recCategory &&
        cluster.category !== 'Unknown / Other Errors' &&
        recCategory !== 'Unknown / Other Errors'
      ) {
        continue;
      }

      if (cluster.exactSignatures.has(rec.normalizedSignature)) {
        bestCluster = cluster;
        bestScore = 1.0;
        break;
      }

      const sim = cosineSimilarity(vec, cluster.centroid);
      if (sim >= SIMILARITY_THRESHOLD && sim > bestScore) {
        bestScore = sim;
        bestCluster = cluster;
      }
    }

    if (bestCluster) {
      const prevCount = bestCluster.memberIndices.length;
      bestCluster.memberIndices.push(idx);
      bestCluster.exactSignatures.add(rec.normalizedSignature);
      if (
        bestCluster.category === 'Unknown / Other Errors' &&
        recCategory !== 'Unknown / Other Errors'
      ) {
        bestCluster.category = recCategory;
      }
      // Update running normalized centroid
      const updated = new Map<string, number>();
      for (const [k, v] of bestCluster.centroid.entries()) {
        updated.set(k, (v * prevCount) / (prevCount + 1));
      }
      for (const [k, v] of vec.entries()) {
        updated.set(k, (updated.get(k) || 0) + v / (prevCount + 1));
      }
      let normSq = 0;
      for (const v of updated.values()) normSq += v * v;
      const norm = Math.sqrt(normSq);
      if (norm > 0) {
        for (const [k, v] of updated.entries()) updated.set(k, v / norm);
      }
      bestCluster.centroid = updated;
    } else {
      clusters.push({
        memberIndices: [idx],
        centroid: new Map(vec),
        kind: recKind,
        category: recCategory,
        exactSignatures: new Set([rec.normalizedSignature]),
      });
    }
  }

  // Sort clusters: errors before warnings, then by highest severity, then occurrence count
  clusters.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'error' ? -1 : 1;
    const maxSevA = Math.max(...a.memberIndices.map((i) => severityRank(records[i].severity)));
    const maxSevB = Math.max(...b.memberIndices.map((i) => severityRank(records[i].severity)));
    if (maxSevB !== maxSevA) return maxSevB - maxSevA;
    return b.memberIndices.length - a.memberIndices.length;
  });

  let errorCounter = 0;
  let warningCounter = 0;

  const allIssueGroups: ErrorGroup[] = clusters.map((cluster, idx) => {
    const groupId = `grp-${String(idx + 1).padStart(3, '0')}`;
    const errorId =
      cluster.kind === 'error'
        ? `ERR-${String(++errorCounter).padStart(3, '0')}`
        : `WARN-${String(++warningCounter).padStart(3, '0')}`;
    const members = cluster.memberIndices.map((i) => records[i]);

    // Assign groupId to member records
    for (const m of members) {
      m.groupId = groupId;
    }

    // Highest severity among members
    let highestSeverity = members[0].severity;
    let repSeveritySource = members[0].severitySource;
    for (const m of members) {
      if (severityRank(m.severity) > severityRank(highestSeverity)) {
        highestSeverity = m.severity;
        repSeveritySource = m.severitySource;
      }
    }

    // Component counts
    const compCounts = new Map<string, number>();
    for (const m of members) {
      compCounts.set(m.component, (compCounts.get(m.component) || 0) + 1);
    }
    const components = Array.from(compCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);

    const timed = members
      .filter((m) => m.timestampIso !== null && m.timestampMs !== null)
      .sort((a, b) => (a.timestampMs || 0) - (b.timestampMs || 0));

    const firstTimestamp = timed.length > 0 ? timed[0].timestampIso : null;
    const lastTimestamp = timed.length > 0 ? timed[timed.length - 1].timestampIso : null;

    return {
      groupId,
      errorId,
      representativeMessage: members[0].message,
      normalizedPattern: members[0].normalizedSignature,
      severity: highestSeverity,
      severitySource: repSeveritySource,
      category: cluster.category,
      kind: cluster.kind,
      occurrenceCount: members.length,
      firstTimestamp,
      lastTimestamp,
      components,
      primaryComponent: components[0] || 'general',
      detectionReason: members[0].detectionReason,
      status: members.some((m) => m.isAnomaly)
        ? 'Anomaly Flagged'
        : highestSeverity === 'Critical' || highestSeverity === 'High'
        ? 'Active'
        : 'Investigating',
      sampleRecords: members.slice(0, 15).map((m) => ({
        recordId: m.recordId,
        lineNumber: m.lineNumber,
        pageNumber: m.pageNumber,
        rawLine: m.rawLine,
        stackTrace: m.stackTrace,
        timestampIso: m.timestampIso,
        component: m.component,
        severity: m.severity,
        severitySource: m.severitySource,
      })),
      relatedRecordIds: members.map((m) => m.recordId),
    };
  });

  const errorGroups = allIssueGroups.filter((g) => g.kind === 'error');
  const warningGroups = allIssueGroups.filter((g) => g.kind === 'warning');

  return { errorGroups, warningGroups, allIssueGroups, idfMap: allCorpus.idfMap };
}
