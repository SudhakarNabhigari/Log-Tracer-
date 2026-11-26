import { useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { formatBytes, uploadAndAnalyzeWithProgress } from '../services/api';
import type { CompleteAnalysisResult, JobProgressState, ProcessingStage } from '../types/logTracer';

interface UploadPageProps {
  onAnalysisComplete: (result: CompleteAnalysisResult) => void;
}

const ACCEPTED_EXTENSIONS = ['.pdf', '.log', '.txt', '.csv'];
const MAX_SIZE_BYTES = 25 * 1024 * 1024;

const PIPELINE_STEPS: Array<{ id: ProcessingStage; label: string }> = [
  { id: 'uploading', label: 'Uploading' },
  { id: 'extracting', label: 'Extracting' },
  { id: 'parsing', label: 'Parsing' },
  { id: 'analyzing', label: 'Analyzing' },
  { id: 'grouping', label: 'Grouping errors' },
  { id: 'generating', label: 'Generating results' },
  { id: 'completed', label: 'Completed' },
];

export function UploadPage({ onAnalysisComplete }: UploadPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [jobState, setJobState] = useState<JobProgressState | null>(null);
  const [processingError, setProcessingError] = useState<string | null>(null);

  const validateAndSelectFile = (file: File) => {
    setValidationError(null);
    setProcessingError(null);
    setJobState(null);
    setUploadPercent(0);

    const lower = file.name.toLowerCase();
    const hasValidExt = ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!hasValidExt) {
      setSelectedFile(null);
      setValidationError(
        `Unsupported file type for "${file.name}". Please upload a .pdf, .log, .txt, or .csv file.`
      );
      return;
    }

    if (file.size === 0) {
      setSelectedFile(null);
      setValidationError(`"${file.name}" is empty (0 bytes). Please select a file containing log records.`);
      return;
    }

    if (file.size > MAX_SIZE_BYTES) {
      setSelectedFile(null);
      setValidationError(
        `"${file.name}" (${formatBytes(file.size)}) exceeds the 25 MB upload limit.`
      );
      return;
    }

    setSelectedFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (isProcessing) return;

    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      validateAndSelectFile(dropped);
    }
  };

  const handleAnalyze = async () => {
    if (!selectedFile || isProcessing) return;
    setIsProcessing(true);
    setProcessingError(null);
    setUploadPercent(0);
    setJobState({
      jobId: 'pending',
      analysisId: '',
      fileName: selectedFile.name,
      stage: 'uploading',
      progressPercent: 0,
      message: 'Uploading log file to analysis engine...',
      updatedAt: new Date().toISOString(),
    });

    try {
      const result = await uploadAndAnalyzeWithProgress(
        selectedFile,
        (pct) => setUploadPercent(pct),
        (stage) => setJobState(stage)
      );
      onAnalysisComplete(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to process the uploaded log file.';
      setProcessingError(msg);
      setJobState((prev) =>
        prev
          ? {
              ...prev,
              stage: 'failed',
              message: msg,
            }
          : null
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const currentStageIndex = jobState
    ? PIPELINE_STEPS.findIndex((s) => s.id === jobState.stage)
    : -1;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Upload Server Log File
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Upload a PDF document or raw server log (.log, .txt, .csv) to run text extraction,
          error detection, TF-IDF similarity grouping, and anomaly scanning.
        </p>
      </div>

      {/* Drag and Drop Area */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div
          onDragEnter={(e) => {
            e.preventDefault();
            if (!isProcessing) setDragActive(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!isProcessing) setDragActive(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragActive(false);
          }}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-lg p-10 text-center transition-colors ${
            dragActive
              ? 'border-blue-600 bg-blue-50/50'
              : 'border-slate-300 hover:border-slate-400 bg-slate-50/50'
          }`}
        >
          <UploadCloud className="w-10 h-10 text-blue-600 mx-auto mb-3" aria-hidden="true" />
          <p className="text-base font-medium text-slate-900">
            Drag and drop your server log file here
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Accepted formats: PDF (.pdf), LOG (.log), TXT (.txt), CSV (.csv) · Maximum size 25 MB
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.log,.txt,.csv,application/pdf,text/plain,text/csv"
            disabled={isProcessing}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) validateAndSelectFile(f);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div className="mt-5">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
            >
              Browse Files
            </button>
          </div>
        </div>

        {/* Selected File Bar */}
        {selectedFile && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="flex items-center gap-3 min-w-0">
              <FileText className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-mono font-medium text-slate-900 truncate">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {formatBytes(selectedFile.size)}
                  <span className="mx-1.5">·</span>
                  {selectedFile.name.split('.').pop()?.toUpperCase()}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => {
                  setSelectedFile(null);
                  setJobState(null);
                  setProcessingError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-600 disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Remove</span>
              </button>

              <button
                type="button"
                disabled={isProcessing}
                onClick={handleAnalyze}
                className="inline-flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {isProcessing && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{isProcessing ? 'Analyzing...' : 'Analyze Logs'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Validation or Processing Error */}
        {(validationError || processingError) && (
          <div
            role="alert"
            className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3 text-sm text-red-800"
          >
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Unable to Process File</p>
              <p className="mt-1 leading-relaxed">{validationError || processingError}</p>
            </div>
          </div>
        )}

        {/* Live Backend Processing Pipeline Tracker */}
        {jobState && (
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-800">{jobState.message}</span>
              <span className="font-mono tabular-nums text-slate-600">
                {jobState.stage === 'failed'
                  ? 'Failed'
                  : jobState.stage === 'uploading'
                  ? `${uploadPercent}%`
                  : `${jobState.progressPercent}%`}
              </span>
            </div>

            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  jobState.stage === 'failed'
                    ? 'bg-red-600'
                    : jobState.stage === 'completed'
                    ? 'bg-emerald-600'
                    : 'bg-blue-600'
                }`}
                style={{
                  width: `${
                    jobState.stage === 'failed'
                      ? 100
                      : jobState.stage === 'uploading'
                      ? Math.max(4, Math.round(uploadPercent * 0.2))
                      : jobState.progressPercent
                  }%`,
                }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-1">
              {PIPELINE_STEPS.map((step, idx) => {
                const isDone =
                  jobState.stage === 'completed' ||
                  (currentStageIndex > idx && jobState.stage !== 'failed');
                const isCurrent = jobState.stage === step.id && jobState.stage !== 'completed';
                const isFailed = jobState.stage === 'failed' && isCurrent;

                return (
                  <div
                    key={step.id}
                    className={`px-2.5 py-2 rounded border text-xs flex items-center gap-1.5 ${
                      isFailed
                        ? 'border-red-300 bg-red-50 text-red-700'
                        : isDone
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                        : isCurrent
                        ? 'border-blue-300 bg-blue-50 text-blue-800 font-medium'
                        : 'border-slate-200 bg-white text-slate-400'
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                    ) : isCurrent && !isFailed ? (
                      <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0" aria-hidden="true" />
                    ) : null}
                    <span className="truncate">{step.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Supported Formats & Edge Cases Reference */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <h2 className="text-sm font-semibold text-slate-900">What Log Tracer Checks Automatically</h2>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-600 leading-relaxed">
          <div>
            <p className="font-medium text-slate-800">Multi-Format Log Support</p>
            <p className="mt-1">
              Parses ISO-8601, syslog, Apache/Nginx CLF, structured JSON lines, CSV tables,
              bracketed application logs, and multiline Python/Java/Node stack traces.
            </p>
          </div>
          <div>
            <p className="font-medium text-slate-800">PDF &amp; Edge-Case Protection</p>
            <p className="mt-1">
              Detects password-protected PDFs, corrupted headers, and image-only scanned PDFs
              without fabricating log lines. Logs missing timestamps or severity tags are safely
              analyzed with explicit vs. inferred attribution.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
