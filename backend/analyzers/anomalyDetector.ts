import type { AnomalyFinding, ClassifiedLogRecord, ErrorGroup, TimelineBucket } from '../types.ts';

interface IsolationTreeNode {
  isExternal: boolean;
  size: number;
  splitFeature?: number;
  splitValue?: number;
  left?: IsolationTreeNode;
  right?: IsolationTreeNode;
}

// Deterministic mulberry32 PRNG so Isolation Forest results are reproducible
function createRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function harmonicC(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  return 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n;
}

function buildIsolationTree(
  points: number[][],
  depth: number,
  maxDepth: number,
  rng: () => number
): IsolationTreeNode {
  if (depth >= maxDepth || points.length <= 1) {
    return { isExternal: true, size: points.length };
  }

  const numFeatures = points[0].length;
  // Try candidate features in shuffled order to find one with spread
  const features = Array.from({ length: numFeatures }, (_, i) => i);
  for (let i = features.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [features[i], features[j]] = [features[j], features[i]];
  }

  for (const feat of features) {
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const p of points) {
      if (p[feat] < minVal) minVal = p[feat];
      if (p[feat] > maxVal) maxVal = p[feat];
    }
    if (maxVal > minVal) {
      const splitVal = minVal + rng() * (maxVal - minVal);
      const leftPts: number[][] = [];
      const rightPts: number[][] = [];
      for (const p of points) {
        if (p[feat] < splitVal) leftPts.push(p);
        else rightPts.push(p);
      }
      return {
        isExternal: false,
        size: points.length,
        splitFeature: feat,
        splitValue: splitVal,
        left: buildIsolationTree(leftPts, depth + 1, maxDepth, rng),
        right: buildIsolationTree(rightPts, depth + 1, maxDepth, rng),
      };
    }
  }

  return { isExternal: true, size: points.length };
}

function pathLength(point: number[], node: IsolationTreeNode, currentDepth: number): number {
  if (node.isExternal || node.splitFeature === undefined || node.splitValue === undefined) {
    return currentDepth + harmonicC(node.size);
  }
  if (point[node.splitFeature] < node.splitValue) {
    return pathLength(point, node.left!, currentDepth + 1);
  }
  return pathLength(point, node.right!, currentDepth + 1);
}

function severityScore(sev: ClassifiedLogRecord['severity']): number {
  switch (sev) {
    case 'Critical':
      return 4;
    case 'High':
      return 3;
    case 'Medium':
      return 2;
    case 'Low':
      return 1;
    default:
      return 0;
  }
}

