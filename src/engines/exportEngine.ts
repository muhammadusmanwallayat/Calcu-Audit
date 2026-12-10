import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatMoney } from './currency';

export interface UnifiedReportPayload {
  reportType: string;
  title: string;
  organization: string;
  uploadedFileName?: string;
  reportingPeriod: string;
  reportingBasis?: string;
  frameworkApplied?: string;
  currency: string;
  generatedDate: string;
  reviewStatus: 'Draft — Unreviewed' | 'AI-Assisted — Requires Human Verification' | 'Prepared' | 'Reviewed & Approved';
  executiveSummary: string;
  purpose: string;
  methodology: string;
  keyMetrics: { label: string; value: string }[];
  tables?: {
    title: string;
    headers: string[];
    rows: (string | number)[][];
  }[];
  findings?: string[];
  recommendations?: string[];
  assumptions?: string[];
  limitations?: string[];
  sourceReferences?: string[];
  reconciliationGate?: {
    passed: boolean;
    blockingReason?: string;
  };
  sanityGate?: {
    passed: boolean;
    blocked: boolean;
    summary: string;
    blockingIssues?: { message: string }[];
  };
  auditTrail?: {
    timestamp: string;
    actor: string;
    action: string;
    detail: string;
  }[];
}

/**
 * Normalizes UTF-8 mathematical, typographic, and currency symbols into
 * clean WinAnsi-safe ASCII/Latin-1 text so jsPDF built-in Helvetica never
 * emits garbled glyphs (such as "e, "d, or corrupted arrows/dashes).
 */
