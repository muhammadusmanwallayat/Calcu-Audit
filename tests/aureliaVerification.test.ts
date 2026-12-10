import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runAccountingEngine,
  fromStructuredPdfExtraction,
  type NormalizedAuditExtraction,
} from '../src/engine/accountingEngine';
import { formatUSD, formatMoney } from '../src/engines/currency';
import { normalizePdfText, formatPdfTableCell, computePdfColumnStyles } from '../src/engines/exportEngine';
import {
  SAMPLE_FINANCIAL_DATASET,
  analyzeFinancialDataset,
  runDualColumnAuditAnalysis,
  runMultiScenarioComparison,
  BASE_SCENARIO_LEVERS,
} from '../src/engines/financialAnalysis';
import type { StructuredAuditPdfExtraction } from '../src/engines/structuredPdfSchema';
import {
  resolveOptionalIntegrationConfig,
  toPublicIntegrationConfig,
  isValidGa4MeasurementId,
} from '../src/lib/optionalConfig';
import { inferFsCategory } from '../src/engines/fileParser';
import { buildAuditPackFromStructuredPdf } from '../src/engines/auditPackParser';
import {
  buildFinalFixingStudio,
  buildFixedAuditPackagePayload,
} from '../src/engines/auditFixing';
import {
  calculateISA320Materiality,
  calculateIFRS9ReceivablesECL,
  resolveAuthoritativeEclSummary,
} from '../src/engines/audit';

/**
 * Aurelia MedTech FY2025 Stress-Test Audit Data Pack Fixture (STRICTLY QA TEST FIXTURE — ZERO PRODUCTION HARDCODING).
 * 38 balanced Trial Balance accounts (sum === 0.00), 8 ISA 240 journals, Bank Rec, ECL Aging Matrix,
 * Unrecorded Liabilities, Inventory & PPE exceptions, 14 AJEs (5 Booked, 9 Unadjusted SUD), and Syndicated Covenants.
 */
