import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  checkBackendHealth,
  extractPdfViaMultimodalApi,
  mapParsedFileToTrialBalance,
  PdfMultimodalExtractionError,
} from '../src/engines/fileParser';
import {
  sanitizeAccountName,
  sanitizeStructuredPdfExtraction,
  validateStructuredPdfCompleteness,
  type StructuredAuditPdfExtraction,
} from '../src/engines/structuredPdfSchema';
import { parseAuditPackFromFile } from '../src/engines/auditPackParser';
import { buildFinalFixingStudio, buildFixedAuditPackagePayload } from '../src/engines/auditFixing';
import { calculateISA320Materiality, runISA240JournalTests, type TrialBalanceRow } from '../src/engines/audit';
import { validateBeforeExport } from '../src/engines/exportSanityGate';
import { exportReportToPDF, exportTableToCSV, normalizePdfText } from '../src/engines/exportEngine';
import { runAccountingEngine } from '../src/engine/accountingEngine';
import { identifyFileFromBytes } from '../src/intake/layer1Identify';
import { parseDelimitedTextBytes, parseSpreadsheetBytes } from '../src/intake/layer2Tabular';
import { buildParsedWorkspaceFileFromIntake } from '../src/intake/pipeline';
import { VANGUARD_EXACT_35_TB } from './fixtures/vanguardExact35';
import { VANGUARD_DRAFT_TRIAL_BALANCE, VANGUARD_AJES } from './fixtures/f10Vanguard';
import {
  buildFinancialDatasetFromTrialBalance,
  runDualColumnAuditAnalysis,
  type StructuredAjeItem,
} from '../src/engines/financialAnalysis';

const FAST_RETRY_OPTIONS = {
  maxAttempts: 3,
  healthPollIntervalMs: 5,
  healthMaxWaitMs: 25,
  backoffBaseMs: 5,
};

