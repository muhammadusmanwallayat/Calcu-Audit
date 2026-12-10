// ============================================================================
// LAYER 4 — LOCAL BROWSER OCR (tesseract.js) FOR SCANNED PDFs & PNG/JPG PHOTOS
// Lazy-loads tesseract.js ONLY when scanned pages or images are encountered.
// - Supports English + user-selected language packs (ara, spa, fra, deu, urd...)
// - Streams live progress
// - Assigns lower OCR confidence scores & flags unreadable cells (NEVER guesses!)
// - Runs digit-level TB & subtotal sanity checks
// - Forces mandatory human review in Layer 7 before calculating
// ============================================================================

import { resolveIntakeLimits, type ProcessingLimitNotice } from './config';
import { buildSheetDataFromMatrix, finalizeIntakeDocument } from './layer2Tabular';
import { parseUniversalNumber } from './layer6Normalise';
import type {
  FileIdentificationResult,
  IntakeDocumentResult,
  IntakeParseOptions,
  IntakeProgressFn,
  IntakeSheetData,
} from './types';

export const OCR_LANGUAGE_PACKS: { code: string; label: string }[] = [
  { code: 'eng', label: 'English (eng)' },
  { code: 'ara', label: 'Arabic (ara)' },
  { code: 'spa', label: 'Spanish (spa)' },
  { code: 'fra', label: 'French (fra)' },
  { code: 'deu', label: 'German (deu)' },
  { code: 'urd', label: 'Urdu (urd)' },
];

export interface OcrLineToken {
  text: string;
  confidence: number; // 0..100 from Tesseract
}

/**
 * Pure, unit-testable conversion of OCR line output into normalized table rows.
 * Never guesses unreadable numeric tokens (like "1,2?4.00" or "O0,000"): leaves
 * unreadable cells empty (null) and records them in `unreadableCols`.
 */
export function buildOcrSheetFromLines(params: {
  id: string;
  fileName: string;
  pageLabel: string;
  lines: OcrLineToken[];
}): IntakeSheetData {
  const rawMatrix: string[][] = [];
  const lineConfidences: number[] = [];

  for (const line of params.lines) {
    const t = line.text.trim();
    if (!t) continue;

    // Split on 2+ spaces, tabs, pipes, or dotted leaders
    const dotMatch = t.match(/^(.+?)\s*\.{3,}\s*(.+)$/);
    let cols: string[];
    if (dotMatch) {
      cols = [dotMatch[1].trim(), dotMatch[2].trim()];
    } else if (t.includes('|')) {
      cols = t.split('|').map((s) => s.trim()).filter(Boolean);
    } else if (/\s{2,}|\t/.test(t)) {
      cols = t.split(/\s{2,}|\t+/).map((s) => s.trim()).filter(Boolean);
    } else {
      // Split trailing numeric-like token from description
      const m = t.match(/^(.+?)\s+([(]?[-$€£¥₹]?\s*[0-9?OIl,.'’]+(?:[.,][0-9?]{1,2})?\)?)$/);
      cols = m ? [m[1].trim(), m[2].trim()] : [t];
    }
    rawMatrix.push(cols);
    lineConfidences.push(line.confidence);
  }

  const maxCols = rawMatrix.reduce((m, r) => Math.max(m, r.length), 0);
  const padded = rawMatrix.map((r) => {
    const copy = [...r];
    while (copy.length < maxCols) copy.push('');
    return copy;
  });

  const avgOcrConf =
    lineConfidences.length > 0
      ? Math.max(0.35, Math.min(0.84, (lineConfidences.reduce((a, b) => a + b, 0) / lineConfidences.length / 100) * 0.85))
      : 0.5;

  const sheet = buildSheetDataFromMatrix({
    id: params.id,
    fileName: params.fileName,
    sheetName: params.pageLabel,
    matrix: padded,
    ocrDerived: true,
    baseConfidence: Number(avgOcrConf.toFixed(2)),
  });

  // Never guess unreadable numbers: flag any amount column token with garbled chars (? / mixed digits+letters) as null
  const amountCols = Object.entries(sheet.columnMapping)
    .filter(([, role]) => role === 'debit' || role === 'credit' || role === 'signed_balance' || role === 'prior_balance')
    .map(([col]) => col);

  let unreadableCount = 0;
  for (const row of [...sheet.rows, ...sheet.subtotalRows]) {
    row.isOcrDerived = true;
    const unreadableCols: string[] = [];
    for (const col of amountCols) {
      const raw = (row.rawCells[col] ?? '').trim();
      if (!raw) continue;
      const parsed = parseUniversalNumber(raw);
      // If OCR produced garbled digits (e.g. "12,3?0.00", "1O0,000") that fail strict numeric parse:
      if (parsed.value === null) {
        row.cells[col] = null; // Leave strictly empty — never guess!
        unreadableCols.push(col);
        unreadableCount++;
      }
    }
    if (unreadableCols.length > 0) {
      row.unreadableCols = unreadableCols;
      row.confidence = Math.min(row.confidence, 0.45);
    }
  }

  sheet.ocrDerived = true;
  sheet.warnings.push(
    'OCR-derived data (lower confidence): review every figure and confirm TB balance / subtotal checks before calculating.'
  );
  if (unreadableCount > 0) {
    sheet.warnings.push(
      `${unreadableCount} unreadable OCR numeric cell(s) were left empty and flagged — enter verified amounts from the source image.`
    );
  }

  return sheet;
}

/**
 * Render a scanned PDF page to an HTMLCanvasElement at 2x resolution for Tesseract OCR.
 */
async function renderPdfPageToBlob(bytes: Uint8Array, pageNumber: number, password?: string): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('Canvas rendering for scanned PDF OCR requires a browser environment.');
  }
  const pdfjs = await import('pdfjs-dist');
  try {
    const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    if (workerModule?.default) {
      pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
    }
  } catch {
    // ignore in non-Vite context
  }

  const loadingTask = pdfjs.getDocument({ data: bytes.slice(), password });
  const pdfDoc = await loadingTask.promise;
  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 2.0 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    await loadingTask.destroy();
    throw new Error('Could not initialize 2D canvas context for OCR.');
  }
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  await loadingTask.destroy();

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error(`Failed to render PDF page ${pageNumber} to image for OCR.`));
    }, 'image/png');
  });
}

