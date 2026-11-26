import path from 'node:path';
import { parse as parseCsv } from 'csv-parse/sync';
import type { ExtractedLine, ExtractionResult, SupportedFileType } from '../types.ts';

export class FileExtractionError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = 'EXTRACTION_ERROR') {
    super(message);
    this.name = 'FileExtractionError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function detectSupportedFileType(
  fileName: string,
  mimeType?: string
): SupportedFileType {
  const ext = path.extname(fileName || '').toLowerCase();
  if (ext === '.pdf') return 'pdf';
  if (ext === '.log') return 'log';
  if (ext === '.txt') return 'txt';
  if (ext === '.csv') return 'csv';

  if (mimeType) {
    const normalized = mimeType.toLowerCase();
    if (normalized === 'application/pdf') return 'pdf';
    if (normalized === 'text/csv' || normalized === 'application/csv') return 'csv';
    if (normalized === 'text/plain') return 'txt';
  }

  throw new FileExtractionError(
    `Unsupported file format "${ext || 'unknown'}". Supported formats are PDF (.pdf), LOG (.log), TXT (.txt), and CSV (.csv).`,
    400,
    'UNSUPPORTED_FILE_TYPE'
  );
}

function decodeTextBuffer(buffer: Buffer): string {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString('utf16le');
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    // Swap bytes for UTF-16BE -> UTF-16LE
    const swapped = Buffer.allocUnsafe(buffer.length - 2);
    for (let i = 2; i + 1 < buffer.length; i += 2) {
      swapped[i - 2] = buffer[i + 1];
      swapped[i - 1] = buffer[i];
    }
    return swapped.toString('utf16le');
  }
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString('utf8');
  }
  const utf8 = buffer.toString('utf8');
  if (utf8.includes('\uFFFD')) {
    const replacementCount = (utf8.match(/\uFFFD/g) || []).length;
    if (replacementCount > Math.max(3, utf8.length * 0.01)) {
      return buffer.toString('latin1');
    }
  }
  return utf8;
}

async function extractPdfLines(buffer: Buffer): Promise<ExtractionResult> {
  // Verify basic PDF header signature before passing to pdfjs
  const headerCheck = buffer.subarray(0, 1024).toString('latin1');
  if (!headerCheck.includes('%PDF-')) {
    throw new FileExtractionError(
      'The uploaded PDF file appears corrupted or does not contain a valid %PDF header.',
      400,
      'CORRUPTED_PDF'
    );
  }

  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  let pdfDocument: Awaited<typeof loadingTask.promise>;
  try {
    pdfDocument = await loadingTask.promise;
  } catch (err: unknown) {
    const errorObj = err as { name?: string; message?: string };
    if (errorObj?.name === 'PasswordException') {
      throw new FileExtractionError(
        'This PDF is password-protected or encrypted. Please remove the password protection and upload the decrypted PDF.',
        400,
        'PASSWORD_PROTECTED_PDF'
      );
    }
    throw new FileExtractionError(
      `Failed to read PDF structure (${errorObj?.message || 'corrupted or malformed PDF'}). Please verify the file is a valid PDF.`,
      400,
      'CORRUPTED_PDF'
    );
  }

  const pageCount = pdfDocument.numPages;
  if (pageCount === 0) {
    throw new FileExtractionError(
      'The uploaded PDF contains zero pages.',
      400,
      'EMPTY_PDF'
    );
  }

  const lines: ExtractedLine[] = [];
  let runningLineNumber = 1;
  let totalChars = 0;

  for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
    const page = await pdfDocument.getPage(pageNum);
    const textContent = await page.getTextContent();

    type TextItemLike = {
      str: string;
      transform?: number[];
      hasEOL?: boolean;
    };

    const items = textContent.items as TextItemLike[];
    const rowsByY: { y: number; parts: { x: number; str: string }[] }[] = [];

    for (const item of items) {
      const str = typeof item.str === 'string' ? item.str : '';
      if (!str && !item.hasEOL) continue;
      totalChars += str.trim().length;

      const x = Array.isArray(item.transform) ? item.transform[4] : 0;
      const y = Array.isArray(item.transform) ? item.transform[5] : 0;

      const existingRow = rowsByY.find((r) => Math.abs(r.y - y) <= 2.5);
      if (existingRow) {
        existingRow.parts.push({ x, str });
      } else {
        rowsByY.push({ y, parts: [{ x, str }] });
      }
    }

    // Sort top-to-bottom (higher Y in PDF coordinates comes first)
    rowsByY.sort((a, b) => b.y - a.y);

    for (const row of rowsByY) {
      row.parts.sort((a, b) => a.x - b.x);
      let combined = '';
      let prevX: number | null = null;
      for (const part of row.parts) {
        if (prevX !== null && part.x - prevX > 4 && !combined.endsWith(' ') && !part.str.startsWith(' ')) {
          combined += ' ';
        }
        combined += part.str;
        prevX = part.x + part.str.length * 4;
      }

      const cleaned = combined.replace(/\u0000/g, '').trimEnd();
      if (cleaned.trim().length > 0) {
        lines.push({
          text: cleaned,
          lineNumber: runningLineNumber,
          pageNumber: pageNum,
        });
        runningLineNumber += 1;
      }
    }
  }

  await pdfDocument.cleanup();

  if (totalChars < 5 || lines.length === 0) {
    throw new FileExtractionError(
      `This PDF contains ${pageCount} page(s) with no selectable text layer (it appears to be a scanned or image-based PDF). Local OCR (Tesseract) is not available in this server runtime, so text cannot be extracted reliably without risking fabricated output. Please upload a text-based PDF or export the logs as .log, .txt, or .csv.`,
      422,
      'SCANNED_PDF_NO_TEXT'
    );
  }

  return {
    fileType: 'pdf',
    pageCount,
    totalRawLines: lines.length,
    lines,
    extractionNotes: [
      `Extracted ${lines.length} text line(s) across ${pageCount} PDF page(s) using pdfjs-dist.`,
    ],
  };
}