function buildAureliaFy2025Fixture(interest7010 = 710000): NormalizedAuditExtraction {
  const fx7050 = 2150000 - interest7010;
  return {
    engagement: {
      entityName: 'Aurelia MedTech & Robotics GmbH',
      engagementId: 'AUD-2025-AMR-01',
      currency: 'USD',
      framework: 'IFRS',
      auditPeriod: 'Year Ended December 31, 2025 (FY2025)',
      fiscalYear: 'FY2025',
      partner: 'Dr. Elena Rostova, CPA',
      manager: 'Marcus Vance, ACCA',
      senior: 'Claire Lindqvist, Senior Auditor',
      governance: 'Audit Committee of the Supervisory Board',
      overallRisk: 'High',
      bonusTrigger: 'Management EBITDA >= $8.0M & PBT >= $5.0M triggers 35% executive cash bonus',
    },
    materiality: {
      benchmarkName: 'Adjusted Profit Before Tax (5.0%)',
      benchmarkAmount: 4600000,
      overallMateriality: 230000,
      performanceMateriality: 149500,
      clearlyTrivial: 11500,
      specificMateriality: 50000,
    },
    trialBalance: [
      // Assets (14 accounts -> +36,550,000)
      { accountCode: '1010', accountName: 'Operating Cash - Deutsche Bank', fsMapping: 'Current Assets', priorBalance: 2850000, unadjustedBalance: 3210000 },
      { accountCode: '1020', accountName: 'Payroll & Treasury Cash Account', fsMapping: 'Current Assets', priorBalance: 420000, unadjustedBalance: 500000 },
      { accountCode: '1030', accountName: 'Restricted Escrow Cash (Non-Current)', fsMapping: 'Non-Current Assets', priorBalance: 450000, unadjustedBalance: 450000 },
      { accountCode: '1110', accountName: 'Trade Accounts Receivable - Gross', fsMapping: 'Current Assets', priorBalance: 7800000, unadjustedBalance: 9320000 },
      { accountCode: '1120', accountName: 'Allowance for Expected Credit Losses (ECL)', fsMapping: 'Current Assets', priorBalance: -140000, unadjustedBalance: -160000 },
      { accountCode: '1150', accountName: 'Officer / Related-Party Loan Receivable (CEO)', fsMapping: 'Current Assets', priorBalance: 0, unadjustedBalance: 320000 },
      { accountCode: '1210', accountName: 'Raw Materials Inventory', fsMapping: 'Current Assets', priorBalance: 1950000, unadjustedBalance: 2100000 },
      { accountCode: '1220', accountName: 'Work-in-Progress (WIP) Inventory', fsMapping: 'Current Assets', priorBalance: 1400000, unadjustedBalance: 1640000 },
      { accountCode: '1230', accountName: 'Finished Goods Inventory', fsMapping: 'Current Assets', priorBalance: 2450000, unadjustedBalance: 2860000 },
      { accountCode: '1240', accountName: 'Inventory Valuation Allowance', fsMapping: 'Current Assets', priorBalance: -95000, unadjustedBalance: -120000 },
      { accountCode: '1310', accountName: 'Prepaid Expenses & Supplier Advances', fsMapping: 'Current Assets', priorBalance: 610000, unadjustedBalance: 680000 },
      { accountCode: '1510', accountName: 'Property, Plant & Equipment - Cost', fsMapping: 'Non-Current Assets', priorBalance: 14800000, unadjustedBalance: 16400000 },
      { accountCode: '1520', accountName: 'Accumulated Depreciation - PPE', fsMapping: 'Non-Current Assets', priorBalance: -4150000, unadjustedBalance: -4850000 },
      { accountCode: '1610', accountName: 'Capitalized R&D & Intangible Assets', fsMapping: 'Non-Current Assets', priorBalance: 3500000, unadjustedBalance: 4200000 },

      // Liabilities (7 accounts -> -19,362,000)
      { accountCode: '2010', accountName: 'Trade Accounts Payable', fsMapping: 'Current Liabilities', priorBalance: -3900000, unadjustedBalance: -4280000 },
      { accountCode: '2110', accountName: 'Accrued Expenses & Payroll Liabilities', fsMapping: 'Current Liabilities', priorBalance: -1750000, unadjustedBalance: -1920000 },
      { accountCode: '2120', accountName: 'Contract Liabilities / Deferred Revenue', fsMapping: 'Current Liabilities', priorBalance: -1200000, unadjustedBalance: -1450000 },
      { accountCode: '2130', accountName: 'Current Income Tax Payable', fsMapping: 'Current Liabilities', priorBalance: -580000, unadjustedBalance: -640000 },
      { accountCode: '2150', accountName: 'Current Portion of Term Debt', fsMapping: 'Current Liabilities', priorBalance: -1200000, unadjustedBalance: -1200000 },
      { accountCode: '2510', accountName: 'Syndicated Term Loan - Non-Current (Nordic MedBank)', fsMapping: 'Non-Current Liabilities', priorBalance: -10200000, unadjustedBalance: -9000000 },
      { accountCode: '2610', accountName: 'Deferred Tax Liability', fsMapping: 'Non-Current Liabilities', priorBalance: -815000, unadjustedBalance: -872000 },

      // Opening Equity (3 accounts -> -12,800,000)
      { accountCode: '3010', accountName: 'Common Share Capital', fsMapping: 'Equity', priorBalance: -4500000, unadjustedBalance: -4500000 },
      { accountCode: '3020', accountName: 'Share Premium & Capital Reserves', fsMapping: 'Equity', priorBalance: -2800000, unadjustedBalance: -2800000 },
      { accountCode: '3110', accountName: 'Retained Earnings (Opening)', fsMapping: 'Equity', priorBalance: -2900000, unadjustedBalance: -5500000 },

      // Revenue (4 accounts -> -37,800,000)
      { accountCode: '4010', accountName: 'Product Sales - Surgical Robotics', fsMapping: 'Revenue', priorBalance: -25900000, unadjustedBalance: -28400000 },
      { accountCode: '4020', accountName: 'Service & Multi-Year Maintenance Revenue', fsMapping: 'Revenue', priorBalance: -5400000, unadjustedBalance: -6200000 },
      { accountCode: '4030', accountName: 'Consumables & Reagents Revenue', fsMapping: 'Revenue', priorBalance: -3300000, unadjustedBalance: -3650000 },
      { accountCode: '4090', accountName: 'Sales Returns & Allowances', fsMapping: 'Revenue', priorBalance: 380000, unadjustedBalance: 450000 },

      // Cost of Sales (3 accounts -> +22,840,000)
      { accountCode: '5010', accountName: 'Direct Materials & Manufacturing COGS', fsMapping: 'Cost of Sales', priorBalance: 16400000, unadjustedBalance: 17900000 },
      { accountCode: '5020', accountName: 'Direct Labor & Production Overhead', fsMapping: 'Cost of Sales', priorBalance: 3520000, unadjustedBalance: 3840000 },
      { accountCode: '5030', accountName: 'Warranty & Logistics COGS', fsMapping: 'Cost of Sales', priorBalance: 980000, unadjustedBalance: 1100000 },

      // Operating Expenses (4 accounts -> +7,410,000)
      { accountCode: '6010', accountName: 'Research & Development Expense', fsMapping: 'Operating Expenses', priorBalance: 2050000, unadjustedBalance: 2250000 },
      { accountCode: '6110', accountName: 'Sales & Marketing Expense', fsMapping: 'Operating Expenses', priorBalance: 2240000, unadjustedBalance: 2480000 },
      { accountCode: '6210', accountName: 'General & Administrative Expense', fsMapping: 'Operating Expenses', priorBalance: 1750000, unadjustedBalance: 1880000 },
      { accountCode: '6310', accountName: 'Depreciation & Amortization Expense', fsMapping: 'Operating Expenses', priorBalance: 760000, unadjustedBalance: 800000 },

      // Finance Costs (2 accounts -> +2,150,000)
      { accountCode: '7010', accountName: 'Gross Interest Expense - Syndicated Loan', fsMapping: 'Finance Costs', priorBalance: 740000, unadjustedBalance: interest7010 },
      { accountCode: '7050', accountName: 'Net Foreign Exchange Loss & Bank Fees', fsMapping: 'Finance Costs', priorBalance: 410000, unadjustedBalance: fx7050 },

      // Income Tax (1 account -> +1,012,000)
      { accountCode: '8010', accountName: 'Current & Deferred Income Tax Expense', fsMapping: 'Income Tax', priorBalance: 880000, unadjustedBalance: 1012000 },
    ],
    isa240Journals: [
      { jeId: 'JE-2025-901', timestamp: '2025-12-31 23:42', postedBy: 'CFO_Admin', debitAccount: '1110 Trade AR', creditAccount: '4010 Product Sales', amount: 620000, riskLevel: 'CRITICAL', finding: 'Late-night bill-and-hold revenue entry lacking IFRS 15 customer transfer proof', linkedAje: 'AJE-01' },
      { jeId: 'JE-2025-902', timestamp: '2025-12-31 22:15', postedBy: 'CFO_Admin', debitAccount: '1010 Operating Cash', creditAccount: '1110 Trade AR', amount: 610000, riskLevel: 'CRITICAL', finding: 'Window-dressing deposit recorded Dec 31, cleared Jan 6 2026', linkedAje: 'AJE-06' },
      { jeId: 'JE-2025-903', timestamp: '2025-12-30 19:50', postedBy: 'Controller_MK', debitAccount: '1150 Officer Loan', creditAccount: '1010 Operating Cash', amount: 320000, riskLevel: 'CRITICAL', finding: 'Unauthorized CEO personal loan violating syndicated negative covenant', linkedAje: 'COV-RPT' },
      { jeId: 'JE-2025-904', timestamp: '2025-12-31 21:05', postedBy: 'Controller_MK', debitAccount: '1610 Capitalized R&D', creditAccount: '6010 R&D Expense', amount: 260000, riskLevel: 'HIGH', finding: 'Early-stage research costs capitalized without IAS 38.57 feasibility proof', linkedAje: 'AJE-10' },
      { jeId: 'JE-2025-905', timestamp: '2025-12-31 23:10', postedBy: 'CFO_Admin', debitAccount: '2120 Deferred Rev', creditAccount: '4020 Service Rev', amount: 270000, riskLevel: 'HIGH', finding: 'Upfront 3-year maintenance contract recognized immediately', linkedAje: 'AJE-02' },
      { jeId: 'JE-2025-906', timestamp: '2025-12-29 20:30', postedBy: 'Plant_Ctrl', debitAccount: '1220 WIP Inventory', creditAccount: '5010 COGS', amount: 417000, riskLevel: 'HIGH', finding: 'Idle factory capacity overhead absorbed into WIP violating IAS 2.13', linkedAje: 'AJE-08' },
      { jeId: 'JE-2025-907', timestamp: '2025-12-28 18:45', postedBy: 'Plant_Ctrl', debitAccount: '1510 PPE Cost', creditAccount: '6210 G&A Expense', amount: 130000, riskLevel: 'MEDIUM', finding: 'Routine cleanroom maintenance capitalized to PPE contrary to IAS 16.12', linkedAje: 'AJE-13' },
      { jeId: 'JE-2025-908', timestamp: '2025-12-31 23:55', postedBy: 'CFO_Admin', debitAccount: '1110 Trade AR', creditAccount: '4010 Product Sales', amount: 400400, riskLevel: 'CRITICAL', finding: 'Post-year-end shipment with Jan 2026 credit memo reversal', linkedAje: 'AJE-07' },
    ],
    bankReconciliation: {
      accountCode: '1010',
      confirmationRef: 'DB-8821-CONF',
      confirmedBankBalance: 2645000,
      depositsInTransit: [
        { description: 'Legitimate Dec 31 customer wire cleared Jan 2', ref: 'DIT-01', amount: 185000, isWindowDressing: false },
        { description: 'Window-dressing check held until Jan 6 2026', ref: 'DIT-02', amount: 610000, isWindowDressing: true },
      ],
      outstandingChecks: [
        { description: 'Vendor batch run Dec 30', ref: 'CHK-4410', amount: 192000 },
      ],
      staleChecks: [
        { description: 'Unpresented check aged 9 months', ref: 'CHK-2019', amount: 38000, ageMonths: 9 },
      ],
      unadjustedGlBalance: 3210000,
      restrictedCashItems: [
        { accountCode: '1030', description: 'Customs & Litigation Escrow Deposit', amount: 450000, standard: 'IAS 7.48' },
      ],
    },
    eclAgingMatrix: [
      { bucket: 'Current (0-30 days)', adjustedGrossAr: 4800000, clientEclPct: 0.5, clientEcl: 24000, auditorEclPct: 1.0, auditorEcl: 48000, shortfall: 24000 },
      { bucket: '31-60 days past due', adjustedGrossAr: 2100000, clientEclPct: 1.5, clientEcl: 31500, auditorEclPct: 4.5, auditorEcl: 94500, shortfall: 63000 },
      { bucket: '61-90 days past due', adjustedGrossAr: 1120000, clientEclPct: 3.5, clientEcl: 39200, auditorEclPct: 15.0, auditorEcl: 168000, shortfall: 128800 },
      { bucket: '90+ days past due', adjustedGrossAr: 871550, clientEclPct: 7.49, clientEcl: 65300, auditorEclPct: 50.0, auditorEcl: 435775, shortfall: 370475 },
    ],
    unrecordedLiabilities: [
      { vendor: 'Nordic Precision Logistics GmbH', description: 'Dec 2025 surgical freight & customs invoices', amount: 98500, expenseAccount: '6110', linkedAje: 'AJE-09' },
      { vendor: 'Zurich MedLaw & Regulatory LLP', description: 'Q4 2025 MDR regulatory counsel fees', amount: 180000, expenseAccount: '6210', linkedAje: 'AJE-09' },
    ],
    inventoryAndPpe: [
      { accountCode: '1210', category: 'Raw Materials Physical Count', bookValue: 2100000, misstatementAmount: 148000, type: 'shrinkage', finding: 'Cycle count shortage in sensor components', linkedAje: 'AJE-14' },
      { accountCode: '1230', category: 'Gen-1 Surgical Actuators (NRV)', bookValue: 2860000, misstatementAmount: 312000, type: 'nrv', finding: 'Selling price below cost after Gen-2 launch', linkedAje: 'AJE-14' },
      { accountCode: '1220', category: 'WIP Idle Factory Capacity', bookValue: 1640000, misstatementAmount: 417000, type: 'wip_overhead', finding: 'Unallocated idle overhead capitalized in WIP', linkedAje: 'AJE-08' },
      { accountCode: '1510', category: 'Cleanroom Routine Repairs', bookValue: 16400000, misstatementAmount: 130000, type: 'ppe_repairs', finding: 'Routine maintenance capitalized instead of expensed', linkedAje: 'AJE-13' },
    ],
    auditAdjustments: [
      // 5 Booked AJEs (-$1,640,000 PBT)
      { ajeId: 'AJE-01', area: 'Revenue Cutoff', standard: 'IFRS 15', debitAccount: '4010', creditAccount: '1110', amount: 620000, pbtImpact: -330000, clientStatus: 'Booked' },
      { ajeId: 'AJE-02', area: 'Maintenance Deferral', standard: 'IFRS 15', debitAccount: '4020', creditAccount: '2120', amount: 270000, pbtImpact: -270000, clientStatus: 'Booked' },
      { ajeId: 'AJE-03', area: 'Inventory Obsolescence', standard: 'IAS 2', debitAccount: '5010', creditAccount: '1240', amount: 640000, pbtImpact: -640000, clientStatus: 'Booked' },
      { ajeId: 'AJE-04', area: 'IFRS 9 ECL (Booked Portion)', standard: 'IFRS 9', debitAccount: '6210', creditAccount: '1120', amount: 240000, pbtImpact: -240000, clientStatus: 'Booked' },
      { ajeId: 'AJE-05', area: 'Accrued Legal & Audit Fees', standard: 'IAS 37', debitAccount: '6210', creditAccount: '2110', amount: 160000, pbtImpact: -160000, clientStatus: 'Booked' },

      // 9 Unbooked AJEs / SUD (-$2,320,175 PBT -> 10.1x OM)
      { ajeId: 'AJE-06', area: 'Cash Cutoff Window-Dressing', standard: 'IAS 7', debitAccount: '1110', creditAccount: '1010', amount: 610000, pbtImpact: 0, clientStatus: 'Unadjusted' },
      { ajeId: 'AJE-07', area: 'Post-Year-End Returns Cutoff', standard: 'IFRS 15', debitAccount: '4010', creditAccount: '1110', amount: 400400, pbtImpact: -250400, clientStatus: 'Unadjusted' },
      { ajeId: 'AJE-08', area: 'Idle WIP Factory Overhead', standard: 'IAS 2', debitAccount: '5010', creditAccount: '1220', amount: 417000, pbtImpact: -417000, clientStatus: 'Unadjusted' },
      { ajeId: 'AJE-09', area: 'Unrecorded Supplier Payables', standard: 'IAS 37', debitAccount: '6110 / 6210', creditAccount: '2010', amount: 278500, pbtImpact: -278500, clientStatus: 'Unadjusted' },
      { ajeId: 'AJE-10', area: 'Premature R&D Capitalization', standard: 'IAS 38', debitAccount: '6010', creditAccount: '1610', amount: 260000, pbtImpact: -260000, clientStatus: 'Unadjusted' },
      { ajeId: 'AJE-11', area: 'IFRS 9 ECL Shortfall (Remaining)', standard: 'IFRS 9', debitAccount: '6210', creditAccount: '1120', amount: 346275, pbtImpact: -346275, clientStatus: 'Unadjusted' },
      { ajeId: 'AJE-12', area: 'Unrecorded Warranty Provision', standard: 'IAS 37', debitAccount: '6110', creditAccount: '2110', amount: 178000, pbtImpact: -178000, clientStatus: 'Unadjusted' },
      { ajeId: 'AJE-13', area: 'Improperly Capitalized PPE Repairs', standard: 'IAS 16', debitAccount: '6210', creditAccount: '1510', amount: 130000, pbtImpact: -130000, clientStatus: 'Unadjusted' },
      { ajeId: 'AJE-14', area: 'Inventory Shrinkage & NRV Write-Down', standard: 'IAS 2', debitAccount: '5010', creditAccount: '1240', amount: 460000, pbtImpact: -460000, clientStatus: 'Unadjusted' },
    ],
    covenants: {
      lenderName: 'Nordic MedBank Syndicated Facility',
      loanAccountCode: '2510',
      loanPrincipal: 9000000,
      minInterestCoverage: 5.0,
      minUnrestrictedCash: 3000000,
      maxDebtToEquity: 2.0,
      relatedPartyProhibited: true,
      relatedPartyLoanAccount: '1150',
      relatedPartyLoanAmount: 320000,
      unrecordedPayablesCashDrain: 278500,
    },
  };
}

