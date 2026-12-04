import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AnalysisHistoryItem,
  CompleteAnalysisResult,
  SupportedFileType,
} from '../types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
// The historical database is preserved untouched; new app activity goes to a separate copy.
const DB_PATH = path.resolve(process.env.LOG_TRACER_DB_PATH || DATA_DIR + path.sep + 'log_tracer_app.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS analyses (
      analysis_id TEXT PRIMARY KEY,
      file_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      analyzed_at TEXT NOT NULL,
      status TEXT NOT NULL,
      total_records INTEGER NOT NULL,
      error_count INTEGER NOT NULL,
      warning_count INTEGER NOT NULL,
      critical_count INTEGER NOT NULL,
      unique_categories INTEGER NOT NULL,
      summary_text TEXT NOT NULL,
      result_json TEXT NOT NULL,
      source_payload BLOB
    );

    CREATE INDEX IF NOT EXISTS idx_analyses_analyzed_at
      ON analyses (analyzed_at DESC);
  `);
  dbInstance = db;
  return db;
}

export function saveAnalysis(
  result: CompleteAnalysisResult,
  sourceBuffer?: Buffer
): void {
  const db = getDb();
  const MAX_STORED_SOURCE_BYTES = 10 * 1024 * 1024;
  const payloadToStore =
    sourceBuffer && sourceBuffer.byteLength <= MAX_STORED_SOURCE_BYTES
      ? sourceBuffer
      : null;

  const resultToStore: CompleteAnalysisResult = {
    ...result,
    canRerun: payloadToStore !== null,
  };

  const stmt = db.prepare(`
    INSERT OR REPLACE INTO analyses (
      analysis_id,
      file_name,
      file_type,
      file_size_bytes,
      analyzed_at,
      status,
      total_records,
      error_count,
      warning_count,
      critical_count,
      unique_categories,
      summary_text,
      result_json,
      source_payload
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    resultToStore.analysisId,
    resultToStore.fileName,
    resultToStore.fileType,
    resultToStore.fileSizeBytes,
    resultToStore.analyzedAt,
    resultToStore.status,
    resultToStore.stats.totalLogEntries,
    resultToStore.stats.totalErrors,
    resultToStore.stats.totalWarnings,
    resultToStore.stats.totalCriticalEvents,
    resultToStore.stats.uniqueErrorCategories,
    resultToStore.summaryText,
    JSON.stringify(resultToStore),
    payloadToStore
  );
}

export function listAnalyses(limit = 50): AnalysisHistoryItem[] {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT
      analysis_id,
      file_name,
      file_type,
      file_size_bytes,
      analyzed_at,
      status,
      total_records,
      error_count,
      warning_count,
      critical_count,
      unique_categories,
      summary_text,
      json_extract(result_json, '$.processingDurationMs') AS processing_duration_ms,
      CASE WHEN source_payload IS NOT NULL THEN 1 ELSE 0 END AS can_rerun
    FROM analyses
    ORDER BY analyzed_at DESC
    LIMIT ?
  `);

  const rows = stmt.all(limit) as Array<{
    analysis_id: string;
    file_name: string;
    file_type: SupportedFileType;
    file_size_bytes: number;
    analyzed_at: string;
    status: 'completed' | 'failed';
    total_records: number;
    error_count: number;
    warning_count: number;
    critical_count: number;
    unique_categories: number;
    summary_text: string;
    processing_duration_ms: number | null;
    can_rerun: number;
  }>;

  return rows.map((row) => ({
    analysisId: row.analysis_id,
    fileName: row.file_name,
    fileType: row.file_type,
    fileSizeBytes: row.file_size_bytes,
    analyzedAt: row.analyzed_at,
    status: row.status,
    processingDurationMs:
      typeof row.processing_duration_ms === 'number' ? row.processing_duration_ms : undefined,
    totalRecords: row.total_records,
    errorCount: row.error_count,
    warningCount: row.warning_count,
    criticalCount: row.critical_count,
    uniqueCategories: row.unique_categories,
    summaryText: row.summary_text,
    canRerun: row.can_rerun === 1,
  }));
}

function normalizeLegacyAnalysis(parsed: CompleteAnalysisResult): CompleteAnalysisResult {
  const existingErrors = Array.isArray(parsed.errorGroups) ? parsed.errorGroups : [];
  const existingWarnings = Array.isArray(parsed.warningGroups) ? parsed.warningGroups : [];

  const legacyWarningsInErrors = existingErrors.filter((g) => g.kind === 'warning');
  if (legacyWarningsInErrors.length === 0 && existingWarnings.length > 0) {
    return parsed;
  }

  const pureErrorGroups = existingErrors
    .filter((g) => g.kind !== 'warning')
    .map((g, i) => ({
      ...g,
      errorId: g.errorId || `ERR-${String(i + 1).padStart(3, '0')}`,
    }));

  const rawWarnings =
    existingWarnings.length > 0 ? existingWarnings : legacyWarningsInErrors;
  const pureWarningGroups = rawWarnings.map((g, i) => ({
    ...g,
    errorId: `WARN-${String(i + 1).padStart(3, '0')}`,
  }));

  const groupMetaById = new Map<string, { errorId: string; kind: 'error' | 'warning' }>();
  for (const g of pureErrorGroups) {
    groupMetaById.set(g.groupId, { errorId: g.errorId, kind: 'error' });
  }
  for (const g of pureWarningGroups) {
    groupMetaById.set(g.groupId, { errorId: g.errorId, kind: 'warning' });
  }

  const normalizedHypotheses = (parsed.rootCauseHypotheses || []).map((hyp) => {
    const meta = groupMetaById.get(hyp.groupId);
    if (!meta) return hyp;
    return {
      ...hyp,
      errorId: meta.errorId,
      kind: hyp.kind ?? meta.kind,
    };
  });

  return {
    ...parsed,
    errorGroups: pureErrorGroups,
    warningGroups: pureWarningGroups,
    rootCauseHypotheses: normalizedHypotheses,
    stats: {
      ...parsed.stats,
      uniqueErrorGroups: pureErrorGroups.length,
      uniqueWarningGroups: pureWarningGroups.length,
    },
  };
}

export function getAnalysisById(analysisId: string): CompleteAnalysisResult | null {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT result_json
    FROM analyses
    WHERE analysis_id = ?
  `);
  const row = stmt.get(analysisId) as { result_json: string } | undefined;
  if (!row) {
    return null;
  }
  const parsed = JSON.parse(row.result_json) as CompleteAnalysisResult;
  return normalizeLegacyAnalysis(parsed);
}

export function getAnalysisSourcePayload(analysisId: string): {
  fileName: string;
  fileType: SupportedFileType;
  fileSizeBytes: number;
  buffer: Buffer;
} | null {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT file_name, file_type, file_size_bytes, source_payload
    FROM analyses
    WHERE analysis_id = ?
  `);
  const row = stmt.get(analysisId) as
    | {
        file_name: string;
        file_type: SupportedFileType;
        file_size_bytes: number;
        source_payload: Uint8Array | null;
      }
    | undefined;
  if (!row || !row.source_payload) {
    return null;
  }
  return {
    fileName: row.file_name,
    fileType: row.file_type,
    fileSizeBytes: row.file_size_bytes,
    buffer: Buffer.from(row.source_payload),
  };
}

export function deleteAnalysisById(analysisId: string): boolean {
  const db = getDb();
  const stmt = db.prepare(`DELETE FROM analyses WHERE analysis_id = ?`);
  const info = stmt.run(analysisId);
  return info.changes > 0;
}
