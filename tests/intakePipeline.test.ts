import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';

import { identifyFileFromBytes, decodeBytesWithEncoding, detectTextEncoding } from '../src/intake/layer1Identify';
import { parseDelimitedTextBytes, parseSpreadsheetBytes } from '../src/intake/layer2Tabular';
import { reconstructPdfPages, type PdfExtractedPage } from '../src/intake/layer3PdfText';
import { buildOcrSheetFromLines } from '../src/intake/layer4Ocr';
import {
  classifySectionHeading,
  detectScaleFromText,
  excelSerialToIsoDate,
  isSubtotalOrTotalRow,
  parseFlexibleDateToIso,
  parseUniversalNumber,
  stripFootnoteMarkers,
} from '../src/intake/layer6Normalise';
import {
  buildParsedWorkspaceFileFromIntake,
  parseBytesThroughIntakePipeline,
} from '../src/intake/pipeline';
import { MAX_INTAKE_FILE_BYTES } from '../src/intake/types';
import { mapParsedFileToTrialBalance, parseNumericCell } from '../src/engines/fileParser';

function asciiBytes(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

describe('Layer 1 — Magic-byte file identification & edge cases', () => {
  it('identifies PDF magic bytes even when extension is wrong or missing', () => {
    const pdfBytes = asciiBytes('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
    const idWrong = identifyFileFromBytes('trial_balance.csv', pdfBytes);
    assert.equal(idWrong.detectedType, 'pdf');
    assert.equal(idWrong.extensionMismatch, true);
    assert.ok(idWrong.warnings.length > 0);

    const idMissing = identifyFileFromBytes('quarterly_pack', pdfBytes);
    assert.equal(idMissing.detectedType, 'pdf');
    assert.equal(idMissing.extensionMismatch, false);
  });

  it('identifies real XLSX workbook even when renamed to .txt', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Account Code', 'Account Name', 'Debit', 'Credit'],
      ['1010', 'Cash', 5000, 0],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'TB');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const id = identifyFileFromBytes('misnamed.txt', new Uint8Array(buf));
    assert.equal(id.detectedType, 'xlsx');
    assert.equal(id.extensionMismatch, true);
  });

  it('identifies real ODS and XLS containers by magic bytes', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Account', 'Amount'],
      ['Revenue', 1000],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const odsBuf = XLSX.write(wb, { type: 'array', bookType: 'ods' }) as ArrayBuffer;
    const odsId = identifyFileFromBytes('ledger.unknown', new Uint8Array(odsBuf));
    assert.equal(odsId.detectedType, 'ods');

    const xlsBuf = XLSX.write(wb, { type: 'array', bookType: 'biff8' }) as ArrayBuffer;
    const xlsId = identifyFileFromBytes('legacy.xlsx', new Uint8Array(xlsBuf));
    assert.equal(xlsId.detectedType, 'xls');
    assert.equal(xlsId.extensionMismatch, true);
  });

  it('identifies PNG and JPEG images for Layer 4 local OCR', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    assert.equal(identifyFileFromBytes('scan.png', png).detectedType, 'png');
    assert.equal(identifyFileFromBytes('photo.jpeg', jpg).detectedType, 'jpg');
  });

  it('detects UTF-8 BOM, UTF-16 LE, and Windows-1252 text encodings accurately', () => {
    const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf, ...asciiBytes('Code,Name,Amount\n1000,Cash,500\n')]);
    assert.equal(detectTextEncoding(utf8Bom).encoding, 'utf-8');
    assert.ok(decodeBytesWithEncoding(utf8Bom, 'utf-8').startsWith('Code,Name,Amount'));

    const text = 'Code;Name;Amount\n1000;Cash;500\n';
    const utf16Le = new Uint8Array(2 + text.length * 2);
    utf16Le[0] = 0xff;
    utf16Le[1] = 0xfe;
    for (let i = 0; i < text.length; i++) {
      utf16Le[2 + i * 2] = text.charCodeAt(i);
      utf16Le[2 + i * 2 + 1] = 0;
    }
    assert.equal(detectTextEncoding(utf16Le).encoding, 'utf-16le');
    assert.ok(decodeBytesWithEncoding(utf16Le, 'utf-16le').includes('1000;Cash;500'));

    // Windows-1252 euro sign 0x80 (invalid UTF-8)
    const win1252 = new Uint8Array([
      ...asciiBytes('Account;Amount\nCash;'),
      0x80,
      ...asciiBytes(' 1.250,50\n'),
    ]);
    assert.equal(detectTextEncoding(win1252).encoding, 'windows-1252');
    assert.ok(decodeBytesWithEncoding(win1252, 'windows-1252').includes('€'));
  });

  it('rejects empty files, corrupt binaries, and >50 MB files cleanly', () => {
    assert.throws(() => identifyFileFromBytes('empty.csv', new Uint8Array(0)), /empty/i);
    const corrupt = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0xfe, 0x00, 0x00, 0x00, 0x07, 0x08]);
    assert.throws(() => identifyFileFromBytes('corrupt.bin', corrupt), /corrupted|unsupported/i);

    // Fake oversized Uint8Array view without allocating 51MB via defineProperty
    const fakeHuge = new Uint8Array(10);
    Object.defineProperty(fakeHuge, 'length', { value: MAX_INTAKE_FILE_BYTES + 1 });
    assert.throws(() => identifyFileFromBytes('huge.pdf', fakeHuge), /50 MB/i);
  });
});

