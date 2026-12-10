import type { DocumentItem } from '../data/sampleAuditData';
import type { FsCategory, TrialBalanceRow } from './audit';
import type { FinancialDatasetInput } from './financialAnalysis';
import {
  StructuredAuditPdfExtractionSchema,
  sanitizeStructuredPdfExtraction,
  validateStructuredPdfCompleteness,
  type StructuredAuditPdfExtraction,
} from './structuredPdfSchema';
import { parseUniversalNumber } from '../intake/layer6Normalise';
import {
  buildParsedWorkspaceFileFromIntake,
  runUniversalIntakePipeline,
} from '../intake/pipeline';
import { MAX_INTAKE_FILE_BYTES, type IntakeParseOptions } from '../intake/types';

export const MAX_UPLOAD_BYTES = MAX_INTAKE_FILE_BYTES; // 50 MB

export class PdfMultimodalExtractionError extends Error {
  readonly fileName: string;
  readonly statusCode?: number;
  readonly retryable: boolean;

  constructor(fileName: string, message: string, statusCode?: number, retryable = true) {
    super(message);
    this.name = 'PdfMultimodalExtractionError';
    this.fileName = fileName;
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

export const SUPPORTED_EXTENSIONS = [
  'pdf',
  'docx',
  'doc',
  'xlsx',
  'xlsm',
  'xlsb',
  'ods',
  'xls',
  'csv',
  'tsv',
  'txt',
  'png',
  'jpg',
  'jpeg',
  'zip',
] as const;
export type SupportedFileExt = (typeof SUPPORTED_EXTENSIONS)[number];

export interface ParsedWorksheet {
  name: string;
  headers: string[];
  rows: Record<string, string | number | null>[];
}

export interface ParsedWorkspaceFile {
  id: string;
  fileName: string;
  ext: SupportedFileExt;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  documentType: DocumentItem['documentType'];
  pageOrSheetCount: number;
  sheetOrSourceLabel: string;
  headers: string[];
  rows: Record<string, string | number | null>[];
  sheets?: ParsedWorksheet[];
  rawText: string;
  extractedFields: DocumentItem['extractedFields'];
  warnings: string[];
  structuredPdfData?: StructuredAuditPdfExtraction;
  extractionEngine?: string;
}

export type ParseProgressCallback = (pct: number, stage: string) => void;

export function parseNumericCell(value: unknown): number | null {
  return parseUniversalNumber(value).value;
}

function detectCurrencyFromText(text: string): string {
  if (/€|\bEUR\b/i.test(text)) return 'EUR';
  if (/£|\bGBP\b/i.test(text)) return 'GBP';
  if (/\bCHF\b/i.test(text)) return 'CHF';
  if (/\bCAD\b/i.test(text)) return 'CAD';
  if (/\bAUD\b/i.test(text)) return 'AUD';
  if (/\bPKR\b|\bRs\.?/i.test(text)) return 'PKR';
  if (/\bAED\b/i.test(text)) return 'AED';
  if (/\bSAR\b/i.test(text)) return 'SAR';
  if (/₹|\bINR\b/i.test(text)) return 'INR';
  if (/¥|\bJPY\b/i.test(text)) return 'JPY';
  return 'USD';
}

export function extractFieldsFromText(
  text: string,
  docId: string,
  sourceLabel: string,
  method: DocumentItem['extractedFields'][number]['extractionMethod']
): DocumentItem['extractedFields'] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const moneyRegex =
    /(?:USD|EUR|GBP|CHF|PKR|AED|SAR|INR|Rs\.?|\$|€|£|¥|₹)?\s?\(?-?\d{1,3}(?:[,.'’\s]\d{2,3})*(?:[.,]\d{1,2})?-?\)?/g;
  const fields: DocumentItem['extractedFields'] = [];

  for (let i = 0; i < lines.length && fields.length < 30; i++) {
    const line = lines[i];
    const matches = line.match(moneyRegex)?.filter((m) => /\d{2,}/.test(m));
    if (!matches || matches.length === 0) continue;
    const rawMatch = matches[matches.length - 1].trim();
    const num = parseNumericCell(rawMatch);
    if (num === null) continue;
    const labelCandidate = line
      .replace(rawMatch, '')
      .replace(/[:;,|\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 70);
    if (!labelCandidate) continue;

    fields.push({
      id: `ef-${docId}-${fields.length + 1}`,
      fieldLabel: labelCandidate,
      pageOrSheet: sourceLabel,
      cellOrRow: `Line ${i + 1}`,
      originalText: rawMatch,
      normalizedValue: num.toFixed(2),
      currency: detectCurrencyFromText(line),
      extractionMethod: method,
      confidence: method === 'Spreadsheet Cell Reader' ? 1.0 : 0.92,
      validationStatus: 'Pending',
    });
  }
  return fields;
}

/**
 * Identifies whether an uploaded browser File is a PDF using magic bytes (%PDF-)
 * as well as MIME type / extension.
 */
export async function isPdfFile(file: File): Promise<boolean> {
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return true;
  if (file.size >= 4) {
    try {
      const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
      // %PDF-
      if (header[0] === 0x25 && header[1] === 0x50 && header[2] === 0x44 && header[3] === 0x46) {
        return true;
      }
    } catch {
      // ignore slice failure
    }
  }
  return false;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    let chunkStr = '';
    for (let j = 0; j < sub.length; j++) {
      chunkStr += String.fromCharCode(sub[j]);
    }
    binary += chunkStr;
  }
  return btoa(binary);
}

/**
 * Pure builder converting a schema-validated Multimodal Structured PDF JSON extraction
 * into the canonical ParsedWorkspaceFile object consumed by the Audit & Analysis stores.
 */
export function buildParsedWorkspaceFileFromStructuredPdf(
  structuredData: StructuredAuditPdfExtraction,
  meta: {
    fileName: string;
    sizeBytes: number;
    documentType: DocumentItem['documentType'];
    extractionEngine?: string;
    warnings?: string[];
  }
): ParsedWorkspaceFile {
  const docId = `PDF-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const currency = structuredData.engagement_metadata?.currency || 'USD';
  const headers = ['Account Code', 'Account Name', 'FS Category', 'Debit', 'Credit', 'Prior Balance'];
  const rows: Record<string, string | number | null>[] = structuredData.trial_balance.map((tb) => ({
    'Account Code': tb.account_code,
    'Account Name': tb.account_name,
    'FS Category': tb.fs_mapping || inferFsCategory(tb.account_name, tb.account_code),
    Debit: tb.unadjusted_balance > 0 ? Number(tb.unadjusted_balance.toFixed(2)) : 0,
    Credit: tb.unadjusted_balance < 0 ? Number(Math.abs(tb.unadjusted_balance).toFixed(2)) : 0,
    'Prior Balance': Number((tb.prior_balance || 0).toFixed(2)),
  }));

  const extractedFields: DocumentItem['extractedFields'] = structuredData.trial_balance
    .slice(0, 40)
    .map((tb, idx) => ({
      id: `ef-${docId}-${idx + 1}`,
      fieldLabel: `${tb.account_code} ${tb.account_name}`,
      pageOrSheet: 'Multimodal PDF JSON',
      cellOrRow: `GL ${tb.account_code}`,
      originalText: String(tb.unadjusted_balance),
      normalizedValue: tb.unadjusted_balance.toFixed(2),
      currency,
      extractionMethod: 'Gemini Multimodal OCR',
      confidence: 0.99,
      validationStatus: 'Accepted',
    }));

  return {
    id: docId,
    fileName: meta.fileName,
    ext: 'pdf',
    mimeType: 'application/pdf',
    sizeBytes: meta.sizeBytes,
    uploadedAt: new Date().toISOString(),
    documentType: meta.documentType,
    pageOrSheetCount: 1,
    sheetOrSourceLabel: 'Gemini Multimodal Structured JSON',
    headers,
    rows,
    sheets: [{ name: 'Trial Balance', headers, rows }],
    rawText: '',
    extractedFields,
    warnings: meta.warnings ?? [],
    structuredPdfData: structuredData,
    extractionEngine: meta.extractionEngine || 'Gemini Multimodal Structured JSON',
  };
}

export interface PdfExtractionRetryOptions {
  maxAttempts?: number;
  healthPollIntervalMs?: number;
  healthMaxWaitMs?: number;
  backoffBaseMs?: number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isServerWakeupOrTransientResponse(
  status: number,
  contentType: string,
  rawText: string
): boolean {
  if (status === 502 || status === 503 || status === 504) return true;
  if (/text\/html/i.test(contentType)) return true;
  const snippet = rawText.trim().slice(0, 512);
  return /<!doctype\s+html|<html\b|<title>\s*starting\s+server\s*<\/title>|starting\s+server/i.test(snippet);
}

export interface BackendHealthCheckResult {
  ready: boolean;
  statusCode?: number;
  contentType?: string;
  detail?: string;
}

/**
 * Strictly verifies that Express is awake and serving JSON on GET /api/health.
 * NEVER treats HTTP 200 alone as healthy (preview proxy returns HTTP 200 text/html "<title>Starting Server</title>").
 * Requires ALL THREE: response.ok, content-type includes application/json, AND parsed JSON has status === 'ok'.
 */
export async function checkBackendHealth(
  customFetch: typeof fetch = fetch
): Promise<BackendHealthCheckResult> {
  try {
    const healthRes = await customFetch(`/api/health?t=${Date.now()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const ct = healthRes.headers.get('content-type') || '';
    const text = await healthRes.text();
    if (!healthRes.ok) {
      return { ready: false, statusCode: healthRes.status, contentType: ct, detail: `HTTP ${healthRes.status}` };
    }
    if (!/application\/json/i.test(ct)) {
      return { ready: false, statusCode: healthRes.status, contentType: ct, detail: `Non-JSON (${ct || 'unknown'})` };
    }
    try {
      const parsed = JSON.parse(text) as Record<string, unknown> | null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.status === 'ok') {
        return { ready: true, statusCode: healthRes.status, contentType: ct, detail: 'Online' };
      }
      return { ready: false, statusCode: healthRes.status, contentType: ct, detail: 'Missing status: "ok"' };
    } catch {
      return { ready: false, statusCode: healthRes.status, contentType: ct, detail: 'Malformed JSON' };
    }
  } catch (err) {
    return {
      ready: false,
      detail: err instanceof Error ? err.message : 'Network error',
    };
  }
}

/**
 * Polls GET /api/health?t=... every 2.5s (up to 60s) while the preview container wakes from sleep
 * or restarts, returning true ONLY once Express responds with HTTP 200 application/json and status === 'ok'.
 */
export async function waitForServerReady(
  customFetch: typeof fetch = fetch,
  onProgress?: ParseProgressCallback,
  pollIntervalMs = 2500,
  maxWaitMs = 60_000
): Promise<boolean> {
  const startedAt = Date.now();
  const deadline = startedAt + maxWaitMs;
  while (Date.now() <= deadline) {
    const elapsedSec = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
    onProgress?.(22, `Waking backend server (${elapsedSec}s)...`);
    const health = await checkBackendHealth(customFetch);
    if (health.ready) {
      return true;
    }
    if (Date.now() + pollIntervalMs > deadline) break;
    await sleep(pollIntervalMs);
  }
  return false;
}

/**
 * Routes uploaded PDFs directly to /api/audit/extract-pdf (Gemini Multimodal Structured JSON).
 * Runs a strict pre-flight GET /api/health check before Attempt 1, detects container wake-up splash pages
 * (HTTP 200 text/html / 502 / 503 / network errors), polls GET /api/health until status === 'ok',
 * and retries up to 3 total attempts with 1.5s–3s backoff.
 * NEVER silently degrades to regex PDF scraping or populates $0.00 rows.
 */
export async function extractPdfViaMultimodalApi(
  file: File,
  documentType: DocumentItem['documentType'] = 'Trial Balance',
  onProgress?: ParseProgressCallback,
  customFetch: typeof fetch = fetch,
  retryOptions: PdfExtractionRetryOptions = {}
): Promise<ParsedWorkspaceFile> {
  if (file.size === 0) {
    throw new PdfMultimodalExtractionError(
      file.name,
      `Uploaded PDF "${file.name}" is empty (0 bytes).`,
      400,
      false
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new PdfMultimodalExtractionError(
      file.name,
      `Uploaded PDF "${file.name}" exceeds the 50 MB size limit.`,
      413,
      false
    );
  }

  onProgress?.(12, `Encoding "${file.name}" for Multimodal Structured JSON extraction...`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const base64Data = uint8ToBase64(bytes);

  const maxAttempts = retryOptions.maxAttempts ?? 3;
  const healthPollIntervalMs = retryOptions.healthPollIntervalMs ?? 2500;
  const healthMaxWaitMs = retryOptions.healthMaxWaitMs ?? 60_000;
  const backoffBaseMs = retryOptions.backoffBaseMs ?? 1500;

  // Pre-flight health check BEFORE Attempt 1 so we never waste Attempt 1 against "<title>Starting Server</title>"
  onProgress?.(18, 'Checking AI extraction backend availability...');
  const preFlight = await checkBackendHealth(customFetch);
  if (!preFlight.ready) {
    await waitForServerReady(customFetch, onProgress, healthPollIntervalMs, healthMaxWaitMs);
  }

  let lastErrorMessage = 'Multimodal PDF extraction failed.';
  let lastStatusCode: number | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    onProgress?.(
      attempt === 1 ? 35 : attempt === 2 ? 58 : 75,
      attempt === 1
        ? `Extracting structured financial schedules from "${file.name}" via Multimodal AI...`
        : `Retrying Multimodal Structured JSON extraction (attempt ${attempt} of ${maxAttempts})...`
    );

    let shouldWarmServerBeforeNextAttempt = false;

    try {
      const response = await customFetch('/api/audit/extract-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        cache: 'no-store',
        body: JSON.stringify({
          fileName: file.name,
          mimeType: 'application/pdf',
          base64Data,
        }),
      });

      lastStatusCode = response.status;
      const contentType = response.headers.get('content-type') || 'unknown';
      const rawText = await response.text();
      let body: {
        ok?: boolean;
        data?: Record<string, unknown>;
        structuredExtraction?: Record<string, unknown>;
        model?: string;
        error?: string;
        warnings?: string[];
      } | null = null;
      let parseFailureReason: string | null = null;

      try {
        const parsedJson = JSON.parse(rawText) as unknown;
        if (parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson)) {
          body = parsedJson as {
            ok?: boolean;
            data?: Record<string, unknown>;
            structuredExtraction?: Record<string, unknown>;
            model?: string;
            error?: string;
            warnings?: string[];
          };
        } else {
          parseFailureReason = `Expected JSON object, received ${Array.isArray(parsedJson) ? 'array' : typeof parsedJson}`;
        }
      } catch (parseErr) {
        parseFailureReason = parseErr instanceof Error ? parseErr.message : 'Invalid JSON';
      }

      const rawPayload = body?.structuredExtraction ?? body?.data;
      if (!response.ok || !rawPayload) {
        const preview = rawText.replace(/\s+/g, ' ').trim().slice(0, 160);
        if (body?.error) {
          lastErrorMessage = body.error;
        } else if (!body) {
          lastErrorMessage = `Multimodal PDF extraction endpoint returned HTTP ${response.status} non-JSON response (content-type: ${contentType}; parse error: ${parseFailureReason}; body: "${preview || '<empty>'}").`;
        } else {
          const topKeys = Object.keys(body);
          lastErrorMessage = `Multimodal PDF extraction endpoint returned HTTP ${response.status} missing structuredExtraction/data (content-type: ${contentType}; keys: [${topKeys.join(', ')}]; body: "${preview || '<empty>'}").`;
        }
        // Non-retryable client configuration errors (e.g., 400 invalid payload or 413 too large)
        if (response.status === 400 || response.status === 413) {
          throw new PdfMultimodalExtractionError(file.name, lastErrorMessage, response.status, false);
        }
        if (isServerWakeupOrTransientResponse(response.status, contentType, rawText)) {
          shouldWarmServerBeforeNextAttempt = true;
        }
      } else {
        const sanitized = sanitizeStructuredPdfExtraction(rawPayload);
        const parsedSchema = StructuredAuditPdfExtractionSchema.safeParse(sanitized);
        if (!parsedSchema.success) {
          lastErrorMessage = `Structured JSON validation failed: ${parsedSchema.error.issues
            .slice(0, 2)
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join('; ')}`;
        } else {
          const completeness = validateStructuredPdfCompleteness(parsedSchema.data);
          if (!completeness.complete) {
            lastErrorMessage = `Incomplete PDF extraction: ${completeness.reasons.join(' ')}`;
            const hasZeroRowsOrAllZero =
              parsedSchema.data.trial_balance.length === 0 ||
              parsedSchema.data.trial_balance.every((r) => Math.abs(r.unadjusted_balance) < 0.005);
            if (attempt >= maxAttempts && !hasZeroRowsOrAllZero) {
              onProgress?.(100, `Verified ${parsedSchema.data.trial_balance.length} GL rows via Multimodal Structured JSON.`);
              return buildParsedWorkspaceFileFromStructuredPdf(parsedSchema.data, {
                fileName: file.name,
                sizeBytes: file.size,
                documentType,
                extractionEngine: body?.model
                  ? `Gemini Multimodal Structured JSON (${body.model})`
                  : 'Gemini Multimodal Structured JSON',
                warnings: [
                  ...(body?.warnings ?? []),
                  ...completeness.reasons,
                ],
              });
            }
          } else {
            onProgress?.(100, `Verified ${parsedSchema.data.trial_balance.length} GL rows via Multimodal Structured JSON.`);
            return buildParsedWorkspaceFileFromStructuredPdf(parsedSchema.data, {
              fileName: file.name,
              sizeBytes: file.size,
              documentType,
              extractionEngine: body?.model
                ? `Gemini Multimodal Structured JSON (${body.model})`
                : 'Gemini Multimodal Structured JSON',
              warnings: [...(body?.warnings ?? [])],
            });
          }
        }
      }
    } catch (err) {
      if (err instanceof PdfMultimodalExtractionError && !err.retryable) {
        throw err;
      }
      lastErrorMessage = err instanceof Error ? err.message : 'Network error during multimodal PDF extraction.';
      shouldWarmServerBeforeNextAttempt = true;
    }

    if (attempt < maxAttempts) {
      if (shouldWarmServerBeforeNextAttempt) {
        await waitForServerReady(customFetch, onProgress, healthPollIntervalMs, healthMaxWaitMs);
      }
      // 1.5s–3s progressive backoff between attempts
      const backoffMs = Math.min(3000, backoffBaseMs * attempt);
      if (backoffMs > 0) {
        await sleep(backoffMs);
      }
    }
  }

  const cleanLastError = /[.!?]$/.test(lastErrorMessage.trim())
    ? lastErrorMessage.trim()
    : `${lastErrorMessage.trim()}.`;

  throw new PdfMultimodalExtractionError(
    file.name,
    `PDF extraction failed for "${file.name}" after ${maxAttempts} attempts: ${cleanLastError} Silent regex fallback is disabled to protect accounting integrity — click "Retry Extraction" or upload a CSV/XLSX Trial Balance.`,
    lastStatusCode,
    true
  );
}

/**
 * Universal file parser:
 * - PDF files: strictly routed to Multimodal Structured JSON (/api/audit/extract-pdf) with 1 auto-retry and ZERO silent regex fallback.
 * - CSV / TSV / XLSX / XLS / XLSM / XLSB / ODS / DOCX / ZIP / Images: deterministic local browser parsing (SheetJS + PapaParse).
 */
export async function parseUploadedFile(
  file: File,
  documentType: DocumentItem['documentType'] = 'Trial Balance',
  onProgress?: ParseProgressCallback,
  options?: IntakeParseOptions
): Promise<ParsedWorkspaceFile> {
  if (await isPdfFile(file)) {
    return extractPdfViaMultimodalApi(file, documentType, onProgress);
  }
  const { document } = await runUniversalIntakePipeline(
    file,
    { ...options, documentType },
    onProgress
  );
  return buildParsedWorkspaceFileFromIntake(document, documentType);
}

// ============================================================================
// SMART DETERMINISTIC PIPELINE MAPPERS (AUDIT SUITE & FINANCIAL ANALYSIS)
// ============================================================================

export function inferFsCategory(name: string, accountCode?: string): FsCategory {
  const n = name.toLowerCase();
  const rawDigits = accountCode ? accountCode.replace(/[^0-9]/g, '') : '';
  const codeNum = rawDigits.length >= 4 ? Number(rawDigits.slice(0, 4)) : NaN;

  // 1. STRICT NUMERIC GL ACCOUNT-RANGE MAPPING (SIGN-SAFE, ZERO ACCOUNT DROPS)
  if (!isNaN(codeNum) && codeNum >= 1000 && codeNum <= 9999) {
    // Cash & Restricted Cash (1010–1029 Unrestricted incl. Payroll & Tax Escrow; ONLY 1030–1039 Restricted Cash Non-Current)
    if (codeNum >= 1000 && codeNum < 1100) {
      if (codeNum >= 1030 && codeNum <= 1039) return 'Restricted Cash (Non-Current)';
      if (
        /restricted\s*cash|litigation\s*hold|non[- ]?current\s*restricted|pledged\s*collateral|debt\s*service\s*reserve/i.test(n) &&
        !/unrestricted|payroll|tax\s*escrow|operating/i.test(n)
      ) {
        return 'Restricted Cash (Non-Current)';
      }
      return 'Cash & Equivalents';
    }
    // Trade Receivables (1100–1149, plus 1190 Allowance for ECL/Doubtful) vs Other Current Assets (1150–1189)
    if (codeNum >= 1100 && codeNum < 1200) {
      if (codeNum >= 1150 && codeNum < 1190 && !/trade\s*receivable|allowance|doubtful|ecl/i.test(n)) {
        return 'Other Current Assets';
      }
      if (codeNum >= 1190 && /prepaid|other\s*current|loan|advance/i.test(n) && !/allowance|doubtful|ecl/i.test(n)) {
        return 'Other Current Assets';
      }
      return 'Trade Receivables';
    }
    // Inventory (1200–1299: 1210–1240 Raw, WIP, Finished, Reserve)
    if (codeNum >= 1200 && codeNum < 1300) return 'Inventory';
    // Other Current Assets (1300–1499: 1310 Prepaids, Deposits, VAT/Tax Receivables, Related-Party Loans)
    if (codeNum >= 1300 && codeNum < 1500) {
      if (/restricted\s*cash|escrow/i.test(n)) return 'Restricted Cash (Non-Current)';
      return 'Other Current Assets';
    }
    // Property, Plant & Equipment (1500–1599: 1510–1590) vs Intangible & R&D Assets (1600–1999: 1610–1690)
    if (codeNum >= 1500 && codeNum < 1600) {
      if (/capitali[sz]ed\s*r&d|intangible|goodwill|patent|software\s*asset|development\s*cost|trademark/i.test(n)) {
        return 'Intangible & R&D Assets';
      }
      return 'Property, Plant & Equipment';
    }
    if (codeNum >= 1600 && codeNum < 2000) {
      if (/restricted\s*cash|escrow/i.test(n)) return 'Restricted Cash (Non-Current)';
      if (/(accumulated|accum\.?)\s*depreciation|land|building|machinery|plant|equipment|vehicle|ppe/i.test(n) && !/intangible|amorti|r&d|software|patent|goodwill/i.test(n)) {
        return 'Property, Plant & Equipment';
      }
      return 'Intangible & R&D Assets';
    }
    // Trade Payables (2000–2099: 2010)
    if (codeNum >= 2000 && codeNum < 2100) return 'Trade Payables';
    // Current Liabilities (2100–2399: 2110 Accrued, 2150 Contract/Deferred Rev, 2210 Tax Payable, 2310 Provisions; 2400–2499: Short-Term Borrowings / Current Portion of LT Debt in Default)
    if (codeNum >= 2400 && codeNum < 2500) {
      return 'Short-Term Borrowings';
    }
    if (codeNum >= 2100 && codeNum < 2400) {
      if (
        /short[- ]?term|revolving|revolver|overdraft|current\s*portion|line\s*of\s*credit|bank\s*borrowing|debt\s*in\s*default/i.test(n) &&
        !/deferred\s*rev|contract\s*liab|unearned/i.test(n)
      ) {
        return 'Short-Term Borrowings';
      }
      return 'Other Current Liabilities';
    }
    // Non-Current Liabilities (2500–2999):
    // Strictly separate Deferred Tax Liabilities (2610) & non-debt provisions from Long-Term Debt (2510 Term Loan)
    if (codeNum >= 2500 && codeNum < 3000) {
      if (
        /deferred\s*tax|tax\s*liab|pension|post[- ]?employment|warranty|provision|other\s*non[- ]?current/i.test(n) ||
        (codeNum >= 2600 && !/term\s*loan|bank\s*loan|senior\s*debt|syndicated|mortgage|bond|debenture|borrowing|facility|lease\s*liab/i.test(n))
      ) {
        return 'Other Non-Current Liabilities';
      }
      return 'Long-Term Debt';
    }
    // Equity (3000–3999)
    if (codeNum >= 3000 && codeNum < 4000) return 'Share Capital & Reserves';
    // Revenue (4000–4999: 4010–4099)
    if (codeNum >= 4000 && codeNum < 5000) return 'Revenue';
    // Cost of Sales (5000–5999: 5010–5099)
    if (codeNum >= 5000 && codeNum < 6000) return 'Cost of Sales';
    // Operating Expenses (6000–6999: 6010–6399 R&D, Sales/Marketing, G&A, Bad Debt/ECL, D&A)
    if (codeNum >= 6000 && codeNum < 7000) return 'Operating Expenses';
    // Net Finance Costs & FX (7000–7999: 7010 Interest Expense, 7050 Net FX Gain/Loss, 7010–7099)
    if (codeNum >= 7000 && codeNum < 8000) return 'Finance Costs';
    // Income Tax Expense (8000–8999: 8010–8099)
    if (codeNum >= 8000 && codeNum < 9000) return 'Income Tax';
  }

  // 2. KEYWORD FALLBACK WHEN NO 4-DIGIT GL ACCOUNT CODE IS PROVIDED
  if (
    /restricted\s*cash|litigation\s*hold|pledged\s*cash|escrow\s*collateral/i.test(n) &&
    !/unrestricted|payroll|tax\s*escrow|operating/i.test(n)
  ) {
    return 'Restricted Cash (Non-Current)';
  }
  if (/cash|bank|petty|treasury|payroll.*escrow|tax.*escrow/.test(n) && !/overdraft|fee|charge|expense/.test(n)) {
    return 'Cash & Equivalents';
  }
  if (/allowance for|doubtful|bad debt reserve|credit loss allowance|trade receivable|accounts receivable|debtor|\bar\b/.test(n) && !/expense/.test(n)) {
    return 'Trade Receivables';
  }
  if (/inventory|inventories|stock|finished goods|raw material|work[- ]?in[- ]?progress|\bwip\b/.test(n) && !/write[- ]?down expense|shrinkage expense/.test(n)) {
    return 'Inventory';
  }
  if (/capitali[sz]ed r&d|intangible|goodwill|patent|software asset|development cost/.test(n) && !/expense|amorti[sz]ation expense/.test(n)) {
    return 'Intangible & R&D Assets';
  }
  if (/prepaid|other current asset|deposit asset|vat receivable|tax receivable|related[- ]?party loan|ceo loan/.test(n)) {
    return 'Other Current Assets';
  }
  if (/(accumulated|accum\.?)\s*depreciation|equipment|machinery|building|property|plant|\bppe\b|fixed asset|vehicle|leasehold|right[- ]?of[- ]?use/.test(n) && !/depreciation expense/.test(n)) {
    return 'Property, Plant & Equipment';
  }
  if (/trade payable|accounts payable|creditor|\bap\b/.test(n)) return 'Trade Payables';
  if (/short[- ]?term|overdraft|revolving|current debt|current portion of|line of credit/.test(n)) return 'Short-Term Borrowings';
  if (/deferred\s*tax\s*liab|other\s*non[- ]?current\s*liab|non[- ]?current\s*provision|pension\s*liab/.test(n)) {
    return 'Other Non-Current Liabilities';
  }
  if (/accrued|deferred revenue|unearned|contract liab|vat payable|tax payable|payroll liab|warranty provision|provision|other current liab/.test(n)) {
    return 'Other Current Liabilities';
  }
  if (/long[- ]?term|mortgage|bond|term loan|senior debt|notes payable|lease liab/.test(n)) return 'Long-Term Debt';
  if (/equity|capital|retained|reserve|share|common stock|apic|paid[- ]?in/.test(n)) return 'Share Capital & Reserves';
  if (/revenue|sales|turnover|subscription income|service income|fee income/.test(n) && !/deferred|unearned|cost of/.test(n)) return 'Revenue';
  if (/cogs|cost of (sales|goods|revenue)|direct cost|manufacturing cost|freight[- ]?in/.test(n)) return 'Cost of Sales';
  if (/interest expense|finance cost|borrowing cost|bank charge|bank fee|fx\s*(gain|loss)|foreign\s*exchange/.test(n)) return 'Finance Costs';
  if (/income tax expense|tax expense|corporation tax|current tax|deferred tax expense/.test(n)) return 'Income Tax';
  if (/expense|salary|salaries|wage|rent|marketing|admin|opex|payroll|utility|utilities|depreciation|amorti[sz]ation|r&d|research|selling|g&a|insurance|professional fee|bad debt|impairment|shrinkage/.test(n)) {
    return 'Operating Expenses';
  }
  return 'Unmapped';
}

export function isTotalOrSummaryLabel(label: string): boolean {
  const s = label.trim().toLowerCase();
  if (!s) return true;
  return /^(grand\s+)?(sub-?)?totals?\b|^total\s+(debits?|credits?|trial\s+balance|assets?|liabilities|equity|revenue|expenses?|balance)|^net\s+(variance|difference|imbalance|profit|income|loss)|^difference\b|^variance\b|^check\b|^balance\s+check/.test(
    s
  );
}

function scoreWorksheetAsTrialBalance(sheet: { name?: string; headers: string[]; rows: Record<string, string | number | null>[] }): number {
  if (!sheet.rows || sheet.rows.length === 0) return -1;
  let score = 0;
  const sName = (sheet.name || '').toLowerCase();
  if (/trial\s*balance|\btb\b|gl\s*summary|general\s*ledger|chart\s*of\s*accounts/.test(sName)) score += 60;
  if (/cover|readme|instruction|summary\s*notes|info|metadata/.test(sName)) score -= 25;

  const lowerHeaders = sheet.headers.map((h) => h.toLowerCase());
  const hasCode = lowerHeaders.some((h) => /(?:nominal|gl|account|acct).*(?:code|no|id)|\bcode\b|\bgl\b/.test(h));
  const hasName = lowerHeaders.some((h) => /particulars|account.?name|account.?title|description|account|name/.test(h));
  const hasDrCr =
    lowerHeaders.some((h) => /\bdebit\b|\bdr\.?\b/.test(h)) &&
    lowerHeaders.some((h) => /\bcredit\b|\bcr\.?\b/.test(h));
  const hasClosingBal = lowerHeaders.some((h) => /closing|unadj|balance|amount|ending/.test(h));

  if (hasCode) score += 20;
  if (hasName) score += 15;
  if (hasDrCr) score += 35;
  else if (hasClosingBal) score += 20;

  // Prefer sheets with genuine multi-row numeric content
  const numericRows = sheet.rows.filter((row) =>
    sheet.headers.some((h) => {
      const n = parseNumericCell(row[h]);
      return n !== null && Math.abs(n) > 0;
    })
  ).length;
  score += Math.min(numericRows, 60);
  return score;
}

export function mapParsedFileToTrialBalance(file: ParsedWorkspaceFile): TrialBalanceRow[] {
  // Priority 0: Structured multimodal PDF extraction (canonical source)
  if (file.structuredPdfData && file.structuredPdfData.trial_balance.length > 0) {
    return file.structuredPdfData.trial_balance.map((tb) => {
      const bal = tb.unadjusted_balance;
      const fsCategory = inferFsCategory(tb.fs_mapping ? `${tb.fs_mapping} ${tb.account_name}` : tb.account_name, tb.account_code);
      return {
        accountCode: tb.account_code.trim(),
        accountName: tb.account_name.trim(),
        fsCategory,
        debit: bal > 0 ? Number(bal.toFixed(2)) : 0,
        credit: bal < 0 ? Number(Math.abs(bal).toFixed(2)) : 0,
        priorYearNet: Number((tb.prior_balance || 0).toFixed(2)),
      };
    });
  }

  // Inspect ALL worksheets in multi-sheet workbooks — do NOT assume Sheet 1 is the Trial Balance
  let targetSheet: { headers: string[]; rows: Record<string, string | number | null>[] } | null = null;
  if (file.sheets && file.sheets.length > 0) {
    let bestScore = -Infinity;
    for (const s of file.sheets) {
      const sc = scoreWorksheetAsTrialBalance(s);
      if (sc > bestScore) {
        bestScore = sc;
        targetSheet = s;
      }
    }
  }
  if (!targetSheet && file.rows.length > 0) {
    targetSheet = { headers: file.headers, rows: file.rows };
  }

  if (targetSheet && targetSheet.rows.length > 0) {
    const findCol = (patterns: RegExp[], exclude?: RegExp) =>
      targetSheet!.headers.find((h) => {
        const lower = h.toLowerCase();
        if (exclude && exclude.test(lower)) return false;
        return patterns.some((p) => p.test(lower));
      });

    const priorPattern = /\bprior\b|\bcomparative\b|\bprev(?:ious)?\b|\blast.?year\b|\bpy\b|fy\s*202[0-4]\b|\b202[0-4]\s*audited\b/i;

    const codeCol = findCol([
      /nominal.?code/,
      /gl.?code/,
      /account.?code/,
      /acct.?no/,
      /account.?no/,
      /account.?id/,
      /\bgl\b/,
      /\bcode\b/,
      /\bno\.?\b/,
    ]);
    const nameCol =
      findCol([
        /account.?name/,
        /account.?title/,
        /particulars/,
        /ledger.?name/,
        /description/,
        /line.?item/,
        /^account$/,
        /\bname\b/,
        /\bitem\b/,
      ], codeCol ? new RegExp(`^${codeCol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') : undefined) ??
      targetSheet.headers.find((h) => h !== codeCol) ??
      targetSheet.headers[0];
    const catCol = findCol([/fs.?cat/, /fs.?map/, /category/, /classification/, /group/, /section/, /\btype\b/]);
    const drCol = findCol([/debit/, /\bdr\.?\b/], priorPattern);
    const crCol = findCol([/credit/, /\bcr\.?\b/], priorPattern);
    // Prioritize current/closing/unadjusted balance over comparative/prior columns
    const amtCol =
      findCol([/closing.?bal/, /unadj/, /current.?bal/, /ending.?bal/, /fy\s*202[5-9]/], priorPattern) ??
      findCol([/balance/, /amount/, /\bnet\b/, /value/, /ending/], priorPattern);
    const pyCol = findCol([/prior/, /comparative/, /\bpy\b/, /last.?year/, /fy\s*202[0-4]/, /202[0-4]/]);

    const mapped: TrialBalanceRow[] = [];
    targetSheet.rows.forEach((row, idx) => {
      const accName = String(row[nameCol] ?? '').trim();
      const rawCode = codeCol && row[codeCol] !== null && row[codeCol] !== undefined ? String(row[codeCol]).trim() : '';
      if (!accName || isTotalOrSummaryLabel(accName) || isTotalOrSummaryLabel(rawCode)) return;

      const dr = drCol ? parseNumericCell(row[drCol]) ?? 0 : 0;
      const cr = crCol ? parseNumericCell(row[crCol]) ?? 0 : 0;
      const netAmt = !drCol && !crCol && amtCol ? parseNumericCell(row[amtCol]) ?? 0 : 0;
      const debit = drCol || crCol ? Math.max(0, dr) : netAmt >= 0 ? netAmt : 0;
      const credit = drCol || crCol ? Math.max(0, cr) : netAmt < 0 ? Math.abs(netAmt) : 0;
      if (debit === 0 && credit === 0 && !pyCol) return;

      const rawCat = catCol ? String(row[catCol] ?? '') : '';
      const embeddedCodeMatch = !rawCode ? accName.match(/^([A-Z0-9]{3,10}(?:[-.][A-Z0-9]{1,6})?)\s+[-–—:]?\s*(.+)$/) : null;
      const accountCode = rawCode || (embeddedCodeMatch && /\d/.test(embeddedCodeMatch[1]) ? embeddedCodeMatch[1] : `UNASSIGNED-${idx + 1}`);
      const cleanName = embeddedCodeMatch && /\d/.test(embeddedCodeMatch[1]) ? embeddedCodeMatch[2].trim() : accName;
      const fsCategory = inferFsCategory(rawCat ? `${rawCat} ${cleanName}` : cleanName, accountCode);
      mapped.push({
        accountCode,
        accountName: cleanName.slice(0, 80),
        fsCategory,
        debit,
        credit,
        priorYearNet: pyCol ? parseNumericCell(row[pyCol]) ?? 0 : 0,
      });
    });
    if (mapped.length > 0) return mapped;
  }

  // Fallback from extracted fields (PDF/Word statements) — preserve original GL account codes whenever present
  return file.extractedFields
    .filter((f) => !isTotalOrSummaryLabel(f.fieldLabel))
    .map((f, idx) => {
      const rawLabel = f.fieldLabel.trim();
      const codePrefixMatch = rawLabel.match(/^([A-Z0-9]{3,10}(?:[-.][A-Z0-9]{1,6})?)\s+[-–—:]?\s*(.+)$/);
      const hasEmbeddedCode = Boolean(codePrefixMatch && /\d/.test(codePrefixMatch[1]));
      const originalCode = hasEmbeddedCode ? codePrefixMatch![1] : `UNASSIGNED-${idx + 1}`;
      const cleanLabel = hasEmbeddedCode ? codePrefixMatch![2].trim() : rawLabel;

      const val = Math.abs(Number(f.normalizedValue) || 0);
      const cat = inferFsCategory(cleanLabel, originalCode);
      const isContra = /\b(allowance|accumulated|depreciation|provision)\b/i.test(cleanLabel);
      const isCreditNormal =
        isContra ||
        cat === 'Revenue' ||
        cat === 'Trade Payables' ||
        cat === 'Short-Term Borrowings' ||
        cat === 'Other Current Liabilities' ||
        cat === 'Long-Term Debt' ||
        cat === 'Other Non-Current Liabilities' ||
        cat === 'Share Capital & Reserves';
      return {
        accountCode: originalCode,
        accountName: cleanLabel.slice(0, 80),
        fsCategory: cat,
        debit: isCreditNormal ? 0 : val,
        credit: isCreditNormal ? val : 0,
        priorYearNet: 0,
      };
    });
}

export function mapParsedFileToFinancialDataset(
  file: ParsedWorkspaceFile,
  _base?: FinancialDatasetInput
): { updated: FinancialDatasetInput; mappedKeys: string[] } {
  // ZERO stale base leakage: start from a completely clean, zeroed FinancialDatasetInput!
  const currency = detectCurrencyFromText(file.rawText.slice(0, 1500)) || _base?.currency || 'USD';
  const next: FinancialDatasetInput = {
    entityName: file.fileName.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '),
    periodLabel: `Imported (${file.uploadedAt.slice(0, 10)})`,
    priorPeriodLabel: 'Prior Period',
    currency,
    revenue: 0,
    cogs: 0,
    operatingExpenses: 0,
    depreciationAmortization: 0,
    interestExpense: 0,
    fxAndOtherFinanceNet: 0,
    taxExpense: 0,
    priorRevenue: 0,
    priorCogs: 0,
    priorOperatingExpenses: 0,
    priorNetProfit: 0,
    cashAndEquivalents: 0,
    restrictedCashNonCurrent: 0,
    accountsReceivable: 0,
    inventory: 0,
    otherCurrentAssets: 0,
    fixedAssets: 0,
    accountsPayable: 0,
    shortTermDebt: 0,
    otherCurrentLiabilities: 0,
    longTermDebt: 0,
    totalEquity: 0,
    operatingCashFlow: 0,
    capitalExpenditures: 0,
    dataSource: 'uploaded-pack',
    hasCustomerConcentrationData: false,
  };
  const mappedKeys: string[] = [];

  const pairs: { label: string; value: number }[] = [];
  if (file.rows.length > 0 && file.headers.length >= 2) {
    const labelKey = file.headers[0];
    const numKey =
      file.headers.find((h) => /current|amount|value|2026|2025|actual|total|balance/i.test(h)) ??
      file.headers.find((h, i) => i > 0 && file.rows.some((r) => typeof r[h] === 'number')) ??
      file.headers[1];
    file.rows.forEach((r) => {
      const label = String(r[labelKey] ?? '').trim();
      const val = parseNumericCell(r[numKey]);
      if (label && val !== null) pairs.push({ label, value: val });
    });
  }
  file.extractedFields.forEach((f) => {
    const v = Number(f.normalizedValue);
    if (!isNaN(v)) pairs.push({ label: f.fieldLabel, value: v });
  });

  const rules: { key: keyof FinancialDatasetInput; pattern: RegExp; allowNegative?: boolean }[] = [
    { key: 'revenue', pattern: /^(total\s+)?(revenue|sales|turnover)$/i },
    { key: 'cogs', pattern: /^(cogs|cost of goods( sold)?|cost of sales|direct cost)$/i },
    { key: 'operatingExpenses', pattern: /^(total\s+)?(operating expenses?|opex|sg&a)$/i },
    { key: 'depreciationAmortization', pattern: /^(depreciation(\s*(&|and)\s*amorti[sz]ation)?|d&a)$/i },
    { key: 'interestExpense', pattern: /^(gross\s+)?(interest expense|finance costs?)$/i },
    { key: 'taxExpense', pattern: /^(income\s+tax(\s+expense)?|tax expense)$/i },
    { key: 'cashAndEquivalents', pattern: /^(unrestricted\s+)?(cash(\s*(&|and)\s*cash\s*equivalents?)?|bank balance)$/i },
    { key: 'restrictedCashNonCurrent', pattern: /^restricted\s*cash/i },
    { key: 'accountsReceivable', pattern: /^(net\s+)?(accounts receivable|trade receivables?)$/i },
    { key: 'inventory', pattern: /^(net\s+)?(inventory|inventories)$/i },
    { key: 'fixedAssets', pattern: /^(property,?\s*plant(\s*(&|and)\s*equipment)?|ppe|fixed assets?|non-current assets?)$/i },
    { key: 'accountsPayable', pattern: /^(accounts payable|trade payables?)$/i },
    { key: 'shortTermDebt', pattern: /^(short[- ]?term debt|short[- ]?term borrowings?|current debt)$/i },
    { key: 'otherCurrentLiabilities', pattern: /^(other current liabilities|accrued liabilities)$/i },
    { key: 'longTermDebt', pattern: /^(long[- ]?term debt|long[- ]?term loans?|senior debt)$/i },
    { key: 'totalEquity', pattern: /^(total equity|shareholders'? equity|net assets)$/i },
    { key: 'operatingCashFlow', pattern: /^(operating cash flow|net cash (from|provided by|used in) operating activities)$/i, allowNegative: true },
    { key: 'capitalExpenditures', pattern: /^(capex|capital expenditures?|purchase of property)/i },
  ];

  for (const rule of rules) {
    const match = pairs.find((p) => rule.pattern.test(p.label));
    if (match) {
      (next as unknown as Record<string, unknown>)[rule.key] = rule.allowNegative ? match.value : Math.abs(match.value);
      mappedKeys.push(String(rule.key));
    }
  }

  return { updated: next, mappedKeys };
}