export function detectAnomalies(
  records: ClassifiedLogRecord[],
  idfMap: Map<string, number>,
  timeline: TimelineBucket[],
  errorGroups: ErrorGroup[]
): AnomalyFinding[] {
  const findings: AnomalyFinding[] = [];
  const DISCLAIMER =
    'Suspicious pattern flagged by exploratory anomaly detection (not a confirmed error or verified root cause; manual inspection required).';

  // 1. Isolation Forest over log record feature vectors when sufficient data exists
  if (records.length >= 12) {
    const componentFreq = new Map<string, number>();
    for (const r of records) {
      componentFreq.set(r.component, (componentFreq.get(r.component) || 0) + 1);
    }

    const featureMatrix: number[][] = records.map((rec, idx) => {
      const tokens = rec.normalizedSignature
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 2);
      let avgIdf = 1;
      if (tokens.length > 0) {
        const sum = tokens.reduce((acc, t) => acc + (idfMap.get(t) || 1), 0);
        avgIdf = sum / tokens.length;
      }

      const compCount = componentFreq.get(rec.component) || 1;
      const compRarity = records.length / compCount;

      let deltaSec = 0;
      if (idx > 0 && rec.timestampMs !== null && records[idx - 1].timestampMs !== null) {
        deltaSec = Math.log1p(Math.max(0, (rec.timestampMs - records[idx - 1].timestampMs!) / 1000));
      }

      const msgLen = Math.log1p(rec.rawLine.length + (rec.stackTrace?.length || 0));

      return [
        severityScore(rec.severity),
        avgIdf,
        compRarity,
        deltaSec,
        msgLen,
      ];
    });

    const numTrees = 100;
    const sampleSize = Math.min(256, records.length);
    const maxDepth = Math.ceil(Math.log2(sampleSize));
    const rng = createRng(20261126);
    const trees: IsolationTreeNode[] = [];

    for (let t = 0; t < numTrees; t += 1) {
      const subsample: number[][] = [];
      for (let s = 0; s < sampleSize; s += 1) {
        const pick = Math.floor(rng() * featureMatrix.length);
        subsample.push(featureMatrix[pick]);
      }
      trees.push(buildIsolationTree(subsample, 0, maxDepth, rng));
    }

    const cNorm = harmonicC(sampleSize);
    const scored: Array<{ idx: number; score: number }> = [];

    for (let i = 0; i < featureMatrix.length; i += 1) {
      let avgPath = 0;
      for (const tree of trees) {
        avgPath += pathLength(featureMatrix[i], tree, 0);
      }
      avgPath /= numTrees;
      const score = cNorm > 0 ? Math.pow(2, -avgPath / cNorm) : 0.5;
      records[i].anomalyScore = Number(score.toFixed(3));
      if (score >= 0.63) {
        scored.push({ idx: i, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const topOutliers = scored.slice(0, 6);

    for (const item of topOutliers) {
      const rec = records[item.idx];
      rec.isAnomaly = true;
      findings.push({
        anomalyId: `ANM-${String(findings.length + 1).padStart(3, '0')}`,
        type: 'Record Outlier',
        timestamp: rec.timestampIso,
        component: rec.component,
        score: Number(item.score.toFixed(3)),
        description: `Isolation Forest flagged an unusual ${rec.severity.toLowerCase()} record in "${rec.component}" (line ${rec.lineNumber}${rec.pageNumber ? `, page ${rec.pageNumber}` : ''}): "${rec.message.slice(0, 110)}${rec.message.length > 110 ? '...' : ''}"`,
        evidenceLineNumbers: [rec.lineNumber],
        disclaimer: DISCLAIMER,
      });
    }

    // Propagate anomaly flag to errorGroups if any member record was flagged
    for (const grp of errorGroups) {
      const hasAnomalyMember = records.some((r) => r.groupId === grp.groupId && r.isAnomaly);
      if (hasAnomalyMember) {
        grp.status = 'Anomaly Flagged';
      }
    }
  }

  // 2. Time-window Frequency Spike detection across timeline buckets
  if (timeline.length >= 4) {
    const errorCounts = timeline.map((b) => b.errorCount + b.warningCount);
    const mean = errorCounts.reduce((a, b) => a + b, 0) / errorCounts.length;
    const variance =
      errorCounts.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / errorCounts.length;
    const stdDev = Math.sqrt(variance);

    timeline.forEach((bucket) => {
      const issueCount = bucket.errorCount + bucket.warningCount;
      if (issueCount >= 3 && issueCount > mean + Math.max(1.5 * stdDev, 2)) {
        bucket.isSpike = true;
        findings.push({
          anomalyId: `ANM-${String(findings.length + 1).padStart(3, '0')}`,
          type: 'Frequency Spike',
          timestamp: bucket.bucketIso,
          component: 'multiple',
          score: Number(Math.min(0.99, 0.65 + (issueCount - mean) / (stdDev * 4 + 1)).toFixed(3)),
          description: `Unusual spike of ${issueCount} error/warning event(s) during ${bucket.bucketLabel} (baseline average: ${mean.toFixed(1)} per interval).`,
          evidenceLineNumbers: [],
          disclaimer: DISCLAIMER,
        });
      }
    });
  }

  // 3. Component Burst detection
  const compErrorCounts = new Map<string, number[]>();
  for (const r of records) {
    if (r.kind === 'error') {
      const arr = compErrorCounts.get(r.component) || [];
      arr.push(r.lineNumber);
      compErrorCounts.set(r.component, arr);
    }
  }
  const totalErrors = records.filter((r) => r.kind === 'error').length;
  if (totalErrors >= 5 && compErrorCounts.size >= 2) {
    for (const [comp, lines] of compErrorCounts.entries()) {
      const share = lines.length / totalErrors;
      if (share >= 0.7 && lines.length >= 4) {
        findings.push({
          anomalyId: `ANM-${String(findings.length + 1).padStart(3, '0')}`,
          type: 'Component Burst',
          timestamp: null,
          component: comp,
          score: Number((0.6 + share * 0.3).toFixed(3)),
          description: `High concentration of failures in "${comp}": ${lines.length} of ${totalErrors} total errors (${Math.round(share * 100)}%) originated from this component.`,
          evidenceLineNumbers: lines.slice(0, 8),
          disclaimer: DISCLAIMER,
        });
      }
    }
  }

  return findings;
}