describe('Layer 6 — Universal international number, date, scale & sign normalisation', () => {
  it('parses every international currency, negative, separator, percentage, and Arabic/Persian digit format', () => {
    const cases: Array<[string, number]> = [
      ['1,234.56', 1234.56],
      ['(1,234.56)', -1234.56],
      ['1,234.56-', -1234.56],
      ['-1,234.56', -1234.56],
      ['1.234,56', 1234.56],
      ['(1.234,56)', -1234.56],
      ['1 234,56', 1234.56],
      ['1\u00A0234,56', 1234.56],
      ["1'234.56", 1234.56],
      ['12,34,567.89', 1234567.89],
      ['$45,000.00', 45000],
      ['€ 12.500,75', 12500.75],
      ['£(9,800.50)', -9800.5],
      ['PKR 450,000', 450000],
      ['Rs. 25,750.25', 25750.25],
      ['AED 120,000', 120000],
      ['SAR 85,400.00', 85400],
      ['₹ 12,34,567.50', 1234567.5],
      ['12.5%', 12.5],
      ['500.00 Dr', 500],
      ['500.00 Cr', -500],
      ['١٢٣٬٤٥٦٫٧٨', 123456.78],
      ['۱۲۳۴۵۶', 123456],
      ['-', 0],
      ['—', 0],
      ['nil', 0],
    ];

    for (const [input, expected] of cases) {
      const parsed = parseUniversalNumber(input);
      assert.ok(
        parsed.value !== null && Math.abs(parsed.value - expected) < 0.001,
        `Failed parsing "${input}": expected ${expected}, got ${parsed.value}`
      );
      // Verify fileParser.parseNumericCell delegates identically
      const delegated = parseNumericCell(input);
      assert.ok(
        delegated !== null && Math.abs(delegated - expected) < 0.001,
        `fileParser.parseNumericCell failed on "${input}"`
      );
    }
  });

  it('detects scale units, strips footnote markers, classifies sections, and parses dates', () => {
    assert.equal(detectScaleFromText("Amounts in USD '000").scale, 'thousands');
    assert.equal(detectScaleFromText('Consolidated Statements (EUR in millions)').scale, 'millions');
    assert.equal(detectScaleFromText('Exact figures in GBP').scale, 'units');

    const stripped = stripFootnoteMarkers('Trade Receivables (Note 12) *');
    assert.equal(stripped.cleanLabel, 'Trade Receivables');
    assert.ok(stripped.markers.length >= 1);

    assert.equal(isSubtotalOrTotalRow('Total Current Assets'), true);
    assert.equal(isSubtotalOrTotalRow('Grand Total'), true);
    assert.equal(isSubtotalOrTotalRow('1010 Cash and Cash Equivalents'), false);

    assert.equal(classifySectionHeading('Trial Balance as at 31 Dec 2025'), 'trial_balance');
    assert.equal(classifySectionHeading('Adjusting Journal Entries (AJE)'), 'aje_schedule');
    assert.equal(classifySectionHeading('IFRS 9 Expected Credit Loss Aging Matrix'), 'ecl_schedule');

    assert.equal(excelSerialToIsoDate(45657), '2024-12-31');
    assert.equal(parseFlexibleDateToIso('31 Dec 2025'), '2025-12-31');
    assert.equal(parseFlexibleDateToIso('12/31/2025'), '2025-12-31');
  });
});

