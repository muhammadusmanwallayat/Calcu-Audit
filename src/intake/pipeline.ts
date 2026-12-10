// ============================================================================
// CALCUAUDIT — LAYERED LOCAL-FIRST INTAKE ORCHESTRATOR & WORKSPACE ADAPTER
// Coordinates Layers 1–7:
//   - Browser Web Worker (Layers 1, 2, 3, Word, 6) with clean Node fallback
//   - Layer 4 Local Browser OCR (tesseract.js) for images & scanned PDF pages
//   - Layer 5 Optional AI Fallback (server-side only, silent skip if no key)
//   - Layer 7 Adapter: converts reviewed IntakeDocumentResult into exact
//     ParsedWorkspaceFile without altering any downstream screen/engine/export
// ============================================================================

import type { DocumentItem } from '../data/sampleAuditData';
import type { ParsedWorkspaceFile, ParsedWorksheet, SupportedFileExt } from '../engines/fileParser';
import { resolveIntakeLimits } from './config';
import { executeLocalIntakeLayers, type IntakeWorkerRequest, type IntakeWorkerResponse } from './intakeWorker';
import { buildSheetDataFromMatrix, finalizeIntakeDocument } from './layer2Tabular';
import { runLocalBrowserOcr } from './layer4Ocr';
import { detectSignConventionWithTbTest, parseUniversalNumber } from './layer6Normalise';
import { validateIntakeDocument } from './layer6Validation';
import {
  IntakePasswordRequiredError,
  MAX_INTAKE_FILE_BYTES,
  type ColumnSemanticRole,
  type IntakeDocumentResult,
  type IntakeParseOptions,
  type IntakeProgressFn,
  type IntakeScaleUnit,
  type IntakeSheetData,
  type IntakeSignConvention,
} from './types';

function canUseBrowserWorker(): boolean {
  return typeof window !== 'undefined' && typeof Worker !== 'undefined';
}

function runInIntakeWorker(
  fileName: string,
  bytes: Uint8Array,
  options: IntakeParseOptions,
  onProgress?: IntakeProgressFn
): Promise<{
  document: IntakeDocumentResult;
  needsOcr: boolean;
  scannedPages: number[];
}> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./intakeWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      // Fallback to direct async execution if bundler/runtime restricts module workers
      executeLocalIntakeLayers(fileName, bytes, options, onProgress).then(resolve, reject);
      return;
    }

    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const copyBuffer = bytes.slice().buffer;

    const cleanup = () => {
      worker.terminate();
    };

    worker.onmessage = (ev: MessageEvent<IntakeWorkerResponse>) => {
      const data = ev.data;
      if (!data || data.requestId !== requestId) return;
      if (data.type === 'progress') {
        onProgress?.(data.pct, data.stage);
      } else if (data.type === 'result') {
        cleanup();
        resolve({
          document: data.document,
          needsOcr: data.needsOcr,
          scannedPages: data.scannedPages,
        });
      } else if (data.type === 'password_required') {
        cleanup();
        reject(new IntakePasswordRequiredError(data.message, data.fileType, data.incorrectPassword));
      } else if (data.type === 'error') {
        cleanup();
        reject(new Error(data.message));
      }
    };

    worker.onerror = (ev) => {
      cleanup();
      // Fallback to direct execution on worker load failure
      executeLocalIntakeLayers(fileName, bytes, options, onProgress).then(resolve, () => {
        reject(new Error(ev.message || 'Worker execution failed.'));
      });
    };

    const req: IntakeWorkerRequest = {
      requestId,
      fileName,
      buffer: copyBuffer,
      options,
    };
    worker.postMessage(req, [copyBuffer]);
  });
}

/**
 * Parse raw file bytes through the local-first Layers 1–4 & 6 pipeline.
 * Works identically in browser (Web Worker) and in Node.js unit tests.
 */
