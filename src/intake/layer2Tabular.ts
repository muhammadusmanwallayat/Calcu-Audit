// ============================================================================
// LAYER 2 — SPREADSHEETS (XLS, XLSX, XLSM, XLSB, ODS) & DELIMITED TEXT
// SheetJS + PapaParse local-first engine:
// - Reads ALL sheets including hidden ones (flags hidden)
// - Auto-classifies sheet content (TB, P&L, BS, AJE, JE, Bank Recon, ECL, etc.)
// - Uses cached formula values; flags formula cells missing cached values
// - Unmerges merged cells & fills across/down for spanning headers/labels
// - Includes hidden rows/cols by default & flags them (user can exclude)
// - Auto-detects header row (even below titles/logos/blank rows) & multi-row headers
// - Converts Excel serial dates cleanly
// - Auto-detects text encoding (UTF-8/BOM/UTF-16/Windows-1252/ISO-8859-1) &
//   delimiter (, ; \t |), handles quoted newlines, ragged rows & junk preambles
// ============================================================================

import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import { resolveIntakeLimits, type ProcessingLimitNotice } from './config';
import { decodeBytesWithEncoding, detectTextEncoding } from './layer1Identify';
import { validateIntakeDocument } from './layer6Validation';
import {
  buildSubtotalCrossChecks,
  classifySectionHeading,
  detectSignConventionWithTbTest,
  detectTableLayout,
  excelSerialToIsoDate,
  extractMetadataFromLines,
  flagDuplicateRows,
  inferColumnRoles,
  isSubtotalOrTotalRow,
  parseUniversalNumber,
  stripFootnoteMarkers,
} from './layer6Normalise';
import {
  IntakePasswordRequiredError,
  type ColumnSemanticRole,
  type DelimiterOption,
  type FileIdentificationResult,
  type IntakeDocumentResult,
  type IntakeParseOptions,
  type IntakeProgressFn,
  type IntakeRow,
  type IntakeSheetData,
  type SheetContentKind,
  type TextEncodingOption,
} from './types';