describe('Layer 2 — Spreadsheets (Excel/ODS) & Delimited Text (CSV/TSV/TXT)', () => {
  it('reads hidden sheets, hidden rows, merged headers, multi-row headers, cached formulas, and flags missing formula cache', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Nordic Industrial AB'],
      ["Trial Balance — Amounts in EUR '000 — Period End: 31 Dec 2025"],
      ['', '', 'FY2025', ''],
      ['Account Code', 'Account Name', 'Debit', 'Credit'],
      ['1010', 'Cash & Bank', 250, 0],
      ['1200', 'Trade Receivables (Note 4)', 150, 0],
      ['4000', 'Product Revenue', 0, 400],
      ['', 'Total Trial Balance', 400, 400],
    ]);

    // Merge FY2025 across C3:D3
    ws['!merges'] = [{ s: { r: 2, c: 2 }, e: { r: 2, c: 3 } }];
    // Mark row 5 (1200 Trade Receivables) as hidden
    ws['!rows'] = [];
    ws['!rows'][5] = { hidden: true };
    // Add a formula cell WITH cached value and one WITHOUT cached value
    ws['C5'] = { t: 'n', f: '200+50', v: 250 };
    ws['D6'] = { t: 'n', f: 'SUM(D5:D5)' }; // deliberately missing .v cached value

    XLSX.utils.book_append_sheet(wb, ws, 'Trial Balance');

    // Add a second hidden sheet
    const hiddenWs = XLSX.utils.aoa_to_sheet([
      ['AJE ID', 'Description', 'Amount'],
      ['AJE-1', 'Accrual adjustment', 25],
    ]);
    XLSX.utils.book_append_sheet(wb, hiddenWs, 'Hidden AJEs');
    wb.Workbook = {
      Sheets: [
        { name: 'Trial Balance', Hidden: 0 },
        { name: 'Hidden AJEs', Hidden: 1 },
      ],
    };

    const buf = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    const id = identifyFileFromBytes('nordic_pack.xlsx', buf);
    const doc = parseSpreadsheetBytes(buf, id, {});

    assert.equal(doc.sheets.length, 2);
    assert.equal(doc.sheets[0].hidden, false);
    assert.equal(doc.sheets[1].hidden, true);
    assert.equal(doc.sheets[0].contentKind, 'trial_balance');
    assert.equal(doc.sheets[1].contentKind, 'aje_schedule');
    assert.equal(doc.metadata.currency, 'EUR');
    assert.equal(doc.metadata.scale, 'thousands');
    assert.equal(doc.metadata.periodEnd, '2025-12-31');

    // Multi-row header merged cleanly
    assert.ok(doc.sheets[0].headers.some((h) => h.includes('Debit')));
    // Subtotal separated from account rows
    assert.equal(doc.sheets[0].rows.length, 3);
    assert.equal(doc.sheets[0].subtotalRows.length, 1);
    assert.ok(doc.sheets[0].subtotalCrossChecks.length >= 1);
    assert.ok(doc.sheets[0].subtotalCrossChecks.every((c) => c.matched));

    // Hidden row included by default & flagged
    const hiddenRow = doc.sheets[0].rows.find((r) => String(r.cells['Account Code']) === '1200');
    assert.ok(hiddenRow);
    assert.equal(hiddenRow.isHidden, true);
    assert.ok(doc.sheets[0].formulaMissingCacheCount >= 1);

    // TB balance diagnostic passes
    assert.equal(doc.tbDiagnostic.tested, true);
    assert.equal(doc.tbDiagnostic.balanced, true);
    assert.equal(doc.tbDiagnostic.totalDebits, 400);
    assert.equal(doc.tbDiagnostic.totalCredits, 400);

    // Re-parse with excludeHiddenRows: true drops the hidden row
    const docNoHidden = parseSpreadsheetBytes(buf, id, { excludeHiddenRows: true });
    assert.equal(docNoHidden.sheets[0].rows.length, 2);
  });

  it('parses European semicolon CSV with Windows-1252 euro, junk preamble, quoted newlines, ragged rows & trailing delimiters', () => {
    const csvText = [
      'Alpine Robotics GmbH',
      'Exported from SAP on 2025-12-31 — EUR in thousands',
      '---',
      'Code;Account Name;Balance;;',
      '1010;"Cash &\nBank Accounts";1.200,50;;',
      '1200;Trade Receivables;300,50;',
      '4000;Sales Revenue;(1.501,00);;',
      ';Total;0,00;;',
    ].join('\n');

    const bytes = asciiBytes(csvText);
    const id = identifyFileFromBytes('alpine_tb.csv', bytes);
    const doc = parseDelimitedTextBytes(bytes, id, {});

    assert.equal(doc.detectedDelimiter, ';');
    assert.equal(doc.metadata.scale, 'thousands');
    assert.equal(doc.metadata.currency, 'EUR');
    assert.equal(doc.sheets[0].rows.length, 3);
    assert.equal(doc.sheets[0].subtotalRows.length, 1);
    assert.equal(doc.tbDiagnostic.balanced, true);
    assert.equal(doc.signConvention, 'debit_positive');

    // Layer 7 adapter scales thousands -> exact units and emits Debit/Credit cleanly
    const wsFile = buildParsedWorkspaceFileFromIntake(doc, 'Trial Balance');
    const tbRows = mapParsedFileToTrialBalance(wsFile);
    assert.equal(tbRows.length, 3);
    const cash = tbRows.find((r) => r.accountCode === '1010');
    const rev = tbRows.find((r) => r.accountCode === '4000');
    assert.equal(cash?.debit, 1_200_500);
    assert.equal(rev?.credit, 1_501_000);
  });

  it('parses free-text financial statements with dotted leaders', () => {
    const txt = [
      'Meridian Services Ltd',
      'Income Statement for Year Ended 31 Dec 2025 (USD)',
      'Revenue ............................ 1,250,000',
      'Cost of Sales ...................... (750,000)',
      'Operating Expenses ................. (300,000)',
      'Net Profit ......................... 200,000',
    ].join('\n');
    const bytes = asciiBytes(txt);
    const id = identifyFileFromBytes('statement.txt', bytes);
    const doc = parseDelimitedTextBytes(bytes, id, {});
    assert.equal(doc.sheets[0].layout, 'dotted_leader_free_text');
    assert.ok(doc.sheets[0].rows.length >= 3);
  });
});