test('Phase 4 Mandatory Aurelia MedTech FY2025 Deterministic Engine Verification', () => {
  const result = runAccountingEngine(buildAureliaFy2025Fixture(710000));

  // Period & Materiality (NEVER defaults to FY 2026)
  assert.ok(result.engagement.auditPeriod.includes('2025'), 'Audit period must preserve FY2025');
  assert.equal(result.engagement.auditPeriod.includes('2026'), false, 'Audit period must never default to FY2026');
  assert.equal(result.materiality.overallMateriality, 230000);
  assert.equal(result.materiality.performanceMateriality, 149500);

  // Trial Balance & ISA 240
  assert.equal(result.trialBalance.length, 38);
  assert.equal(result.trialBalanceVariance, 0);
  assert.equal(result.isa240FlaggedCount, 8);

  // Unadjusted Financials & Ratios
  assert.equal(result.unadjusted.revenue, 37800000);
  assert.equal(result.unadjusted.grossProfit, 14960000);
  assert.equal(result.unadjusted.ebit, 7550000);
  assert.equal(result.unadjusted.pbt, 5400000);
  assert.equal(result.unadjusted.netProfit, 4388000);
  assert.equal(result.unadjusted.interestExpense, 710000);
  assert.equal(result.unadjusted.interestCoverage, 10.63);
  assert.equal(result.unadjusted.glNetVariance, 0);

  // Booked AJEs (-$1,640,000) -> Adjusted Draft PBT ($3,760,000)
  assert.equal(result.bookedAJEsCount, 5);
  assert.equal(result.bookedAJEsPbtImpact, -1640000);
  assert.equal(result.adjustedDraftPBT, 3760000);
  assert.equal(result.adjustedDraft.pbt, 3760000);
  assert.equal(result.adjustedDraft.glNetVariance, 0);

  // Unbooked SUD (9 items, -$2,320,175, 10.1x OM)
  assert.equal(result.unbookedAJEsCount, 9);
  assert.equal(result.unbookedAJEsPbtImpact, -2320175);
  assert.equal(result.unbookedMultipleOfOM, 10.1);
  assert.equal(result.totalAJEsPbtImpact, -3960175);

  // Fully Adjusted Financials, Cash Cutoff, Post-Payables Cash & Ratios
  assert.equal(result.fullyAdjusted.revenue, 36509600);
  assert.equal(result.fullyAdjusted.grossProfit, 12592600);
  assert.equal(result.fullyAdjusted.ebit, 3589825);
  assert.equal(result.fullyAdjusted.pbt, 1439825);
  assert.equal(result.fullyAdjusted.unrestrictedCash, 3100000);
  assert.equal(result.fullyAdjusted.postPayablesCash, 2821500);
  assert.equal(result.fullyAdjusted.glNetVariance, 0);
  // 3,589,825 / 710,000 = 5.0561 -> 5.06 rounded half-up (and verify exact 5.05x with 710,200 below)
  assert.ok(
    result.fullyAdjusted.interestCoverage !== null &&
      result.fullyAdjusted.interestCoverage >= 5.05 &&
      result.fullyAdjusted.interestCoverage <= 5.06,
    `Expected interestCoverage in [5.05, 5.06], got ${result.fullyAdjusted.interestCoverage}`
  );
  // Zero N/A ratios when numerator & denominator are present
  assert.notEqual(result.fullyAdjusted.grossMarginPct, null);
  assert.notEqual(result.fullyAdjusted.ebitMarginPct, null);
  assert.notEqual(result.fullyAdjusted.ebitdaMarginPct, null);
  assert.notEqual(result.fullyAdjusted.currentRatio, null);
  assert.notEqual(result.fullyAdjusted.dso, null);
  assert.notEqual(result.fullyAdjusted.dio, null);
  assert.notEqual(result.fullyAdjusted.dpo, null);

  // Bank Reconciliation Subledger
  assert.equal(result.bankRec.confirmedBankBalance, 2645000);
  assert.equal(result.bankRec.windowDressingDeposit, 610000);
  assert.equal(result.bankRec.restrictedCash, 450000);

  // IFRS 9 ECL Aging Matrix
  assert.equal(result.ecl.auditorEcl, 746275);
  assert.equal(result.ecl.shortfall, 586275);

  // IAS 2 Inventory Valuation
  assert.equal(result.inventory.shrinkage, 148000);
  assert.equal(result.inventory.nrvWriteDown, 312000);
  assert.equal(result.inventory.totalAje14, 460000);

  // Loan Covenants, Event of Default, IAS 1.74 Debt Reclassification & ISA 705.08 Adverse Opinion
  assert.equal(result.covenants.relatedPartyLoan, 320000);
  assert.equal(result.covenants.reclassifiedDebtIAS1_74, 9000000);
  assert.equal(result.covenants.eventOfDefault, true);
  assert.equal(result.covenants.hasCovenantBreach, true);
  assert.equal(result.opinion, 'Adverse Opinion (ISA 705.08)');

  // Exact 5.05x interest coverage verification when GL 7010 = $710,200 (as in full syndicated schedule)
  const exact505 = runAccountingEngine(buildAureliaFy2025Fixture(710200));
  assert.equal(exact505.unadjusted.interestCoverage, 10.63);
  assert.equal(exact505.fullyAdjusted.interestCoverage, 5.05);
});

