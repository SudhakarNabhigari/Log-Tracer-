import { X } from 'lucide-react';
import { formatTimestampDisplay } from '../services/api';
import type {
  ClassifiedLogRecord,
  ErrorGroup,
  RootCauseHypothesis,
} from '../types/logTracer';
import { SeverityLabel } from './SeverityLabel';

interface ErrorDetailModalProps {
  group: ErrorGroup;
  hypothesis?: RootCauseHypothesis;
  allRecords: ClassifiedLogRecord[];
  onClose: () => void;
}

export function ErrorDetailModal({
  group,
  hypothesis,
  allRecords,
  onClose,
}: ErrorDetailModalProps) {
  const memberRecords = allRecords.filter((r) => r.groupId === group.groupId);
  const firstRecord = memberRecords[0] || group.sampleRecords[0];

  // Surrounding log lines around the first occurrence for authentic context
  const contextWindow = firstRecord
    ? allRecords.filter(
        (r) =>
          r.lineNumber >= firstRecord.lineNumber - 2 &&
          r.lineNumber <= firstRecord.lineNumber + 2
      )
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-slate-950/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="error-detail-title"
    >
      <div className="w-full max-w-3xl h-full bg-white border-l border-slate-200 flex flex-col shadow-xl">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5">
              <span className="font-mono font-semibold text-slate-800">{group.errorId}</span>
              <span aria-hidden="true">·</span>
              <SeverityLabel
                severity={group.severity}
                source={group.severitySource}
                showSource
              />
              <span aria-hidden="true">·</span>
              <span>{group.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{group.occurrenceCount} occurrence(s)</span>
            </div>
            <h2
              id="error-detail-title"
              className="text-lg font-semibold text-slate-900 break-words"
            >
              {group.representativeMessage}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close error details"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8">
          {/* Metadata Grid */}
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-6 border-b border-slate-100 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Primary Component</dt>
              <dd className="font-mono text-slate-900 mt-0.5">{group.primaryComponent}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">First / Last Seen</dt>
              <dd className="font-mono text-xs text-slate-800 mt-0.5 tabular-nums">
                {formatTimestampDisplay(group.firstTimestamp)}
                {group.lastTimestamp && group.lastTimestamp !== group.firstTimestamp
                  ? ` → ${formatTimestampDisplay(group.lastTimestamp)}`
                  : ''}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500">Detection Basis</dt>
              <dd className="text-slate-800 mt-0.5">{group.detectionReason}</dd>
            </div>
          </dl>

          {/* Root-Cause Hypothesis */}
          {hypothesis && (
            <section className="space-y-4 pb-6 border-b border-slate-100">
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Root-Cause Hypothesis
                </h3>
                <span className="text-xs text-slate-500">
                  Evidence sufficiency: <strong className="text-slate-800">{hypothesis.evidenceSufficiency}</strong>
                </span>
              </div>

              <div className="space-y-3 text-sm text-slate-700">
                <div>
                  <p className="text-xs font-medium text-slate-500">Possible Cause</p>
                  <p className="mt-1 text-slate-900">{hypothesis.possibleCause}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Potential Impact</p>
                  <p className="mt-1">{hypothesis.potentialImpact}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Recommended Investigation</p>
                  <ul className="mt-1 list-disc pl-5 space-y-1">
                    {hypothesis.investigationSteps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Suggested Resolution</p>
                  <p className="mt-1 text-slate-900">{hypothesis.suggestedResolution}</p>
                </div>
              </div>
            </section>
          )}

          {/* Original Log Evidence */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              Original Log Evidence ({memberRecords.length} matched record(s))
            </h3>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
              {memberRecords.slice(0, 20).map((rec) => (
                <div key={rec.recordId} className="p-3.5 bg-slate-50/70">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5 font-mono">
                    <span className="text-slate-800 font-medium">Line {rec.lineNumber}</span>
                    {rec.pageNumber !== undefined && (
                      <>
                        <span>·</span>
                        <span>PDF Page {rec.pageNumber}</span>
                      </>
                    )}
                    <span>·</span>
                    <span>{rec.component}</span>
                    {rec.timestampIso && (
                      <>
                        <span>·</span>
                        <span>{formatTimestampDisplay(rec.timestampIso)}</span>
                      </>
                    )}
                    {rec.isAnomaly && (
                      <>
                        <span>·</span>
                        <span className="text-amber-700 font-medium">
                          Anomaly score {rec.anomalyScore}
                        </span>
                      </>
                    )}
                  </div>
                  <pre className="text-xs font-mono text-slate-900 whitespace-pre-wrap break-all leading-relaxed">
                    {rec.rawLine}
                  </pre>
                  {rec.stackTrace && (
                    <pre className="mt-2 pt-2 border-t border-slate-200 text-xs font-mono text-slate-700 whitespace-pre-wrap break-all leading-relaxed">
                      {rec.stackTrace}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Neighboring Context */}
          {contextWindow.length > 1 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Surrounding Log Context (First Occurrence)
              </h3>
              <div className="bg-slate-900 text-slate-200 rounded-lg p-4 font-mono text-xs space-y-1.5 overflow-x-auto">
                {contextWindow.map((ctx) => (
                  <div
                    key={ctx.recordId}
                    className={`flex gap-3 ${
                      ctx.recordId === firstRecord.recordId
                        ? 'text-red-300 font-medium'
                        : 'text-slate-400'
                    }`}
                  >
                    <span className="select-none text-slate-500 w-10 shrink-0 tabular-nums">
                      L{ctx.lineNumber}
                    </span>
                    <span className="whitespace-pre-wrap break-all">{ctx.rawLine}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
