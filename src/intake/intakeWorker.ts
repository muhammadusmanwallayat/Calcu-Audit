// ============================================================================
// CALCUAUDIT — LOCAL-FIRST INTAKE WEB WORKER
// Runs Layer 1 (magic bytes), Layer 2 (SheetJS + PapaParse), Layer 3 (PDF text
// layer via pdfjs-dist), Word extraction (mammoth), and Layer 6 (normalisation)
// off the main UI thread so large files (up to 50 MB) never freeze the browser.
// ============================================================================

import mammoth from 'mammoth';
import { identifyFileFromBytes } from './layer1Identify';
import {
  buildSheetDataFromMatrix,
  finalizeIntakeDocument,
  parseDelimitedTextBytes,
  parseSpreadsheetBytes,
} from './layer2Tabular';
import { extractPdfWithTextLayer } from './layer3PdfText';
import { unpackFinancialZipArchive } from './layerZip';
import {
  IntakePasswordRequiredError,
  type FileIdentificationResult,
  type IntakeDocumentResult,
  type IntakeParseOptions,
  type IntakeProgressFn,
} from './types';

export interface IntakeWorkerRequest {
  requestId: string;
  fileName: string;
  buffer: ArrayBuffer;
  options: IntakeParseOptions;
}

export type IntakeWorkerResponse =
  | {
      type: 'progress';
      requestId: string;
      pct: number;
      stage: string;
    }
  | {
      type: 'result';
      requestId: string;
      document: IntakeDocumentResult;
      needsOcr: boolean;
      scannedPages: number[];
    }
  | {
      type: 'password_required';
      requestId: string;
      message: string;
      fileType: 'pdf' | 'excel';
      incorrectPassword: boolean;
    }
  | {
      type: 'error';
      requestId: string;
      message: string;
    };

