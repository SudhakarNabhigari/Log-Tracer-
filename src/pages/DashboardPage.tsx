import { ArrowRight, FileSearch, UploadCloud } from 'lucide-react';
import { ChartsSection } from '../components/ChartsSection';
import type { AppRoute } from '../components/SidebarLayout';
import { formatBytes, formatTimestampDisplay } from '../services/api';
import type { AnalysisHistoryItem, CompleteAnalysisResult } from '../types/logTracer';

interface DashboardPageProps {
  history: AnalysisHistoryItem[];
  activeAnalysis: CompleteAnalysisResult | null;
  loading: boolean;
  onNavigate: (route: AppRoute) => void;
  onSelectAnalysis: (analysisId: string) => void;
}

export function DashboardPage({
  history,
  activeAnalysis,
  loading,
  onNavigate,
  onSelectAnalysis,
}: DashboardPageProps) {
  if (loading && !activeAnalysis && history.length === 0) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="bg-white border border-slate-200 rounded-lg p-5 h-24 animate-pulse" />
          ))}
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-6 h-72 animate-pulse" />
      </div>
    );
  }

  if (history.length === 0 || !activeAnalysis) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center max-w-2xl mx-auto my-8">
        <UploadCloud className="w-10 h-10 text-blue-600 mx-auto mb-4" aria-hidden="true" />
        <h1 className="font-display text-xl font-bold text-slate-900">
          No Log Analyses Available Yet
        </h1>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          All dashboard metrics and charts are generated exclusively from real uploaded server log
          files. Upload a PDF, LOG, TXT, or CSV log file to inspect errors, timelines, and
          root-cause hypotheses.
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
          >
            <span>Upload Log File</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  const s = activeAnalysis.stats;

  const kpis = [
    {
      label: 'Log Records Analyzed',
      value: s.totalLogEntries.toLocaleString(),
      sub: `${activeAnalysis.fileName}`,
      tone: 'text-slate-900',
    },
    {
      label: 'Errors Detected',
      value: s.totalErrors.toLocaleString(),
      sub: `${s.uniqueErrorGroups} grouped cluster(s)`,
      tone: s.totalErrors > 0 ? 'text-red-600' : 'text-emerald-700',
    },
    {
      label: 'Warnings Detected',
      value: s.totalWarnings.toLocaleString(),
      sub: `${s.explicitSeverityCount} explicit · ${s.inferredSeverityCount} inferred`,
      tone: s.totalWarnings > 0 ? 'text-amber-600' : 'text-slate-900',
    },
    {
      label: 'Critical Issues',
      value: s.totalCriticalEvents.toLocaleString(),
      sub: `${s.incidentCount} candidate incident(s)`,
      tone: s.totalCriticalEvents > 0 ? 'text-red-700' : 'text-slate-900',
    },
    {
      label: 'Unique Categories',
      value: s.uniqueErrorCategories.toLocaleString(),
      sub: `${s.uniqueAffectedComponents} affected component(s)`,
      tone: 'text-blue-700',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Context Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Diagnostics Dashboard
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Showing active analysis for{' '}
            <span className="font-mono text-slate-800 font-medium">{activeAnalysis.fileName}</span>
            <span className="mx-2 text-slate-300">·</span>
            <span className="font-mono tabular-nums">
              {formatTimestampDisplay(activeAnalysis.analyzedAt)}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('results')}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <FileSearch className="w-4 h-4 text-blue-600" aria-hidden="true" />
          <span>Inspect Full Report</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between"
          >
            <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
            <span className={`mt-2 text-2xl font-bold font-mono tabular-nums ${kpi.tone}`}>
              {kpi.value}
            </span>
            <span className="mt-2 text-xs text-slate-500 truncate">{kpi.sub}</span>
          </div>
        ))}
      </div>

      {/* Summary Callout */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <h2 className="text-sm font-semibold text-slate-900">Generated Incident Summary</h2>
        <p className="mt-2 text-sm text-slate-700 leading-relaxed">{activeAnalysis.summaryText}</p>
      </section>

      {/* Recharts Visualizations */}
      <ChartsSection
        severityDistribution={activeAnalysis.severityDistribution}
        categoryDistribution={activeAnalysis.categoryDistribution}
        timeline={activeAnalysis.timeline}
        componentAnalysis={activeAnalysis.componentAnalysis}
      />

      {/* Recent Analyzed Files */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">Recent Analyzed Files</h2>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-medium text-blue-600 hover:text-blue-800"
          >
            View All History
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-6">File Name</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Size</th>
                <th className="py-3 px-4 text-right">Records</th>
                <th className="py-3 px-4 text-right">Errors</th>
                <th className="py-3 px-4 text-right">Warnings</th>
                <th className="py-3 px-4">Analyzed At</th>
                <th className="py-3 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.slice(0, 6).map((item) => (
                <tr key={item.analysisId} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-6 font-mono text-xs text-slate-900 font-medium">
                    {item.fileName}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 uppercase">
                    {item.fileType}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                    {formatBytes(item.fileSizeBytes)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs text-slate-800 tabular-nums">
                    {item.totalRecords.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-red-600">
                    {item.errorCount.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs font-medium tabular-nums text-amber-600">
                    {item.warningCount.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {formatTimestampDisplay(item.analyzedAt)}
                  </td>
                  <td className="py-3 px-6 text-right">
                    <button
                      type="button"
                      onClick={() => onSelectAnalysis(item.analysisId)}
                      className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap"
                    >
                      Open Results
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