export async function parseBytesThroughIntakePipeline(
  fileName: string,
  bytes: Uint8Array,
  options: IntakeParseOptions = {},
  onProgress?: IntakeProgressFn
): Promise<IntakeDocumentResult> {
  const limits = resolveIntakeLimits(options.limits);
  if (bytes.length === 0) {
    throw new Error(`File "${fileName}" is empty (0 bytes).`);
  }
  if (bytes.length > limits.maxFileSizeBytes) {
    throw new Error(
      `File "${fileName}" (${(bytes.length / (1024 * 1024)).toFixed(1)} MB) exceeds the ${(limits.maxFileSizeBytes / (1024 * 1024)).toFixed(0)} MB local limit.`
    );
  }

  const workerResult = canUseBrowserWorker()
    ? await runInIntakeWorker(fileName, bytes, options, onProgress)
    : await executeLocalIntakeLayers(fileName, bytes, options, onProgress);

  let doc = workerResult.document;

  // Layer 4: Local browser OCR when image uploaded or scanned PDF pages detected
  if (workerResult.needsOcr && typeof document !== 'undefined') {
    try {
      const ocrDoc = await runLocalBrowserOcr({
        bytes,
        identification: doc.identification,
        scannedPages: workerResult.scannedPages,
        options,
        onProgress,
      });

      if (doc.sheets.length === 0) {
        doc = ocrDoc;
      } else {
        // Hybrid PDF: merge text-layer sheets + OCR sheets for scanned pages
        const mergedSheets = [...doc.sheets, ...ocrDoc.sheets];
        doc = finalizeIntakeDocument({
          identification: doc.identification,
          sheets: mergedSheets,
          preambleLines: [
            ...doc.rawText.split(/\r?\n/).slice(0, 20),
            ...ocrDoc.rawText.split(/\r?\n/).slice(0, 15),
          ],
          metadataKv: doc.sheets[0]?.metadataKv ?? {},
          rawText: `${doc.rawText}\n\n${ocrDoc.rawText}`.slice(0, 160_000),
          pageOrSheetCount: doc.pageOrSheetCount,
          scannedPages: workerResult.scannedPages,
          ocrUsed: true,
          extraWarnings: [
            ...doc.warnings,
            `Ran local browser OCR on ${workerResult.scannedPages.length} scanned page(s) — mandatory human review required before calculating.`,
          ],
          parseLayerUsed: 'Layer 4 (Local OCR)',
          onProgress,
        });
      }
    } catch (ocrErr) {
      doc.warnings.push(
        `Local browser OCR could not complete (${ocrErr instanceof Error ? ocrErr.message : 'OCR unavailable'}). You can still edit rows manually or try the optional AI fallback.`
      );
    }
  }

  return doc;
}

/**
 * Convenience entry point for Browser File objects (never stores passwords).
 */
export async function runUniversalIntakePipeline(
  file: File,
  options: IntakeParseOptions = {},
  onProgress?: IntakeProgressFn
): Promise<{ document: IntakeDocumentResult; bytes: Uint8Array }> {
  if (file.size === 0) {
    throw new Error(`File "${file.name}" is empty (0 bytes).`);
  }
  if (file.size > MAX_INTAKE_FILE_BYTES) {
    throw new Error(
      `File "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 50 MB limit.`
    );
  }
  onProgress?.(4, `Reading "${file.name}" into local browser memory...`);
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const document = await parseBytesThroughIntakePipeline(file.name, bytes, options, onProgress);
  return { document, bytes };
}

/**
 * Re-parse already-loaded bytes when user changes Layer 7 controls
 * (encoding, delimiter, header row, exclude hidden rows/cols, OCR language, or password).
 */
export async function reparseIntakeDocument(
  fileName: string,
  bytes: Uint8Array,
  options: IntakeParseOptions,
  onProgress?: IntakeProgressFn
): Promise<IntakeDocumentResult> {
  return parseBytesThroughIntakePipeline(fileName, bytes, options, onProgress);
}

/**
 * Layer 5 — Optional AI Fallback (ONLY runs when Layers 2–4 fail or user opts in).
 * If GEMINI_API_KEY is not configured on the server, skips silently and returns
 * `{ skipped: true }` without breaking or failing the intake pipeline.
 */