function isDateFormatString(fmt: unknown): boolean {
  if (typeof fmt !== 'string') return false;
  const cleaned = fmt.replace(/"[^"]*"/g, '').toLowerCase();
  return /(?:yyyy|yy|mm|dd|d-mmm|mmm-yy)/.test(cleaned) && !/[#0]\.0/.test(cleaned);
}

/**
 * Automatically detect the header row index (0-indexed) in a 2D matrix:
 * finds the first row with >=2 text cells followed by numeric data rows.
 */
export function detectHeaderRowIndex(matrix: string[][]): {
  headerRowIndex: number;
  parentHeaderRowIndex: number | null;
} {
  const maxScan = Math.min(matrix.length, 40);

  const rowStats = (row: string[]) => {
    let textCells = 0;
    let numericCells = 0;
    let nonEmpty = 0;
    for (const raw of row) {
      const s = (raw ?? '').trim();
      if (!s) continue;
      nonEmpty++;
      const p = parseUniversalNumber(s);
      if (p.value !== null && !p.wasZeroPlaceholder) {
        numericCells++;
      } else {
        textCells++;
      }
    }
    return { textCells, numericCells, nonEmpty };
  };

  for (let r = 0; r < maxScan; r++) {
    const st = rowStats(matrix[r]);
    if (st.textCells < 2) continue;

    // If the immediately following row is a richer text-only header row (e.g. "Account Code | Account Name | Debit | Credit"
    // directly beneath a merged group banner like "FY2025 | FY2025"), defer to the sub-header row so this row becomes parentHeaderRowIndex
    if (r + 1 < maxScan) {
      const nextSt = rowStats(matrix[r + 1]);
      if (nextSt.textCells >= st.textCells && nextSt.numericCells === 0 && nextSt.textCells >= 2) {
        continue;
      }
    }

    // Check if subsequent 1..5 non-empty rows contain numeric values
    let numericFollowRows = 0;
    let checked = 0;
    for (let k = r + 1; k < Math.min(matrix.length, r + 8) && checked < 5; k++) {
      const nst = rowStats(matrix[k]);
      if (nst.nonEmpty === 0) continue;
      checked++;
      if (nst.numericCells >= 1) numericFollowRows++;
    }
    if (numericFollowRows >= 1) {
      // Check if the row directly above is a group/multi-row header (e.g. "FY2025" spanning Debit/Credit)
      let parentHeaderRowIndex: number | null = null;
      if (r > 0) {
        const prev = rowStats(matrix[r - 1]);
        const prevText = matrix[r - 1].join(' ').trim();
        const isMetadataPreambleLine =
          prev.nonEmpty === 1 &&
          /^(?:entity|legal\s*entity|client|company|period|fiscal|currency|framework|prepared|date|report)\b[^:]*:/i.test(prevText);
        const looksLikeGroupHeader =
          !isMetadataPreambleLine &&
          prev.nonEmpty >= 1 &&
          prev.nonEmpty <= st.nonEmpty &&
          prev.numericCells === 0 &&
          /(?:fy\s*20\d\d|20\d\d|unadjusted|adjusted|prior|current|closing|opening|budget|actual|debit|credit)/i.test(prevText);
        if (looksLikeGroupHeader) {
          parentHeaderRowIndex = r - 1;
        }
      }
      return { headerRowIndex: r, parentHeaderRowIndex };
    }
  }

  // Fallback: first row with >=2 non-empty cells
  for (let r = 0; r < maxScan; r++) {
    const st = rowStats(matrix[r]);
    if (st.nonEmpty >= 2) return { headerRowIndex: r, parentHeaderRowIndex: null };
  }
  return { headerRowIndex: 0, parentHeaderRowIndex: null };
}

/**
 * Deduplicate and combine optional multi-row header labels cleanly.
 */
function buildCombinedHeaders(
  headerRow: string[],
  parentRow: string[] | null,
  colCount: number
): string[] {
  const seen = new Map<string, number>();
  const headers: string[] = [];

  for (let c = 0; c < colCount; c++) {
    const base = (headerRow[c] ?? '').replace(/\s+/g, ' ').trim();
    const parent = parentRow ? (parentRow[c] ?? '').replace(/\s+/g, ' ').trim() : '';
    let label = '';
    if (parent && base && parent.toLowerCase() !== base.toLowerCase()) {
      label = `${parent} — ${base}`;
    } else {
      label = base || parent || `Column ${c + 1}`;
    }

    const key = label.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    headers.push(count === 0 ? label : `${label} (${count + 1})`);
  }

  return headers;
}

/**
 * Extract key-value pairs from preamble lines above the header row (e.g. "Entity: X", "Currency | EUR").
 */
export function extractPreambleKv(preambleRows: string[][]): Record<string, string> {
  const kv: Record<string, string> = {};
  for (const row of preambleRows) {
    const nonEmpty = row.map((c) => (c ?? '').trim()).filter(Boolean);
    if (nonEmpty.length === 2 && nonEmpty[0].length <= 60 && nonEmpty[1].length <= 120) {
      const k = nonEmpty[0].replace(/:$/, '').trim();
      const v = nonEmpty[1].trim();
      if (k && v && !/^\d[\d,.\s]*$/.test(k)) {
        kv[k] = v;
      }
    } else if (nonEmpty.length === 1 && nonEmpty[0].includes(':')) {
      const idx = nonEmpty[0].indexOf(':');
      const k = nonEmpty[0].slice(0, idx).trim();
      const v = nonEmpty[0].slice(idx + 1).trim();
      if (k.length >= 2 && k.length <= 50 && v.length >= 1 && v.length <= 120) {
        kv[k] = v;
      }
    }
  }
  return kv;
}

/**
 * Build an IntakeSheetData structure from a normalized 2D string grid + per-cell annotations.
 */
export function buildSheetDataFromMatrix(params: {
  id: string;
  fileName: string;
  sheetName: string;
  matrix: string[][];
  hidden?: boolean;
  hiddenRowIndices?: Set<number>;
  hiddenColIndices?: Set<number>;
  formulaMissingCacheMap?: Map<string, boolean>; // `${r}:${c}` -> true
  headerRowOverride?: number;
  excludeHiddenRows?: boolean;
  excludeHiddenCols?: boolean;
  ocrDerived?: boolean;
  aiExtracted?: boolean;
  baseConfidence?: number;
}): IntakeSheetData {
  const warnings: string[] = [];
  const hiddenRowIndices = params.hiddenRowIndices ?? new Set<number>();
  const hiddenColIndices = params.hiddenColIndices ?? new Set<number>();
  const formulaMissingCacheMap = params.formulaMissingCacheMap ?? new Map<string, boolean>();

  // Filter out hidden columns if user opted to exclude them
  const maxCols = params.matrix.reduce((m, r) => Math.max(m, r.length), 0);
  const keptColIndices: number[] = [];
  let hiddenColCount = 0;
  for (let c = 0; c < maxCols; c++) {
    const isHidden = hiddenColIndices.has(c);
    if (isHidden) hiddenColCount++;
    if (isHidden && params.excludeHiddenCols) continue;
    keptColIndices.push(c);
  }

  const trimmedMatrix = params.matrix.map((row) => keptColIndices.map((c) => row[c] ?? ''));

  const autoHeader = detectHeaderRowIndex(trimmedMatrix);
  const headerRowIndex =
    params.headerRowOverride !== undefined &&
    params.headerRowOverride >= 0 &&
    params.headerRowOverride < trimmedMatrix.length
      ? params.headerRowOverride
      : autoHeader.headerRowIndex;
  const parentHeaderRowIndex =
    params.headerRowOverride !== undefined ? null : autoHeader.parentHeaderRowIndex;

  const preambleRows = trimmedMatrix.slice(0, parentHeaderRowIndex ?? headerRowIndex);
  const metadataKv = extractPreambleKv(preambleRows);

  const headerRow = trimmedMatrix[headerRowIndex] ?? [];
  const parentRow = parentHeaderRowIndex !== null ? trimmedMatrix[parentHeaderRowIndex] : null;

  // If no explicit override was provided and the auto-detected "header row" itself contains numeric values
  // (e.g. headerless dotted-leader statement starting directly with "Revenue .... 1,250,000"),
  // synthesize clean headers and start reading data at headerRowIndex instead of swallowing the first data row!
  const headerHasNumericCell =
    params.headerRowOverride === undefined &&
    headerRow.some((cell) => {
      const p = parseUniversalNumber(cell);
      return p.value !== null && !p.wasZeroPlaceholder;
    });

  const headers = headerHasNumericCell
    ? keptColIndices.map((_, idx) =>
        idx === 0
          ? 'Account Name'
          : keptColIndices.length === 2
          ? 'Amount'
          : `Column ${idx + 1}`
      )
    : buildCombinedHeaders(headerRow, parentRow, keptColIndices.length);

  const dataStartRow = headerHasNumericCell ? headerRowIndex : headerRowIndex + 1;

  // First pass: collect raw values for column role inference
  const prelimRows: Record<string, string | number | null>[] = [];
  for (let r = dataStartRow; r < trimmedMatrix.length; r++) {
    const rawRow = trimmedMatrix[r];
    if (!rawRow.some((c) => (c ?? '').trim() !== '')) continue;
    const rec: Record<string, string | number | null> = {};
    headers.forEach((h, idx) => {
      const s = (rawRow[idx] ?? '').trim();
      const parsed = parseUniversalNumber(s);
      rec[h] = parsed.value !== null && !parsed.isPercent ? parsed.value : s || null;
    });
    prelimRows.push(rec);
  }

  const columnMapping = inferColumnRoles(headers, prelimRows);
  const codeCol = Object.keys(columnMapping).find((k) => columnMapping[k] === 'account_code');
  const nameCol = Object.keys(columnMapping).find((k) => columnMapping[k] === 'account_name');
  const numericRoleSet = new Set<ColumnSemanticRole>(['debit', 'credit', 'signed_balance', 'prior_balance']);

  const accountRows: IntakeRow[] = [];
  const subtotalRows: IntakeRow[] = [];
  let hiddenRowCount = 0;
  let formulaMissingCacheCount = 0;

  for (let r = dataStartRow; r < trimmedMatrix.length; r++) {
    const rawRow = trimmedMatrix[r];
    if (!rawRow.some((c) => (c ?? '').trim() !== '')) continue;

    const isHidden = hiddenRowIndices.has(r);
    if (isHidden) hiddenRowCount++;
    if (isHidden && params.excludeHiddenRows) continue;

    const cells: Record<string, string | number | null> = {};
    const rawCells: Record<string, string> = {};
    const formulaMissingCacheCols: string[] = [];
    const footnoteMarkers: string[] = [];

    headers.forEach((h, idx) => {
      const origCol = keptColIndices[idx];
      const rawText = (rawRow[idx] ?? '').trim();
      rawCells[h] = rawText;

      if (formulaMissingCacheMap.get(`${r}:${origCol}`)) {
        formulaMissingCacheCols.push(h);
        formulaMissingCacheCount++;
      }

      const role = columnMapping[h];
      if (role === 'account_name' && rawText) {
        const stripped = stripFootnoteMarkers(rawText);
        cells[h] = stripped.cleanLabel;
        if (stripped.markers.length > 0) footnoteMarkers.push(...stripped.markers);
      } else if (role === 'account_code' || role === 'notes' || role === 'date' || role === 'fs_mapping') {
        cells[h] = rawText || null;
      } else if (numericRoleSet.has(role)) {
        const parsed = parseUniversalNumber(rawText);
        cells[h] = parsed.value !== null ? parsed.value : rawText || null;
      } else {
        const parsed = parseUniversalNumber(rawText);
        cells[h] = parsed.value !== null && !parsed.isPercent ? parsed.value : rawText || null;
      }
    });

    const labelStr = nameCol ? String(cells[nameCol] ?? '') : String(cells[headers[0]] ?? '');
    const codeStr = codeCol ? String(cells[codeCol] ?? '') : '';
    const isSub = isSubtotalOrTotalRow(labelStr, codeStr);

    const rowObj: IntakeRow = {
      id: `${params.id}-r${r + 1}`,
      cells,
      rawCells,
      sourceRef: {
        fileName: params.fileName,
        sheetOrPage: params.sheetName,
        rowNumber: r + 1,
      },
      isSubtotal: isSub,
      isHidden,
      isOcrDerived: Boolean(params.ocrDerived),
      isAiExtracted: Boolean(params.aiExtracted),
      confidence: params.baseConfidence ?? 0.99,
      footnoteMarkers: footnoteMarkers.length > 0 ? footnoteMarkers : undefined,
      formulaMissingCacheCols: formulaMissingCacheCols.length > 0 ? formulaMissingCacheCols : undefined,
    };

    if (isSub) subtotalRows.push(rowObj);
    else accountRows.push(rowObj);
  }

  const dupCount = flagDuplicateRows(accountRows);
  if (dupCount > 0) {
    warnings.push(`${dupCount} duplicate account line(s) flagged in "${params.sheetName}" — review before calculating.`);
  }
  if (params.hidden) {
    warnings.push(`Worksheet "${params.sheetName}" is hidden in the source workbook.`);
  }
  if (hiddenRowCount > 0) {
    warnings.push(`${hiddenRowCount} hidden row(s) detected in "${params.sheetName}" (${params.excludeHiddenRows ? 'excluded' : 'included & flagged'}).`);
  }
  if (hiddenColCount > 0) {
    warnings.push(`${hiddenColCount} hidden column(s) detected in "${params.sheetName}" (${params.excludeHiddenCols ? 'excluded' : 'included & flagged'}).`);
  }
  if (formulaMissingCacheCount > 0) {
    warnings.push(`${formulaMissingCacheCount} formula cell(s) had no cached value in "${params.sheetName}" and are flagged for review.`);
  }

  // Classify sheet content from sheet name + top preamble text + headers
  const headingContext = `${params.sheetName} ${preambleRows.flat().join(' ')} ${headers.join(' ')}`;
  let contentKind: SheetContentKind = classifySectionHeading(params.sheetName);
  if (contentKind === 'other') {
    contentKind = classifySectionHeading(headingContext);
  }
  if (
    contentKind === 'other' &&
    (columnMapping && (Object.values(columnMapping).includes('debit') || Object.values(columnMapping).includes('signed_balance'))) &&
    accountRows.length >= 3
  ) {
    contentKind = 'trial_balance';
  }

  const layout = detectTableLayout(headers, columnMapping, accountRows, subtotalRows);
  const subtotalCrossChecks = buildSubtotalCrossChecks(accountRows, subtotalRows, columnMapping);

  return {
    id: params.id,
    name: params.sheetName,
    contentKind,
    hidden: Boolean(params.hidden),
    included: !params.hidden || contentKind === 'trial_balance',
    layout,
    headerRowIndex,
    headers,
    columnMapping,
    rows: accountRows,
    subtotalRows,
    subtotalCrossChecks,
    metadataKv,
    rawMatrix: trimmedMatrix.slice(0, 60),
    warnings,
    hiddenRowCount,
    hiddenColCount,
    formulaMissingCacheCount,
    ocrDerived: Boolean(params.ocrDerived),
    aiExtracted: Boolean(params.aiExtracted),
    confidence: formulaMissingCacheCount > 0 ? Math.min(0.92, params.baseConfidence ?? 0.99) : params.baseConfidence ?? 0.99,
  };
}

/**
 * Layer 2A: Parse Excel & OpenDocument workbooks (.xls, .xlsx, .xlsm, .xlsb, .ods).
 */
export function parseSpreadsheetBytes(
  bytes: Uint8Array,
  identification: FileIdentificationResult,
  options: IntakeParseOptions = {},
  onProgress?: IntakeProgressFn
): IntakeDocumentResult {
  const fileName = identification.fileName;
  if (identification.isEncryptedZipOrOle && !options.password) {
    throw new IntakePasswordRequiredError(
      `Workbook "${fileName}" is password-protected. Enter the password to decrypt locally (it is never stored).`,
      'excel',
      false
    );
  }

  onProgress?.(25, `Reading ${identification.detectedType.toUpperCase()} workbook structure...`);
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(bytes, {
      type: 'array',
      cellFormula: true,
      cellDates: false,
      cellNF: true,
      cellStyles: true,
      sheetStubs: true,
      password: options.password,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/password|encrypt|decrypt/i.test(msg) || identification.isEncryptedZipOrOle) {
      throw new IntakePasswordRequiredError(
        options.password
          ? `Incorrect password for Excel workbook "${fileName}". Please try again.`
          : `Workbook "${fileName}" is password-protected. Enter the password to unlock locally.`,
        'excel',
        Boolean(options.password)
      );
    }
    throw new Error(`Could not open spreadsheet "${fileName}": ${msg || 'file may be corrupted'}.`);
  }

  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    throw new Error(`Workbook "${fileName}" contains 0 worksheets.`);
  }

  const limits = resolveIntakeLimits(options.limits);
  const wbSheetMeta = wb.Workbook?.Sheets ?? [];
  const sheets: IntakeSheetData[] = [];
  const allPreambleLines: string[] = [];
  const mergedKv: Record<string, string> = {};
  const allRawPreview: string[] = [];
  const processingLimits: ProcessingLimitNotice[] = [];
  const failedPagesOrSheets: string[] = [];

  const totalWorkbookSheets = wb.SheetNames.length;
  const maxSheetsToRead = Math.min(totalWorkbookSheets, limits.maxWorksheets);
  if (totalWorkbookSheets > maxSheetsToRead) {
    processingLimits.push({
      dimension: 'worksheets',
      scope: fileName,
      processedCount: maxSheetsToRead,
      totalCount: totalWorkbookSheets,
      remainingCount: totalWorkbookSheets - maxSheetsToRead,
      limitValue: limits.maxWorksheets,
      message: `Workbook "${fileName}" has ${totalWorkbookSheets} worksheets; processed first ${maxSheetsToRead} (limit ${limits.maxWorksheets}). ${totalWorkbookSheets - maxSheetsToRead} worksheet(s) were not processed.`,
    });
  }

  for (let sIdx = 0; sIdx < maxSheetsToRead; sIdx++) {
    const sheetName = wb.SheetNames[sIdx];
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    onProgress?.(
      30 + Math.round(((sIdx + 1) / maxSheetsToRead) * 55),
      `Parsing worksheet "${sheetName}" (${sIdx + 1}/${maxSheetsToRead})...`
    );

    const isHiddenSheet = Boolean(wbSheetMeta[sIdx]?.Hidden && wbSheetMeta[sIdx].Hidden! > 0);
    const ref = ws['!ref'];
    if (!ref) continue;

    const range = XLSX.utils.decode_range(ref);
    const actualRows = range.e.r - range.s.r + 1;
    const actualCols = range.e.c - range.s.c + 1;
    const numRows = Math.min(actualRows, limits.maxRowsPerSheet);
    const numCols = Math.min(actualCols, limits.maxColsPerSheet);

    if (actualRows > numRows) {
      processingLimits.push({
        dimension: 'rows',
        scope: sheetName,
        processedCount: numRows,
        totalCount: actualRows,
        remainingCount: actualRows - numRows,
        limitValue: limits.maxRowsPerSheet,
        message: `Worksheet "${sheetName}" has ${actualRows.toLocaleString()} rows; processed first ${numRows.toLocaleString()} rows (${(actualRows - numRows).toLocaleString()} rows remain unprocessed).`,
      });
    }
    if (actualCols > numCols) {
      processingLimits.push({
        dimension: 'columns',
        scope: sheetName,
        processedCount: numCols,
        totalCount: actualCols,
        remainingCount: actualCols - numCols,
        limitValue: limits.maxColsPerSheet,
        message: `Worksheet "${sheetName}" has ${actualCols} columns; processed first ${numCols} columns (${actualCols - numCols} columns remain unprocessed).`,
      });
    }

    const cappedEndR = range.s.r + numRows - 1;
    const cappedEndC = range.s.c + numCols - 1;

    // Build grid from cells, preserving cached formula values & flagging missing caches
    const matrix: string[][] = Array.from({ length: numRows }, () => Array<string>(numCols).fill(''));
    const formulaMissingCacheMap = new Map<string, boolean>();

    for (let r = range.s.r; r <= cappedEndR; r++) {
      for (let c = range.s.c; c <= cappedEndC; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = ws[addr] as XLSX.CellObject | undefined;
        if (!cell) continue;
        const rr = r - range.s.r;
        const cc = c - range.s.c;

        if (cell.f && (cell.t === 'z' || cell.v === undefined || cell.v === null || cell.v === '')) {
          formulaMissingCacheMap.set(`${rr}:${cc}`, true);
          matrix[rr][cc] = '';
          continue;
        }

        if (cell.t === 'd' && cell.v instanceof Date) {
          matrix[rr][cc] = cell.v.toISOString().slice(0, 10);
        } else if (cell.t === 'n' && typeof cell.v === 'number') {
          if (isDateFormatString(cell.z) && cell.v >= 20000 && cell.v <= 80000) {
            matrix[rr][cc] = excelSerialToIsoDate(cell.v) ?? String(cell.v);
          } else {
            // Preserve formatted display text if it carries % or currency, otherwise exact number
            matrix[rr][cc] = cell.w && /%/.test(cell.w) ? cell.w : String(cell.v);
          }
        } else if (cell.t === 'e') {
          formulaMissingCacheMap.set(`${rr}:${cc}`, true);
          matrix[rr][cc] = String(cell.w ?? cell.v ?? '');
        } else {
          matrix[rr][cc] = String(cell.v ?? cell.w ?? '').trim();
        }
      }
    }

    // Unmerge merged cells and fill value across header/label spans and down grouped rows
    const merges = ws['!merges'] ?? [];
    for (const m of merges) {
      const topR = m.s.r - range.s.r;
      const topC = m.s.c - range.s.c;
      if (topR < 0 || topC < 0 || topR >= numRows || topC >= numCols) continue;
      const topVal = matrix[topR][topC];
      if (!topVal) continue;
      const isNumericTop = parseUniversalNumber(topVal).value !== null && !parseUniversalNumber(topVal).wasZeroPlaceholder;
      // Fill across/down for text/header spans (avoid duplicating numeric totals across columns)
      if (!isNumericTop) {
        for (let r = m.s.r; r <= m.e.r; r++) {
          for (let c = m.s.c; c <= m.e.c; c++) {
            const rr = r - range.s.r;
            const cc = c - range.s.c;
            if (rr >= 0 && rr < numRows && cc >= 0 && cc < numCols && !matrix[rr][cc]) {
              matrix[rr][cc] = topVal;
            }
          }
        }
      }
    }

    // Hidden rows & columns
    const hiddenRowIndices = new Set<number>();
    const wsRows = ws['!rows'] ?? [];
    wsRows.forEach((rowInfo, idx) => {
      if (rowInfo?.hidden) hiddenRowIndices.add(idx - range.s.r);
    });

    const hiddenColIndices = new Set<number>();
    const wsCols = ws['!cols'] ?? [];
    wsCols.forEach((colInfo, idx) => {
      if (colInfo?.hidden) hiddenColIndices.add(idx - range.s.c);
    });

    const sheetData = buildSheetDataFromMatrix({
      id: `sheet-${sIdx + 1}`,
      fileName,
      sheetName,
      matrix,
      hidden: isHiddenSheet,
      hiddenRowIndices,
      hiddenColIndices,
      formulaMissingCacheMap,
      headerRowOverride: sIdx === 0 ? options.headerRowOverride : undefined,
      excludeHiddenRows: options.excludeHiddenRows,
      excludeHiddenCols: options.excludeHiddenCols,
      baseConfidence: 0.99,
    });

    if (sheetData.rows.length > 0 || sheetData.subtotalRows.length > 0 || Object.keys(sheetData.metadataKv).length > 0) {
      sheets.push(sheetData);
      Object.assign(mergedKv, sheetData.metadataKv);
      allPreambleLines.push(sheetName, ...matrix.slice(0, 12).map((r) => r.filter(Boolean).join(' ')));
      allRawPreview.push(
        `=== Sheet: ${sheetName}${isHiddenSheet ? ' (HIDDEN)' : ''} ===`,
        sheetData.headers.join(' | '),
        ...sheetData.rows.slice(0, 150).map((row) => sheetData.headers.map((h) => String(row.cells[h] ?? '')).join(' | '))
      );
    }
  }

  if (sheets.length === 0) {
    throw new Error(`Workbook "${fileName}" contains only empty worksheets.`);
  }

  return finalizeIntakeDocument({
    identification,
    sheets,
    preambleLines: allPreambleLines,
    metadataKv: mergedKv,
    rawText: allRawPreview.join('\n').slice(0, 160_000),
    pageOrSheetCount: wb.SheetNames.length,
    processingLimits,
    failedPagesOrSheets,
    parseLayerUsed: 'Layer 2 (Spreadsheet)',
    onProgress,
  });
}

