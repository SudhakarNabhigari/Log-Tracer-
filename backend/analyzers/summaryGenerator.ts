import type {
  AnalysisSummaryStats,
  ClassifiedLogRecord,
  ComponentStat,
  ErrorGroup,
  RootCauseHypothesis,
  TimelineBucket,
} from '../types.ts';

export function buildTimelineBuckets(records: ClassifiedLogRecord[]): TimelineBucket[] {
  const timed = records
    .filter((r) => r.timestampMs !== null && r.timestampIso !== null)
    .sort((a, b) => (a.timestampMs || 0) - (b.timestampMs || 0));

  if (timed.length === 0) {
    return [];
  }

  const minMs = timed[0].timestampMs!;
  const maxMs = timed[timed.length - 1].timestampMs!;
  const spanMs = Math.max(0, maxMs - minMs);

  // Choose adaptive bucket size so timeline stays readable (1 minute, 5 minutes, 1 hour, or 1 day)
  let bucketMs = 60_000;
  let formatMode: 'time' | 'datetime' | 'date' = 'time';

  if (spanMs > 48 * 3600_000) {
    bucketMs = 24 * 3600_000;
    formatMode = 'date';
  } else if (spanMs > 6 * 3600_000) {
    bucketMs = 3600_000;
    formatMode = 'datetime';
  } else if (spanMs > 45 * 60_000) {
    bucketMs = 5 * 60_000;
    formatMode = 'time';
  }

  const map = new Map<number, TimelineBucket>();

  for (const rec of timed) {
    const bucketKey = Math.floor(rec.timestampMs! / bucketMs) * bucketMs;
    let bucket = map.get(bucketKey);
    if (!bucket) {
      const d = new Date(bucketKey);
      let label = d.toISOString().slice(11, 16);
      if (formatMode === 'date') {
        label = d.toISOString().slice(0, 10);
      } else if (formatMode === 'datetime') {
        label = `${d.toISOString().slice(5, 10)} ${d.toISOString().slice(11, 16)}`;
      }
      bucket = {
        bucketLabel: label,
        bucketIso: d.toISOString(),
        totalCount: 0,
        errorCount: 0,
        warningCount: 0,
        criticalCount: 0,
        isSpike: false,
      };
      map.set(bucketKey, bucket);
    }

    bucket.totalCount += 1;
    if (rec.kind === 'error') bucket.errorCount += 1;
    if (rec.kind === 'warning') bucket.warningCount += 1;
    if (rec.severity === 'Critical') bucket.criticalCount += 1;
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, b]) => b);
}

export function buildComponentAnalysis(records: ClassifiedLogRecord[]): ComponentStat[] {
  const map = new Map<
    string,
    {
      total: number;
      errors: number;
      warnings: number;
      criticals: number;
      errorMsgs: Map<string, number>;
      timed: ClassifiedLogRecord[];
    }
  >();

  for (const rec of records) {
    let entry = map.get(rec.component);
    if (!entry) {
      entry = {
        total: 0,
        errors: 0,
        warnings: 0,
        criticals: 0,
        errorMsgs: new Map(),
        timed: [],
      };
      map.set(rec.component, entry);
    }

    entry.total += 1;
    if (rec.kind === 'error') {
      entry.errors += 1;
      entry.errorMsgs.set(rec.message, (entry.errorMsgs.get(rec.message) || 0) + 1);
    }
    if (rec.kind === 'warning') {
      entry.warnings += 1;
    }
    if (rec.severity === 'Critical') {
      entry.criticals += 1;
    }
    if ((rec.kind === 'error' || rec.kind === 'warning') && rec.timestampIso) {
      entry.timed.push(rec);
    }
  }

  const stats: ComponentStat[] = [];
  for (const [component, entry] of map.entries()) {
    if (entry.errors === 0 && entry.warnings === 0) continue;

    entry.timed.sort((a, b) => (a.timestampMs || 0) - (b.timestampMs || 0));
    const topError =
      Array.from(entry.errorMsgs.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ||
      'Warning events only';

    stats.push({
      component,
      totalRecords: entry.total,
      errorCount: entry.errors,
      warningCount: entry.warnings,
      criticalCount: entry.criticals,
      mostFrequentError: topError,
      firstOccurrence: entry.timed[0]?.timestampIso || null,
      lastOccurrence: entry.timed[entry.timed.length - 1]?.timestampIso || null,
    });
  }

  return stats.sort((a, b) => {
    if (b.errorCount !== a.errorCount) return b.errorCount - a.errorCount;
    return b.warningCount - a.warningCount;
  });
}

export function buildDistributions(records: ClassifiedLogRecord[]): {
  severityDistribution: { name: string; count: number }[];
  categoryDistribution: { name: string; count: number }[];
} {
  const sevOrder = ['Critical', 'High', 'Medium', 'Low', 'Informational'] as const;
  const sevMap = new Map<string, number>();
  sevOrder.forEach((s) => sevMap.set(s, 0));

  const catMap = new Map<string, number>();

  for (const rec of records) {
    sevMap.set(rec.severity, (sevMap.get(rec.severity) || 0) + 1);
    if (rec.category) {
      catMap.set(rec.category, (catMap.get(rec.category) || 0) + 1);
    }
  }

  const severityDistribution = sevOrder
    .map((name) => ({ name, count: sevMap.get(name) || 0 }))
    .filter((item) => item.count > 0);

  const categoryDistribution = Array.from(catMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count }));

  return { severityDistribution, categoryDistribution };
}

