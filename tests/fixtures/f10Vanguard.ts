import type { TrialBalanceRow } from '../../src/engines/audit';
import type {
  EclAgingBucket,
  UnifiedAjeEntry,
  UnifiedCovenantConfig,
  UnifiedEngineInput,
  UnifiedEngineSettings,
} from '../../src/engines/unifiedAuditEngine';
import type { FrameworkBundleId } from '../../src/engines/standardsRegistry';
import type { RawTrialBalanceRecord } from '../../src/engines/universalMapping';
import type { UniversalAje, UniversalEngineConfig } from '../../src/engines/universalEngine';

// ============================================================================
// TEST FIXTURE F10 ONLY — Vanguard ColdChain Logistics Inc.
// Strictly isolated inside /tests/fixtures/ (ZERO Vanguard literals in src/).
// ============================================================================

export const VANGUARD_DRAFT_TRIAL_BALANCE: TrialBalanceRow[] = [
  { accountCode: '1010', accountName: 'Cash & Cash Equivalents (Operating)', fsCategory: 'Cash & Equivalents', debit: 3300000, credit: 0, priorYearNet: 0 },
  { accountCode: '1110', accountName: 'Trade Receivables — Billed', fsCategory: 'Trade Receivables', debit: 5200000, credit: 0, priorYearNet: 0 },
  { accountCode: '1115', accountName: 'Trade Receivables — Unbilled Cold-Storage', fsCategory: 'Trade Receivables', debit: 300000, credit: 0, priorYearNet: 0 },
  { accountCode: '1120', accountName: 'Allowance for Expected Credit Losses', fsCategory: 'Trade Receivables', debit: 0, credit: 100000, priorYearNet: 0 },
  { accountCode: '1210', accountName: 'Inventory (Refrigerated Goods & Packaging)', fsCategory: 'Inventory', debit: 2200000, credit: 0, priorYearNet: 0 },
  { accountCode: '1310', accountName: 'Prepayments & Other Current Assets', fsCategory: 'Other Current Assets', debit: 400000, credit: 0, priorYearNet: 0 },
  { accountCode: '1510', accountName: 'Property, Plant & Equipment (Cold-Storage Fleet)', fsCategory: 'Property, Plant & Equipment', debit: 15670000, credit: 0, priorYearNet: 0 },
  { accountCode: '1590', accountName: 'Accumulated Depreciation — PPE', fsCategory: 'Property, Plant & Equipment', debit: 0, credit: 5670000, priorYearNet: 0 },
  { accountCode: '1610', accountName: 'Intangible Assets (WMS Software & Permits)', fsCategory: 'Intangible & R&D Assets', debit: 1500000, credit: 0, priorYearNet: 0 },
  { accountCode: '2010', accountName: 'Trade Payables', fsCategory: 'Trade Payables', debit: 0, credit: 2600000, priorYearNet: 0 },
  { accountCode: '2110', accountName: 'Accrued Operating Liabilities', fsCategory: 'Other Current Liabilities', debit: 0, credit: 900000, priorYearNet: 0 },
  { accountCode: '2150', accountName: 'Deferred Revenue & Current Tax Payables', fsCategory: 'Other Current Liabilities', debit: 0, credit: 700000, priorYearNet: 0 },
  { accountCode: '2510', accountName: 'Senior Term Loan (Facility A — Long-Term)', fsCategory: 'Long-Term Debt', debit: 0, credit: 6000000, priorYearNet: 0 },
  { accountCode: '2610', accountName: 'Deferred Tax & Long-Term Provisions', fsCategory: 'Other Non-Current Liabilities', debit: 0, credit: 400000, priorYearNet: 0 },
  { accountCode: '3010', accountName: 'Share Capital', fsCategory: 'Share Capital & Reserves', debit: 0, credit: 4000000, priorYearNet: 0 },
  { accountCode: '3110', accountName: 'Retained Earnings (Opening)', fsCategory: 'Share Capital & Reserves', debit: 0, credit: 5800000, priorYearNet: 0 },
  { accountCode: '4010', accountName: 'Cold-Chain Logistics & Storage Revenue', fsCategory: 'Revenue', debit: 0, credit: 25000000, priorYearNet: 0 },
  { accountCode: '5010', accountName: 'Cost of Sales — Fleet Fuel & Inventory', fsCategory: 'Cost of Sales', debit: 12000000, credit: 0, priorYearNet: 0 },
  { accountCode: '5020', accountName: 'Cost of Sales — Cold-Storage Utilities (GridPower)', fsCategory: 'Cost of Sales', debit: 5000000, credit: 0, priorYearNet: 0 },
  { accountCode: '6010', accountName: 'Salaries, Warehouse Operations & Admin', fsCategory: 'Operating Expenses', debit: 3450000, credit: 0, priorYearNet: 0 },
  { accountCode: '6210', accountName: 'Repairs & Maintenance Expense', fsCategory: 'Operating Expenses', debit: 200000, credit: 0, priorYearNet: 0 },
  { accountCode: '6250', accountName: 'Depreciation Expense — PPE', fsCategory: 'Operating Expenses', debit: 650000, credit: 0, priorYearNet: 0 },
  { accountCode: '7010', accountName: 'Interest Expense — Senior Term Loan', fsCategory: 'Finance Costs', debit: 500000, credit: 0, priorYearNet: 0 },
  { accountCode: '7050', accountName: 'FX Loss & Other Finance Costs', fsCategory: 'Finance Costs', debit: 200000, credit: 0, priorYearNet: 0 },
  { accountCode: '8010', accountName: 'Income Tax Expense', fsCategory: 'Income Tax', debit: 600000, credit: 0, priorYearNet: 0 },
];