async function parseWordBytes(
  bytes: Uint8Array,
  identification: FileIdentificationResult,
  options: IntakeParseOptions,
  onProgress?: IntakeProgressFn
): Promise<IntakeDocumentResult> {
  const warnings: string[] = [];
  let text = '';

  if (identification.detectedType === 'docx') {
    onProgress?.(40, 'Extracting Word (.docx) content locally...');
    const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const result = await mammoth.extractRawText({ arrayBuffer });
    if (result.messages && result.messages.length > 0) {
      warnings.push(`Word parser noted ${result.messages.length} formatting notice(s); text preserved.`);
    }
    text = (result.value || '').trim();
    if (!text) {
      throw new Error(`Word file "${identification.fileName}" contains no readable text content.`);
    }
  } else {
    onProgress?.(40, 'Extracting readable text from legacy .doc binary...');
    const decoder = new TextDecoder('latin1');
    const raw = decoder.decode(bytes);
    const runs = raw.match(/[A-Za-z0-9$€£¥₹%.,:;()/\-\s]{6,}/g) ?? [];
    text = runs
      .map((r) => r.replace(/\s+/g, ' ').trim())
      .filter((r) => r.length >= 6 && /[A-Za-z0-9]/.test(r))
      .slice(0, 600)
      .join('\n');
    if (text.length < 20) {
      throw new Error(
        `Unable to read legacy binary .doc structure cleanly in "${identification.fileName}". Please re-save as .docx, .pdf, or .xlsx.`
      );
    }
    warnings.push('Legacy .doc binary format detected — extracted printable text runs.');
  }

  onProgress?.(75, 'Structuring Word document tables...');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const matrix: string[][] = lines.map((line) => {
    const dotMatch = line.match(/^(.+?)\s*\.{3,}\s*(.+)$/);
    if (dotMatch) return [dotMatch[1].trim(), dotMatch[2].trim()];
    if (line.includes('|')) return line.split('|').map((s) => s.trim()).filter(Boolean);
    if (line.includes('\t')) return line.split('\t').map((s) => s.trim());
    const multiSpace = line.split(/\s{2,}/).map((s) => s.trim());
    if (multiSpace.length >= 2) return multiSpace;
    const trailingAmt = line.match(/^(.+?)\s+([(]?[-+$€£¥₹]?\s*[\d,.'’]+(?:[.,]\d{1,2})?\)?)$/);
    if (trailingAmt) return [trailingAmt[1].trim(), trailingAmt[2].trim()];
    return [line];
  });

  const maxCols = matrix.reduce((m, r) => Math.max(m, r.length), 1);
  const padded = matrix.map((r) => {
    const copy = [...r];
    while (copy.length < maxCols) copy.push('');
    return copy;
  });

  const sheet = buildSheetDataFromMatrix({
    id: 'word-1',
    fileName: identification.fileName,
    sheetName: 'Word Document',
    matrix: padded,
    headerRowOverride: options.headerRowOverride,
    baseConfidence: 0.9,
  });

  return finalizeIntakeDocument({
    identification,
    sheets: [sheet],
    preambleLines: lines.slice(0, 25),
    metadataKv: sheet.metadataKv,
    rawText: text.slice(0, 160_000),
    pageOrSheetCount: 1,
    extraWarnings: warnings,
    parseLayerUsed: 'Word Extractor',
    onProgress,
  });
}

/**
 * Core local parser executed inside the Web Worker (or directly in Node tests).
 * Never calls any external server or requires an API key.
 */
export async function executeLocalIntakeLayers(
  fileName: string,
  bytes: Uint8Array,
  options: IntakeParseOptions = {},
  onProgress?: IntakeProgressFn
): Promise<{
  document: IntakeDocumentResult;
  needsOcr: boolean;
  scannedPages: number[];
}> {
  onProgress?.(6, `Layer 1: Inspecting magic bytes for "${fileName}"...`);
  const identification = identifyFileFromBytes(fileName, bytes);

  // Images go straight to Layer 4 (browser OCR on main thread / Tesseract worker)
  if (identification.detectedType === 'png' || identification.detectedType === 'jpg') {
    const placeholderDoc = finalizeIntakeDocument({
      identification,
      sheets: [],
      preambleLines: [],
      metadataKv: {},
      rawText: '',
      pageOrSheetCount: 1,
      ocrUsed: true,
      extraWarnings: ['Image file detected — routing to Layer 4 Local Browser OCR.'],
      parseLayerUsed: 'Layer 4 (Local OCR)',
    });
    return { document: placeholderDoc, needsOcr: true, scannedPages: [1] };
  }

  // Spreadsheets (XLSX, XLSM, XLSB, ODS, XLS)
  if (
    identification.detectedType === 'xlsx' ||
    identification.detectedType === 'xlsm' ||
    identification.detectedType === 'xlsb' ||
    identification.detectedType === 'ods' ||
    identification.detectedType === 'xls'
  ) {
    const doc = parseSpreadsheetBytes(bytes, identification, options, onProgress);
    return { document: doc, needsOcr: false, scannedPages: [] };
  }

  // Delimited / plain text (CSV, TSV, TXT)
  if (
    identification.detectedType === 'csv' ||
    identification.detectedType === 'tsv' ||
    identification.detectedType === 'txt'
  ) {
    const doc = parseDelimitedTextBytes(bytes, identification, options, onProgress);
    return { document: doc, needsOcr: false, scannedPages: [] };
  }

  // Word documents (DOCX, DOC)
  if (identification.detectedType === 'docx' || identification.detectedType === 'doc') {
    const doc = await parseWordBytes(bytes, identification, options, onProgress);
    return { document: doc, needsOcr: false, scannedPages: [] };
  }

  // PDF (Layer 3 text-layer extraction + scanned-page detection for Layer 4 OCR)
  if (identification.detectedType === 'pdf') {
    const { document, scannedPages } = await extractPdfWithTextLayer(
      bytes,
      identification,
      options,
      onProgress
    );
    return {
      document,
      needsOcr: scannedPages.length > 0,
      scannedPages,
    };
  }

  // Safe in-memory ZIP archive unpacking (merges sheets across inner financial files with full provenance)
  if (identification.detectedType === 'zip') {
    onProgress?.(18, `Unpacking ZIP archive "${fileName}" safely in memory...`);
    const unpacked = await unpackFinancialZipArchive(fileName, bytes, options.limits);
    const mergedSheets = [];
    const mergedPreamble: string[] = [];
    const mergedKv: Record<string, string> = {};
    const mergedRaw: string[] = [];
    const mergedWarnings = [...unpacked.warnings];
    const mergedLimits = [...unpacked.limitNotices];
    const failedFiles: string[] = [];

    for (let i = 0; i < unpacked.entries.length; i++) {
      const entry = unpacked.entries[i];
      onProgress?.(
        25 + Math.round(((i + 1) / unpacked.entries.length) * 65),
        `Parsing ZIP entry ${i + 1}/${unpacked.entries.length}: ${entry.originalPath}...`
      );
      try {
        const innerRes = await executeLocalIntakeLayers(entry.fileName, entry.bytes, options);
        for (const s of innerRes.document.sheets) {
          mergedSheets.push({
            ...s,
            id: `zip-${i + 1}-${s.id}`,
            name: `${entry.originalPath.split('/').pop() || entry.fileName} — ${s.name}`,
          });
        }
        mergedPreamble.push(...innerRes.document.rawText.split(/\r?\n/).slice(0, 12));
        Object.assign(mergedKv, innerRes.document.sheets[0]?.metadataKv ?? {});
        mergedRaw.push(`=== ZIP Entry: ${entry.originalPath} ===\n${innerRes.document.rawText}`);
        if (innerRes.document.processingLimits) {
          mergedLimits.push(...innerRes.document.processingLimits);
        }
      } catch (innerErr) {
        failedFiles.push(`${entry.originalPath}: ${innerErr instanceof Error ? innerErr.message : 'parse failed'}`);
        mergedWarnings.push(
          `Could not parse "${entry.originalPath}" inside "${fileName}": ${innerErr instanceof Error ? innerErr.message : 'unreadable file'}.`
        );
      }
    }

    if (mergedSheets.length === 0) {
      throw new Error(
        `No readable financial tables were extracted from ZIP archive "${fileName}".`
      );
    }

    const zipDoc = finalizeIntakeDocument({
      identification,
      sheets: mergedSheets,
      preambleLines: mergedPreamble,
      metadataKv: mergedKv,
      rawText: mergedRaw.join('\n\n').slice(0, 160_000),
      pageOrSheetCount: unpacked.entries.length,
      extraWarnings: mergedWarnings,
      processingLimits: mergedLimits,
      failedPagesOrSheets: failedFiles,
      parseLayerUsed: 'Layer 2 (Spreadsheet)',
      onProgress,
    });
    return { document: zipDoc, needsOcr: false, scannedPages: [] };
  }

  throw new Error(
    `Unsupported file format detected for "${fileName}". Upload PDF, Excel (XLS/XLSX/XLSM/XLSB/ODS), CSV/TSV/TXT, DOCX/DOC, ZIP, or PNG/JPG.`
  );
}

// Web Worker message listener (only active inside a DedicatedWorkerGlobalScope)
const workerScope = typeof self !== 'undefined' && typeof window === 'undefined' ? self : null;
if (workerScope) {
  workerScope.onmessage = async (event: MessageEvent<IntakeWorkerRequest>) => {
    const { requestId, fileName, buffer, options } = event.data;
    try {
      const bytes = new Uint8Array(buffer);
      const result = await executeLocalIntakeLayers(fileName, bytes, options, (pct, stage) => {
        const msg: IntakeWorkerResponse = { type: 'progress', requestId, pct, stage };
        workerScope.postMessage(msg);
      });
      const doneMsg: IntakeWorkerResponse = {
        type: 'result',
        requestId,
        document: result.document,
        needsOcr: result.needsOcr,
        scannedPages: result.scannedPages,
      };
      workerScope.postMessage(doneMsg);
    } catch (err) {
      if (err instanceof IntakePasswordRequiredError) {
        const pwMsg: IntakeWorkerResponse = {
          type: 'password_required',
          requestId,
          message: err.message,
          fileType: err.fileType,
          incorrectPassword: err.incorrectPassword,
        };
        workerScope.postMessage(pwMsg);
      } else {
        const errMsg: IntakeWorkerResponse = {
          type: 'error',
          requestId,
          message: err instanceof Error ? err.message : 'Unable to parse file in local worker.',
        };
        workerScope.postMessage(errMsg);
      }
    }
  };
}
