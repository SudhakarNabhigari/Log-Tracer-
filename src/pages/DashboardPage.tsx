import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  History,
  Info,
  Layers,
  Play,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  UploadCloud,
  Zap,
} from 'lucide-react';
import {
  ComponentVolumeCard,
  SeverityDonutChart,
} from '../components/ChartsSection';
import { PipelineStatusPanel } from '../components/PipelineStatusPanel';
import type { AppRoute } from '../components/SidebarLayout';
import {
  formatBytes,
  formatDurationMs,
  formatTimestampDisplay,
  fetchModelPerformance,
  getExportUrl,
  retrainModels,
} from '../services/api';
import type {
  AnalysisHistoryItem,
  CompleteAnalysisResult,
  ComponentVolumeStat,
  KindDistributionItem,
  PipelineModuleReport,
  SupportedFileType,
} from '../types/logTracer';

interface DashboardPageProps {
  history: AnalysisHistoryItem[];
  activeAnalysis: CompleteAnalysisResult | null;
  pipelineModules: PipelineModuleReport[];
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onNavigate: (route: AppRoute) => void;
  onSelectAnalysis: (analysisId: string) => void;
}

function getFileFormatIcon(fileType: SupportedFileType) {
  switch (fileType) {
    case 'csv':
      return FileSpreadsheet;
    case 'pdf':
      return FileText;
    case 'log':
      return FileCode2;
    default:
      return ScrollText;
  }
}

function deriveKindDistribution(analysis: CompleteAnalysisResult): KindDistributionItem[] {
  if (analysis.kindDistribution && analysis.kindDistribution.length > 0) {
    return analysis.kindDistribution;
  }
  const total = analysis.records.length;
  if (total === 0) return [];
  let errorCount = 0;
  let warningCount = 0;
  let infoCount = 0;
  let debugCount = 0;
  for (const r of analysis.records) {
    if (r.kind === 'error') errorCount += 1;
    else if (r.kind === 'warning') warningCount += 1;
    else if (r.kind === 'debug') debugCount += 1;
    else infoCount += 1;
  }
  const items: KindDistributionItem[] = [
    { name: 'ERROR', count: errorCount, percentage: Number(((errorCount / total) * 100).toFixed(1)) },
    { name: 'WARNING', count: warningCount, percentage: Number(((warningCount / total) * 100).toFixed(1)) },
    { name: 'INFO', count: infoCount, percentage: Number(((infoCount / total) * 100).toFixed(1)) },
  ];
  if (debugCount > 0) {
    items.push({
      name: 'DEBUG',
      count: debugCount,
      percentage: Number(((debugCount / total) * 100).toFixed(1)),
    });
  }
  return items;
}