export function normalizePdfText(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return '';
  let text = String(input);
  // Strip accidental raw LaTeX math wrappers such as "$<= 2.00x$" or "$>= 5.00x$"
  text = text.replace(/\$\s*([<>]=?|≤|≥)\s*([0-9.,]+(?:x|%|d|\s*days)?)\s*\$/g, '$1 $2');
  // Normalize ALL trailing or misplaced currency signs so "$12,456,100.00" and "-$1,290,400.00" are enforced everywhere
  // 1) "1,290,400.00-$", "$1,290,400.00-$", "1,290,400.00 -$" -> "-$1,290,400.00"
  text = text.replace(/\$?([0-9][0-9,]*(?:\.[0-9]+)?)\s*[-−]\s*\$(?!\d)/g, '-$$$1');
  // 2) "-1,290,400.00$", "-1,290,400.00 $" -> "-$1,290,400.00"
  text = text.replace(/([-−])\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*\$(?!\d)/g, '-$$$2');
  // 3) "12,456,100.00$", "12,456,100.00 $" -> "$12,456,100.00"
  text = text.replace(/(^|[\s(|:\[+,])([0-9][0-9,]*(?:\.[0-9]+)?)\s*\$(?!\d)/g, '$1$$$2');
  // 4) "$-1,290,400.00" or "$ -1,290,400.00" -> "-$1,290,400.00"
  text = text.replace(/\$\s*[-−]\s*([0-9][0-9,]*(?:\.[0-9]+)?)/g, '-$$$1');
  // 5) "+-$1,290,400.00" -> "-$1,290,400.00" and "-$0.00" -> "$0.00"
  text = text.replace(/\+\s*-\s*\$/g, '-$');
  text = text.replace(/-\$0(?:\.00)?(?![0-9])/g, '$0.00');

  const replacements: [RegExp, string][] = [
    [/\u2265/g, '>='], // ≥
    [/\u2264/g, '<='], // ≤
    [/\u2260/g, '!='], // ≠
    [/\u2192/g, '->'], // →
    [/\u2190/g, '<-'], // ←
    [/\u2194/g, '<->'], // ↔
    [/\u2212/g, '-'], // − (Unicode minus)
    [/\u2014/g, ' - '], // — (em dash)
    [/\u2013/g, '-'], // – (en dash)
    [/\u00B7/g, ' | '], // · (middle dot)
    [/\u2022/g, '- '], // • (bullet)
    [/\u20AC/g, 'EUR '], // €
    [/\u00A3/g, 'GBP '], // £
    [/\u00A5/g, 'JPY '], // ¥
    [/\u00B1/g, '+/-'], // ±
    [/\u00D7/g, 'x'], // ×
    [/\u00F7/g, '/'], // ÷
    [/\u0394/g, 'Delta '], // Δ
    [/[\u2018\u2019]/g, "'"], // curly single quotes
    [/[\u201C\u201D]/g, '"'], // curly double quotes
    [/\u2026/g, '...'], // ellipsis
    [/\u00A0/g, ' '], // NBSP
    [/\u200B/g, ''], // zero-width space
  ];
  for (const [pattern, replacement] of replacements) {
    text = text.replace(pattern, replacement);
  }
  // Remove any remaining non-WinAnsi symbols above U+00FF (e.g. emojis) safely
  text = text.replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
  // Collapse accidental double spaces introduced around dashes
  return text.replace(/[ \t]{2,}/g, ' ').trim();
}

const CURRENCY_COLUMN_HEADER_RE =
  /(debit|credit|amount|impact|balance|unadjusted|adjusted|booked|sud|delta|value|total|gross|net|ecl|shortfall|diff|variance|prior|current|dr\b|cr\b|ebitda|revenue|profit|cash|before|after|cost|nrv|depreciation|allowance|payable|receivable|exposure|provision)/i;
const NON_CURRENCY_COLUMN_HEADER_RE =
  /(status|title|account|name|code|category|range|description|covenant|scenario|line|working paper|%|pct|rate|ratio|days|count|invoices|qty|quantity|period|date|ref|id|standard|risk|preparer|reviewer|flag|type|bucket|margin)/i;

/**
 * Canonical PDF table cell formatter enforcing ONE leading-sign currency format
 * ("$12,456,100.00", "-$1,290,400.00") across every PDF table cell so trailing
 * dollar signs ("12,456,100.00$", "-1,290,400.00$") never render.
 */
export function formatPdfTableCell(
  input: string | number | null | undefined,
  header: string,
  currencyCode: string = 'USD'
): string {
  if (input === null || input === undefined) return '';
  const isCurrencyColumn =
    CURRENCY_COLUMN_HEADER_RE.test(header) && !NON_CURRENCY_COLUMN_HEADER_RE.test(header);

  if (typeof input === 'number' && Number.isFinite(input) && isCurrencyColumn) {
    return normalizePdfText(formatMoney(input, currencyCode));
  }

  const normalized = normalizePdfText(input);
  // If cell is a standalone currency string (e.g. "$12456100", "-1,290,400.00$", "$-1290400.00"),
  // re-run through canonical formatMoney so commas, decimals, and leading sign are guaranteed.
  const standaloneMoneyMatch = normalized.match(/^([-+])?\s*\$?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*\$?$/);
  if (standaloneMoneyMatch && (normalized.includes('$') || (isCurrencyColumn && normalized.includes('.')))) {
    const sign = standaloneMoneyMatch[1] === '-' ? -1 : 1;
    const numericVal = Number(standaloneMoneyMatch[2].replace(/,/g, ''));
    if (Number.isFinite(numericVal)) {
      return normalizePdfText(formatMoney(sign * numericVal, currencyCode));
    }
  }
  return normalized;
}

const exportCollisionTracker = new Map<string, number>();

export function resetExportFilenameTracker(): void {
  exportCollisionTracker.clear();
}

export function sanitizeFilenameSegment(raw: string, maxLength = 60, fallback = 'Unnamed-Entity'): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/\.[a-zA-Z0-9]{1,6}$/, '')
    .replace(/[\s/\\]+/g, '-')
    .replace(/[^A-Za-z0-9-_]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  return cleaned || fallback;
}

export interface CanonicalFilenameOptions {
  companyName?: string;
  uploadedFileName?: string;
  reportType: string;
  reportingPeriod?: string;
  date?: string;
  ext: 'pdf' | 'xlsx' | 'csv' | 'json' | string;
  deduplicate?: boolean;
}

/**
 * Derives a clean fiscal period segment from an ISO date or period label.
 * Rejects engagement-code patterns (e.g. "AUD-2026-XYZ-09") so filenames always carry fiscal periods.
 */
export function normalizeFiscalPeriodSegment(rawPeriod?: string): string {
  const s = (rawPeriod || '').trim();
  if (!s) return 'FY-Current';
  // Match explicit ISO date e.g. 2025-12-31 or 2025-06-30
  const isoMatch = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, yr, mo, dy] = isoMatch;
    if (mo === '12' && dy === '31') return `FY${yr}`;
    return `FYE-${yr}-${mo}-${dy}`;
  }
  // Reject engagement code patterns like AUD-2026-ABC-09
  if (/^(AUD|ENG|JOB|WP)[-_]\d{4}[-_][A-Z0-9-]+/i.test(s)) {
    const yearMatch = s.match(/\b(20\d{2})\b/);
    return yearMatch ? `FY${yearMatch[1]}` : 'FY-Current';
  }
  return sanitizeFilenameSegment(s.replace(/^FYE\s+/i, 'FY'), 24, 'Period');
}