export async function runOptionalAiFallback(params: {
  fileName: string;
  bytes: Uint8Array;
  localDoc: IntakeDocumentResult;
  onProgress?: IntakeProgressFn;
}): Promise<{
  document: IntakeDocumentResult;
  applied: boolean;
  skipped: boolean;
  message: string;
}> {
  const { fileName, bytes, localDoc, onProgress } = params;
  onProgress?.(20, 'Checking optional Layer 5 AI fallback availability...');

  // Convert bytes to base64 only for PDF/image up to 15 MB; for text/spreadsheets send rawText excerpt
  const isVisual =
    localDoc.identification.detectedType === 'pdf' ||
    localDoc.identification.detectedType === 'png' ||
    localDoc.identification.detectedType === 'jpg';

  let base64Data: string | undefined;
  let mimeType = 'text/plain';

  if (isVisual && bytes.length <= 15 * 1024 * 1024) {
    mimeType =
      localDoc.identification.detectedType === 'pdf'
        ? 'application/pdf'
        : localDoc.identification.detectedType === 'png'
        ? 'image/png'
        : 'image/jpeg';
    // Chunked binary-to-base64 conversion (avoids call-stack overflow on large buffers)
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    base64Data = btoa(binary);
  }

  onProgress?.(45, 'Requesting optional AI table extraction (60s timeout)...');

  let res: Response;
  try {
    res = await fetch('/api/intake/ai-fallback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName,
        mimeType,
        base64Data,
        rawText: localDoc.rawText.slice(0, 60_000),
      }),
    });
  } catch {
    return {
      document: localDoc,
      applied: false,
      skipped: true,
      message: 'Optional AI fallback endpoint unreachable — continuing with local extraction.',
    };
  }

  // NEVER assume HTTP 200 means extraction succeeded: verify JSON Content-Type and payload schema first!
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return {
      document: localDoc,
      applied: false,
      skipped: false,
      message: `Optional AI fallback returned non-JSON response (HTTP ${res.status}, Content-Type "${contentType || 'unknown'}"). Local extraction remains active — verify server API routing.`,
    };
  }

  let payload: {
    ok?: boolean;
    skipped?: boolean;
    reason?: string;
    error?: string;
    label?: string;
    data?: {
      entityName?: string;
      currency?: string;
      periodEnd?: string;
      scale?: IntakeScaleUnit;
      headers: string[];
      rows: (string | number | null)[][];
    };
  };
  try {
    payload = (await res.json()) as typeof payload;
  } catch {
    return {
      document: localDoc,
      applied: false,
      skipped: false,
      message: `Optional AI fallback returned unreadable JSON (HTTP ${res.status}). Local extraction remains active.`,
    };
  }

  if (payload.skipped) {
    return {
      document: localDoc,
      applied: false,
      skipped: true,
      message: payload.reason || 'AI fallback skipped (no server API key configured). Local parser remains active.',
    };
  }

  if (
    !res.ok ||
    payload.ok === false ||
    !payload.data ||
    !Array.isArray(payload.data.headers) ||
    payload.data.headers.length === 0 ||
    !Array.isArray(payload.data.rows) ||
    payload.data.rows.length === 0
  ) {
    return {
      document: localDoc,
      applied: false,
      skipped: false,
      message: payload.error || `Optional AI fallback returned no valid structured rows (HTTP ${res.status}).`,
    };
  }

  const aiData = payload.data;
  const matrix: string[][] = [
    aiData.headers.map((h) => String(h || '')),
    ...aiData.rows.map((r) => r.map((c) => (c === null || c === undefined ? '' : String(c)))),
  ];

  const aiSheet = buildSheetDataFromMatrix({
    id: 'ai-fallback-1',
    fileName,
    sheetName: 'AI-Extracted Table',
    matrix,
    headerRowOverride: 0,
    baseConfidence: 0.78,
    aiExtracted: true,
  });

  const mergedSheets: IntakeSheetData[] = [
    aiSheet,
    ...localDoc.sheets.map((s) => ({ ...s, included: false })),
  ];

  const upgraded = finalizeIntakeDocument({
    identification: localDoc.identification,
    sheets: mergedSheets,
    preambleLines: [
      aiData.entityName ? `Entity: ${aiData.entityName}` : '',
      aiData.currency ? `Currency: ${aiData.currency}` : '',
      aiData.periodEnd ? `Period End: ${aiData.periodEnd}` : '',
      ...localDoc.rawText.split(/\r?\n/).slice(0, 15),
    ].filter(Boolean),
    metadataKv: {
      ...(aiData.entityName ? { Entity: aiData.entityName } : {}),
      ...(aiData.currency ? { Currency: aiData.currency } : {}),
      ...(aiData.periodEnd ? { 'Period End': aiData.periodEnd } : {}),
    },
    rawText: localDoc.rawText || matrix.map((r) => r.join(' | ')).join('\n'),
    pageOrSheetCount: localDoc.pageOrSheetCount,
    scannedPages: localDoc.scannedPages,
    ocrUsed: localDoc.ocrUsed,
    aiFallbackUsed: true,
    extraWarnings: [
      'AI-extracted - verify: review every figure against the source document before calculating.',
    ],
    parseLayerUsed: 'Layer 5 (AI Fallback)',
    onProgress,
  });

  if (aiData.scale) {
    upgraded.metadata.scale = aiData.scale;
  }

  return {
    document: upgraded,
    applied: true,
    skipped: false,
    message: `AI-extracted - verify: extracted ${aiSheet.rows.length} row(s). Please verify before calculating.`,
  };
}

