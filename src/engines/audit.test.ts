import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateISA320Materiality,
  validateTrialBalance,
  compileFinancialStatements,
  runISA240JournalTests,
  runISA530Sampling,
  reconcileBankAndLedger,
  calculateIFRS9ReceivablesECL,
  analyzePayables,
  analyzeIAS2Inventory,
  analyzeIAS16FixedAssets,
  evaluateCompletionGate,
} from './audit';
import { analyzeFinancialDataset, runScenarioModel, SAMPLE_FINANCIAL_DATASET } from './financialAnalysis';

test('ISA 320 Materiality computes exact overall, performance, and trivial thresholds', () => {
  const res = calculateISA320Materiality({
    benchmark: 'Profit Before Tax',
    benchmarkAmount: 1000000,
    overallPct: 5,
    performancePctOfOverall: 75,
    trivialPctOfOverall: 5,
    rationale: 'Standard profit-oriented entity benchmark.',
  });
  assert.equal(res.overallMateriality, 50000);
  assert.equal(res.performanceMateriality, 37500);
  assert.equal(res.clearlyTrivialThreshold, 2500);
  assert.equal(res.warnings.length, 0);
});

test('Trial Balance validation NEVER auto-balances and detects unusual balances', () => {
  const unbalanced = validateTrialBalance([
    { accountCode: '1000', accountName: 'Cash', fsCategory: 'Cash & Equivalents', debit: 0, credit: 5000, priorYearNet: 1000 },
    { accountCode: '4000', accountName: 'Sales', fsCategory: 'Revenue', debit: 0, credit: 10000, priorYearNet: -8000 },
  ]);
  assert.equal(unbalanced.isBalanced, false);
  assert.equal(unbalanced.difference, -15000);
  assert.ok(unbalanced.unusualBalances.some((u) => u.accountCode === '1000'));

  const balanced = validateTrialBalance([
    { accountCode: '1000', accountName: 'Cash', fsCategory: 'Cash & Equivalents', debit: 10000, credit: 0, priorYearNet: 5000 },
    { accountCode: '3000', accountName: 'Capital', fsCategory: 'Share Capital & Reserves', debit: 0, credit: 10000, priorYearNet: -5000 },
  ]);
  assert.equal(balanced.isBalanced, true);
  assert.equal(balanced.difference, 0);
  const fs = compileFinancialStatements([
    { accountCode: '1000', accountName: 'Cash', fsCategory: 'Cash & Equivalents', debit: 10000, credit: 0, priorYearNet: 5000 },
    { accountCode: '3000', accountName: 'Capital', fsCategory: 'Share Capital & Reserves', debit: 0, credit: 10000, priorYearNet: -5000 },
  ]);
  assert.equal(fs.totalAssets, 10000);
  assert.equal(fs.totalLiabilitiesAndEquity, 10000);
});

test('ISA 240 Journal Entry Testing flags weekend, round-number, post-close, and duplicates with explicit reasons', () => {
  const flagged = runISA240JournalTests(
    [
      {
        id: 'JE-1',
        postingDate: '2026-12-06', // Sunday
        accountCode: '4010',
        accountName: 'Product Revenue',
        counterAccount: 'Suspense Account',
        description: 'adj',
        amount: 50000,
        direction: 'Credit',
        postedBy: 'CFO',
        isManual: true,
        isPostClose: true,
      },
      {
        id: 'JE-2',
        postingDate: '2026-12-02', // Wednesday
        accountCode: '5100',
        accountName: 'Utilities',
        counterAccount: 'Accounts Payable',
        description: 'Monthly electricity invoice #8812',
        amount: 423.17,
        direction: 'Debit',
        postedBy: 'AP Clerk',
        isManual: false,
      },
    ],
    35000
  );
  assert.equal(flagged.length, 1);
  assert.equal(flagged[0].entry.id, 'JE-1');
  assert.equal(flagged[0].severity, 'High');
  assert.ok(flagged[0].riskIndicators.length >= 4);
});

test('ISA 530 Audit Sampling is deterministic & reproducible with the same seed', () => {
  const pop = Array.from({ length: 20 }, (_, i) => ({
    id: `INV-${i + 1}`,
    reference: `INV-2026-${100 + i}`,
    description: `Customer Invoice ${i + 1}`,
    amount: (i + 1) * 1500,
  }));
  const run1 = runISA530Sampling(pop, 'Monetary-Unit (MUS)', 5, 4242);
  const run2 = runISA530Sampling(pop, 'Monetary-Unit (MUS)', 5, 4242);
  assert.deepEqual(
    run1.selectedItems.map((x) => x.id),
    run2.selectedItems.map((x) => x.id)
  );
  assert.ok(run1.selectedItems.length > 0);
});

test('Bank Reconciliation separates exact vs suggested (unverified) matches and checks proof', () => {
  const res = reconcileBankAndLedger(
    [
      { id: 'B1', date: '2026-12-01', reference: 'REF1', description: 'Wire', amount: 5000 },
      { id: 'B2', date: '2026-12-04', reference: '', description: 'Deposit', amount: 1200 },
      { id: 'B3', date: '2026-12-05', reference: 'FEE', description: 'Bank Fee', amount: -45 },
    ],
    [
      { id: 'L1', date: '2026-12-01', reference: 'REF1', description: 'Wire', amount: 5000 },
      { id: 'L2', date: '2026-12-02', reference: 'CHQ', description: 'Deposit', amount: 1200 },
      { id: 'L3', date: '2026-12-08', reference: 'CHQ9', description: 'Supplier Cheq', amount: -300 },
    ],
    10000,
    9745
  );
  assert.equal(res.exactMatches.length, 1);
  assert.equal(res.suggestedMatches.length, 1);
  assert.equal(res.suggestedMatches[0].verified, false);
  assert.equal(res.outstandingPayments.length, 1);
  assert.equal(res.adjustedBankBalance, 9700);
  assert.equal(res.adjustedLedgerBalance, 9700);
  assert.equal(res.isReconciled, true);
});

test('IFRS 9 ECL, Payables, IAS 2 Inventory, and IAS 16 Fixed Assets accuracy', () => {
  const ecl = calculateIFRS9ReceivablesECL([
    { id: '1', customer: 'A', invoiceNumber: 'I1', amount: 10000, daysPastDue: 0 },
    { id: '2', customer: 'B', invoiceNumber: 'I2', amount: 2000, daysPastDue: 120 },
  ]);
  // 10000*0.5% = 50; 2000*50% = 1000 -> total ECL 1050
  assert.equal(ecl.totalECL, 1050);
  assert.equal(ecl.netCarryingAmount, 10950);

  const ap = analyzePayables([
    { id: '1', supplier: 'Acme', invoiceNumber: 'A1', invoiceDate: '2026-12-01', amount: 500, daysPastDue: 10 },
    { id: '2', supplier: 'Acme', invoiceNumber: 'A1-DUP', invoiceDate: '2026-12-02', amount: 500, daysPastDue: 9 },
  ]);
  assert.equal(ap.duplicateAlerts.length, 2);

  const inv = analyzeIAS2Inventory([
    { sku: 'S1', description: 'Widget', quantity: 100, unitCost: 10, nrvPerUnit: 8, daysSinceLastMovement: 220 },
    { sku: 'S2', description: 'Bolt', quantity: -5, unitCost: 2, nrvPerUnit: 3, daysSinceLastMovement: 10 },
  ]);
  assert.equal(inv.totalNrvWriteDown, 200);
  assert.equal(inv.negativeStock.length, 1);
  assert.equal(inv.slowMoving.length, 1);

  const fa = analyzeIAS16FixedAssets([
    {
      assetId: 'FA-1',
      name: 'CNC Machine',
      category: 'Machinery',
      cost: 100000,
      residualValue: 10000,
      usefulLifeYears: 9,
      method: 'Straight-Line',
      accumulatedDepOpening: 20000,
      clientDepRecorded: 12000,
    },
  ]);
  assert.equal(fa.schedule[0].expectedDepreciation, 10000);
  assert.equal(fa.schedule[0].variance, 2000);
  assert.equal(fa.schedule[0].hasException, true);
});

test('Completion Gate blocks self-review and unresolved high-risk findings', () => {
  const blocked = evaluateCompletionGate({
    trialBalanceBalanced: true,
    materialityDocumented: true,
    workingPapers: [
      {
        id: 'WP1',
        refCode: 'A-100',
        title: 'Cash Lead',
        isaRef: 'ISA 500',
        preparerUid: 'user-1',
        preparerName: 'Alice',
        reviewerUid: 'user-1', // Self-review violation!
        reviewerName: 'Alice',
        status: 'Reviewed & Approved',
        conclusion: 'OK',
        evidenceRefs: [],
        reviewNotes: [],
        updatedAt: '2026-12-08',
      },
    ],
    findings: [],
    requireIndependentReview: true,
  });
  assert.equal(blocked.canComplete, false);
});

