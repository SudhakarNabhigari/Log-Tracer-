import type {
  ClassifiedLogRecord,
  ErrorCategory,
  ErrorGroup,
  RootCauseHypothesis,
} from '../types.ts';

interface KnowledgeTemplate {
  possibleCause: string;
  potentialImpact: string;
  investigationSteps: string[];
  suggestedResolution: string;
}

const CATEGORY_TEMPLATES: Record<ErrorCategory, KnowledgeTemplate> = {
  'Database Errors': {
    possibleCause:
      'Likely database connectivity disruption, exhausted connection pool, lock contention, or failing query execution.',
    potentialImpact:
      'Requests dependent on persistent reads or writes may fail, stall, or return HTTP 5xx errors.',
    investigationSteps: [
      'Check database server health, active connections, and connection pool saturation metrics.',
      'Inspect database slow-query and deadlock logs around the first observed error timestamp.',
      'Verify database credentials, network routing, and schema compatibility if migrations ran recently.',
    ],
    suggestedResolution:
      'Verify database reachability and pool sizing; tune query timeouts or resolve blocking queries if confirmed in DB telemetry.',
  },
  'Timeout Errors': {
    possibleCause:
      'Downstream dependency latency, stalled network I/O, or overloaded worker threads exceeding configured timeout thresholds.',
    potentialImpact:
      'Elevated request latency, cascading retries, and partial transaction failures.',
    investigationSteps: [
      'Compare upstream/downstream response latencies during the error interval.',
      'Check whether retries amplified load on the slow dependency.',
      'Review configured connect/read timeout values against typical service P95 latency.',
    ],
    suggestedResolution:
      'Investigate the bottlenecked downstream service before increasing timeout limits; add circuit breakers or backoff if retry storms appear.',
  },
  'Network Errors': {
    possibleCause:
      'Likely socket connection refusal, dropped TCP links, DNS resolution failure, or TLS handshake mismatch with an upstream service.',
    potentialImpact:
      'Inter-service calls or external API integrations cannot complete reliably.',
    investigationSteps: [
      'Verify that the target host/port is listening and reachable from the affected service.',
      'Inspect firewall rules, security groups, DNS records, and TLS certificate validity.',
      'Check whether the target service restarted or crashed around the failure timestamps.',
    ],
    suggestedResolution:
      'Restore target endpoint availability or correct host/port/TLS configuration once network reachability is verified.',
  },
  'Authentication Errors': {
    possibleCause:
      'Likely expired tokens/certificates, mismatched API keys, invalid user credentials, or clock skew affecting token validation.',
    potentialImpact:
      'Legitimate clients or background jobs may be rejected with 401 Unauthorized responses.',
    investigationSteps: [
      'Check whether an API key, signing secret, or OAuth token recently expired or rotated.',
      'Confirm system clock synchronization (NTP) across auth issuers and verifiers.',
      'Distinguish isolated invalid login attempts from sudden system-wide token failures.',
    ],
    suggestedResolution:
      'Rotate or resynchronize expired credentials/secrets if system-wide failures are confirmed; enforce rate limiting if brute-force patterns appear.',
  },
  'Permission Errors': {
    possibleCause:
      'Possible filesystem permission mismatch, insufficient IAM/database role privileges, or restrictive access policy.',
    potentialImpact:
      'Affected operations cannot read/write protected resources or execute privileged actions.',
    investigationSteps: [
      'Identify the OS user, service account, or database role running the affected component.',
      'Compare required file/directory/API permissions against current ACLs or IAM policies.',
    ],
    suggestedResolution:
      'Grant least-privilege permissions required by the service account after confirming expected ownership.',
  },
  'Memory Errors': {
    possibleCause:
      'Possible heap exhaustion, unbounded in-memory caching/buffering, or OS out-of-memory termination.',
    potentialImpact:
      'Process crashes, severe garbage-collection pauses, or abrupt worker restarts.',
    investigationSteps: [
      'Capture heap profiles and resident memory metrics leading up to the failure.',
      'Check for unusually large payloads, batch sizes, or unclosed streams processed just prior to the error.',
    ],
    suggestedResolution:
      'Stream large payloads instead of buffering in memory and verify container/runtime memory limits.',
  },
  'API Errors': {
    possibleCause:
      'Upstream/downstream HTTP errors, invalid request payloads, rate limiting (HTTP 429), or endpoint contract mismatches.',
    potentialImpact:
      'Failed API responses and degraded user or integration workflows.',
    investigationSteps: [
      'Inspect HTTP status codes, request paths, and response payloads for the failing endpoints.',
      'Check upstream API quotas/rate limits and recent schema or payload changes.',
    ],
    suggestedResolution:
      'Validate request payloads against the API contract and add rate-limit backoff if HTTP 429 responses are present.',
  },
  'Configuration Errors': {
    possibleCause:
      'Possible missing environment variable, malformed config file, missing file path, or port binding conflict.',
    potentialImpact:
      'Service startup failure or runtime misrouting of requests/resources.',
    investigationSteps: [
      'Diff current environment variables and configuration files against expected schema.',
      'Verify referenced file paths exist in the deployment environment and ports are unbound.',
    ],
    suggestedResolution:
      'Supply the missing or corrected configuration keys/paths and restart the affected service.',
  },
  'Application Errors': {
    possibleCause:
      'Likely unhandled runtime exception, null/undefined dereference, type mismatch, or assertion failure in application code.',
    potentialImpact:
      'Failed requests, aborted background tasks, or worker instability.',
    investigationSteps: [
      'Inspect the attached stack trace and source line numbers to locate the throwing function.',
      'Check recent code deployments and input data edge cases triggering the exception.',
    ],
    suggestedResolution:
      'Reproduce the failing input against the stack trace location and add defensive validation or error handling.',
  },
  'Unknown / Other Errors': {
    possibleCause:
      'Insufficient structured evidence in the log text alone to isolate a specific subsystem cause.',
    potentialImpact:
      'Potential service disruption depending on frequency and affected component.',
    investigationSteps: [
      'Inspect surrounding INFO/DEBUG log lines immediately preceding and following these entries.',
      'Correlate timestamps with deployment history, resource utilization, and upstream alerts.',
    ],
    suggestedResolution:
      'Insufficient evidence in the uploaded logs to recommend a specific fix beyond contextual log inspection.',
  },
};

