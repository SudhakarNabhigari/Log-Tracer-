import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Code2,
  Cpu,
  Crosshair,
  FileSearch,
  FileText,
  GitMerge,
  Layers,
  Link2,
  Loader2,
  PauseCircle,
} from 'lucide-react';
import { formatDurationMs } from '../services/api';
import type { ModuleExecutionStatus, PipelineModuleReport } from '../types/logTracer';

interface PipelineStatusPanelProps {
  modules: PipelineModuleReport[];
  hasActiveAnalysis: boolean;
  isLegacyUntracked?: boolean;
  activeFileName?: string;
}

const MODULE_ICONS: Record<string, typeof FileText> = {
  extraction: FileText,
  parsing: Code2,
  'error-detection': AlertTriangle,
  'ml-inference': Cpu,
  'anomaly-detection': Activity,
  'nlp-clustering': GitMerge,
  'incident-correlation': Link2,
  'root-cause': Crosshair,
  'summary-generation': FileSearch,
};

function getStatusDisplay(status: ModuleExecutionStatus): {
  label: string;
  textClass: string;
  surfaceClass: string;
  Icon: typeof CheckCircle2;
  spin?: boolean;
} {
  switch (status) {
    case 'COMPLETED':
      return {
        label: 'COMPLETED',
        textClass: 'text-emerald-700',
        surfaceClass: 'bg-[#ECFDF5] border-emerald-200',
        Icon: CheckCircle2,
      };
    case 'PROCESSING':
      return {
        label: 'PROCESSING',
        textClass: 'text-[#1769FF]',
        surfaceClass: 'bg-[#EEF4FF] border-[#DCE8FA]',
        Icon: Loader2,
        spin: true,
      };
    case 'FAILED':
      return {
        label: 'FAILED',
        textClass: 'text-red-700',
        surfaceClass: 'bg-red-50 border-red-200',
        Icon: AlertCircle,
      };
    case 'ACTIVE':
      return {
        label: 'ACTIVE',
        textClass: 'text-[#1769FF]',
        surfaceClass: 'bg-[#EEF4FF] border-[#DCE8FA]',
        Icon: Cpu,
      };
    case 'NOT RUN':
    default:
      return {
        label: 'NOT RUN',
        textClass: 'text-slate-600',
        surfaceClass: 'bg-slate-100 border-slate-200',
        Icon: PauseCircle,
      };
  }
}

export function PipelineStatusPanel({
  modules,
  hasActiveAnalysis,
  isLegacyUntracked = false,
  activeFileName,
}: PipelineStatusPanelProps) {
  const completedCount = modules.filter((m) => m.status === 'COMPLETED').length;
  const activeCount = modules.filter((m) => m.implemented).length;
  const failedCount = modules.filter((m) => m.status === 'FAILED').length;

  return (
    <section className="bg-white border border-[#DCE8FA] rounded-xl overflow-hidden shadow-2xs">
      <div className="px-5 py-4 border-b border-[#DCE8FA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#EEF4FF] border border-[#DCE8FA] flex items-center justify-center shrink-0 mt-0.5">
            <Layers className="w-4 h-4 text-[#1769FF]" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#10264D]">
              NLP Processing Pipeline
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {hasActiveAnalysis
                ? isLegacyUntracked
                  ? `Showing backend module implementation status for ${activeFileName || 'selected file'}. Re-run analysis to record per-module timings.`
                  : `Module implementation and execution telemetry for ${activeFileName || 'latest upload'}.`
                : 'All 9 extraction, ML, and analysis modules are active and ready to execute on upload.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums shrink-0">
          <span className="text-slate-600">
            Implemented:{' '}
            <strong className="text-[#10264D] font-semibold">
              {activeCount}/{modules.length} Active
            </strong>
          </span>
          <span className="text-[#DCE8FA]" aria-hidden="true">
            |
          </span>
          {completedCount === modules.length && modules.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ECFDF5] border border-emerald-200 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Executed: {completedCount}/{modules.length} Completed</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F4F8FF] border border-[#DCE8FA] text-[#1769FF] font-semibold">
              <span>Executed: {completedCount}/{modules.length} Completed</span>
            </span>
          )}
          {failedCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 font-semibold">
              {failedCount} Failed
            </span>
          )}
        </div>
      </div>

      {/* 8-module connected pipeline strip matching reference screenshot */}
      <div className="p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
          {modules.map((mod) => {
            const meta = getStatusDisplay(mod.status);
            const StatusIcon = meta.Icon;
            const ModuleIcon = MODULE_ICONS[mod.id] || Layers;

            return (
              <div
                key={mod.id}
                title={`${mod.description} — ${mod.executionResult}`}
                className="bg-[#FAFBFD] hover:bg-white border border-[#DCE8FA] rounded-xl p-3 flex flex-col justify-between transition-colors"
              >
                <div>
                  <div className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#EBF2FF] border border-[#DCE8FA] flex items-center justify-center shrink-0">
                      <ModuleIcon className="w-4 h-4 text-[#1769FF]" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[11px] font-mono text-slate-400 tabular-nums leading-none">
                        {String(mod.order).padStart(2, '0')}
                      </span>
                      <h3 className="text-xs font-bold text-[#10264D] leading-snug mt-1">
                        {mod.name}
                      </h3>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] text-slate-500 leading-snug line-clamp-2">
                    {mod.executionResult}
                  </p>
                </div>

                <div className="mt-3 pt-2.5 border-t border-[#E6EEF9] space-y-1.5">
                  <div
                    className={`w-full inline-flex items-center justify-center gap-1 px-2 py-1 border rounded-full text-[10px] font-mono font-semibold whitespace-nowrap ${meta.surfaceClass} ${meta.textClass}`}
                  >
                    <StatusIcon
                      className={`w-3 h-3 shrink-0 ${meta.spin ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{meta.label}</span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                    <span className="truncate">{mod.sourceFile.split('/').pop()}</span>
                    <span className="shrink-0 text-slate-500">
                      {formatDurationMs(mod.durationMs)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