test('Financial Intelligence engine detects problems and computes scenario deltas', () => {
  const analysis = analyzeFinancialDataset(SAMPLE_FINANCIAL_DATASET);
  assert.ok(analysis.ratios.length >= 12);
  assert.ok(analysis.recommendations.length >= 3);
  const scenario = runScenarioModel(SAMPLE_FINANCIAL_DATASET, {
    revenueChangePct: 10,
    priceChangePct: 2,
    cogsChangePct: -3,
    opexChangePct: 0,
    debtReductionAmount: 200000,
    dsoImprovementDays: 10,
  });
  const revRow = scenario.find((r) => r.metric === 'Revenue')!;
  assert.ok(revRow.scenario > revRow.baseline);
});

test('Multi-Scenario Comparison computes Bull > Base > Bear Net Profit and 3-year projections', async () => {
  const { runMultiScenarioComparison, generateExecutiveInsights } = await import('./financialAnalysis');
  const analysis = analyzeFinancialDataset(SAMPLE_FINANCIAL_DATASET);
  const multi = runMultiScenarioComparison(SAMPLE_FINANCIAL_DATASET, {
    revenueChangePct: 8,
    priceChangePct: 2,
    cogsChangePct: -3,
    opexChangePct: -2,
    debtReductionAmount: 250000,
    dsoImprovementDays: 15,
  });
  assert.ok(multi.scenarios.bull.netProfit > multi.scenarios.base.netProfit);
  assert.ok(multi.scenarios.base.netProfit > multi.scenarios.bear.netProfit);
  assert.equal(multi.revenueTrajectory.length, 4);
  assert.equal(multi.yoyVariance.length, 5);

  const insights = generateExecutiveInsights(SAMPLE_FINANCIAL_DATASET, analysis, multi);
  assert.ok(insights.length >= 4);
});

test('Automated Audit Scanner detects duplicates, missing cells, statistical outliers, and debit/credit mismatches', async () => {
  const { runAutomatedAuditScan } = await import('./audit');
  const tabularScan = runAutomatedAuditScan({
    sourceLabel: 'Uploaded Test Ledger',
    headers: ['InvoiceNo', 'Vendor', 'Debit', 'Credit'],
    rows: [
      { InvoiceNo: 'INV-1', Vendor: 'Alpha', Debit: 1000, Credit: 0 },
      { InvoiceNo: 'INV-1', Vendor: 'Alpha', Debit: 1000, Credit: 0 }, // Exact duplicate
      { InvoiceNo: 'INV-2', Vendor: null, Debit: 1050, Credit: 0 }, // Missing vendor
      { InvoiceNo: 'INV-3', Vendor: 'Gamma', Debit: 1100, Credit: 0 },
      { InvoiceNo: 'INV-4', Vendor: 'Delta', Debit: 980, Credit: 0 },
      { InvoiceNo: 'INV-5', Vendor: 'Epsilon', Debit: 1020, Credit: 0 },
      { InvoiceNo: 'INV-6', Vendor: 'Outlier Co', Debit: 250000, Credit: 0 }, // Statistical outlier
      { InvoiceNo: 'INV-7', Vendor: 'Offset', Debit: 0, Credit: 200000 }, // Unbalanced total Dr vs Cr
    ],
  });
  assert.ok(tabularScan.riskScore >= 0 && tabularScan.riskScore <= 100);
  assert.ok(tabularScan.countsByCategory.Duplicate >= 1, 'Expected Duplicate detection');
  assert.ok(tabularScan.countsByCategory['Missing Data'] >= 1, 'Expected Missing Data detection');
  assert.ok(tabularScan.countsByCategory['Statistical Outlier'] >= 1, 'Expected Statistical Outlier detection');
  assert.ok(tabularScan.countsByCategory.Reconciliation >= 1, 'Expected Debit/Credit Reconciliation mismatch');
});

test('Unbalanced Trial Balance lists varianceContributors while balanced contra-assets are exempt from unusual balance flags', () => {
  const unbalanced = validateTrialBalance([
    { accountCode: '1010', accountName: 'Operating Cash', fsCategory: 'Cash & Equivalents', debit: 150000, credit: 0, priorYearNet: 120000 },
    { accountCode: '1190', accountName: 'Allowance for Doubtful Accounts', fsCategory: 'Trade Receivables', debit: 0, credit: 12000, priorYearNet: -10000 },
    { accountCode: '3010', accountName: 'Share Capital', fsCategory: 'Share Capital & Reserves', debit: 0, credit: 130000, priorYearNet: -130000 },
  ]);
  assert.equal(unbalanced.isBalanced, false);
  assert.equal(unbalanced.difference, 8000);
  assert.ok(unbalanced.varianceContributors.length > 0, 'Expected varianceContributors when unbalanced');
  assert.equal(
    unbalanced.unusualBalances.some((u) => u.accountCode === '1190'),
    false,
    'Contra-asset Allowance for Doubtful Accounts should not be flagged as unusual'
  );
});

test('Strict File-to-Engagement Audit Pack Parser binds uploaded pack with zero demo leakage and detects all ISA/IFRS findings', async () => {
  const { parseAuditPackFromFile } = await import('./auditPackParser');

  const packText = `
ENTITY: Apex BioSystems Inc.
ENGAGEMENT CODE: AUD-2026-ABS-01
PERIOD END: 2026-12-31
CURRENCY: USD
AUDIT PARTNER: Rachel Sterling, CPA
SENIOR MANAGER: David Chen, CPA
MATERIALITY BENCHMARK: Revenue
MATERIALITY PERCENTAGE: 1.0%

SECTION 1: TRIAL BALANCE AS OF 2026-12-31
Account Code | Account Name | Debit | Credit
1010 | Cash and Cash Equivalents | 840,000.00 | 0.00
1110 | Trade Receivables | 1,250,000.00 | 0.00
1190 | Allowance for Expected Credit Losses | 0.00 | 25,000.00
1210 | Inventory - Biotech Reagents & WIP | 920,000.00 | 0.00
1510 | Laboratory Equipment & PPE | 1,800,000.00 | 0.00
1590 | Accumulated Depreciation | 0.00 | 320,000.00
1610 | Capitalized R&D Intangible Assets | 450,000.00 | 0.00
2010 | Trade Payables | 0.00 | 610,000.00
2510 | Long-Term Bank Loan | 0.00 | 1,400,000.00
3010 | Share Capital | 0.00 | 1,500,000.00
3110 | Retained Earnings | 0.00 | 645,000.00
4010 | Diagnostic Product Revenue | 0.00 | 5,200,000.00
5010 | Cost of Goods Sold | 2,860,000.00 | 0.00
6010 | Operating & Research Expenses | 1,480,000.00 | 0.00
6510 | Finance Costs | 100,000.00 | 0.00

SECTION 2: MANUAL JOURNAL ENTRIES (ISA 240)
JE-9901 | 2026-12-31 23:54 | 4010 Diagnostic Product Revenue | Counter: 1110 Trade Receivables | Amount: 320,000 | Credit | Posted by: CFO | Manual | Post-close | Related Party wire transfer adjustment

SECTION 3: BANK RECONCILIATION & CASH NOTES
Bank Statement Ending Balance: 720,000.00
General Ledger Cash Balance: 840,000.00
Deposit in Transit: 2027-01-03 | DEP-WINDOW-01 | Post-year-end customer receipt backdated for window dressing | 120,000.00
Restricted Cash Note: Escrow deposit of USD 150,000 pledged as collateral for bank loan covenant (restricted cash).

SECTION 4: ACCOUNTS RECEIVABLE AGEING (IFRS 9)
Booked Allowance for Expected Credit Losses: 25,000.00
Customer | Invoice | Amount | Days Past Due
BioMed Labs | INV-801 | 700,000 | 15
Genova Health | INV-802 | 350,000 | 75
Nordic Clinics | INV-803 | 200,000 | 145

SECTION 5: ACCOUNTS PAYABLE & UNRECORDED LIABILITIES CUTOFF
Supplier | Invoice | Invoice Date | Amount | Days Past Due | Note
CryoSupply Corp | AP-401 | 2026-12-29 | 95,000 | 2 | Unrecorded liability goods received Dec 29 2026

SECTION 6: INVENTORY NRV, SHRINKAGE & WIP (IAS 2)
SKU | Description | Qty | Unit Cost | NRV | Days Idle
BIO-K1 | Rapid Assay Kit Lot 9 | 2,000 | 85.00 | 60.00 | 210
Physical count shrinkage loss noted: USD 42,000.
Abnormal idle capacity overhead capitalized into WIP: USD 35,000.

SECTION 7: FIXED ASSETS & R&D CAPITALIZATION (IAS 16 / IAS 38)
Premature R&D capitalization of Phase-1 research phase costs failing IAS 38 technical feasibility criteria: USD 185,000.

SECTION 8: DEBT COVENANTS (IAS 1)
Debt Covenant Breach: Minimum Debt Service Coverage Ratio (DSCR) required 1.50x; actual 1.12x as of 2026-12-31 without pre-year-end waiver.
`;

  const pack = parseAuditPackFromFile({
    id: 'file-abs-2026',
    fileName: 'apex_biosystems_audit_pack_2026.txt',
    ext: 'txt',
    mimeType: 'text/plain',
    sizeBytes: packText.length,
    uploadedAt: '2026-12-08T12:00:00.000Z',
    documentType: 'Trial Balance',
    pageOrSheetCount: 1,
    sheetOrSourceLabel: 'Text Audit Pack',
    rawText: packText,
    headers: [],
    rows: [],
    extractedFields: [],
    warnings: [],
  });

  // 1. Zero stale demo entity leakage
  assert.equal(pack.client.name, 'Apex BioSystems Inc.');
  assert.equal(pack.engagement.reference, 'AUD-2026-ABS-01');
  assert.equal(pack.engagement.reportingCurrency, 'USD');
  assert.equal(pack.client.name.includes('Helvetia'), false);
  assert.equal(pack.engagement.reference.includes('HPC'), false);

  // 2. Trial Balance is parsed accurately and balanced to 0.00
  assert.equal(pack.trialBalance.length, 15);
  const tbVal = validateTrialBalance(pack.trialBalance);
  assert.equal(tbVal.isBalanced, true);
  assert.equal(tbVal.difference, 0);
  assert.equal(tbVal.totalDebits, 9700000);
  assert.equal(tbVal.totalCredits, 9700000);

  // 3. Financial Statements compile cleanly with non-zero P&L and BS
  const fs = compileFinancialStatements(pack.trialBalance);
  assert.equal(fs.totalRevenue, 5200000);
  assert.equal(fs.netProfit, 760000);
  assert.ok(fs.totalAssets > 0);
  assert.equal(fs.totalAssets, fs.totalLiabilitiesAndEquity);

  // 4. Key ISA / IFRS exceptions detected
  assert.ok(pack.journals.some((j) => j.postingTime === '23:54'), 'Expected 23:54 after-hours journal extracted');
  assert.equal(pack.restrictedCashAmount, 150000);
  assert.equal(pack.bookedArAllowance, 25000);
  assert.equal(pack.inventoryShrinkageAmount, 42000);
  assert.equal(pack.inventoryIdleWipAmount, 35000);
  assert.equal(pack.prematureRdCapitalizationAmount, 185000);
  assert.ok(pack.covenantBreaches.length >= 1, 'Expected debt covenant breach extracted');
  assert.ok(pack.findings.length >= 6, `Expected >= 6 audit findings, got ${pack.findings.length}`);
  assert.ok(pack.parseConfidencePct >= 80, `Expected high confidence, got ${pack.parseConfidencePct}`);
});