/**
 * Auto-detect delimiter from non-empty text lines (supports comma, semicolon, tab, pipe).
 */
export function detectBestDelimiter(text: string): Exclude<DelimiterOption, 'auto'> {
  const candidates: Exclude<DelimiterOption, 'auto'>[] = [',', ';', '\t', '|'];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 40);

  if (lines.length === 0) return ',';

  let bestDelim: Exclude<DelimiterOption, 'auto'> = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts: number[] = [];
    for (const line of lines) {
      // Count occurrences outside double quotes
      let inQuotes = false;
      let cnt = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (!inQuotes && ch === delim) cnt++;
      }
      if (cnt > 0) counts.push(cnt);
    }
    if (counts.length < 2) continue;

    // Modal consistency score: frequency of the most common non-zero column count
    const freq = new Map<number, number>();
    for (const c of counts) freq.set(c, (freq.get(c) ?? 0) + 1);
    let modeCount = 0;
    let modeCols = 0;
    for (const [cols, f] of freq.entries()) {
      if (f > modeCount) {
        modeCount = f;
        modeCols = cols;
      }
    }
    const score = modeCount * (1 + Math.min(modeCols, 10) * 0.15);
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }

  return bestDelim;
}

/**
 * Layer 2B: Parse CSV / TSV / TXT files via PapaParse with encoding & delimiter auto-detection.
 */