/**
 * Run lazy-loaded local browser OCR via tesseract.js on an image Blob or scanned PDF pages.
 */
export async function runLocalBrowserOcr(params: {
  bytes: Uint8Array;
  identification: FileIdentificationResult;
  scannedPages?: number[];
  options?: IntakeParseOptions;
  onProgress?: IntakeProgressFn;
}): Promise<IntakeDocumentResult> {
  const { bytes, identification, scannedPages, options, onProgress } = params;
  const langs = (options?.ocrLanguages && options.ocrLanguages.length > 0 ? options.ocrLanguages : ['eng']).join('+');

  onProgress?.(10, `Lazy-loading local OCR engine (${langs})...`);
  const Tesseract = await import('tesseract.js');

  const worker = await Tesseract.createWorker(langs, 1, {
    logger: (m: { status?: string; progress?: number }) => {
      if (typeof m.progress === 'number') {
        onProgress?.(
          15 + Math.round(m.progress * 70),
          `Local OCR (${langs}): ${m.status || 'recognizing text'} (${Math.round(m.progress * 100)}%)...`
        );
      }
    },
  });

  const limits = resolveIntakeLimits(options?.limits);
  const sheets: IntakeSheetData[] = [];
  const rawChunks: string[] = [];
  const processingLimits: ProcessingLimitNotice[] = [];

  try {
    if (identification.detectedType === 'png' || identification.detectedType === 'jpg') {
      const mime = identification.detectedType === 'png' ? 'image/png' : 'image/jpeg';
      const blob = new Blob([bytes.slice()], { type: mime });
      const result = await worker.recognize(blob);
      const text = result.data.text || '';
      const conf = result.data.confidence ?? 70;
      const lines: OcrLineToken[] = text
        .split(/\r?\n/)
        .map((l) => ({ text: l.trim(), confidence: conf }))
        .filter((l) => l.text.length > 0);
      rawChunks.push(text);
      sheets.push(
        buildOcrSheetFromLines({
          id: 'ocr-img-1',
          fileName: identification.fileName,
          pageLabel: 'Image OCR',
          lines,
        })
      );
    } else if (identification.detectedType === 'pdf' && scannedPages && scannedPages.length > 0) {
      const targetPages = scannedPages.slice(0, limits.ocrMaxPages);
      if (scannedPages.length > targetPages.length) {
        processingLimits.push({
          dimension: 'ocr_pages',
          scope: identification.fileName,
          processedCount: targetPages.length,
          totalCount: scannedPages.length,
          remainingCount: scannedPages.length - targetPages.length,
          limitValue: limits.ocrMaxPages,
          message: `Scanned PDF "${identification.fileName}" has ${scannedPages.length} scanned pages; ran local OCR on first ${targetPages.length} pages (OCR limit ${limits.ocrMaxPages}). ${scannedPages.length - targetPages.length} scanned page(s) remain unprocessed.`,
        });
      }
      for (let i = 0; i < targetPages.length; i++) {
        const pageNum = targetPages[i];
        onProgress?.(
          20 + Math.round(((i + 0.5) / targetPages.length) * 65),
          `Running local OCR on scanned PDF page ${pageNum} (${i + 1}/${targetPages.length})...`
        );
        const pageBlob = await renderPdfPageToBlob(bytes, pageNum, options?.password);
        const result = await worker.recognize(pageBlob);
        const text = result.data.text || '';
        const conf = result.data.confidence ?? 68;
        const lines: OcrLineToken[] = text
          .split(/\r?\n/)
          .map((l) => ({ text: l.trim(), confidence: conf }))
          .filter((l) => l.text.length > 0);
        rawChunks.push(`=== Page ${pageNum} (OCR) ===\n${text}`);
        sheets.push(
          buildOcrSheetFromLines({
            id: `ocr-pdf-p${pageNum}`,
            fileName: identification.fileName,
            pageLabel: `Page ${pageNum} (OCR)`,
            lines,
          })
        );
      }
    }
  } finally {
    await worker.terminate();
  }

  return finalizeIntakeDocument({
    identification,
    sheets,
    preambleLines: rawChunks.join('\n').split(/\r?\n/).slice(0, 25),
    metadataKv: {},
    rawText: rawChunks.join('\n\n').slice(0, 160_000),
    pageOrSheetCount: sheets.length || 1,
    scannedPages,
    ocrUsed: true,
    processingLimits,
    extraWarnings: [
      'Mandatory OCR review required: inspect every OCR-extracted row, digit sanity check, and TB balance before clicking Apply & Calculate.',
    ],
    parseLayerUsed: 'Layer 4 (Local OCR)',
    onProgress,
  });
}