test('Final Fixing Studio applies single and bulk fixes with balanced double-entry AJEs and clean fixed outputs', async () => {
  const { parseAuditPackFromFile } = await import('./auditPackParser');
  const { buildFinalFixingStudio } = await import('./auditFixing');

  const samplePackText = `
ENTITY: Meridian MedTech Ltd.
ENGAGEMENT CODE: AUD-2026-MMT-02
PERIOD END: 2026-12-31
CURRENCY: USD

TRIAL BALANCE
Account Code | Account Name | Debit | Credit
1010 | Cash and Cash Equivalents | 500,000 | 0
1110 | Trade Receivables | 400,000 | 0
1190 | Allowance for Expected Credit Losses | 0 | 10,000
1210 | Inventory | 300,000 | 0
1610 | Capitalized R&D Intangible Assets | 200,000 | 0
2010 | Trade Payables | 0 | 290,000
3010 | Share Capital | 0 | 800,000
4010 | Product Revenue | 0 | 1,200,000
5010 | Cost of Goods Sold | 600,000 | 0
6010 | Operating Expenses | 300,000 | 0

ACCOUNTS RECEIVABLE AGEING
Booked Allowance: 10,000
Customer | Invoice | Amount | Days Past Due
Alpha Corp | INV-1 | 250,000 | 10
Beta Clinic | INV-2 | 150,000 | 130

FIXED ASSETS & R&D
Premature R&D capitalization of research phase expenses: USD 80,000.
`;

  const pack = parseAuditPackFromFile({
    id: 'file-mmt-2026',
    fileName: 'meridian_medtech_audit_pack.txt',
    ext: 'txt',
    mimeType: 'text/plain',
    sizeBytes: samplePackText.length,
    uploadedAt: '2026-12-08T12:00:00.000Z',
    documentType: 'Trial Balance',
    pageOrSheetCount: 1,
    sheetOrSourceLabel: 'Text Audit Pack',
    rawText: samplePackText,
    headers: [],
    rows: [],
    extractedFields: [],
    warnings: [],
  });

  const materialityResult = calculateISA320Materiality(pack.materiality);

  // Before applying any fixes
  const beforeRun = buildFinalFixingStudio({
    client: pack.client,
    engagement: pack.engagement,
    sourceFileName: pack.sourceFileName,
    originalTrialBalance: pack.trialBalance,
    findings: pack.findings,
    workingPapers: pack.workingPapers,
    appliedFixIds: [],
    materialityResult,
    covenantBreaches: pack.covenantBreaches,
  });

  assert.ok(beforeRun.fixQueue.length >= 2, 'Expected at least 2 findings in fix queue');
  assert.equal(beforeRun.appliedAJEs.length, 0);
  assert.equal(beforeRun.beforeMetrics.tbBalanced, true);
  assert.ok(beforeRun.beforeMetrics.remainingUnadjustedAmount > 0);

  // Apply single fix
  const firstId = beforeRun.fixQueue[0].findingId;
  const singleFixRun = buildFinalFixingStudio({
    client: pack.client,
    engagement: pack.engagement,
    sourceFileName: pack.sourceFileName,
    originalTrialBalance: pack.trialBalance,
    findings: pack.findings,
    workingPapers: pack.workingPapers,
    appliedFixIds: [firstId],
    materialityResult,
    covenantBreaches: pack.covenantBreaches,
  });

  assert.equal(singleFixRun.afterMetrics.bookedAdjustmentsCount, 1);
  assert.equal(singleFixRun.afterMetrics.tbBalanced, true);
  assert.equal(singleFixRun.afterMetrics.tbDifference, 0);
  assert.ok(singleFixRun.afterMetrics.remainingUnadjustedAmount < beforeRun.beforeMetrics.remainingUnadjustedAmount);

  // Apply ALL fixes
  const allIds = beforeRun.fixQueue.map((q) => q.findingId);
  const allFixRun = buildFinalFixingStudio({
    client: pack.client,
    engagement: pack.engagement,
    sourceFileName: pack.sourceFileName,
    originalTrialBalance: pack.trialBalance,
    findings: pack.findings,
    workingPapers: pack.workingPapers,
    appliedFixIds: allIds,
    materialityResult,
    covenantBreaches: pack.covenantBreaches,
  });

  assert.equal(allFixRun.afterMetrics.remainingUnadjustedAmount, 0);
  assert.equal(allFixRun.afterMetrics.remainingUnadjustedCount, 0);
  assert.equal(allFixRun.afterMetrics.tbBalanced, true);
  assert.equal(allFixRun.afterMetrics.tbDifference, 0);
  assert.ok(allFixRun.afterMetrics.netProfit < allFixRun.beforeMetrics.netProfit, 'Expense/write-down fixes should reduce Net Profit');
  assert.ok(allFixRun.afterMetrics.totalAssets < allFixRun.beforeMetrics.totalAssets, 'Allowance & R&D write-off should reduce Total Assets');
  assert.ok(allFixRun.fixedCsvRows.length >= pack.trialBalance.length);
  assert.ok(typeof allFixRun.fixedJsonOutput === 'object' && allFixRun.fixedJsonOutput !== null);
});

