import type {
  ClassifiedLogRecord,
  ErrorCategory,
  LogSeverity,
  ParsedLogRecord,
  RecordKind,
  SeveritySource,
} from '../types.ts';

const BENIGN_NEGATION_REGEX =
  /\b(?:0\s+errors?|no\s+errors?|without\s+errors?|errors?\s*[:=]\s*0|zero\s+errors?|0\s+failures?|no\s+failures?)\b/i;

const CATEGORY_RULES: Array<{
  category: ErrorCategory;
  patterns: RegExp[];
}> = [
  {
    category: 'Database Errors',
    patterns: [
      /\b(?:sql|postgres|postgresql|mysql|mariadb|sqlite|mongodb|redis|oracle|prisma|sequelize|knex|typeorm|jdbc|odbc|sqlstate|deadlock|connection pool|db connection|database)\b/i,
      /\b(?:query failed|too many connections|relation .* does not exist|duplicate key|constraint violation)\b/i,
    ],
  },
  {
    category: 'Memory Errors',
    patterns: [
      /\b(?:outofmemory|out of memory|oom|oomkiller|heap\s+limit|heap\s+out\s+of\s+memory|memory\s+leak|cannot allocate memory|enomem|stack overflow|gc overhead)\b/i,
    ],
  },
  {
    category: 'Timeout Errors',
    patterns: [
      /\b(?:timeout|timed out|etimedout|deadline exceeded|gateway timeout|read timeout|connect timeout|request timeout|504)\b/i,
    ],
  },
  {
    category: 'Authentication Errors',
    patterns: [
      /\b(?:auth(?:entication)?\s+fail(?:ed|ure)?|invalid\s+(?:token|credentials|password|jwt|session|api\s*key)|unauthorized|token\s+expired|login\s+failed|401)\b/i,
    ],
  },
  {
    category: 'Permission Errors',
    patterns: [
      /\b(?:permission denied|access denied|forbidden|eacces|eperm|insufficient privileges|policy violation|403)\b/i,
    ],
  },
  {
    category: 'Network Errors',
    patterns: [
      /\b(?:econnrefused|econnreset|ehostunreach|enetunreach|enotfound|connection refused|connection reset|broken pipe|epipe|dns|socket hang up|ssl handshake|tls|unreachable|bad gateway|502|503)\b/i,
    ],
  },
  {
    category: 'Configuration Errors',
    patterns: [
      /\b(?:missing\s+(?:env|environment|config|configuration)|invalid\s+config(?:uration)?|enoent|no such file or directory|env(?:ironment)?\s+variable|malformed yaml|parse config|port already in use|eaddrinuse)\b/i,
    ],
  },
  {
    category: 'API Errors',
    patterns: [
      /\b(?:api\s+(?:error|failure|limit)|rate\s+limit|429|400|404|422|500|upstream\s+(?:error|returned)|http\s+[45]\d{2}|webhook\s+failed|graphql|rest\s+client)\b/i,
    ],
  },
  {
    category: 'Application Errors',
    patterns: [
      /\b(?:nullpointerexception|typeerror|referenceerror|syntaxerror|keyerror|valueerror|attributeerror|indexerror|unhandled|uncaught|traceback|segmentation fault|sigsegv|panic|stack trace|assertion failed|exception)\b/i,
    ],
  },
];

export function classifyErrorCategory(text: string, httpStatus: number | null): ErrorCategory {
  if (httpStatus === 401) return 'Authentication Errors';
  if (httpStatus === 403) return 'Permission Errors';
  if (httpStatus === 504 || httpStatus === 408) return 'Timeout Errors';
  if (httpStatus === 502 || httpStatus === 503) return 'Network Errors';

  for (const rule of CATEGORY_RULES) {
    if (rule.patterns.some((rx) => rx.test(text))) {
      return rule.category;
    }
  }

  if (httpStatus && httpStatus >= 400) {
    return 'API Errors';
  }

  return 'Unknown / Other Errors';
}