/**
 * Recompute TB balance diagnostic live when the user edits cells, column mappings,
 * sign convention, or sheet inclusion toggles in Layer 7 ("Detected Data").
 */
export function recomputeDocumentTbDiagnostic(doc: IntakeDocumentResult): IntakeDocumentResult {
  const primarySheet =
    doc.sheets.find((s) => s.included && s.contentKind === 'trial_balance') ??
    doc.sheets.find((s) => s.included) ??
    doc.sheets[0];

  if (!primarySheet) return doc;
  const diag = detectSignConventionWithTbTest(primarySheet.rows, primarySheet.columnMapping);
  const updatedDoc: IntakeDocumentResult = {
    ...doc,
    tbDiagnostic: diag,
  };
  return {
    ...updatedDoc,
    validationReport: validateIntakeDocument(updatedDoc),
  };
}

function getScaleMultiplier(scale: IntakeScaleUnit): number {
  if (scale === 'thousands') return 1_000;
  if (scale === 'millions') return 1_000_000;
  return 1;
}

function mapDetectedTypeToSupportedExt(type: IntakeDocumentResult['identification']['detectedType']): SupportedFileExt {
  switch (type) {
    case 'pdf':
    case 'docx':
    case 'doc':
    case 'xlsx':
    case 'xlsm':
    case 'xlsb':
    case 'ods':
    case 'xls':
    case 'csv':
    case 'tsv':
    case 'txt':
    case 'png':
    case 'jpg':
    case 'zip':
      return type;
    default:
      return 'txt';
  }
}

/**
 * Layer 7 -> Workspace Adapter:
 * Converts a user-reviewed (or auto-parsed) `IntakeDocumentResult` into the
 * exact `ParsedWorkspaceFile` shape consumed by every existing CalcuAudit
 * screen, calculation engine, report, and exporter — changing NOTHING downstream.
 */