test('Mandatory Acceptance Test — Aurelia MedTech & Robotics GmbH FY2025 Audit Pack passes exact GL roll-up, Dual-Column AJEs, Covenants, IAS 1.74 & ISA 705', async () => {
  const { parseAuditPackFromFile } = await import('./auditPackParser');

  // Verify TB balances to 0.00:
  // Assets (Dr): 1010 (2,600,000) + 1020 (500,000) + 1030 Restricted Non-Current (1,200,000)
  //   + 1110 Gross AR (9,550,000) - 1120 Allowance Cr (400,000) => Net AR = 9,150,000 (DSO = 9,150,000 / 37,800,000 * 365 = 88.4 days!)
  //   + 1210 Inventory (6,800,000) - 1240 Inv Reserve Cr (300,000) => Net Inv = 6,500,000
  //   + 1310 Prepaids (950,000) + 1510 PPE (16,400,000) - 1590 Accum Dep Cr (4,200,000) + 1810 Cap R&D (3,800,000)
  // Total Dr Assets = 2,600 + 500 + 1,200 + 9,550 + 6,800 + 950 + 16,400 + 3,800 = 41,800,000
  // Contra-Assets (Cr) = 400 + 300 + 4,200 = 4,900,000 => Net Assets = 36,900,000
  // Liabilities (Cr): 2010 Trade Payables (4,200,000) + 2110 Accrued Liab (1,350,000) + 2150 Contract Liab (1,450,000)
  //   + 2210 Current Tax Payable (612,000) + 2310 Current Provisions (500,000) + 2510 Long-Term Debt (11,400,000) = 19,512,000
  // Equity before CY Net Profit (Cr): 3010 Share Capital (8,000,000) + 3110 Retained Earnings (5,000,000) = 13,000,000
  // CY Net Profit = 4,388,000 => Total Liab + Total Equity = 19,512,000 + 13,000,000 + 4,388,000 = 36,900,000 == Net Assets!
  // P&L Dr: 5010 COGS (22,840,000) + 6010 R&D Exp (2,100,000) + 6110 Sales & Mktg (2,310,000) + 6210 G&A (2,650,000) + 6310 Bad Debt/ECL (350,000)
  //   + 7010 Gross Interest Expense (710,200) + 7050 Net FX Loss (1,439,800) + 8010 Income Tax (1,012,000) = 33,412,000
  // P&L Cr: 4010 Robotics Revenue (31,200,000) + 4050 Service & Maintenance Revenue (6,600,000) = 37,800,000
  // Total TB Debits = 41,800,000 + 33,412,000 = 75,212,000
  // Total TB Credits = 4,900,000 + 19,512,000 + 13,000,000 + 37,800,000 = 75,212,000 (Exact 0.00 variance!)
  const aureliaPackText = `
ENTITY: Aurelia MedTech & Robotics GmbH
ENGAGEMENT CODE: AUD-2025-AMR-01
PERIOD END: 2025-12-31
CURRENCY: USD
ACCOUNTING FRAMEWORK: IFRS
OVERALL MATERIALITY: $270,000 (5% of Draft PBT)
PERFORMANCE MATERIALITY: 70%
CLEARLY TRIVIAL: 5%
TOTAL D&A: $1,850,000

SECTION 1: TRIAL BALANCE AS OF 2025-12-31
Account Code | Account Name | Debit | Credit
1010 | Operating Cash - USD & EUR | 2,600,000.00 | 0.00
1020 | Short-Term Money Market Cash | 500,000.00 | 0.00
1030 | Restricted Cash - Escrow Collateral (Non-Current) | 1,200,000.00 | 0.00
1110 | Trade Receivables - Gross | 9,550,000.00 | 0.00
1120 | Allowance for Expected Credit Losses | 0.00 | 400,000.00
1210 | Finished Goods & Robotics Inventory | 6,800,000.00 | 0.00
1240 | Inventory Obsolescence Reserve | 0.00 | 300,000.00
1310 | Prepaid Expenses & Other Current Assets | 950,000.00 | 0.00
1510 | Manufacturing Plant & Robotics PPE | 16,400,000.00 | 0.00
1590 | Accumulated Depreciation - PPE | 0.00 | 4,200,000.00
1810 | Capitalized R&D Development Intangibles | 3,800,000.00 | 0.00
2010 | Trade Payables | 0.00 | 4,200,000.00
2110 | Accrued Liabilities | 0.00 | 1,350,000.00
2150 | Contract Liabilities / Deferred Revenue | 0.00 | 1,450,000.00
2210 | Current Income Tax Payable | 0.00 | 612,000.00
2310 | Current Warranty Provisions | 0.00 | 500,000.00
2510 | Syndicated Long-Term Bank Facility | 0.00 | 11,400,000.00
3010 | Share Capital | 0.00 | 8,000,000.00
3110 | Retained Earnings | 0.00 | 5,000,000.00
4010 | Surgical Robotics System Sales | 0.00 | 31,200,000.00
4050 | Service & Maintenance Contracts Revenue | 0.00 | 6,600,000.00
5010 | Cost of Sales - Direct Materials & Mfg | 22,840,000.00 | 0.00
6010 | Research & Development Expenses | 2,100,000.00 | 0.00
6110 | Sales & Marketing Expenses | 2,310,000.00 | 0.00
6210 | General & Administrative Expenses | 2,650,000.00 | 0.00
6310 | Bad Debt & IFRS 9 Credit Loss Expense | 350,000.00 | 0.00
7010 | Gross Interest Expense on Bank Facility | 710,200.00 | 0.00
7050 | Net Foreign Exchange Loss & Finance Charges | 1,439,800.00 | 0.00
8010 | Income Tax Expense | 1,012,000.00 | 0.00

SECTION 2: AUDIT ADJUSTMENTS (BOOKED AJES & UNBOOKED SUD)
### Booked Audit Adjustments (-$1,640,000 PBT)
AJE-01 | Bill-and-Hold Robotics Revenue Cutoff Reversal | IFRS 15 | Booked | Rev: -620,000 | COGS: -290,000 | OpEx: 0 | PBT: -330,000 | GL 4010, 5010
AJE-02 | Upfront Multi-Year Maintenance Deferral | IFRS 15 | Booked | Rev: -270,000 | COGS: 0 | OpEx: 0 | PBT: -270,000 | GL 4050, 2150
AJE-03 | Inventory NRV Write-Down on Gen-1 Actuators | IAS 2 | Booked | Rev: 0 | COGS: 480,000 | OpEx: 0 | PBT: -480,000 | GL 5010, 1240
AJE-04 | Physical Count Shrinkage Adjustment | IAS 2 | Booked | Rev: 0 | COGS: 160,000 | OpEx: 0 | PBT: -160,000 | GL 5010, 1210
AJE-05 | IFRS 9 ECL Reserve Top-Up (Booked Portion) | IFRS 9 | Booked | Rev: 0 | COGS: 0 | OpEx: 240,000 | PBT: -240,000 | GL 6310, 1120
AJE-06 | Accrued Year-End Legal & Audit Fees | IAS 37 | Booked | Rev: 0 | COGS: 0 | OpEx: 160,000 | PBT: -160,000 | GL 6210, 2110

### Unbooked Audit Adjustments / SUD (-$2,320,175 PBT)
AJE-07 | Post-Year-End Credit Memo & Return Cutoff | IFRS 15 | Unbooked (SUD) | Rev: -400,400 | COGS: -150,000 | OpEx: 0 | PBT: -250,400 | GL 4010, 5010
AJE-08 | Idle Factory Capacity Overhead in WIP | IAS 2 | Unbooked (SUD) | Rev: 0 | COGS: 877,000 | OpEx: 0 | PBT: -877,000 | GL 5010, 1210
AJE-09 | Unrecorded Supplier Payables Cutoff | IAS 37 | Unbooked (SUD) | Rev: 0 | COGS: 0 | OpEx: 278,500 | PBT: -278,500 | Payables Cash Claim: 278,500 | GL 6210, 2010
AJE-10 | Premature R&D Capitalization Reversal | IAS 38 | Unbooked (SUD) | Rev: 0 | COGS: 0 | OpEx: 410,000 | PBT: -410,000 | GL 6010, 1810
AJE-11 | Remaining IFRS 9 Overdue Receivable ECL | IFRS 9 | Unbooked (SUD) | Rev: 0 | COGS: 0 | OpEx: 195,275 | PBT: -195,275 | GL 6310, 1120
AJE-12 | Unrecorded Warranty Provision on Gen-2 Units | IAS 37 | Unbooked (SUD) | Rev: 0 | COGS: 0 | OpEx: 134,000 | PBT: -134,000 | GL 6110, 2310
AJE-13 | Under-Recorded Robotics PPE Depreciation | IAS 16 | Unbooked (SUD) | Rev: 0 | COGS: 0 | OpEx: 95,000 | PBT: -95,000 | GL 6210, 1590
AJE-14 | Unrecorded Facility Lease & Dilapidation Expense | IFRS 16 | Unbooked (SUD) | Rev: 0 | COGS: 0 | OpEx: 80,000 | PBT: -80,000 | GL 6210, 2110

SECTION 3: LOAN COVENANTS & RELATED-PARTY DISCLOSURES
Minimum Interest Coverage Ratio Covenant: >= 5.00x (EBIT / Gross Interest Expense GL 7010)
Minimum Unrestricted Cash Covenant: >= $3,000,000 (excluding non-current Restricted Cash GL 1030)
Negative Covenant: Related-party transaction prohibition — unauthorized CEO loan of $450,000 without lender consent constitutes an immediate Event of Default.
`;

  const pack = parseAuditPackFromFile({
    id: 'file-aurelia-2025',
    fileName: 'aurelia_medtech_fy2025_audit_pack.txt',
    ext: 'txt',
    mimeType: 'text/plain',
    sizeBytes: aureliaPackText.length,
    uploadedAt: '2026-12-08T12:00:00.000Z',
    documentType: 'Trial Balance',
    pageOrSheetCount: 1,
    sheetOrSourceLabel: 'Aurelia FY2025 Stress Pack',
    rawText: aureliaPackText,
    headers: [],
    rows: [],
    extractedFields: [],
    warnings: [],
  });

  // 1. Ingestion Health & Zero Unmapped GL Accounts
  assert.equal(pack.client.name, 'Aurelia MedTech & Robotics GmbH');
  assert.equal(pack.ingestionHealth.isBalanced, true);
  assert.equal(pack.ingestionHealth.debitCreditVariance, 0);
  assert.equal(pack.ingestionHealth.unmappedAccountsCount, 0);
  assert.equal(pack.ingestionHealth.bridgeIntegrity.netProfitReconcilesToEquity, true);
  assert.equal(pack.structuredAjes.length, 14);

  // 2. Unadjusted Exact Verification
  const unadj = pack.dualColumnAnalysis.unadjustedAnalysis;
  assert.equal(unadj.summary.revenue, 37800000);
  assert.equal(unadj.summary.grossProfit, 14960000);
  assert.equal(unadj.ratios.find((r) => r.id === 'gross-margin')?.value, 39.58);
  assert.equal(unadj.summary.operatingProfit, 7550000);
  assert.equal(unadj.summary.profitBeforeTax, 5400000);
  assert.equal(unadj.summary.netProfit, 4388000);
  const unadjDso = unadj.ratios.find((r) => r.id === 'dso')?.value ?? 0;
  assert.ok(unadjDso >= 87.6 && unadjDso <= 89.2, `Expected Unadjusted DSO 87.6–89.2, got ${unadjDso}`);
  assert.equal(unadj.ratios.find((r) => r.id === 'interest-coverage')?.value, 10.63);
  // Restricted Cash 1030 ($1,200,000) MUST be excluded from Unrestricted Cash & Current Assets
  assert.equal(unadj.summary.unrestrictedCash, 3100000);
  assert.equal(unadj.summary.restrictedCashNonCurrent, 1200000);

  // 3. Booked AJEs (-$1,640,000 PBT) -> Adjusted Draft PBT = $3,760,000
  assert.equal(pack.dualColumnAnalysis.bookedPbtImpact, -1640000);
  assert.equal(pack.dualColumnAnalysis.bookedDraftAnalysis.summary.profitBeforeTax, 3760000);

  // 4. Fully Adjusted (All 14 AJEs, -$3,960,175 total PBT impact)
  const full = pack.dualColumnAnalysis.fullyAdjustedAnalysis;
  assert.equal(pack.dualColumnAnalysis.totalPbtImpact, -3960175);
  assert.equal(full.summary.revenue, 36509600);
  assert.equal(full.summary.grossProfit, 12592600);
  assert.equal(full.ratios.find((r) => r.id === 'gross-margin')?.value, 34.49);
  assert.equal(full.summary.operatingProfit, 3589825);
  assert.equal(full.summary.profitBeforeTax, 1439825);
  assert.equal(full.ratios.find((r) => r.id === 'interest-coverage')?.value, 5.05);

  // 5. Covenant Breach, Unrestricted Cash post-payables ($2,821,500), Event of Default, IAS 1.74 Reclass & ISA 705 Adverse Opinion
  const cov = pack.dualColumnAnalysis.covenantEvaluation;
  assert.equal(pack.dualColumnAnalysis.unrestrictedCashAfterUnrecordedPayables, 2821500);
  assert.equal(cov.hasCovenantBreach, true);
  assert.equal(cov.hasEventOfDefault, true);
  assert.equal(cov.ias174DebtReclassifiedAmount, 11400000);
  assert.equal(full.summary.debtInDefaultReclassified, 11400000);
  assert.equal(cov.opinionTrigger, 'Adverse Opinion (ISA 705.08)');
  assert.equal(cov.tests.find((t) => t.id === 'cov-ic')?.status, 'Borderline');
  assert.equal(cov.tests.find((t) => t.id === 'cov-cash')?.status, 'Breach');
  assert.equal(cov.tests.find((t) => t.id === 'cov-rpt-default')?.status, 'Event of Default');

  // 6. Zero Hallucination & Zero Helvetia Leakage Checks
  assert.equal(unadj.summary.interestExpense === 142000, false, 'Must never leak Helvetia $142,000 interest');
  assert.equal(pack.financialDataset.operatingCashFlow === 145000, false, 'Must never leak Helvetia $145,000 OCF');
  assert.equal(
    full.recommendations.some((r) => r.id === 'rec-concentration'),
    false,
    'Must NEVER fabricate Customer Concentration finding when subledger is absent'
  );
});

