// ============================================================================
// LAYER 3 — PDF WITH A TEXT LAYER (pdfjs-dist, LOCAL BUNDLED WORKER)
// Pure coordinate table reconstruction decoupled from pdfjs-dist so every
// layout (a–f), wrapped line merge, multi-page header/footer/watermark strip,
// multi-column gutter, rotation, RTL, dotted leaders, and key/value metadata
// is deterministically unit-testable in Node and runs in a browser Web Worker.
// ============================================================================

import { resolveIntakeLimits, type ProcessingLimitNotice } from './config';
import { buildSheetDataFromMatrix, finalizeIntakeDocument } from './layer2Tabular';
import {
  classifySectionHeading,
  parseUniversalNumber,
} from './layer6Normalise';
import {
  IntakePasswordRequiredError,
  type FileIdentificationResult,
  type IntakeDocumentResult,
  type IntakeParseOptions,
  type IntakeProgressFn,
  type IntakeSheetData,
  type SheetContentKind,
} from './types';

export interface PdfPositionedItem {
  str: string;
  x: number;
  y: number; // normalized top-to-bottom coordinate (0 at top of page)
  width: number;
  height: number;
  dir?: 'ltr' | 'rtl' | 'ttb';
  angleDeg?: number;
}

export interface PdfExtractedPage {
  pageNumber: number;
  width: number;
  height: number;
  rotation: number;
  items: PdfPositionedItem[];
}

export interface PdfClusteredRow {
  pageNumber: number;
  y: number;
  height: number;
  items: PdfPositionedItem[];
  fullText: string;
  isRtl: boolean;
}

const ARABIC_HEBREW_RE = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F]/;

function isPageNumberOrFooter(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (/^(?:page|p\.?|pg\.?)\s*\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(t)) return true;
  if (/^[-–—]?\s*\d{1,4}\s*[-–—]?$/.test(t)) return true;
  if (/^\d{1,3}\s*\/\s*\d{1,3}$/.test(t)) return true;
  if (/^(?:confidential|draft|watermark|internal\s+use\s+only|do\s+not\s+distribute)$/i.test(t)) return true;
  return false;
}

function isWatermarkItem(item: PdfPositionedItem, medianHeight: number): boolean {
  const text = item.str.trim();
  if (!text) return true;
  const angle = Math.abs(item.angleDeg ?? 0) % 180;
  const isDiagonal = angle > 15 && angle < 165;
  const isHugeWatermark =
    item.height > medianHeight * 2.6 &&
    /(?:draft|confidential|sample|copy|watermark|unaudited|preliminary)/i.test(text);
  return isDiagonal || isHugeWatermark;
}

/**
 * Split a page into left/right vertical columns if a clear multi-column gutter exists.
 */
function splitMultiColumnItems(
  items: PdfPositionedItem[],
  pageWidth: number
): PdfPositionedItem[][] {
  if (items.length < 14 || pageWidth <= 0) return [items];
  const midStart = pageWidth * 0.44;
  const midEnd = pageWidth * 0.56;

  let leftCount = 0;
  let rightCount = 0;
  let crossingCount = 0;

  for (const it of items) {
    const xEnd = it.x + Math.max(it.width, 4);
    if (xEnd <= midStart) leftCount++;
    else if (it.x >= midEnd) rightCount++;
    else crossingCount++;
  }

  // Only treat as true 2-column layout when both halves are well populated, almost nothing crosses the gutter,
  // AND it is NOT a single wide financial table (where right-side numeric cells sit on the same y rows as left-side labels)
  if (leftCount >= 6 && rightCount >= 6 && crossingCount <= Math.max(2, items.length * 0.04)) {
    const mid = pageWidth * 0.5;
    const left = items.filter((it) => it.x + it.width * 0.5 < mid);
    const right = items.filter((it) => it.x + it.width * 0.5 >= mid);

    const rightNumericCount = right.filter((it) => {
      const p = parseUniversalNumber(it.str);
      return p.value !== null && !p.wasZeroPlaceholder;
    }).length;
    const sharedYCount = right.filter((rit) =>
      left.some((lit) => Math.abs(lit.y - rit.y) <= Math.max(4, rit.height * 0.6))
    ).length;

    const isWideFinancialTable =
      rightNumericCount / right.length >= 0.35 && sharedYCount / right.length >= 0.5;

    if (!isWideFinancialTable) {
      return [left, right];
    }
  }
  return [items];
}