function extractCsvLines(buffer: Buffer): ExtractionResult {
  const rawText = decodeTextBuffer(buffer).trim();
  if (!rawText) {
    throw new FileExtractionError(
      'The uploaded CSV file is empty.',
      400,
      'EMPTY_FILE'
    );
  }

  let rows: Record<string, string>[];
  try {
    rows = parseCsv(rawText, {
      columns: true,
      skip_empty_lines: true,
      relax_column_count: true,
      trim: true,
    }) as Record<string, string>[];
  } catch (err: unknown) {
    const errorObj = err as { message?: string };
    throw new FileExtractionError(
      `Failed to parse CSV file: ${errorObj?.message || 'malformed CSV structure'}.`,
      400,
      'MALFORMED_CSV'
    );
  }

  if (rows.length === 0) {
    throw new FileExtractionError(
      'The uploaded CSV file contains headers or whitespace but zero data rows.',
      400,
      'EMPTY_CSV_RECORDS'
    );
  }

  const pickField = (row: Record<string, string>, candidates: string[]): string | undefined => {
    const keys = Object.keys(row);
    for (const candidate of candidates) {
      const match = keys.find((k) => k.toLowerCase().trim() === candidate);
      if (match && row[match] && row[match].trim().length > 0) {
        return row[match].trim();
      }
    }
    return undefined;
  };

  const lines: ExtractedLine[] = [];
  rows.forEach((row, index) => {
    const timestamp = pickField(row, ['timestamp', 'time', 'date', 'datetime', 'created_at', '@timestamp', 'ts']);
    const level = pickField(row, ['level', 'severity', 'log_level', 'loglevel', 'type', 'priority', 'status']);
    const component = pickField(row, ['component', 'service', 'source', 'logger', 'module', 'host', 'app', 'category']);
    const message = pickField(row, ['message', 'msg', 'error', 'log', 'description', 'details', 'event', 'summary']);
    const statusStr = pickField(row, ['status_code', 'http_status', 'code', 'status']);
    const requestId = pickField(row, ['request_id', 'trace_id', 'correlation_id', 'req_id']);
    const pid = pickField(row, ['pid', 'process_id', 'thread']);
    const durationStr = pickField(row, ['duration_ms', 'latency_ms', 'duration', 'elapsed']);

    const statusCode = statusStr && /^\d{3}$/.test(statusStr) ? Number(statusStr) : undefined;
    const durationMs = durationStr && /^\d+(\.\d+)?$/.test(durationStr) ? Number(durationStr) : undefined;

    const fallbackText = Object.entries(row)
      .filter(([, val]) => val && val.trim().length > 0)
      .map(([k, val]) => `${k}=${val}`)
      .join(' | ');

    const composedText = message
      ? [timestamp, level ? `[${level}]` : undefined, component ? `[${component}]` : undefined, message]
          .filter(Boolean)
          .join(' ')
      : fallbackText;

    if (composedText.trim().length > 0) {
      lines.push({
        text: composedText,
        lineNumber: index + 2,
        structuredFields: {
          timestamp,
          level,
          component,
          message: message || fallbackText,
          statusCode,
          requestId,
          pid,
          durationMs,
        },
      });
    }
  });

  return {
    fileType: 'csv',
    totalRawLines: lines.length,
    lines,
    extractionNotes: [
      `Parsed ${lines.length} structured log row(s) from CSV.`,
    ],
  };
}

function extractPlainTextLines(buffer: Buffer, fileType: 'log' | 'txt'): ExtractionResult {
  const rawText = decodeTextBuffer(buffer);
  if (!rawText.trim()) {
    throw new FileExtractionError(
      'The uploaded log file is empty or contains only whitespace.',
      400,
      'EMPTY_FILE'
    );
  }

  const rawLines = rawText.split(/\r?\n/);
  const lines: ExtractedLine[] = [];

  rawLines.forEach((line, idx) => {
    const cleaned = line.replace(/\u0000/g, '').trimEnd();
    if (cleaned.trim().length > 0) {
      lines.push({
        text: cleaned,
        lineNumber: idx + 1,
      });
    }
  });

  if (lines.length === 0) {
    throw new FileExtractionError(
      'No readable log lines were found in the uploaded file.',
      400,
      'NO_LOG_LINES'
    );
  }

  return {
    fileType,
    totalRawLines: lines.length,
    lines,
    extractionNotes: [
      `Extracted ${lines.length} non-empty line(s) from ${fileType.toUpperCase()} file.`,
    ],
  };
}

export async function extractLogContent(
  buffer: Buffer,
  fileName: string,
  mimeType?: string
): Promise<ExtractionResult> {
  if (!buffer || buffer.byteLength === 0) {
    throw new FileExtractionError(
      'The uploaded file is empty (0 bytes).',
      400,
      'EMPTY_FILE'
    );
  }

  const fileType = detectSupportedFileType(fileName, mimeType);

  if (fileType === 'pdf') {
    return extractPdfLines(buffer);
  }
  if (fileType === 'csv') {
    return extractCsvLines(buffer);
  }
  return extractPlainTextLines(buffer, fileType);
}
