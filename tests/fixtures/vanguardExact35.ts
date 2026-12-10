import type { TrialBalanceRow, MaterialityInput } from '../../src/engines/audit';
import type {
  AuthoritativeAjeRecord,
  AuthoritativeCovenantDefinition,
  AuthoritativeSnapshotInput,
} from '../../src/engines/authoritativeSnapshot';

// ============================================================================
// TEST FIXTURE ONLY — Vanguard ColdChain Logistics Inc. FY2025 Exact 35-Account
// Source Regression Pack (Section 8.1 – 8.9).
// Strictly isolated in /tests/fixtures/. Zero hardcoded Vanguard data in src/.
// ============================================================================

export const VANGUARD_EXACT_35_TB: TrialBalanceRow[] = [
  // Assets & Contra-Assets (12 Debit + 3 Credit = 15)
  { accountCode: '1010', accountName: 'Cash — HSBC Operating Account', fsCategory: 'Cash & Equivalents', debit: 2300000, credit: 0, priorYearNet: 0 },
  { accountCode: '1020', accountName: 'Cash — Treasury Clearing Account', fsCategory: 'Cash & Equivalents', debit: 500000, credit: 0, priorYearNet: 0 },
  { accountCode: '1030', accountName: 'Escrow Collateral Deposit (Current — Pending Reclassification)', fsCategory: 'Other Current Assets', debit: 300000, credit: 0, priorYearNet: 0 },
  { accountCode: '1110', accountName: 'Trade Receivables — Domestic', fsCategory: 'Trade Receivables', debit: 4100000, credit: 0, priorYearNet: 0 },
  { accountCode: '1115', accountName: 'Trade Receivables — Cross-Border', fsCategory: 'Trade Receivables', debit: 1400000, credit: 0, priorYearNet: 0 },
  { accountCode: '1120', accountName: 'Allowance for Expected Credit Losses', fsCategory: 'Trade Receivables', debit: 0, credit: 100000, priorYearNet: 0 },
  { accountCode: '1210', accountName: 'Inventory — Refrigerated Goods', fsCategory: 'Inventory', debit: 1650000, credit: 0, priorYearNet: 0 },
  { accountCode: '1220', accountName: 'Inventory — Cold-Pack Supplies & Packaging', fsCategory: 'Inventory', debit: 600000, credit: 0, priorYearNet: 0 },
  { accountCode: '1290', accountName: 'Inventory NRV Provision (Existing)', fsCategory: 'Inventory', debit: 0, credit: 50000, priorYearNet: 0 },
  { accountCode: '1310', accountName: 'Prepayments, Insurance & Indirect Tax Receivables', fsCategory: 'Other Current Assets', debit: 700000, credit: 0, priorYearNet: 0 },
  { accountCode: '1510', accountName: 'Cold-Storage Warehouses & Land', fsCategory: 'Property, Plant & Equipment', debit: 8500000, credit: 0, priorYearNet: 0 },
  { accountCode: '1520', accountName: 'Refrigerated Fleet Vehicles', fsCategory: 'Property, Plant & Equipment', debit: 5400000, credit: 0, priorYearNet: 0 },
  { accountCode: '1530', accountName: 'Cooling & Refrigeration Equipment', fsCategory: 'Property, Plant & Equipment', debit: 1800000, credit: 0, priorYearNet: 0 },
  { accountCode: '1590', accountName: 'Accumulated Depreciation — PPE', fsCategory: 'Property, Plant & Equipment', debit: 0, credit: 5600000, priorYearNet: 0 },
  { accountCode: '1610', accountName: 'WMS Logistics Software & Intangibles', fsCategory: 'Intangible & R&D Assets', debit: 1200000, credit: 0, priorYearNet: 0 },

  // Liabilities (5 Credit)
  { accountCode: '2010', accountName: 'Trade Accounts Payable', fsCategory: 'Trade Payables', debit: 0, credit: 2600000, priorYearNet: 0 },
  { accountCode: '2110', accountName: 'Accrued Operating Expenses', fsCategory: 'Other Current Liabilities', debit: 0, credit: 900000, priorYearNet: 0 },
  { accountCode: '2150', accountName: 'Current Income Tax & Payroll Liabilities', fsCategory: 'Other Current Liabilities', debit: 0, credit: 800000, priorYearNet: 0 },
  { accountCode: '2510', accountName: 'HSBC Senior Term Loan (Long-Term)', fsCategory: 'Long-Term Debt', debit: 0, credit: 6000000, priorYearNet: 0 },
  { accountCode: '2610', accountName: 'Deferred Tax Liabilities', fsCategory: 'Other Non-Current Liabilities', debit: 0, credit: 400000, priorYearNet: 0 },

  // Equity (2 Credit)
  { accountCode: '3010', accountName: 'Common Share Capital', fsCategory: 'Share Capital & Reserves', debit: 0, credit: 4000000, priorYearNet: 0 },
  { accountCode: '3110', accountName: 'Retained Earnings (Opening)', fsCategory: 'Share Capital & Reserves', debit: 0, credit: 5600000, priorYearNet: 0 },

  // Revenue (2 Credit)
  { accountCode: '4010', accountName: 'Cold-Chain Domestic Logistics Revenue', fsCategory: 'Revenue', debit: 0, credit: 18200000, priorYearNet: 0 },
  { accountCode: '4020', accountName: 'Cross-Border Cold-Storage Revenue', fsCategory: 'Revenue', debit: 0, credit: 6800000, priorYearNet: 0 },

  // Cost of Sales (3 Debit = $17,000,000)
  { accountCode: '5010', accountName: 'Cost of Sales — Fleet Fuel Expense (Shell Fleet)', fsCategory: 'Cost of Sales', debit: 7500000, credit: 0, priorYearNet: 0 },
  { accountCode: '5020', accountName: 'Cost of Sales — Cold-Storage Electricity (GridPower)', fsCategory: 'Cost of Sales', debit: 4500000, credit: 0, priorYearNet: 0 },
  { accountCode: '5030', accountName: 'Cost of Sales — Refrigerated Freight & Inventory Costs', fsCategory: 'Cost of Sales', debit: 5000000, credit: 0, priorYearNet: 0 },

  // Operating Expenses (5 Debit = $4,300,000)
  { accountCode: '6010', accountName: 'Warehouse & Logistics Salaries', fsCategory: 'Operating Expenses', debit: 2400000, credit: 0, priorYearNet: 0 },
  { accountCode: '6020', accountName: 'Software Maintenance & IT Expense', fsCategory: 'Operating Expenses', debit: 350000, credit: 0, priorYearNet: 0 },
  { accountCode: '6030', accountName: 'Facility Lease & Insurance Expense', fsCategory: 'Operating Expenses', debit: 550000, credit: 0, priorYearNet: 0 },
  { accountCode: '6040', accountName: 'General & Administrative Expenses', fsCategory: 'Operating Expenses', debit: 350000, credit: 0, priorYearNet: 0 },
  { accountCode: '6250', accountName: 'Depreciation Expense — Cold-Storage Fleet', fsCategory: 'Operating Expenses', debit: 650000, credit: 0, priorYearNet: 0 },

  // Finance Costs (2 Debit = $700,000)
  { accountCode: '7010', accountName: 'Interest Expense — HSBC Term Loan', fsCategory: 'Finance Costs', debit: 500000, credit: 0, priorYearNet: 0 },
  { accountCode: '7050', accountName: 'FX Loss & Bank Finance Charges', fsCategory: 'Finance Costs', debit: 200000, credit: 0, priorYearNet: 0 },

  // Income Tax (1 Debit = $600,000)
  { accountCode: '8010', accountName: 'Income Tax Expense', fsCategory: 'Income Tax', debit: 600000, credit: 0, priorYearNet: 0 },
];