/**
 * Cluster text items on a single page (or page column) into horizontal rows
 * using y-tolerance scaled proportionally to the median font height.
 */
export function clusterItemsIntoRows(
  items: PdfPositionedItem[],
  pageNumber: number
): PdfClusteredRow[] {
  if (items.length === 0) return [];

  const heights = items
    .map((i) => i.height)
    .filter((h) => h > 0)
    .sort((a, b) => a - b);
  const medianHeight = heights.length > 0 ? heights[Math.floor(heights.length / 2)] : 10;
  const yTolerance = Math.max(2.2, medianHeight * 0.45);

  const filtered = items.filter((it) => it.str.trim().length > 0 && !isWatermarkItem(it, medianHeight));
  const sorted = [...filtered].sort((a, b) => a.y - b.y || a.x - b.x);

  const rows: PdfClusteredRow[] = [];
  for (const it of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(it.y - last.y) <= yTolerance) {
      last.items.push(it);
      last.height = Math.max(last.height, it.height);
    } else {
      rows.push({
        pageNumber,
        y: it.y,
        height: it.height || medianHeight,
        items: [it],
        fullText: '',
        isRtl: false,
      });
    }
  }

  for (const row of rows) {
    const rtlCount = row.items.filter(
      (i) => i.dir === 'rtl' || ARABIC_HEBREW_RE.test(i.str)
    ).length;
    row.isRtl = rtlCount > row.items.length * 0.5;

    // Sort left-to-right (or right-to-left for RTL text rows)
    row.items.sort((a, b) => (row.isRtl ? b.x - a.x : a.x - b.x));
    row.fullText = row.items.map((i) => i.str.trim()).join(' ').replace(/\s+/g, ' ').trim();
  }

  return rows.filter((r) => r.fullText.length > 0);
}

/**
 * Strip running headers, running footers, and page numbers repeated across >= 2 pages.
 */
function stripRunningHeadersAndFooters(
  pagesRows: PdfClusteredRow[][],
  pageHeights: Map<number, number>
): PdfClusteredRow[] {
  const repeatedTopBottom = new Map<string, number>();

  if (pagesRows.length >= 2) {
    for (const rows of pagesRows) {
      const seenOnPage = new Set<string>();
      for (const r of rows) {
        const pH = pageHeights.get(r.pageNumber) || 800;
        const nearTopOrBottom = r.y <= pH * 0.12 || r.y >= pH * 0.88;
        if (!nearTopOrBottom) continue;
        const norm = r.fullText.replace(/\d+/g, '#').toLowerCase().trim();
        if (norm.length >= 3 && !seenOnPage.has(norm)) {
          seenOnPage.add(norm);
          repeatedTopBottom.set(norm, (repeatedTopBottom.get(norm) ?? 0) + 1);
        }
      }
    }
  }

  const out: PdfClusteredRow[] = [];
  for (const rows of pagesRows) {
    for (const r of rows) {
      if (isPageNumberOrFooter(r.fullText)) continue;
      if (pagesRows.length >= 2) {
        const pH = pageHeights.get(r.pageNumber) || 800;
        const nearTopOrBottom = r.y <= pH * 0.12 || r.y >= pH * 0.88;
        const norm = r.fullText.replace(/\d+/g, '#').toLowerCase().trim();
        if (nearTopOrBottom && (repeatedTopBottom.get(norm) ?? 0) >= Math.max(2, Math.ceil(pagesRows.length * 0.5))) {
          continue;
        }
      }
      out.push(r);
    }
  }

  return out;
}

