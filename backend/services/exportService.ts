import PDFDocument from 'pdfkit';
import type { CompleteAnalysisResult } from '../types.ts';

function csvEscape(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCsvReport(analysis: CompleteAnalysisResult): string {
  const headers = [
    'Issue Type',
    'Group ID',
    'Severity',
    'Severity Source',
    'Category',
    'Component',
    'Occurrence Count',
    'First Timestamp',
    'Last Timestamp',
    'Status',
    'Representative Message',
    'Detection Reason',
    'Possible Cause Hypothesis',
  ];

  const hypothesisByGroup = new Map(
    analysis.rootCauseHypotheses.map((h) => [h.groupId, h])
  );

  const allGroups = [
    ...analysis.errorGroups,
    ...(analysis.warningGroups || []),
  ];

  const rows: string[] = [headers.map(csvEscape).join(',')];

  if (allGroups.length === 0) {
    rows.push(
      [
        'None',
        'NONE',
        'Informational',
        'explicit',
        'N/A',
        'all',
        0,
        '',
        '',
        'Clean',
        'No explicit errors or warnings were detected in the uploaded logs.',
        '',
        '',
      ]
        .map(csvEscape)
        .join(',')
    );
  } else {
    for (const grp of allGroups) {
      const hyp = hypothesisByGroup.get(grp.groupId);
      rows.push(
        [
          grp.kind === 'warning' ? 'Warning' : 'Error',
          grp.errorId,
          grp.severity,
          grp.severitySource,
          grp.category,
          grp.primaryComponent,
          grp.occurrenceCount,
          grp.firstTimestamp || 'Not present',
          grp.lastTimestamp || 'Not present',
          grp.status,
          grp.representativeMessage,
          grp.detectionReason,
          hyp?.possibleCause || '',
        ]
          .map(csvEscape)
          .join(',')
      );
    }
  }

  return rows.join('\n');
}

export function generateJsonReport(analysis: CompleteAnalysisResult): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      analysisId: analysis.analysisId,
      fileName: analysis.fileName,
      fileType: analysis.fileType,
      analyzedAt: analysis.analyzedAt,
      summary: analysis.summaryText,
      stats: analysis.stats,
      severityDistribution: analysis.severityDistribution,
      categoryDistribution: analysis.categoryDistribution,
      timeline: analysis.timeline,
      componentAnalysis: analysis.componentAnalysis,
      errorGroups: analysis.errorGroups,
      warningGroups: analysis.warningGroups || [],
      rootCauseHypotheses: analysis.rootCauseHypotheses,
      incidents: analysis.incidents,
      anomalies: analysis.anomalies,
      mlModel: analysis.mlModel || null,
      mlClusters: analysis.mlClusters || [],
      suspiciousRecords: analysis.records.filter((record) => record.isAnomaly).map((record) => ({
        recordId: record.recordId,
        lineNumber: record.lineNumber,
        pageNumber: record.pageNumber,
        timestamp: record.timestampIso,
        component: record.component,
        anomalyScore: record.anomalyScore,
        mlClusterId: record.mlClusterId,
        rawLine: record.rawLine,
      })),
    },
    null,
    2
  );
}

