import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
} from 'lucide-react';
import { ChartsSection } from '../components/ChartsSection';
import { ErrorDetailModal } from '../components/ErrorDetailModal';
import { SeverityLabel } from '../components/SeverityLabel';
import {
  formatBytes,
  formatTimestampDisplay,
  getExportUrl,
} from '../services/api';
import type {
  CompleteAnalysisResult,
  ErrorGroup,
  LogSeverity,
} from '../types/logTracer';

interface AnalysisResultsPageProps {
  analysis: CompleteAnalysisResult;
}

type ResultsTab =
  | 'overview'
  | 'errors'
  | 'root-cause'
  | 'components'
  | 'logs';

type SortField = 'occurrences' | 'severity' | 'timestamp' | 'component';

const SEVERITY_ORDER: Record<LogSeverity, number> = {
  Critical: 5,
  High: 4,
  Medium: 3,
  Low: 2,
  Informational: 1,
};

export function AnalysisResultsPage({ analysis }: AnalysisResultsPageProps) {
  const [activeTab, setActiveTab] = useState<ResultsTab>('errors');
  const [selectedGroup, setSelectedGroup] = useState<ErrorGroup | null>(null);

  // Error table filters, sort & pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [timeFrom, setTimeFrom] = useState('');
  const [timeTo, setTimeTo] = useState('');
  const [sortField, setSortField] = useState<SortField>('severity');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Raw log stream filters & pagination
  const [rawSearch, setRawSearch] = useState('');
  const [rawKindFilter, setRawKindFilter] = useState<string>('all');
  const [rawPage, setRawPage] = useState(1);
  const rawPageSize = 25;

  const hypothesisByGroupId = useMemo(
    () => new Map(analysis.rootCauseHypotheses.map((h) => [h.groupId, h])),
    [analysis.rootCauseHypotheses]
  );

  const uniqueCategories = useMemo(
    () => Array.from(new Set(analysis.errorGroups.map((g) => g.category))),
    [analysis.errorGroups]
  );

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const fromMs = timeFrom ? Date.parse(timeFrom) : null;
    const toMs = timeTo ? Date.parse(timeTo) : null;

    const list = analysis.errorGroups.filter((grp) => {
      if (severityFilter !== 'All' && grp.severity !== severityFilter) return false;
      if (categoryFilter !== 'All' && grp.category !== categoryFilter) return false;

      if (q) {
        const hay = `${grp.errorId} ${grp.representativeMessage} ${grp.primaryComponent} ${grp.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (fromMs !== null && !Number.isNaN(fromMs)) {
        const firstMs = grp.firstTimestamp ? Date.parse(grp.firstTimestamp) : null;
        if (firstMs === null || firstMs < fromMs) return false;
      }
      if (toMs !== null && !Number.isNaN(toMs)) {
        const lastMs = grp.lastTimestamp ? Date.parse(grp.lastTimestamp) : null;
        if (lastMs === null || lastMs > toMs) return false;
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
    analysis.errorGroups,
    searchQuery,
    severityFilter,
    categoryFilter,
    timeFrom,
    timeTo,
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

  const s = analysis.stats;

  const summaryItems = [
    { label: 'Total Log Entries', value: s.totalLogEntries.toLocaleString() },
    { label: 'Total Errors', value: s.totalErrors.toLocaleString(), tone: s.totalErrors > 0 ? 'text-red-600' : 'text-emerald-700' },
    { label: 'Total Warnings', value: s.totalWarnings.toLocaleString(), tone: s.totalWarnings > 0 ? 'text-amber-600' : 'text-slate-900' },
    { label: 'Critical Events', value: s.totalCriticalEvents.toLocaleString(), tone: s.totalCriticalEvents > 0 ? 'text-red-700' : 'text-slate-900' },
    { label: 'Informational', value: s.totalInfoRecords.toLocaleString() },
    { label: 'Unique Categories', value: s.uniqueErrorCategories.toLocaleString() },
    { label: 'Affected Components', value: s.uniqueAffectedComponents.toLocaleString() },
  ];

  const tabs: Array<{ id: ResultsTab; label: string }> = [
    { id: 'errors', label: `Error Details (${analysis.errorGroups.length})` },
    { id: 'overview', label: 'Overview & Timeline' },
    {
      id: 'root-cause',
      label: `Root Cause & Incidents (${analysis.rootCauseHypotheses.length})`,
    },
    { id: 'components', label: `Components (${analysis.componentAnalysis.length})` },
    { id: 'logs', label: `Parsed Log Stream (${analysis.records.length})` },
  ];

  return (
    <div className="space-y-8">
      {/* Header + Export Actions */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight break-words">
            {analysis.fileName}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
            <span className="uppercase">{analysis.fileType}</span>
            <span aria-hidden="true">·</span>
            <span>{formatBytes(analysis.fileSizeBytes)}</span>
            {analysis.pageCount !== undefined && (
              <>
                <span aria-hidden="true">·</span>
                <span>{analysis.pageCount} PDF page(s)</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Analyzed {formatTimestampDisplay(analysis.analyzedAt)}</span>
            <span aria-hidden="true">·</span>
            <span>ID {analysis.analysisId}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={getExportUrl(analysis.analysisId, 'pdf')}
            download
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
            <span>Export PDF</span>
          </a>
          <a
            href={getExportUrl(analysis.analysisId, 'csv')}
            download
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
            <span>Export CSV</span>
          </a>
          <a
            href={getExportUrl(analysis.analysisId, 'json')}
            download
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
            <span>Export JSON</span>
          </a>
        </div>
      </div>

      {/* Overall Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {summaryItems.map((item) => (
          <div
            key={item.label}
            className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between"
          >
            <span className="text-xs text-slate-500">{item.label}</span>
            <span
              className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${
                item.tone || 'text-slate-900'
              }`}
            >
              {item.value}
            </span>
          </div>
        ))}
      </div>

      {/* Generated Incident Summary */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Analysis Summary</h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {s.explicitSeverityCount} explicit severity · {s.inferredSeverityCount} inferred severity
          </span>
        </div>
        <p className="mt-2 text-sm text-slate-700 leading-relaxed">{analysis.summaryText}</p>
        {analysis.extractionNotes.length > 0 && (
          <p className="mt-2 text-xs text-slate-500">{analysis.extractionNotes.join(' ')}</p>
        )}
      </section>

      {/* Navigation Tabs */}
      <div className="border-b border-slate-200 overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max" role="tablist">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: ERROR DETAILS TABLE */}
      {activeTab === 'errors' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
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
                  placeholder="Search error message, ID, component, or category..."
                  aria-label="Search detected errors"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={severityFilter}
                  onChange={(e) => {
                    setSeverityFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by severity"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
                >
                  <option value="All">All Severities</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>

                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by category"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
                >
                  <option value="All">All Categories</option>
                  {uniqueCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                {s.hasTimestamps && (
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <input
                      type="datetime-local"
                      value={timeFrom}
                      onChange={(e) => {
                        setTimeFrom(e.target.value);
                        setPage(1);
                      }}
                      aria-label="Filter start time"
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
                    />
                    <span>to</span>
                    <input
                      type="datetime-local"
                      value={timeTo}
                      onChange={(e) => {
                        setTimeTo(e.target.value);
                        setPage(1);
                      }}
                      aria-label="Filter end time"
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {filteredGroups.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-600">
              {analysis.errorGroups.length === 0
                ? 'No explicit errors or warnings were detected in the uploaded logs.'
                : 'No error groups match the current search and filter criteria.'}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Error ID</th>
                      <th className="py-3 px-4">Error Message</th>
                      <th className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleSortToggle('severity')}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          <span>Severity</span>
                          <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleSortToggle('timestamp')}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          <span>Timestamp</span>
                          <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </th>
                      <th className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleSortToggle('component')}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          <span>Component</span>
                          <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </th>
                      <th className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleSortToggle('occurrences')}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          <span>Occurrences</span>
                          <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedGroups.map((grp) => (
                      <tr
                        key={grp.groupId}
                        onClick={() => setSelectedGroup(grp)}
                        className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                          {grp.errorId}
                        </td>
                        <td className="py-3 px-4 max-w-md">
                          <p className="text-xs font-mono text-slate-900 truncate">
                            {grp.representativeMessage}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <SeverityLabel
                            severity={grp.severity}
                            source={grp.severitySource}
                            showSource
                          />
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                          {grp.category}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {formatTimestampDisplay(grp.firstTimestamp)}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-800 whitespace-nowrap">
                          {grp.primaryComponent}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {grp.occurrenceCount}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {grp.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  Showing {(safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, filteredGroups.length)} of{' '}
                  {filteredGroups.length} group(s) · Click a row to inspect original evidence
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous page"
                    className="p-1.5 border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="font-mono tabular-nums">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Next page"
                    className="p-1.5 border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* TAB 2: OVERVIEW & TIMELINE */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-6">
            <h2 className="text-base font-semibold text-slate-900 mb-4">Error Timeline Summary</h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-sm">
              <div>
                <dt className="text-xs text-slate-500">First Detected Issue</dt>
                <dd className="font-mono text-xs text-slate-900 mt-1 tabular-nums">
                  {formatTimestampDisplay(s.firstErrorTime)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Last Detected Issue</dt>
                <dd className="font-mono text-xs text-slate-900 mt-1 tabular-nums">
                  {formatTimestampDisplay(s.lastErrorTime)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Repeated Error Intervals</dt>
                <dd className="font-mono text-sm font-semibold text-slate-900 mt-1 tabular-nums">
                  {s.repeatedIntervalsCount}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Unusual Activity Spikes</dt>
                <dd className="font-mono text-sm font-semibold text-amber-700 mt-1 tabular-nums">
                  {analysis.timeline.filter((b) => b.isSpike).length}
                </dd>
              </div>
            </dl>
          </section>

          <ChartsSection
            severityDistribution={analysis.severityDistribution}
            categoryDistribution={analysis.categoryDistribution}
            timeline={analysis.timeline}
            componentAnalysis={analysis.componentAnalysis}
          />
        </div>
      )}

      {/* TAB 3: ROOT-CAUSE HYPOTHESES, INCIDENTS & ANOMALIES */}
      {activeTab === 'root-cause' && (
        <div className="space-y-8">
          {/* Root-Cause Hypotheses */}
          <section className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Explainable Root-Cause Hypotheses
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hypotheses are inferred from extracted error patterns, stack traces, and HTTP codes
                and are never presented as confirmed causes without external telemetry.
              </p>
            </div>

            {analysis.rootCauseHypotheses.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-8 text-sm text-slate-600 text-center">
                No errors or warnings were detected, so no root-cause hypotheses are required.
              </div>
            ) : (
              <div className="space-y-4">
                {analysis.rootCauseHypotheses.map((hyp) => {
                  const linkedGroup = analysis.errorGroups.find(
                    (g) => g.groupId === hyp.groupId
                  );
                  return (
                    <article
                      key={hyp.groupId}
                      className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
                            <span className="font-mono font-semibold text-slate-800">
                              {hyp.errorId}
                            </span>
                            <span aria-hidden="true">·</span>
                            <SeverityLabel severity={hyp.severity} />
                            <span aria-hidden="true">·</span>
                            <span>{hyp.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{hyp.affectedComponent}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {hyp.occurrenceCount} occurrence(s)
                            </span>
                          </div>
                          <h3 className="text-sm font-mono font-semibold text-slate-900 break-words">
                            {hyp.errorDescription}
                          </h3>
                        </div>

                        {linkedGroup && (
                          <button
                            type="button"
                            onClick={() => setSelectedGroup(linkedGroup)}
                            className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap shrink-0"
                          >
                            Inspect Original Logs
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-slate-100 text-sm">
                        <div className="space-y-3">
                          <div>
                            <p className="text-xs font-medium text-slate-500">
                              Possible Cause ({hyp.evidenceSufficiency} Evidence)
                            </p>
                            <p className="mt-1 text-slate-900">{hyp.possibleCause}</p>
                          </div>
                          <div>
                            <p className="text-xs font-medium text-slate-500">Why Detected</p>
                            <p className="mt-1 text-slate-700">{hyp.detectionReason}</p>
                          </div>
                          <div>
                            <p className="text-xs font-medium text-slate-500">Potential Impact</p>
                            <p className="mt-1 text-slate-700">{hyp.potentialImpact}</p>
                          </div>
                        </div>

                        <div className="space-y-3">
                          <div>
                            <p className="text-xs font-medium text-slate-500">
                              Recommended Investigation
                            </p>
                            <ul className="mt-1 list-disc pl-5 space-y-1 text-slate-700">
                              {hyp.investigationSteps.map((step, idx) => (
                                <li key={idx}>{step}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="text-xs font-medium text-slate-500">
                              Suggested Resolution
                            </p>
                            <p className="mt-1 text-slate-900">{hyp.suggestedResolution}</p>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Correlated Candidate Incidents */}
          <section className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Correlated Candidate Incidents ({analysis.incidents.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Events grouped by timestamp proximity, affected component, or shared request
                identifiers. Temporal correlation does not establish direct causality.
              </p>
            </div>

            {analysis.incidents.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-600">
                No multi-event error clusters or critical incidents met correlation thresholds.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {analysis.incidents.map((inc) => (
                  <div
                    key={inc.incidentId}
                    className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-800">
                        {inc.incidentId}
                      </span>
                      <SeverityLabel severity={inc.severity} />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">{inc.title}</h3>
                    <div className="text-xs text-slate-500 font-mono tabular-nums space-y-0.5">
                      <p>
                        Window: {formatTimestampDisplay(inc.startTime)} →{' '}
                        {formatTimestampDisplay(inc.endTime)}
                      </p>
                      <p>
                        Main Component: {inc.mainComponent} · Related Events:{' '}
                        {inc.relatedRecordCount}
                      </p>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {inc.possibleExplanation}
                    </p>
                    <div className="pt-2 border-t border-slate-100">
                      <p className="text-xs font-medium text-slate-500 mb-1">Log Evidence</p>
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

          {/* Exploratory Anomaly Detection */}
          <section className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Exploratory Anomaly Detection ({analysis.anomalies.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Suspicious patterns identified by Isolation Forest and statistical interval spikes.
                These are exploratory leads requiring verification, not confirmed errors.
              </p>
            </div>

            {analysis.anomalies.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-600">
                No statistical anomalies or unusual bursts were flagged (or dataset size was below
                Isolation Forest minimum threshold of 12 records).
              </div>
            ) : (
              <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
                {analysis.anomalies.map((anm) => (
                  <div key={anm.anomalyId} className="p-5 flex items-start gap-3">
                    <AlertTriangle
                      className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-800">
                          {anm.anomalyId}
                        </span>
                        <span>·</span>
                        <span className="font-medium text-amber-800">{anm.type}</span>
                        <span>·</span>
                        <span className="font-mono">Component: {anm.component}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">Score: {anm.score}</span>
                      </div>
                      <p className="text-sm text-slate-900">{anm.description}</p>
                      <p className="text-xs text-slate-500">{anm.disclaimer}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: COMPONENT ANALYSIS */}
      {activeTab === 'components' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {analysis.componentAnalysis.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-600">
              No components reported errors or warnings in this log file.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Affected Component</th>
                    <th className="py-3 px-4 text-right">Errors</th>
                    <th className="py-3 px-4 text-right">Warnings</th>
                    <th className="py-3 px-4 text-right">Critical</th>
                    <th className="py-3 px-4">Most Frequent Error</th>
                    <th className="py-3 px-4">First Occurrence</th>
                    <th className="py-3 px-6">Last Occurrence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analysis.componentAnalysis.map((comp) => (
                    <tr key={comp.component} className="hover:bg-slate-50/80">
                      <td className="py-3 px-6 font-mono text-xs font-semibold text-slate-900">
                        {comp.component}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-red-600 tabular-nums">
                        {comp.errorCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-amber-600 tabular-nums">
                        {comp.warningCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-800 tabular-nums">
                        {comp.criticalCount}
                      </td>
                      <td className="py-3 px-4 max-w-sm">
                        <p className="font-mono text-xs text-slate-700 truncate">
                          {comp.mostFrequentError}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatTimestampDisplay(comp.firstOccurrence)}
                      </td>
                      <td className="py-3 px-6 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatTimestampDisplay(comp.lastOccurrence)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 5: PARSED LOG STREAM */}
      {activeTab === 'logs' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                placeholder="Filter parsed log lines..."
                aria-label="Filter parsed log lines"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <select
              value={rawKindFilter}
              onChange={(e) => {
                setRawKindFilter(e.target.value);
                setRawPage(1);
              }}
              aria-label="Filter log level kind"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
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
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                  <th className="py-2.5 px-4">Loc</th>
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Severity</th>
                  <th className="py-2.5 px-4">Component</th>
                  <th className="py-2.5 px-4">Original Log Line</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {paginatedRaw.map((rec) => (
                  <tr key={rec.recordId} className="hover:bg-slate-50">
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
                    <td className="py-2.5 px-4 text-slate-800 whitespace-nowrap">
                      {rec.component}
                    </td>
                    <td className="py-2.5 px-4 text-slate-900 break-all max-w-2xl">
                      {rec.rawLine}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              Showing {filteredRawRecords.length === 0 ? 0 : (safeRawPage - 1) * rawPageSize + 1}–
              {Math.min(safeRawPage * rawPageSize, filteredRawRecords.length)} of{' '}
              {filteredRawRecords.length} record(s)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeRawPage <= 1}
                onClick={() => setRawPage((p) => Math.max(1, p - 1))}
                aria-label="Previous log stream page"
                className="p-1.5 border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-mono tabular-nums">
                {safeRawPage} / {rawTotalPages}
              </span>
              <button
                type="button"
                disabled={safeRawPage >= rawTotalPages}
                onClick={() => setRawPage((p) => Math.min(rawTotalPages, p + 1))}
                aria-label="Next log stream page"
                className="p-1.5 border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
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
