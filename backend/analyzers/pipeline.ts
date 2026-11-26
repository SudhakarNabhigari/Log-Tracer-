import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { saveAnalysis } from '../db/database.ts';
import { extractLogContent } from '../parsers/fileExtractor.ts';
import { parseLogLinesWithStats } from '../parsers/logParser.ts';
import type {
  CompleteAnalysisResult,
  JobProgressState,
  ModuleExecutionStatus,
  PipelineModuleReport,
  ProcessingStage,
} from '../types.ts';
import { detectAnomalies } from './anomalyDetector.ts';
import { detectAndClassifyRecords } from './errorDetector.ts';
import { correlateIncidents } from './incidentCorrelator.ts';
import { groupSimilarErrors } from './nlpClusterer.ts';
import { generateRootCauseHypotheses } from './rootCauseAnalyzer.ts';
import {
  buildComponentAnalysis,
  buildComponentVolume,
  buildDistributions,
  buildKindDistribution,
  buildTimelineBuckets,
  generateDynamicSummary,
} from './summaryGenerator.ts';

const jobs = new Map<string, JobProgressState>();

interface ModuleDefinition {
  id: string;
  order: number;
  name: string;
  sourceFile: string;
  description: string;
}

const IMPLEMENTED_MODULE_DEFINITIONS: ModuleDefinition[] = [
  {
    id: 'extraction',
    order: 1,
    name: 'Log File Extraction',
    sourceFile: 'backend/parsers/fileExtractor.ts',
    description: 'Extracts raw lines and structured fields from PDF, LOG, TXT, and CSV files.',
  },
  {
    id: 'parsing',
    order: 2,
    name: 'Log Parsing',
    sourceFile: 'backend/parsers/logParser.ts',
    description: 'Parses timestamps, severity levels, components, HTTP codes, and stack traces.',
  },
  {
    id: 'error-detection',
    order: 3,
    name: 'Error Detection',
    sourceFile: 'backend/analyzers/errorDetector.ts',
    description: 'Classifies explicit and inferred errors, warnings, and problem domains.',
  },
  {
    id: 'anomaly-detection',
    order: 4,
    name: 'Anomaly Detection',
    sourceFile: 'backend/analyzers/anomalyDetector.ts',
    description: 'Runs Isolation Forest outlier scoring, interval spikes, and component bursts.',
  },
  {
    id: 'nlp-clustering',
    order: 5,
    name: 'NLP Clustering',
    sourceFile: 'backend/analyzers/nlpClusterer.ts',
    description: 'Groups recurring error signatures using TF-IDF and cosine similarity.',
  },
  {
    id: 'incident-correlation',
    order: 6,
    name: 'Incident Correlation',
    sourceFile: 'backend/analyzers/incidentCorrelator.ts',
    description: 'Correlates related failures by time window, component, and request trace IDs.',
  },
  {
    id: 'root-cause',
    order: 7,
    name: 'Root Cause Analysis',
    sourceFile: 'backend/analyzers/rootCauseAnalyzer.ts',
    description: 'Synthesizes cautious, evidence-backed hypotheses and investigation steps.',
  },
  {
    id: 'summary-generation',
    order: 8,
    name: 'Summary Generation',
    sourceFile: 'backend/analyzers/summaryGenerator.ts',
    description: 'Builds timeline buckets, component metrics, distributions, and narrative summary.',
  },
];

export function getImplementedPipelineModules(
  defaultStatus: ModuleExecutionStatus = 'ACTIVE'
): PipelineModuleReport[] {
  return IMPLEMENTED_MODULE_DEFINITIONS.map((def) => ({
    ...def,
    implemented: true,
    status: defaultStatus,
    executionResult:
      defaultStatus === 'ACTIVE'
        ? 'Implemented and ready in backend pipeline'
        : 'Pending execution',
    durationMs: null,
  }));
}

export function getActiveRunningJob(): JobProgressState | null {
  for (const job of jobs.values()) {
    if (job.stage !== 'completed' && job.stage !== 'failed') {
      return job;
    }
  }
  return null;
}

function yieldEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function setModuleState(
  modules: PipelineModuleReport[],
  id: string,
  status: ModuleExecutionStatus,
  executionResult: string,
  durationMs: number | null
): void {
  const target = modules.find((m) => m.id === id);
  if (!target) return;
  target.status = status;
  target.executionResult = executionResult;
  target.durationMs = durationMs;
}

