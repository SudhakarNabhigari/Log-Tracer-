import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Database,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  ScrollText,
  Search,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import type { AppRoute } from '../components/SidebarLayout';
import { formatBytes, formatTimestampDisplay } from '../services/api';
import type { AnalysisHistoryItem, SupportedFileType } from '../types/logTracer';

interface HistoryPageProps {
  history: AnalysisHistoryItem[];
  loading: boolean;
  onOpenAnalysis: (analysisId: string) => void;
  onRerunAnalysis: (analysisId: string) => Promise<void>;
  onDeleteAnalysis: (analysisId: string) => Promise<void>;
  onNavigate: (route: AppRoute) => void;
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
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'failed'>('all');

  const completedCount = useMemo(
    () => history.filter((item) => item.status === 'completed').length,
    [history]
  );
  const failedCount = useMemo(
    () => history.filter((item) => item.status === 'failed').length,
    [history]
  );
  const latestAnalysisTime = history[0]?.analyzedAt ?? null;

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (q && !item.fileName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [history, searchQuery, statusFilter]);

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
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3.5">
        <div className="w-12 h-12 rounded-full bg-white border border-[#DCE8FA] shadow-2xs flex items-center justify-center shrink-0">
          <div className="w-9 h-9 rounded-full bg-[#EEF4FF] flex items-center justify-center">
            <Database className="w-5 h-5 text-[#1769FF]" aria-hidden="true" />
          </div>
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold text-[#10264D] tracking-tight">
            Analysis History
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Persistent archive of processed log files stored in local SQLite storage.
          </p>
        </div>
      </div>

      {/* 4 KPI Summary Cards + Upload New Log CTA */}
      <div className="flex flex-col xl:flex-row xl:items-center gap-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 flex-1">
          <div className="bg-white border border-[#DCE8FA] rounded-xl px-4 py-3.5 flex items-center gap-3 shadow-2xs">
            <div className="w-10 h-10 rounded-full bg-[#EEF4FF] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-[#1769FF]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-600">Total Analyses</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#10264D] mt-0.5">
                {history.length.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="bg-[#F3FCF7] border border-[#BBF7D0] rounded-xl px-4 py-3.5 flex items-center gap-3 shadow-2xs">
            <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-emerald-800">Completed</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#10264D] mt-0.5">
                {completedCount.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="bg-[#FFF5F5] border border-[#FECACA] rounded-xl px-4 py-3.5 flex items-center gap-3 shadow-2xs">
            <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5 text-red-600" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-red-800">Failed</p>
              <p className="text-xl font-bold font-mono tabular-nums text-red-600 mt-0.5">
                {failedCount.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="bg-[#F4F8FF] border border-[#DCE8FA] rounded-xl px-4 py-3.5 flex items-center gap-3 shadow-2xs">
            <div className="w-10 h-10 rounded-full bg-[#DCE8FA] flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5 text-[#1769FF]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-600">Last Analysis</p>
              <p className="text-xs font-bold font-mono tabular-nums text-[#10264D] mt-1 truncate">
                {latestAnalysisTime ? formatTimestampDisplay(latestAnalysisTime) : 'None yet'}
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('upload')}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#1769FF] hover:bg-[#0F56DB] text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 shadow-md shadow-[#1769FF]/20"
        >
          <UploadCloud className="w-4 h-4" aria-hidden="true" />
          <span>Upload New Log</span>
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-4 bg-[#FFF5F5] border border-[#FECACA] rounded-xl text-sm text-red-800"
        >
          {actionError}
        </div>
      )}

      {loading && history.length === 0 ? (
        <div className="bg-white border border-[#DCE8FA] rounded-2xl p-6 h-48 animate-pulse" />
      ) : history.length === 0 ? (
        <div className="bg-white border border-[#DCE8FA] rounded-2xl p-12 text-center shadow-2xs">
          <p className="text-sm text-slate-600">
            No saved analyses found yet. Upload a server log file to create your first analysis
            record.
          </p>
        </div>
      ) : (
        <section className="bg-white border border-[#DCE8FA] rounded-2xl overflow-hidden shadow-2xs">
          {/* Search and Status Filter Bar */}
          <div className="p-4 border-b border-[#DCE8FA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 sm:max-w-xs">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by filename..."
                aria-label="Search analysis history by filename"
                className="w-full pl-9 pr-3 py-2 text-xs border border-[#DCE8FA] rounded-lg bg-white text-[#10264D] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1769FF]"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'completed' | 'failed')}
              aria-label="Filter history by status"
              className="px-3 py-2 text-xs font-medium border border-[#DCE8FA] rounded-lg bg-white text-[#10264D] focus:outline-none focus:ring-2 focus:ring-[#1769FF]"
            >
              <option value="all">All Status</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
            </select>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No analysis records match your current search or status filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE8FA] bg-[#F4F8FF] text-[#10264D] font-semibold">
                    <th className="py-3 px-5">Filename</th>
                    <th className="py-3 px-4">Upload Date</th>
                    <th className="py-3 px-3 text-right">Records</th>
                    <th className="py-3 px-3 text-center">Errors</th>
                    <th className="py-3 px-3 text-center">Warnings</th>
                    <th className="py-3 px-4">Summary</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF3FC]">
                  {filteredHistory.map((item) => {
                    const isBusy = busyId === item.analysisId;
                    const isConfirming = confirmDeleteId === item.analysisId;
                    const FileIcon = getFileFormatIcon(item.fileType);

                    return (
                      <tr
                        key={item.analysisId}
                        className="hover:bg-[#F4F8FF]/50 transition-colors align-middle"
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3 min-w-[200px]">
                            <div className="w-9 h-9 rounded-lg bg-[#EEF4FF] border border-[#DCE8FA] flex items-center justify-center shrink-0">
                              <FileIcon className="w-4 h-4 text-[#1769FF]" aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenAnalysis(item.analysisId)}
                                className="font-mono text-xs font-bold text-[#10264D] hover:text-[#1769FF] text-left truncate block max-w-[220px]"
                              >
                                {item.fileName}
                              </button>
                              <p className="text-[11px] text-slate-500 font-mono mt-0.5 tabular-nums">
                                {item.fileType.toUpperCase()} · {formatBytes(item.fileSizeBytes)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {formatTimestampDisplay(item.analyzedAt)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono text-xs font-bold text-[#10264D] tabular-nums">
                          {item.totalRecords.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-3 text-center">
                          <span className="inline-block min-w-[30px] px-2.5 py-0.5 rounded-full bg-[#FFF1F2] text-red-600 font-mono text-xs font-bold tabular-nums">
                            {item.errorCount.toLocaleString()}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-center">
                          <span className="inline-block min-w-[30px] px-2.5 py-0.5 rounded-full bg-[#FFF4DF] text-amber-700 font-mono text-xs font-bold tabular-nums">
                            {item.warningCount.toLocaleString()}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 max-w-sm">
                          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                            {item.summaryText}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {item.status === 'completed' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#ECFDF5] border border-emerald-200 text-emerald-700 text-[11px] font-mono font-semibold">
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              <span>COMPLETED</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FFF5F5] border border-red-200 text-red-700 text-[11px] font-mono font-semibold">
                              <XCircle className="w-3 h-3" aria-hidden="true" />
                              <span>FAILED</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDelete(item.analysisId)}
                                className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-md border border-[#DCE8FA] text-slate-600 hover:text-[#10264D] text-[11px] font-medium"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => onOpenAnalysis(item.analysisId)}
                                title="View analysis results"
                                aria-label={`Open ${item.fileName}`}
                                className="w-8 h-8 rounded-lg border border-[#DCE8FA] bg-white hover:bg-[#EEF4FF] text-[#10264D] hover:text-[#1769FF] flex items-center justify-center transition-colors disabled:opacity-40"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>

                              {item.canRerun && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleRerun(item.analysisId)}
                                  title="Re-run analysis from stored file"
                                  aria-label={`Re-run ${item.fileName}`}
                                  className="w-8 h-8 rounded-lg border border-[#DCE8FA] bg-white hover:bg-[#EEF4FF] text-[#10264D] hover:text-[#1769FF] flex items-center justify-center transition-colors disabled:opacity-40"
                                >
                                  <RefreshCw
                                    className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`}
                                    aria-hidden="true"
                                  />
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(item.analysisId)}
                                title="Delete analysis"
                                aria-label={`Delete ${item.fileName}`}
                                className="w-8 h-8 rounded-lg border border-[#DCE8FA] bg-white hover:bg-[#FFF5F5] text-slate-600 hover:text-red-600 flex items-center justify-center transition-colors disabled:opacity-40"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