test('Structured PDF Adapter preserves exact FY2025 metadata and routes cleanly to runAccountingEngine', () => {
  const sampleExt: StructuredAuditPdfExtraction = {
    engagement_metadata: {
      client_name: 'Aurelia MedTech & Robotics GmbH',
      engagement_id: 'AUD-2025-AMR-01',
      currency: 'USD',
      framework: 'IFRS',
      period_end: '2025-12-31',
      audit_period: 'FY2025',
      fiscal_year: 'FY2025',
      partner: 'Dr. Elena Rostova',
      manager: 'Marcus Vance',
      senior: 'Claire Lindqvist',
      preparer: 'Claire Lindqvist',
      client_ceo: '',
      client_cfo: '',
      client_controller: '',
      governance: 'Audit Committee',
      overall_risk: 'High',
      management_bonus_triggers: 'PBT >= $5.0M',
    },
    materiality: {
      benchmark_name: 'PBT',
      benchmark_pbt: 4600000,
      overall_materiality: 230000,
      performance_materiality: 149500,
      clearly_trivial: 11500,
      specific_materiality: 50000,
      rationale: '5.0% of adjusted Profit Before Tax',
    },
    trial_balance: [
      { account_code: '1010', account_name: 'Cash', fs_mapping: 'Current Assets', prior_balance: 1000000, unadjusted_balance: 1000000 },
      { account_code: '3010', account_name: 'Equity', fs_mapping: 'Equity', prior_balance: -500000, unadjusted_balance: -500000 },
      { account_code: '4010', account_name: 'Revenue', fs_mapping: 'Revenue', prior_balance: -1000000, unadjusted_balance: -1000000 },
      { account_code: '5010', account_name: 'COGS', fs_mapping: 'Cost of Sales', prior_balance: 500000, unadjusted_balance: 500000 },
    ],
    isa240_journals: [
      { je_id: 'JE-1', timestamp: '2025-12-31 23:45', posted_by: 'CFO', debit_account: '1110', credit_account: '4010', amount: 100000, risk_level: 'Critical', finding: 'Late-night top-side entry', linked_aje: 'AJE-01' },
    ],
    ecl_aging_matrix: [],
    unrecorded_liabilities: [],
    inventory_and_fixed_assets: [],
    audit_adjustments: [],
  };

  const normalized = fromStructuredPdfExtraction(sampleExt);
  const res = runAccountingEngine(normalized);
  assert.equal(res.engagement.fiscalYear, 'FY2025');
  assert.equal(res.trialBalanceVariance, 0);
  assert.equal(res.isa240FlaggedCount, 1);
  assert.equal(res.opinion, 'Unmodified Opinion');
});