export const VANGUARD_EXACT_AJES: AuthoritativeAjeRecord[] = [
  {
    id: 'aje-01',
    reference: 'AJE-01',
    title: 'Revenue cut-off correction',
    reason: 'Reverse post-year-end cold-chain deliveries improperly recognized in FY2025.',
    applicableStandard: 'IFRS 15',
    status: 'Posted',
    originalErroneousEntryPosted: true,
    correctingEntryPosted: true,
    sourceScheduleLabel: 'Booked',
    period: 'FY2025',
    currency: 'USD',
    evidenceRef: 'WP-REV-01 (Dispatch Bills of Lading)',
    lines: [
      { accountCode: '4010', accountName: 'Cold-Chain Domestic Logistics Revenue', fsCategory: 'Revenue', debit: 350000, credit: 0 },
      { accountCode: '1110', accountName: 'Trade Receivables — Domestic', fsCategory: 'Trade Receivables', debit: 0, credit: 350000 },
    ],
  },
  {
    id: 'aje-02',
    reference: 'AJE-02',
    title: 'Software maintenance expense',
    reason: 'Expense improperly capitalized routine WMS software maintenance costs.',
    applicableStandard: 'IAS 38',
    status: 'Posted',
    originalErroneousEntryPosted: true,
    correctingEntryPosted: true,
    sourceScheduleLabel: 'Booked',
    period: 'FY2025',
    currency: 'USD',
    evidenceRef: 'WP-INT-02 (Vendor Maintenance Invoices)',
    lines: [
      { accountCode: '6020', accountName: 'Software Maintenance & IT Expense', fsCategory: 'Operating Expenses', debit: 250000, credit: 0 },
      { accountCode: '1610', accountName: 'WMS Logistics Software & Intangibles', fsCategory: 'Intangible & R&D Assets', debit: 0, credit: 250000 },
    ],
  },
  {
    id: 'aje-03',
    reference: 'AJE-03',
    title: 'Cash and receivables correction (backdated deposit reversal)',
    reason: 'Reverse post-year-end customer deposit backdated into December cashbook.',
    applicableStandard: 'IAS 7 / IAS 1',
    status: 'Proposed', // Source schedule labels "Booked", but bank recon indicates backdated deposit still unreversed!
    originalErroneousEntryPosted: true,
    correctingEntryPosted: false,
    sourceScheduleLabel: 'Booked',
    isClassificationOnly: true,
    period: 'FY2025',
    currency: 'USD',
    evidenceRef: 'WP-CASH-03 (HSBC Bank Confirmation & Cut-Off Log)',
    lines: [
      { accountCode: '1110', accountName: 'Trade Receivables — Domestic', fsCategory: 'Trade Receivables', debit: 400000, credit: 0 },
      { accountCode: '1010', accountName: 'Cash — HSBC Operating Account', fsCategory: 'Cash & Equivalents', debit: 0, credit: 400000 },
    ],
  },
  {
    id: 'aje-04',
    reference: 'AJE-04',
    title: 'ECL shortfall',
    reason: 'Record incremental IFRS 9 lifetime expected credit loss allowance shortfall.',
    applicableStandard: 'IFRS 9',
    status: 'Proposed',
    period: 'FY2025',
    currency: 'USD',
    evidenceRef: 'WP-AR-04 (IFRS 9 Provision Matrix)',
    lines: [
      { accountCode: '6310', accountName: 'Bad Debt / Expected Credit Loss Expense', fsCategory: 'Operating Expenses', debit: 220000, credit: 0 },
      { accountCode: '1120', accountName: 'Allowance for Expected Credit Losses', fsCategory: 'Trade Receivables', debit: 0, credit: 220000 },
    ],
  },
  {
    id: 'aje-05',
    reference: 'AJE-05',
    title: 'Inventory NRV write-down',
    reason: 'Record full $120,000 incremental IAS 2 NRV write-down (do not substitute existing $50,000 provision).',
    applicableStandard: 'IAS 2',
    status: 'Proposed',
    period: 'FY2025',
    currency: 'USD',
    evidenceRef: 'WP-INV-05 (NRV & Spoilage Count Sheet)',
    lines: [
      { accountCode: '5030', accountName: 'Cost of Sales — Refrigerated Freight & Inventory Costs', fsCategory: 'Cost of Sales', debit: 120000, credit: 0 },
      { accountCode: '1290', accountName: 'Inventory NRV Provision (Existing)', fsCategory: 'Inventory', debit: 0, credit: 120000 },
    ],
  },
  {
    id: 'aje-06',
    reference: 'AJE-06',
    title: 'Unrecorded fuel and electricity liabilities',
    reason: 'Accrue December Shell Fleet Fuel ($65,000) and GridPower Electricity ($35,000) invoices.',
    applicableStandard: 'IAS 37',
    status: 'Proposed',
    period: 'FY2025',
    currency: 'USD',
    evidenceRef: 'WP-AP-06 (Subsequent Disbursements Testing)',
    lines: [
      { accountCode: '5010', accountName: 'Cost of Sales — Fleet Fuel Expense (Shell Fleet)', fsCategory: 'Cost of Sales', debit: 65000, credit: 0, memo: 'Shell Fleet Fuel' },
      { accountCode: '5020', accountName: 'Cost of Sales — Cold-Storage Electricity (GridPower)', fsCategory: 'Cost of Sales', debit: 35000, credit: 0, memo: 'GridPower Electricity' },
      { accountCode: '2010', accountName: 'Trade Accounts Payable', fsCategory: 'Trade Payables', debit: 0, credit: 100000 },
    ],
  },
  {
    id: 'aje-07',
    reference: 'AJE-07',
    title: 'Restricted cash reclassification',
    reason: 'Reclassify $300,000 non-current escrow collateral to Non-Current Restricted Cash (classification-only, $0 expense).',
    applicableStandard: 'IAS 1.66 / IAS 7.48',
    status: 'Proposed',
    isClassificationOnly: true,
    period: 'FY2025',
    currency: 'USD',
    evidenceRef: 'WP-CASH-07 (Escrow Collateral Agreement)',
    lines: [
      { accountCode: '1710', accountName: 'Non-Current Restricted Cash', fsCategory: 'Restricted Cash (Non-Current)', debit: 300000, credit: 0 },
      { accountCode: '1030', accountName: 'Escrow Collateral Deposit (Current — Pending Reclassification)', fsCategory: 'Other Current Assets', debit: 0, credit: 300000 },
    ],
  },
];