/**
 * Part 6 Canonical Export File Naming:
 * CalcuAudit_{CompanyName}_{ReportType}_{FiscalPeriod}_{YYYY-MM-DD}{suffix}.{ext}
 * Priority for CompanyName: (1) entity name from upload/form, (2) uploaded filename without ext, (3) "Unnamed-Entity".
 * Sanitizes spaces -> hyphens, strips chars outside [A-Za-z0-9-_], caps at 60 chars, appends -v2 on collision.
 */
export function buildCanonicalReportFilename(options: CanonicalFilenameOptions): string {
  const rawEntity =
    options.companyName &&
    options.companyName.trim() &&
    !/^(active\s+audit\s+entity|default|n\/a|unknown)$/i.test(options.companyName.trim())
      ? options.companyName
      : options.uploadedFileName && options.uploadedFileName.trim()
      ? options.uploadedFileName
      : 'Unnamed-Entity';

  const companySeg = sanitizeFilenameSegment(rawEntity, 60, 'Unnamed-Entity');
  const reportSeg = sanitizeFilenameSegment(options.reportType, 48, 'Report');
  const periodSeg = normalizeFiscalPeriodSegment(options.reportingPeriod);
  const dateStr =
    (options.date || new Date().toISOString().slice(0, 10)).replace(/[^0-9-]/g, '').slice(0, 10) ||
    new Date().toISOString().slice(0, 10);
  const extClean = options.ext.replace(/^\./, '').toLowerCase();

  const baseKey = `CalcuAudit_${companySeg}_${reportSeg}_${periodSeg}_${dateStr}.${extClean}`;
  if (options.deduplicate === false) {
    return baseKey;
  }
  const nextCount = (exportCollisionTracker.get(baseKey) || 0) + 1;
  exportCollisionTracker.set(baseKey, nextCount);
  if (nextCount === 1) return baseKey;
  return `CalcuAudit_${companySeg}_${reportSeg}_${periodSeg}_${dateStr}-v${nextCount}.${extClean}`;
}

export function buildReportFilename(
  reportType: string,
  ext: 'pdf' | 'xlsx' | 'csv' | 'json',
  companyName?: string,
  reportingPeriod?: string,
  uploadedFileName?: string
): string {
  return buildCanonicalReportFilename({
    companyName,
    uploadedFileName,
    reportType,
    reportingPeriod: reportingPeriod || 'Current',
    ext,
  });
}

/**
 * Computes explicit proportional column widths summing strictly to `contentWidth`
 * so wide financial tables never merge, shift, or clip text in jsPDF autoTable
 * (especially Working Papers Status and Covenant Event of Default columns).
 */