test('ISA 320 Materiality artifact safeguard rejects tiny regex noise ($5.00) on large datasets', async () => {
  const { parseAuditPackFromFile } = await import('./auditPackParser');
  const textWithTinyArtifact = `
ENTITY: Horizon Industrial Corp
CURRENCY: USD
Overall Materiality: 5% of PBT
TRIAL BALANCE
1010 | Cash | 2,000,000 | 0
3010 | Equity | 0 | 1,000,000
4010 | Revenue | 0 | 10,000,000
5010 | Cost of Sales | 6,000,000 | 0
6010 | Operating Expenses | 3,000,000 | 0
`;
  const pack = parseAuditPackFromFile({
    id: 'file-mat-guard',
    fileName: 'horizon_tb.txt',
    ext: 'txt',
    mimeType: 'text/plain',
    sizeBytes: textWithTinyArtifact.length,
    uploadedAt: '2026-12-08T12:00:00.000Z',
    documentType: 'Trial Balance',
    pageOrSheetCount: 1,
    sheetOrSourceLabel: 'Text',
    rawText: textWithTinyArtifact,
    headers: [],
    rows: [],
    extractedFields: [],
    warnings: [],
  });
  const mat = calculateISA320Materiality(pack.materiality);
  // PBT = 1,000,000 -> 5% = 50,000 (NOT $5.00!)
  assert.equal(mat.overallMateriality, 50000);
});

test('PDF WinAnsi sanitizer normalizes mathematical, currency, and arrow glyphs without encoding corruption', async () => {
  const { normalizePdfText } = await import('./exportEngine');
  const raw = 'Coverage ≥ 5.00x · Cash ≤ €3,000,000 · Diff ≠ 0 → −$1,640,000 — • Note “A”';
  const clean = normalizePdfText(raw);
  assert.equal(clean.includes('>='), true);
  assert.equal(clean.includes('<='), true);
  assert.equal(clean.includes('!='), true);
  assert.equal(clean.includes('->'), true);
  assert.equal(clean.includes('EUR 3,000,000'), true);
  // Ensure zero non-WinAnsi characters above U+00FF remain
  assert.equal(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/.test(clean), false);
});