export function generateDynamicSummary(
  records: ClassifiedLogRecord[],
  errorGroups: ErrorGroup[],
  hypotheses: RootCauseHypothesis[],
  componentAnalysis: ComponentStat[],
  timeline: TimelineBucket[],
  anomalyCount: number,
  incidentCount: number
): { stats: AnalysisSummaryStats; summaryText: string } {
  const totalLogEntries = records.length;
  const errorRecords = records.filter((r) => r.kind === 'error');
  const warningRecords = records.filter((r) => r.kind === 'warning');
  const criticalRecords = records.filter((r) => r.severity === 'Critical');
  const infoRecords = records.filter((r) => r.kind === 'info' || r.kind === 'debug');

  const explicitSeverityCount = records.filter(
    (r) => (r.kind === 'error' || r.kind === 'warning') && r.severitySource === 'explicit'
  ).length;
  const inferredSeverityCount = records.filter(
    (r) => (r.kind === 'error' || r.kind === 'warning') && r.severitySource === 'inferred'
  ).length;

  const uniqueCategories = new Set(
    records.map((r) => r.category).filter((c): c is NonNullable<typeof c> => c !== null)
  );
  const uniqueComponents = new Set(
    [...errorRecords, ...warningRecords].map((r) => r.component)
  );

  const timedIssues = [...errorRecords, ...warningRecords]
    .filter((r) => r.timestampMs !== null && r.timestampIso !== null)
    .sort((a, b) => (a.timestampMs || 0) - (b.timestampMs || 0));

  const firstErrorTime = timedIssues[0]?.timestampIso || null;
  const lastErrorTime = timedIssues[timedIssues.length - 1]?.timestampIso || null;
  const repeatedIntervalsCount = timeline.filter((b) => b.errorCount + b.warningCount >= 2).length;
  const hasTimestamps = records.some((r) => r.timestampIso !== null);

  const stats: AnalysisSummaryStats = {
    totalLogEntries,
    totalErrors: errorRecords.length,
    totalWarnings: warningRecords.length,
    totalCriticalEvents: criticalRecords.length,
    totalInfoRecords: infoRecords.length,
    uniqueErrorCategories: uniqueCategories.size,
    uniqueAffectedComponents: uniqueComponents.size,
    uniqueErrorGroups: errorGroups.length,
    anomalyCount,
    incidentCount,
    firstErrorTime,
    lastErrorTime,
    repeatedIntervalsCount,
    hasTimestamps,
    explicitSeverityCount,
    inferredSeverityCount,
  };

  if (errorRecords.length === 0 && warningRecords.length === 0) {
    return {
      stats,
      summaryText: `No explicit errors were detected in the uploaded logs. Parsed ${totalLogEntries} informational/diagnostic log record(s)${hasTimestamps ? '' : ' (no timestamps were present in the source log lines)'}.`,
    };
  }

  if (errorRecords.length === 0 && warningRecords.length > 0) {
    const topComp = componentAnalysis[0]?.component || 'general';
    return {
      stats,
      summaryText: `No explicit errors were detected in the uploaded logs. However, analysis identified ${warningRecords.length} warning record(s) across ${totalLogEntries} total entries, concentrated primarily in "${topComp}". Further inspection of the warning patterns is recommended.`,
    };
  }

  const parts: string[] = [];
  parts.push(
    `Analysis identified ${errorRecords.length} error record(s) and ${warningRecords.length} warning record(s) across ${totalLogEntries} parsed log entries${criticalRecords.length > 0 ? ` (${criticalRecords.length} critical)` : ''}.`
  );

  const topGroup = errorGroups.find((g) => g.kind === 'error') || errorGroups[0];
  const topComponent = componentAnalysis[0];

  if (topGroup) {
    parts.push(
      `The most prominent issue cluster was classified under ${topGroup.category} (${topGroup.occurrenceCount} occurrence(s) in "${topGroup.primaryComponent}").`
    );
  }

  if (firstErrorTime && lastErrorTime) {
    const formatShort = (iso: string) => iso.replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
    if (firstErrorTime === lastErrorTime) {
      parts.push(`Detected issues occurred at ${formatShort(firstErrorTime)}.`);
    } else {
      parts.push(
        `Detected errors spanned from ${formatShort(firstErrorTime)} to ${formatShort(lastErrorTime)}${topComponent ? `, affecting "${topComponent.component}" most heavily` : ''}.`
      );
    }
  } else if (topComponent) {
    parts.push(
      `Timestamps were not present in the log records; affected events were concentrated in "${topComponent.component}".`
    );
  }

  const topHyp = hypotheses[0];
  if (topHyp) {
    parts.push(topHyp.possibleCause);
  }

  if (anomalyCount > 0) {
    parts.push(
      `Exploratory anomaly detection flagged ${anomalyCount} unusual pattern(s) requiring manual verification.`
    );
  }

  return {
    stats,
    summaryText: parts.join(' '),
  };
}
