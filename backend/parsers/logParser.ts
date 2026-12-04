import crypto from 'node:crypto';
import type { ExtractedLine, ParsedLogRecord } from '../types.ts';

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function parseTimestamp(raw: string | null | undefined): {
  raw: string | null;
  iso: string | null;
  ms: number | null;
} {
  if (!raw) return { raw: null, iso: null, ms: null };
  const trimmed = raw.trim();
  if (!trimmed) return { raw: null, iso: null, ms: null };

  // ISO-like or YYYY-MM-DD HH:MM:SS[,ms|.ms][Z|+HH:MM]
  const isoCandidate = trimmed.replace(/^\[|\]$/g, '');
  const normalizedIso = isoCandidate
    .replace(/^(\d{4})[/-](\d{2})[/-](\d{2})[T\s](\d{2}:\d{2}:\d{2})(?:[,.](\d{1,6}))?(Z|[+-]\d{2}:?\d{2})?$/, (_, y, m, d, t, frac, tz) => {
      const msPart = frac ? `.${frac.slice(0, 3).padEnd(3, '0')}` : '';
      const tzPart = tz || 'Z';
      return `${y}-${m}-${d}T${t}${msPart}${tzPart}`;
    });

  if (/^\d{4}-\d{2}-\d{2}T/.test(normalizedIso)) {
    const parsed = Date.parse(normalizedIso);
    if (!Number.isNaN(parsed)) {
      return { raw: trimmed, iso: new Date(parsed).toISOString(), ms: parsed };
    }
  }

  // CLF: 26/Nov/2026:10:30:12 +0000
  const clfMatch = isoCandidate.match(/^(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}:\d{2}:\d{2})(?:\s+([+-]\d{4}))?$/);
  if (clfMatch) {
    const [, day, monStr, year, time, tz] = clfMatch;
    const mon = MONTH_MAP[monStr.toLowerCase()];
    if (mon) {
      const tzFormatted = tz ? `${tz.slice(0, 3)}:${tz.slice(3)}` : 'Z';
      const candidate = `${year}-${mon}-${day}T${time}${tzFormatted}`;
      const parsed = Date.parse(candidate);
      if (!Number.isNaN(parsed)) {
        return { raw: trimmed, iso: new Date(parsed).toISOString(), ms: parsed };
      }
    }
  }

  // Syslog: Nov 26 10:30:12
  const syslogMatch = isoCandidate.match(/^([A-Za-z]{3})\s+(\d{1,2})\s+(\d{2}:\d{2}:\d{2})$/);
  if (syslogMatch) {
    const [, monStr, dayRaw, time] = syslogMatch;
    const mon = MONTH_MAP[monStr.toLowerCase()];
    if (mon) {
      const year = new Date().getUTCFullYear();
      const day = dayRaw.padStart(2, '0');
      const candidate = `${year}-${mon}-${day}T${time}Z`;
      const parsed = Date.parse(candidate);
      if (!Number.isNaN(parsed)) {
        return { raw: trimmed, iso: new Date(parsed).toISOString(), ms: parsed };
      }
    }
  }

  // Native Date.parse fallback for RFC strings
  const directParsed = Date.parse(isoCandidate);
  if (!Number.isNaN(directParsed) && /\d{4}/.test(isoCandidate)) {
    return { raw: trimmed, iso: new Date(directParsed).toISOString(), ms: directParsed };
  }

  // Time-only (HH:MM:SS[.ms]) -> anchor to today UTC for relative ordering, keep raw
  const timeOnlyMatch = isoCandidate.match(/^(\d{2}:\d{2}:\d{2})(?:[.,](\d{1,3}))?$/);
  if (timeOnlyMatch) {
    const today = new Date().toISOString().slice(0, 10);
    const msPart = timeOnlyMatch[2] ? `.${timeOnlyMatch[2].padEnd(3, '0')}` : '';
    const parsed = Date.parse(`${today}T${timeOnlyMatch[1]}${msPart}Z`);
    if (!Number.isNaN(parsed)) {
      return { raw: trimmed, iso: new Date(parsed).toISOString(), ms: parsed };
    }
  }

  return { raw: trimmed, iso: null, ms: null };
}

