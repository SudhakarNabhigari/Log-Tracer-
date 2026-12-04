import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import PDFDocument from 'pdfkit';
import { extractLogContent, FileExtractionError } from '../backend/parsers/fileExtractor.ts';
import { hasIdentifiableLogRecord, parseLogLinesWithStats } from '../backend/parsers/logParser.ts';
import { detectAndClassifyRecords } from '../backend/analyzers/errorDetector.ts';
import { groupSimilarErrors } from '../backend/analyzers/nlpClusterer.ts';
import { generatePdfReportBuffer, generateJsonReport } from '../backend/services/exportService.ts';
import type { CompleteAnalysisResult } from '../backend/types.ts';

async function makePdf(text?: string): Promise<Buffer> {
  const doc = new PDFDocument({ autoFirstPage: true });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = once(doc, 'end');
  if (text) doc.text(text);
  doc.end();
  await finished;
  return Buffer.concat(chunks);
}

test('extracts log lines from a valid text PDF and preserves page numbers', async () => {
  const pdf = await makePdf('2026-01-02T03:04:05Z [INFO] api-server: request complete');
  const result = await extractLogContent(pdf, 'valid.pdf', 'application/pdf');
  assert.equal(result.fileType, 'pdf');
  assert.equal(result.pageCount, 1);
  assert.ok(result.lines.some((line) => line.pageNumber === 1 && line.text.includes('api-server')));
});

test('rejects an empty file and a corrupted PDF with useful error codes', async () => {
  await assert.rejects(() => extractLogContent(Buffer.alloc(0), 'empty.pdf'), (error: unknown) =>
    error instanceof FileExtractionError && error.code === 'EMPTY_FILE');
  await assert.rejects(() => extractLogContent(Buffer.from('not a pdf'), 'broken.pdf'), (error: unknown) =>
    error instanceof FileExtractionError && error.code === 'CORRUPTED_PDF');
});

test('reports image-only PDFs clearly when OCR is unavailable', async () => {
  const pdf = await makePdf();
  await assert.rejects(() => extractLogContent(pdf, 'scan.pdf'), (error: unknown) =>
    error instanceof FileExtractionError && error.code === 'SCANNED_PDF_NO_TEXT');
});

test('rejects text PDFs with no identifiable log records', async () => {
  const pdf = await makePdf('This report contains ordinary prose but no log events or structured records.');
  const extraction = await extractLogContent(pdf, 'prose.pdf');
  const parsed = parseLogLinesWithStats(extraction.lines).records;
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].formatDetected, 'unstructured');
  assert.equal(parsed[0].timestampRaw, null);
  assert.equal(parsed[0].levelRaw, null);
  assert.equal(hasIdentifiableLogRecord(parsed), false);
  const structured = parseLogLinesWithStats([{ text: '2026-01-02T03:04:05Z [INFO] api: started', lineNumber: 1 }]).records;
  assert.equal(hasIdentifiableLogRecord(structured), true);
});

test('rejects unsupported file formats', async () => {
  await assert.rejects(() => extractLogContent(Buffer.from('data'), 'payload.exe'), (error: unknown) =>
    error instanceof FileExtractionError && error.code === 'UNSUPPORTED_FILE_TYPE');
});

test('parses and groups real log-shaped input, including repeated warnings', async () => {
  const text = [
    '2026-01-02T03:04:05Z [INFO] api-server: request complete',
    '2026-01-02T03:04:06Z [WARN] api-server: database query timeout after 2500ms',
    '2026-01-02T03:04:07Z [WARN] api-server: database query timeout after 3100ms',
    '2026-01-02T03:04:08Z [ERROR] worker: connection refused',
  ].join('\n');
  const extraction = await extractLogContent(Buffer.from(text), 'sample.log');
  const parsed = parseLogLinesWithStats(extraction.lines);
  const classified = detectAndClassifyRecords(parsed.records);
  const grouped = groupSimilarErrors(classified);
  assert.equal(classified.length, 4);
  assert.equal(classified.filter((record) => record.kind === 'warning').length, 2);
  assert.ok(grouped.warningGroups.length >= 1);
});

test('accepts a large log within the configured upload limit', async () => {
  const line = '2026-01-02T03:04:05Z [INFO] api-server: request complete\n';
  const content = line.repeat(40_000);
  assert.ok(Buffer.byteLength(content) < 25 * 1024 * 1024);
  const extracted = await extractLogContent(Buffer.from(content), 'large.log');
  assert.equal(extracted.lines.length, 40_000);
});

test('generates report output from actual analysis data, including ML metadata', async () => {
  const analysis = {
    analysisId: 'test-analysis', fileName: 'sample.pdf', fileType: 'pdf', fileSizeBytes: 100,
    analyzedAt: '2026-01-02T03:04:05.000Z', status: 'completed', canRerun: false,
    extractionNotes: [], summaryText: 'One anomaly was flagged for inspection.',
    stats: { totalLogEntries: 1, totalErrors: 0, totalWarnings: 0, totalCriticalEvents: 0, totalInfoRecords: 1, uniqueErrorCategories: 0, uniqueAffectedComponents: 0, uniqueErrorGroups: 0, anomalyCount: 1, incidentCount: 0, firstErrorTime: null, lastErrorTime: null, repeatedIntervalsCount: 0, hasTimestamps: false, explicitSeverityCount: 1, inferredSeverityCount: 0 },
    severityDistribution: [{ name: 'Informational', count: 1 }], categoryDistribution: [], timeline: [], componentAnalysis: [],
    errorGroups: [], warningGroups: [], rootCauseHypotheses: [], incidents: [], anomalies: [],
    mlModel: { name: 'Isolation Forest + K-Means', version: 'test', artifactSha256: 'abc', evaluationType: 'unsupervised exploratory evaluation', threshold: 0, trainingEvaluation: { datasetRecords: 100, validationRecords: 20, holdoutRecords: 20, holdoutFlaggedCount: 1, holdoutFlaggedFraction: 0.05, kMeansHoldoutSilhouette: 0.2, kMeansValidationSilhouette: 0.21, trainingSeconds: 1, labelAvailability: 'No independent labels.', featureGroups: ['TF-IDF', 'numeric'] } },
    mlClusters: [{ clusterId: 0, recordCount: 1 }],
    records: [{ recordId: 'r1', lineNumber: 7, rawLine: 'INFO api: ready', timestampRaw: null, timestampIso: null, timestampMs: null, levelRaw: 'INFO', component: 'api', pid: null, requestId: null, httpStatus: null, durationMs: null, exceptionName: null, message: 'ready', formatDetected: 'standard', kind: 'info', severity: 'Informational', severitySource: 'explicit', category: null, detectionReason: 'level field', normalizedSignature: 'ready', groupId: null, anomalyScore: 0.9, isAnomaly: true, mlClusterId: 0 }],
  } as CompleteAnalysisResult;
  const json = JSON.parse(generateJsonReport(analysis)) as { mlClusters: unknown[]; suspiciousRecords: Array<{ lineNumber: number; mlClusterId: number }> };
  assert.equal(json.mlClusters.length, 1);
  assert.equal(json.suspiciousRecords[0].lineNumber, 7);
  assert.equal(json.suspiciousRecords[0].mlClusterId, 0);
  const pdf = await generatePdfReportBuffer(analysis);
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
});