function updateJob(
  jobId: string,
  stage: ProcessingStage,
  progressPercent: number,
  message: string,
  modules: PipelineModuleReport[],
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
    modules: modules.map((m) => ({ ...m })),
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
    modules: getImplementedPipelineModules('NOT RUN'),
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
  const pipelineStart = performance.now();
  const modules = getImplementedPipelineModules('NOT RUN');
  let activeModuleId: string | null = null;

  try {
    // 1. Extraction
    activeModuleId = 'extraction';
    setModuleState(modules, 'extraction', 'PROCESSING', 'Extracting log content...', null);
    if (jobId) {
      updateJob(jobId, 'extracting', 20, 'Extracting text and structured records from uploaded file...', modules);
      await yieldEventLoop();
    }
    const tExtract = performance.now();
    const extraction = await extractLogContent(params.buffer, params.fileName, params.mimeType);
    const extractMs = Math.max(1, Math.round(performance.now() - tExtract));
    setModuleState(
      modules,
      'extraction',
      'COMPLETED',
      `Extracted ${extraction.totalRawLines} raw line(s) from ${extraction.fileType.toUpperCase()}${extraction.pageCount ? ` (${extraction.pageCount} pages)` : ''}.`,
      extractMs
    );

    // 2. Parsing
    activeModuleId = 'parsing';
    setModuleState(modules, 'parsing', 'PROCESSING', 'Parsing timestamps, levels, and stack traces...', null);
    if (jobId) {
      updateJob(
        jobId,
        'parsing',
        38,
        `Parsing ${extraction.lines.length} extracted line(s) for timestamps, levels, and stack traces...`,
        modules
      );
      await yieldEventLoop();
    }
    const tParse = performance.now();
    const { records: parsed, skippedLines, mergedContinuationLines } = parseLogLinesWithStats(
      extraction.lines
    );
    if (parsed.length === 0) {
      throw new Error('No readable log entries could be parsed from the uploaded file.');
    }
    const parseMs = Math.max(1, Math.round(performance.now() - tParse));
    setModuleState(
      modules,
      'parsing',
      'COMPLETED',
      `Parsed ${parsed.length} record(s); merged ${mergedContinuationLines} stack continuation(s), skipped ${skippedLines}.`,
      parseMs
    );

    // 3. Error Detection
    activeModuleId = 'error-detection';
    setModuleState(modules, 'error-detection', 'PROCESSING', 'Detecting errors, warnings, and categories...', null);
    if (jobId) {
      updateJob(
        jobId,
        'analyzing',
        54,
        `Detecting errors, warnings, and severity classifications across ${parsed.length} records...`,
        modules
      );
      await yieldEventLoop();
    }
    const tDetect = performance.now();
    const classified = detectAndClassifyRecords(parsed);
    const detectMs = Math.max(1, Math.round(performance.now() - tDetect));
    const errCount = classified.filter((r) => r.kind === 'error').length;
    const warnCount = classified.filter((r) => r.kind === 'warning').length;
    setModuleState(
      modules,
      'error-detection',
      'COMPLETED',
      `Detected ${errCount} error(s) and ${warnCount} warning(s) across ${classified.length} record(s).`,
      detectMs
    );

    // 4. NLP Clustering (runs before Anomaly Detection because Anomaly Detection uses IDF map and error groups)
    activeModuleId = 'nlp-clustering';
    setModuleState(modules, 'nlp-clustering', 'PROCESSING', 'Computing TF-IDF similarity clusters...', null);
    if (jobId) {
      updateJob(
        jobId,
        'grouping',
        68,
        'Grouping similar error signatures via TF-IDF and cosine similarity...',
        modules
      );
      await yieldEventLoop();
    }
    const tCluster = performance.now();
    const { errorGroups, warningGroups, allIssueGroups, idfMap } = groupSimilarErrors(classified);
    const clusterMs = Math.max(1, Math.round(performance.now() - tCluster));
    setModuleState(
      modules,
      'nlp-clustering',
      'COMPLETED',
      allIssueGroups.length > 0
        ? `Grouped ${errCount} error(s) into ${errorGroups.length} cluster(s) and ${warnCount} warning(s) into ${warningGroups.length} cluster(s).`
        : `Vectorized ${classified.length} record(s); 0 error/warning clusters formed.`,
      clusterMs
    );

    // Timeline is needed for anomaly spike checks; timed together with summary generation below
    const tTimeline = performance.now();
    const timeline = buildTimelineBuckets(classified);
    const timelineMs = performance.now() - tTimeline;

    // 5. Anomaly Detection
    activeModuleId = 'anomaly-detection';
    setModuleState(modules, 'anomaly-detection', 'PROCESSING', 'Running Isolation Forest & burst detection...', null);
    const tAnomaly = performance.now();
    const anomalies = detectAnomalies(classified, idfMap, timeline, allIssueGroups);
    const anomalyMs = Math.max(1, Math.round(performance.now() - tAnomaly));
    setModuleState(
      modules,
      'anomaly-detection',
      'COMPLETED',
      classified.length < 12 && timeline.length < 4
        ? `Evaluated ${classified.length} record(s) (below 12-record Isolation Forest threshold); ${anomalies.length} anomaly lead(s).`
        : `Evaluated ${classified.length} record(s); flagged ${anomalies.length} exploratory anomaly lead(s).`,
      anomalyMs
    );

    // 6. Incident Correlation
    activeModuleId = 'incident-correlation';
    setModuleState(modules, 'incident-correlation', 'PROCESSING', 'Correlating candidate incidents...', null);
    if (jobId) {
      updateJob(
        jobId,
        'generating',
        84,
        'Correlating candidate incidents and generating evidence-based root-cause hypotheses...',
        modules
      );
      await yieldEventLoop();
    }
    const tIncident = performance.now();
    const incidents = correlateIncidents(classified);
    const incidentMs = Math.max(1, Math.round(performance.now() - tIncident));
    setModuleState(
      modules,
      'incident-correlation',
      'COMPLETED',
      `Correlated ${incidents.length} candidate incident(s) across shared windows and trace IDs.`,
      incidentMs
    );

    // 7. Root Cause Analysis
    activeModuleId = 'root-cause';
    setModuleState(modules, 'root-cause', 'PROCESSING', 'Generating root-cause hypotheses...', null);
    const tRca = performance.now();
    const rootCauseHypotheses = generateRootCauseHypotheses(allIssueGroups, classified);
    const rcaMs = Math.max(1, Math.round(performance.now() - tRca));
    setModuleState(
      modules,
      'root-cause',
      'COMPLETED',
      `Synthesized ${rootCauseHypotheses.length} evidence-backed hypothesis/hypotheses.`,
      rcaMs
    );

    // 8. Summary Generation
    activeModuleId = 'summary-generation';
    setModuleState(modules, 'summary-generation', 'PROCESSING', 'Building metrics, component stats, and summary...', null);
    const tSummary = performance.now();
    const componentAnalysis = buildComponentAnalysis(classified);
    const componentVolume = buildComponentVolume(classified);
    const { severityDistribution, categoryDistribution } = buildDistributions(classified);
    const kindDistribution = buildKindDistribution(classified);
    const { stats, summaryText } = generateDynamicSummary(
      classified,
      errorGroups,
      rootCauseHypotheses,
      componentAnalysis,
      timeline,
      anomalies.length,
      incidents.length,
      warningGroups
    );
    const summaryMs = Math.max(1, Math.round(performance.now() - tSummary + timelineMs));
    setModuleState(
      modules,
      'summary-generation',
      'COMPLETED',
      `Generated summary across ${componentVolume.length} component(s) and ${timeline.length} time bucket(s).`,
      summaryMs
    );

    activeModuleId = null;
    const processingDurationMs = Math.max(1, Math.round(performance.now() - pipelineStart));

    const result: CompleteAnalysisResult = {
      analysisId,
      fileName: params.fileName,
      fileType: extraction.fileType,
      fileSizeBytes: params.buffer.byteLength,
      analyzedAt: new Date().toISOString(),
      status: 'completed',
      processingDurationMs,
      pageCount: extraction.pageCount,
      canRerun: params.buffer.byteLength <= 10 * 1024 * 1024,
      extractionStats: {
        rawLinesExtracted: extraction.totalRawLines,
        parsedRecords: parsed.length,
        mergedContinuationLines,
        skippedLines,
        extractionStatus: 'completed',
      },
      extractionNotes: extraction.extractionNotes,
      summaryText,
      stats,
      severityDistribution,
      kindDistribution,
      categoryDistribution,
      timeline,
      componentAnalysis,
      componentVolume,
      pipelineModules: modules,
      errorGroups,
      warningGroups,
      rootCauseHypotheses,
      incidents,
      anomalies,
      records: classified,
    };

    saveAnalysis(result, params.buffer);

    if (jobId) {
      updateJob(jobId, 'completed', 100, 'Log analysis completed.', modules);
    }

    return result;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unexpected failure during log analysis.';
    if (activeModuleId) {
      setModuleState(modules, activeModuleId, 'FAILED', msg, null);
    }
    if (jobId) {
      updateJob(jobId, 'failed', 100, 'Log analysis failed.', modules, msg);
    }
    throw err;
  }
}