function isStackTraceContinuation(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  // Never merge if line begins with a timestamp or explicit log level
  if (/^\[?\d{4}[/-]\d{2}[/-]\d{2}/.test(trimmed)) return false;
  if (/^(?:[A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})/.test(trimmed)) return false;
  if (/^\[?(?:FATAL|CRITICAL|ERROR|WARN|WARNING|INFO|DEBUG|TRACE)\]?[\s:|-]/i.test(trimmed)) return false;
  if (/^\s*\{.*"(?:level|timestamp|message|msg)"/.test(trimmed)) return false;

  return (
    /^\s+at\s+/.test(line) ||
    /^\s+File\s+"/.test(line) ||
    /^\s+\.\.\.\s+\d+\s+more/.test(line) ||
    /^Caused by:/i.test(trimmed) ||
    /^Traceback \(most recent call last\):/i.test(trimmed) ||
    /^\s{2,}(?:raise|return|await|def|class|\^+|~+)/.test(line) ||
    /^(?:[A-Za-z0-9_.]*(?:Error|Exception|Panic)):\s+/.test(trimmed)
  );
}

function extractMetadataTokens(text: string): {
  pid: string | null;
  requestId: string | null;
  httpStatus: number | null;
  durationMs: number | null;
  exceptionName: string | null;
} {
  const pidMatch = text.match(/(?:\bpid[=:\s]+|\[pid\s*|\[)(\d{2,7})(?:\]|\b)/i);
  const reqMatch =
    text.match(/(?:request[_-]?id|trace[_-]?id|correlation[_-]?id|req[_-]?id)[=:\s]+["']?([A-Za-z0-9_-]{6,64})["']?/i) ||
    text.match(/\[(req-[A-Za-z0-9-]{6,64})(?:\s|\])/i);
  const statusMatch = text.match(/(?:\bstatus[=:\s]+|\bHTTP\/\d\.\d"\s+|\bcode[=:\s]+)(\d{3})\b/i);
  const durMatch = text.match(/(?:duration|latency|elapsed|took|time)[=:\s]+(\d+(?:\.\d+)?)\s*(ms|s)\b/i);
  const excMatch = text.match(/\b([A-Z][A-Za-z0-9_]*(?:Error|Exception|Fault|Timeout|Failure))\b/);

  let durationMs: number | null = null;
  if (durMatch) {
    const val = Number(durMatch[1]);
    durationMs = durMatch[2].toLowerCase() === 's' ? Math.round(val * 1000) : Math.round(val);
  }

  const httpStatus = statusMatch ? Number(statusMatch[1]) : null;
  return {
    pid: pidMatch ? pidMatch[1] : null,
    requestId: reqMatch ? reqMatch[1] : null,
    httpStatus: httpStatus && httpStatus >= 100 && httpStatus <= 599 ? httpStatus : null,
    durationMs,
    exceptionName: excMatch ? excMatch[1] : null,
  };
}

function cleanComponentName(raw: string | null | undefined): string {
  if (!raw) return 'general';
  const cleaned = raw
    .trim()
    .replace(/^\[|\]$/g, '')
    .replace(/:\d+$/, '')
    .replace(/\[\d+\]$/, '')
    .trim();
  if (!cleaned || /^\d+$/.test(cleaned) || cleaned.length > 48) {
    return 'general';
  }
  return cleaned;
}

function parseSingleLine(line: ExtractedLine): ParsedLogRecord {
  const rawLine = line.text.trim();
  const recordId = `rec-${crypto.randomUUID().slice(0, 8)}`;

  // 1. Pre-parsed CSV structured fields
  if (line.structuredFields) {
    const sf = line.structuredFields;
    const ts = parseTimestamp(sf.timestamp);
    const meta = extractMetadataTokens(rawLine);
    return {
      recordId,
      lineNumber: line.lineNumber,
      pageNumber: line.pageNumber,
      rawLine,
      timestampRaw: ts.raw,
      timestampIso: ts.iso,
      timestampMs: ts.ms,
      levelRaw: sf.level ? sf.level.toUpperCase() : null,
      component: cleanComponentName(sf.component),
      pid: sf.pid || meta.pid,
      requestId: sf.requestId || meta.requestId,
      httpStatus: sf.statusCode || meta.httpStatus,
      durationMs: sf.durationMs ?? meta.durationMs,
      exceptionName: meta.exceptionName,
      message: (sf.message || rawLine).trim(),
      formatDetected: 'csv',
    };
  }

  // 2. JSON log line
  if (rawLine.startsWith('{') && rawLine.endsWith('}')) {
    try {
      const obj = JSON.parse(rawLine) as Record<string, unknown>;
      const tsField = (obj.timestamp || obj.time || obj.ts || obj['@timestamp'] || obj.date) as string | undefined;
      const lvlField = (obj.level || obj.severity || obj.log_level || obj.type) as string | undefined;
      const compField = (obj.component || obj.service || obj.logger || obj.module || obj.source || obj.app) as string | undefined;
      const msgField = (obj.message || obj.msg || obj.error || obj.err || obj.event) as string | undefined;
      const ts = parseTimestamp(tsField ? String(tsField) : null);
      const message = msgField ? String(msgField) : rawLine;
      const meta = extractMetadataTokens(rawLine);

      return {
        recordId,
        lineNumber: line.lineNumber,
        pageNumber: line.pageNumber,
        rawLine,
        timestampRaw: ts.raw,
        timestampIso: ts.iso,
        timestampMs: ts.ms,
        levelRaw: lvlField ? String(lvlField).toUpperCase() : null,
        component: cleanComponentName(compField ? String(compField) : undefined),
        pid: obj.pid ? String(obj.pid) : meta.pid,
        requestId: (obj.requestId || obj.request_id || obj.traceId || obj.trace_id) ? String(obj.requestId || obj.request_id || obj.traceId || obj.trace_id) : meta.requestId,
        httpStatus: typeof obj.status === 'number' ? obj.status : typeof obj.statusCode === 'number' ? obj.statusCode : meta.httpStatus,
        durationMs: typeof obj.durationMs === 'number' ? obj.durationMs : meta.durationMs,
        exceptionName: meta.exceptionName,
        message,
        formatDetected: 'json',
      };
    } catch {
      // Fall through to text regex parsers
    }
  }

  // 3. Apache / Nginx CLF: 10.0.0.1 - - [26/Nov/2026:10:30:12 +0000] "GET /api/orders HTTP/1.1" 502 532
  const clfRegex = /^(\S+)\s+\S+\s+\S+\s+\[([^\]]+)\]\s+"([^"]+)"\s+(\d{3})\s+(\S+)(.*)$/;
  const clfMatch = rawLine.match(clfRegex);
  if (clfMatch) {
    const [, ip, tsStr, requestLine, statusStr, bytes, rest] = clfMatch;
    const ts = parseTimestamp(tsStr);
    const status = Number(statusStr);
    const meta = extractMetadataTokens(rawLine);
    return {
      recordId,
      lineNumber: line.lineNumber,
      pageNumber: line.pageNumber,
      rawLine,
      timestampRaw: ts.raw,
      timestampIso: ts.iso,
      timestampMs: ts.ms,
      levelRaw: status >= 500 ? 'ERROR' : status >= 400 ? 'WARN' : 'INFO',
      component: 'http-gateway',
      pid: meta.pid,
      requestId: meta.requestId,
      httpStatus: status,
      durationMs: meta.durationMs,
      exceptionName: meta.exceptionName,
      message: `${requestLine} -> HTTP ${status} (${bytes} bytes, client ${ip})${rest ? ` ${rest.trim()}` : ''}`.trim(),
      formatDetected: 'clf',
    };
  }

  // 4. Syslog: Nov 26 10:30:12 host service[1234]: message
  const syslogRegex = /^([A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})\s+(\S+)\s+([^\s[:]+)(?:\[(\d+)\])?:\s*(.*)$/;
  const syslogMatch = rawLine.match(syslogRegex);
  if (syslogMatch) {
    const [, tsStr, , service, pid, msg] = syslogMatch;
    const ts = parseTimestamp(tsStr);
    const lvlMatch = msg.match(/^\[?(FATAL|CRITICAL|CRIT|ERROR|ERR|WARN|WARNING|INFO|DEBUG|NOTICE)\]?[\s:|-]+(.*)$/i);
    const meta = extractMetadataTokens(msg);
    return {
      recordId,
      lineNumber: line.lineNumber,
      pageNumber: line.pageNumber,
      rawLine,
      timestampRaw: ts.raw,
      timestampIso: ts.iso,
      timestampMs: ts.ms,
      levelRaw: lvlMatch ? lvlMatch[1].toUpperCase() : null,
      component: cleanComponentName(service),
      pid: pid || meta.pid,
      requestId: meta.requestId,
      httpStatus: meta.httpStatus,
      durationMs: meta.durationMs,
      exceptionName: meta.exceptionName,
      message: (lvlMatch ? lvlMatch[2] : msg).trim(),
      formatDetected: 'syslog',
    };
  }

  // 5. Standard timestamped server logs (ISO / OpenStack / bracketed / Python / Java / Node)
  let remaining = rawLine;
  let timestampRaw: string | null = null;
  let timestampIso: string | null = null;
  let timestampMs: number | null = null;
  let formatDetected: ParsedLogRecord['formatDetected'] = 'unstructured';
  let levelRaw: string | null = null;
  let component = 'general';
  let extractedPid: string | null = null;

  // Handle optional leading log filename/source token before timestamp (e.g. OpenStack_2k.log: nova-compute.log.1.2017-05-16_13:53:08 2017-05-16 00:00:00.008 ...)
  const prefixedTsMatch = remaining.match(
    /^([A-Za-z0-9_.:/-]{3,80})\s+\[?(\d{4}[/-]\d{2}[/-]\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:[.,]\d{1,6})?(?:Z|[+-]\d{2}:?\d{2})?)\]?(?:\s+[-|]\s+|\s+)(.*)$/
  );
  if (prefixedTsMatch && !/^\d{4}[/-]\d{2}[/-]\d{2}/.test(prefixedTsMatch[1])) {
    const parsedTs = parseTimestamp(prefixedTsMatch[2]);
    if (parsedTs.iso) {
      timestampRaw = parsedTs.raw;
      timestampIso = parsedTs.iso;
      timestampMs = parsedTs.ms;
      const prefixToken = prefixedTsMatch[1].replace(/\.log(?:\.\d+.*)?$/i, '');
      if (prefixToken && !/^\d+$/.test(prefixToken)) {
        component = cleanComponentName(prefixToken);
      }
      remaining = prefixedTsMatch[3].trim();
      formatDetected = 'standard';
    }
  }

  if (!timestampIso) {
    const tsPrefixMatch = remaining.match(
      /^\[?(\d{4}[/-]\d{2}[/-]\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:[.,]\d{1,6})?(?:Z|[+-]\d{2}:?\d{2})?)\]?(?:\s+[-|]\s+|\s+)/
    ) || remaining.match(/^\[?(\d{2}:\d{2}:\d{2}(?:[.,]\d{1,3})?)\]?(?:\s+[-|]\s+|\s+)/);

    if (tsPrefixMatch) {
      const parsedTs = parseTimestamp(tsPrefixMatch[1]);
      timestampRaw = parsedTs.raw;
      timestampIso = parsedTs.iso;
      timestampMs = parsedTs.ms;
      remaining = remaining.slice(tsPrefixMatch[0].length).trim();
      formatDetected = 'standard';
    }
  }

  // Handle optional numeric PID before explicit level (e.g. "2931 INFO nova.compute.manager ...")
  const pidBeforeLevel = remaining.match(
    /^(\d{2,7})\s+\[?(FATAL|CRITICAL|CRIT|SEVERE|ERROR|ERR|WARN|WARNING|INFO|NOTICE|DEBUG|TRACE)\]?(?:\s*[:\-|]\s*|\s+)(.*)$/i
  );
  if (pidBeforeLevel) {
    extractedPid = pidBeforeLevel[1];
    levelRaw = pidBeforeLevel[2].toUpperCase();
    remaining = pidBeforeLevel[3].trim();
    formatDetected = 'standard';
  }

  // Extract explicit level token (could appear before or after component bracket)
  if (!levelRaw) {
    const levelFirstMatch = remaining.match(
      /^\[?(FATAL|CRITICAL|CRIT|SEVERE|ERROR|ERR|WARN|WARNING|INFO|NOTICE|DEBUG|TRACE)\]?(?:\s*[:\-|]\s*|\s+)(.*)$/i
    );
    if (levelFirstMatch) {
      levelRaw = levelFirstMatch[1].toUpperCase();
      remaining = levelFirstMatch[2].trim();
      formatDetected = 'standard';
    }
  }

  // Extract dotted/module component right after level (e.g. "nova.osapi_compute.wsgi.server [req-...]")
  if (levelRaw) {
    const moduleAfterLevel = remaining.match(/^([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)\s+(.*)$/);
    if (moduleAfterLevel) {
      component = cleanComponentName(moduleAfterLevel[1]);
      remaining = moduleAfterLevel[2].trim();
      formatDetected = 'standard';
    }
  }

  // Extract bracketed component/thread e.g. [auth-service] (skip request context brackets like [req-...])
  const bracketCompMatch = remaining.match(/^\[([A-Za-z0-9_.:/-]{2,48})\](?:\s*[:\-|]\s*|\s+)(.*)$/);
  if (bracketCompMatch) {
    const candidate = bracketCompMatch[1];
    if (/^(FATAL|CRITICAL|CRIT|ERROR|WARN|WARNING|INFO|DEBUG)$/i.test(candidate) && !levelRaw) {
      levelRaw = candidate.toUpperCase();
      remaining = bracketCompMatch[2].trim();
      const secondBracket = remaining.match(/^\[([A-Za-z0-9_.:/-]{2,48})\](?:\s*[:\-|]\s*|\s+)(.*)$/);
      if (secondBracket && !/^req-/i.test(secondBracket[1])) {
        component = cleanComponentName(secondBracket[1]);
        remaining = secondBracket[2].trim();
      }
    } else if (!/^req-/i.test(candidate) && candidate !== '-') {
      component = cleanComponentName(candidate);
      remaining = bracketCompMatch[2].trim();
    }
    formatDetected = 'standard';
  }

  // Check for level after component bracket
  if (!levelRaw) {
    const levelAfterComp = remaining.match(
      /^\[?(FATAL|CRITICAL|CRIT|SEVERE|ERROR|ERR|WARN|WARNING|INFO|NOTICE|DEBUG|TRACE)\]?(?:\s*[:\-|]\s*|\s+)(.*)$/i
    );
    if (levelAfterComp) {
      levelRaw = levelAfterComp[1].toUpperCase();
      remaining = levelAfterComp[2].trim();
      formatDetected = 'standard';
    }
  }

  // Check for "service-name: message" or "service=auth-api"
  if (component === 'general') {
    const kvComp = remaining.match(/\b(?:service|component|module|logger|source)=["']?([A-Za-z0-9_.-]{2,40})["']?/i);
    if (kvComp) {
      component = cleanComponentName(kvComp[1]);
    } else {
      const colonPrefix = remaining.match(/^([a-z][a-z0-9_-]{2,30}):\s+(.*)$/);
      if (colonPrefix && !/^(http|https|error|warning|fatal|note|caused)$/i.test(colonPrefix[1])) {
        component = cleanComponentName(colonPrefix[1]);
        remaining = colonPrefix[2].trim();
      }
    }
  }

  const meta = extractMetadataTokens(rawLine);

  return {
    recordId,
    lineNumber: line.lineNumber,
    pageNumber: line.pageNumber,
    rawLine,
    timestampRaw,
    timestampIso,
    timestampMs,
    levelRaw,
    component,
    pid: extractedPid || meta.pid,
    requestId: meta.requestId,
    httpStatus: meta.httpStatus,
    durationMs: meta.durationMs,
    exceptionName: meta.exceptionName,
    message: remaining || rawLine,
    formatDetected,
  };
}

export function parseLogLinesWithStats(lines: ExtractedLine[]): {
  records: ParsedLogRecord[];
  skippedLines: number;
  mergedContinuationLines: number;
} {
  const records: ParsedLogRecord[] = [];
  let skippedLines = 0;
  let mergedContinuationLines = 0;

  for (const line of lines) {
    const trimmed = line.text.trim();
    if (!trimmed) {
      skippedLines += 1;
      continue;
    }

    // Skip obvious page header/footer artifacts in PDFs like "Page 1 of 4"
    if (line.pageNumber && /^page\s+\d+(?:\s+of\s+\d+)?$/i.test(trimmed)) {
      skippedLines += 1;
      continue;
    }

    if (records.length > 0 && isStackTraceContinuation(line.text)) {
      const prev = records[records.length - 1];
      prev.stackTrace = prev.stackTrace ? `${prev.stackTrace}\n${line.text}` : line.text;
      if (!prev.exceptionName) {
        const meta = extractMetadataTokens(line.text);
        if (meta.exceptionName) prev.exceptionName = meta.exceptionName;
      }
      mergedContinuationLines += 1;
      continue;
    }

    records.push(parseSingleLine(line));
  }

  return { records, skippedLines, mergedContinuationLines };
}

export function parseLogLines(lines: ExtractedLine[]): ParsedLogRecord[] {
  return parseLogLinesWithStats(lines).records;
}

export function hasIdentifiableLogRecord(records: ParsedLogRecord[]): boolean {
  return records.some((record) =>
    record.formatDetected !== 'unstructured' ||
    Boolean(record.timestampRaw || record.levelRaw || record.pid || record.requestId || record.exceptionName)
  );
}
