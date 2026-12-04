import { useMemo, useState, type ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Database,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Flag,
  Info,
  Layers,
  Link2,
  Network,
  ScrollText,
  Search,
  Sparkles,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  CategoryDistributionCard,
  ComponentVolumeCard,
  SeverityDonutChart,
  TimelineChartCard,
} from '../components/ChartsSection';
import { ErrorDetailModal } from '../components/ErrorDetailModal';
import { SeverityLabel } from '../components/SeverityLabel';
import {
  formatBytes,
  formatDurationMs,
  formatTimestampDisplay,
  getExportUrl,
} from '../services/api';
import type {
  CompleteAnalysisResult,
  ComponentVolumeStat,
  ErrorGroup,
  KindDistributionItem,
  LogSeverity,
  SupportedFileType,
} from '../types/logTracer';

interface AnalysisResultsPageProps {
  analysis: CompleteAnalysisResult;
}

type ResultsTab =
  | 'errors'
  | 'warnings'
  | 'root-cause'
  | 'clusters'
  | 'incidents'
  | 'timeline'
  | 'raw-logs';

type SortField = 'occurrences' | 'severity' | 'timestamp' | 'component';

const SEVERITY_ORDER: Record<LogSeverity, number> = {
  Critical: 5,
  High: 4,
  Medium: 3,
  Low: 2,
  Informational: 1,
};

function getFileFormatBadgeIcon(fileType: SupportedFileType) {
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

function highlightLogText(text: string, searchTerm: string): ReactNode {
  const trimmedSearch = searchTerm.trim();
  const escapedSearch = trimmedSearch
    ? trimmedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    : '';
  const patternParts = [
    escapedSearch ? `(${escapedSearch})` : null,
    '(\\b(?:FATAL|CRITICAL|ERROR|ERR|WARN|WARNING|Exception|Timeout|Refused|Unauthorized|OOM)\\b)',
    '(\\bHTTP\\s+[45]\\d{2}\\b|\\b[45]\\d{2}\\b)',
  ].filter(Boolean);

  if (patternParts.length === 0) return text;
  const rx = new RegExp(patternParts.join('|'), 'gi');
  const segments: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = rx.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push(text.slice(lastIndex, match.index));
    }
    const matchedVal = match[0];
    const isUserSearch =
      trimmedSearch.length > 0 &&
      matchedVal.toLowerCase() === trimmedSearch.toLowerCase();

    segments.push(
      <mark
        key={keyIdx++}
        className={
          isUserSearch
            ? 'bg-[#DCE8FA] text-[#10264D] rounded-xs px-0.5 font-semibold'
            : 'bg-amber-100/80 text-[#10264D] rounded-xs px-0.5 font-medium'
        }
      >
        {matchedVal}
      </mark>
    );
    lastIndex = match.index + matchedVal.length;
    if (segments.length > 80) {
      segments.push(text.slice(lastIndex));
      return segments;
    }
  }

  if (lastIndex < text.length) {
    segments.push(text.slice(lastIndex));
  }
  return segments.length > 0 ? segments : text;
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