export function generateRootCauseHypotheses(
  errorGroups: ErrorGroup[],
  records: ClassifiedLogRecord[]
): RootCauseHypothesis[] {
  const recordById = new Map(records.map((r) => [r.recordId, r]));

  return errorGroups.slice(0, 20).map((group) => {
    const template = CATEGORY_TEMPLATES[group.category];
    const groupRecords = group.relatedRecordIds
      .map((id) => recordById.get(id))
      .filter((r): r is ClassifiedLogRecord => Boolean(r));

    const evidence: string[] = [];
    const sampleLocs = group.sampleRecords
      .slice(0, 4)
      .map((s) => `Line ${s.lineNumber}${s.pageNumber ? ` (Page ${s.pageNumber})` : ''}: ${s.rawLine.slice(0, 140)}`);
    evidence.push(...sampleLocs);

    if (group.occurrenceCount > 1) {
      evidence.push(
        `Observed ${group.occurrenceCount} similar occurrence(s)${group.firstTimestamp && group.lastTimestamp ? ` between ${group.firstTimestamp} and ${group.lastTimestamp}` : ''}.`
      );
    }

    const exceptions = Array.from(
      new Set(groupRecords.map((r) => r.exceptionName).filter((x): x is string => Boolean(x)))
    );
    const httpStatuses = Array.from(
      new Set(groupRecords.map((r) => r.httpStatus).filter((x): x is number => x !== null))
    );

    let contextualCause = template.possibleCause;
    if (exceptions.length > 0) {
      contextualCause += ` Observed exception type(s): ${exceptions.join(', ')}.`;
    }
    if (httpStatuses.length > 0) {
      contextualCause += ` Associated HTTP status code(s): ${httpStatuses.join(', ')}.`;
    }

    let evidenceSufficiency: RootCauseHypothesis['evidenceSufficiency'] = 'Moderate';
    if (group.category === 'Unknown / Other Errors' && exceptions.length === 0 && httpStatuses.length === 0) {
      evidenceSufficiency = 'Limited';
    } else if (
      group.occurrenceCount >= 2 &&
      (group.sampleRecords.some((s) => Boolean(s.stackTrace)) || exceptions.length > 0 || httpStatuses.length > 0 || group.category !== 'Unknown / Other Errors')
    ) {
      evidenceSufficiency = 'High';
    }

    const suggestedResolution =
      evidenceSufficiency === 'Limited'
        ? 'Insufficient evidence in the log message alone to prescribe a targeted remediation. Inspect neighboring log entries around the reported lines.'
        : template.suggestedResolution;

    return {
      groupId: group.groupId,
      errorId: group.errorId,
      kind: group.kind,
      errorDescription: group.representativeMessage,
      detectionReason: `${group.detectionReason} (${group.severitySource} severity: ${group.severity}).`,
      affectedComponent: group.components.join(', '),
      occurrenceCount: group.occurrenceCount,
      severity: group.severity,
      category: group.category,
      possibleCause: contextualCause,
      evidence,
      potentialImpact: template.potentialImpact,
      investigationSteps: template.investigationSteps,
      suggestedResolution,
      evidenceSufficiency,
    };
  });
}