export function computePdfColumnStyles(
  headers: string[],
  contentWidth: number
): Record<number, { cellWidth: number; halign?: 'left' | 'right' | 'center' }> {
  const colCount = headers.length;
  const weights = headers.map((h) => {
    const lower = h.toLowerCase();
    if (/^(id|ref|code|aje|gl\b|je\b|acct)/.test(lower)) return 0.72;
    if (/^(status|opinion|result)/.test(lower)) return 1.38;
    if (/^(fs category|category)/.test(lower)) return 1.42;
    if (/^(risk|type|flag|side)/.test(lower)) return 0.86;
    if (/date|period|range|standard|isa|preparer|reviewer|scenario/.test(lower)) return 1.12;
    if (
      /(debit|credit|amount|impact|balance|unadjusted|adjusted|booked|sud|delta|value|total|gross|net|ecl|shortfall|diff|variance|prior|current|dr\b|cr\b|margin|ratio|threshold|ebitda|revenue|profit|cash|before|after)/.test(
        lower
      )
    ) {
      return 1.06;
    }
    if (/(description|finding|adjustment|conclusion|detail|root cause|rationale|note|memo|summary|title|account|metric|covenant|working paper|line)/.test(lower)) {
      return 1.82;
    }
    return 1.12;
  });

  const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;
  const styles: Record<number, { cellWidth: number; halign?: 'left' | 'right' | 'center' }> = {};
  let allocated = 0;

  headers.forEach((h, idx) => {
    const lower = h.toLowerCase();
    const isNumeric =
      /(debit|credit|amount|impact|balance|unadjusted|adjusted|booked|sud|delta|value|total|gross|net|ecl|shortfall|diff|variance|prior|current|dr\b|cr\b|%|ebitda|revenue|profit|cash|before|after)/.test(
        lower
      ) && !/(status|title|account|name|code|category|range|description|covenant|scenario|line|working paper)/.test(lower);
    // Generous floor on Status & FS Category so "Ready for Review", "EVENT OF DEFAULT", and "Non-Current" never split mid-word
    const minW = /^(status|opinion)/.test(lower)
      ? colCount >= 7
        ? 64
        : 78
      : /category/.test(lower)
      ? colCount >= 8
        ? 62
        : 74
      : colCount >= 9
      ? 36
      : 34;
    const rawW = Number(((weights[idx] / totalWeight) * contentWidth).toFixed(2));
    const width =
      idx === headers.length - 1
        ? Math.max(minW, Number((contentWidth - allocated).toFixed(2)))
        : Math.max(minW, rawW);
    allocated += width;
    styles[idx] = {
      cellWidth: width,
      halign: isNumeric ? 'right' : 'left',
    };
  });

  // Re-normalize strictly to contentWidth if minW clamping pushed total slightly above contentWidth
  const actualTotal = Object.values(styles).reduce((s, c) => s + c.cellWidth, 0);
  if (Math.abs(actualTotal - contentWidth) > 0.05 && actualTotal > 0) {
    const scale = contentWidth / actualTotal;
    let running = 0;
    headers.forEach((_, idx) => {
      if (idx === headers.length - 1) {
        styles[idx].cellWidth = Number((contentWidth - running).toFixed(2));
      } else {
        styles[idx].cellWidth = Number((styles[idx].cellWidth * scale).toFixed(2));
        running += styles[idx].cellWidth;
      }
    });
  }

  return styles;
}