export function AnalysisResultsPage({ analysis }: AnalysisResultsPageProps) {
  const [activeTab, setActiveTab] = useState<ResultsTab>('errors');
  const [selectedGroup, setSelectedGroup] = useState<ErrorGroup | null>(null);

  // Error table filters, sort & pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<string>('All');
  const [componentFilter, setComponentFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [sortField, setSortField] = useState<SortField>('occurrences');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // NLP Cluster expansion state
  const [expandedClusterIds, setExpandedClusterIds] = useState<Set<string>>(() => new Set());

  // Raw log evidence controls
  const [rawExpanded, setRawExpanded] = useState(true);
  const [rawSearch, setRawSearch] = useState('');
  const [rawKindFilter, setRawKindFilter] = useState<string>('all');
  const [rawPage, setRawPage] = useState(1);
  const rawPageSize = 25;

  const s = analysis.stats;
  const FileBadgeIcon = getFileFormatBadgeIcon(analysis.fileType);

  const hypothesisByGroupId = useMemo(
    () => new Map(analysis.rootCauseHypotheses.map((h) => [h.groupId, h])),
    [analysis.rootCauseHypotheses]
  );

  const recordsByGroupId = useMemo(() => {
    const map = new Map<string, typeof analysis.records>();
    for (const r of analysis.records) {
      if (!r.groupId) continue;
      const arr = map.get(r.groupId) || [];
      arr.push(r);
      map.set(r.groupId, arr);
    }
    return map;
  }, [analysis.records]);

  const pureErrorGroups = useMemo(
    () => analysis.errorGroups.filter((g) => g.kind === 'error'),
    [analysis.errorGroups]
  );

  const pureWarningGroups = useMemo(() => {
    if (analysis.warningGroups && analysis.warningGroups.length > 0) {
      return analysis.warningGroups;
    }
    return analysis.errorGroups.filter((g) => g.kind === 'warning');
  }, [analysis.errorGroups, analysis.warningGroups]);

  const allIssueGroups = useMemo(
    () => [...pureErrorGroups, ...pureWarningGroups],
    [pureErrorGroups, pureWarningGroups]
  );

  const activeIssueSource = activeTab === 'warnings' ? pureWarningGroups : pureErrorGroups;

  const uniqueCategories = useMemo(
    () => Array.from(new Set(activeIssueSource.map((g) => g.category))),
    [activeIssueSource]
  );

  const uniqueErrorComponents = useMemo(
    () => Array.from(new Set(activeIssueSource.map((g) => g.primaryComponent))).sort(),
    [activeIssueSource]
  );

  const kindDistribution = useMemo(() => deriveKindDistribution(analysis), [analysis]);
  const componentVolume = useMemo(() => deriveComponentVolume(analysis), [analysis]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = activeIssueSource.filter((grp) => {
      if (severityFilter !== 'All' && grp.severity !== severityFilter) return false;
      if (
        componentFilter !== 'All' &&
        grp.primaryComponent !== componentFilter &&
        !grp.components.includes(componentFilter)
      ) {
        return false;
      }
      if (categoryFilter !== 'All' && grp.category !== categoryFilter) return false;

      if (q) {
        const hay = `${grp.errorId} ${grp.representativeMessage} ${grp.primaryComponent} ${grp.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'occurrences') {
        cmp = a.occurrenceCount - b.occurrenceCount;
      } else if (sortField === 'severity') {
        cmp = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
        if (cmp === 0) cmp = a.occurrenceCount - b.occurrenceCount;
      } else if (sortField === 'component') {
        cmp = a.primaryComponent.localeCompare(b.primaryComponent);
      } else if (sortField === 'timestamp') {
        const ta = a.firstTimestamp ? Date.parse(a.firstTimestamp) : 0;
        const tb = b.firstTimestamp ? Date.parse(b.firstTimestamp) : 0;
        cmp = ta - tb;
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [
    activeIssueSource,
    searchQuery,
    severityFilter,
    componentFilter,
    categoryFilter,
    sortField,
    sortAsc,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredGroups.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedGroups = filteredGroups.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const filteredRawRecords = useMemo(() => {
    const q = rawSearch.trim().toLowerCase();
    return analysis.records.filter((r) => {
      if (rawKindFilter !== 'all' && r.kind !== rawKindFilter) return false;
      if (q) {
        const hay = `${r.rawLine} ${r.component} ${r.category || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [analysis.records, rawSearch, rawKindFilter]);

  const rawTotalPages = Math.max(1, Math.ceil(filteredRawRecords.length / rawPageSize));
  const safeRawPage = Math.min(rawPage, rawTotalPages);
  const paginatedRaw = filteredRawRecords.slice(
    (safeRawPage - 1) * rawPageSize,
    safeRawPage * rawPageSize
  );

  const handleSortToggle = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
    setPage(1);
  };

  const toggleClusterExpand = (groupId: string) => {
    setExpandedClusterIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const summaryKpis = [
    {
      label: 'Total Log Events',
      value: s.totalLogEntries.toLocaleString(),
      Icon: Database,
      cardClass: 'bg-[#F4F8FF] border-[#DCE8FA]',
      iconBg: 'bg-[#DCE8FA] text-[#1769FF]',
      labelClass: 'text-[#10264D]',
      valueClass: 'text-[#10264D]',
    },
    {
      label: 'Errors',
      value: s.totalErrors.toLocaleString(),
      Icon: AlertTriangle,
      cardClass: 'bg-[#FFF5F5] border-[#FECACA]',
      iconBg: 'bg-red-100 text-red-600',
      labelClass: 'text-red-800',
      valueClass: 'text-red-600',
    },
    {
      label: 'Warnings',
      value: s.totalWarnings.toLocaleString(),
      Icon: AlertTriangle,
      cardClass: 'bg-[#FFF9ED] border-[#FDE6BD]',
      iconBg: 'bg-amber-100 text-amber-600',
      labelClass: 'text-amber-800',
      valueClass: 'text-amber-600',
    },
    {
      label: 'Information',
      value: s.totalInfoRecords.toLocaleString(),
      Icon: Info,
      cardClass: 'bg-[#F4F8FF] border-[#DCE8FA]',
      iconBg: 'bg-[#DCE8FA] text-[#1769FF]',
      labelClass: 'text-[#10264D]',
      valueClass: 'text-[#10264D]',
    },
    {
      label: 'Unique Components',
      value: (s.totalUniqueComponents ?? componentVolume.length).toLocaleString(),
      Icon: Layers,
      cardClass: 'bg-[#F4F8FF] border-[#DCE8FA]',
      iconBg: 'bg-[#DCE8FA] text-[#1769FF]',
      labelClass: 'text-[#10264D]',
      valueClass: 'text-[#10264D]',
    },
    {
      label: 'Processing Time',
      value: formatDurationMs(analysis.processingDurationMs),
      Icon: Zap,
      cardClass: 'bg-[#F3FCF7] border-[#BBF7D0]',
      iconBg: 'bg-emerald-100 text-emerald-600',
      labelClass: 'text-emerald-900',
      valueClass: 'text-[#10264D]',
    },
  ];

  const tabs: Array<{ id: ResultsTab; label: string; Icon: typeof AlertTriangle }> = [
    { id: 'errors', label: `Error Analysis (${pureErrorGroups.length})`, Icon: AlertTriangle },
    { id: 'warnings', label: `Warning Analysis (${pureWarningGroups.length})`, Icon: AlertTriangle },
    {
      id: 'root-cause',
      label: `Root Cause Analysis (${analysis.rootCauseHypotheses.length})`,
      Icon: Target,
    },
    { id: 'clusters', label: `ML & TF-IDF Clusters (${analysis.mlClusters?.length ?? allIssueGroups.length})`, Icon: Network },
    {
      id: 'incidents',
      label: `Incident Correlation (${analysis.incidents.length})`,
      Icon: Link2,
    },
    { id: 'timeline', label: 'Timeline Analysis', Icon: TrendingUp },
    { id: 'raw-logs', label: `Raw Log Evidence (${analysis.records.length})`, Icon: FileText },
  ];

  const topAffectedComponent = analysis.componentAnalysis[0]?.component || 'None';
  const topHypotheses = analysis.rootCauseHypotheses.slice(0, 3);

  return (
    <div className="space-y-5">
      {/* A. Analysis Summary Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#2B7AFF] to-[#1769FF] flex flex-col items-center justify-center text-white shadow-sm shadow-[#1769FF]/25 shrink-0">
            <FileBadgeIcon className="w-4 h-4" aria-hidden="true" />
            <span className="text-[9px] font-mono font-bold uppercase leading-none mt-0.5">
              {analysis.fileType}
            </span>
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-[#10264D] tracking-tight break-words">
              {analysis.fileName}
            </h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
              <span className="uppercase font-semibold text-[#10264D]">{analysis.fileType}</span>
              <span aria-hidden="true">•</span>
              <span>{formatBytes(analysis.fileSizeBytes)}</span>
              {analysis.pageCount !== undefined && (
                <>
                  <span aria-hidden="true">•</span>
                  <span>{analysis.pageCount} PDF page(s)</span>
                </>
              )}
              <span aria-hidden="true">•</span>
              <span>Analyzed: {formatTimestampDisplay(analysis.analyzedAt)}</span>
              <span aria-hidden="true">•</span>
              <span>Duration: {formatDurationMs(analysis.processingDurationMs)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={getExportUrl(analysis.analysisId, 'pdf')}
            download
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#DCE8FA] hover:bg-[#F4F8FF] text-[#10264D] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shadow-2xs"
          >
            <FileText className="w-3.5 h-3.5 text-[#1769FF]" aria-hidden="true" />
            <span>Export PDF</span>
          </a>
          <a
            href={getExportUrl(analysis.analysisId, 'csv')}
            download
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#DCE8FA] hover:bg-[#F4F8FF] text-[#10264D] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shadow-2xs"
          >
            <Download className="w-3.5 h-3.5 text-[#1769FF]" aria-hidden="true" />
            <span>Export CSV</span>
          </a>
          <a
            href={getExportUrl(analysis.analysisId, 'json')}
            download
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#DCE8FA] hover:bg-[#F4F8FF] text-[#10264D] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shadow-2xs"
          >
            <Download className="w-3.5 h-3.5 text-[#1769FF]" aria-hidden="true" />
            <span>Export JSON</span>
          </a>
        </div>
      </div>

      {/* 6 Compact KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {summaryKpis.map((item) => {
          const Icon = item.Icon;
          return (
            <div
              key={item.label}
              className={`border rounded-xl px-4 py-3.5 flex items-center gap-3 shadow-2xs ${item.cardClass}`}
            >
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${item.iconBg}`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className={`text-xs font-medium truncate ${item.labelClass}`}>{item.label}</p>
                <p
                  className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${item.valueClass}`}
                >
                  {item.value}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* B. 2-Column Summary Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Intelligent Log Analysis Summary */}
        <section className="lg:col-span-7 bg-white border border-[#DCE8FA] rounded-xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#1769FF] shrink-0" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#10264D]">
                  Intelligent Log Analysis Summary
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                  analysis.status === 'completed'
                    ? 'bg-[#ECFDF5] border-emerald-200 text-emerald-700'
                    : 'bg-[#FFF5F5] border-red-200 text-red-700'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Analysis: {analysis.status === 'completed' ? 'Completed' : 'Failed'}
                </span>
              </span>
            </div>

            <div className="mt-4 bg-[#F4F8FF] border border-[#DCE8FA] rounded-xl p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#E5EEFB] border border-[#C9DDFB] flex items-center justify-center shrink-0 mt-0.5">
                <FileText className="w-4 h-4 text-[#1769FF]" aria-hidden="true" />
              </div>
              <p className="text-sm text-[#10264D] leading-relaxed">{analysis.summaryText}</p>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-[#EDF3FC] grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-slate-500">
                <Layers className="w-3.5 h-3.5 text-[#1769FF] shrink-0" aria-hidden="true" />
                <span>Most Affected Component</span>
              </div>
              <p className="mt-1 font-mono font-bold text-[#10264D] break-all">
                {topAffectedComponent}
              </p>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-slate-500">
                <Calendar className="w-3.5 h-3.5 text-[#1769FF] shrink-0" aria-hidden="true" />
                <span>Time Range</span>
              </div>
              <p className="mt-1 font-mono text-[11px] font-semibold text-[#10264D] tabular-nums leading-snug">
                {s.hasTimestamps
                  ? `${formatTimestampDisplay(s.firstErrorTime)} – ${formatTimestampDisplay(
                      s.lastErrorTime
                    )}`
                  : 'No timestamps'}
              </p>
            </div>

            <div>
              <div className="flex items-center gap-1.5 text-slate-500">
                <Flag className="w-3.5 h-3.5 text-[#1769FF] shrink-0" aria-hidden="true" />
                <span>Incidents</span>
              </div>
              <p className="mt-1 text-sm font-bold font-mono tabular-nums text-[#10264D]">
                {s.incidentCount.toLocaleString()}
              </p>
            </div>

            <div>
              <div className="flex items-center gap-1.5 text-slate-500">
                <Activity className="w-3.5 h-3.5 text-[#1769FF] shrink-0" aria-hidden="true" />
                <span>Anomalies</span>
              </div>
              <p className="mt-1 text-sm font-bold font-mono tabular-nums text-[#10264D]">
                {s.anomalyCount.toLocaleString()}
              </p>
            </div>
          </div>
        </section>

        {/* Right: Potential Root Causes (Suspected) */}
        <section className="lg:col-span-5 bg-white border border-[#DCE8FA] rounded-xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Target className="w-4 h-4 text-[#1769FF] shrink-0" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#10264D]">
                Potential Root Causes (Suspected)
              </h2>
            </div>

            {s.totalErrors === 0 && s.totalWarnings === 0 ? (
              <div className="py-4 text-sm text-slate-600 leading-relaxed">
                No errors or warnings detected in this file. All{' '}
                {s.totalLogEntries.toLocaleString()} parsed log records are informational or
                diagnostic entries.
              </div>
            ) : topHypotheses.length === 0 ? (
              <p className="py-4 text-sm text-slate-600">
                No specific root-cause hypotheses could be generated from the detected records.
              </p>
            ) : (
              <ul className="divide-y divide-[#EDF3FC]">
                {topHypotheses.map((hyp) => {
                  const isWarningHyp =
                    hyp.kind === 'warning' ||
                    pureWarningGroups.some((w) => w.groupId === hyp.groupId);
                  return (
                    <li key={hyp.groupId} className="py-3 first:pt-1 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`px-2.5 py-0.5 rounded-full border text-[11px] font-mono font-bold shrink-0 ${
                              isWarningHyp
                                ? 'bg-[#FFF4DF] border-[#FDE6BD] text-amber-700'
                                : 'bg-[#EEF4FF] border-[#D4E4FC] text-[#1769FF]'
                            }`}
                          >
                            {hyp.errorId}
                          </span>
                          <span className="text-sm font-bold text-[#10264D] truncate">
                            {hyp.category}
                          </span>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#EEF4FF] text-[#1769FF] text-[11px] font-medium whitespace-nowrap shrink-0">
                          {hyp.evidenceSufficiency} evidence
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                        {hyp.possibleCause}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {analysis.extractionNotes.length > 0 && (
            <p className="mt-3 pt-3 border-t border-[#EDF3FC] text-[11px] text-slate-500">
              {analysis.extractionNotes.join(' ')}
            </p>
          )}
        </section>
      </div>

      {/* Navigation Tabs */}
      <div className="border-b border-[#DCE8FA] overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max" role="tablist">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const TabIcon = tab.Icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setActiveTab(tab.id);
                  setSeverityFilter('All');
                  setComponentFilter('All');
                  setCategoryFilter('All');
                  setSearchQuery('');
                  setPage(1);
                }}
                className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-[#1769FF] text-[#1769FF] font-semibold'
                    : 'border-transparent text-slate-600 hover:text-[#10264D]'
                }`}
              >
                <TabIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* C. ERROR ANALYSIS & WARNING ANALYSIS TABS */}
      {(activeTab === 'errors' || activeTab === 'warnings') && (
        <section className="bg-white border border-[#DCE8FA] rounded-xl overflow-hidden shadow-2xs">
          <div className="p-5 pb-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className={`w-5 h-5 mt-0.5 shrink-0 ${
                  activeTab === 'warnings' ? 'text-amber-600' : 'text-[#1769FF]'
                }`}
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-bold text-[#10264D]">
                  {activeTab === 'warnings' ? 'Warning Analysis' : 'Error Analysis'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeTab === 'warnings'
                    ? 'List of detected warning groups with component, occurrence count, and severity.'
                    : 'List of detected explicit/inferred error groups with component, occurrence count, and severity.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={severityFilter}
                onChange={(e) => {
                  setSeverityFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by severity"
                className="px-3 py-2 text-xs font-medium border border-[#DCE8FA] rounded-lg bg-white text-[#10264D] focus:outline-none focus:ring-2 focus:ring-[#1769FF]"
              >
                <option value="All">All Severities</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>

              <select
                value={componentFilter}
                onChange={(e) => {
                  setComponentFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by component"
                className="px-3 py-2 text-xs font-medium border border-[#DCE8FA] rounded-lg bg-white text-[#10264D] focus:outline-none focus:ring-2 focus:ring-[#1769FF]"
              >
                <option value="All">All Components</option>
                {uniqueErrorComponents.map((comp) => (
                  <option key={comp} value={comp}>
                    {comp}
                  </option>
                ))}
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by error type"
                className="px-3 py-2 text-xs font-medium border border-[#DCE8FA] rounded-lg bg-white text-[#10264D] focus:outline-none focus:ring-2 focus:ring-[#1769FF]"
              >
                <option value="All">All Error Types</option>
                {uniqueCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="px-5 pb-4">
            <div className="relative max-w-lg">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search error message, ID, component, or type..."
                aria-label="Search detected errors"
                className="w-full pl-9 pr-3 py-2 text-xs border border-[#DCE8FA] rounded-lg bg-white text-[#10264D] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1769FF]"
              />
            </div>
          </div>

          {filteredGroups.length === 0 ? (
            <div className="p-12 border-t border-[#DCE8FA] text-center space-y-3">
              <p className="text-sm font-semibold text-[#10264D]">
                {activeTab === 'errors'
                  ? pureErrorGroups.length === 0
                    ? 'No explicit errors detected.'
                    : 'No error groups match the current search and filter criteria.'
                  : pureWarningGroups.length === 0
                  ? 'No warning groups detected in this file.'
                  : 'No warning groups match the current search and filter criteria.'}
              </p>
              {activeTab === 'errors' && pureErrorGroups.length === 0 && pureWarningGroups.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500">
                    All {s.totalWarnings.toLocaleString()} warning record(s) are grouped separately
                    under Warning Analysis ({pureWarningGroups.length} cluster(s)) so warnings are
                    never misclassified as errors.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('warnings');
                      setSeverityFilter('All');
                      setComponentFilter('All');
                      setCategoryFilter('All');
                      setSearchQuery('');
                      setPage(1);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FFF4DF] hover:bg-[#FCE8C2] border border-[#FDE6BD] text-amber-800 text-xs font-semibold rounded-lg transition-colors"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>View Warning Analysis ({pureWarningGroups.length})</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto border-t border-[#DCE8FA]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE8FA] bg-[#F4F8FF] text-[#10264D] font-semibold">
                      <th className="py-3 px-5">
                        {activeTab === 'warnings'
                          ? 'Warning Group & Message'
                          : 'Error Type & Message'}
                      </th>
                      <th className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleSortToggle('component')}
                          className="inline-flex items-center gap-1 hover:text-[#1769FF]"
                        >
                          <span>Component</span>
                          <ArrowDownUp className="w-3 h-3 text-slate-400" aria-hidden="true" />
                        </button>
                      </th>
                      <th className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleSortToggle('occurrences')}
                          className="inline-flex items-center gap-1 hover:text-[#1769FF]"
                        >
                          <span>Occurrences</span>
                          <ArrowDownUp className="w-3 h-3 text-slate-400" aria-hidden="true" />
                        </button>
                      </th>
                      <th className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleSortToggle('timestamp')}
                          className="inline-flex items-center gap-1 hover:text-[#1769FF]"
                        >
                          <span>First Occurrence</span>
                          <ArrowDownUp className="w-3 h-3 text-slate-400" aria-hidden="true" />
                        </button>
                      </th>
                      <th className="py-3 px-4">Last Occurrence</th>
                      <th className="py-3 px-5">
                        <button
                          type="button"
                          onClick={() => handleSortToggle('severity')}
                          className="inline-flex items-center gap-1 hover:text-[#1769FF]"
                        >
                          <span>Severity</span>
                          <ArrowDownUp className="w-3 h-3 text-slate-400" aria-hidden="true" />
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF3FC]">
                    {paginatedGroups.map((grp) => (
                      <tr
                        key={grp.groupId}
                        onClick={() => setSelectedGroup(grp)}
                        className="hover:bg-[#F4F8FF]/60 cursor-pointer transition-colors"
                      >
                        <td className="py-3.5 px-5 max-w-md">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-full border font-mono font-bold text-[11px] shrink-0 ${
                                grp.kind === 'warning'
                                  ? 'bg-[#FFF4DF] border-[#FDE6BD] text-amber-700'
                                  : 'bg-[#EEF4FF] border-[#D4E4FC] text-[#1769FF]'
                              }`}
                            >
                              {grp.errorId}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedGroup(grp);
                              }}
                              className="font-bold text-[#10264D] hover:text-[#1769FF] text-left"
                            >
                              {grp.category}
                            </button>
                          </div>
                          <p className="text-xs font-mono text-slate-600 truncate mt-1">
                            {grp.representativeMessage}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-block px-2.5 py-1 rounded-full bg-[#EEF4FF] text-[#1769FF] font-mono text-xs font-medium">
                            {grp.primaryComponent}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`inline-block min-w-[30px] px-2.5 py-0.5 rounded-full font-mono text-xs font-bold tabular-nums ${
                              grp.kind === 'warning'
                                ? 'bg-[#FFF4DF] text-amber-700'
                                : 'bg-[#FFF1F2] text-red-600'
                            }`}
                          >
                            {grp.occurrenceCount.toLocaleString()}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {formatTimestampDisplay(grp.firstTimestamp)}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {formatTimestampDisplay(grp.lastTimestamp)}
                        </td>
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <SeverityLabel severity={grp.severity} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="px-5 py-3 border-t border-[#DCE8FA] bg-[#F4F8FF]/40 flex items-center justify-between text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  Showing {(safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, filteredGroups.length)} of{' '}
                  {filteredGroups.length}{' '}
                  {activeTab === 'warnings' ? 'warning group(s)' : 'error group(s)'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous page"
                    className="p-1.5 bg-white border border-[#DCE8FA] rounded-lg hover:bg-[#F4F8FF] disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4 text-[#10264D]" />
                  </button>
                  <span className="font-mono tabular-nums font-semibold text-[#10264D]">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Next page"
                    className="p-1.5 bg-white border border-[#DCE8FA] rounded-lg hover:bg-[#F4F8FF] disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4 text-[#10264D]" />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* D. ROOT CAUSE ANALYSIS TAB */}
      {activeTab === 'root-cause' && (
        <section className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#10264D]">Root Cause Analysis</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every issue separates observed log evidence, possible root-cause explanation, and
              recommended troubleshooting steps.
            </p>
          </div>

          {analysis.rootCauseHypotheses.length === 0 ? (
            <div className="bg-white border border-[#DCE8FA] rounded-xl p-10 text-sm text-slate-600 text-center">
              No root cause identified because no errors or warnings were detected in this file.
            </div>
          ) : (
            <div className="space-y-4">
              {analysis.rootCauseHypotheses.map((hyp) => {
                const linkedGroup = allIssueGroups.find((g) => g.groupId === hyp.groupId);
                const isWarningHyp =
                  hyp.kind === 'warning' || linkedGroup?.kind === 'warning';
                return (
                  <article
                    key={hyp.groupId}
                    className="bg-white border border-[#DCE8FA] rounded-xl overflow-hidden shadow-2xs"
                  >
                    <div className="px-6 py-4 border-b border-[#DCE8FA] bg-[#F4F8FF]/50 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full border font-mono font-bold ${
                              isWarningHyp
                                ? 'bg-[#FFF4DF] border-[#FDE6BD] text-amber-700'
                                : 'bg-[#EEF4FF] border-[#D4E4FC] text-[#1769FF]'
                            }`}
                          >
                            {hyp.errorId}
                          </span>
                          <span className="font-semibold text-slate-600">
                            {isWarningHyp ? 'Warning' : 'Error'}
                          </span>
                          <SeverityLabel severity={hyp.severity} />
                          <span className="font-semibold text-[#10264D]">{hyp.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[#1769FF]">{hyp.affectedComponent}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {hyp.occurrenceCount} occurrence(s)
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-[#EEF4FF] text-[#1769FF] font-medium">
                            {hyp.evidenceSufficiency} evidence
                          </span>
                        </div>
                        <h3 className="text-sm font-mono font-semibold text-[#10264D] break-words">
                          {hyp.errorDescription}
                        </h3>
                      </div>

                      {linkedGroup && (
                        <button
                          type="button"
                          onClick={() => setSelectedGroup(linkedGroup)}
                          className="text-xs font-semibold text-[#1769FF] hover:text-[#0F56DB] whitespace-nowrap shrink-0"
                        >
                          Inspect Evidence Drawer
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[#DCE8FA] text-xs leading-relaxed">
                      <div className="p-5 space-y-2.5">
                        <p className="font-bold text-[#10264D] uppercase tracking-wider text-[11px]">
                          1. Observed Evidence
                        </p>
                        <p className="text-slate-600">{hyp.detectionReason}</p>
                        {hyp.evidence.length > 0 && (
                          <ul className="space-y-1.5 font-mono text-[11px] text-slate-700 pt-1">
                            {hyp.evidence.map((ev, idx) => (
                              <li key={idx} className="break-words">
                                {ev}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="p-5 space-y-2.5">
                        <p className="font-bold text-[#10264D] uppercase tracking-wider text-[11px]">
                          2. Possible Explanation
                        </p>
                        <p className="text-sm text-[#10264D] leading-relaxed">
                          {hyp.possibleCause}
                        </p>
                        <div className="pt-1">
                          <span className="font-semibold text-slate-500">Potential Impact: </span>
                          <span className="text-slate-700">{hyp.potentialImpact}</span>
                        </div>
                      </div>

                      <div className="p-5 space-y-2.5">
                        <p className="font-bold text-[#10264D] uppercase tracking-wider text-[11px]">
                          3. Recommended Action
                        </p>
                        <ul className="list-disc pl-4 space-y-1 text-slate-700">
                          {hyp.investigationSteps.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ul>
                        <p className="pt-2 border-t border-[#EDF3FC] text-[#10264D] font-semibold">
                          {hyp.suggestedResolution}
                        </p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* E. NLP CLUSTERING RESULTS TAB */}
      {activeTab === 'clusters' && (
        <section className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#10264D]">
              Saved K-Means Model Clusters
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Each uploaded record was assigned by the persisted training-time K-Means centroids. Cluster membership is exploratory and does not label a root cause.
            </p>
          </div>

          {!analysis.mlClusters?.length ? (
            <div className="bg-white border border-[#DCE8FA] rounded-xl p-6 text-sm text-slate-600">K-Means cluster assignments are unavailable for this saved analysis.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {analysis.mlClusters.map((cluster) => {
                const examples = analysis.records.filter((record) => record.mlClusterId === cluster.clusterId).slice(0, 2);
                return (
                  <article key={cluster.clusterId} className="bg-white border border-[#DCE8FA] rounded-xl p-4 shadow-2xs">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-sm font-bold text-[#10264D]">K-Means cluster {cluster.clusterId}</h3>
                      <span className="text-xs font-mono text-[#1769FF]">{cluster.recordCount.toLocaleString()} records</span>
                    </div>
                    <ul className="mt-3 space-y-2">
                      {examples.map((record) => <li key={record.recordId} className="border-t border-[#EDF3FC] pt-2 text-xs text-slate-600"><span className="font-mono text-slate-400">Line {record.lineNumber} · {record.component}</span><p className="mt-1 line-clamp-2 font-mono text-[#10264D]">{record.message}</p></li>)}
                    </ul>
                  </article>
                );
              })}
            </div>
          )}

          <div className="pt-4 border-t border-[#DCE8FA]">
            <h2 className="text-base font-bold text-[#10264D]">TF-IDF Issue Pattern Groups</h2>
            <p className="text-xs text-slate-500 mt-0.5">Supporting text similarity grouping of detected errors and warnings.</p>
          </div>

          {allIssueGroups.length === 0 ? (
            <div className="bg-white border border-[#DCE8FA] rounded-xl p-10 text-sm text-slate-600 text-center">
              No error or warning records were found for TF-IDF issue grouping.
            </div>
          ) : (
            <div className="space-y-3">
              {allIssueGroups.map((grp) => {
                const isExpanded = expandedClusterIds.has(grp.groupId);
                const clusterRecords =
                  recordsByGroupId.get(grp.groupId) || grp.sampleRecords;

                return (
                  <div
                    key={grp.groupId}
                    className="bg-white border border-[#DCE8FA] rounded-xl overflow-hidden shadow-2xs"
                  >
                    <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span
                            className={`px-2 py-0.5 rounded-full border font-mono font-bold ${
                              grp.kind === 'warning'
                                ? 'bg-[#FFF4DF] border-[#FDE6BD] text-amber-700'
                                : 'bg-[#EEF4FF] border-[#D4E4FC] text-[#1769FF]'
                            }`}
                          >
                            {grp.errorId} · {grp.kind === 'warning' ? 'Warning Cluster' : 'Error Cluster'}
                          </span>
                          <span className="font-mono font-bold text-[#10264D] tabular-nums">
                            {grp.occurrenceCount} record(s)
                          </span>
                          <SeverityLabel severity={grp.severity} />
                          <span className="font-semibold text-[#10264D]">{grp.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-600">
                            Components: {grp.components.join(', ')}
                          </span>
                        </div>

                        <p className="text-sm font-mono font-medium text-[#10264D] break-words">
                          {grp.representativeMessage}
                        </p>

                        <p className="text-xs font-mono text-slate-500 break-all">
                          Pattern: {grp.normalizedPattern}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleClusterExpand(grp.groupId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F4F8FF] hover:bg-[#E7F0FF] border border-[#DCE8FA] text-[#10264D] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>
                          {isExpanded
                            ? 'Hide Records'
                            : `Show Records (${clusterRecords.length})`}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[#1769FF]" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#1769FF]" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-[#DCE8FA] bg-[#F4F8FF]/60 divide-y divide-[#DCE8FA]">
                        {clusterRecords.slice(0, 30).map((rec) => (
                          <div key={rec.recordId} className="px-5 py-3 text-xs font-mono">
                            <div className="flex flex-wrap items-center gap-2 text-slate-500 mb-1 tabular-nums">
                              <span className="font-bold text-[#10264D]">
                                L{rec.lineNumber}
                              </span>
                              {rec.pageNumber !== undefined && (
                                <>
                                  <span>·</span>
                                  <span>P{rec.pageNumber}</span>
                                </>
                              )}
                              <span>·</span>
                              <span className="text-[#1769FF]">{rec.component}</span>
                              {rec.timestampIso && (
                                <>
                                  <span>·</span>
                                  <span>{formatTimestampDisplay(rec.timestampIso)}</span>
                                </>
                              )}
                            </div>
                            <p className="text-[#10264D] break-all">{rec.rawLine}</p>
                          </div>
                        ))}
                        {clusterRecords.length > 30 && (
                          <div className="px-5 py-2.5 text-xs text-slate-500 font-mono">
                            Showing first 30 of {clusterRecords.length} records in this cluster.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* F. INCIDENT CORRELATION & ANOMALIES TAB */}
      {activeTab === 'incidents' && (
        <div className="space-y-6">
          <section className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#10264D]">
                Incident Correlation ({analysis.incidents.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Related errors and warnings grouped by timestamp proximity, component, and shared
                trace identifiers.
              </p>
            </div>

            {analysis.incidents.length === 0 ? (
              <div className="bg-white border border-[#DCE8FA] rounded-xl p-8 text-sm text-slate-600 text-center">
                No multi-event error clusters or critical incidents met correlation thresholds.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {analysis.incidents.map((inc) => (
                  <div
                    key={inc.incidentId}
                    className="bg-white border border-[#DCE8FA] rounded-xl p-5 space-y-3 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#EEF4FF] border border-[#D4E4FC] font-mono font-bold text-[#1769FF]">
                        {inc.incidentId}
                      </span>
                      <SeverityLabel severity={inc.severity} />
                    </div>
                    <h3 className="text-sm font-bold text-[#10264D]">{inc.title}</h3>
                    <div className="text-xs text-slate-500 font-mono tabular-nums space-y-0.5">
                      <p>
                        Time Range: {formatTimestampDisplay(inc.startTime)} →{' '}
                        {formatTimestampDisplay(inc.endTime)}
                      </p>
                      <p>
                        Affected Component: {inc.mainComponent} · Related Events:{' '}
                        {inc.relatedRecordCount}
                      </p>
                      {inc.sharedIdentifiers.length > 0 && (
                        <p>Shared Trace IDs: {inc.sharedIdentifiers.join(', ')}</p>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {inc.possibleExplanation}
                    </p>
                    <div className="pt-2 border-t border-[#EDF3FC]">
                      <p className="text-xs font-semibold text-slate-500 mb-1">
                        Supporting Events
                      </p>
                      <ul className="space-y-1 font-mono text-[11px] text-slate-700">
                        {inc.evidence.map((ev, idx) => (
                          <li key={idx} className="truncate">
                            {ev}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#10264D]">
                Exploratory Anomaly Detection ({analysis.anomalies.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Saved Isolation Forest outliers and statistical time-window spikes. Scores are
                unsupervised signals and require manual review.
              </p>
            </div>

            {analysis.anomalies.length === 0 ? (
              <div className="bg-white border border-[#DCE8FA] rounded-xl p-8 text-sm text-slate-600 text-center">
                No anomalies detected in this log dataset.
              </div>
            ) : (
              <div className="divide-y divide-[#DCE8FA] bg-white border border-[#DCE8FA] rounded-xl shadow-2xs">
                {analysis.anomalies.map((anm) => (
                  <div key={anm.anomalyId} className="p-5 flex items-start gap-3">
                    <AlertTriangle
                      className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-[#10264D]">
                          {anm.anomalyId}
                        </span>
                        <span>·</span>
                        <span className="font-semibold text-amber-700">{anm.type}</span>
                        <span>·</span>
                        <span className="font-mono text-[#1769FF]">
                          Component: {anm.component}
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">Score: {anm.score}</span>
                      </div>
                      <p className="text-sm text-[#10264D]">{anm.description}</p>
                      <p className="text-xs text-slate-500">{anm.disclaimer}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* G. TIMELINE ANALYSIS TAB */}
      {activeTab === 'timeline' && (
        <div className="space-y-5">
          <section className="bg-white border border-[#DCE8FA] rounded-xl p-5 shadow-2xs">
            <h2 className="text-base font-bold text-[#10264D] mb-4">
              Timeline Summary &amp; Incident Periods
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-sm">
              <div>
                <dt className="text-xs text-slate-500">First Detected Issue</dt>
                <dd className="font-mono text-xs font-semibold text-[#10264D] mt-1 tabular-nums">
                  {formatTimestampDisplay(s.firstErrorTime)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Last Detected Issue</dt>
                <dd className="font-mono text-xs font-semibold text-[#10264D] mt-1 tabular-nums">
                  {formatTimestampDisplay(s.lastErrorTime)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Repeated Error Intervals</dt>
                <dd className="font-mono text-sm font-bold text-[#10264D] mt-1 tabular-nums">
                  {s.repeatedIntervalsCount}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Unusual Activity Spikes</dt>
                <dd className="font-mono text-sm font-bold text-amber-600 mt-1 tabular-nums">
                  {analysis.timeline.filter((b) => b.isSpike).length}
                </dd>
              </div>
            </dl>
          </section>

          <TimelineChartCard timeline={analysis.timeline} />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <SeverityDonutChart
              kindDistribution={kindDistribution}
              severityDistribution={analysis.severityDistribution}
              totalRecords={s.totalLogEntries}
            />
            <CategoryDistributionCard categoryDistribution={analysis.categoryDistribution} />
          </div>

          <ComponentVolumeCard
            componentVolume={componentVolume}
            componentAnalysis={analysis.componentAnalysis}
            totalRecords={s.totalLogEntries}
          />
        </div>
      )}

      {/* H. RAW LOG EVIDENCE TAB */}
      {activeTab === 'raw-logs' && (
        <section className="bg-white border border-[#DCE8FA] rounded-xl overflow-hidden shadow-2xs">
          <div className="px-5 py-4 border-b border-[#DCE8FA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#10264D]">Raw Log Evidence</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Original parsed log lines with keyword and search highlighting
              </p>
            </div>

            <button
              type="button"
              onClick={() => setRawExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F4F8FF] border border-[#DCE8FA] rounded-lg text-xs font-semibold text-[#10264D] hover:bg-[#E7F0FF] whitespace-nowrap shrink-0"
            >
              <span>{rawExpanded ? 'Collapse Evidence' : 'Expand Evidence'}</span>
              {rawExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 text-[#1769FF]" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-[#1769FF]" aria-hidden="true" />
              )}
            </button>
          </div>

          {rawExpanded && (
            <>
              <div className="p-4 border-b border-[#DCE8FA] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F4F8FF]/40">
                <div className="relative flex-1 max-w-md">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={rawSearch}
                    onChange={(e) => {
                      setRawSearch(e.target.value);
                      setRawPage(1);
                    }}
                    placeholder="Filter and highlight log lines..."
                    aria-label="Filter raw log evidence"
                    className="w-full pl-9 pr-3 py-2 text-xs border border-[#DCE8FA] rounded-lg bg-white text-[#10264D] focus:outline-none focus:ring-2 focus:ring-[#1769FF]"
                  />
                </div>

                <select
                  value={rawKindFilter}
                  onChange={(e) => {
                    setRawKindFilter(e.target.value);
                    setRawPage(1);
                  }}
                  aria-label="Filter log level kind"
                  className="px-3 py-2 text-xs font-medium border border-[#DCE8FA] rounded-lg bg-white text-[#10264D] focus:outline-none focus:ring-2 focus:ring-[#1769FF]"
                >
                  <option value="all">All Record Types</option>
                  <option value="error">Errors Only</option>
                  <option value="warning">Warnings Only</option>
                  <option value="info">Info Only</option>
                  <option value="debug">Debug Only</option>
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE8FA] bg-[#F4F8FF] text-[#10264D] font-semibold">
                      <th className="py-2.5 px-4">Loc</th>
                      <th className="py-2.5 px-4">Timestamp</th>
                      <th className="py-2.5 px-4">Severity</th>
                      <th className="py-2.5 px-4">Component</th>
                      <th className="py-2.5 px-4">ML assignment</th>
                      <th className="py-2.5 px-4">Original Log Message</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF3FC] font-mono">
                    {paginatedRaw.map((rec) => (
                      <tr key={rec.recordId} className="hover:bg-[#F4F8FF]/50">
                        <td className="py-2.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                          L{rec.lineNumber}
                          {rec.pageNumber ? ` · P${rec.pageNumber}` : ''}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                          {rec.timestampIso ? formatTimestampDisplay(rec.timestampIso) : '—'}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap font-sans">
                          <SeverityLabel
                            severity={rec.severity}
                            source={rec.severitySource}
                            showSource
                          />
                        </td>
                        <td className="py-2.5 px-4 text-[#1769FF] whitespace-nowrap">
                          {rec.component}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                          {rec.mlPredictedCategory
                            ? `${rec.mlPredictedCategory}${rec.mlPredictionConfidence === undefined ? '' : ` (${(rec.mlPredictionConfidence * 100).toFixed(0)}%)`}`
                            : `Cluster ${rec.mlClusterId ?? '—'}${rec.isAnomaly ? ` · outlier ${rec.anomalyScore}` : ''}`}
                        </td>
                        <td className="py-2.5 px-4 text-[#10264D] break-all max-w-2xl">
                          {highlightLogText(rec.rawLine, rawSearch)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 border-t border-[#DCE8FA] bg-[#F4F8FF]/40 flex items-center justify-between text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  Showing{' '}
                  {filteredRawRecords.length === 0 ? 0 : (safeRawPage - 1) * rawPageSize + 1}–
                  {Math.min(safeRawPage * rawPageSize, filteredRawRecords.length)} of{' '}
                  {filteredRawRecords.length} record(s)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeRawPage <= 1}
                    onClick={() => setRawPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous log stream page"
                    className="p-1.5 bg-white border border-[#DCE8FA] rounded-lg hover:bg-[#F4F8FF] disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4 text-[#10264D]" />
                  </button>
                  <span className="font-mono tabular-nums font-semibold text-[#10264D]">
                    {safeRawPage} / {rawTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeRawPage >= rawTotalPages}
                    onClick={() => setRawPage((p) => Math.min(rawTotalPages, p + 1))}
                    aria-label="Next log stream page"
                    className="p-1.5 bg-white border border-[#DCE8FA] rounded-lg hover:bg-[#F4F8FF] disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4 text-[#10264D]" />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* Error Detail Inspector Drawer */}
      {selectedGroup && (
        <ErrorDetailModal
          group={selectedGroup}
          hypothesis={hypothesisByGroupId.get(selectedGroup.groupId)}
          allRecords={analysis.records}
          onClose={() => setSelectedGroup(null)}
        />
      )}
    </div>
  );
}