export function normalizeLogMessage(message: string): string {
  return message
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<UUID>')
    .replace(/\b\d{4}[/-]\d{2}[/-]\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b/g, '<TS>')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '<IP>')
    .replace(/\b0x[0-9a-f]+\b/gi, '<HEX>')
    .replace(/\b([a-zA-Z_]+)=["']?[^"'\s]+["']?/g, '$1=<VAL>')
    .replace(/\b\d+\b/g, '<NUM>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectAndClassifyRecord(record: ParsedLogRecord): ClassifiedLogRecord {
  const combinedText = record.stackTrace
    ? `${record.message}\n${record.stackTrace}`
    : record.message;

  const level = record.levelRaw?.toUpperCase() || null;

  let kind: RecordKind = 'info';
  let severity: LogSeverity = 'Informational';
  let severitySource: SeveritySource = 'inferred';
  let detectionReason = 'Standard informational log entry.';

  // 1. Explicit log level checks
  if (level === 'FATAL' || level === 'CRITICAL' || level === 'CRIT' || level === 'SEVERE' || level === 'EMERGENCY') {
    kind = 'error';
    severity = 'Critical';
    severitySource = 'explicit';
    detectionReason = `Explicit ${level} log level marker.`;
  } else if (level === 'ERROR' || level === 'ERR' || level === 'ALERT') {
    kind = 'error';
    severitySource = 'explicit';
    // Refine severity within explicit ERROR based on impact indicators
    if (/\b(?:oom|out of memory|panic|segfault|fatal|corruption|crash|down|unreachable|database connection failed)\b/i.test(combinedText)) {
      severity = 'Critical';
      detectionReason = `Explicit ${level} level with critical system failure indicator.`;
    } else {
      severity = 'High';
      detectionReason = `Explicit ${level} log level marker.`;
    }
  } else if (level === 'WARN' || level === 'WARNING') {
    kind = 'warning';
    severity = 'Medium';
    severitySource = 'explicit';
    detectionReason = `Explicit ${level} log level marker.`;
  } else if (level === 'INFO' || level === 'NOTICE') {
    kind = 'info';
    severity = 'Informational';
    severitySource = 'explicit';
    detectionReason = `Explicit ${level} log level marker.`;
  } else if (level === 'DEBUG' || level === 'TRACE') {
    if (
      level === 'TRACE' &&
      /\b(?:traceback|exception|error:|fault|timed out|failed)\b/i.test(combinedText) &&
      !BENIGN_NEGATION_REGEX.test(record.message)
    ) {
      kind = 'error';
      severity = 'High';
      severitySource = 'inferred';
      detectionReason = 'Inferred error from exception/traceback content in TRACE log record.';
    } else {
      kind = 'debug';
      severity = 'Informational';
      severitySource = 'explicit';
      detectionReason = `Explicit ${level} diagnostic level marker.`;
    }
  }

  // 2. Contextual inference when level is missing or HTTP status indicates failure
  const hasBenignNegation = BENIGN_NEGATION_REGEX.test(record.message);

  if (!level) {
    if (record.httpStatus !== null && record.httpStatus >= 500) {
      kind = 'error';
      severity = record.httpStatus === 503 || record.httpStatus === 504 ? 'Critical' : 'High';
      severitySource = 'inferred';
      detectionReason = `Inferred from HTTP ${record.httpStatus} server error status.`;
    } else if (record.httpStatus !== null && record.httpStatus >= 400) {
      kind = record.httpStatus === 401 || record.httpStatus === 403 || record.httpStatus === 429 ? 'warning' : 'warning';
      severity = 'Medium';
      severitySource = 'inferred';
      detectionReason = `Inferred from HTTP ${record.httpStatus} client error status.`;
    } else if (!hasBenignNegation) {
      if (/\b(?:fatal|panic|out of memory|outofmemory|segmentation fault|sigsegv|kernel panic|database connection failed|service unavailable)\b/i.test(combinedText)) {
        kind = 'error';
        severity = 'Critical';
        severitySource = 'inferred';
        detectionReason = 'Inferred critical failure from fatal error pattern in message.';
      } else if (
        record.stackTrace ||
        /\b(?:exception|traceback|connection refused|econnrefused|etimedout|timed out|authentication fail(?:ed|ure)|permission denied|sqlstate|uncaught|unhandled|failed to connect|failed to start|crash)\b/i.test(combinedText) ||
        /(?:^|\s)error:\s+/i.test(record.message)
      ) {
        kind = 'error';
        severity = 'High';
        severitySource = 'inferred';
        detectionReason = record.stackTrace
          ? 'Inferred error from attached stack trace / exception.'
          : 'Inferred error from contextual failure phrase in unstructured log.';
      } else if (/\b(?:retrying|retry attempt|deprecated|slow query|high latency|degraded|threshold exceeded|warning)\b/i.test(combinedText)) {
        kind = 'warning';
        severity = 'Medium';
        severitySource = 'inferred';
        detectionReason = 'Inferred warning from operational degradation or retry indicator.';
      } else {
        kind = 'info';
        severity = 'Informational';
        severitySource = 'inferred';
        detectionReason = 'No error or warning indicators detected; treated as informational.';
      }
    }
  } else if (kind === 'info' && !hasBenignNegation) {
    // Only upgrade explicit INFO if an actual unhandled exception or HTTP 5xx occurred
    if (record.httpStatus !== null && record.httpStatus >= 500) {
      kind = 'error';
      severity = 'High';
      severitySource = 'inferred';
      detectionReason = `Upgraded from ${level} due to HTTP ${record.httpStatus} status code.`;
    } else if (record.stackTrace) {
      kind = 'error';
      severity = 'High';
      severitySource = 'inferred';
      detectionReason = `Upgraded from ${level} due to attached stack trace.`;
    }
  }

  const category =
    kind === 'error' || kind === 'warning'
      ? classifyErrorCategory(combinedText, record.httpStatus)
      : null;

  return {
    ...record,
    kind,
    severity,
    severitySource,
    category,
    detectionReason,
    normalizedSignature: normalizeLogMessage(record.message),
    groupId: null,
    anomalyScore: null,
    isAnomaly: false,
  };
}

export function detectAndClassifyRecords(records: ParsedLogRecord[]): ClassifiedLogRecord[] {
  return records.map(detectAndClassifyRecord);
}