describe('Layer 3 — PDF text-layer coordinate table reconstruction', () => {
  it('reconstructs multi-page TB, strips repeated headers/footers/page numbers/diagonal watermarks, merges 2-line wrapped names & detects scanned pages', () => {
    const makeRow = (y: number, cols: Array<[number, string]>, height = 10) =>
      cols.map(([x, str]) => ({ str, x, y, width: str.length * 5.5, height }));

    const page1: PdfExtractedPage = {
      pageNumber: 1,
      width: 612,
      height: 792,
      rotation: 0,
      items: [
        // Running header & diagonal watermark
        ...makeRow(24, [[40, 'Atlas Energy Corp — Confidential Audit Pack']]),
        { str: 'DRAFT', x: 200, y: 400, width: 180, height: 48, angleDeg: 45 },
        // Title & metadata
        ...makeRow(60, [[40, 'Entity: Atlas Energy Corp']]),
        ...makeRow(75, [[40, 'Period End: 31 Dec 2025 | Currency: USD']]),
        ...makeRow(95, [[40, 'Trial Balance']]),
        // Column headers
        ...makeRow(120, [
          [40, 'Code'],
          [110, 'Account Name'],
          [380, 'Debit'],
          [480, 'Credit'],
        ]),
        // Row 1 (2-line wrapped description)
        ...makeRow(140, [
          [40, '1010'],
          [110, 'Cash and Short-Term'],
          [380, '500,000.00'],
          [480, '0.00'],
        ]),
        ...makeRow(151, [[110, 'Operating Deposits']]),
        // Row 2
        ...makeRow(175, [
          [40, '1200'],
          [110, 'Trade Receivables'],
          [380, '250,000.00'],
          [480, '0.00'],
        ]),
        // Page number footer
        ...makeRow(760, [[280, 'Page 1 of 3']]),
      ],
    };

    const page2: PdfExtractedPage = {
      pageNumber: 2,
      width: 612,
      height: 792,
      rotation: 0,
      items: [
        // Same running header & repeated table header on page break
        ...makeRow(24, [[40, 'Atlas Energy Corp — Confidential Audit Pack']]),
        ...makeRow(120, [
          [40, 'Code'],
          [110, 'Account Name'],
          [380, 'Debit'],
          [480, 'Credit'],
        ]),
        ...makeRow(140, [
          [40, '4000'],
          [110, 'Energy Sales Revenue'],
          [380, '0.00'],
          [480, '750,000.00'],
        ]),
        ...makeRow(165, [
          [40, ''],
          [110, 'Total Trial Balance'],
          [380, '750,000.00'],
          [480, '750,000.00'],
        ]),
        ...makeRow(760, [[280, 'Page 2 of 3']]),
      ],
    };

    // Page 3: Scanned image page (no text layer items!)
    const page3: PdfExtractedPage = {
      pageNumber: 3,
      width: 612,
      height: 792,
      rotation: 0,
      items: [],
    };

    const fakeId = {
      fileName: 'atlas_audit_pack.pdf',
      fileSize: 50000,
      declaredExt: 'pdf',
      detectedType: 'pdf' as const,
      extensionMismatch: false,
      isEncryptedZipOrOle: false,
      warnings: [],
    };

    const { document, scannedPages } = reconstructPdfPages([page1, page2, page3], fakeId, {});

    assert.deepEqual(scannedPages, [3]);
    assert.equal(document.metadata.entityName, 'Atlas Energy Corp');
    assert.equal(document.metadata.periodEnd, '2025-12-31');

    const tbSheet = document.sheets.find((s) => s.contentKind === 'trial_balance');
    assert.ok(tbSheet, 'Should route Trial Balance section cleanly');
    assert.equal(tbSheet.rows.length, 3, 'Should merge pages 1 & 2, drop repeated headers/footers/watermarks & exclude Total row');

    const cashRow = tbSheet.rows.find((r) => String(r.cells['Code']) === '1010');
    assert.ok(cashRow);
    assert.ok(
      String(cashRow.cells['Account Name']).includes('Operating Deposits'),
      '2-line wrapped account label should merge cleanly'
    );
    assert.equal(document.tbDiagnostic.balanced, true);
    assert.equal(document.tbDiagnostic.totalDebits, 750_000);
    assert.equal(document.tbDiagnostic.totalCredits, 750_000);
  });

  it('handles RTL Arabic financial lines without reversing word order', () => {
    const page: PdfExtractedPage = {
      pageNumber: 1,
      width: 600,
      height: 800,
      rotation: 0,
      items: [
        { str: 'الحساب', x: 450, y: 100, width: 80, height: 10, dir: 'rtl' },
        { str: 'المبلغ', x: 150, y: 100, width: 60, height: 10, dir: 'rtl' },
        { str: 'النقدية والبنوك', x: 420, y: 125, width: 110, height: 10, dir: 'rtl' },
        { str: '١٢٥٬٠٠٠', x: 150, y: 125, width: 60, height: 10, dir: 'ltr' },
      ],
    };
    const fakeId = {
      fileName: 'arabic_tb.pdf',
      fileSize: 12000,
      declaredExt: 'pdf',
      detectedType: 'pdf' as const,
      extensionMismatch: false,
      isEncryptedZipOrOle: false,
      warnings: [],
    };
    const { document } = reconstructPdfPages([page], fakeId, {});
    assert.ok(document.sheets[0].rows.length >= 1);
    const vals = Object.values(document.sheets[0].rows[0].cells);
    assert.ok(vals.includes(125000), 'Arabic-Indic numeral should normalise to 125000');
  });
});