export function parseDelimitedTextBytes(
  bytes: Uint8Array,
  identification: FileIdentificationResult,
  options: IntakeParseOptions = {},
  onProgress?: IntakeProgressFn
): IntakeDocumentResult {
  const fileName = identification.fileName;
  onProgress?.(20, `Detecting text encoding & delimiter for "${fileName}"...`);

  const autoEnc = identification.detectedEncoding ?? detectTextEncoding(bytes).encoding;
  const effectiveEncoding: Exclude<TextEncodingOption, 'auto'> =
    options.encoding && options.encoding !== 'auto' ? options.encoding : autoEnc;

  const decodedText = decodeBytesWithEncoding(bytes, effectiveEncoding);
  if (!decodedText.trim()) {
    throw new Error(`Text file "${fileName}" contains no readable content.`);
  }

  // Check for free-text dotted-leader lines BEFORE delimiter splitting (commas inside "1,250,000" must not fool CSV parser)
  const nonEmptyRawLines = decodedText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  const dottedLeaderCount = nonEmptyRawLines.filter((l) => /^.+?\s*\.{3,}\s*\S+/.test(l)).length;

  let rawMatrix: string[][] = [];
  let hasDottedLeaders = false;
  let effectiveDelimiter: Exclude<DelimiterOption, 'auto'> = ',';
  let parseErrorsCount = 0;

  if (dottedLeaderCount >= 2 && (!options.delimiter || options.delimiter === 'auto')) {
    hasDottedLeaders = true;
    const dottedMatrix: string[][] = [];
    for (const line of nonEmptyRawLines) {
      const dotMatch = line.match(/^(.+?)\s*\.{3,}\s*(.+)$/);
      if (dotMatch) {
        dottedMatrix.push([dotMatch[1].trim(), dotMatch[2].trim()]);
      } else {
        dottedMatrix.push([line.trim(), '']);
      }
    }
    rawMatrix = dottedMatrix;
  } else {
    effectiveDelimiter =
      options.delimiter && options.delimiter !== 'auto'
        ? options.delimiter
        : detectBestDelimiter(decodedText);

    onProgress?.(
      55,
      `Parsing delimited table (${effectiveEncoding.toUpperCase()}, delimiter "${effectiveDelimiter === '\t' ? 'TAB' : effectiveDelimiter}")...`
    );

    const parsed = Papa.parse<string[]>(decodedText, {
      delimiter: effectiveDelimiter,
      header: false,
      skipEmptyLines: false,
    });
    parseErrorsCount = parsed.errors?.length ?? 0;

    // Normalize ragged rows & trailing empty delimiter columns
    rawMatrix = (parsed.data ?? []).map((row) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : []
    );

    // Trim completely empty trailing columns across the whole file (caused by trailing delimiters)
    let maxUsedCol = 0;
    for (const row of rawMatrix) {
      for (let c = row.length - 1; c >= 0; c--) {
        if (row[c] !== '') {
          maxUsedCol = Math.max(maxUsedCol, c + 1);
          break;
        }
      }
    }
    if (maxUsedCol > 0) {
      rawMatrix = rawMatrix.map((row) => {
        const padded = row.slice(0, maxUsedCol);
        while (padded.length < maxUsedCol) padded.push('');
        return padded;
      });
    }

    // Fallback for multi-space fixed-width text when only 1 column was detected
    if (maxUsedCol <= 1) {
      const multiMatrix: string[][] = [];
      for (const line of nonEmptyRawLines) {
        const multiSpace = line.trim().split(/\s{2,}/);
        multiMatrix.push(multiSpace.length >= 2 ? multiSpace : [line.trim()]);
      }
      if (multiMatrix.some((r) => r.length >= 2)) {
        const w = multiMatrix.reduce((m, r) => Math.max(m, r.length), 0);
        rawMatrix = multiMatrix.map((r) => {
          const copy = [...r];
          while (copy.length < w) copy.push('');
          return copy;
        });
      }
    }
  }

  const limits = resolveIntakeLimits(options.limits);
  const processingLimits: ProcessingLimitNotice[] = [];
  if (rawMatrix.length > limits.maxRowsPerSheet) {
    processingLimits.push({
      dimension: 'rows',
      scope: fileName,
      processedCount: limits.maxRowsPerSheet,
      totalCount: rawMatrix.length,
      remainingCount: rawMatrix.length - limits.maxRowsPerSheet,
      limitValue: limits.maxRowsPerSheet,
      message: `Delimited file "${fileName}" has ${rawMatrix.length.toLocaleString()} rows; processed first ${limits.maxRowsPerSheet.toLocaleString()} rows (${(rawMatrix.length - limits.maxRowsPerSheet).toLocaleString()} rows remain unprocessed).`,
    });
    rawMatrix = rawMatrix.slice(0, limits.maxRowsPerSheet);
  }
  const detectedColWidth = rawMatrix.reduce((m, r) => Math.max(m, r.length), 0);
  if (detectedColWidth > limits.maxColsPerSheet) {
    processingLimits.push({
      dimension: 'columns',
      scope: fileName,
      processedCount: limits.maxColsPerSheet,
      totalCount: detectedColWidth,
      remainingCount: detectedColWidth - limits.maxColsPerSheet,
      limitValue: limits.maxColsPerSheet,
      message: `Delimited file "${fileName}" has ${detectedColWidth} columns; processed first ${limits.maxColsPerSheet} columns (${detectedColWidth - limits.maxColsPerSheet} columns remain unprocessed).`,
    });
    rawMatrix = rawMatrix.map((r) => r.slice(0, limits.maxColsPerSheet));
  }

  const sheetData = buildSheetDataFromMatrix({
    id: 'sheet-1',
    fileName,
    sheetName: identification.detectedType === 'tsv' ? 'TSV Table' : identification.detectedType === 'txt' ? 'Text Table' : 'CSV Table',
    matrix: rawMatrix,
    headerRowOverride: options.headerRowOverride,
    baseConfidence: 0.98,
  });

  if (hasDottedLeaders) {
    sheetData.layout = 'dotted_leader_free_text';
  }
  if (parseErrorsCount > 0) {
    sheetData.warnings.push(`CSV parser normalized ${parseErrorsCount} formatting irregularity(ies).`);
  }

  return finalizeIntakeDocument({
    identification,
    sheets: [sheetData],
    preambleLines: rawMatrix.slice(0, Math.max(10, sheetData.headerRowIndex)).map((r) => r.filter(Boolean).join(' ')),
    metadataKv: sheetData.metadataKv,
    rawText: decodedText.slice(0, 160_000),
    pageOrSheetCount: 1,
    detectedEncoding: effectiveEncoding,
    detectedDelimiter: effectiveDelimiter,
    processingLimits,
    parseLayerUsed: 'Layer 2 (Delimited Text)',
    onProgress,
  });
}