export const VANGUARD_AJES: UnifiedAjeEntry[] = [
  {
    ajeId: 'AJE-01',
    title: 'Year-End Revenue Cut-Off Reversal (Post-Period Dispatch)',
    area: 'Revenue & Cut-Off',
    standardTopic: 'revenue_cutoff',
    status: 'Booked',
    rationale: 'Reverse cold-chain freight deliveries dispatched in January 2026 improperly recognized in December 2025.',
    lines: [
      { accountCode: '4010', accountName: 'Cold-Chain Logistics & Storage Revenue', fsCategory: 'Revenue', debit: 350000, credit: 0 },
      { accountCode: '1110', accountName: 'Trade Receivables — Billed', fsCategory: 'Trade Receivables', debit: 0, credit: 350000 },
    ],
  },
  {
    ajeId: 'AJE-02',
    title: 'Expense Improperly Capitalized Routine Fleet Repairs',
    area: 'Property, Plant & Equipment',
    standardTopic: 'unrecorded_liabilities',
    customStandardRef: 'IAS 16.12',
    status: 'Booked',
    rationale: 'Routine compressor and trailer maintenance does not meet PPE capitalization criteria under IAS 16.12.',
    lines: [
      { accountCode: '6210', accountName: 'Repairs & Maintenance Expense', fsCategory: 'Operating Expenses', debit: 250000, credit: 0 },
      { accountCode: '1510', accountName: 'Property, Plant & Equipment (Cold-Storage Fleet)', fsCategory: 'Property, Plant & Equipment', debit: 0, credit: 250000 },
    ],
  },
  {
    ajeId: 'AJE-03',
    title: 'Reversal of Cash Cut-Off Window-Dressing (Post-Year-End Customer Receipt)',
    area: 'Cash & Receivables',
    standardTopic: 'revenue_cutoff',
    customStandardRef: 'IAS 7 / IAS 1',
    status: 'Booked',
    isClassificationOnly: true,
    rationale: 'Customer wire received 3 January 2026 was backdated into December cash book; restore AR and reduce cash.',
    lines: [
      { accountCode: '1110', accountName: 'Trade Receivables — Billed', fsCategory: 'Trade Receivables', debit: 400000, credit: 0 },
      { accountCode: '1010', accountName: 'Cash & Cash Equivalents (Operating)', fsCategory: 'Cash & Equivalents', debit: 0, credit: 400000 },
    ],
  },
  {
    ajeId: 'AJE-04',
    title: 'IFRS 9 Expected Credit Loss (ECL) Allowance Shortfall',
    area: 'Trade Receivables & ECL',
    standardTopic: 'expected_credit_loss',
    status: 'Unbooked',
    rationale: 'Lifetime ECL on adjusted gross trade receivables ($5,550,000) is $320,000 vs $100,000 booked ($220,000 shortfall).',
    lines: [
      { accountCode: '6310', accountName: 'Bad Debt / Expected Credit Loss Expense', fsCategory: 'Operating Expenses', debit: 220000, credit: 0 },
      { accountCode: '1120', accountName: 'Allowance for Expected Credit Losses', fsCategory: 'Trade Receivables', debit: 0, credit: 220000 },
    ],
  },
  {
    ajeId: 'AJE-05',
    title: 'Inventory NRV Write-Down (Spoiled Cold-Chain Stock)',
    area: 'Inventory Valuation',
    standardTopic: 'inventory_nrv',
    status: 'Unbooked',
    rationale: 'Write down damaged refrigerated inventory lots to Net Realizable Value on Cost of Sales account 5010.',
    lines: [
      { accountCode: '5010', accountName: 'Cost of Sales — Fleet Fuel & Inventory', fsCategory: 'Cost of Sales', debit: 120000, credit: 0 },
      { accountCode: '1210', accountName: 'Inventory (Refrigerated Goods & Packaging)', fsCategory: 'Inventory', debit: 0, credit: 120000 },
    ],
  },
  {
    ajeId: 'AJE-06',
    title: 'Unrecorded December Supplier Invoices (Shell Fleet Fuel & GridPower)',
    area: 'Unrecorded Liabilities',
    standardTopic: 'unrecorded_liabilities',
    status: 'Unbooked',
    rationale: 'Accrue December utility and fleet fuel invoices received in January: $65,000 to 5010 and $35,000 to 5020.',
    lines: [
      { accountCode: '5010', accountName: 'Cost of Sales — Fleet Fuel & Inventory', fsCategory: 'Cost of Sales', debit: 65000, credit: 0, lineMemo: 'Fleet Fuel — Dec 2025' },
      { accountCode: '5020', accountName: 'Cost of Sales — Cold-Storage Utilities (GridPower)', fsCategory: 'Cost of Sales', debit: 35000, credit: 0, lineMemo: 'Cold-Storage Utilities — Dec 2025' },
      { accountCode: '2010', accountName: 'Trade Payables', fsCategory: 'Trade Payables', debit: 0, credit: 100000 },
    ],
  },
  {
    ajeId: 'AJE-07',
    title: 'Reclassify Escrow Collateral Deposit to Non-Current Restricted Cash',
    area: 'Cash Classification',
    standardTopic: 'restricted_cash_classification',
    status: 'Unbooked',
    isClassificationOnly: true,
    rationale: '$500,000 escrow collateral locked for >12 months is not unrestricted cash (IAS 1.66/1.69; IAS 7.48 disclosure).',
    lines: [
      { accountCode: '1710', accountName: 'Non-Current Restricted Cash', fsCategory: 'Restricted Cash (Non-Current)', debit: 500000, credit: 0 },
      { accountCode: '1010', accountName: 'Cash & Cash Equivalents (Operating)', fsCategory: 'Cash & Equivalents', debit: 0, credit: 500000 },
    ],
  },
];