export function exportReportToPDF(payload: UnifiedReportPayload): void {
  if (payload.reconciliationGate && !payload.reconciliationGate.passed) {
    throw new Error(
      payload.reconciliationGate.blockingReason ||
        'PDF export blocked: Runtime Reconciliation Gate failed. Resolve critical balance or mapping errors first.'
    );
  }
  if (payload.sanityGate?.blocked) {
    const firstMsg = payload.sanityGate.blockingIssues?.[0]?.message || payload.sanityGate.summary;
    throw new Error(`PDF export blocked by Pre-Export Accounting Sanity Gate: ${firstMsg}`);
  }
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const safeEntity = normalizePdfText(payload.organization || 'Unnamed Entity');
  doc.setProperties({
    title: `${safeEntity} - ${normalizePdfText(payload.reportType)} (${normalizePdfText(payload.reportingPeriod)})`,
    subject: normalizePdfText(payload.reportType),
    author: 'CalcuAudit',
    creator: 'CalcuAudit',
    keywords: 'CalcuAudit, Financial Intelligence, Statutory Audit, IFRS, US GAAP, ISA',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - 48;
  let y = 46;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > bottomLimit) {
      doc.addPage();
      y = 48;
    }
  };

  // Header bar
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('CALCUAUDIT', margin, 30);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(191, 219, 254);
  doc.text('Financial Intelligence. Professional Audit. Clear Decisions.', margin, 46);
  doc.setTextColor(226, 232, 240);
  doc.text(normalizePdfText(`Generated: ${payload.generatedDate}`), pageWidth - margin, 30, { align: 'right' });
  doc.text(
    normalizePdfText(`Currency: ${payload.currency} | ${payload.reviewStatus}`),
    pageWidth - margin,
    46,
    { align: 'right' }
  );

  y = 92;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  const titleLines = doc.splitTextToSize(normalizePdfText(payload.title), contentWidth);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 18 + 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(71, 85, 105);
  const metaLines = doc.splitTextToSize(
    normalizePdfText(`Entity / Account: ${payload.organization} | Period: ${payload.reportingPeriod} | Type: ${payload.reportType}`),
    contentWidth
  );
  doc.text(metaLines, margin, y);
  y += metaLines.length * 13 + 12;

  const writeSection = (heading: string, body: string) => {
    const cleanBody = normalizePdfText(body);
    if (!cleanBody) return;
    ensureSpace(34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(30, 58, 138);
    doc.text(normalizePdfText(heading), margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    const paragraphs = cleanBody.split(/\r?\n/);
    for (const para of paragraphs) {
      const wrapped = doc.splitTextToSize(para, contentWidth);
      for (const line of wrapped) {
        ensureSpace(14);
        doc.text(line, margin, y);
        y += 12.5;
      }
      y += 3;
    }
    y += 8;
  };

  writeSection('Executive Summary', payload.executiveSummary);
  writeSection('Purpose & Methodology', `${payload.purpose} ${payload.methodology}`);

  if (payload.keyMetrics.length > 0) {
    ensureSpace(64);
    autoTable(doc, {
      startY: y,
      head: [['Key Metric', 'Computed Value']],
      body: payload.keyMetrics.map((m) => [normalizePdfText(m.label), normalizePdfText(m.value)]),
      margin: { left: margin, right: margin, bottom: 44 },
      tableWidth: contentWidth,
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      styles: { fontSize: 8.5, cellPadding: 5, overflow: 'linebreak', valign: 'top' },
      columnStyles: {
        0: { cellWidth: 195, halign: 'left' },
        1: { cellWidth: contentWidth - 195, halign: 'left' },
      },
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 18;
  }

  if (payload.tables && payload.tables.length > 0) {
    for (const t of payload.tables) {
      ensureSpace(72);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(30, 58, 138);
      const tTitleLines = doc.splitTextToSize(normalizePdfText(t.title), contentWidth);
      doc.text(tTitleLines, margin, y);
      y += tTitleLines.length * 13 + 4;

      const compactFont =
        t.headers.length >= 9
          ? 6.0
          : t.headers.length >= 8
          ? 6.4
          : t.headers.length >= 6
          ? 7.2
          : t.headers.length >= 5
          ? 7.8
          : 8.4;
      const columnStyles = computePdfColumnStyles(t.headers, contentWidth);

      autoTable(doc, {
        startY: y,
        head: [t.headers.map((h) => normalizePdfText(h))],
        body: t.rows.map((r) =>
          r.map((cell, colIdx) => formatPdfTableCell(cell, t.headers[colIdx] || '', payload.currency || 'USD'))
        ),
        margin: { left: margin, right: margin, bottom: 44 },
        tableWidth: contentWidth,
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        styles: {
          fontSize: compactFont,
          cellPadding: t.headers.length >= 9 ? 2.6 : t.headers.length >= 7 ? 3.2 : 4.2,
          overflow: 'linebreak',
          valign: 'top',
        },
        columnStyles,
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold', overflow: 'linebreak' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 18;
    }
  }

  if (payload.findings && payload.findings.length > 0) {
    writeSection('Findings & Exceptions', payload.findings.map((f, i) => `${i + 1}. ${f}`).join('\n'));
  }
  if (payload.recommendations && payload.recommendations.length > 0) {
    writeSection('Recommendations', payload.recommendations.map((r, i) => `${i + 1}. ${r}`).join('\n'));
  }
  if (payload.assumptions && payload.assumptions.length > 0) {
    writeSection(
      'Assumptions & Limitations',
      [...payload.assumptions, ...(payload.limitations ?? [])].map((a) => `- ${a}`).join('\n')
    );
  }
  if (payload.sourceReferences && payload.sourceReferences.length > 0) {
    writeSection('Source References', payload.sourceReferences.join(' | '));
  }

  // Page numbering footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      normalizePdfText(`CalcuAudit Official Report | Confidential | Page ${p} of ${totalPages}`),
      pageWidth / 2,
      pageHeight - 20,
      { align: 'center' }
    );
  }

  doc.save(
    buildCanonicalReportFilename({
      companyName: payload.organization,
      uploadedFileName: payload.uploadedFileName,
      reportType: payload.reportType,
      reportingPeriod: payload.reportingPeriod,
      date: payload.generatedDate,
      ext: 'pdf',
    })
  );
}

export function exportReportToExcel(payload: UnifiedReportPayload): void {
  if (payload.reconciliationGate && !payload.reconciliationGate.passed) {
    throw new Error(
      payload.reconciliationGate.blockingReason ||
        'Excel export blocked: Runtime Reconciliation Gate failed. Resolve critical balance or mapping errors first.'
    );
  }
  const wb = XLSX.utils.book_new();
  wb.Props = {
    Title: `${payload.organization || 'Unnamed Entity'} - ${payload.reportType}`,
    Subject: payload.reportType,
    Author: 'CalcuAudit',
    Company: 'CalcuAudit',
  };

  if (payload.reconciliationGate && !payload.reconciliationGate.passed) {
    throw new Error(
      payload.reconciliationGate.blockingReason ||
        'Excel export blocked: Runtime Reconciliation Gate failed.'
    );
  }
  if (payload.sanityGate?.blocked) {
    const firstMsg = payload.sanityGate.blockingIssues?.[0]?.message || payload.sanityGate.summary;
    throw new Error(`Excel export blocked by Pre-Export Accounting Sanity Gate: ${firstMsg}`);
  }
  const summaryRows: (string | number)[][] = [
    ['CalcuAudit Report', payload.title],
    ['Report Type', payload.reportType],
    ['Organization / Account', payload.organization],
    ['Reporting Period', payload.reportingPeriod],
    ['Currency', payload.currency],
    ['Generated Date', payload.generatedDate],
    ['Review Status', payload.reviewStatus],
    [],
    ['Executive Summary', payload.executiveSummary],
    ['Methodology', payload.methodology],
    [],
    ['Key Metric', 'Value'],
    ...payload.keyMetrics.map((m) => {
      const cleaned = m.value.replace(/[^0-9.-]/g, '');
      const asNum =
        cleaned !== '' &&
        !isNaN(Number(cleaned)) &&
        !m.value.includes('->') &&
        !m.value.includes('→') &&
        !m.value.includes('x') &&
        !m.value.includes('days') &&
        !m.value.includes('months')
          ? Number(cleaned)
          : m.value;
      return [m.label, asNum];
    }),
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 36 }, { wch: 52 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  if (payload.tables && payload.tables.length > 0) {
    payload.tables.forEach((t, idx) => {
      const sheetName = sanitizeFilenameSegment(t.title, 26, `Schedule_${idx + 1}`);
      const aoa: (string | number)[][] = [
        t.headers,
        ...t.rows.map((r) =>
          r.map((cell) => {
            if (typeof cell === 'number') return cell;
            const s = String(cell).trim();
            if (/^[$€£¥]?[-]?[0-9,]+(\.[0-9]+)?$/.test(s)) {
              return Number(s.replace(/[^0-9.-]/g, ''));
            }
            return s;
          })
        ),
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
    });
  }

  XLSX.writeFile(
    wb,
    buildCanonicalReportFilename({
      companyName: payload.organization,
      uploadedFileName: payload.uploadedFileName,
      reportType: payload.reportType,
      reportingPeriod: payload.reportingPeriod,
      date: payload.generatedDate,
      ext: 'xlsx',
    })
  );
}

export function exportTableToCSV(
  reportType: string,
  headers: string[],
  rows: (string | number)[][],
  sanityGate?: { blocked: boolean; summary: string; blockingIssues?: { message: string }[] }
): void {
  if (sanityGate?.blocked) {
    const firstMsg = sanityGate.blockingIssues?.[0]?.message || sanityGate.summary;
    throw new Error(`CSV export blocked by Pre-Export Accounting Sanity Gate: ${firstMsg}`);
  }
  const escape = (v: string | number) => {
    const s = typeof v === 'number' ? String(v) : normalizePdfText(String(v ?? ''));
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, buildReportFilename(reportType, 'csv'));
}

export function exportPayloadToJSON(reportType: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8;' });
  triggerBlobDownload(blob, buildReportFilename(reportType, 'json'));
}

export function exportAuditTrailJSON(params: {
  companyName: string;
  reportingPeriod: string;
  framework: string;
  auditTrail: { timestamp: string; actor: string; action: string; detail: string }[];
}): void {
  const payload = {
    tool: 'CalcuAudit',
    exportedAt: new Date().toISOString(),
    entity: params.companyName,
    fiscalPeriod: normalizeFiscalPeriodSegment(params.reportingPeriod),
    framework: params.framework,
    disclaimer: 'Analytical aid. Not an audit opinion, legal or financial advice. Professional judgment is required.',
    events: params.auditTrail,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  triggerBlobDownload(
    blob,
    buildCanonicalReportFilename({
      companyName: params.companyName,
      reportType: 'Audit-Trail',
      reportingPeriod: params.reportingPeriod,
      ext: 'json',
    })
  );
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