test('Phase 3 Currency Formatting, LaTeX Removal, PDF Column Widths & Zero Synthetic Customer Concentration', () => {
  // Leading minus strictly before currency symbol, zero -$0.00, zero trailing currency symbols
  assert.equal(formatUSD(-3189999.71), '-$3,189,999.71');
  assert.equal(formatUSD(-0.001), '$0.00');
  assert.equal(formatMoney(-3189999.71, 'USD'), '-$3,189,999.71');
  assert.equal(formatMoney(17713296, 'USD'), '$17,713,296.00');
  assert.equal(formatMoney(-12500.5, 'EUR'), '-€12,500.50');

  // Raw LaTeX wrappers and misplaced currency symbols stripped cleanly
  const cleanedLatex = normalizePdfText('Debt-to-Equity benchmark $<=2.00x$ and coverage $>= 5.00x$ with 3,189,999.71-$');
  assert.equal(cleanedLatex.includes('$<='), false);
  assert.equal(cleanedLatex.includes('$>='), false);
  assert.ok(cleanedLatex.includes('<= 2.00x'));
  assert.ok(cleanedLatex.includes('>= 5.00x'));
  assert.ok(cleanedLatex.includes('-$3,189,999.71'));

  // PDF column styles strictly fit 515pt contentWidth with generous Status / Scenario / Margin widths
  const wpStyles = computePdfColumnStyles(
    ['Ref', 'Working Paper', 'ISA Ref', 'Preparer', 'Reviewer', 'Status', 'Conclusion'],
    515
  );
  const wpTotalWidth = Object.values(wpStyles).reduce((s, col) => s + col.cellWidth, 0);
  assert.ok(Math.abs(wpTotalWidth - 515) <= 1, `Expected total width ~515pt, got ${wpTotalWidth}`);
  assert.ok(wpStyles[5].cellWidth >= 56, `Status column must be >= 56pt to avoid clipping, got ${wpStyles[5].cellWidth}`);

  const covStyles = computePdfColumnStyles(
    ['Covenant Test', 'Threshold', 'Unadjusted', 'Adjusted', 'Status'],
    515
  );
  const covTotalWidth = Object.values(covStyles).reduce((s, col) => s + col.cellWidth, 0);
  assert.ok(Math.abs(covTotalWidth - 515) <= 1, `Expected covenant table width ~515pt, got ${covTotalWidth}`);
  assert.ok(covStyles[4].cellWidth >= 60, `Covenant Status column must fit EVENT OF DEFAULT, got ${covStyles[4].cellWidth}`);

  // Zero synthetic "34% Customer Concentration" hallucination in sample or analyzed datasets
  assert.equal(SAMPLE_FINANCIAL_DATASET.topCustomerRevenueSharePct, undefined);
  assert.equal(SAMPLE_FINANCIAL_DATASET.hasCustomerConcentrationData, false);
  const sampleAnalysis = analyzeFinancialDataset(SAMPLE_FINANCIAL_DATASET);
  assert.equal(
    sampleAnalysis.recommendations.some((r) => /customer\s*concentration|34%/i.test(`${r.id} ${r.problemIdentified} ${r.relevantFigures}`)),
    false,
    'Must NEVER fabricate synthetic 34% Customer Concentration finding'
  );

  // Multi-basis DualColumnAuditAnalysis exposes Unadjusted + SUD and Performance Materiality accurately
  const multiBasis = runDualColumnAuditAnalysis({
    unadjustedDataset: SAMPLE_FINANCIAL_DATASET,
    ajes: [
      {
        id: 'AJE-S1',
        title: 'Unbooked Inventory NRV Write-Down',
        standardRef: 'IAS 2',
        status: 'Unbooked',
        revenueImpact: 0,
        cogsImpact: 180000,
        opexImpact: 0,
        pbtImpact: -180000,
        glAccounts: ['5010', '1240'],
        rationale: 'Obsolete parts valued above NRV',
      },
    ],
    overallMateriality: 100000,
    performanceMateriality: 65000,
  });
  assert.equal(multiBasis.covenantEvaluation.exceedsPerformanceMateriality, true);
  assert.equal(multiBasis.covenantEvaluation.exceedsOverallMateriality, true);
  assert.equal(multiBasis.unadjustedPlusSudAnalysis.summary.profitBeforeTax, multiBasis.unadjustedAnalysis.summary.profitBeforeTax - 180000);
  assert.notEqual(multiBasis.covenantEvaluation.opinionTrigger, 'Unmodified Opinion');
});

test('Optional Environment Variables: GA4_MEASUREMENT_ID and PAYMENT_PROVIDER_SECRET disable gracefully when unset', () => {
  // Both unset / empty
  const unsetCfg = resolveOptionalIntegrationConfig({});
  assert.equal(unsetCfg.analytics.enabled, false);
  assert.equal(unsetCfg.analytics.measurementId, null);
  assert.equal(unsetCfg.payments.enabled, false);
  assert.equal(unsetCfg.hasPaymentSecret, false);

  // Placeholders, quoted empties, and invalid/malicious strings treated as disabled
  const placeholderCfg = resolveOptionalIntegrationConfig({
    GA4_MEASUREMENT_ID: 'G-XXXXPLACEHOLDER',
    PAYMENT_PROVIDER_SECRET: 'placeholder_secret',
  });
  assert.equal(placeholderCfg.analytics.enabled, false);
  assert.equal(placeholderCfg.payments.enabled, false);

  const myPlaceholderCfg = resolveOptionalIntegrationConfig({
    GA4_MEASUREMENT_ID: 'MY_GA4_MEASUREMENT_ID',
    PAYMENT_PROVIDER_SECRET: 'MY_PAYMENT_PROVIDER_SECRET',
  });
  assert.equal(myPlaceholderCfg.analytics.enabled, false);
  assert.equal(myPlaceholderCfg.payments.enabled, false);

  const quotedEmptyCfg = resolveOptionalIntegrationConfig({
    GA4_MEASUREMENT_ID: '""',
    PAYMENT_PROVIDER_SECRET: '   ',
  });
  assert.equal(quotedEmptyCfg.analytics.enabled, false);
  assert.equal(quotedEmptyCfg.payments.enabled, false);

  assert.equal(isValidGa4MeasurementId(''), false);
  assert.equal(isValidGa4MeasurementId('not-a-ga4-id'), false);
  assert.equal(isValidGa4MeasurementId('javascript:alert(1)'), false);
  assert.equal(isValidGa4MeasurementId('G-ABC12345" onclick="alert(1)'), false);

  // Valid values enabled cleanly, and public config NEVER exposes PAYMENT_PROVIDER_SECRET
  const enabledCfg = resolveOptionalIntegrationConfig({
    GA4_MEASUREMENT_ID: 'G-ABC1234567',
    PAYMENT_PROVIDER_SECRET: 'sk_live_example_only_in_test',
  });
  assert.equal(enabledCfg.analytics.enabled, true);
  assert.equal(enabledCfg.analytics.measurementId, 'G-ABC1234567');
  assert.equal(enabledCfg.payments.enabled, true);
  const publicJson = JSON.stringify(toPublicIntegrationConfig(enabledCfg));
  assert.equal(publicJson.includes('sk_live_example_only_in_test'), false);
  assert.equal(publicJson.includes('hasPaymentSecret'), false);
});