/**
 * Cluster x-positions across all tabular rows of a section into stable column boundaries,
 * assign cells, merge wrapped two-line labels, and strip repeated page-break headers.
 */
function buildMatrixFromClusteredRows(rows: PdfClusteredRow[]): {
  matrix: string[][];
  metadataKv: Record<string, string>;
  hasDottedLeaders: boolean;
} {
  const metadataKv: Record<string, string> = {};
  let hasDottedLeaders = false;

  // Separate explicit key/value metadata lines (e.g. "Legal Entity Name | Acme Corp" or "Overall Materiality: $150,000")
  const tableRows: PdfClusteredRow[] = [];
  const kvPatterns =
    /^(?:legal\s*entity(?:\s*name)?|entity\s*name|client\s*name|engagement\s*(?:id|ref|reference|partner|manager)|reporting\s*(?:currency|period|framework|date)|fiscal\s*year|period\s*end|accounting\s*framework|overall\s*materiality|performance\s*materiality|clearly\s*trivial|auditor|prepared\s*by|reviewed\s*by|currency|scale|industry)\s*(?:[:|]\s*|\s{2,})(.+)$/i;

  for (const r of rows) {
    const kvMatch = r.fullText.match(kvPatterns);
    if (kvMatch) {
      const sepIdx = r.fullText.search(/[:|]/);
      const key =
        sepIdx >= 0
          ? r.fullText.slice(0, sepIdx).trim()
          : r.items[0]?.str.trim() || 'Metadata';
      const val =
        sepIdx >= 0
          ? r.fullText.slice(sepIdx + 1).trim()
          : r.items.slice(1).map((i) => i.str.trim()).join(' ').trim() || kvMatch[1].trim();
      if (key && val) metadataKv[key] = val;
      continue;
    }

    // Also handle 2-item pipe-separated KV rows where left item is a known metadata label
    if (r.items.length >= 2 && /^(?:legal\s*entity|client|engagement|materiality|currency|period|framework|lender|partner|cfo|ceo)/i.test(r.items[0].str.trim())) {
      const k = r.items[0].str.replace(/[:|]+$/, '').trim();
      const v = r.items.slice(1).map((i) => i.str.replace(/^[|:]+/, '').trim()).filter(Boolean).join(' ');
      if (k && v) {
        metadataKv[k] = v;
        continue;
      }
    }

    tableRows.push(r);
  }

  if (tableRows.length === 0) {
    return { matrix: [], metadataKv, hasDottedLeaders };
  }

  // Check for dotted-leader free-text lines ("Trade receivables ........ 1,234,567")
  const dottedHits = tableRows.filter((r) => /\.{3,}/.test(r.fullText)).length;
  if (dottedHits >= Math.max(2, tableRows.length * 0.35)) {
    hasDottedLeaders = true;
    const matrix: string[][] = [['Description', 'Amount']];
    for (const r of tableRows) {
      const m = r.fullText.match(/^(.+?)\s*\.{3,}\s*(.+)$/);
      if (m) {
        matrix.push([m[1].trim(), m[2].trim()]);
      } else {
        const trailingNum = r.fullText.match(/^(.+?)\s+([(]?[-$€£¥₹]?\s*[\d,.'’\u00A0]+(?:[.,]\d{1,2})?\)?(?:\s*(?:Dr|Cr))?)$/i);
        if (trailingNum) {
          matrix.push([trailingNum[1].trim(), trailingNum[2].trim()]);
        }
      }
    }
    return { matrix, metadataKv, hasDottedLeaders };
  }

  // Cluster x-positions into columns across the section
  // Merge adjacent items within the same row that are closer than 1.2 * font height into single cell tokens first
  interface RowCellToken {
    x: number;
    xEnd: number;
    text: string;
    isNumeric: boolean;
  }

  const tokenizedRows: { row: PdfClusteredRow; tokens: RowCellToken[] }[] = tableRows.map((r) => {
    const tokens: RowCellToken[] = [];
    const ordered = [...r.items].sort((a, b) => a.x - b.x);
    const gapThreshold = Math.max(8, r.height * 1.15);

    for (const it of ordered) {
      const clean = it.str.replace(/\|/g, ' ').trim();
      if (!clean) continue;
      const last = tokens[tokens.length - 1];
      const itEnd = it.x + Math.max(it.width, clean.length * (r.height * 0.45));
      if (last && it.x - last.xEnd <= gapThreshold) {
        last.text = `${last.text} ${clean}`.trim();
        last.xEnd = Math.max(last.xEnd, itEnd);
        const p = parseUniversalNumber(last.text);
        last.isNumeric = p.value !== null && !p.wasZeroPlaceholder;
      } else {
        const p = parseUniversalNumber(clean);
        tokens.push({
          x: it.x,
          xEnd: itEnd,
          text: clean,
          isNumeric: p.value !== null && !p.wasZeroPlaceholder,
        });
      }
    }
    return { row: r, tokens };
  });

  // Build column x-intervals from multi-token rows using bounding-box overlap
  // (keeps left-aligned headers and right-aligned numbers in the exact same column bucket across LTR & RTL)
  interface ColInterval {
    minX: number;
    maxX: number;
  }
  const rawIntervals: ColInterval[] = [];
  for (const tr of tokenizedRows) {
    if (tr.tokens.length < 2) continue;
    for (const tok of tr.tokens) {
      rawIntervals.push({ minX: tok.x, maxX: Math.max(tok.xEnd, tok.x + 8) });
    }
  }
  rawIntervals.sort((a, b) => a.minX - b.minX);

  const colIntervals: ColInterval[] = [];
  const xOverlapMargin = 10;
  for (const iv of rawIntervals) {
    const last = colIntervals[colIntervals.length - 1];
    if (last && iv.minX <= last.maxX + xOverlapMargin) {
      last.maxX = Math.max(last.maxX, iv.maxX);
    } else {
      colIntervals.push({ minX: iv.minX, maxX: iv.maxX });
    }
  }

  // If column intervals collapse to <= 1, fall back to token-index placement
  const numCols = Math.max(
    colIntervals.length,
    tokenizedRows.reduce((m, tr) => Math.max(m, tr.tokens.length), 0)
  );
  if (numCols === 0) return { matrix: [], metadataKv, hasDottedLeaders };

  const matrix: string[][] = [];
  let firstHeaderSig = '';

  for (let i = 0; i < tokenizedRows.length; i++) {
    const { row, tokens } = tokenizedRows[i];
    if (tokens.length === 0) continue;

    // Handle single-token continuation line (wrapped label spanning 2 lines):
    // If previous row exists, current row has 1 non-numeric token and no numeric tokens,
    // and previous row is on the same page within 2.5 * height, append to previous row's label column
    if (
      tokens.length === 1 &&
      !tokens[0].isNumeric &&
      matrix.length > 0 &&
      i > 0 &&
      tokenizedRows[i - 1].row.pageNumber === row.pageNumber &&
      Math.abs(row.y - tokenizedRows[i - 1].row.y) <= row.height * 2.5
    ) {
      const prevCells = matrix[matrix.length - 1];
      const prevHasNums = prevCells.some((c) => parseUniversalNumber(c).value !== null);
      if (prevHasNums) {
        let targetCol = 0;
        for (let c = 0; c < prevCells.length; c++) {
          if (prevCells[c] && parseUniversalNumber(prevCells[c]).value === null) {
            if (prevCells[c].length >= prevCells[targetCol].length) targetCol = c;
          }
        }
        prevCells[targetCol] = `${prevCells[targetCol]} ${tokens[0].text}`.trim();
        continue;
      }
    }

    const rowArr = Array<string>(colIntervals.length >= 2 ? colIntervals.length : numCols).fill('');
    if (colIntervals.length >= 2) {
      for (const tok of tokens) {
        const tokMid = (tok.x + tok.xEnd) / 2;
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let c = 0; c < colIntervals.length; c++) {
          const iv = colIntervals[c];
          // Prefer exact horizontal overlap; otherwise nearest interval center
          const overlap = Math.min(tok.xEnd, iv.maxX) - Math.max(tok.x, iv.minX);
          const dist =
            overlap >= 0
              ? -overlap
              : Math.abs((iv.minX + iv.maxX) / 2 - tokMid);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = c;
          }
        }
        rowArr[bestIdx] = rowArr[bestIdx] ? `${rowArr[bestIdx]} ${tok.text}` : tok.text;
      }
    } else {
      tokens.forEach((tok, idx) => {
        rowArr[idx] = tok.text;
      });
    }

    // Deduplicate repeated table header rows across page breaks
    const sig = rowArr.map((c) => c.toLowerCase().trim()).join('|');
    const isHeaderLike =
      rowArr.filter((c) => c.trim().length > 0).length >= 2 &&
      rowArr.every((c) => !c || parseUniversalNumber(c).value === null);

    if (isHeaderLike) {
      if (!firstHeaderSig) {
        firstHeaderSig = sig;
      } else if (sig === firstHeaderSig) {
        // Repeated header on subsequent page -> skip
        continue;
      }
    }

    matrix.push(rowArr);
  }

  // Drop columns that ended up 100% empty
  if (matrix.length > 0) {
    const colLen = matrix[0].length;
    const nonEmptyCols: number[] = [];
    for (let c = 0; c < colLen; c++) {
      if (matrix.some((r) => (r[c] ?? '').trim() !== '')) nonEmptyCols.push(c);
    }
    const compact = matrix.map((r) => nonEmptyCols.map((c) => r[c] ?? ''));
    return { matrix: compact, metadataKv, hasDottedLeaders };
  }

  return { matrix, metadataKv, hasDottedLeaders };
}

/**
 * Pure, unit-testable Layer 3 reconstruction engine over extracted PDF pages.
 * Detects scanned pages (no usable text layer), strips running headers/footers/watermarks,
 * splits sections by heading, and reconstructs structured tables & metadata.
 */
export function reconstructPdfPages(
  pages: PdfExtractedPage[],
  identification: FileIdentificationResult,
  options: IntakeParseOptions = {},
  onProgress?: IntakeProgressFn,
  extraMeta?: {
    totalPdfPages?: number;
    processingLimits?: ProcessingLimitNotice[];
    failedPagesOrSheets?: string[];
  }
): {
  document: IntakeDocumentResult;
  scannedPages: number[];
} {
  if (pages.length === 0) {
    throw new Error(`PDF "${identification.fileName}" has 0 pages and cannot be parsed.`);
  }

  const scannedPages: number[] = [];
  const pagesRows: PdfClusteredRow[][] = [];
  const pageHeights = new Map<number, number>();

  for (const p of pages) {
    pageHeights.set(p.pageNumber, p.height || 800);
    const totalChars = p.items.reduce((sum, it) => sum + it.str.trim().length, 0);
    if (totalChars < 15) {
      scannedPages.push(p.pageNumber);
      pagesRows.push([]);
      continue;
    }

    // Handle multi-column layouts by splitting if a clean center gutter exists
    const colGroups = splitMultiColumnItems(p.items, p.width);
    const pageClustered: PdfClusteredRow[] = [];
    for (const grp of colGroups) {
      pageClustered.push(...clusterItemsIntoRows(grp, p.pageNumber));
    }
    pagesRows.push(pageClustered);
  }

  const allCleanRows = stripRunningHeadersAndFooters(pagesRows, pageHeights);
  const rawText = allCleanRows.map((r) => r.fullText).join('\n');

  // Segment rows into sections whenever a recognizable section heading appears on its own line
  interface PdfSectionBucket {
    title: string;
    kind: SheetContentKind;
    rows: PdfClusteredRow[];
    startPage: number;
  }

  const sections: PdfSectionBucket[] = [];
  let current: PdfSectionBucket = {
    title: 'Page 1 — Financial Schedule',
    kind: 'other',
    rows: [],
    startPage: 1,
  };

  for (const r of allCleanRows) {
    const hasNumbers = r.items.some((it) => {
      const trimmed = it.str.trim();
      if (!trimmed) return false;
      const p = parseUniversalNumber(trimmed);
      if (p.value === null) return false;
      // Any decimal/currency/non-zero value, or explicit numeric zero ("0.00") in a multi-column row, is tabular data
      if (!p.wasZeroPlaceholder && Math.abs(p.value) > 0) return true;
      return r.items.length >= 3 && /^[-(]?[\d.,]+\)?$/.test(trimmed);
    });
    const headingKind = !hasNumbers && r.fullText.length <= 100 ? classifySectionHeading(r.fullText) : 'other';

    if (headingKind !== 'other' && headingKind !== current.kind) {
      if (current.rows.length > 0) sections.push(current);
      current = {
        title: r.fullText.slice(0, 64),
        kind: headingKind,
        rows: [],
        startPage: r.pageNumber,
      };
      continue;
    }
    current.rows.push(r);
  }
  if (current.rows.length > 0) sections.push(current);

  const sheets: IntakeSheetData[] = [];
  const mergedKv: Record<string, string> = {};
  const preambleLines = allCleanRows.slice(0, 30).map((r) => r.fullText);

  sections.forEach((sec, idx) => {
    const { matrix, metadataKv, hasDottedLeaders } = buildMatrixFromClusteredRows(sec.rows);
    Object.assign(mergedKv, metadataKv);
    if (matrix.length === 0) return;

    const sheet = buildSheetDataFromMatrix({
      id: `pdf-sec-${idx + 1}`,
      fileName: identification.fileName,
      sheetName: sec.title || `Section ${idx + 1} (p.${sec.startPage})`,
      matrix,
      headerRowOverride: idx === 0 ? options.headerRowOverride : undefined,
      baseConfidence: 0.94,
    });
    if (sec.kind !== 'other') sheet.contentKind = sec.kind;
    if (hasDottedLeaders) sheet.layout = 'dotted_leader_free_text';
    sheet.metadataKv = { ...sheet.metadataKv, ...metadataKv };

    if (sheet.rows.length > 0 || sheet.subtotalRows.length > 0 || Object.keys(sheet.metadataKv).length > 0) {
      sheets.push(sheet);
    }
  });

  const extraWarnings: string[] = [];
  if (scannedPages.length > 0) {
    extraWarnings.push(
      `${scannedPages.length} of ${pages.length} page(s) have no text layer (page(s) ${scannedPages.join(', ')}) — local OCR recommended.`
    );
  }

  const document = finalizeIntakeDocument({
    identification,
    sheets,
    preambleLines,
    metadataKv: mergedKv,
    rawText: rawText.slice(0, 160_000),
    pageOrSheetCount: extraMeta?.totalPdfPages ?? pages.length,
    scannedPages,
    extraWarnings,
    processingLimits: extraMeta?.processingLimits,
    failedPagesOrSheets: extraMeta?.failedPagesOrSheets,
    parseLayerUsed: 'Layer 3 (PDF Text Layer)',
    onProgress,
  });

  return { document, scannedPages };
}

/**
 * Browser/Worker entry point: opens a PDF via pdfjs-dist using the locally
 * bundled worker (zero CDN, CSP-safe), extracts positioned text items across
 * all pages (respecting page rotation), and runs `reconstructPdfPages`.
 */
export async function extractPdfWithTextLayer(
  bytes: Uint8Array,
  identification: FileIdentificationResult,
  options: IntakeParseOptions = {},
  onProgress?: IntakeProgressFn
): Promise<{
  document: IntakeDocumentResult;
  scannedPages: number[];
}> {
  onProgress?.(12, 'Loading local PDF engine (CSP-safe worker)...');

  // Dynamic import keeps Node unit tests clean and allows Vite to bundle the worker locally
  const pdfjs = await import('pdfjs-dist');
  try {
    const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    if (workerModule?.default) {
      pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
    }
  } catch {
    // Fallback when running inside non-Vite test environments
  }

  let loadingTask: ReturnType<typeof pdfjs.getDocument>;
  let pdfDoc: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>;
  try {
    loadingTask = pdfjs.getDocument({
      data: bytes.slice(), // copy so worker transfer doesn't detach caller's buffer
      password: options.password,
      useSystemFonts: true,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err: unknown) {
    const e = err as { name?: string; code?: number; message?: string };
    if (e?.name === 'PasswordException' || /password/i.test(String(e?.message || ''))) {
      const incorrect = e?.code === 2 || Boolean(options.password);
      throw new IntakePasswordRequiredError(
        incorrect
          ? `Incorrect password for PDF "${identification.fileName}". Please try again.`
          : `PDF "${identification.fileName}" is password-protected. Enter the password to unlock locally (it is never stored).`,
        'pdf',
        incorrect
      );
    }
    throw new Error(`Could not open PDF "${identification.fileName}": ${e?.message || 'file may be corrupted'}.`);
  }

  const limits = resolveIntakeLimits(options.limits);
  const numPages = pdfDoc.numPages;
  if (numPages === 0) {
    await loadingTask.destroy();
    throw new Error(`PDF "${identification.fileName}" contains 0 pages.`);
  }

  const processingLimits: ProcessingLimitNotice[] = [];
  const failedPagesOrSheets: string[] = [];
  const pagesToRead = Math.min(numPages, limits.maxPdfPages);
  if (numPages > pagesToRead) {
    processingLimits.push({
      dimension: 'pdf_pages',
      scope: identification.fileName,
      processedCount: pagesToRead,
      totalCount: numPages,
      remainingCount: numPages - pagesToRead,
      limitValue: limits.maxPdfPages,
      message: `PDF "${identification.fileName}" has ${numPages} pages; processed first ${pagesToRead} pages (limit ${limits.maxPdfPages}). ${numPages - pagesToRead} page(s) remain unprocessed — split the PDF to process remaining pages.`,
    });
  }

  const extractedPages: PdfExtractedPage[] = [];
  for (let p = 1; p <= pagesToRead; p++) {
    onProgress?.(
      18 + Math.round((p / pagesToRead) * 62),
      `Extracting PDF text coordinates (page ${p}/${pagesToRead})...`
    );
    try {
      const page = await pdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 1.0 });
      const textContent = await page.getTextContent();

      const items: PdfPositionedItem[] = [];
      for (const rawItem of textContent.items) {
        if (!('str' in rawItem) || !rawItem.str) continue;
        const tx = rawItem.transform; // [a, b, c, d, e, f]
        const [vx, vy] = viewport.convertToViewportPoint(tx[4], tx[5]);
        const angleRad = Math.atan2(tx[1], tx[0]);
        const angleDeg = (angleRad * 180) / Math.PI;
        const fontHeight = Math.hypot(tx[2], tx[3]) || rawItem.height || 10;

        items.push({
          str: rawItem.str,
          x: vx,
          y: vy,
          width: rawItem.width || rawItem.str.length * fontHeight * 0.5,
          height: fontHeight,
          dir: rawItem.dir === 'rtl' ? 'rtl' : 'ltr',
          angleDeg,
        });
      }

      extractedPages.push({
        pageNumber: p,
        width: viewport.width,
        height: viewport.height,
        rotation: viewport.rotation,
        items,
      });
    } catch (pageErr) {
      failedPagesOrSheets.push(
        `Page ${p}: ${pageErr instanceof Error ? pageErr.message : 'unreadable PDF page stream'}`
      );
      extractedPages.push({
        pageNumber: p,
        width: 612,
        height: 792,
        rotation: 0,
        items: [],
      });
    }
  }

  await loadingTask.destroy();
  onProgress?.(85, 'Reconstructing PDF tables, columns & sections...');
  return reconstructPdfPages(extractedPages, identification, options, onProgress, {
    totalPdfPages: numPages,
    processingLimits,
    failedPagesOrSheets,
  });
}