export function buildParsedWorkspaceFileFromIntake(
  intakeDoc: IntakeDocumentResult,
  documentType: DocumentItem['documentType'] = 'Trial Balance'
): ParsedWorkspaceFile {
  const docId = intakeDoc.id.replace(/^INTAKE-/, 'DOC-');
  const uploadedAt = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const scaleMultiplier = getScaleMultiplier(intakeDoc.metadata.scale);
  const signConvention: IntakeSignConvention = intakeDoc.signConvention;
  const currency = intakeDoc.metadata.currency || 'USD';

  const includedSheets = intakeDoc.sheets.filter((s) => s.included);
  const effectiveSheets = includedSheets.length > 0 ? includedSheets : intakeDoc.sheets;

  const normalizeSheetForWorkspace = (sheet: IntakeSheetData): ParsedWorksheet => {
    const roleOf = (h: string): ColumnSemanticRole => sheet.columnMapping[h] ?? 'ignore';
    const findHeaderByRole = (role: ColumnSemanticRole) =>
      sheet.headers.find((h) => roleOf(h) === role);

    const codeH = findHeaderByRole('account_code');
    const nameH = findHeaderByRole('account_name');
    const drH = findHeaderByRole('debit');
    const crH = findHeaderByRole('credit');
    const signedH = findHeaderByRole('signed_balance');
    const priorH = findHeaderByRole('prior_balance');
    const fsH = findHeaderByRole('fs_mapping');

    // If this sheet has canonical TB/financial semantic mappings, emit clean standardized
    // columns (Account Code, Account Name, Debit, Credit, Prior Balance, FS Mapping)
    // alongside any non-ignored extra columns so ALL downstream mappers read exact scaled numbers!
    const hasMonetaryMapping = Boolean(drH || crH || signedH);

    if (hasMonetaryMapping && (nameH || codeH)) {
      const outHeaders: string[] = [];
      if (codeH) outHeaders.push('Account Code');
      outHeaders.push('Account Name');
      if (fsH) outHeaders.push('FS Mapping');
      outHeaders.push('Debit', 'Credit');
      if (priorH) outHeaders.push('Prior Balance');

      // Preserve any additional useful columns (notes, date, reference)
      const extraHeaders = sheet.headers.filter((h) => {
        const r = roleOf(h);
        return r === 'notes' || r === 'date' || r === 'reference';
      });
      for (const eh of extraHeaders) {
        if (!outHeaders.includes(eh)) outHeaders.push(eh);
      }

      const outRows: Record<string, string | number | null>[] = sheet.rows
        .filter((r) => !r.isSubtotal)
        .map((row) => {
          const rec: Record<string, string | number | null> = {};
          if (codeH) rec['Account Code'] = row.cells[codeH] !== null && row.cells[codeH] !== undefined ? String(row.cells[codeH]).trim() : '';
          rec['Account Name'] = nameH
            ? String(row.cells[nameH] ?? '').trim()
            : String(row.cells[codeH!] ?? '').trim();
          if (fsH) rec['FS Mapping'] = row.cells[fsH] !== null && row.cells[fsH] !== undefined ? String(row.cells[fsH]).trim() : '';

          let debit = 0;
          let credit = 0;
          if (drH || crH) {
            const rawDr = drH ? parseUniversalNumber(row.cells[drH]).value : null;
            const rawCr = crH ? parseUniversalNumber(row.cells[crH]).value : null;
            const drVal = rawDr !== null ? rawDr * scaleMultiplier : 0;
            const crVal = rawCr !== null ? rawCr * scaleMultiplier : 0;
            debit = drVal >= 0 ? drVal : 0;
            credit = crVal >= 0 ? crVal : Math.abs(crVal);
            if (drVal < 0 && crVal === 0) {
              debit = 0;
              credit = Math.abs(drVal);
            }
          } else if (signedH) {
            const rawSigned = parseUniversalNumber(row.cells[signedH]).value;
            if (rawSigned !== null) {
              const scaled = rawSigned * scaleMultiplier;
              const flipped = signConvention === 'credit_positive' ? -scaled : scaled;
              if (flipped >= 0) {
                debit = flipped;
                credit = 0;
              } else {
                debit = 0;
                credit = Math.abs(flipped);
              }
            }
          }

          rec['Debit'] = Number(debit.toFixed(2));
          rec['Credit'] = Number(credit.toFixed(2));

          if (priorH) {
            const rawPy = parseUniversalNumber(row.cells[priorH]).value;
            rec['Prior Balance'] =
              rawPy !== null
                ? Number(((signConvention === 'credit_positive' ? -rawPy : rawPy) * scaleMultiplier).toFixed(2))
                : 0;
          }

          for (const eh of extraHeaders) {
            rec[eh] = row.cells[eh] ?? null;
          }
          return rec;
        });

      return {
        name: sheet.name,
        headers: outHeaders,
        rows: outRows,
      };
    }

    // Generic sheet (non-TB schedule such as AJE list, JE list, Bank Recon, ECL, Covenants)
    const activeHeaders = sheet.headers.filter((h) => roleOf(h) !== 'ignore');
    const finalHeaders = activeHeaders.length > 0 ? activeHeaders : sheet.headers;
    const outRows: Record<string, string | number | null>[] = sheet.rows
      .filter((r) => !r.isSubtotal)
      .map((row) => {
        const rec: Record<string, string | number | null> = {};
        for (const h of finalHeaders) {
          const val = row.cells[h];
          if (typeof val === 'number' && scaleMultiplier !== 1) {
            const role = roleOf(h);
            const shouldScale =
              role === 'debit' || role === 'credit' || role === 'signed_balance' || role === 'prior_balance';
            rec[h] = shouldScale ? Number((val * scaleMultiplier).toFixed(2)) : val;
          } else {
            rec[h] = val ?? null;
          }
        }
        return rec;
      });

    return {
      name: sheet.name,
      headers: finalHeaders,
      rows: outRows,
    };
  };

  const normalizedSheets = effectiveSheets.map(normalizeSheetForWorkspace);

  // Pick primary sheet (prefer Trial Balance if present, else first included sheet with rows)
  const primaryIdx = Math.max(
    0,
    effectiveSheets.findIndex((s) => s.contentKind === 'trial_balance' && s.rows.length > 0)
  );
  const primaryWorksheet =
    normalizedSheets[primaryIdx] ??
    normalizedSheets.find((s) => s.rows.length > 0) ??
    normalizedSheets[0] ?? {
      name: 'Parsed Data',
      headers: [],
      rows: [],
    };

  // Build DocumentItem extractedFields with full source traceability (file · sheet/page · row)
  const extractedFields: DocumentItem['extractedFields'] = [];
  const extractionMethod: DocumentItem['extractedFields'][number]['extractionMethod'] =
    intakeDoc.aiFallbackUsed
      ? 'Gemini Multimodal OCR'
      : intakeDoc.identification.detectedType === 'xlsx' ||
        intakeDoc.identification.detectedType === 'xlsm' ||
        intakeDoc.identification.detectedType === 'xlsb' ||
        intakeDoc.identification.detectedType === 'ods' ||
        intakeDoc.identification.detectedType === 'xls'
      ? 'Spreadsheet Cell Reader'
      : 'Deterministic Parser';

  for (const sheet of effectiveSheets) {
    for (const row of sheet.rows) {
      if (row.isSubtotal || extractedFields.length >= 30) break;
      const nameHeader =
        sheet.headers.find((h) => sheet.columnMapping[h] === 'account_name') ?? sheet.headers[0];
      const codeHeader = sheet.headers.find((h) => sheet.columnMapping[h] === 'account_code');
      const label = [
        codeHeader ? String(row.cells[codeHeader] ?? '').trim() : '',
        nameHeader ? String(row.cells[nameHeader] ?? '').trim() : '',
      ]
        .filter(Boolean)
        .join(' ')
        .slice(0, 68);

      for (const h of sheet.headers) {
        if (extractedFields.length >= 30) break;
        const role = sheet.columnMapping[h];
        if (role !== 'debit' && role !== 'credit' && role !== 'signed_balance') continue;
        const val = row.cells[h];
        if (typeof val === 'number' && Math.abs(val) > 0) {
          const scaled = val * scaleMultiplier;
          extractedFields.push({
            id: `ef-${docId}-${extractedFields.length + 1}`,
            fieldLabel: `${label || `Row ${row.sourceRef.rowNumber}`} (${h})`,
            pageOrSheet: row.sourceRef.sheetOrPage,
            cellOrRow: `Row ${row.sourceRef.rowNumber}`,
            originalText: row.rawCells[h] || String(val),
            normalizedValue: scaled.toFixed(2),
            currency,
            extractionMethod,
            confidence: row.confidence,
            validationStatus: 'Pending',
          });
        }
      }
    }
  }

  // Prepend detected metadata header to rawText so downstream entity/currency/period readers always see confirmed Layer 7 metadata
  const metadataPreamble = [
    `Entity Name: ${intakeDoc.metadata.entityName}`,
    `Currency: ${currency}`,
    intakeDoc.metadata.periodEnd ? `Period End: ${intakeDoc.metadata.periodEnd}` : '',
    `Framework: ${intakeDoc.metadata.framework}`,
    `Reporting Scale: ${intakeDoc.metadata.scale} (multiplier x${scaleMultiplier})`,
    `Sign Convention: ${signConvention}`,
    intakeDoc.aiLabel ? `Source Label: ${intakeDoc.aiLabel}` : '',
    '',
  ]
    .filter(Boolean)
    .join('\n');

  const ext = mapDetectedTypeToSupportedExt(intakeDoc.identification.detectedType);
  const mimeMap: Record<SupportedFileExt, string> = {
    pdf: 'application/pdf',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
    xlsb: 'application/vnd.ms-excel.sheet.binary.macroEnabled.12',
    ods: 'application/vnd.oasis.opendocument.spreadsheet',
    xls: 'application/vnd.ms-excel',
    csv: 'text/csv',
    tsv: 'text/tab-separated-values',
    txt: 'text/plain',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    zip: 'application/zip',
  };

  return {
    id: docId,
    fileName: intakeDoc.fileName,
    ext,
    mimeType: mimeMap[ext] || 'application/octet-stream',
    sizeBytes: intakeDoc.fileSize,
    uploadedAt,
    documentType,
    pageOrSheetCount: intakeDoc.pageOrSheetCount,
    sheetOrSourceLabel:
      normalizedSheets.length > 1
        ? `${normalizedSheets.length} Sheets (${primaryWorksheet.name})`
        : primaryWorksheet.name,
    headers: primaryWorksheet.headers,
    rows: primaryWorksheet.rows,
    sheets: normalizedSheets,
    rawText: `${metadataPreamble}${intakeDoc.rawText}`.slice(0, 160_000),
    extractedFields,
    warnings: [...intakeDoc.warnings],
    extractionEngine: intakeDoc.aiFallbackUsed
      ? `${intakeDoc.parseLayerUsed} (${intakeDoc.aiLabel || 'AI-extracted - verify'})`
      : intakeDoc.parseLayerUsed,
  };
}