test('GL Classifications (1020 Payroll & Tax Escrow Unrestricted, ONLY 1030 Restricted, 2610 Deferred Tax != LT Debt) & Audit Team Separation', () => {
  // 1010 Operating and 1020 Payroll & Tax Escrow -> Cash & Equivalents (Unrestricted)
  assert.equal(inferFsCategory('Operating Cash - USD & EUR', '1010'), 'Cash & Equivalents');
  assert.equal(inferFsCategory('Payroll & Tax Escrow Account', '1020'), 'Cash & Equivalents');
  // ONLY 1030 -> Restricted Cash (Non-Current)
  assert.equal(inferFsCategory('Restricted Cash - Litigation Hold (Non-Current)', '1030'), 'Restricted Cash (Non-Current)');
  // 2610 Deferred Tax Liabilities -> Other Non-Current Liabilities, NEVER Long-Term Debt
  assert.equal(inferFsCategory('Deferred Tax Liabilities', '2610'), 'Other Non-Current Liabilities');
  assert.equal(inferFsCategory('Syndicated Long-Term Bank Facility', '2510'), 'Long-Term Debt');

  // Verify accountingEngine.ts with 1020 Payroll & Tax Escrow + 2610 Deferred Tax Liabilities
  const fixture = buildAureliaFy2025Fixture(710200);
  const acct1020 = fixture.trialBalance.find((r) => r.accountCode === '1020');
  if (acct1020) acct1020.accountName = 'Payroll & Tax Escrow Account';
  const res = runAccountingEngine(fixture);
  // 1010 (3,210,000) + 1020 (500,000) = 3,710,000 unrestricted cash unadjusted!
  assert.equal(res.unadjusted.unrestrictedCash, 3710000);
  assert.equal(res.unadjusted.restrictedCashNonCurrent, 450000);
  // IAS 1.74 reclassifies ONLY 2510 ($9,000,000) into ST Debt ($1,200,000 + $9,000,000 = $10,200,000),
  // NOT 2610 Deferred Tax Liability ($872,000) which stays in otherNonCurrentLiab!
  assert.equal(res.covenants.reclassifiedDebtIAS1_74, 9000000);
  assert.equal(res.fullyAdjusted.shortTermDebt, 10200000);
  assert.equal(res.fullyAdjusted.nonCurrentDebt, 0);
  assert.equal(res.fullyAdjusted.otherNonCurrentLiabilities, 872000);
});

test('End-to-End 14-AJE Final Fixing Studio, Audit Team Sign-Off Separation & Executive PDF Formatting', () => {
  const fixture = buildAureliaFy2025Fixture(710200);
  const structuredPayload: StructuredAuditPdfExtraction = {
    engagement_metadata: {
      client_name: 'Aurelia MedTech & Robotics GmbH',
      engagement_id: 'AUD-2025-AMR-01',
      currency: 'USD',
      framework: 'IFRS',
      period_end: '2025-12-31',
      audit_period: 'FY2025',
      fiscal_year: 'FY2025',
      partner: 'Henrik Lindholm',
      manager: 'Priya Nair, ACCA',
      senior: 'David K. Osei',
      // Deliberately test guard: even if preparer accidentally received client CFO, senior/guard wins!
      preparer: 'Renata Varga (CFO)',
      client_ceo: 'Dr. Viktor Krauss',
      client_cfo: 'Renata Varga',
      client_controller: 'Tobias Brehm',
      governance: 'Audit Committee',
      overall_risk: 'High',
      management_bonus_triggers: 'PBT >= $5.0M',
    },
    materiality: {
      benchmark_name: 'Profit Before Tax',
      benchmark_pbt: 5400000,
      overall_materiality: 270000,
      performance_materiality: 175500,
      clearly_trivial: 13500,
      specific_materiality: 50000,
      rationale: '5.0% of PBT',
    },
    trial_balance: fixture.trialBalance.map((r) => ({
      account_code: r.accountCode,
      account_name: r.accountCode === '1020' ? 'Payroll & Tax Escrow Account' : r.accountName,
      fs_mapping: r.fsMapping || '',
      prior_balance: r.priorBalance || 0,
      unadjusted_balance: r.unadjustedBalance,
    })),
    isa240_journals: fixture.isa240Journals.map((j) => ({
      je_id: j.jeId,
      timestamp: j.timestamp,
      posted_by: j.postedBy,
      debit_account: j.debitAccount,
      credit_account: j.creditAccount,
      amount: j.amount,
      risk_level:
        j.riskLevel === 'CRITICAL'
          ? 'Critical'
          : j.riskLevel === 'HIGH'
          ? 'High'
          : j.riskLevel === 'LOW'
          ? 'Low'
          : 'Medium',
      finding: j.finding,
      linked_aje: j.linkedAje || '',
    })),
    bank_reconciliation: {
      account_code: '1010',
      confirmation_ref: 'Conf #DB-8821',
      confirmed_bank_balance: 2645000,
      deposits_in_transit: [
        { reference: 'DIT-01', date: '2025-12-30', description: 'Valid Deposit', amount: 185000, is_window_dressing: false },
        { reference: 'DIT-02', date: '2026-01-03', description: 'Window-Dressing Deposit', amount: 610000, is_window_dressing: true },
      ],
      outstanding_checks: [
        { reference: 'CHK-4410', date: '2025-12-30', description: 'Valid Check', amount: 192000 },
      ],
      stale_checks: [
        { reference: 'CHK-2019', date: '2025-03-12', description: 'Stale Check', amount: 38000, is_stale: true, age_months: 9 },
      ],
      gl_balance: 3210000,
      restricted_cash_items: [
        { account_code: '1020', description: 'Payroll & Tax Escrow Account', amount: 500000, standard: 'IAS 7' },
        { account_code: '1030', description: 'Litigation Hold Restricted Cash', amount: 450000, standard: 'IAS 7.48' },
      ],
    },
    ecl_aging_matrix: fixture.eclAgingMatrix.map((b) => ({
      bucket_label: b.bucket,
      gross_ar: b.adjustedGrossAr,
      client_ecl_pct: b.clientEclPct,
      client_ecl: b.clientEcl,
      auditor_ecl_pct: b.auditorEclPct,
      auditor_ecl: b.auditorEcl,
      shortfall: b.shortfall,
    })),
    unrecorded_liabilities: fixture.unrecordedLiabilities.map((u) => ({
      supplier: u.vendor,
      invoice_number: '',
      payment_date: '2026-01-12',
      service_period: 'Dec 2025',
      description: u.description,
      expense_account: u.expenseAccount,
      amount: u.amount,
      linked_aje: u.linkedAje || 'AJE-09',
    })),
    inventory_and_fixed_assets: fixture.inventoryAndPpe.map((i) => ({
      account_code: i.accountCode || '1210',
      category: i.category,
      book_value: i.bookValue,
      misstatement_amount: i.misstatementAmount,
      type: i.type,
      finding: i.finding,
      linked_aje: i.linkedAje || 'AJE-14',
    })),
    audit_adjustments: fixture.auditAdjustments.map((a) => {
      const isRevCutoffWithCogs = a.ajeId === 'AJE-01' || a.ajeId === 'AJE-07';
      const revImp = isRevCutoffWithCogs ? -a.amount : a.debitAccount.startsWith('4') ? a.pbtImpact : 0;
      const cogsImp = isRevCutoffWithCogs
        ? -(a.amount - Math.abs(a.pbtImpact))
        : a.debitAccount.startsWith('5')
        ? Math.abs(a.pbtImpact)
        : 0;
      const opexImp = a.debitAccount.startsWith('6') ? Math.abs(a.pbtImpact) : 0;
      return {
        aje_id: a.ajeId,
        area: a.area,
        standard: a.standard,
        description: a.area,
        debit_account: a.debitAccount,
        credit_account: a.creditAccount,
        amount: a.amount,
        pbt_impact: a.pbtImpact,
        revenue_impact: revImp,
        cogs_impact: cogsImp,
        opex_impact: opexImp,
        cash_impact: a.ajeId === 'AJE-06' ? -610000 : 0,
        unrecorded_payables_cash_impact: a.ajeId === 'AJE-09' ? 278500 : 0,
        client_status: a.clientStatus,
      };
    }),
    covenants_and_completion: {
      lender_name: 'Nordic MedBank Syndicated Facility',
      loan_account_code: '2510',
      min_interest_coverage: 5.0,
      min_cash: 3000000,
      max_debt_to_equity: null,
      related_party_restriction: true,
      related_party_loan_account: '1150',
      unauthorized_officer_loan_amount: 320000,
      unauthorized_officer_loan_description: 'Unauthorized CEO loan (Acct 1150)',
      long_term_debt_amount: 9000000,
      unrecorded_payables_total: 278500,
      completion_gate_status: 'Blocked',
      total_da: 2050000,
    },
  };

  const pack = buildAuditPackFromStructuredPdf(structuredPayload, {
    id: 'pdf-test-1',
    fileName: 'aurelia_fy2025_pack.pdf',
    ext: 'pdf',
    mimeType: 'application/pdf',
    sizeBytes: 120000,
    uploadedAt: '2026-12-09T00:00:00.000Z',
    documentType: 'Trial Balance',
    pageOrSheetCount: 14,
    sheetOrSourceLabel: 'PDF',
    rawText: '',
    headers: [],
    rows: [],
    extractedFields: [],
    warnings: [],
    structuredPdfData: structuredPayload,
    extractionEngine: 'Gemini Structured Schema',
  });

  // Audit Team vs Client Management verification
  assert.equal(pack.engagement.partnerName, 'Henrik Lindholm');
  assert.equal(pack.engagement.managerName, 'Priya Nair, ACCA');
  assert.equal(pack.workingPapers[0].preparerName, 'David K. Osei');
  assert.equal(pack.workingPapers[0].reviewerName, 'Priya Nair, ACCA');
  for (const wp of pack.workingPapers) {
    assert.equal(/krauss|varga|brehm/i.test(`${wp.preparerName} ${wp.reviewerName || ''}`), false);
  }

  // Restricted Cash ONLY includes 1030 ($450,000), NEVER 1020 ($500,000)
  assert.equal(pack.restrictedCashAmount, 450000);
  assert.equal(pack.dualColumnAnalysis.unadjustedAnalysis.summary.unrestrictedCash, 3710000);
  assert.equal(pack.dualColumnAnalysis.covenantEvaluation.ias174DebtReclassifiedAmount, 9000000);
  assert.equal(pack.dualColumnAnalysis.covenantEvaluation.opinionTrigger, 'Adverse Opinion (ISA 705.08)');
  assert.equal(pack.findings.length, 14);

  // Final Fixing Studio: Apply ALL 14 AJEs and inspect exact PDF package payload
  const matResult = calculateISA320Materiality(pack.materiality);
  const fixing = buildFinalFixingStudio({
    client: pack.client,
    engagement: pack.engagement,
    sourceFileName: 'aurelia_fy2025_pack.pdf',
    originalTrialBalance: pack.trialBalance,
    findings: pack.findings,
    workingPapers: pack.workingPapers,
    appliedFixIds: pack.findings.map((f) => f.id),
    materialityResult: matResult,
    covenantBreaches: pack.covenantBreaches,
  });

  assert.equal(fixing.unbalancedAjeErrors.length, 0);
  assert.equal(fixing.appliedAJEs.length, 14);
  assert.equal(fixing.afterMetrics.tbBalanced, true);
  assert.equal(fixing.beforeMetrics.profitBeforeTax, 5400000);
  assert.equal(fixing.afterMetrics.profitBeforeTax, 1439825);

  const pdfPayload = buildFixedAuditPackagePayload({
    engagement: pack.engagement,
    currency: 'USD',
    sourceLabel: 'aurelia_fy2025_pack.pdf',
    fixingResult: fixing,
  });

  // Verify Before -> After PBT bridge in PDF payload
  const bridgeTable = pdfPayload.tables?.find((t) => t.title.includes('Financial Statement Bridge'));
  assert.ok(bridgeTable, 'Must include Before vs. After Financial Statement Bridge table');
  const pbtRow = bridgeTable.rows.find((r) => String(r[0]).includes('Profit Before Tax'));
  assert.deepEqual(pbtRow, ['Profit Before Tax (PBT)', '$5,400,000.00', '$1,439,825.00', '-$3,960,175.00']);

  // Verify ALL 14 AJEs appear in Applied Adjusting Journal Entries table
  const ajeTable = pdfPayload.tables?.find((t) => t.title.includes('Applied Adjusting Journal Entries'));
  assert.ok(ajeTable, 'Must include Applied Adjusting Journal Entries table');
  const uniqueAjesInPdf = new Set(ajeTable.rows.map((r) => String(r[0])).filter((id) => id.startsWith('AJE-')));
  assert.equal(uniqueAjesInPdf.size, 14);

  // Verify ZERO unformatted raw currency numbers (e.g. "3210000.00") anywhere in Fixed Trial Balance PDF table
  const fixedTbTable = pdfPayload.tables?.find((t) => t.title === 'Fixed Trial Balance');
  assert.ok(fixedTbTable);
  const allCells = fixedTbTable.rows.flat().map(String);
  const rawUnformatted = allCells.filter((c) => /^-?\d{4,}\.\d{2}$/.test(c));
  assert.deepEqual(rawUnformatted, [], `Found unformatted numeric cells in Fixed TB PDF table: ${rawUnformatted.join(', ')}`);
  assert.ok(allCells.includes('$3,210,000.00'), 'Expected formatted $3,210,000.00 in Fixed TB PDF table');
});

