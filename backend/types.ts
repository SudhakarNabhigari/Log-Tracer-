export type SupportedFileType = 'pdf' | 'log' | 'txt' | 'csv';

export type ProcessingStage =
  | 'uploading'
  | 'extracting'
  | 'parsing'
  | 'analyzing'
  | 'grouping'
  | 'generating'
  | 'completed'
  | 'failed';

export type LogSeverity = 'Critical' | 'High' | 'Medium' | 'Low' | 'Informational';
export type RecordKind = 'error' | 'warning' | 'info' | 'debug';
export type SeveritySource = 'explicit' | 'inferred';

export type ErrorCategory =
  | 'Database Errors'
  | 'Network Errors'
  | 'Authentication Errors'
  | 'API Errors'
  | 'Application Errors'
  | 'Memory Errors'
  | 'Timeout Errors'
  | 'Configuration Errors'
  | 'Permission Errors'
  | 'Unknown / Other Errors';

export interface ExtractedLine {
  text: string;
  lineNumber: number;
  pageNumber?: number;
  structuredFields?: {
    timestamp?: string;
    level?: string;
    component?: string;
    message?: string;
    statusCode?: number;
    requestId?: string;
    pid?: string;
    durationMs?: number;
  };
}

export interface ExtractionResult {
  fileType: SupportedFileType;
  pageCount?: number;
  totalRawLines: number;
  lines: ExtractedLine[];
  extractionNotes: string[];
}

export interface ParsedLogRecord {
  recordId: string;
  lineNumber: number;
  pageNumber?: number;
  rawLine: string;
  stackTrace?: string;
  timestampRaw: string | null;
  timestampIso: string | null;
  timestampMs: number | null;
  levelRaw: string | null;
  component: string;
  pid: string | null;
  requestId: string | null;
  httpStatus: number | null;
  durationMs: number | null;
  exceptionName: string | null;
  message: string;
  formatDetected: 'json' | 'csv' | 'syslog' | 'clf' | 'standard' | 'unstructured';
}

export interface ClassifiedLogRecord extends ParsedLogRecord {
  kind: RecordKind;
  severity: LogSeverity;
  severitySource: SeveritySource;
  category: ErrorCategory | null;
  detectionReason: string;
  normalizedSignature: string;
  groupId: string | null;
  anomalyScore: number | null;
  isAnomaly: boolean;
  mlClusterId?: number;
  mlPredictedCategory?: string;
  mlPredictionConfidence?: number;
}

export interface ErrorGroup {
  groupId: string;
  errorId: string;
  representativeMessage: string;
  normalizedPattern: string;
  severity: LogSeverity;
  severitySource: SeveritySource;
  category: ErrorCategory;
  kind: 'error' | 'warning';
  occurrenceCount: number;
  firstTimestamp: string | null;
  lastTimestamp: string | null;
  components: string[];
  primaryComponent: string;
  detectionReason: string;
  status: 'Active' | 'Investigating' | 'Anomaly Flagged';
  sampleRecords: {
    recordId: string;
    lineNumber: number;
    pageNumber?: number;
    rawLine: string;
    stackTrace?: string;
    timestampIso: string | null;
    component: string;
    severity: LogSeverity;
    severitySource: SeveritySource;
  }[];
  relatedRecordIds: string[];
}

export interface RootCauseHypothesis {
  groupId: string;
  errorId: string;
  kind?: 'error' | 'warning';
  errorDescription: string;
  detectionReason: string;
  affectedComponent: string;
  occurrenceCount: number;
  severity: LogSeverity;
  category: ErrorCategory;
  possibleCause: string;
  evidence: string[];
  potentialImpact: string;
  investigationSteps: string[];
  suggestedResolution: string;
  evidenceSufficiency: 'High' | 'Moderate' | 'Limited';
}

export interface CandidateIncident {
  incidentId: string;
  title: string;
  startTime: string | null;
  endTime: string | null;
  relatedRecordCount: number;
  mainComponent: string;
  categories: ErrorCategory[];
  severity: LogSeverity;
  sharedIdentifiers: string[];
  evidence: string[];
  possibleExplanation: string;
}

export interface AnomalyFinding {
  anomalyId: string;
  type: 'Record Outlier' | 'Frequency Spike' | 'Component Burst';
  timestamp: string | null;
  component: string;
  score: number;
  description: string;
  evidenceLineNumbers: number[];
  disclaimer: string;
}

