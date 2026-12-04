import type { AnomalyFinding, ClassifiedLogRecord, ErrorGroup, TimelineBucket } from '../types.ts';
import type { MlRecordPrediction } from './mlService.ts';

export function detectAnomalies(
  records: ClassifiedLogRecord[],
  timeline: TimelineBucket[],
  errorGroups: ErrorGroup[],
  predictions: MlRecordPrediction[]
): AnomalyFinding[] {
  const findings: AnomalyFinding[] = [];
  const disclaimer =
    'Isolation Forest flagged this record using an unsupervised score threshold. This is an exploratory anomaly, not a confirmed error or root cause.';

  for (const prediction of predictions) {
    const record = records[prediction.index];
    if (!record) continue;
    record.anomalyScore = prediction.anomalyScore;
    record.isAnomaly = prediction.isAnomaly;
    record.mlClusterId = prediction.clusterId;
    record.mlPredictedCategory = prediction.supervisedCategory;
    record.mlPredictionConfidence = prediction.supervisedConfidence;
    if (!prediction.isAnomaly) continue;
    findings.push({
      anomalyId: `ANM-${String(findings.length + 1).padStart(3, '0')}`,
      type: 'Record Outlier',
      timestamp: record.timestampIso,
      component: record.component,
      score: prediction.anomalyScore,
      description: `Saved Isolation Forest model flagged an unusual ${record.severity.toLowerCase()} record in "${record.component}" (line ${record.lineNumber}${record.pageNumber ? `, page ${record.pageNumber}` : ''}): "${record.message.slice(0, 110)}${record.message.length > 110 ? '...' : ''}"`,
      evidenceLineNumbers: [record.lineNumber],
      disclaimer: disclaimer,
    });
  }

  for (const group of errorGroups) {
    if (records.some((record) => record.groupId === group.groupId && record.isAnomaly)) {
      group.status = 'Anomaly Flagged';
    }
  }

  // Keep transparent statistical burst checks as supporting signals alongside model output.
  if (timeline.length >= 4) {
    const counts = timeline.map((bucket) => bucket.errorCount + bucket.warningCount);
    const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length;
    const variance = counts.reduce((sum, count) => sum + (count - mean) ** 2, 0) / counts.length;
    const standardDeviation = Math.sqrt(variance);
    timeline.forEach((bucket) => {
      const issueCount = bucket.errorCount + bucket.warningCount;
      if (issueCount < 3 || issueCount <= mean + Math.max(1.5 * standardDeviation, 2)) return;
      bucket.isSpike = true;
      findings.push({
        anomalyId: `ANM-${String(findings.length + 1).padStart(3, '0')}`,
        type: 'Frequency Spike',
        timestamp: bucket.bucketIso,
        component: 'multiple',
        score: Number(Math.min(0.99, 0.65 + (issueCount - mean) / (standardDeviation * 4 + 1)).toFixed(3)),
        description: `Statistical spike of ${issueCount} error/warning event(s) during ${bucket.bucketLabel} (baseline average: ${mean.toFixed(1)} per interval).`,
        evidenceLineNumbers: [],
        disclaimer: 'Statistical burst signal only; inspect the cited records before drawing conclusions.',
      });
    });
  }

  return findings;
}
