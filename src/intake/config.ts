// ============================================================================
// CALCUAUDIT — CONFIGURABLE INTAKE & DOCUMENT PROCESSING LIMITS
// Centralized, configurable safety limits for large files, multi-sheet Excel
// workbooks, long PDFs, OCR batches, and ZIP archives.
// RULE: Never silently truncate! Whenever any limit is reached, the parser
// records an explicit ProcessingLimitNotice showing exact processed vs.
// remaining counts so auditors always know what was read.
// ============================================================================

export interface IntakeLimitsConfig {
  /** Max single uploaded file size in bytes (default: 50 MB). */
  maxFileSizeBytes: number;
  /** Max files processed in a single upload batch or unpacked from a ZIP archive. */
  maxFilesPerBatch: number;
  /** Max PDF pages parsed per document. */
  maxPdfPages: number;
  /** Max worksheets parsed per Excel / ODS workbook. */
  maxWorksheets: number;
  /** Max rows read per worksheet or delimited file. */
  maxRowsPerSheet: number;
  /** Max columns read per worksheet or delimited file. */
  maxColsPerSheet: number;
  /** Max scanned PDF pages sent to local browser OCR per run. */
  ocrMaxPages: number;
  /** Max local worker execution timeout in milliseconds. */
  processingTimeoutMs: number;
  /** Max characters forwarded to optional Layer 5 AI fallback. */
  aiMaxTextChars: number;
  /** Zip-bomb guard: max total uncompressed bytes extracted from a single .zip archive. */
  zipMaxUncompressedBytes: number;
}

export const DEFAULT_INTAKE_LIMITS: IntakeLimitsConfig = {
  maxFileSizeBytes: 50 * 1024 * 1024, // 50 MB
  maxFilesPerBatch: 20,
  maxPdfPages: 150,
  maxWorksheets: 40,
  maxRowsPerSheet: 25_000,
  maxColsPerSheet: 100,
  ocrMaxPages: 15,
  processingTimeoutMs: 60_000,
  aiMaxTextChars: 60_000,
  zipMaxUncompressedBytes: 50 * 1024 * 1024, // 50 MB
};

export interface ProcessingLimitNotice {
  dimension: 'pdf_pages' | 'worksheets' | 'rows' | 'columns' | 'ocr_pages' | 'batch_files' | 'zip_entries' | 'zip_size';
  scope: string; // e.g. file name or worksheet name
  processedCount: number;
  totalCount: number;
  remainingCount: number;
  limitValue: number;
  message: string;
}

export function resolveIntakeLimits(overrides?: Partial<IntakeLimitsConfig>): IntakeLimitsConfig {
  if (!overrides) return { ...DEFAULT_INTAKE_LIMITS };
  return {
    maxFileSizeBytes: Math.max(1024 * 1024, overrides.maxFileSizeBytes ?? DEFAULT_INTAKE_LIMITS.maxFileSizeBytes),
    maxFilesPerBatch: Math.max(1, overrides.maxFilesPerBatch ?? DEFAULT_INTAKE_LIMITS.maxFilesPerBatch),
    maxPdfPages: Math.max(1, overrides.maxPdfPages ?? DEFAULT_INTAKE_LIMITS.maxPdfPages),
    maxWorksheets: Math.max(1, overrides.maxWorksheets ?? DEFAULT_INTAKE_LIMITS.maxWorksheets),
    maxRowsPerSheet: Math.max(10, overrides.maxRowsPerSheet ?? DEFAULT_INTAKE_LIMITS.maxRowsPerSheet),
    maxColsPerSheet: Math.max(4, overrides.maxColsPerSheet ?? DEFAULT_INTAKE_LIMITS.maxColsPerSheet),
    ocrMaxPages: Math.max(1, overrides.ocrMaxPages ?? DEFAULT_INTAKE_LIMITS.ocrMaxPages),
    processingTimeoutMs: Math.max(5_000, overrides.processingTimeoutMs ?? DEFAULT_INTAKE_LIMITS.processingTimeoutMs),
    aiMaxTextChars: Math.max(2_000, overrides.aiMaxTextChars ?? DEFAULT_INTAKE_LIMITS.aiMaxTextChars),
    zipMaxUncompressedBytes: Math.max(1024 * 1024, overrides.zipMaxUncompressedBytes ?? DEFAULT_INTAKE_LIMITS.zipMaxUncompressedBytes),
  };
}