export async function generatePdfReportBuffer(
  analysis: CompleteAnalysisResult
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      margin: 48,
      size: 'A4',
      info: {
        Title: `Log Tracer Report - ${analysis.fileName}`,
        Author: 'Log Tracer',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const addSectionHeader = (title: string) => {
      doc.moveDown(0.8);
      doc
        .font('Helvetica-Bold')
        .fontSize(13)
        .fillColor('#0F172A')
        .text(title);
      doc
        .moveTo(48, doc.y + 2)
        .lineTo(547, doc.y + 2)
        .lineWidth(0.5)
        .strokeColor('#CBD5E1')
        .stroke();
      doc.moveDown(0.5);
    };

    // Title Header
    doc
      .font('Helvetica-Bold')
      .fontSize(18)
      .fillColor('#0F172A')
      .text('LOG TRACER — Analysis Report');
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#475569')
      .text(
        `File: ${analysis.fileName} (${analysis.fileType.toUpperCase()})  |  Analyzed: ${analysis.analyzedAt}  |  ID: ${analysis.analysisId}`
      );

    // Executive Summary
    addSectionHeader('1. Incident Summary');
    doc.font('Helvetica').fontSize(10).fillColor('#1E293B').text(analysis.summaryText, {
      lineGap: 3,
    });

    // Overall Metrics
    addSectionHeader('2. Overall Summary Metrics');
    const s = analysis.stats;
    const metricLines = [
      `Total Log Entries: ${s.totalLogEntries}`,
      `Total Errors: ${s.totalErrors} (Critical: ${s.totalCriticalEvents})`,
      `Total Warnings: ${s.totalWarnings}`,
      `Total Informational/Debug Records: ${s.totalInfoRecords}`,
      `Unique Error Categories: ${s.uniqueErrorCategories}`,
      `Unique Affected Components: ${s.uniqueAffectedComponents}`,
      `Grouped Error Clusters: ${s.uniqueErrorGroups}`,
      `Candidate Incidents: ${s.incidentCount}  |  Exploratory Anomalies: ${s.anomalyCount}`,
    ];
    doc.font('Helvetica').fontSize(10).fillColor('#1E293B');
    for (const line of metricLines) {
      doc.text(`• ${line}`);
    }

    addSectionHeader('3. Severity Distribution');
    doc.font('Helvetica').fontSize(9.5).fillColor('#1E293B');
    if (analysis.severityDistribution.length === 0) doc.text('Severity was not available in parsed records.');
    for (const item of analysis.severityDistribution) doc.text(`${item.name}: ${item.count} record(s)`);

    addSectionHeader('4. Saved Machine Learning Model');
    if (!analysis.mlModel) {
      doc.font('Helvetica').fontSize(9.5).fillColor('#475569').text('No saved ML model metadata was present in this analysis.');
    } else {
      const evaluation = analysis.mlModel.trainingEvaluation;
      doc.font('Helvetica').fontSize(9.5).fillColor('#1E293B');
      doc.text(`Model: ${analysis.mlModel.name} (${analysis.mlModel.version})`);
      doc.text(`Evaluation: ${analysis.mlModel.evaluationType}`);
      doc.text(`Training records: ${evaluation.datasetRecords}; holdout records: ${evaluation.holdoutRecords}`);
      doc.text(`Isolation Forest holdout flagged: ${evaluation.holdoutFlaggedCount} (${(evaluation.holdoutFlaggedFraction * 100).toFixed(1)}%); this is not a labeled accuracy metric.`);
      doc.text(`K-Means clusters: ${analysis.mlClusters?.length || 0}; holdout silhouette: ${evaluation.kMeansHoldoutSilhouette === null ? 'unavailable' : evaluation.kMeansHoldoutSilhouette.toFixed(3)}.`);
      doc.text(`Dataset label status: ${evaluation.labelAvailability}`);
      doc.text(`Model artifact SHA-256: ${analysis.mlModel.artifactSha256 || 'not recorded'}`);
      doc.text(`Feature groups: ${evaluation.featureGroups.join('; ')}`);
    }
    if (analysis.mlClusters?.length) {
      addSectionHeader('5. K-Means Cluster Summary');
      doc.font('Helvetica').fontSize(9.5).fillColor('#1E293B');
      for (const cluster of analysis.mlClusters) doc.text(`Cluster ${cluster.clusterId}: ${cluster.recordCount} record(s)`);
    }
    if (analysis.anomalies.length > 0) {
      addSectionHeader('6. Anomaly Findings and Evidence');
      doc.font('Helvetica').fontSize(9.5).fillColor('#1E293B');
      for (const finding of analysis.anomalies.slice(0, 20)) {
        if (doc.y > 700) doc.addPage();
        doc.text(`${finding.anomalyId} · ${finding.type} · score ${finding.score} · ${finding.timestamp || 'timestamp unavailable'}`);
        doc.text(finding.description, { indent: 10 });
        doc.text(finding.disclaimer, { indent: 10 });
        doc.moveDown(0.25);
      }
    }

    // Category Breakdown
    if (analysis.categoryDistribution.length > 0) {
      addSectionHeader('7. Error Categories');
      doc.font('Helvetica').fontSize(10).fillColor('#1E293B');
      for (const cat of analysis.categoryDistribution) {
        doc.text(`• ${cat.name}: ${cat.count} record(s)`);
      }
    }

    // Component Breakdown
    if (analysis.componentAnalysis.length > 0) {
      addSectionHeader('8. Component-Wise Analysis');
      doc.font('Helvetica').fontSize(9.5).fillColor('#1E293B');
      for (const comp of analysis.componentAnalysis.slice(0, 12)) {
        doc.text(
          `• ${comp.component}: ${comp.errorCount} error(s), ${comp.warningCount} warning(s) — Top: ${comp.mostFrequentError.slice(0, 90)}`
        );
      }
    }

    // Important Error & Warning Groups & Root-Cause Hypotheses
    addSectionHeader('9. Detected Error & Warning Groups & Root-Cause Hypotheses');
    if (analysis.rootCauseHypotheses.length === 0) {
      doc
        .font('Helvetica')
        .fontSize(10)
        .fillColor('#1E293B')
        .text('No errors or warnings were detected.');
    } else {
      for (const hyp of analysis.rootCauseHypotheses.slice(0, 10)) {
        if (doc.y > 700) doc.addPage();
        const kindTag = hyp.kind === 'warning' ? 'Warning' : 'Error';
        doc
          .font('Helvetica-Bold')
          .fontSize(10.5)
          .fillColor('#0F172A')
          .text(
            `${hyp.errorId} [${kindTag} · ${hyp.severity} · ${hyp.category}] — ${hyp.occurrenceCount} occurrence(s) in ${hyp.affectedComponent}`
          );
        doc
          .font('Helvetica')
          .fontSize(9.5)
          .fillColor('#334155')
          .text(`Message: ${hyp.errorDescription.slice(0, 180)}`)
          .text(`Possible Cause (${hyp.evidenceSufficiency} evidence): ${hyp.possibleCause}`)
          .text(`Recommendation: ${hyp.suggestedResolution}`);
        doc.moveDown(0.5);
      }
    }

    // Candidate Incidents
    if (analysis.incidents.length > 0) {
      addSectionHeader('10. Correlated Candidate Incidents');
      for (const inc of analysis.incidents.slice(0, 8)) {
        if (doc.y > 710) doc.addPage();
        doc
          .font('Helvetica-Bold')
          .fontSize(10)
          .fillColor('#0F172A')
          .text(
            `${inc.incidentId}: ${inc.title} (${inc.relatedRecordCount} related events)`
          );
        doc
          .font('Helvetica')
          .fontSize(9.5)
          .fillColor('#334155')
          .text(inc.possibleExplanation);
        doc.moveDown(0.4);
      }
    }

    addSectionHeader('11. Limitations and Recommendations');
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155');
    doc.text('The anomaly model is unsupervised and has no independent ground-truth labels in the training dataset. Anomaly scores and K-Means clusters are exploratory signals; manually review source log lines before acting. No model-derived feature importance or confirmed causal root cause is reported.');
    doc.text('Recommendation: investigate the cited suspicious records alongside service health, deployment changes, and related system telemetry.');

    doc.end();
  });
}