export const VANGUARD_ECL_AGING_MATRIX: EclAgingBucket[] = [
  { id: 'curr', label: 'Current (0-30 days)', grossAmount: 3600000, lossRatePct: 1.0 },
  { id: '31-60', label: '31-60 days past due', grossAmount: 1050000, lossRatePct: 4.0 },
  { id: '61-90', label: '61-90 days past due', grossAmount: 500000, lossRatePct: 12.4 },
  { id: '90+', label: 'Over 90 days past due', grossAmount: 400000, lossRatePct: 45.0 },
];

export function buildVanguardDemoInput(
  overrides?: {
    frameworkBundle?: FrameworkBundleId;
    covenants?: Partial<UnifiedCovenantConfig>;
    settings?: Partial<UnifiedEngineSettings>;
  }
): UnifiedEngineInput {
  const covenants: UnifiedCovenantConfig = {
    minUnrestrictedCash: 2500000,
    minInterestCoverage: 4.5,
    waiverTiming: 'none',
    waiverGraceMonths: 0,
    covenantTestDate: '2025-12-31',
    covenantCashDefinition: 'Unrestricted cash and cash equivalents held in operating accounts',
    contractualCashClaims: 0,
    loanAgreementProvided: false,
    ...overrides?.covenants,
  };

  const settings: UnifiedEngineSettings = {
    frameworkBundle: overrides?.frameworkBundle || 'IFRS_ISA',
    currency: 'USD',
    reportingPeriodLabel: 'FY2025',
    reportingPeriodEnd: '2025-12-31',
    entityName: 'Vanguard ColdChain Logistics Inc.',
    engagementRef: 'AUD-2026-VCL-09',
    sourceDataLabel: 'Vanguard ColdChain Logistics Inc. FY2025 Test Fixture (F10)',
    taxEffectAdjustments: true,
    dsoReceivablesBasis: 'net',
    periodBalanceBasis: 'year-end',
    ebitFormulaMode: 'standard_pbt_plus_finance',
    includeFxInInterestCoverageDenominator: false,
    materialityBenchmarkPct: 5,
    performanceMaterialityPct: 70,
    trivialThresholdPct: 5,
    eclAgingMatrix: VANGUARD_ECL_AGING_MATRIX,
    missingAuditSections: ['Section D (PPE Roll-Forward)', 'Section F (Intangible Amortization)', 'Section G (Deferred Tax Proof)'],
    ...overrides?.settings,
  };

  return {
    draftTrialBalance: VANGUARD_DRAFT_TRIAL_BALANCE,
    ajes: VANGUARD_AJES,
    covenants,
    settings,
  };
}

