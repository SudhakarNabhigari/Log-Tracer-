import crypto from 'node:crypto';
import { saveAnalysis } from '../db/database.ts';
import { extractLogContent } from '../parsers/fileExtractor.ts';
import { parseLogLines } from '../parsers/logParser.ts';
import type { CompleteAnalysisResult, JobProgressState, ProcessingStage } from '../types.ts';
import { detectAnomalies } from './anomalyDetector.ts';
import { detectAndClassifyRecords } from './errorDetector.ts';
import { correlateIncidents } from './incidentCorrelator.ts';
import { groupSimilarErrors } from './nlpClusterer.ts';
import { generateRootCauseHypotheses } from './rootCauseAnalyzer.ts';
import {
  buildComponentAnalysis,
  buildDistributions,
  buildTimelineBuckets,
  generateDynamicSummary,
} from './summaryGenerator.ts';

const jobs = new Map<string, JobProgressState>();

function yieldEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function updateJob(
  jobId: string,
  stage: ProcessingStage,
  progressPercent: number,
  message: string,
  errorMessage?: string
): void {
  const existing = jobs.get(jobId);
  if (!existing) return;
  jobs.set(jobId, {
    ...existing,
    stage,
    progressPercent,
    message,
    errorMessage,
    updatedAt: new Date().toISOString(),
  });
}

export function getJobProgress(jobId: string): JobProgressState | null {
  return jobs.get(jobId) || null;
}

export function createJobRecord(fileName: string): { jobId: string; analysisId: string } {
  const jobId = `job-${crypto.randomUUID()}`;
  const analysisId = `anl-${crypto.randomUUID().slice(0, 12)}`;
  jobs.set(jobId, {
    jobId,
    analysisId,
    fileName,
    stage: 'uploading',
    progressPercent: 10,
    message: 'File received. Preparing extraction pipeline...',
    updatedAt: new Date().toISOString(),
  });
  return { jobId, analysisId };
}

export async function runAnalysisPipeline(params: {
  buffer: Buffer;
  fileName: string;
  mimeType?: string;
  jobId?: string;
  analysisId?: string;
}): Promise<CompleteAnalysisResult> {
  const analysisId = params.analysisId || `anl-${crypto.randomUUID().slice(0, 12)}`;
  const jobId = params.jobId;

  try {
    if (jobId) {
      updateJob(jobId, 'extracting', 22, 'Extracting text and structured records from uploaded file...');
      await yieldEventLoop();
    }

    const extraction = await extractLogContent(params.buffer, params.fileName, params.mimeType);

    if (jobId) {
      updateJob(
        jobId,
        'parsing',
        42,
        `Parsing ${extraction.lines.length} extracted line(s) for timestamps, levels, and stack traces...`
      );
      await yieldEventLoop();
    }

    const parsed = parseLogLines(extraction.lines);
    if (parsed.length === 0) {
      throw new Error('No readable log entries could be parsed from the uploaded file.');
    }

    if (jobId) {
      updateJob(
        jobId,
        'analyzing',
        60,
        `Detecting errors, warnings, and severity classifications across ${parsed.length} records...`
      );
      await yieldEventLoop();
    }

    const classified = detectAndClassifyRecords(parsed);

    if (jobId) {
      updateJob(
        jobId,
        'grouping',
        76,
        'Grouping similar error signatures via TF-IDF and cosine similarity...'
      );
      await yieldEventLoop();
    }

    const { errorGroups, idfMap } = groupSimilarErrors(classified);
    const timeline = buildTimelineBuckets(classified);
    const anomalies = detectAnomalies(classified, idfMap, timeline, errorGroups);

    if (jobId) {
      updateJob(
        jobId,
        'generating',
        90,
        'Correlating candidate incidents and generating evidence-based root-cause hypotheses...'
      );
      await yieldEventLoop();
    }

    const incidents = correlateIncidents(classified);
    const rootCauseHypotheses = generateRootCauseHypotheses(errorGroups, classified);
    const componentAnalysis = buildComponentAnalysis(classified);
    const { severityDistribution, categoryDistribution } = buildDistributions(classified);
    const { stats, summaryText } = generateDynamicSummary(
      classified,
      errorGroups,
      rootCauseHypotheses,
      componentAnalysis,
      timeline,
      anomalies.length,
      incidents.length
    );

    const result: CompleteAnalysisResult = {
      analysisId,
      fileName: params.fileName,
      fileType: extraction.fileType,
      fileSizeBytes: params.buffer.byteLength,
      analyzedAt: new Date().toISOString(),
      status: 'completed',
      pageCount: extraction.pageCount,
      canRerun: params.buffer.byteLength <= 10 * 1024 * 1024,
      extractionNotes: extraction.extractionNotes,
      summaryText,
      stats,
      severityDistribution,
      categoryDistribution,
      timeline,
      componentAnalysis,
      errorGroups,
      rootCauseHypotheses,
      incidents,
      anomalies,
      records: classified,
    };

    saveAnalysis(result, params.buffer);

    if (jobId) {
      updateJob(jobId, 'completed', 100, 'Log analysis completed.');
    }

    return result;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unexpected failure during log analysis.';
    if (jobId) {
      updateJob(jobId, 'failed', 100, 'Log analysis failed.', msg);
    }
    throw err;
  }
}