describe('Layer 4 — OCR sheet builder safety rules (never guesses unreadable numbers)', () => {
  it('assigns lower OCR confidence, leaves garbled numbers strictly null, and flags unreadable columns', () => {
    const sheet = buildOcrSheetFromLines({
      id: 'ocr-1',
      fileName: 'scanned_tb.png',
      pageLabel: 'Image OCR',
      lines: [
        { text: 'Account Name   Debit   Credit', confidence: 78 },
        { text: 'Cash at Bank   12,500.00   0.00', confidence: 76 },
        { text: 'Trade Payables   0.00   12,?0O.00', confidence: 48 },
      ],
    });

    assert.equal(sheet.ocrDerived, true);
    assert.ok(sheet.confidence < 0.85, 'OCR confidence should be lower than native extraction');
    const garbledRow = sheet.rows.find((r) => String(r.cells['Account Name']).includes('Trade Payables'));
    assert.ok(garbledRow);
    assert.equal(garbledRow.cells['Credit'], null, 'Unreadable OCR token must stay null — never guessed');
    assert.ok(garbledRow.unreadableCols?.includes('Credit'), 'Must flag unreadable column');
  });
});

describe('End-to-end pipeline orchestrator (Node local execution, zero server/API key)', () => {
  it('runs full pipeline from raw bytes -> Layer 7 document -> Workspace ParsedWorkspaceFile', async () => {
    const csv = [
      'Entity: Zenith Logistics Ltd',
      'Period End: 2025-12-31',
      'Currency: GBP',
      'Code,Account Name,Debit,Credit',
      '1010,Cash,100000,0',
      '2010,Payables,0,40000',
      '3010,Equity,0,60000',
    ].join('\n');

    const doc = await parseBytesThroughIntakePipeline('zenith.csv', asciiBytes(csv));
    assert.equal(doc.metadata.entityName, 'Zenith Logistics Ltd');
    assert.equal(doc.metadata.currency, 'GBP');
    assert.equal(doc.metadata.periodEnd, '2025-12-31');
    assert.equal(doc.tbDiagnostic.balanced, true);

    const parsed = buildParsedWorkspaceFileFromIntake(doc, 'Trial Balance');
    const tb = mapParsedFileToTrialBalance(parsed);
    assert.equal(tb.length, 3);
    assert.equal(tb.reduce((s, r) => s + r.debit, 0), 100000);
    assert.equal(tb.reduce((s, r) => s + r.credit, 0), 100000);
  });
});