export const VANGUARD_EXACT_COVENANTS: AuthoritativeCovenantDefinition[] = [
  {
    id: 'cov-hsbc-min-cash',
    lenderName: 'HSBC Bank',
    loanAccountCode: '2510',
    loanPrincipal: 6000000,
    metricType: 'min_unrestricted_cash',
    contractualDefinition: 'Unrestricted cash and cash equivalents held in operating bank accounts (excluding unpaid trade payables)',
    operator: '>=',
    threshold: 2500000,
    testingDate: '2025-12-31',
    waiverStatus: 'none',
    contractualCashClaims: 0,
  },
];

export const VANGUARD_EXACT_MATERIALITY: MaterialityInput = {
  benchmark: 'Profit Before Tax',
  benchmarkAmount: 3000000,
  overallPct: 5,
  performancePctOfOverall: 70,
  trivialPctOfOverall: 5,
  rationale: '5% of Unadjusted Profit Before Tax ($3,000,000) per ISA 320; 70% performance materiality; 5% clearly trivial.',
};

export function buildVanguardExact35SnapshotInput(): AuthoritativeSnapshotInput {
  return {
    engagementRef: 'AUD-2025-VCL-EXACT35',
    entityName: 'Vanguard ColdChain Logistics Inc.',
    reportingPeriod: 'FY2025 (Ended 2025-12-31)',
    currency: 'USD',
    framework: 'IFRS_ISA',
    sourceFileName: 'Vanguard_ColdChain_FY2025_Audit_Data_Pack.csv',
    sourceSheetOrPage: 'Trial Balance (35 GL Accounts)',
    extractionMethod: 'Deterministic Parser',
    trialBalance: VANGUARD_EXACT_35_TB,
    ajes: VANGUARD_EXACT_AJES,
    materiality: VANGUARD_EXACT_MATERIALITY,
    covenants: VANGUARD_EXACT_COVENANTS,
    eclScheduleGrossReceivablesBase: 5150000, // Section 8.5 contradiction ($5,550,000 adjusted AR vs $5,150,000 ECL base)
    bankReconBackdatedDepositNote: {
      amount: 400000,
      relatedAjeRef: 'AJE-03',
      description: 'Bank reconciliation shows $400,000 customer deposit initiated after year-end was backdated into December cashbook.',
    },
  };
}

export function buildVanguardExact35CsvText(): string {
  const lines = [
    'Entity: Vanguard ColdChain Logistics Inc.',
    'Currency: USD',
    'Period End: 2025-12-31',
    'Account Code,Account Name,Debit,Credit',
    ...VANGUARD_EXACT_35_TB.map(
      (r) => `${r.accountCode},"${r.accountName}",${r.debit},${r.credit}`
    ),
  ];
  return lines.join('\n');
}
