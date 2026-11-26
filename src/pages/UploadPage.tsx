import { useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  ScrollText,
  ShieldCheck,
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

const FORMAT_BADGES = [
  { label: 'PDF (.pdf)', Icon: FileText },
  { label: 'LOG (.log)', Icon: FileCode2 },
  { label: 'TXT (.txt)', Icon: ScrollText },
  { label: 'CSV (.csv)', Icon: FileSpreadsheet },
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
      setValidationError(
        `"${file.name}" is empty (0 bytes). Please select a file containing log records.`
      );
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
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Page Header with Layered Log File Illustration */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-5 py-2">
        <div className="shrink-0 flex items-center justify-center" aria-hidden="true">
          <svg
            width="92"
            height="76"
            viewBox="0 0 92 76"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <ellipse cx="46" cy="68" rx="38" ry="6" fill="#DCE8FA" fillOpacity="0.65" />
            <rect
              x="24"
              y="10"
              width="38"
              height="48"
              rx="6"
              fill="#E5EEFB"
              stroke="#C5DBFB"
              strokeWidth="1.5"
            />
            <rect
              x="30"
              y="6"
              width="38"
              height="48"
              rx="6"
              fill="#FFFFFF"
              stroke="#BBD4FA"
              strokeWidth="1.5"
            />
            <path d="M56 6L68 18H58C56.8954 18 56 17.1046 56 16V6Z" fill="#DCE8FA" />
            <rect x="37" y="21" width="23" height="3" rx="1.5" fill="#DCE8FA" />
            <rect x="37" y="28" width="19" height="3" rx="1.5" fill="#DCE8FA" />
            <rect x="37" y="35" width="15" height="3" rx="1.5" fill="#DCE8FA" />
            <rect x="16" y="21" width="28" height="16" rx="4" fill="#1769FF" />
            <text
              x="30"
              y="32"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="8.5"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              LOG
            </text>
            <path
              d="M54 63H70C74.4183 63 78 59.4183 78 55C78 51.011 75.0806 47.7037 71.2636 47.1003C70.119 41.902 65.487 38 59.95 38C53.5711 38 48.4 43.1711 48.4 49.55C48.4 49.845 48.411 50.1375 48.4327 50.427C45.3679 51.2392 43.1 54.0315 43.1 57.35C43.1 60.4704 45.6296 63 48.75 63H54Z"
              fill="#1769FF"
            />
            <path
              d="M60.5 57.5V47.5M60.5 47.5L56.5 51.5M60.5 47.5L64.5 51.5"
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <div className="hidden sm:block w-px h-14 bg-[#DCE8FA]" aria-hidden="true" />

        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#10264D]">
            Upload Server <span className="text-[#1769FF]">Log File</span>
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl leading-relaxed">
            Upload a PDF document or raw server log (.log, .txt, .csv) to run text extraction,
            error detection, TF-IDF similarity grouping, and anomaly scanning.
          </p>
        </div>
      </div>

      {/* Drag and Drop Upload Card */}
      <section className="bg-white border border-[#DCE8FA] rounded-2xl p-5 shadow-2xs space-y-5">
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
          className={`relative overflow-hidden border-2 border-dashed rounded-xl px-6 py-12 text-center transition-colors ${
            dragActive
              ? 'border-[#1769FF] bg-[#E8F1FF]'
              : 'border-[#93B8FF] hover:border-[#1769FF] bg-gradient-to-b from-[#F9FBFF] to-[#EEF5FF]'
          }`}
        >
          {/* Decorative soft bottom blue wave inside dropzone */}
          <svg
            className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-24 opacity-60"
            viewBox="0 0 800 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M0,45 C140,10 260,80 420,45 C560,15 690,65 800,30 L800,100 L0,100 Z"
              fill="#DCE8FA"
              fillOpacity="0.55"
            />
            <path
              d="M0,65 C180,35 320,90 520,55 C660,30 740,75 800,50 L800,100 L0,100 Z"
              fill="#C7DDFC"
              fillOpacity="0.45"
            />
          </svg>

          <div className="relative z-10">
            <UploadCloud
              className="w-12 h-12 text-[#1769FF] mx-auto mb-3 stroke-[1.75]"
              aria-hidden="true"
            />
            <p className="text-lg font-bold text-[#10264D]">
              Drag and drop your server log file here
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              Accepted formats: PDF (.pdf), LOG (.log), TXT (.txt), CSV (.csv) • Maximum size 25 MB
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
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-[#1769FF] to-[#1E75FF] hover:from-[#0F56DB] hover:to-[#1769FF] text-white text-sm font-semibold rounded-lg shadow-md shadow-[#1769FF]/25 transition-all disabled:opacity-50"
              >
                <FolderOpen className="w-4 h-4" aria-hidden="true" />
                <span>Browse Files</span>
              </button>
            </div>
          </div>
        </div>

        {/* Selected File Bar */}
        {selectedFile && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-[#F4F8FF] border border-[#DCE8FA] rounded-xl">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-[#E5EEFB] border border-[#C9DDFB] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5 text-[#1769FF]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-mono font-semibold text-[#10264D] truncate">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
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
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-red-600 disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Remove</span>
              </button>

              <button
                type="button"
                disabled={isProcessing}
                onClick={handleAnalyze}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1769FF] hover:bg-[#0F56DB] text-white text-sm font-semibold rounded-lg shadow-sm shadow-[#1769FF]/20 transition-colors disabled:opacity-60 whitespace-nowrap"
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
            className="p-4 bg-[#FFF5F5] border border-[#FECACA] rounded-xl flex items-start gap-3 text-sm text-red-800"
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
          <div className="pt-4 border-t border-[#DCE8FA] space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#10264D]">{jobState.message}</span>
              <span className="font-mono tabular-nums font-semibold text-[#1769FF]">
                {jobState.stage === 'failed'
                  ? 'Failed'
                  : jobState.stage === 'uploading'
                  ? `${uploadPercent}%`
                  : `${jobState.progressPercent}%`}
              </span>
            </div>

            <div className="w-full h-2 bg-[#EBF2FF] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  jobState.stage === 'failed'
                    ? 'bg-red-600'
                    : jobState.stage === 'completed'
                    ? 'bg-emerald-600'
                    : 'bg-[#1769FF]'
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
                    className={`px-2.5 py-2 rounded-lg border text-xs flex items-center gap-1.5 ${
                      isFailed
                        ? 'border-red-300 bg-[#FFF5F5] text-red-700'
                        : isDone
                        ? 'border-emerald-200 bg-[#ECFDF5] text-emerald-800'
                        : isCurrent
                        ? 'border-[#93B8FF] bg-[#EEF4FF] text-[#1769FF] font-semibold'
                        : 'border-[#DCE8FA] bg-white text-slate-400'
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                    ) : isCurrent && !isFailed ? (
                      <Loader2 className="w-3.5 h-3.5 text-[#1769FF] animate-spin shrink-0" aria-hidden="true" />
                    ) : null}
                    <span className="truncate">{step.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* What Log Tracer Checks Automatically */}
      <section className="bg-white border border-[#DCE8FA] rounded-2xl p-6 shadow-2xs space-y-5">
        <div className="flex items-center gap-2.5">
          <Layers className="w-5 h-5 text-[#1769FF] shrink-0" aria-hidden="true" />
          <h2 className="text-base font-bold text-[#10264D]">
            What Log Tracer Checks Automatically
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#F8FBFF] border border-[#DCE8FA] rounded-xl p-4 flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#E8F1FF] border border-[#D4E4FC] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-[#1769FF]" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#10264D]">Multi-Format Log Support</h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Parses ISO-8601, syslog, Apache/Nginx CLF, structured JSON lines, CSV tables,
                bracketed application logs, and multiline Python/Java/Node stack traces.
              </p>
            </div>
          </div>

          <div className="bg-[#F8FBFF] border border-[#DCE8FA] rounded-xl p-4 flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#E8F1FF] border border-[#D4E4FC] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#1769FF]" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#10264D]">PDF &amp; Edge-Case Protection</h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Detects password-protected PDFs, corrupted headers, and image-only scanned PDFs
                without fabricating log lines. Logs missing timestamps or severity tags are safely
                analyzed with explicit vs. inferred attribution.
              </p>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-[#EDF3FC] grid grid-cols-2 sm:grid-cols-4 gap-3 sm:divide-x sm:divide-[#DCE8FA]">
          {FORMAT_BADGES.map(({ label, Icon }) => (
            <div
              key={label}
              className="flex items-center justify-center gap-2 py-1 text-xs font-semibold text-[#10264D]"
            >
              <Icon className="w-4 h-4 text-[#1769FF] shrink-0" aria-hidden="true" />
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