export interface MlModelSummary {
  name: string;
  version: string;
  artifactSha256: string | null;
  evaluationType: string;
  threshold: number;
  trainingEvaluation: {
    datasetRecords: number;
    validationRecords: number;
    holdoutRecords: number;
    holdoutFlaggedCount: number;
    holdoutFlaggedFraction: number;
    kMeansHoldoutSilhouette: number | null;
    kMeansValidationSilhouette: number | null;
    trainingSeconds: number;
    labelAvailability: string;
    featureGroups: string[];
  };
}

export interface MlClusterSummary {
  clusterId: number;
  recordCount: number;
}

export interface TimelineBucket {
  bucketLabel: string;
  bucketIso: string;
  totalCount: number;
  errorCount: number;
  warningCount: number;
  criticalCount: number;
  isSpike: boolean;
}

export interface ComponentStat {
  component: string;
  totalRecords: number;
  errorCount: number;
  warningCount: number;
  criticalCount: number;
  mostFrequentError: string;
  firstOccurrence: string | null;
  lastOccurrence: string | null;
}

export type ModuleExecutionStatus = 'ACTIVE' | 'COMPLETED' | 'PROCESSING' | 'FAILED' | 'NOT RUN';

export interface PipelineModuleReport {
  id: string;
  order: number;
  name: string;
  sourceFile: string;
  description: string;
  implemented: boolean;
  status: ModuleExecutionStatus;
  executionResult: string;
  durationMs: number | null;
}

export interface ExtractionStats {
  rawLinesExtracted: number;
  parsedRecords: number;
  mergedContinuationLines: number;
  skippedLines: number;
  extractionStatus: 'completed' | 'failed';
}

export interface KindDistributionItem {
  name: 'ERROR' | 'WARNING' | 'INFO' | 'DEBUG';
  count: number;
  percentage: number;
}

export interface ComponentVolumeStat {
  component: string;
  totalRecords: number;
  errorCount: number;
  warningCount: number;
  infoCount: number;
  debugCount: number;
  percentageOfTotal: number;
}

export interface AnalysisSummaryStats {
  totalLogEntries: number;
  totalErrors: number;
  totalWarnings: number;
  totalCriticalEvents: number;
  totalInfoRecords: number;
  totalInfoOnlyRecords?: number;
  totalDebugRecords?: number;
  uniqueErrorCategories: number;
  uniqueAffectedComponents: number;
  totalUniqueComponents?: number;
  uniqueErrorGroups: number;
  uniqueWarningGroups?: number;
  anomalyCount: number;
  incidentCount: number;
  firstErrorTime: string | null;
  lastErrorTime: string | null;
  repeatedIntervalsCount: number;
  hasTimestamps: boolean;
  explicitSeverityCount: number;
  inferredSeverityCount: number;
}

export interface CompleteAnalysisResult {
  analysisId: string;
  fileName: string;
  fileType: SupportedFileType;
  fileSizeBytes: number;
  analyzedAt: string;
  status: 'completed' | 'failed';
  processingDurationMs?: number;
  pageCount?: number;
  canRerun: boolean;
  extractionStats?: ExtractionStats;
  extractionNotes: string[];
  summaryText: string;
  stats: AnalysisSummaryStats;
  severityDistribution: { name: string; count: number }[];
  kindDistribution?: KindDistributionItem[];
  categoryDistribution: { name: string; count: number }[];
  timeline: TimelineBucket[];
  componentAnalysis: ComponentStat[];
  componentVolume?: ComponentVolumeStat[];
  pipelineModules?: PipelineModuleReport[];
  errorGroups: ErrorGroup[];
  warningGroups?: ErrorGroup[];
  rootCauseHypotheses: RootCauseHypothesis[];
  incidents: CandidateIncident[];
  anomalies: AnomalyFinding[];
  mlModel?: MlModelSummary;
  mlClusters?: MlClusterSummary[];
  records: ClassifiedLogRecord[];
}

export interface AnalysisHistoryItem {
  analysisId: string;
  fileName: string;
  fileType: SupportedFileType;
  fileSizeBytes: number;
  analyzedAt: string;
  status: 'completed' | 'failed';
  processingDurationMs?: number;
  totalRecords: number;
  errorCount: number;
  warningCount: number;
  criticalCount: number;
  uniqueCategories: number;
  summaryText: string;
  canRerun: boolean;
}

export interface JobProgressState {
  jobId: string;
  analysisId: string;
  fileName: string;
  stage: ProcessingStage;
  progressPercent: number;
  message: string;
  errorMessage?: string;
  updatedAt: string;
  modules?: PipelineModuleReport[];
}