// Universal-Engine format for Fixture F10
export const F10_VANGUARD_RAW_RECORDS: RawTrialBalanceRecord[] = VANGUARD_DRAFT_TRIAL_BALANCE.map((r) => ({
  accountCode: r.accountCode,
  accountName: r.accountName,
  debit: r.debit,
  credit: r.credit,
}));

export const F10_VANGUARD_UNIVERSAL_AJES: UniversalAje[] = [
  {
    id: 'AJE-01',
    title: 'Year-End Revenue Cut-Off Reversal',
    status: 'booked',
    standardTopic: 'revenue_cutoff',
    lines: [
      { accountCode: '4010', accountName: 'Cold-Chain Logistics & Storage Revenue', statementLine: 'revenue', debit: 350000, credit: 0 },
      { accountCode: '1110', accountName: 'Trade Receivables — Billed', statementLine: 'trade_receivables', debit: 0, credit: 350000 },
    ],
  },
  {
    id: 'AJE-02',
    title: 'Expense Improperly Capitalized Routine Fleet Repairs',
    status: 'booked',
    standardTopic: 'expense_capitalization',
    lines: [
      { accountCode: '6210', accountName: 'Repairs & Maintenance Expense', statementLine: 'opex', debit: 250000, credit: 0 },
      { accountCode: '1510', accountName: 'Property, Plant & Equipment (Cold-Storage Fleet)', statementLine: 'ppe_cost', debit: 0, credit: 250000 },
    ],
  },
  {
    id: 'AJE-03',
    title: 'Reversal of Cash Cut-Off Window-Dressing',
    status: 'booked',
    isClassificationOnly: true,
    standardTopic: 'bank_cutoff',
    lines: [
      { accountCode: '1110', accountName: 'Trade Receivables — Billed', statementLine: 'trade_receivables', debit: 400000, credit: 0 },
      { accountCode: '1010', accountName: 'Cash & Cash Equivalents (Operating)', statementLine: 'cash_equivalents', debit: 0, credit: 400000 },
    ],
  },
  {
    id: 'AJE-04',
    title: 'Expected Credit Loss Allowance Shortfall',
    status: 'unadjusted_sud',
    standardTopic: 'expected_credit_loss',
    lines: [
      { accountCode: '6310', accountName: 'Bad Debt / Expected Credit Loss Expense', statementLine: 'opex', debit: 220000, credit: 0 },
      { accountCode: '1120', accountName: 'Allowance for Expected Credit Losses', statementLine: 'allowance_credit_loss', debit: 0, credit: 220000 },
    ],
  },
  {
    id: 'AJE-05',
    title: 'Inventory NRV Write-Down',
    status: 'unadjusted_sud',
    standardTopic: 'inventory_nrv',
    lines: [
      { accountCode: '5010', accountName: 'Cost of Sales — Fleet Fuel & Inventory', statementLine: 'cogs', debit: 120000, credit: 0 },
      { accountCode: '1210', accountName: 'Inventory (Refrigerated Goods & Packaging)', statementLine: 'inventory', debit: 0, credit: 120000 },
    ],
  },
  {
    id: 'AJE-06',
    title: 'Unrecorded December Supplier Invoices (Split)',
    status: 'unadjusted_sud',
    standardTopic: 'unrecorded_liabilities',
    lines: [
      { accountCode: '5010', accountName: 'Cost of Sales — Fleet Fuel & Inventory', statementLine: 'cogs', debit: 65000, credit: 0 },
      { accountCode: '5020', accountName: 'Cost of Sales — Cold-Storage Utilities (GridPower)', statementLine: 'cogs', debit: 35000, credit: 0 },
      { accountCode: '2010', accountName: 'Trade Payables', statementLine: 'trade_payables', debit: 0, credit: 100000 },
    ],
  },
  {
    id: 'AJE-07',
    title: 'Reclassify Escrow Collateral to Non-Current Restricted Cash',
    status: 'unadjusted_sud',
    isClassificationOnly: true,
    standardTopic: 'restricted_cash_classification',
    lines: [
      { accountCode: '1710', accountName: 'Non-Current Restricted Cash', statementLine: 'restricted_cash_non_current', debit: 500000, credit: 0 },
      { accountCode: '1010', accountName: 'Cash & Cash Equivalents (Operating)', statementLine: 'cash_equivalents', debit: 0, credit: 500000 },
    ],
  },
];

export const F10_VANGUARD_CONFIG: UniversalEngineConfig = {
  entityName: 'Vanguard ColdChain Logistics Inc.',
  fiscalPeriodEnd: '2025-12-31',
  fiscalPeriodType: 'annual_calendar',
  currency: 'USD',
  scale: 'units',
  framework: 'IFRS_ISA',
  industryProfile: 'logistics',
  ebitDefinition: 'pbt_plus_interest_and_fx',
  includeFxInInterestCover: false,
  materialityConfig: { benchmark: 'pbt', benchmarkPct: 5, performancePct: 70, trivialPct: 5 },
  covenants: [
    {
      id: 'vcl-cash',
      name: 'Minimum Unrestricted Cash',
      metric: 'min_unrestricted_cash',
      operator: '>=',
      threshold: 2500000,
      linkedLoanAccountCode: '2510',
      waiverTiming: 'none',
    },
    {
      id: 'vcl-ic',
      name: 'Minimum Interest Coverage',
      metric: 'interest_cover',
      operator: '>=',
      threshold: 4.5,
      linkedLoanAccountCode: '2510',
      waiverTiming: 'none',
    },
  ],
};