function makeAureliaStructuredPdfFixture(): StructuredAuditPdfExtraction {
  return {
    engagement_metadata: {
      client_name: 'Aurelia MedTech & Robotics GmbH',
      engagement_id: 'AUD-2025-AMR-01',
      currency: 'USD',
      framework: 'IFRS',
      period_end: '2025-12-31',
      audit_period: 'Year Ended December 31, 2025 (FY2025)',
      fiscal_year: 'FY2025',
      partner: 'Henrik Lindholm',
      manager: 'Priya Nair, ACCA',
      senior: 'David K. Osei',
      preparer: 'David K. Osei',
      client_ceo: 'Dr. Viktor Krauss',
      client_cfo: 'Renata Varga',
      client_controller: 'Tobias Brehm',
      governance: 'Audit Committee',
      overall_risk: 'High',
      management_bonus_triggers: 'PBT >= $5.0M',
    },
    materiality: {
      benchmark_name: 'Profit Before Tax (5.0%)',
      benchmark_pbt: 5400000,
      overall_materiality: 270000,
      performance_materiality: 175500,
      clearly_trivial: 13500,
      specific_materiality: 50000,
      rationale: '5.0% of Unadjusted PBT',
    },
    trial_balance: [
      { account_code: '1010', account_name: 'Operating Cash - Deutsche Bank (FY2024 Audited FY2025 Unadj.)', fs_mapping: 'Current Assets', prior_balance: 2850000, unadjusted_balance: 3210000 },
      { account_code: '1020', account_name: 'Payroll & Tax Escrow Account', fs_mapping: 'Current Assets', prior_balance: 420000, unadjusted_balance: 500000 },
      { account_code: '1030', account_name: 'Restricted Escrow Cash (Non-Current)', fs_mapping: 'Non-Current Assets', prior_balance: 450000, unadjusted_balance: 450000 },
      { account_code: '1110', account_name: 'Trade Accounts Receivable - Gross', fs_mapping: 'Current Assets', prior_balance: 7800000, unadjusted_balance: 9320000 },
      { account_code: '1120', account_name: 'Allowance for Expected Credit Losses (ECL)', fs_mapping: 'Current Assets', prior_balance: -140000, unadjusted_balance: -160000 },
      { account_code: '1150', account_name: 'Officer / Related-Party Loan Receivable (CEO)', fs_mapping: 'Current Assets', prior_balance: 0, unadjusted_balance: 320000 },
      { account_code: '1210', account_name: 'Raw Materials Inventory', fs_mapping: 'Current Assets', prior_balance: 1950000, unadjusted_balance: 2100000 },
      { account_code: '1220', account_name: 'Work-in-Progress (WIP) Inventory', fs_mapping: 'Current Assets', prior_balance: 1400000, unadjusted_balance: 1640000 },
      { account_code: '1230', account_name: 'Finished Goods Inventory', fs_mapping: 'Current Assets', prior_balance: 2450000, unadjusted_balance: 2860000 },
      { account_code: '1240', account_name: 'Inventory Valuation Allowance', fs_mapping: 'Current Assets', prior_balance: -95000, unadjusted_balance: -120000 },
      { account_code: '1310', account_name: 'Prepaid Expenses & Supplier Advances', fs_mapping: 'Current Assets', prior_balance: 610000, unadjusted_balance: 680000 },
      { account_code: '1510', account_name: 'Property, Plant & Equipment - Cost', fs_mapping: 'Non-Current Assets', prior_balance: 14800000, unadjusted_balance: 16400000 },
      { account_code: '1520', account_name: 'Accumulated Depreciation - PPE', fs_mapping: 'Non-Current Assets', prior_balance: -4150000, unadjusted_balance: -4850000 },
      { account_code: '1610', account_name: 'Capitalized R&D & Intangible Assets', fs_mapping: 'Non-Current Assets', prior_balance: 3500000, unadjusted_balance: 4200000 },
      { account_code: '2010', account_name: 'Trade Accounts Payable', fs_mapping: 'Current Liabilities', prior_balance: -3900000, unadjusted_balance: -4280000 },
      { account_code: '2110', account_name: 'Accrued Expenses & Payroll Liabilities', fs_mapping: 'Current Liabilities', prior_balance: -1750000, unadjusted_balance: -1920000 },
      { account_code: '2150', account_name: 'Deferred Revenue / Contract Liabilities', fs_mapping: 'Current Liabilities', prior_balance: -1200000, unadjusted_balance: -1450000 },
      { account_code: '2130', account_name: 'Current Income Tax Payable', fs_mapping: 'Current Liabilities', prior_balance: -580000, unadjusted_balance: -640000 },
      { account_code: '2405', account_name: 'Current Portion of Term Debt', fs_mapping: 'Current Liabilities', prior_balance: -1200000, unadjusted_balance: -1200000 },
      { account_code: '2510', account_name: 'Syndicated Term Loan - Non-Current (Nordic MedBank)', fs_mapping: 'Non-Current Liabilities', prior_balance: -10200000, unadjusted_balance: -9000000 },
      { account_code: '2610', account_name: 'Deferred Tax Liability', fs_mapping: 'Non-Current Liabilities', prior_balance: -815000, unadjusted_balance: -872000 },
      { account_code: '3010', account_name: 'Common Share Capital', fs_mapping: 'Equity', prior_balance: -4500000, unadjusted_balance: -4500000 },
      { account_code: '3020', account_name: 'Share Premium & Capital Reserves', fs_mapping: 'Equity', prior_balance: -2800000, unadjusted_balance: -2800000 },
      { account_code: '3110', account_name: 'Retained Earnings (Opening)', fs_mapping: 'Equity', prior_balance: -2900000, unadjusted_balance: -5500000 },
      { account_code: '4010', account_name: 'Product Sales - Surgical Robotics', fs_mapping: 'Revenue', prior_balance: -21500000, unadjusted_balance: -28400000 },
      { account_code: '4020', account_name: 'Service & Multi-Year Maintenance Revenue', fs_mapping: 'Revenue', prior_balance: -5400000, unadjusted_balance: -6200000 },
      { account_code: '4030', account_name: 'Consumables & Reagents Revenue', fs_mapping: 'Revenue', prior_balance: -3680000, unadjusted_balance: -3650000 },
      { account_code: '4090', account_name: 'Sales Returns & Allowances', fs_mapping: 'Revenue', prior_balance: 380000, unadjusted_balance: 450000 },
      { account_code: '5010', account_name: 'Direct Materials & Manufacturing COGS', fs_mapping: 'Cost of Sales', prior_balance: 16400000, unadjusted_balance: 17900000 },
      { account_code: '5020', account_name: 'Direct Labor & Production Overhead', fs_mapping: 'Cost of Sales', prior_balance: 3520000, unadjusted_balance: 3840000 },
      { account_code: '5030', account_name: 'Warranty & Logistics COGS', fs_mapping: 'Cost of Sales', prior_balance: 980000, unadjusted_balance: 1100000 },
      { account_code: '6010', account_name: 'Research & Development Expense', fs_mapping: 'Operating Expenses', prior_balance: 2050000, unadjusted_balance: 2250000 },
      { account_code: '6110', account_name: 'Sales & Marketing Expense', fs_mapping: 'Operating Expenses', prior_balance: 2240000, unadjusted_balance: 2480000 },
      { account_code: '6210', account_name: 'General & Administrative Expense', fs_mapping: 'Operating Expenses', prior_balance: 1750000, unadjusted_balance: 1880000 },
      { account_code: '6310', account_name: 'Depreciation & Amortization Expense', fs_mapping: 'Operating Expenses', prior_balance: 760000, unadjusted_balance: 800000 },
      { account_code: '7010', account_name: 'Gross Interest Expense - Syndicated Loan', fs_mapping: 'Finance Costs', prior_balance: 740000, unadjusted_balance: 710200 },
      { account_code: '7050', account_name: 'Net Foreign Exchange Loss & Bank Fees', fs_mapping: 'Finance Costs', prior_balance: 410000, unadjusted_balance: 1439800 },
      { account_code: '8010', account_name: 'Current & Deferred Income Tax Expense', fs_mapping: 'Income Tax', prior_balance: 880000, unadjusted_balance: 1012000 },
    ],
    isa240_journals: [],
    ecl_aging_matrix: [],
    unrecorded_liabilities: [],
    inventory_and_fixed_assets: [],
    audit_adjustments: [
      { aje_id: 'AJE-01', area: 'Revenue Cutoff', standard: 'IFRS 15', description: 'Bill-and-hold reversal', debit_account: '4010', credit_account: '1110', amount: 620000, pbt_impact: -330000, revenue_impact: -620000, cogs_impact: -290000, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Booked' },
      { aje_id: 'AJE-02', area: 'Maintenance Deferral', standard: 'IFRS 15', description: 'Defer upfront maintenance', debit_account: '4020', credit_account: '2150', amount: 270000, pbt_impact: -270000, revenue_impact: -270000, cogs_impact: 0, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Booked' },
      { aje_id: 'AJE-03', area: 'Inventory Obsolescence', standard: 'IAS 2', description: 'Booked inventory reserve', debit_account: '5010', credit_account: '1240', amount: 640000, pbt_impact: -640000, revenue_impact: 0, cogs_impact: 640000, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Booked' },
      { aje_id: 'AJE-04', area: 'IFRS 9 ECL', standard: 'IFRS 9', description: 'Booked ECL allowance', debit_account: '6210', credit_account: '1120', amount: 240000, pbt_impact: -240000, revenue_impact: 0, cogs_impact: 0, opex_impact: 240000, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Booked' },
      { aje_id: 'AJE-05', area: 'Accrued Fees', standard: 'IAS 37', description: 'Booked legal/audit accrual', debit_account: '6210', credit_account: '2110', amount: 160000, pbt_impact: -160000, revenue_impact: 0, cogs_impact: 0, opex_impact: 160000, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Booked' },
      { aje_id: 'AJE-06', area: 'Cash Cutoff', standard: 'IAS 7', description: 'Reverse window-dressing deposit', debit_account: '1110', credit_account: '1010', amount: 610000, pbt_impact: 0, revenue_impact: 0, cogs_impact: 0, opex_impact: 0, cash_impact: -610000, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-07', area: 'Post-Year-End Returns', standard: 'IFRS 15', description: 'Reverse Jan 2026 credit memo', debit_account: '4010', credit_account: '1110', amount: 400400, pbt_impact: -250400, revenue_impact: -400400, cogs_impact: -150000, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-08', area: 'Idle WIP Overhead', standard: 'IAS 2', description: 'Expense idle factory capacity', debit_account: '5010', credit_account: '1220', amount: 417000, pbt_impact: -417000, revenue_impact: 0, cogs_impact: 417000, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-09', area: 'Unrecorded Payables', standard: 'IAS 37', description: 'Accrue Dec 2025 invoices', debit_account: '6210', credit_account: '2010', amount: 278500, pbt_impact: -278500, revenue_impact: 0, cogs_impact: 0, opex_impact: 278500, cash_impact: 0, unrecorded_payables_cash_impact: 278500, client_status: 'Unadjusted' },
      { aje_id: 'AJE-10', area: 'Restricted Cash Reclass', standard: 'IAS 7.48', description: 'Reclassify litigation escrow to 1710', debit_account: '1710', credit_account: '1030', amount: 450000, pbt_impact: 0, revenue_impact: 0, cogs_impact: 0, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-11', area: 'Premature R&D Cap', standard: 'IAS 38', description: 'Expense early research', debit_account: '6010', credit_account: '1610', amount: 260000, pbt_impact: -260000, revenue_impact: 0, cogs_impact: 0, opex_impact: 260000, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-12', area: 'IFRS 9 ECL Shortfall', standard: 'IFRS 9', description: 'Remaining ECL shortfall', debit_account: '6210', credit_account: '1120', amount: 346275, pbt_impact: -346275, revenue_impact: 0, cogs_impact: 0, opex_impact: 346275, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-13', area: 'Warranty & PPE Repairs', standard: 'IAS 37 / IAS 16', description: 'Warranty + routine repairs', debit_account: '6210', credit_account: '2110', amount: 308000, pbt_impact: -308000, revenue_impact: 0, cogs_impact: 0, opex_impact: 308000, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-14', area: 'Inventory NRV Write-Down', standard: 'IAS 2', description: 'Shrinkage & NRV write-down', debit_account: '5010', credit_account: '1240', amount: 460000, pbt_impact: -460000, revenue_impact: 0, cogs_impact: 460000, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      // Deliberately test IAS 1.74 guard: even if an upstream extraction pointed IAS 1.74 at 2150 (which is Deferred Revenue!),
      // CalcuAudit MUST redirect IAS 1.74 to 2410 Current Portion of Long-Term Debt (Default) and NEVER touch 2150 Deferred Revenue!
      { aje_id: 'AJE-15', area: 'Debt Covenant Breach Reclassification', standard: 'IAS 1.74', description: 'Reclassify term loan in default to current', debit_account: '2510', credit_account: '2150', amount: 9000000, pbt_impact: 0, revenue_impact: 0, cogs_impact: 0, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
    ],
    covenants_and_completion: {
      lender_name: 'Nordic MedBank Syndicated Facility',
      loan_account_code: '2510',
      min_interest_coverage: 5.0,
      min_cash: 3000000,
      max_debt_to_equity: null,
      related_party_restriction: true,
      related_party_loan_account: '1150',
      unauthorized_officer_loan_amount: 320000,
      unauthorized_officer_loan_description: 'Unauthorized CEO loan (GL 1150)',
      long_term_debt_amount: 9000000,
      unrecorded_payables_total: 278500,
      completion_gate_status: 'Blocked',
      total_da: 2050000,
    },
  };
}

test('Sprint 1.1: Silent PDF regex fallback is disabled; Multimodal API auto-retries once and throws explicit error on failure', async () => {
  // 1. parseAuditPackFromFile MUST reject a PDF lacking structuredPdfData (NEVER regex-scrape!)
  assert.throws(
    () =>
      parseAuditPackFromFile({
        id: 'pdf-no-structured',
        fileName: 'corrupt_regex_attempt.pdf',
        ext: 'pdf',
        mimeType: 'application/pdf',
        sizeBytes: 50000,
        uploadedAt: '2026-12-10T00:00:00.000Z',
        documentType: 'Trial Balance',
        pageOrSheetCount: 4,
        sheetOrSourceLabel: 'PDF',
        rawText: '1010 | Cash | 1000 | 0',
        headers: [],
        rows: [],
        extractedFields: [],
        warnings: [],
      }),
    (err: unknown) => err instanceof PdfMultimodalExtractionError && err.retryable === true
  );

  // 2. extractPdfViaMultimodalApi auto-retries ONCE and succeeds when attempt 2 returns valid JSON
  const fakePdfBytes = new TextEncoder().encode('%PDF-1.4\n%fake-pdf-body');
  const fakePdfFile = new File([fakePdfBytes], 'aurelia_pack.pdf', { type: 'application/pdf' });
  const aureliaFixture = makeAureliaStructuredPdfFixture();

  let extractCalls = 0;
  const retrySuccessFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/api/health')) {
      return new Response(JSON.stringify({ ok: true, status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    extractCalls++;
    if (extractCalls === 1) {
      return new Response(JSON.stringify({ error: 'Transient 503 timeout' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({ ok: true, model: 'gemini-4-hydrogen', data: aureliaFixture }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as unknown as typeof fetch;

  const parsed = await extractPdfViaMultimodalApi(
    fakePdfFile,
    'Trial Balance',
    undefined,
    retrySuccessFetch,
    FAST_RETRY_OPTIONS
  );
  assert.equal(extractCalls, 2, 'Must automatically retry after transient failure');
  assert.equal(parsed.structuredPdfData?.engagement_metadata.client_name, 'Aurelia MedTech & Robotics GmbH');
  // Header text "(FY2024 Audited FY2025 Unadj.)" must be stripped cleanly from account_name
  assert.equal(
    parsed.structuredPdfData?.trial_balance[0].account_name,
    'Operating Cash - Deutsche Bank'
  );

  // 3. When all 3 attempts fail, throws PdfMultimodalExtractionError (NEVER returns $0.00 rows)
  let failCalls = 0;
  const alwaysFailFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/api/health')) {
      return new Response(JSON.stringify({ ok: false }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    failCalls++;
    return new Response(JSON.stringify({ error: 'Upstream unavailable' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;

  await assert.rejects(
    () =>
      extractPdfViaMultimodalApi(
        fakePdfFile,
        'Trial Balance',
        undefined,
        alwaysFailFetch,
        FAST_RETRY_OPTIONS
      ),
    (err: unknown) => err instanceof PdfMultimodalExtractionError && err.retryable === true
  );
  assert.equal(failCalls, 3);

  // 4. Sanitizer & Completeness Validator catch header pollution, Unnamed-Entity, and dropped OpEx pages
  assert.equal(
    sanitizeAccountName('Operating Cash (FY2024 Audited FY2025 Unadj.)'),
    'Operating Cash'
  );
  const sanitized = sanitizeStructuredPdfExtraction(aureliaFixture as unknown as Record<string, unknown>);
  assert.equal(
    ((sanitized.trial_balance as Array<{ account_name: string }>)[0]).account_name,
    'Operating Cash - Deutsche Bank'
  );
  const brokenPayload = {
    ...aureliaFixture,
    engagement_metadata: { ...aureliaFixture.engagement_metadata, client_name: 'Unnamed-Entity' },
    trial_balance: aureliaFixture.trial_balance.filter((r) => !r.account_code.startsWith('6')),
  };
  const compCheck = validateStructuredPdfCompleteness(brokenPayload);
  assert.equal(compCheck.complete, false);
  assert.ok(compCheck.reasons.some((r) => /Unnamed-Entity/i.test(r)));
  assert.ok(compCheck.reasons.some((r) => /Operating Expenses/i.test(r)));
});

test('Sprint 1.2: Native deterministic CSV (comma/semicolon/pipe/tab + parentheses) & Multi-Sheet XLSX parse into canonical store', () => {
  // 1. Semicolon-delimited CSV with quoted commas, parentheses for credits, and flexible headers (Nominal Code, Particulars, Closing Balance)
  const semiCsv = [
    'Entity: Alpine Precision Components AG',
    'Period End: 2025-12-31',
    'Nominal Code;Particulars;FY2024 Audited;FY2025 Unadj. Closing Balance',
    '1010;"Operating Cash, Zurich";800000;1,250,000.00',
    '1110;"Trade Receivables, Gross";900000;1,150,000.00',
    '2010;Trade Accounts Payable;(400,000.00);(600,000.00)',
    '3010;Share Capital;(1,000,000.00);(1,000,000.00)',
    '4010;Precision Systems Revenue;(3,200,000.00);(4,800,000.00)',
    '5010;Direct Manufacturing Cost;1,900,000.00;2,700,000.00',
    '6010;Operating & R&D Expenses;800,000.00;1,100,000.00',
    '7010;Interest Expense;100,000.00;120,000.00',
    '8010;Income Tax Expense;100,000.00;80,000.00',
    'TOTAL;Total Trial Balance;0.00;0.00',
  ].join('\n');

  const csvBytes = new TextEncoder().encode(semiCsv);
  const csvId = identifyFileFromBytes('alpine_tb.csv', csvBytes);
  const csvIntake = parseDelimitedTextBytes(csvBytes, csvId);
  assert.equal(csvIntake.detectedDelimiter, ';');
  const csvWorkspaceFile = buildParsedWorkspaceFileFromIntake(csvIntake, 'Trial Balance');
  const csvTb = mapParsedFileToTrialBalance(csvWorkspaceFile);
  assert.equal(csvTb.length, 9, 'Must exclude TOTAL row and keep all 9 GL accounts');
  // Verify FY2025 Unadj. Closing Balance (NOT FY2024 Audited!) was mapped as current balance
  assert.equal(csvTb.find((r) => r.accountCode === '4010')?.credit, 4800000);
  assert.equal(csvTb.find((r) => r.accountCode === '1010')?.debit, 1250000);
  const csvPack = parseAuditPackFromFile(csvWorkspaceFile);
  assert.equal(csvPack.ingestionHealth.isBalanced, true);
  assert.equal(csvPack.dualColumnAnalysis.unadjustedAnalysis.summary.revenue, 4800000);

  // 2. Multi-sheet XLSX where Sheet 1 is Cover/Notes and Sheet 2 is the actual Trial Balance with preamble, blank rows, and subtotal row
  const wb = XLSX.utils.book_new();
  const coverSheet = XLSX.utils.aoa_to_sheet([
    ['Company Name', 'Vanguard ColdChain Logistics Inc.'],
    ['Document', 'FY2025 Audit Working Workbook'],
    ['Notes', 'Trial Balance is located on Sheet 2 (FY2025 Ledger)'],
  ]);
  XLSX.utils.book_append_sheet(wb, coverSheet, 'Cover Notes');

  const tbAoa: (string | number)[][] = [
    ['Vanguard ColdChain Logistics Inc. — Unadjusted Trial Balance'],
    [''],
    ['GL Code', 'Particulars', 'FS Category', 'Dr', 'Cr'],
    ...VANGUARD_EXACT_35_TB.map((r) => [r.accountCode, r.accountName, r.fsCategory, r.debit, r.credit]),
    ['', '', '', '', ''],
    ['TOTAL', 'Grand Total', '', 68950000, 68950000],
  ];
  const tbSheet = XLSX.utils.aoa_to_sheet(tbAoa);
  XLSX.utils.book_append_sheet(wb, tbSheet, 'FY2025 Ledger');

  const xlsxBuf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const xlsxBytes = new Uint8Array(xlsxBuf);
  const xlsxId = identifyFileFromBytes('vanguard_fy2025.xlsx', xlsxBytes);
  const xlsxIntake = parseSpreadsheetBytes(xlsxBytes, xlsxId);
  const xlsxWorkspaceFile = buildParsedWorkspaceFileFromIntake(xlsxIntake, 'Trial Balance');
  const xlsxTb = mapParsedFileToTrialBalance(xlsxWorkspaceFile);

  assert.equal(xlsxTb.length, 35, 'Multi-sheet XLSX must locate Sheet 2 and extract all 35 Vanguard GL accounts (ignoring blank/subtotal rows)');
  const vanguardPack = parseAuditPackFromFile(xlsxWorkspaceFile);
  assert.equal(vanguardPack.ingestionHealth.isBalanced, true);
  assert.equal(vanguardPack.ingestionHealth.debitCreditVariance, 0);
  // 2150 Deferred Revenue / Current Tax & Payroll must NOT be misclassified as Short-Term Debt
  assert.equal(vanguardPack.trialBalance.find((r) => r.accountCode === '2150')?.fsCategory, 'Other Current Liabilities');
  const vanguardGate = validateBeforeExport({
    trialBalanceRows: vanguardPack.trialBalance,
    currency: 'USD',
  });
  assert.equal(vanguardGate.passed, true, `Vanguard XLSX sanity gate failed: ${vanguardGate.summary}`);
});

test('Sprint 1.3 & 1.5: Aurelia MedTech FY2025 Regression + IAS 1.74 posts strictly to 2410 (NEVER 2150 Deferred Revenue) + 1710/2410 dynamic append', () => {
  const sanitized = sanitizeStructuredPdfExtraction(
    makeAureliaStructuredPdfFixture() as unknown as Record<string, unknown>
  ) as unknown as StructuredAuditPdfExtraction;

  const pack = parseAuditPackFromFile({
    id: 'pdf-aurelia-sprint1',
    fileName: 'aurelia_medtech_fy2025.pdf',
    ext: 'pdf',
    mimeType: 'application/pdf',
    sizeBytes: 185000,
    uploadedAt: '2026-12-10T00:00:00.000Z',
    documentType: 'Trial Balance',
    pageOrSheetCount: 14,
    sheetOrSourceLabel: 'Gemini Multimodal Structured JSON',
    rawText: '',
    headers: [],
    rows: [],
    extractedFields: [],
    warnings: [],
    structuredPdfData: sanitized,
    extractionEngine: 'Gemini Multimodal Structured JSON (gemini-4-hydrogen)',
  });

  // 1. Entity Name, Complete 38 GL rows (incl. 1150 & 5030–8010), FY2025 Unadj Revenue = $37.8M (NOT FY2024 $30.2M)
  assert.equal(pack.client.name, 'Aurelia MedTech & Robotics GmbH');
  assert.equal(pack.trialBalance.length, 38);
  assert.ok(pack.trialBalance.some((r) => r.accountCode === '1150'));
  assert.ok(pack.trialBalance.some((r) => r.accountCode === '5030'));
  assert.ok(pack.trialBalance.some((r) => r.accountCode === '8010'));
  assert.equal(pack.dualColumnAnalysis.unadjustedAnalysis.summary.revenue, 37800000);
  assert.equal(pack.dualColumnAnalysis.unadjustedAnalysis.summary.profitBeforeTax, 5400000);
  assert.equal(pack.dualColumnAnalysis.bookedDraftAnalysis.summary.profitBeforeTax, 3760000);
  assert.equal(pack.dualColumnAnalysis.fullyAdjustedAnalysis.summary.profitBeforeTax, 1439825);

  // 2. IAS 1.74 AJE MUST credit 2410 Current Portion of Long-Term Debt (Default) — NEVER 2150 Deferred Revenue!
  const aje15 = pack.findings.find((f) => f.id === 'AJE-15');
  assert.ok(aje15, 'AJE-15 IAS 1.74 finding must exist');
  const crLine = aje15.adjustmentLines?.find((l) => l.credit > 0);
  assert.equal(crLine?.accountCode, '2410');
  assert.equal(crLine?.accountName, 'Current Portion of Long-Term Debt (Default)');
  assert.equal(crLine?.fsCategory, 'Short-Term Borrowings');

  // 3. Final Fixing Studio posts ALL 15 AJEs cleanly, dynamically appending 1710 and 2410 without touching 2150 Deferred Revenue
  const matResult = calculateISA320Materiality(pack.materiality);
  const fixing = buildFinalFixingStudio({
    client: pack.client,
    engagement: pack.engagement,
    sourceFileName: 'aurelia_medtech_fy2025.pdf',
    originalTrialBalance: pack.trialBalance,
    findings: pack.findings,
    workingPapers: pack.workingPapers,
    appliedFixIds: pack.findings.map((f) => f.id),
    materialityResult: matResult,
    covenantBreaches: pack.covenantBreaches,
  });

  assert.equal(fixing.unbalancedAjeErrors.length, 0);
  assert.equal(fixing.afterMetrics.tbBalanced, true);
  assert.equal(fixing.afterMetrics.tbDifference, 0);

  // Verify 2410 dynamically appended with $9,000,000 Cr and 2510 zeroed out
  const row2410 = fixing.fixedTrialBalance.find((r) => r.accountCode === '2410');
  assert.ok(row2410, '2410 Current Portion of Long-Term Debt (Default) must be dynamically appended to Fixed TB');
  assert.equal(row2410.isAddedAccount, true);
  assert.equal(row2410.finalCredit, 9000000);
  const row2510 = fixing.fixedTrialBalance.find((r) => r.accountCode === '2510');
  assert.equal(row2510?.finalCredit, 0);

  // Verify 2150 Deferred Revenue ONLY received AJE-02 ($270,000), NEVER AJE-15 ($9,000,000)!
  const row2150 = fixing.fixedTrialBalance.find((r) => r.accountCode === '2150');
  assert.equal(row2150?.finalCredit, 1720000, '2150 Deferred Revenue must equal 1,450,000 + 270,000 AJE-02 = 1,720,000 (NEVER +9,000,000 debt!)');
  assert.equal(row2150?.appliedAjeCodes.includes('AJE-15'), false);

  // Verify 1710 Non-Current Restricted Cash dynamically appended ($450,000 Dr) without touching 1610
  const row1710 = fixing.fixedTrialBalance.find((r) => r.accountCode === '1710');
  assert.ok(row1710, '1710 Non-Current Restricted Cash must be dynamically appended');
  assert.equal(row1710.finalDebit, 450000);

  // 4. Accounting Engine classifies 2150 Deferred Revenue as Other Current Liabilities (NOT Short-Term Debt)
  const engineRes = runAccountingEngine({
    engagement: {
      entityName: 'Aurelia MedTech & Robotics GmbH',
      engagementId: 'AUD-2025-AMR-01',
      currency: 'USD',
      framework: 'IFRS',
      auditPeriod: 'FY2025',
      fiscalYear: 'FY2025',
      partner: 'Henrik Lindholm',
      manager: 'Priya Nair, ACCA',
      senior: 'David K. Osei',
      governance: 'Audit Committee',
      overallRisk: 'High',
      bonusTrigger: 'PBT >= $5.0M',
    },
    materiality: {
      benchmarkName: 'Profit Before Tax (5.0%)',
      benchmarkAmount: 5400000,
      overallMateriality: 270000,
      performanceMateriality: 175500,
      clearlyTrivial: 13500,
      specificMateriality: 50000,
    },
    trialBalance: sanitized.trial_balance.map((r) => ({
      accountCode: r.account_code,
      accountName: r.account_name,
      fsMapping: r.fs_mapping,
      priorBalance: r.prior_balance,
      unadjustedBalance: r.unadjusted_balance,
    })),
    isa240Journals: [],
    eclAgingMatrix: [],
    unrecordedLiabilities: [],
    inventoryAndPpe: [],
    auditAdjustments: [],
  });
  // Only 2405 ($1,200,000) is ST Debt; 2150 Deferred Revenue ($1,450,000) is NOT ST Debt
  assert.equal(engineRes.unadjusted.shortTermDebt, 1200000);

  // 5. Mandatory Pre-Export Sanity Gate PASSES cleanly on Fixed TB + PDF Package Payload
  assert.equal(fixing.sanityGate.passed, true, `Expected Aurelia sanity gate to pass: ${fixing.sanityGate.summary}`);
  const pdfPayload = buildFixedAuditPackagePayload({
    engagement: pack.engagement,
    currency: 'USD',
    sourceLabel: 'aurelia_medtech_fy2025.pdf',
    fixingResult: fixing,
  });
  assert.equal(pdfPayload.sanityGate?.passed, true);
});

test('Sprint 1.4: Mandatory Pre-Export Accounting Sanity Gates BLOCK corrupted outputs (negative Cash/Inventory, dropped P&L, snapshot mismatch, trailing $)', () => {
  const cleanTb: TrialBalanceRow[] = [
    { accountCode: '1010', accountName: 'Operating Cash', fsCategory: 'Cash & Equivalents', debit: 1000000, credit: 0, priorYearNet: 0 },
    { accountCode: '1110', accountName: 'Trade Receivables - Gross', fsCategory: 'Trade Receivables', debit: 800000, credit: 0, priorYearNet: 0 },
    { accountCode: '1120', accountName: 'Allowance for ECL', fsCategory: 'Trade Receivables', debit: 0, credit: 50000, priorYearNet: 0 },
    { accountCode: '1210', accountName: 'Raw Materials Inventory', fsCategory: 'Inventory', debit: 600000, credit: 0, priorYearNet: 0 },
    { accountCode: '2010', accountName: 'Trade Payables', fsCategory: 'Trade Payables', debit: 0, credit: 700000, priorYearNet: 0 },
    { accountCode: '3010', accountName: 'Share Capital', fsCategory: 'Share Capital & Reserves', debit: 0, credit: 1150000, priorYearNet: 0 },
    { accountCode: '4010', accountName: 'Product Revenue', fsCategory: 'Revenue', debit: 0, credit: 3000000, priorYearNet: 0 },
    { accountCode: '5010', accountName: 'Cost of Sales', fsCategory: 'Cost of Sales', debit: 1500000, credit: 0, priorYearNet: 0 },
    { accountCode: '6010', accountName: 'Operating Expenses', fsCategory: 'Operating Expenses', debit: 800000, credit: 0, priorYearNet: 0 },
    { accountCode: '7010', accountName: 'Interest Expense', fsCategory: 'Finance Costs', debit: 100000, credit: 0, priorYearNet: 0 },
    { accountCode: '8010', accountName: 'Income Tax Expense', fsCategory: 'Income Tax', debit: 100000, credit: 0, priorYearNet: 0 },
  ];

  // Baseline clean TB passes (and legitimate contra-asset 1120 Allowance for ECL credit does NOT falsely block!)
  const cleanGate = validateBeforeExport({ trialBalanceRows: cleanTb, currency: 'USD' });
  assert.equal(cleanGate.passed, true);

  // 1. Abnormal Asset Sign Check: negative Cash (-$1,708,030) and negative Raw Materials (-$660,000) MUST BLOCK
  const negAssetTb = cleanTb.map((r) =>
    r.accountCode === '1010'
      ? { ...r, debit: 0, credit: 1708030 }
      : r.accountCode === '1210'
      ? { ...r, debit: 0, credit: 660000 }
      : r
  );
  const negGate = validateBeforeExport({ trialBalanceRows: negAssetTb, currency: 'USD' });
  assert.equal(negGate.blocked, true);
  assert.equal(negGate.blockingIssues.filter((i) => i.checkId === 'abnormal_asset_sign').length, 2);

  // 2. Missing P&L Range Check: Revenue > 0 with OpEx (6000–6999) == $0 MUST BLOCK
  const droppedOpexTb = cleanTb.filter((r) => !r.accountCode.startsWith('6'));
  const droppedOpexGate = validateBeforeExport({ trialBalanceRows: droppedOpexTb, currency: 'USD' });
  assert.equal(droppedOpexGate.blocked, true);
  assert.ok(droppedOpexGate.blockingIssues.some((i) => i.code === 'MISSING_OPEX_RANGE'));

  // Missing Finance/Tax (7000–8999 == $0 when rows exist) MUST BLOCK
  const zeroFinTaxTb = cleanTb.map((r) =>
    r.accountCode === '7010' || r.accountCode === '8010' ? { ...r, debit: 0, credit: 0 } : r
  );
  const zeroFinTaxGate = validateBeforeExport({ trialBalanceRows: zeroFinTaxTb, currency: 'USD' });
  assert.equal(zeroFinTaxGate.blocked, true);
  assert.ok(zeroFinTaxGate.blockingIssues.some((i) => i.code === 'MISSING_FINANCE_TAX_RANGE'));

  // 3. Cross-Report Snapshot Lock: Net Profit or Opinion mismatch MUST BLOCK
  const mismatchGate = validateBeforeExport({
    trialBalanceRows: cleanTb,
    currency: 'USD',
    crossReportSnapshots: {
      auditSummary: { netProfit: 500000, opinionStatus: 'Adverse Opinion' },
      financialHealth: { netProfit: 791903.75, opinionStatus: 'Unmodified Opinion' },
    },
  });
  assert.equal(mismatchGate.blocked, true);
  assert.ok(mismatchGate.blockingIssues.some((i) => i.code === 'SNAPSHOT_MISMATCH'));
  assert.ok(mismatchGate.blockingIssues.some((i) => i.code === 'OPINION_MISMATCH'));

  // 4. Trailing Currency Formatting Violation (-1,040,000.00$) MUST BLOCK, and export functions MUST refuse blocked payloads
  const badFormatPayload = {
    reportType: 'Test Audit Report',
    title: 'Test',
    organization: 'Test Corp',
    reportingPeriod: 'FY2025',
    currency: 'USD',
    generatedDate: '2026-12-10',
    reviewStatus: 'Prepared' as const,
    executiveSummary: 'Net variance -1,040,000.00$',
    purpose: 'Test',
    methodology: 'Test',
    keyMetrics: [{ label: 'Variance', value: '12,456,100.00$' }],
    tables: [{ title: 'TB', headers: ['Account', 'Amount'], rows: [['Cash', '-1,040,000.00$']] }],
  };
  const fmtGate = validateBeforeExport({
    trialBalanceRows: cleanTb,
    currency: 'USD',
    payload: badFormatPayload,
  });
  assert.equal(fmtGate.blocked, true);
  assert.ok(fmtGate.blockingIssues.some((i) => i.code === 'TRAILING_OR_MALFORMED_CURRENCY'));

  // Verify exportReportToPDF and exportTableToCSV enforce the block
  assert.throws(() => exportReportToPDF({ ...badFormatPayload, sanityGate: fmtGate }), /Sanity Gate/i);
  assert.throws(() => exportTableToCSV('test', ['A'], [['1']], fmtGate), /Sanity Gate/i);

  // Confirm normalizePdfText cleans trailing $ cleanly to leading -$
  assert.equal(normalizePdfText('-1,040,000.00$'), '-$1,040,000.00');
  assert.equal(normalizePdfText('12,456,100.00$'), '$12,456,100.00');
});

test('Sprint 1.5 targeted fixes: structuredExtraction contract, gross PPE 1520 protection vs 1590/1690 contra, and automated ERP depreciation exclusion', async () => {
  // 1. extractPdfViaMultimodalApi accepts structuredExtraction (server.ts contract) even without data
  const fakePdfBytes = new TextEncoder().encode('%PDF-1.4\n%contract-check');
  const fakePdfFile = new File([fakePdfBytes], 'contract_pack.pdf', { type: 'application/pdf' });
  const aureliaFixture = makeAureliaStructuredPdfFixture();
  const structuredOnlyFetch = (async (input: RequestInfo | URL) => {
    if (String(input).includes('/api/health')) {
      return new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({ structuredExtraction: aureliaFixture, model: 'gemini-4-hydrogen' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as unknown as typeof fetch;

  const parsedFromStructured = await extractPdfViaMultimodalApi(
    fakePdfFile,
    'Trial Balance',
    undefined,
    structuredOnlyFetch,
    FAST_RETRY_OPTIONS
  );
  assert.equal(
    parsedFromStructured.structuredPdfData?.engagement_metadata.client_name,
    'Aurelia MedTech & Robotics GmbH'
  );

  // 1b. Non-JSON HTML HTTP 200 and missing-key JSON HTTP 200 MUST surface content-type, keys, and raw body snippet
  const htmlFallbackFetch = (async () =>
    new Response('<!doctype html><html><head><title>CalcuAudit SPA</title></head><body>fallback</body></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    })) as unknown as typeof fetch;

  await assert.rejects(
    () =>
      extractPdfViaMultimodalApi(
        fakePdfFile,
        'Trial Balance',
        undefined,
        htmlFallbackFetch,
        FAST_RETRY_OPTIONS
      ),
    (err: unknown) =>
      err instanceof PdfMultimodalExtractionError &&
      err.message.includes('text/html') &&
      err.message.includes('<!doctype html>')
  );

  const missingKeyJsonFetch = (async () =>
    new Response(JSON.stringify({ ok: true, status: 'unexpected_shape' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as unknown as typeof fetch;

  await assert.rejects(
    () =>
      extractPdfViaMultimodalApi(
        fakePdfFile,
        'Trial Balance',
        undefined,
        missingKeyJsonFetch,
        FAST_RETRY_OPTIONS
      ),
    (err: unknown) =>
      err instanceof PdfMultimodalExtractionError &&
      err.message.includes('application/json') &&
      err.message.includes('keys: [ok, status]')
  );

  // 2. Gross PPE/Leasehold 1520 negative sign MUST BLOCK, while contra 1590 and 1690 (and named Accum Dep) MUST PASS
  const baseRows: TrialBalanceRow[] = [
    { accountCode: '1010', accountName: 'Operating Cash', fsCategory: 'Cash & Equivalents', debit: 1500000, credit: 0, priorYearNet: 0 },
    { accountCode: '1510', accountName: 'Buildings & Machinery', fsCategory: 'Property, Plant & Equipment', debit: 3000000, credit: 0, priorYearNet: 0 },
    { accountCode: '1590', accountName: 'PPE Contra Schedule', fsCategory: 'Property, Plant & Equipment', debit: 0, credit: 500000, priorYearNet: 0 },
    { accountCode: '1690', accountName: 'Intangible Contra Schedule', fsCategory: 'Property, Plant & Equipment', debit: 0, credit: 200000, priorYearNet: 0 },
    { accountCode: '3010', accountName: 'Share Capital', fsCategory: 'Share Capital & Reserves', debit: 0, credit: 3000000, priorYearNet: 0 },
    { accountCode: '4010', accountName: 'Product Revenue', fsCategory: 'Revenue', debit: 0, credit: 4000000, priorYearNet: 0 },
    { accountCode: '5010', accountName: 'COGS', fsCategory: 'Cost of Sales', debit: 2000000, credit: 0, priorYearNet: 0 },
    { accountCode: '6010', accountName: 'Operating Expenses', fsCategory: 'Operating Expenses', debit: 1000000, credit: 0, priorYearNet: 0 },
    { accountCode: '7010', accountName: 'Interest Expense', fsCategory: 'Finance Costs', debit: 100000, credit: 0, priorYearNet: 0 },
    { accountCode: '8010', accountName: 'Tax Expense', fsCategory: 'Income Tax', debit: 100000, credit: 0, priorYearNet: 0 },
  ];
  const contraAllowedGate = validateBeforeExport({ trialBalanceRows: baseRows, currency: 'USD' });
  assert.equal(contraAllowedGate.passed, true, 'Explicit contra codes 1590 and 1690 must be permitted as credit balances');

  const negativeGross1520Gate = validateBeforeExport({
    trialBalanceRows: [
      ...baseRows,
      { accountCode: '1520', accountName: 'Leasehold Improvements', fsCategory: 'Property, Plant & Equipment', debit: 0, credit: 250000, priorYearNet: 0 },
    ],
    currency: 'USD',
  });
  assert.equal(negativeGross1520Gate.blocked, true, 'Gross PPE/Leasehold account 1520 with negative/credit balance MUST be blocked');
  assert.ok(negativeGross1520Gate.blockingIssues.some((i) => i.code === 'ABNORMAL_ASSET_CREDIT_BALANCE' && i.accountCode === '1520'));

  // 3. Automated normal ERP depreciation is excluded from ISA 240 flags even above Performance Materiality
  const flagged = runISA240JournalTests(
    [
      {
        id: 'JE-AUTO-DEP-12',
        postingDate: '2025-12-31',
        postingTime: '18:00',
        accountCode: '6310',
        accountName: 'Depreciation Expense',
        counterAccount: '1590 Accumulated Depreciation',
        description: 'Automated monthly depreciation run - Dec 2025',
        amount: 350000,
        direction: 'Debit',
        postedBy: 'SYS-ERP',
        isManual: false,
        isPostClose: false,
        isRelatedParty: false,
        findingNote: 'Normal automated ERP depreciation posting',
      },
      {
        id: 'JE-MANUAL-REV-99',
        postingDate: '2025-12-31',
        postingTime: '23:45',
        accountCode: '4010',
        accountName: 'Product Revenue',
        counterAccount: '1110 Trade Receivables',
        description: 'Manual top-side revenue accrual',
        amount: 400000,
        direction: 'Credit',
        postedBy: 'CFO-USER',
        isManual: true,
        isPostClose: true,
        linkedAje: 'AJE-01',
      },
    ],
    150000,
    '2025-12-31'
  );
  assert.equal(flagged.length, 1, 'Routine SYS-ERP automated depreciation must NOT inflate ISA 240 flagged journals');
  assert.equal(flagged[0].entry.id, 'JE-MANUAL-REV-99');
});

test('Sprint 1.6a: strict checkBackendHealth rejects HTML 200 & non-ok JSON; pre-flight health check waits before Attempt 1', async () => {
  // 1. Strict health check MUST reject HTTP 200 HTML "<title>Starting Server</title>"
  const htmlHealth = await checkBackendHealth((async () =>
    new Response('<!doctype html><html><head><title>Starting Server</title></head></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    })) as unknown as typeof fetch);
  assert.equal(htmlHealth.ready, false, 'HTTP 200 text/html must NEVER be treated as healthy');

  // 2. Strict health check MUST reject HTTP 200 JSON missing status === 'ok'
  const wrongStatusHealth = await checkBackendHealth((async () =>
    new Response(JSON.stringify({ ok: true, status: 'starting' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as unknown as typeof fetch);
  assert.equal(wrongStatusHealth.ready, false, 'HTTP 200 JSON without status==="ok" must be rejected');

  // 3. Strict health check accepts ONLY response.ok + application/json + status === 'ok'
  let capturedHealthUrl = '';
  const goodHealth = await checkBackendHealth((async (input: RequestInfo | URL) => {
    capturedHealthUrl = String(input);
    return new Response(JSON.stringify({ status: 'ok', timestamp: '2026-12-10T00:00:00Z' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch);
  assert.equal(goodHealth.ready, true);
  assert.ok(/\/api\/health\?t=\d+/.test(capturedHealthUrl), 'Must bust proxy cache with ?t= timestamp');

  // 4. Pre-flight GET /api/health waits while container returns Starting Server HTML 200, so Attempt 1 succeeds immediately
  const fakePdfBytes = new TextEncoder().encode('%PDF-1.4\n%server-wakeup-test');
  const fakePdfFile = new File([fakePdfBytes], 'vanguard_wakeup.pdf', { type: 'application/pdf' });
  const aureliaFixture = makeAureliaStructuredPdfFixture();

  let extractAttempts = 0;
  let healthPolls = 0;
  const progressMessages: string[] = [];

  const preFlightWakeupFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/api/health')) {
      healthPolls++;
      if (healthPolls <= 2) {
        return new Response('<!doctype html><html><head><title>Starting Server</title></head><body>Booting...</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      return new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    extractAttempts++;
    return new Response(
      JSON.stringify({ ok: true, structuredExtraction: aureliaFixture, model: 'gemini-4-hydrogen' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as unknown as typeof fetch;

  const parsed = await extractPdfViaMultimodalApi(
    fakePdfFile,
    'Trial Balance',
    (_pct, stage) => progressMessages.push(stage),
    preFlightWakeupFetch,
    { maxAttempts: 3, healthPollIntervalMs: 5, healthMaxWaitMs: 300, backoffBaseMs: 5 }
  );

  assert.equal(extractAttempts, 1, 'Pre-flight wait must allow Attempt 1 to succeed without wasting an attempt on Starting Server HTML');
  assert.equal(healthPolls, 3, 'Pre-flight + 2 waitForServerReady polls until status === "ok"');
  assert.ok(
    progressMessages.some((m) => /^Waking backend server \(\d+s\)\.\.\.$/.test(m)),
    `Expected "Waking backend server (Ns)..." progress stage, got: ${JSON.stringify(progressMessages)}`
  );
  assert.equal(parsed.structuredPdfData?.engagement_metadata.client_name, 'Aurelia MedTech & Robotics GmbH');
});

test('Sprint 1.6b: Vanguard ColdChain Fully Adjusted BS & Working Capital ratios in runDualColumnAuditAnalysis match Fixed TB identically', () => {
  const unadjustedDataset = buildFinancialDatasetFromTrialBalance(VANGUARD_DRAFT_TRIAL_BALANCE, {
    entityName: 'Vanguard ColdChain Logistics Inc.',
    periodLabel: 'FY2025',
    currency: 'USD',
  });

  // Map VANGUARD_AJES to StructuredAjeItem with adjustmentLines & P&L impacts only
  // (leaving explicit BS impact fields undefined so applyStructuredAjesToDataset derives all BS deltas directly from adjustmentLines)
  const structuredAjes: StructuredAjeItem[] = VANGUARD_AJES.map((aje) => {
    let revenueImpact = 0;
    let cogsImpact = 0;
    let opexImpact = 0;
    for (const line of aje.lines) {
      if (line.fsCategory === 'Revenue') revenueImpact += line.credit - line.debit;
      if (line.fsCategory === 'Cost of Sales') cogsImpact += line.debit - line.credit;
      if (line.fsCategory === 'Operating Expenses') opexImpact += line.debit - line.credit;
    }
    const pbtImpact = revenueImpact - cogsImpact - opexImpact;
    return {
      id: aje.ajeId,
      title: aje.title,
      area: aje.area,
      glAccounts: aje.lines.map((l) => l.accountCode),
      standardRef: aje.customStandardRef || 'IFRS',
      status: aje.status,
      pbtImpact,
      revenueImpact,
      cogsImpact,
      opexImpact,
      rationale: aje.rationale,
      adjustmentLines: aje.lines.map((l) => ({
        accountCode: l.accountCode,
        accountName: l.accountName,
        fsCategory: l.fsCategory,
        debit: l.debit,
        credit: l.credit,
      })),
    };
  });

  const dual = runDualColumnAuditAnalysis({
    unadjustedDataset,
    ajes: structuredAjes,
    covenants: {
      minUnrestrictedCash: 2500000,
      minInterestCoverage: 4.5,
      longTermDebtSubjectToCovenant: 6000000,
    },
    overallMateriality: 150000,
    performanceMateriality: 105000,
  });

  const fa = dual.fullyAdjustedAnalysis;
  const ratioValue = (id: string) => fa.ratios.find((r) => r.id === id)?.value;

  assert.equal(fa.summary.balanceSheetDifference, 0, 'Fully Adjusted Balance Sheet must balance with $0.00 difference');
  assert.equal(fa.summary.unrestrictedCash, 2400000);
  assert.equal(fa.summary.restrictedCashNonCurrent, 500000);
  assert.equal(fa.summary.totalCurrentAssets, 10110000);
  assert.equal(fa.summary.totalCurrentLiabilities, 10300000);
  assert.equal(fa.summary.workingCapital, -190000);
  assert.equal(fa.summary.totalAssets, 21860000);
  assert.equal(fa.summary.totalLiabilities, 10700000);
  assert.equal(fa.summary.netProfit, 1360000);

  assert.equal(ratioValue('current-ratio'), 0.98);
  assert.equal(ratioValue('quick-ratio'), 0.74);
  assert.equal(ratioValue('dso'), 77.4);
  assert.equal(ratioValue('dio'), 44.1);
  assert.equal(ratioValue('dpo'), 57.2);
  assert.equal(ratioValue('roa'), 6.22);
});