function deriveComponentVolume(analysis: CompleteAnalysisResult): ComponentVolumeStat[] {
  if (analysis.componentVolume && analysis.componentVolume.length > 0) {
    return analysis.componentVolume;
  }
  const total = analysis.records.length;
  if (total === 0) return [];
  const map = new Map<
    string,
    { total: number; errors: number; warnings: number; infos: number; debugs: number }
  >();
  for (const r of analysis.records) {
    let entry = map.get(r.component);
    if (!entry) {
      entry = { total: 0, errors: 0, warnings: 0, infos: 0, debugs: 0 };
      map.set(r.component, entry);
    }
    entry.total += 1;
    if (r.kind === 'error') entry.errors += 1;
    else if (r.kind === 'warning') entry.warnings += 1;
    else if (r.kind === 'debug') entry.debugs += 1;
    else entry.infos += 1;
  }
  return Array.from(map.entries())
    .map(([component, e]) => ({
      component,
      totalRecords: e.total,
      errorCount: e.errors,
      warningCount: e.warnings,
      infoCount: e.infos,
      debugCount: e.debugs,
      percentageOfTotal: Number(((e.total / total) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.totalRecords - a.totalRecords);
}

function formatDeltaLabel(current: number, previous: number | undefined): string | null {
  if (previous === undefined) return null;
  const diff = current - previous;
  if (diff === 0) return 'Same as previous';
  const sign = diff > 0 ? '+' : '';
  return `${sign}${diff.toLocaleString()} vs previous`;
}

export function DashboardPage({
  history,
  activeAnalysis,
  pipelineModules,
  loading,
  refreshing,
  onRefresh,
  onNavigate,
  onSelectAnalysis,
}: DashboardPageProps) {
  const [modelPerformance, setModelPerformance] = useState<Awaited<ReturnType<typeof fetchModelPerformance>> | null>(null);
  const [modelTraining, setModelTraining] = useState(false);
  const [modelTrainingMessage, setModelTrainingMessage] = useState<string | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void fetchModelPerformance().then((value) => { if (active) { setModelPerformance(value); setModelError(null); } }).catch((error: unknown) => { if (active) { setModelPerformance(null); setModelError(error instanceof Error ? error.message : 'Model status unavailable.'); } });
    return () => { active = false; };
  }, []);
  const handleRetrainModels = async () => {
    setModelTraining(true);
    setModelTrainingMessage(null);
    try {
      setModelPerformance(await retrainModels());
      setModelError(null);
      setModelTrainingMessage('Training and evaluation completed from the local development dataset.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Model training failed.';
      setModelError(message);
      setModelTrainingMessage(message);
    } finally {
      setModelTraining(false);
    }
  };
  const kindDistribution = useMemo(
    () => (activeAnalysis ? deriveKindDistribution(activeAnalysis) : []),
    [activeAnalysis]
  );

  const componentVolume = useMemo(
    () => (activeAnalysis ? deriveComponentVolume(activeAnalysis) : []),
    [activeAnalysis]
  );

  const previousItem = useMemo(() => {
    if (!activeAnalysis || history.length < 2) return undefined;
    const idx = history.findIndex((h) => h.analysisId === activeAnalysis.analysisId);
    if (idx >= 0 && idx + 1 < history.length) {
      return history[idx + 1];
    }
    return undefined;
  }, [activeAnalysis, history]);

  if (loading && !activeAnalysis && history.length === 0) {
    return (
      <div className="space-y-5">
        <div className="h-16 bg-white border border-[#DCE8FA] rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white border border-[#DCE8FA] rounded-xl p-5 h-24 animate-pulse" />
          ))}
        </div>
        <div className="bg-white border border-[#DCE8FA] rounded-xl p-6 h-64 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* A. Dashboard Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#EEF4FF] to-[#DCE8FA] border border-[#C9DDFB] flex items-center justify-center shrink-0">
            <FileCode2 className="w-5 h-5 text-[#1769FF]" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-2xl font-bold text-[#10264D] tracking-tight">
                Log Analytics Overview
              </h1>
              {activeAnalysis && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-[#DCE8FA] text-xs font-mono tabular-nums text-slate-600 shadow-2xs">
                  <Calendar className="w-3.5 h-3.5 text-[#1769FF]" aria-hidden="true" />
                  <span>Latest analysis: {formatTimestampDisplay(activeAnalysis.analyzedAt)}</span>
                </span>
              )}
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              Monitor, analyze, and understand your server logs.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#DCE8FA] hover:bg-[#F4F8FF] text-[#10264D] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-2xs disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#1769FF] ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1769FF] hover:bg-[#0F56DB] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-sm shadow-[#1769FF]/20"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Analyze New File</span>
          </button>
        </div>
      </div>

      {modelPerformance && (
        <section className="bg-white border border-[#DCE8FA] rounded-xl p-5 shadow-2xs" aria-label="Machine learning model status and evaluation">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
            <div>
              <h2 className="text-base font-bold text-[#10264D]">Machine Learning Model Management</h2>
              <p className="mt-1 text-xs text-slate-500">Isolation Forest anomaly detection · K-Means log clustering · {modelPerformance.version}</p>
              <p className="mt-2 text-xs text-slate-600">Trained {formatTimestampDisplay(modelPerformance.trainedAt)} on {modelPerformance.dataset.name} ({modelPerformance.dataset.records.toLocaleString()} {modelPerformance.dataset.labels} records).</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div><p className="text-[11px] text-slate-500">Train / validation / test</p><p className="mt-1 font-mono font-bold text-[#10264D]">{modelPerformance.trainingMetrics.trainRecords.toLocaleString()} / {modelPerformance.trainingMetrics.validationRecords.toLocaleString()} / {modelPerformance.trainingMetrics.holdoutRecords.toLocaleString()}</p></div>
              <div><p className="text-[11px] text-slate-500">Test records above score rule</p><p className="mt-1 font-mono font-bold text-[#10264D]">{modelPerformance.trainingMetrics.isolationForest.holdoutFlaggedCount.toLocaleString()} ({(modelPerformance.trainingMetrics.isolationForest.holdoutFlaggedFraction * 100).toFixed(1)}%)</p></div>
              <div><p className="text-[11px] text-slate-500">K-Means test silhouette</p><p className="mt-1 font-mono font-bold text-[#10264D]">{modelPerformance.trainingMetrics.kMeans.holdoutSilhouette?.toFixed(3) ?? 'Unavailable'}</p></div>
              <div><p className="text-[11px] text-slate-500">Clusters in selected analysis</p><p className="mt-1 font-mono font-bold text-[#10264D]">{activeAnalysis?.mlClusters?.length ?? '—'}</p></div>
            </div>
            <button type="button" onClick={handleRetrainModels} disabled={modelTraining} className="inline-flex items-center justify-center gap-2 px-3 py-2 bg-[#F4F8FF] border border-[#DCE8FA] text-[#10264D] text-xs font-semibold rounded-lg disabled:opacity-60">
              <RefreshCw className={`w-3.5 h-3.5 ${modelTraining ? 'animate-spin' : ''}`} aria-hidden="true" />
              {modelTraining ? 'Training…' : 'Retrain models'}
            </button>
          </div>
          <p className="mt-3 border-t border-[#EDF3FC] pt-3 text-[11px] text-slate-500">Unsupervised diagnostics only: these figures are not accuracy, precision, recall, or confirmed incident labels. Feature importance is unavailable for this Isolation Forest pipeline.</p>
          {modelPerformance.supervisedEvaluation && (
            <div className="mt-4 overflow-x-auto">
              <h3 className="text-xs font-bold text-[#10264D] mb-2">Supervised algorithm comparison on supplied labels</h3>
              <table className="w-full text-left text-xs">
                <thead><tr className="border-b border-[#DCE8FA] text-slate-500"><th className="py-2 pr-4">Algorithm</th><th className="py-2 px-2">Accuracy</th><th className="py-2 px-2">Precision</th><th className="py-2 px-2">Recall</th><th className="py-2 px-2">F1</th><th className="py-2 px-2">ROC-AUC</th><th className="py-2 px-2">CV F1</th></tr></thead>
                <tbody>{modelPerformance.supervisedEvaluation.models.map((model) => <tr key={model.name} className="border-b border-[#EDF3FC]"><td className="py-2 pr-4 font-semibold text-[#10264D]">{model.name}</td><td className="py-2 px-2 font-mono">{model.accuracy.toFixed(3)}</td><td className="py-2 px-2 font-mono">{model.precisionWeighted.toFixed(3)}</td><td className="py-2 px-2 font-mono">{model.recallWeighted.toFixed(3)}</td><td className="py-2 px-2 font-mono">{model.f1Weighted.toFixed(3)}</td><td className="py-2 px-2 font-mono">{model.rocAuc?.toFixed(3) ?? 'N/A'}</td><td className="py-2 px-2 font-mono">{model.crossValidationF1WeightedMean?.toFixed(3) ?? 'N/A'}</td></tr>)}</tbody>
              </table>
              <p className="mt-2 text-[11px] text-slate-500">{modelPerformance.supervisedEvaluation.sampleCount} labeled records; {modelPerformance.supervisedEvaluation.evaluationMethod}. Metrics are shown only when a local labeled dataset was supplied.</p>
            </div>
          )}
          {modelTrainingMessage && <p role="status" className="mt-2 text-xs text-slate-600">{modelTrainingMessage}</p>}
        </section>
      )}
      {modelError && (
        <section role="alert" className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900">
          Saved ML model status is unavailable: {modelError} Use the documented local training command or retrain after providing the development dataset.
        </section>
      )}

      {/* Empty State when no file has been analyzed yet */}
      {history.length === 0 || !activeAnalysis ? (
        <div className="space-y-6">
          <section className="bg-white border border-[#DCE8FA] rounded-xl p-10 text-center shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-[#EEF4FF] border border-[#DCE8FA] flex items-center justify-center mx-auto mb-3">
              <UploadCloud className="w-6 h-6 text-[#1769FF]" aria-hidden="true" />
            </div>
            <h2 className="font-display text-lg font-bold text-[#10264D]">
              No Log File Uploaded Yet
            </h2>
            <p className="mt-2 text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
              Upload a server log file in PDF, LOG, TXT, or CSV format to populate real-time metrics,
              severity distributions, component breakdowns, and NLP root-cause diagnostics.
            </p>
            <div className="mt-6">
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1769FF] hover:bg-[#0F56DB] text-white text-sm font-semibold rounded-lg transition-colors shadow-sm"
              >
                <span>Upload Your First Log File</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </section>

          <PipelineStatusPanel modules={pipelineModules} hasActiveAnalysis={false} />
        </div>
      ) : (
        <ActiveDashboardContent
          activeAnalysis={activeAnalysis}
          history={history}
          previousItem={previousItem}
          pipelineModules={pipelineModules}
          kindDistribution={kindDistribution}
          componentVolume={componentVolume}
          onNavigate={onNavigate}
          onSelectAnalysis={onSelectAnalysis}
        />
      )}
    </div>
  );
}

interface ActiveDashboardContentProps {
  activeAnalysis: CompleteAnalysisResult;
  history: AnalysisHistoryItem[];
  previousItem?: AnalysisHistoryItem;
  pipelineModules: PipelineModuleReport[];
  kindDistribution: KindDistributionItem[];
  componentVolume: ComponentVolumeStat[];
  onNavigate: (route: AppRoute) => void;
  onSelectAnalysis: (analysisId: string) => void;
}

function ActiveDashboardContent({
  activeAnalysis,
  history,
  previousItem,
  pipelineModules,
  kindDistribution,
  componentVolume,
  onNavigate,
  onSelectAnalysis,
}: ActiveDashboardContentProps) {
  const s = activeAnalysis.stats;
  const FileIcon = getFileFormatIcon(activeAnalysis.fileType);
  const extStats = activeAnalysis.extractionStats;
  const skippedOrMergedCount = extStats
    ? extStats.skippedLines + extStats.mergedContinuationLines
    : null;
  const uniqueComponentCount = s.totalUniqueComponents ?? componentVolume.length;

  const hasTrackedModules =
    Array.isArray(activeAnalysis.pipelineModules) &&
    activeAnalysis.pipelineModules.length > 0;
  const modulesToDisplay = hasTrackedModules
    ? activeAnalysis.pipelineModules!
    : pipelineModules;

  const kpis = [
    {
      label: 'Total Log Events',
      value: s.totalLogEntries.toLocaleString(),
      description: 'Parsed log entries',
      delta: formatDeltaLabel(s.totalLogEntries, previousItem?.totalRecords),
      cardClass: 'bg-white border-[#DCE8FA]',
      iconBg: 'bg-[#EBF2FF] text-[#1769FF]',
      valueClass: 'text-[#10264D]',
      descClass: 'text-slate-500',
      Icon: Layers,
    },
    {
      label: 'Error Count',
      value: s.totalErrors.toLocaleString(),
      description:
        s.totalErrors === 0
          ? 'No errors detected'
          : `${s.totalCriticalEvents} critical event(s)`,
      delta: formatDeltaLabel(s.totalErrors, previousItem?.errorCount),
      cardClass:
        s.totalErrors > 0
          ? 'bg-[#FFF5F5] border-[#FECACA]'
          : 'bg-[#F3FCF7] border-[#BBF7D0]',
      iconBg:
        s.totalErrors > 0
          ? 'bg-red-100 text-red-600'
          : 'bg-emerald-100 text-emerald-600',
      valueClass: s.totalErrors > 0 ? 'text-red-600' : 'text-emerald-700',
      descClass: s.totalErrors > 0 ? 'text-red-700/80' : 'text-emerald-700/80',
      Icon: s.totalErrors > 0 ? AlertOctagon : ShieldCheck,
    },
    {
      label: 'Warning Count',
      value: s.totalWarnings.toLocaleString(),
      description: `${s.uniqueWarningGroups ?? activeAnalysis.warningGroups?.length ?? 0} grouped cluster(s)`,
      delta: formatDeltaLabel(s.totalWarnings, previousItem?.warningCount),
      cardClass:
        s.totalWarnings > 0
          ? 'bg-[#FFF9ED] border-[#FDE6BD]'
          : 'bg-white border-[#DCE8FA]',
      iconBg:
        s.totalWarnings > 0
          ? 'bg-amber-100 text-amber-600'
          : 'bg-slate-100 text-slate-400',
      valueClass: s.totalWarnings > 0 ? 'text-amber-600' : 'text-[#10264D]',
      descClass: s.totalWarnings > 0 ? 'text-amber-700/80' : 'text-slate-500',
      Icon: AlertTriangle,
    },
    {
      label: 'Information Count',
      value: s.totalInfoRecords.toLocaleString(),
      description:
        s.totalDebugRecords && s.totalDebugRecords > 0
          ? `Includes ${s.totalDebugRecords} debug`
          : 'INFO / diagnostic lines',
      delta: null,
      cardClass: 'bg-[#F4F8FF] border-[#DCE8FA]',
      iconBg: 'bg-[#DCE8FA] text-[#1769FF]',
      valueClass: 'text-[#1769FF]',
      descClass: 'text-slate-500',
      Icon: Info,
    },
    {
      label: 'Unique Components',
      value: uniqueComponentCount.toLocaleString(),
      description: `${s.uniqueAffectedComponents} with errors/warnings`,
      delta: null,
      cardClass: 'bg-[#F7F6FF] border-[#E3E0FA]',
      iconBg: 'bg-[#EBE8FC] text-[#5B4CE6]',
      valueClass: 'text-[#10264D]',
      descClass: 'text-slate-500',
      Icon: Layers,
    },
    {
      label: 'Anomalies Detected',
      value: s.anomalyCount.toLocaleString(),
      description:
        s.anomalyCount === 0
          ? 'No statistical outliers'
          : `${s.incidentCount} correlated incident(s)`,
      delta: null,
      cardClass: 'bg-[#F4F8FF] border-[#DCE8FA]',
      iconBg: 'bg-[#E5EEFB] text-[#1769FF]',
      valueClass: s.anomalyCount > 0 ? 'text-[#10264D]' : 'text-emerald-700',
      descClass: s.anomalyCount > 0 ? 'text-[#1769FF]' : 'text-slate-500',
      Icon: Activity,
    },
  ];

  const extractionCompleted =
    (extStats?.extractionStatus || activeAnalysis.status) === 'completed';
  const analysisCompleted = activeAnalysis.status === 'completed';

  return (
    <div className="space-y-5">
      {/* B. Uploaded File Information Bar */}
      <section className="bg-white border border-[#DCE8FA] rounded-xl px-5 py-4 shadow-2xs">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EBF2FF] border border-[#DCE8FA] flex items-center justify-center shrink-0">
              <FileIcon className="w-5 h-5 text-[#1769FF]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-bold text-[#10264D] truncate">
                  {activeAnalysis.fileName}
                </span>
                <span className="text-xs font-mono uppercase text-slate-400">
                  · {activeAnalysis.fileType} · {formatBytes(activeAnalysis.fileSizeBytes)}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                Uploaded: {formatTimestampDisplay(activeAnalysis.analyzedAt)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 xl:gap-6 items-center">
            <div>
              <span className="block text-[11px] text-slate-500">Extraction Status</span>
              <span
                className={`mt-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold border ${
                  extractionCompleted
                    ? 'bg-[#ECFDF5] border-emerald-200 text-emerald-700'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                <span className="uppercase">{extStats?.extractionStatus || activeAnalysis.status}</span>
              </span>
            </div>

            <div>
              <span className="block text-[11px] text-slate-500">Analysis Status</span>
              <span
                className={`mt-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold border ${
                  analysisCompleted
                    ? 'bg-[#ECFDF5] border-emerald-200 text-emerald-700'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                <span className="uppercase">{activeAnalysis.status}</span>
              </span>
            </div>

            <div>
              <span className="block text-[11px] text-slate-500">Lines Extracted</span>
              <span className="block mt-1 text-sm font-bold font-mono tabular-nums text-[#10264D]">
                {extStats
                  ? extStats.rawLinesExtracted.toLocaleString()
                  : s.totalLogEntries.toLocaleString()}
              </span>
            </div>

            <div>
              <span className="block text-[11px] text-slate-500">Parsed Records</span>
              <span className="block mt-1 text-sm font-bold font-mono tabular-nums text-[#10264D]">
                {s.totalLogEntries.toLocaleString()}
              </span>
            </div>

            <div>
              <span className="block text-[11px] text-slate-500">Merged / Skipped</span>
              <span className="block mt-1 text-sm font-bold font-mono tabular-nums text-[#10264D]">
                {skippedOrMergedCount !== null ? skippedOrMergedCount.toLocaleString() : '—'}
              </span>
            </div>

            <div>
              <span className="block text-[11px] text-slate-500">Processing Time</span>
              <span className="block mt-1 text-sm font-bold font-mono tabular-nums text-[#10264D]">
                {formatDurationMs(activeAnalysis.processingDurationMs)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('results')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#10264D] hover:bg-[#0A1A38] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>View Analysis</span>
          </button>
        </div>
      </section>

      {/* C. 6 Compact KPI Cards */}
      <section aria-label="Key Analytics Overview">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
          {kpis.map((kpi) => {
            const Icon = kpi.Icon;
            return (
              <div
                key={kpi.label}
                className={`border rounded-xl p-4 flex items-start gap-3 shadow-2xs ${kpi.cardClass}`}
              >
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${kpi.iconBg}`}
                >
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#10264D] truncate">{kpi.label}</p>
                  <p className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${kpi.valueClass}`}>
                    {kpi.value}
                  </p>
                  <p className={`text-[11px] truncate mt-0.5 ${kpi.descClass}`}>
                    {kpi.description}
                  </p>
                  {kpi.delta && (
                    <p className="text-[10px] font-mono text-slate-400 truncate mt-0.5 tabular-nums">
                      {kpi.delta}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Zero-error notification banner when applicable */}
      {s.totalErrors === 0 && (
        <section className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl px-5 py-3.5 flex items-start gap-3">
          <div className="w-7 h-7 rounded-full bg-emerald-100 flex items-center justify-center shrink-0 mt-0.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#10264D]">
              No errors detected in this file.
            </p>
            <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">
              {activeAnalysis.summaryText}
            </p>
          </div>
        </section>
      )}

      {/* D. NLP Processing Pipeline */}
      <PipelineStatusPanel
        modules={modulesToDisplay}
        hasActiveAnalysis={true}
        isLegacyUntracked={!hasTrackedModules}
        activeFileName={activeAnalysis.fileName}
      />

      {/* E. Log Severity Distribution & F. Component-Wise Log Analysis */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-5">
          <SeverityDonutChart
            kindDistribution={kindDistribution}
            severityDistribution={activeAnalysis.severityDistribution}
            totalRecords={s.totalLogEntries}
          />
        </div>
        <div className="xl:col-span-7">
          <ComponentVolumeCard
            componentVolume={componentVolume}
            componentAnalysis={activeAnalysis.componentAnalysis}
            totalRecords={s.totalLogEntries}
          />
        </div>
      </div>

      {/* G. Recent Analysis History & H. Quick Actions */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <section className="xl:col-span-8 bg-white border border-[#DCE8FA] rounded-xl overflow-hidden shadow-2xs flex flex-col">
          <div className="px-5 py-4 border-b border-[#DCE8FA] flex items-center justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#EEF4FF] border border-[#DCE8FA] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4 text-[#1769FF]" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#10264D]">Recent Analysis History</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Latest log uploads stored in local database
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1769FF] hover:text-[#0F56DB] whitespace-nowrap shrink-0"
            >
              <span>View All History</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE8FA] bg-[#F4F8FF] text-[#10264D] font-semibold">
                  <th className="py-3 px-5">File Name</th>
                  <th className="py-3 px-4">Upload Date</th>
                  <th className="py-3 px-3 text-right">Total Events</th>
                  <th className="py-3 px-3 text-right">Errors</th>
                  <th className="py-3 px-3 text-right">Warnings</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF3FC]">
                {history.slice(0, 5).map((item) => {
                  const isSelected = item.analysisId === activeAnalysis.analysisId;
                  return (
                    <tr
                      key={item.analysisId}
                      className={`transition-colors ${
                        isSelected ? 'bg-[#F4F8FF]/80' : 'hover:bg-[#F4F8FF]/40'
                      }`}
                    >
                      <td className="py-3 px-5 font-semibold text-[#10264D]">
                        <div className="flex items-center gap-2">
                          <span className="truncate max-w-[180px]">{item.fileName}</span>
                          <span className="px-1.5 py-0.5 rounded bg-[#EEF4FF] text-[#1769FF] text-[10px] font-mono uppercase">
                            {item.fileType}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {formatTimestampDisplay(item.analyzedAt)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-[#10264D] tabular-nums">
                        {item.totalRecords.toLocaleString()}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                          item.errorCount > 0 ? 'text-red-600' : 'text-slate-600'
                        }`}
                      >
                        {item.errorCount.toLocaleString()}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                          item.warningCount > 0 ? 'text-amber-600' : 'text-slate-600'
                        }`}
                      >
                        {item.warningCount.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold border ${
                            item.status === 'completed'
                              ? 'bg-[#ECFDF5] border-emerald-200 text-emerald-700'
                              : 'bg-red-50 border-red-200 text-red-700'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          <span className="uppercase">{item.status}</span>
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectAnalysis(item.analysisId)}
                          className="text-xs font-semibold text-[#1769FF] hover:text-[#0F56DB]"
                        >
                          View details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-4 bg-white border border-[#DCE8FA] rounded-xl p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-start gap-2.5 mb-4">
            <div className="w-8 h-8 rounded-lg bg-[#EEF4FF] border border-[#DCE8FA] flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4 text-[#1769FF]" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#10264D]">Quick Actions</h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Navigate workflows or export {activeAnalysis.fileName}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-[#1769FF] hover:bg-[#0F56DB] text-white text-xs font-semibold rounded-lg transition-colors shadow-xs"
            >
              <UploadCloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Upload New Log File</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('results')}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-white border border-[#DCE8FA] hover:bg-[#F4F8FF] text-[#10264D] text-xs font-semibold rounded-lg transition-colors"
            >
              <BarChart3 className="w-3.5 h-3.5 text-[#1769FF] shrink-0" aria-hidden="true" />
              <span>View Latest Analysis</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="col-span-2 inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-[#F4F8FF] border border-[#DCE8FA] hover:bg-[#E7F0FF] text-[#10264D] text-xs font-semibold rounded-lg transition-colors"
            >
              <History className="w-3.5 h-3.5 text-[#1769FF] shrink-0" aria-hidden="true" />
              <span>View Analysis History</span>
            </button>

            <a
              href={getExportUrl(activeAnalysis.analysisId, 'pdf')}
              download
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-[#DCE8FA] hover:bg-[#F4F8FF] text-[#10264D] text-xs font-semibold rounded-lg transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#1769FF] shrink-0" aria-hidden="true" />
              <span>Export PDF</span>
            </a>

            <a
              href={getExportUrl(activeAnalysis.analysisId, 'csv')}
              download
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-[#DCE8FA] hover:bg-[#F4F8FF] text-[#10264D] text-xs font-semibold rounded-lg transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#1769FF] shrink-0" aria-hidden="true" />
              <span>Export CSV</span>
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
