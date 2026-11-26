import type {
  CandidateIncident,
  ClassifiedLogRecord,
  ErrorCategory,
  LogSeverity,
} from '../types.ts';

function severityWeight(sev: LogSeverity): number {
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

export function correlateIncidents(records: ClassifiedLogRecord[]): CandidateIncident[] {
  const issueRecords = records.filter((r) => r.kind === 'error' || r.kind === 'warning');
  if (issueRecords.length === 0) {
    return [];
  }

  const PROXIMITY_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
  const incidents: ClassifiedLogRecord[][] = [];

  // 1. Group by shared requestId/traceId first if present, else by time proximity + component/line proximity
  const sorted = [...issueRecords].sort((a, b) => {
    if (a.timestampMs !== null && b.timestampMs !== null) {
      return a.timestampMs - b.timestampMs;
    }
    return a.lineNumber - b.lineNumber;
  });

  for (const rec of sorted) {
    let matchedBucket: ClassifiedLogRecord[] | null = null;

    for (let i = incidents.length - 1; i >= 0; i -= 1) {
      const bucket = incidents[i];
      const last = bucket[bucket.length - 1];

      const sharesRequestId =
        Boolean(rec.requestId) &&
        bucket.some((b) => b.requestId && b.requestId === rec.requestId);

      const sharesGroup =
        Boolean(rec.groupId) &&
        bucket.some((b) => b.groupId && b.groupId === rec.groupId);

      const sharesComponent =
        rec.component !== 'general' &&
        bucket.some((b) => b.component === rec.component);

      const withinTime =
        rec.timestampMs !== null &&
        last.timestampMs !== null &&
        Math.abs(rec.timestampMs - last.timestampMs) <= PROXIMITY_WINDOW_MS;

      const withinLineProximity =
        (rec.timestampMs === null || last.timestampMs === null) &&
        Math.abs(rec.lineNumber - last.lineNumber) <= 15;

      if (
        sharesRequestId ||
        (withinTime && (sharesComponent || sharesGroup || Math.abs(rec.timestampMs! - last.timestampMs!) <= 60_000)) ||
        (withinLineProximity && (sharesComponent || sharesGroup))
      ) {
        matchedBucket = bucket;
        break;
      }
    }

    if (matchedBucket) {
      matchedBucket.push(rec);
    } else {
      incidents.push([rec]);
    }
  }

  // Only promote multi-record clusters OR single critical events as candidate incidents
  const meaningful = incidents.filter(
    (bucket) => bucket.length >= 2 || bucket.some((r) => r.severity === 'Critical')
  );

  return meaningful.map((bucket, idx) => {
    const incidentId = `INC-${String(idx + 1).padStart(3, '0')}`;
    const timed = bucket.filter((r) => r.timestampIso !== null);
    const startTime = timed.length > 0 ? timed[0].timestampIso : null;
    const endTime = timed.length > 0 ? timed[timed.length - 1].timestampIso : null;

    const compCounts = new Map<string, number>();
    const catSet = new Set<ErrorCategory>();
    const reqIds = new Set<string>();
    let highestSev: LogSeverity = bucket[0].severity;

    for (const r of bucket) {
      compCounts.set(r.component, (compCounts.get(r.component) || 0) + 1);
      if (r.category) catSet.add(r.category);
      if (r.requestId) reqIds.add(r.requestId);
      if (severityWeight(r.severity) > severityWeight(highestSev)) {
        highestSev = r.severity;
      }
    }

    const mainComponent =
      Array.from(compCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'general';
    const categories = Array.from(catSet);
    const sharedIdentifiers = Array.from(reqIds);

    const evidence = bucket
      .slice(0, 5)
      .map(
        (r) =>
          `Line ${r.lineNumber}${r.pageNumber ? ` (Page ${r.pageNumber})` : ''} [${r.component}] ${r.message.slice(0, 120)}`
      );

    const correlationBasis: string[] = [];
    if (sharedIdentifiers.length > 0) {
      correlationBasis.push(`shared request/trace identifier (${sharedIdentifiers.slice(0, 3).join(', ')})`);
    }
    if (startTime && endTime) {
      correlationBasis.push(`temporal proximity (${startTime} to ${endTime})`);
    } else {
      correlationBasis.push('adjacent log line sequence');
    }
    if (compCounts.size === 1) {
      correlationBasis.push(`common component "${mainComponent}"`);
    }

    const title =
      categories.length === 1
        ? `${categories[0]} in ${mainComponent}`
        : `${mainComponent} multi-event cluster (${categories.slice(0, 2).join(' & ') || 'Warnings/Errors'})`;

    const possibleExplanation = `Grouped ${bucket.length} related log event(s) based on ${correlationBasis.join(', ')}. Note: temporal proximity or shared service grouping indicates a candidate incident for investigation, not proven causality between individual events.`;

    return {
      incidentId,
      title,
      startTime,
      endTime,
      relatedRecordCount: bucket.length,
      mainComponent,
      categories,
      severity: highestSev,
      sharedIdentifiers,
      evidence,
      possibleExplanation,
    };
  });
}