/**
 * Shared finalizer for Layers 2, 3, and 4: builds section routing, TB balance diagnostic,
 * entity/currency/period/scale metadata, and overall document confidence.
 */
export function finalizeIntakeDocument(params: {
  identification: FileIdentificationResult;
  sheets: IntakeSheetData[];
  preambleLines: string[];
  metadataKv: Record<string, string>;
  rawText: string;
  pageOrSheetCount: number;
  detectedEncoding?: string;
  detectedDelimiter?: string;
  scannedPages?: number[];
  ocrUsed?: boolean;
  aiFallbackUsed?: boolean;
  extraWarnings?: string[];
  processingLimits?: ProcessingLimitNotice[];
  failedPagesOrSheets?: string[];
  parseLayerUsed: IntakeDocumentResult['parseLayerUsed'];
  onProgress?: IntakeProgressFn;
}): IntakeDocumentResult {
  const { identification, sheets, preambleLines, metadataKv } = params;
  const processingLimits = params.processingLimits ?? [];
  const failedPagesOrSheets = params.failedPagesOrSheets ?? [];
  const warnings = [...identification.warnings, ...(params.extraWarnings ?? [])];
  for (const lim of processingLimits) {
    if (!warnings.includes(lim.message)) warnings.push(lim.message);
  }

  // Build section routing map
  const sectionRouting: Partial<Record<SheetContentKind, string[]>> = {};
  for (const s of sheets) {
    const arr = sectionRouting[s.contentKind] ?? [];
    arr.push(s.id);
    sectionRouting[s.contentKind] = arr;
  }

  // Pick primary Trial Balance / Financial Statement sheet for TB balance & sign convention test
  const primarySheet =
    sheets.find((s) => s.included && s.contentKind === 'trial_balance') ??
    sheets.find((s) => s.included && (s.contentKind === 'balance_sheet' || s.contentKind === 'income_statement')) ??
    sheets.find((s) => s.included) ??
    sheets[0];

  const tbDiagnostic = primarySheet
    ? detectSignConventionWithTbTest(primarySheet.rows, primarySheet.columnMapping)
    : {
        tested: false,
        balanced: false,
        totalDebits: 0,
        totalCredits: 0,
        variance: 0,
        detectedSignConvention: 'unknown' as const,
        explanation: 'No tabular sheets detected.',
      };

  const metadata = extractMetadataFromLines(preambleLines, metadataKv, identification.fileName);

  // Aggregate warnings from primary sheet
  for (const s of sheets) {
    for (const w of s.warnings) {
      if (!warnings.includes(w)) warnings.push(w);
    }
    const mismatchedSubtotals = s.subtotalCrossChecks.filter((c) => !c.matched);
    if (mismatchedSubtotals.length > 0) {
      warnings.push(
        `${mismatchedSubtotals.length} subtotal cross-check(s) in "${s.name}" differ from the sum of account lines — verify in preview.`
      );
    }
  }

  const avgConfidence =
    sheets.length > 0
      ? Number((sheets.reduce((sum, s) => sum + s.confidence, 0) / sheets.length).toFixed(2))
      : 0;

  const validationReport = validateIntakeDocument({
    sheets,
    metadata,
    signConvention: tbDiagnostic.detectedSignConvention,
    tbDiagnostic,
    rawText: params.rawText,
    processingLimits,
  });

  params.onProgress?.(100, `Parsed & validated "${identification.fileName}" cleanly`);

  return {
    id: `INTAKE-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    fileName: identification.fileName,
    fileSize: identification.fileSize,
    identification,
    pageOrSheetCount: params.pageOrSheetCount,
    detectedLayout: primarySheet?.layout ?? 'generic_table',
    detectedEncoding: params.detectedEncoding,
    detectedDelimiter: params.detectedDelimiter,
    metadata,
    signConvention: tbDiagnostic.detectedSignConvention,
    tbDiagnostic,
    sheets,
    sectionRouting,
    rawText: params.rawText,
    confidence: avgConfidence,
    scannedPages: params.scannedPages,
    ocrUsed: Boolean(params.ocrUsed),
    requiresMandatoryReview: Boolean(
      params.ocrUsed ||
        params.aiFallbackUsed ||
        warnings.length > 0 ||
        processingLimits.length > 0 ||
        validationReport.status !== 'Valid'
    ),
    aiFallbackUsed: Boolean(params.aiFallbackUsed),
    aiLabel: params.aiFallbackUsed ? 'AI-extracted - verify' : undefined,
    warnings,
    processingLimits: processingLimits.length > 0 ? processingLimits : undefined,
    failedPagesOrSheets: failedPagesOrSheets.length > 0 ? failedPagesOrSheets : undefined,
    validationReport,
    parseLayerUsed: params.parseLayerUsed,
  };
}