test('38-Account Aurelia MedTech Structured PDF Pipeline — 100% Exact Reconciliation, Zero $0.00/N/A, Double-Entry Integrity & PDF Column Widths', async () => {
  const { parseAuditPackFromFile } = await import('./auditPackParser');
  const { buildFinalFixingStudio } = await import('./auditFixing');
  const { formatMoney } = await import('./currency');
  const { computePdfColumnStyles } = await import('./exportEngine');
  const { StructuredAuditPdfExtractionSchema } = await import('./structuredPdfSchema');

  const rawStructured = {
    engagement_metadata: {
      client_name: 'Aurelia MedTech & Robotics GmbH',
      engagement_id: 'AUD-2025-AMR-38',
      currency: 'USD',
      framework: 'IFRS',
      period_end: '2025-12-31',
      partner: 'Dr. Clara Weber',
      manager: 'M. Lindner',
      preparer: 'Senior Audit Team',
      overall_risk: 'High',
      management_bonus_triggers: 'CFO cash bonus triggered if PBT >= $5,000,000 and NordLB covenants compliant.',
    },
    materiality: {
      benchmark_name: 'Profit Before Tax',
      benchmark_pbt: 4600000,
      overall_materiality: 230000,
      performance_materiality: 149500,
      clearly_trivial: 11500,
      specific_materiality: 50000,
      rationale: '5.0% of normalized PBT ($4,600,000) = $230,000 OM; 65% PM ($149,500); 5% Trivial ($11,500); $50,000 Specific Materiality for RPT & debt covenants.',
    },
    trial_balance: [
      { account_code: '1010', account_name: 'Operating Cash - USD & EUR', fs_mapping: 'Cash & Equivalents', prior_balance: 2400000, unadjusted_balance: 2700000 },
      { account_code: '1020', account_name: 'Short-Term Money Market Cash', fs_mapping: 'Cash & Equivalents', prior_balance: 350000, unadjusted_balance: 400000 },
      { account_code: '1030', account_name: 'Restricted Cash - NordLB Escrow (Non-Current)', fs_mapping: 'Restricted Cash (Non-Current)', prior_balance: 450000, unadjusted_balance: 450000 },
      { account_code: '1110', account_name: 'Trade Receivables - Domestic', fs_mapping: 'Trade Receivables', prior_balance: 4900000, unadjusted_balance: 5450000 },
      { account_code: '1115', account_name: 'Trade Receivables - Export', fs_mapping: 'Trade Receivables', prior_balance: 2700000, unadjusted_balance: 3100000 },
      { account_code: '1118', account_name: 'Unbilled Contract Receivables', fs_mapping: 'Trade Receivables', prior_balance: 500000, unadjusted_balance: 700000 },
      { account_code: '1120', account_name: 'Allowance for Expected Credit Losses', fs_mapping: 'Trade Receivables', prior_balance: -150000, unadjusted_balance: -160000 },
      { account_code: '1150', account_name: 'Related-Party Loan Receivable - CEO', fs_mapping: 'Other Current Assets', prior_balance: 0, unadjusted_balance: 320000 },
      { account_code: '1210', account_name: 'Inventory - Raw Materials', fs_mapping: 'Inventory', prior_balance: 2400000, unadjusted_balance: 2640000 },
      { account_code: '1220', account_name: 'Inventory - Work in Progress (WIP)', fs_mapping: 'Inventory', prior_balance: 1450000, unadjusted_balance: 1580000 },
      { account_code: '1230', account_name: 'Inventory - Finished Goods', fs_mapping: 'Inventory', prior_balance: 2300000, unadjusted_balance: 2580000 },
      { account_code: '1240', account_name: 'Inventory Obsolescence Reserve', fs_mapping: 'Inventory', prior_balance: -280000, unadjusted_balance: -300000 },
      { account_code: '1310', account_name: 'Prepaid Expenses & VAT Recoverable', fs_mapping: 'Other Current Assets', prior_balance: 580000, unadjusted_balance: 630000 },
      { account_code: '1510', account_name: 'Manufacturing Plant & Robotics PPE', fs_mapping: 'Property, Plant & Equipment', prior_balance: 11400000, unadjusted_balance: 12200000 },
      { account_code: '1520', account_name: 'Cleanroom Facility & Improvements', fs_mapping: 'Property, Plant & Equipment', prior_balance: 4000000, unadjusted_balance: 4200000 },
      { account_code: '1590', account_name: 'Accumulated Depreciation - PPE', fs_mapping: 'Property, Plant & Equipment', prior_balance: -3500000, unadjusted_balance: -4200000 },
      { account_code: '1610', account_name: 'Capitalized R&D Development Intangibles', fs_mapping: 'Intangible & R&D Assets', prior_balance: 2600000, unadjusted_balance: 3100000 },
      { account_code: '1620', account_name: 'Patents & Medical Device Licenses', fs_mapping: 'Intangible & R&D Assets', prior_balance: 1100000, unadjusted_balance: 1100000 },
      { account_code: '1690', account_name: 'Accumulated Amortization - Intangibles', fs_mapping: 'Intangible & R&D Assets', prior_balance: -300000, unadjusted_balance: -400000 },
      { account_code: '2010', account_name: 'Trade Payables', fs_mapping: 'Trade Payables', prior_balance: -3800000, unadjusted_balance: -4200000 },
      { account_code: '2110', account_name: 'Accrued Liabilities & Payroll', fs_mapping: 'Other Current Liabilities', prior_balance: -1200000, unadjusted_balance: -1350000 },
      { account_code: '2150', account_name: 'Current Portion of Term Debt', fs_mapping: 'Short-Term Borrowings', prior_balance: -900000, unadjusted_balance: -900000 },
      { account_code: '2160', account_name: 'Contract Liabilities / Deferred Revenue', fs_mapping: 'Other Current Liabilities', prior_balance: -1250000, unadjusted_balance: -1450000 },
      { account_code: '2210', account_name: 'Current Income Tax Payable', fs_mapping: 'Other Current Liabilities', prior_balance: -520000, unadjusted_balance: -612000 },
      { account_code: '2310', account_name: 'Current Warranty Provisions', fs_mapping: 'Other Current Liabilities', prior_balance: -450000, unadjusted_balance: -500000 },
      { account_code: '2510', account_name: 'NordLB Syndicated Long-Term Bank Facility', fs_mapping: 'Long-Term Debt', prior_balance: -9900000, unadjusted_balance: -9000000 },
      { account_code: '3010', account_name: 'Share Capital', fs_mapping: 'Share Capital & Reserves', prior_balance: -8000000, unadjusted_balance: -8000000 },
      { account_code: '3110', account_name: 'Retained Earnings', fs_mapping: 'Share Capital & Reserves', prior_balance: -3380000, unadjusted_balance: -5690000 },
      { account_code: '4010', account_name: 'Surgical Robotics System Sales', fs_mapping: 'Revenue', prior_balance: -27500000, unadjusted_balance: -31200000 },
      { account_code: '4050', account_name: 'Service & Maintenance Contracts Revenue', fs_mapping: 'Revenue', prior_balance: -5900000, unadjusted_balance: -6600000 },
      { account_code: '5010', account_name: 'Cost of Sales - Direct Materials & Mfg', fs_mapping: 'Cost of Sales', prior_balance: 20100000, unadjusted_balance: 22840000 },
      { account_code: '6010', account_name: 'Research & Development Expenses', fs_mapping: 'Operating Expenses', prior_balance: 1900000, unadjusted_balance: 2100000 },
      { account_code: '6110', account_name: 'Sales & Marketing Expenses', fs_mapping: 'Operating Expenses', prior_balance: 2100000, unadjusted_balance: 2310000 },
      { account_code: '6210', account_name: 'General & Administrative Expenses', fs_mapping: 'Operating Expenses', prior_balance: 2400000, unadjusted_balance: 2650000 },
      { account_code: '6310', account_name: 'Bad Debt & IFRS 9 Credit Loss Expense', fs_mapping: 'Operating Expenses', prior_balance: 280000, unadjusted_balance: 350000 },
      { account_code: '7010', account_name: 'Gross Interest Expense - NordLB Facility', fs_mapping: 'Finance Costs', prior_balance: 740000, unadjusted_balance: 710200 },
      { account_code: '7050', account_name: 'Net Foreign Exchange Loss & Finance Charges', fs_mapping: 'Finance Costs', prior_balance: 1200000, unadjusted_balance: 1439800 },
      { account_code: '8010', account_name: 'Income Tax Expense', fs_mapping: 'Income Tax', prior_balance: 1180000, unadjusted_balance: 1012000 },
    ],
    isa240_journals: [
      {
        je_id: 'JE-9941',
        timestamp: '2025-12-31 23:48',
        posted_by: 'CFO_Kramer',
        debit_account: '1110 Trade Receivables',
        credit_account: '4010 Surgical Robotics System Sales',
        amount: 620000,
        risk_level: 'High',
        finding: 'Late-night year-end bill-and-hold revenue entry posted without signed customer delivery acceptance.',
        linked_aje: 'AJE-01',
      },
      {
        je_id: 'JE-9952',
        timestamp: '2025-12-30 22:15',
        posted_by: 'CFO_Kramer',
        debit_account: '1150 Related-Party Loan Receivable - CEO',
        credit_account: '1010 Operating Cash',
        amount: 320000,
        risk_level: 'High',
        finding: 'Unauthorized officer loan wired to CEO without NordLB lender waiver (Event of Default).',
        linked_aje: 'AJE-14',
      },
    ],
    bank_reconciliation: {
      account_code: '1010',
      confirmation_ref: 'DB-8821',
      confirmed_bank_balance: 2645000,
      deposits_in_transit: [
        { reference: 'DIT-01', date: '2026-01-03', description: 'Klinikum Nord cheque held open post-FYE (window dressing)', amount: 610000, is_window_dressing: true },
        { reference: 'DIT-02', date: '2025-12-31', description: 'Valid year-end customer wire in transit', amount: 88500, is_window_dressing: false },
      ],
      outstanding_checks: [
        { reference: 'CHK-4410', date: '2025-12-28', description: 'Outstanding December vendor cheques', amount: 112000, is_stale: false },
      ],
      stale_checks: [
        { reference: 'CHK-1102', date: '2025-04-15', description: 'Stale vendor checks aged > 180 days', amount: 41500, is_stale: true },
      ],
      gl_balance: 3190000,
      restricted_cash_items: [
        { account_code: '1030', description: 'NordLB debt-service escrow account pledged as non-current collateral (IAS 7.48).', amount: 450000 },
      ],
    },
    ecl_aging_matrix: [
      { bucket_label: 'Current (0-30d)', gross_ar: 5100000, client_ecl_pct: 0.5, client_ecl: 25500, auditor_ecl_pct: 1.0, auditor_ecl: 51000, shortfall: 25500 },
      { bucket_label: '31-60 Days', gross_ar: 1650000, client_ecl_pct: 1.5, client_ecl: 24750, auditor_ecl_pct: 4.0, auditor_ecl: 66000, shortfall: 41250 },
      { bucket_label: '61-90 Days', gross_ar: 850000, client_ecl_pct: 3.5, client_ecl: 29750, auditor_ecl_pct: 12.0, auditor_ecl: 102000, shortfall: 72250 },
      { bucket_label: '91-120 Days', gross_ar: 520000, client_ecl_pct: 7.5, client_ecl: 39000, auditor_ecl_pct: 35.0, auditor_ecl: 182000, shortfall: 143000 },
      { bucket_label: '>120 Days', gross_ar: 430000, client_ecl_pct: 9.5, client_ecl: 41000, auditor_ecl_pct: 80.3, auditor_ecl: 345275, shortfall: 304275 },
    ],
    unrecorded_liabilities: [
      { supplier: 'Precision Optics GmbH', invoice_number: 'POG-2025-884', payment_date: '2026-01-12', service_period: 'Dec 2025', amount: 164000, linked_aje: 'AJE-10' },
      { supplier: 'Rheinland Legal Partners', invoice_number: 'RLP-2025-419', payment_date: '2026-01-18', service_period: 'Q4 2025', amount: 114500, linked_aje: 'AJE-10' },
    ],
    inventory_and_fixed_assets: [
      { account_code: '1210', category: 'Raw Materials', book_value: 2640000, misstatement_amount: -148000, finding: 'Physical count shrinkage shortfall (IAS 2.34).', linked_aje: 'AJE-03' },
      { account_code: '1230', category: 'Finished Goods', book_value: 2580000, misstatement_amount: -312000, finding: 'Gen-1 actuator NRV below carrying cost (IAS 2.28).', linked_aje: 'AJE-04' },
      { account_code: '1220', category: 'Work in Progress', book_value: 1580000, misstatement_amount: -310000, finding: 'Unallocated idle factory capacity improperly absorbed in WIP (IAS 2.13).', linked_aje: 'AJE-07' },
      { account_code: '1510', category: 'PPE', book_value: 12200000, misstatement_amount: -135000, finding: 'Routine maintenance repairs improperly capitalized to PPE (IAS 16.12).', linked_aje: 'AJE-09' },
    ],
    audit_adjustments: [
      { aje_id: 'AJE-01', area: 'Revenue Cutoff', standard: 'IFRS 15', description: 'Bill-and-Hold Robotics Revenue Cutoff Reversal', debit_account: '4010', credit_account: '1110', amount: 620000, pbt_impact: -330000, revenue_impact: -620000, cogs_impact: -290000, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Booked' },
      { aje_id: 'AJE-02', area: 'Revenue Deferral', standard: 'IFRS 15', description: 'Upfront Multi-Year Maintenance Deferral', debit_account: '4050', credit_account: '2160', amount: 270000, pbt_impact: -270000, revenue_impact: -270000, cogs_impact: 0, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Booked' },
      { aje_id: 'AJE-03', area: 'Inventory', standard: 'IAS 2', description: 'Raw Materials Physical Count Shrinkage', debit_account: '5010', credit_account: '1210', amount: 148000, pbt_impact: -148000, revenue_impact: 0, cogs_impact: 148000, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Booked' },
      { aje_id: 'AJE-04', area: 'Inventory', standard: 'IAS 2', description: 'Finished Goods NRV Write-Down', debit_account: '5010', credit_account: '1240', amount: 312000, pbt_impact: -312000, revenue_impact: 0, cogs_impact: 312000, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Booked' },
      { aje_id: 'AJE-05', area: 'Accruals', standard: 'IAS 37', description: 'Year-End Legal & Accrued Operating Expenses', debit_account: '6210', credit_account: '2110', amount: 580000, pbt_impact: -580000, revenue_impact: 0, cogs_impact: 0, opex_impact: 580000, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Booked' },
      { aje_id: 'AJE-06', area: 'Revenue Returns', standard: 'IFRS 15', description: 'Post-Year-End Credit Memo & Return Cutoff', debit_account: '4010', credit_account: '1110', amount: 400400, pbt_impact: -250400, revenue_impact: -400400, cogs_impact: -150000, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-07', area: 'Inventory WIP', standard: 'IAS 2', description: 'Idle Factory Capacity Overhead in WIP', debit_account: '5010', credit_account: '1220', amount: 310000, pbt_impact: -310000, revenue_impact: 0, cogs_impact: 310000, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-08', area: 'Inventory Reserve', standard: 'IAS 2', description: 'Additional Inventory Obsolescence & Slow-Moving Reserve', debit_account: '5010', credit_account: '1240', amount: 747000, pbt_impact: -747000, revenue_impact: 0, cogs_impact: 747000, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-09', area: 'Fixed Assets', standard: 'IAS 16', description: 'Routine Repairs Improperly Capitalized to PPE', debit_account: '6210', credit_account: '1510', amount: 135000, pbt_impact: -135000, revenue_impact: 0, cogs_impact: 0, opex_impact: 135000, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-10', area: 'Payables Cutoff', standard: 'IAS 37', description: 'Unrecorded Supplier Payables Cutoff', debit_account: '6210', credit_account: '2010', amount: 278500, pbt_impact: -278500, revenue_impact: 0, cogs_impact: 0, opex_impact: 278500, cash_impact: 0, unrecorded_payables_cash_impact: 278500, client_status: 'Unadjusted' },
      { aje_id: 'AJE-11', area: 'Receivables ECL', standard: 'IFRS 9', description: 'IFRS 9 ECL Allowance Shortfall', debit_account: '6310', credit_account: '1120', amount: 586275, pbt_impact: -586275, revenue_impact: 0, cogs_impact: 0, opex_impact: 586275, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-12', area: 'Cash & Bank', standard: 'IAS 7', description: 'Stale Outstanding Checks Reversal (>180d)', debit_account: '1010', credit_account: '2110', amount: 41500, pbt_impact: 0, revenue_impact: 0, cogs_impact: 0, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-13', area: 'Payroll Accrual', standard: 'IAS 19', description: 'Accrued Year-End Payroll Tax Adjustment', debit_account: '6210', credit_account: '2110', amount: 13000, pbt_impact: -13000, revenue_impact: 0, cogs_impact: 0, opex_impact: 13000, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
      { aje_id: 'AJE-14', area: 'Debt Covenants', standard: 'IAS 1.74', description: 'IAS 1.74 Reclassification of NordLB Term Loan in Default', debit_account: '2510', credit_account: '2150', amount: 9000000, pbt_impact: 0, revenue_impact: 0, cogs_impact: 0, opex_impact: 0, cash_impact: 0, unrecorded_payables_cash_impact: 0, client_status: 'Unadjusted' },
    ],
    covenants_and_completion: {
      lender_name: 'NordLB',
      min_interest_coverage: 5.0,
      min_cash: 3000000,
      max_debt_to_equity: null,
      related_party_restriction: true,
      unauthorized_officer_loan_amount: 320000,
      unauthorized_officer_loan_description: 'Unauthorized $320,000 CEO loan wired without NordLB lender waiver (Event of Default).',
      long_term_debt_amount: 9000000,
      unrecorded_payables_total: 278500,
      completion_gate_status: 'Blocked - Adverse Opinion (ISA 705.08)',
      total_da: 1850000,
    },
  };

  const validated = StructuredAuditPdfExtractionSchema.parse(rawStructured);
  assert.equal(validated.trial_balance.length, 38);
  assert.equal(validated.trial_balance.reduce((s, r) => s + r.unadjusted_balance, 0), 0);

  const pack = parseAuditPackFromFile({
    id: 'file-aurelia-38-pdf',
    fileName: 'Aurelia_MedTech_FY2025_Audit_Pack.pdf',
    ext: 'pdf',
    mimeType: 'application/pdf',
    sizeBytes: 420000,
    uploadedAt: '2026-12-08T12:00:00.000Z',
    documentType: 'Trial Balance',
    pageOrSheetCount: 18,
    sheetOrSourceLabel: 'Gemini Structured PDF Extraction',
    rawText: 'Structured multimodal PDF extraction payload for Aurelia MedTech & Robotics GmbH',
    headers: [],
    rows: [],
    extractedFields: [],
    warnings: [],
    structuredPdfData: validated,
    extractionEngine: 'gemini-structured-pdf',
  });

  // 1. Exact 38-account TB balance (0.00 variance) & Materiality (all 4 thresholds)
  assert.equal(pack.trialBalance.length, 38);
  assert.equal(pack.ingestionHealth.isBalanced, true);
  assert.equal(pack.ingestionHealth.debitCreditVariance, 0);
  assert.equal(pack.ingestionHealth.unmappedAccountsCount, 0);
  const mat = calculateISA320Materiality(pack.materiality);
  assert.equal(mat.overallMateriality, 230000);
  assert.equal(mat.performanceMateriality, 149500);
  assert.equal(mat.clearlyTrivialThreshold, 11500);
  assert.equal(mat.specificMateriality, 50000);

  // 2. Unadjusted figures
  const unadj = pack.dualColumnAnalysis.unadjustedAnalysis;
  assert.equal(unadj.summary.revenue, 37800000);
  assert.equal(unadj.summary.grossProfit, 14960000);
  assert.equal(unadj.ratios.find((r) => r.id === 'gross-margin')?.value, 39.58);
  assert.equal(unadj.summary.operatingProfit, 7550000);
  assert.equal(unadj.summary.profitBeforeTax, 5400000);
  assert.equal(unadj.summary.netProfit, 4388000);
  const unadjDso = unadj.ratios.find((r) => r.id === 'dso')?.value ?? 0;
  assert.ok(unadjDso >= 87.6 && unadjDso <= 89.2, `Expected DSO 87.6-89.2d, got ${unadjDso}`);
  assert.equal(unadj.ratios.find((r) => r.id === 'interest-coverage')?.value, 10.63);
  assert.equal(unadj.summary.unrestrictedCash, 3100000);
  assert.equal(unadj.summary.restrictedCashNonCurrent, 450000);

  // 3. Booked AJEs (5 items = -$1,640,000) -> Draft PBT = $3,760,000
  assert.equal(pack.dualColumnAnalysis.bookedAjes.length, 5);
  assert.equal(pack.dualColumnAnalysis.bookedPbtImpact, -1640000);
  assert.equal(pack.dualColumnAnalysis.bookedDraftAnalysis.summary.profitBeforeTax, 3760000);

  // 4. Fully Adjusted (9 unadjusted SUD = -$2,320,175; total -$3,960,175)
  assert.equal(pack.dualColumnAnalysis.unbookedAjes.length, 9);
  assert.equal(pack.dualColumnAnalysis.unbookedSudPbtImpact, -2320175);
  assert.equal(pack.dualColumnAnalysis.totalPbtImpact, -3960175);
  const full = pack.dualColumnAnalysis.fullyAdjustedAnalysis;
  assert.equal(full.summary.revenue, 36509600);
  assert.equal(full.summary.grossProfit, 12592600);
  assert.equal(full.ratios.find((r) => r.id === 'gross-margin')?.value, 34.49);
  assert.equal(full.summary.operatingProfit, 3589825);
  assert.equal(full.summary.profitBeforeTax, 1439825);
  assert.equal(full.ratios.find((r) => r.id === 'interest-coverage')?.value, 5.05);

  // 5. Subledgers populated with zero $0.00 placeholders
  assert.equal(pack.bankConfirmationRef, 'DB-8821');
  assert.equal(pack.bankEndingBalance, 2645000);
  assert.equal(pack.ledgerEndingBalance, 3190000);
  assert.equal(pack.restrictedCashAmount, 450000);
  assert.equal(pack.eclAgingMatrix.length, 5);
  assert.equal(pack.eclAgingMatrix.reduce((s, b) => s + b.gross_ar, 0), 8550000);
  assert.equal(pack.eclAgingMatrix.reduce((s, b) => s + b.auditor_ecl, 0), 746275);
  assert.equal(pack.unrecordedLiabilities.reduce((s, u) => s + u.amount, 0), 278500);
  assert.equal(pack.inventoryFixedAssets.length, 4);
  assert.equal(pack.inventoryFixedAssets[0].book_value, 2640000);
  assert.equal(pack.inventoryFixedAssets[0].misstatement_amount, -148000);

  // 6. NordLB Event of Default, Cash Floor Breach ($3,100,000 + $41,500 AJE-12 - $278,500 payables = $2,863,000 < $3,000,000), IAS 1.74 ($9,000,000) & Adverse Opinion
  const cov = pack.dualColumnAnalysis.covenantEvaluation;
  assert.equal(pack.dualColumnAnalysis.unrestrictedCashAfterUnrecordedPayables, 2863000);
  assert.equal(cov.hasEventOfDefault, true);
  assert.equal(cov.hasCovenantBreach, true);
  assert.equal(cov.ias174DebtReclassifiedAmount, 9000000);
  assert.ok(cov.opinionTrigger.includes('Adverse Opinion'));
  assert.ok(pack.bookedDraftFs && pack.fullyAdjustedFs);

  // 7. Double-Entry Integrity Guard blocks single-legged AJEs & keeps Fixed TB balanced to 0.00
  const brokenFinding = {
    id: 'FND-BROKEN',
    title: 'Single-legged malformed entry',
    standardRef: 'ISA 450',
    riskClassification: 'High' as const,
    rootCause: 'Test unbalanced guard',
    financialImpact: 50000,
    proposedAdjustment: 'DR 6210 50,000 (missing credit leg)',
    managementResponse: 'Pending',
    status: 'Open' as const,
    evidenceRef: 'TEST',
    adjustmentLines: [{ accountCode: '6210', accountName: 'G&A', fsCategory: 'Operating Expenses' as const, debit: 50000, credit: 0 }],
  };
  const fixingWithBroken = buildFinalFixingStudio({
    client: pack.client,
    engagement: pack.engagement,
    sourceFileName: pack.sourceFileName,
    originalTrialBalance: pack.trialBalance,
    findings: [...pack.findings, brokenFinding],
    workingPapers: pack.workingPapers,
    appliedFixIds: [...pack.findings.map((f) => f.id), 'FND-BROKEN'],
    materialityResult: mat,
    covenantBreaches: pack.covenantBreaches,
  });
  assert.equal(fixingWithBroken.unbalancedAjeErrors.length, 1);
  assert.equal(fixingWithBroken.afterMetrics.tbBalanced, true);
  assert.equal(fixingWithBroken.afterMetrics.tbDifference, 0);
  assert.equal(fixingWithBroken.afterMetrics.bookedAdjustmentsCount, fixingWithBroken.appliedAJEs.length);

  // 8. Currency formatting never outputs -$0.00 & PDF column styles sum to contentWidth
  assert.equal(formatMoney(-0, 'USD'), '$0.00');
  assert.equal(formatMoney(-0.001, 'USD'), '$0.00');
  const colStyles = computePdfColumnStyles(
    ['Line Item', 'GL Range', 'Unadjusted', 'Booked AJEs', 'Adjusted Draft', 'Unbooked (SUD)', 'Fully Adjusted'],
    515
  );
  const sumWidth = Object.values(colStyles).reduce((s, c) => s + c.cellWidth, 0);
  assert.ok(Math.abs(sumWidth - 515) < 0.05, `Expected PDF widths to sum to 515pt, got ${sumWidth}`);
});





