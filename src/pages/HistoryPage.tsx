import { useState } from 'react';
import { RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import type { AppRoute } from '../components/SidebarLayout';
import { formatBytes, formatTimestampDisplay } from '../services/api';
import type { AnalysisHistoryItem } from '../types/logTracer';

interface HistoryPageProps {
  history: AnalysisHistoryItem[];
  loading: boolean;
  onOpenAnalysis: (analysisId: string) => void;
  onRerunAnalysis: (analysisId: string) => Promise<void>;
  onDeleteAnalysis: (analysisId: string) => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

export function HistoryPage({
  history,
  loading,
  onOpenAnalysis,
  onRerunAnalysis,
  onDeleteAnalysis,
  onNavigate,
}: HistoryPageProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleRerun = async (id: string) => {
    setActionError(null);
    setBusyId(id);
    try {
      await onRerunAnalysis(id);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to re-run analysis.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setActionError(null);
    setBusyId(id);
    try {
      await onDeleteAnalysis(id);
      setConfirmDeleteId(null);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete analysis.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Analysis History
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Persistent archive of processed log files stored in local SQLite storage.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('upload')}
          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <UploadCloud className="w-4 h-4" aria-hidden="true" />
          <span>Upload New Log</span>
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
        >
          {actionError}
        </div>
      )}

      {loading && history.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 h-48 animate-pulse" />
      ) : history.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
          <p className="text-sm text-slate-600">
            No saved analyses found yet. Upload a server log file to create your first analysis
            record.
          </p>
        </div>
      ) : (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Filename</th>
                  <th className="py-3 px-4">Upload Date</th>
                  <th className="py-3 px-4 text-right">Records</th>
                  <th className="py-3 px-4 text-right">Errors</th>
                  <th className="py-3 px-4 text-right">Warnings</th>
                  <th className="py-3 px-4">Summary</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((item) => {
                  const isBusy = busyId === item.analysisId;
                  const isConfirming = confirmDeleteId === item.analysisId;

                  return (
                    <tr key={item.analysisId} className="hover:bg-slate-50/80 align-top">
                      <td className="py-3.5 px-6">
                        <p className="font-mono text-xs font-semibold text-slate-900">
                          {item.fileName}
                        </p>
                        <p className="text-xs text-slate-500 font-mono mt-0.5 tabular-nums">
                          {item.fileType.toUpperCase()} · {formatBytes(item.fileSizeBytes)} ·{' '}
                          {item.status}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatTimestampDisplay(item.analyzedAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-900 tabular-nums">
                        {item.totalRecords.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold text-red-600 tabular-nums">
                        {item.errorCount.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs font-medium text-amber-600 tabular-nums">
                        {item.warningCount.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 max-w-md">
                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                          {item.summaryText}
                        </p>
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onOpenAnalysis(item.analysisId)}
                            className="text-xs font-medium text-blue-600 hover:text-blue-800 disabled:opacity-40"
                          >
                            Open
                          </button>

                          {item.canRerun && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRerun(item.analysisId)}
                              title="Re-run analysis from stored file"
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-40"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`}
                                aria-hidden="true"
                              />
                              <span>Re-run</span>
                            </button>
                          )}

                          {isConfirming ? (
                            <span className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDelete(item.analysisId)}
                                className="text-xs font-semibold text-red-600 hover:text-red-800"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-xs text-slate-500 hover:text-slate-800"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(item.analysisId)}
                              aria-label={`Delete ${item.fileName}`}
                              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600 disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