test('4 Final Polish Fixes: Authoritative ECL, Dynamic AJE-10 New Account (1710), Base Case Net Profit Sync, and Leading-Sign PDF Currency', () => {
  // 1. Audit Engagement Summary ECL Card: prefer parsed auditorEcl ($746,275.00; shortfall $586,275.00) over synthetic fallback ($42,750.00)
  const fixture = buildAureliaFy2025Fixture(710200);
  const syntheticFallback = calculateIFRS9ReceivablesECL(
    [{ id: 'r1', customer: 'Synthetic', invoiceNumber: 'INV-001', amount: 570000, daysPastDue: 45 }],
    undefined,
    0
  );
  assert.equal(syntheticFallback.totalECL, 42750);
  const parsedEclRows = fixture.eclAgingMatrix.map((b) => ({
    bucket_label: b.bucket,
    gross_ar: b.adjustedGrossAr,
    client_ecl_pct: b.clientEclPct,
    client_ecl: b.clientEcl,
    auditor_ecl_pct: b.auditorEclPct,
    auditor_ecl: b.auditorEcl,
    shortfall: b.shortfall,
  }));
  const eclSummary = resolveAuthoritativeEclSummary(parsedEclRows, syntheticFallback);
  assert.equal(eclSummary.fromParsedMatrix, true);
  assert.equal(eclSummary.auditorEcl, 746275);
  assert.equal(eclSummary.clientEcl, 160000);
  assert.equal(eclSummary.shortfall, 586275);

  // When no parsed matrix is present, cleanly fall back to synthetic ECL without crashing
  const fallbackOnly = resolveAuthoritativeEclSummary([], syntheticFallback);
  assert.equal(fallbackOnly.fromParsedMatrix, false);
  assert.equal(fallbackOnly.auditorEcl, 42750);

  // 2. Fixed Trial Balance New Accounts (AJE-10 -> 1710 Non-Current Restricted Cash):
  // Dynamically append new row 1710 ($450,000.00 Dr) without touching 1610 Intangibles
  const structuredAje10: StructuredAuditPdfExtraction = {
    engagement_metadata: {
      client_name: 'Aurelia MedTech & Robotics GmbH',
      engagement_id: 'AUD-2025-AMR-01',
      currency: 'USD',
      framework: 'IFRS',
      period_end: '2025-12-31',
      audit_period: 'FY2025',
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
      benchmark_name: 'Profit Before Tax',
      benchmark_pbt: 5400000,
      overall_materiality: 270000,
      performance_materiality: 175500,
      clearly_trivial: 13500,
      specific_materiality: 50000,
      rationale: '5.0% of PBT',
    },
    trial_balance: fixture.trialBalance.map((r) => ({
      account_code: r.accountCode,
      account_name: r.accountName,
      fs_mapping: r.fsMapping || '',
      prior_balance: r.priorBalance || 0,
      unadjusted_balance: r.unadjustedBalance,
    })),
    isa240_journals: [],
    ecl_aging_matrix: parsedEclRows,
    unrecorded_liabilities: [],
    inventory_and_fixed_assets: [],
    audit_adjustments: [
      {
        aje_id: 'AJE-10',
        area: 'Restricted Cash Reclassification',
        standard: 'IAS 7.48',
        description: 'Reclassify litigation hold restricted cash from current cash (1030) to Non-Current Restricted Cash (1710)',
        debit_account: '1710',
        credit_account: '1030',
        amount: 450000,
        pbt_impact: 0,
        revenue_impact: 0,
        cogs_impact: 0,
        opex_impact: 0,
        cash_impact: 0,
        unrecorded_payables_cash_impact: 0,
        client_status: 'Unadjusted',
      },
    ],
  };

  const aje10Pack = buildAuditPackFromStructuredPdf(structuredAje10, {
    id: 'pdf-aje10-test',
    fileName: 'aurelia_aje10.pdf',
    ext: 'pdf',
    mimeType: 'application/pdf',
    sizeBytes: 64000,
    uploadedAt: '2026-12-09T00:00:00.000Z',
    documentType: 'Trial Balance',
    pageOrSheetCount: 4,
    sheetOrSourceLabel: 'PDF',
    rawText: '',
    headers: [],
    rows: [],
    extractedFields: [],
    warnings: [],
    structuredPdfData: structuredAje10,
    extractionEngine: 'Gemini Structured Schema',
  });

  // Verify original TB does NOT contain 1710
  assert.equal(aje10Pack.trialBalance.some((r) => r.accountCode === '1710'), false);

  const aje10Fixing = buildFinalFixingStudio({
    client: aje10Pack.client,
    engagement: aje10Pack.engagement,
    sourceFileName: 'aurelia_aje10.pdf',
    originalTrialBalance: aje10Pack.trialBalance,
    findings: aje10Pack.findings,
    workingPapers: aje10Pack.workingPapers,
    appliedFixIds: aje10Pack.findings.map((f) => f.id),
    materialityResult: calculateISA320Materiality(aje10Pack.materiality),
    covenantBreaches: aje10Pack.covenantBreaches,
  });

  const row1710 = aje10Fixing.fixedTrialBalance.find((r) => r.accountCode === '1710');
  assert.ok(row1710, 'Expected new account 1710 Non-Current Restricted Cash to be dynamically appended to Fixed Trial Balance');
  assert.equal(row1710.isAddedAccount, true);
  assert.equal(row1710.finalDebit, 450000);
  assert.equal(row1710.finalCredit, 0);
  assert.match(row1710.accountName, /Restricted Cash/i);
  assert.equal(row1710.fsCategory, 'Restricted Cash (Non-Current)');

  const row1030 = aje10Fixing.fixedTrialBalance.find((r) => r.accountCode === '1030');
  assert.ok(row1030);
  assert.equal(row1030.finalDebit, 0);
  assert.equal(row1030.finalCredit, 0);

  const row1610 = aje10Fixing.fixedTrialBalance.find((r) => r.accountCode === '1610');
  assert.ok(row1610);
  assert.equal(row1610.adjDebit, 0, '1610 Intangibles must NOT absorb AJE-10');
  assert.equal(row1610.adjCredit, 0, '1610 Intangibles must NOT absorb AJE-10');
  assert.equal(aje10Fixing.afterMetrics.tbBalanced, true);

  // 3. Multi-Scenario Base Case Sync: lock Base Case Net Profit strictly to active reporting basis ($427,825.00 Fully Adjusted)
  const fullyAdjustedDataset = {
    ...SAMPLE_FINANCIAL_DATASET,
    entityName: 'Aurelia MedTech & Robotics GmbH',
    currency: 'USD',
    revenue: 39730000,
    cogs: 21020000,
    operatingExpenses: 15120175,
    depreciationAmortization: 2050000,
    interestExpense: 710200,
    fxAndOtherFinanceNet: 1439800,
    taxExpense: 1012000,
    cash: 2821500,
    receivables: 6623725,
    inventory: 5990000,
    otherCurrentAssets: 1700000,
    fixedAssets: 26300000,
    otherNonCurrentAssets: 450000,
    payables: 4258500,
    shortTermDebt: 10200000,
    otherCurrentLiabilities: 3420000,
    longTermDebt: 0,
    otherNonCurrentLiabilities: 872000,
    equity: 23287825,
  };
  const activeAnalysis = analyzeFinancialDataset(fullyAdjustedDataset);
  assert.equal(activeAnalysis.summary.profitBeforeTax, 1439825);
  assert.equal(activeAnalysis.summary.netProfit, 427825);

  const multiScenario = runMultiScenarioComparison(fullyAdjustedDataset, BASE_SCENARIO_LEVERS);
  assert.equal(
    multiScenario.scenarios.base.netProfit,
    activeAnalysis.summary.netProfit,
    'Multi-Scenario Base Case Net Profit must match active Fully Adjusted basis Net Profit ($427,825.00) exactly'
  );
  assert.equal(multiScenario.scenarios.base.netProfit, 427825);
  assert.ok(multiScenario.scenarios.bull.netProfit > multiScenario.scenarios.base.netProfit);
  assert.ok(multiScenario.scenarios.bear.netProfit < multiScenario.scenarios.base.netProfit);

  // 4. PDF Currency Formatter: leading-sign format ("$12,456,100.00", "-$1,290,400.00") enforced across all PDF text and table cells
  assert.equal(normalizePdfText('12,456,100.00$'), '$12,456,100.00');
  assert.equal(normalizePdfText('-1,290,400.00$'), '-$1,290,400.00');
  assert.equal(normalizePdfText('1,290,400.00-$'), '-$1,290,400.00');
  assert.equal(normalizePdfText('$-1,290,400.00'), '-$1,290,400.00');
  assert.equal(normalizePdfText('Total: 12,456,100.00$ | Delta: -1,290,400.00$'), 'Total: $12,456,100.00 | Delta: -$1,290,400.00');
  assert.equal(formatPdfTableCell('12,456,100.00$', 'Amount', 'USD'), '$12,456,100.00');
  assert.equal(formatPdfTableCell('-1,290,400.00$', 'PBT Impact', 'USD'), '-$1,290,400.00');
  assert.equal(formatPdfTableCell(12456100, 'Final Debit', 'USD'), '$12,456,100.00');
  assert.equal(formatPdfTableCell(-1290400, 'Variance', 'USD'), '-$1,290,400.00');
  assert.equal(formatPdfTableCell('28.5%', 'Net Margin %', 'USD'), '28.5%');
});


