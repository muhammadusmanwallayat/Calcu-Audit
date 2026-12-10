import {
  RawTrialBalanceRecord,
  ScaleUnit,
  SignConvention,
  ingestAndValidateTrialBalance,
} from '../../src/engines/universalMapping';
import {
  UniversalAje,
  UniversalEngineConfig,
  runUniversalEngine,
} from '../../src/engines/universalEngine';
import {
  F10_VANGUARD_CONFIG,
  F10_VANGUARD_RAW_RECORDS,
  F10_VANGUARD_UNIVERSAL_AJES,
} from './f10Vanguard';

// ============================================================================
// PART 9: 10 SYNTHETIC UNIVERSAL TEST FIXTURES (F1–F10)
// Diverse entities, currencies (USD/EUR/GBP), CoA schemes (3/4/5/6-digit,
// Spanish multilingual), scales (units/thousands), sign conventions,
// frameworks (IFRS, US GAAP PCAOB, UK FRS 102), non-calendar year-ends,
// loss-making entities, multi-loan selective covenant breaches, and F10 regression.
// ============================================================================

export interface UniversalTestFixture {
  id: string;
  title: string;
  description: string;
  rawRecords: RawTrialBalanceRecord[];
  signConvention?: SignConvention;
  scale?: ScaleUnit;
  ajes: UniversalAje[];
  config: UniversalEngineConfig;
  expected: {
    fiscalPeriodSlug: string;
    draftRevenue: number;
    draftPbt: number;
    fullyAdjustedPbt: number;
    fullyAdjustedTotalAssets: number;
    fullyAdjustedClosingEquity: number;
    draftDebtReclassified: number;
    fullyAdjustedDebtReclassified: number;
    covenantsConfigured: boolean;
    materialityBenchmarkUsed: string;
  };
}

export const UNIVERSAL_TEST_FIXTURES: UniversalTestFixture[] = [
  // F1: Profitable, zero debt, zero covenants, zero AJEs
  {
    id: 'F1',
    title: 'Alpine Advisory Ltd (Clean, No Debt, No Covenants, No AJEs)',
    description: 'Profitable professional services firm in USD with zero debt, zero covenants, and zero audit adjustments.',
    rawRecords: [
      { accountCode: '1001', accountName: 'Cash & Bank Operating', debit: 450000, credit: 0 },
      { accountCode: '1101', accountName: 'Trade Receivables', debit: 220000, credit: 0 },
      { accountCode: '1501', accountName: 'Property Plant & Equipment', debit: 180000, credit: 0 },
      { accountCode: '1509', accountName: 'Accumulated Depreciation', debit: 0, credit: 60000 },
      { accountCode: '2001', accountName: 'Trade Payables', debit: 0, credit: 95000 },
      { accountCode: '2101', accountName: 'Accrued Liabilities', debit: 0, credit: 45000 },
      { accountCode: '3001', accountName: 'Share Capital', debit: 0, credit: 200000 },
      { accountCode: '3101', accountName: 'Retained Earnings', debit: 0, credit: 162000 },
      { accountCode: '4001', accountName: 'Advisory Service Revenue', debit: 0, credit: 1000000 },
      { accountCode: '5001', accountName: 'Cost of Services', debit: 310000, credit: 0 },
      { accountCode: '6001', accountName: 'Operating Expenses — Salaries', debit: 290000, credit: 0 },
      { accountCode: '6201', accountName: 'Depreciation Expense', debit: 40000, credit: 0 },
      { accountCode: '8001', accountName: 'Income Tax Expense', debit: 72000, credit: 0 },
    ],
    ajes: [],
    config: {
      entityName: 'Alpine Advisory Ltd',
      fiscalPeriodEnd: '2025-12-31',
      fiscalPeriodType: 'annual_calendar',
      currency: 'USD',
      scale: 'units',
      framework: 'IFRS_ISA',
      industryProfile: 'professional_services',
      covenants: [],
    },
    expected: {
      fiscalPeriodSlug: 'FY2025',
      draftRevenue: 1000000,
      draftPbt: 360000,
      fullyAdjustedPbt: 360000,
      fullyAdjustedTotalAssets: 790000,
      fullyAdjustedClosingEquity: 650000,
      draftDebtReclassified: 0,
      fullyAdjustedDebtReclassified: 0,
      covenantsConfigured: false,
      materialityBenchmarkUsed: 'pbt',
    },
  },

  // F2: Loss-making biotech entity (PBT < 0) -> auto materiality fallback to Revenue, ETR = n/m
  {
    id: 'F2',
    title: 'Helios BioLabs Inc. (Loss-Making, PBT < 0, Auto-Fallback Materiality)',
    description: 'Loss-making biotech in USD verifying PBT <= 0 triggers Revenue materiality fallback and n/m effective tax rate.',
    rawRecords: [
      { accountCode: '101', accountName: 'Cash & Cash Equivalents', debit: 1200000, credit: 0 },
      { accountCode: '110', accountName: 'Trade Receivables', debit: 300000, credit: 0 },
      { accountCode: '150', accountName: 'Lab Equipment (PPE)', debit: 900000, credit: 0 },
      { accountCode: '159', accountName: 'Accumulated Depreciation', debit: 0, credit: 200000 },
      { accountCode: '201', accountName: 'Trade Payables', debit: 0, credit: 250000 },
      { accountCode: '251', accountName: 'Long-Term Debt Facility', debit: 0, credit: 1000000 },
      { accountCode: '301', accountName: 'Share Capital', debit: 0, credit: 2200000 },
      { accountCode: '401', accountName: 'Licensing Revenue', debit: 0, credit: 500000 },
      { accountCode: '501', accountName: 'Cost of Sales', debit: 450000, credit: 0 },
      { accountCode: '601', accountName: 'Research & Operating Expenses', debit: 1150000, credit: 0 },
      { accountCode: '620', accountName: 'Depreciation Expense', debit: 100000, credit: 0 },
      { accountCode: '701', accountName: 'Interest Expense', debit: 50000, credit: 0 },
    ],
    ajes: [],
    config: {
      entityName: 'Helios BioLabs Inc.',
      fiscalPeriodEnd: '2025-12-31',
      fiscalPeriodType: 'annual_calendar',
      currency: 'USD',
      scale: 'units',
      framework: 'IFRS_ISA',
      industryProfile: 'healthcare',
      materialityConfig: { benchmark: 'pbt' },
      covenants: [],
    },
    expected: {
      fiscalPeriodSlug: 'FY2025',
      draftRevenue: 500000,
      draftPbt: -1250000,
      fullyAdjustedPbt: -1250000,
      fullyAdjustedTotalAssets: 2200000,
      fullyAdjustedClosingEquity: 950000,
      draftDebtReclassified: 0,
      fullyAdjustedDebtReclassified: 0,
      covenantsConfigured: false,
      materialityBenchmarkUsed: 'revenue',
    },
  },

  // F3: European Manufacturer (EUR) with large inventory & IAS 2 NRV write-down
  {
    id: 'F3',
    title: 'Kestrel Precision Manufacturing GmbH (EUR, Inventory NRV Write-Down)',
    description: 'German manufacturer in EUR testing IAS 2 inventory NRV write-down and DIO recalculation.',
    rawRecords: [
      { accountCode: '1200', accountName: 'Kasse und Bank (Cash)', debit: 800000, credit: 0 },
      { accountCode: '1400', accountName: 'Forderungen aus Lieferungen (Trade Receivables)', debit: 1400000, credit: 0 },
      { accountCode: '1600', accountName: 'Vorräte (Inventory)', debit: 3200000, credit: 0 },
      { accountCode: '0200', accountName: 'Sachanlagen (PPE)', debit: 5500000, credit: 0 },
      { accountCode: '0290', accountName: 'Kumulierte Abschreibungen (Accumulated Depreciation)', debit: 0, credit: 1500000 },
      { accountCode: '3300', accountName: 'Verbindlichkeiten aus Lieferungen (Trade Payables)', debit: 0, credit: 1300000 },
      { accountCode: '3500', accountName: 'Accrued Liabilities', debit: 0, credit: 440000 },
      { accountCode: '3150', accountName: 'Langfristige Darlehen (Long-Term Debt)', debit: 0, credit: 2400000 },
      { accountCode: '2900', accountName: 'Gezeichnetes Kapital (Share Capital)', debit: 0, credit: 2000000 },
      { accountCode: '2970', accountName: 'Gewinnvortrag (Retained Earnings)', debit: 0, credit: 2600000 },
      { accountCode: '4000', accountName: 'Umsatzerlöse (Revenue)', debit: 0, credit: 9000000 },
      { accountCode: '5000', accountName: 'Materialaufwand (COGS)', debit: 6000000, credit: 0 },
      { accountCode: '6000', accountName: 'Betriebsaufwand (Operating Expenses)', debit: 1600000, credit: 0 },
      { accountCode: '6220', accountName: 'Abschreibungen (Depreciation Expense)', debit: 400000, credit: 0 },
      { accountCode: '7300', accountName: 'Zinsaufwand (Interest Expense)', debit: 120000, credit: 0 },
      { accountCode: '7600', accountName: 'Ertragsteuern (Income Tax Expense)', debit: 220000, credit: 0 },
    ],
    ajes: [
      {
        id: 'KPM-01',
        title: 'IAS 2 Inventory NRV Write-Down on Obsolete Precision Parts',
        status: 'unadjusted_sud',
        standardTopic: 'inventory_nrv',
        lines: [
          { accountCode: '5000', accountName: 'Materialaufwand (COGS)', statementLine: 'cogs', debit: 350000, credit: 0 },
          { accountCode: '1600', accountName: 'Vorräte (Inventory)', statementLine: 'inventory', debit: 0, credit: 350000 },
        ],
      },
    ],
    config: {
      entityName: 'Kestrel Precision Manufacturing GmbH',
      fiscalPeriodEnd: '2025-12-31',
      fiscalPeriodType: 'annual_calendar',
      currency: 'EUR',
      scale: 'units',
      framework: 'IFRS_ISA',
      industryProfile: 'manufacturing',
      covenants: [],
    },
    expected: {
      fiscalPeriodSlug: 'FY2025',
      draftRevenue: 9000000,
      draftPbt: 880000,
      fullyAdjustedPbt: 530000,
      fullyAdjustedTotalAssets: 9050000,
      fullyAdjustedClosingEquity: 4910000,
      draftDebtReclassified: 0,
      fullyAdjustedDebtReclassified: 0,
      covenantsConfigured: false,
      materialityBenchmarkUsed: 'pbt',
    },
  },

  // F4: SaaS company with Contract Liabilities & IAS 38 Capitalized Dev reversal
  {
    id: 'F4',
    title: 'CloudPulse Analytics Inc. (SaaS, Deferred Revenue & Capitalized Dev)',
    description: 'High-margin SaaS business with contract liabilities and booked IAS 38 capitalized research reversal.',
    rawRecords: [
      { accountCode: '1010', accountName: 'Cash & Cash Equivalents', debit: 2400000, credit: 0 },
      { accountCode: '1100', accountName: 'Accounts Receivable', debit: 900000, credit: 0 },
      { accountCode: '1650', accountName: 'Capitalized Development Software (Intangibles)', debit: 1600000, credit: 0 },
      { accountCode: '2010', accountName: 'Accounts Payable', debit: 0, credit: 400000 },
      { accountCode: '2150', accountName: 'Deferred Revenue (Contract Liabilities)', debit: 0, credit: 1500000 },
      { accountCode: '3010', accountName: 'Common Stock (Share Capital)', debit: 0, credit: 1000000 },
      { accountCode: '3110', accountName: 'Retained Earnings', debit: 0, credit: 800000 },
      { accountCode: '4000', accountName: 'Subscription Income (Revenue)', debit: 0, credit: 6000000 },
      { accountCode: '5010', accountName: 'Cost of Revenue — Cloud Hosting', debit: 1100000, credit: 0 },
      { accountCode: '6010', accountName: 'Operating Expenses — Engineering & Sales', debit: 3100000, credit: 0 },
      { accountCode: '6250', accountName: 'Amortization Expense', debit: 300000, credit: 0 },
      { accountCode: '8010', accountName: 'Income Tax Expense', debit: 300000, credit: 0 },
    ],
    ajes: [
      {
        id: 'CPA-01',
        title: 'Expense Non-Qualifying Research Capitalized in Intangibles',
        status: 'booked',
        standardTopic: 'expense_capitalization',
        lines: [
          { accountCode: '6010', accountName: 'Operating Expenses — Engineering & Sales', statementLine: 'opex', debit: 400000, credit: 0 },
          { accountCode: '1650', accountName: 'Capitalized Development Software (Intangibles)', statementLine: 'intangibles', debit: 0, credit: 400000 },
        ],
      },
    ],
    config: {
      entityName: 'CloudPulse Analytics Inc.',
      fiscalPeriodEnd: '2025-12-31',
      fiscalPeriodType: 'annual_calendar',
      currency: 'USD',
      scale: 'units',
      framework: 'IFRS_ISA',
      industryProfile: 'saas',
      covenants: [],
    },
    expected: {
      fiscalPeriodSlug: 'FY2025',
      draftRevenue: 6000000,
      draftPbt: 1500000,
      fullyAdjustedPbt: 1100000,
      fullyAdjustedTotalAssets: 4500000,
      fullyAdjustedClosingEquity: 2600000,
      draftDebtReclassified: 0,
      fullyAdjustedDebtReclassified: 0,
      covenantsConfigured: false,
      materialityBenchmarkUsed: 'pbt',
    },
  },

  // F5: UK Retailer (GBP) with multi-line split unrecorded liabilities & revenue cut-off
  {
    id: 'F5',
    title: 'HarborView Retail Ltd (GBP, Split Unrecorded Liabilities & Cut-Off)',
    description: 'Retailer testing booked revenue cut-off and 4-line split unrecorded liabilities accrual.',
    rawRecords: [
      { accountCode: '1010', accountName: 'Bank Account (Cash)', debit: 620000, credit: 0 },
      { accountCode: '1110', accountName: 'Trade Debtors', debit: 480000, credit: 0 },
      { accountCode: '1210', accountName: 'Merchandise Inventory', debit: 1850000, credit: 0 },
      { accountCode: '1510', accountName: 'Store Fit-Out & Equipment (PPE)', debit: 2100000, credit: 0 },
      { accountCode: '1590', accountName: 'Accumulated Depreciation', debit: 0, credit: 600000 },
      { accountCode: '2010', accountName: 'Trade Creditors', debit: 0, credit: 1100000 },
      { accountCode: '2110', accountName: 'Accrued Expenses', debit: 0, credit: 285000 },
      { accountCode: '2510', accountName: 'Long-Term Loan', debit: 0, credit: 1200000 },
      { accountCode: '3010', accountName: 'Share Capital', debit: 0, credit: 600000 },
      { accountCode: '3110', accountName: 'Retained Earnings', debit: 0, credit: 600000 },
      { accountCode: '4010', accountName: 'Retail Sales Turnover', debit: 0, credit: 8200000 },
      { accountCode: '5010', accountName: 'Cost of Goods Sold', debit: 5200000, credit: 0 },
      { accountCode: '6010', accountName: 'Store Payroll & Operating Expenses', debit: 1950000, credit: 0 },
      { accountCode: '6250', accountName: 'Depreciation Expense', debit: 150000, credit: 0 },
      { accountCode: '7010', accountName: 'Interest Expense', debit: 80000, credit: 0 },
      { accountCode: '8010', accountName: 'Corporate Tax Expense', debit: 155000, credit: 0 },
    ],
    ajes: [
      {
        id: 'HVR-01',
        title: 'Year-End E-Commerce Revenue Cut-Off',
        status: 'booked',
        standardTopic: 'revenue_cutoff',
        lines: [
          { accountCode: '4010', accountName: 'Retail Sales Turnover', statementLine: 'revenue', debit: 180000, credit: 0 },
          { accountCode: '1110', accountName: 'Trade Debtors', statementLine: 'trade_receivables', debit: 0, credit: 180000 },
        ],
      },
      {
        id: 'HVR-02',
        title: 'Multi-Account Split Unrecorded Liabilities',
        status: 'unadjusted_sud',
        standardTopic: 'unrecorded_liabilities',
        lines: [
          { accountCode: '5010', accountName: 'Cost of Goods Sold', statementLine: 'cogs', debit: 85000, credit: 0 },
          { accountCode: '6010', accountName: 'Store Payroll & Operating Expenses', statementLine: 'opex', debit: 55000, credit: 0 },
          { accountCode: '2010', accountName: 'Trade Creditors', statementLine: 'trade_payables', debit: 0, credit: 100000 },
          { accountCode: '2110', accountName: 'Accrued Expenses', statementLine: 'accruals', debit: 0, credit: 40000 },
        ],
      },
    ],
    config: {
      entityName: 'HarborView Retail Ltd',
      fiscalPeriodEnd: '2025-12-31',
      fiscalPeriodType: 'annual_calendar',
      currency: 'GBP',
      scale: 'units',
      framework: 'IFRS_ISA',
      industryProfile: 'retail',
      covenants: [],
    },
    expected: {
      fiscalPeriodSlug: 'FY2025',
      draftRevenue: 8200000,
      draftPbt: 820000,
      fullyAdjustedPbt: 500000,
      fullyAdjustedTotalAssets: 4270000,
      fullyAdjustedClosingEquity: 1545000,
      draftDebtReclassified: 0,
      fullyAdjustedDebtReclassified: 0,
      covenantsConfigured: false,
      materialityBenchmarkUsed: 'pbt',
    },
  },

  // F6: Multi-loan selective covenant breach ONLY in Pro-Forma basis (Loan A reclassed, Loan B stays Non-Current!)
  {
    id: 'F6',
    title: 'Meridian Freight & Ports Corp. (2 Loans, 3 Covenants, Selective Pro-Forma Breach)',
    description: 'Tests per-loan selective reclassification: Loan A breaches ONLY on Pro-Forma; Loan B remains Non-Current.',
    rawRecords: [
      { accountCode: '1010', accountName: 'Cash & Cash Equivalents', debit: 2100000, credit: 0 },
      { accountCode: '1110', accountName: 'Trade Receivables', debit: 2600000, credit: 0 },
      { accountCode: '1510', accountName: 'Port Cranes & Vessels (PPE)', debit: 9500000, credit: 0 },
      { accountCode: '1590', accountName: 'Accumulated Depreciation', debit: 0, credit: 2500000 },
      { accountCode: '2010', accountName: 'Trade Payables', debit: 0, credit: 1500000 },
      { accountCode: '2510-A', accountName: 'Term Loan Facility A (Non-Current)', debit: 0, credit: 3000000 },
      { accountCode: '2520-B', accountName: 'Equipment Term Loan B (Non-Current)', debit: 0, credit: 2000000 },
      { accountCode: '3010', accountName: 'Share Capital', debit: 0, credit: 2000000 },
      { accountCode: '3110', accountName: 'Retained Earnings', debit: 0, credit: 1760000 },
      { accountCode: '4010', accountName: 'Freight & Port Revenue', debit: 0, credit: 12000000 },
      { accountCode: '5010', accountName: 'Cost of Sales — Maritime Fuel', debit: 7200000, credit: 0 },
      { accountCode: '6010', accountName: 'Operating Expenses', debit: 2100000, credit: 0 },
      { accountCode: '6250', accountName: 'Depreciation Expense', debit: 500000, credit: 0 },
      { accountCode: '7010', accountName: 'Interest Expense', debit: 400000, credit: 0 },
      { accountCode: '8010', accountName: 'Income Tax Expense', debit: 360000, credit: 0 },
    ],
    ajes: [
      {
        id: 'MFP-01',
        title: 'Reclassify Port Authority Restricted Cash Deposit',
        status: 'unadjusted_sud',
        isClassificationOnly: true,
        standardTopic: 'restricted_cash_classification',
        lines: [
          { accountCode: '1790', accountName: 'Non-Current Restricted Cash', statementLine: 'restricted_cash_non_current', debit: 400000, credit: 0 },
          { accountCode: '1010', accountName: 'Cash & Cash Equivalents', statementLine: 'cash_equivalents', debit: 0, credit: 400000 },
        ],
      },
    ],
    config: {
      entityName: 'Meridian Freight & Ports Corp.',
      fiscalPeriodEnd: '2025-12-31',
      fiscalPeriodType: 'annual_calendar',
      currency: 'USD',
      scale: 'units',
      framework: 'IFRS_ISA',
      industryProfile: 'logistics',
      covenants: [
        {
          id: 'cov-a-cash',
          name: 'Facility A Min Unrestricted Cash',
          lender: 'Nordic Maritime Bank',
          metric: 'min_unrestricted_cash',
          operator: '>=',
          threshold: 1800000,
          linkedLoanAccountCode: '2510-A',
          waiverTiming: 'none',
        },
        {
          id: 'cov-a-ic',
          name: 'Facility A Interest Coverage',
          lender: 'Nordic Maritime Bank',
          metric: 'interest_cover',
          operator: '>=',
          threshold: 3.5,
          linkedLoanAccountCode: '2510-A',
          waiverTiming: 'none',
        },
        {
          id: 'cov-b-lev',
          name: 'Facility B Max Debt/Equity Leverage',
          lender: 'Atlantic Equipment Finance',
          metric: 'leverage',
          operator: '<=',
          threshold: 1.5,
          linkedLoanAccountCode: '2520-B',
          waiverTiming: 'none',
        },
      ],
    },
    expected: {
      fiscalPeriodSlug: 'FY2025',
      draftRevenue: 12000000,
      draftPbt: 1800000,
      fullyAdjustedPbt: 1800000,
      fullyAdjustedTotalAssets: 11700000,
      fullyAdjustedClosingEquity: 5200000,
      draftDebtReclassified: 0,
      fullyAdjustedDebtReclassified: 3000000,
      covenantsConfigured: true,
      materialityBenchmarkUsed: 'pbt',
    },
  },

  // F7: US GAAP + PCAOB, EUR, 5-digit CoA, ASC 326 CECL, ASC 470 pre-issuance waiver keeps debt Non-Current!
  {
    id: 'F7',
    title: 'Continental MedDevices B.V. (US GAAP PCAOB, 5-Digit CoA, ASC 470 Waiver)',
    description: 'Tests 5-digit CoA, EUR reporting, ASC 326 CECL, and US GAAP ASC 470-10-45-11 pre-issuance waiver keeping debt Non-Current.',
    rawRecords: [
      { accountCode: '10100', accountName: 'Cash & Cash Equivalents', debit: 1400000, credit: 0 },
      { accountCode: '11100', accountName: 'Trade Receivables', debit: 2100000, credit: 0 },
      { accountCode: '11200', accountName: 'Allowance for Credit Losses (CECL)', debit: 0, credit: 100000 },
      { accountCode: '15100', accountName: 'Medical Equipment & Plant (PPE)', debit: 4800000, credit: 0 },
      { accountCode: '15900', accountName: 'Accumulated Depreciation', debit: 0, credit: 1200000 },
      { accountCode: '20100', accountName: 'Trade Payables', debit: 0, credit: 900000 },
      { accountCode: '25100', accountName: 'Senior Long-Term Debt', debit: 0, credit: 2500000 },
      { accountCode: '30100', accountName: 'Share Capital', debit: 0, credit: 1500000 },
      { accountCode: '31100', accountName: 'Retained Earnings', debit: 0, credit: 1500000 },
      { accountCode: '40100', accountName: 'Medical Device Sales Revenue', debit: 0, credit: 8000000 },
      { accountCode: '50100', accountName: 'Cost of Goods Sold', debit: 4500000, credit: 0 },
      { accountCode: '60100', accountName: 'Operating Expenses', debit: 2200000, credit: 0 },
      { accountCode: '62500', accountName: 'Depreciation Expense', debit: 300000, credit: 0 },
      { accountCode: '70100', accountName: 'Interest Expense', debit: 200000, credit: 0 },
      { accountCode: '80100', accountName: 'Income Tax Expense', debit: 200000, credit: 0 },
    ],
    ajes: [
      {
        id: 'CMD-01',
        title: 'ASC 326 CECL Allowance Top-Up',
        status: 'unadjusted_sud',
        standardTopic: 'expected_credit_loss',
        lines: [
          { accountCode: '63100', accountName: 'Credit Loss Expense', statementLine: 'opex', debit: 150000, credit: 0 },
          { accountCode: '11200', accountName: 'Allowance for Credit Losses (CECL)', statementLine: 'allowance_credit_loss', debit: 0, credit: 150000 },
        ],
      },
    ],
    config: {
      entityName: 'Continental MedDevices B.V.',
      fiscalPeriodEnd: '2025-12-31',
      fiscalPeriodType: 'annual_calendar',
      currency: 'EUR',
      scale: 'units',
      framework: 'US_GAAP_PCAOB',
      industryProfile: 'healthcare',
      covenants: [
        {
          id: 'cmd-cash',
          name: 'Minimum Liquidity Floor',
          lender: 'EuroMed Syndicate',
          metric: 'min_unrestricted_cash',
          operator: '>=',
          threshold: 1500000,
          linkedLoanAccountCode: '25100',
          waiverTiming: 'after_period_end_before_issuance',
          waiverDate: '2026-01-22',
          waiverGraceMonths: 18,
          probableFutureCompliance: true,
        },
      ],
    },
    expected: {
      fiscalPeriodSlug: 'FY2025',
      draftRevenue: 8000000,
      draftPbt: 800000,
      fullyAdjustedPbt: 650000,
      fullyAdjustedTotalAssets: 6850000,
      fullyAdjustedClosingEquity: 3450000,
      draftDebtReclassified: 0, // Pre-issuance waiver >=12m cures under US GAAP ASC 470-10-45-11!
      fullyAdjustedDebtReclassified: 0,
      covenantsConfigured: true,
      materialityBenchmarkUsed: 'pbt',
    },
  },

  // F8: UK FRS 102 + ISA (UK), Non-calendar FYE 2025-06-30, 6-digit CoA
  {
    id: 'F8',
    title: 'Thames Heritage Estates plc (UK FRS 102, Non-Calendar 30 Jun, 6-Digit CoA)',
    description: 'Tests UK FRS 102 framework, 6-digit CoA, GBP currency, and non-calendar fiscal period slug FYE-2025-06-30.',
    rawRecords: [
      { accountCode: '100100', accountName: 'Cash at Bank', debit: 1100000, credit: 0 },
      { accountCode: '110100', accountName: 'Trade Debtors', debit: 650000, credit: 0 },
      { accountCode: '150100', accountName: 'Freehold Buildings & Property (PPE)', debit: 12000000, credit: 0 },
      { accountCode: '150900', accountName: 'Accumulated Depreciation', debit: 0, credit: 1800000 },
      { accountCode: '200100', accountName: 'Trade Creditors', debit: 0, credit: 530000 },
      { accountCode: '250100', accountName: 'Mortgage Term Loan', debit: 0, credit: 4500000 },
      { accountCode: '300100', accountName: 'Ordinary Shares (Share Capital)', debit: 0, credit: 3000000 },
      { accountCode: '310100', accountName: 'Retained Earnings', debit: 0, credit: 3000000 },
      { accountCode: '400100', accountName: 'Rental Turnover', debit: 0, credit: 4000000 },
      { accountCode: '500100', accountName: 'Direct Cost of Property Operations', debit: 1400000, credit: 0 },
      { accountCode: '600100', accountName: 'Admin & Operating Expenses', debit: 900000, credit: 0 },
      { accountCode: '620100', accountName: 'Depreciation Expense', debit: 200000, credit: 0 },
      { accountCode: '700100', accountName: 'Interest Expense', debit: 350000, credit: 0 },
      { accountCode: '800100', accountName: 'Corporate Tax Expense', debit: 230000, credit: 0 },
    ],
    ajes: [],
    config: {
      entityName: 'Thames Heritage Estates plc',
      fiscalPeriodEnd: '2025-06-30',
      fiscalPeriodType: 'annual_non_calendar',
      currency: 'GBP',
      scale: 'units',
      framework: 'UK_FRS102_ISA_UK',
      industryProfile: 'real_estate',
      covenants: [],
    },
    expected: {
      fiscalPeriodSlug: 'FYE-2025-06-30',
      draftRevenue: 4000000,
      draftPbt: 1150000,
      fullyAdjustedPbt: 1150000,
      fullyAdjustedTotalAssets: 11950000,
      fullyAdjustedClosingEquity: 6920000,
      draftDebtReclassified: 0,
      fullyAdjustedDebtReclassified: 0,
      covenantsConfigured: false,
      materialityBenchmarkUsed: 'pbt',
    },
  },

  // F9: Spanish Multilingual CoA, Scale = Thousands, Single Signed Column with Parentheses Negatives
  {
    id: 'F9',
    title: 'Soluciones Ibéricas S.A. (Spanish CoA, Thousands Scale, Parentheses Negatives)',
    description: 'Tests Spanish multilingual auto-mapping, scale=thousands (x1,000), and single signed column "(1,250)" parsing.',
    signConvention: 'debit_positive',
    scale: 'thousands',
    rawRecords: [
      { accountCode: '572', accountName: 'Caja y Bancos', signedBalance: '420' },
      { accountCode: '430', accountName: 'Clientes', signedBalance: '680' },
      { accountCode: '300', accountName: 'Existencias', signedBalance: '550' },
      { accountCode: '210', accountName: 'Propiedades Planta y Equipo', signedBalance: '2,100' },
      { accountCode: '281', accountName: 'Depreciación Acumulada', signedBalance: '(600)' },
      { accountCode: '400', accountName: 'Proveedores', signedBalance: '(520)' },
      { accountCode: '170', accountName: 'Préstamos a Largo Plazo', signedBalance: '(800)' },
      { accountCode: '100', accountName: 'Capital Social', signedBalance: '(700)' },
      { accountCode: '120', accountName: 'Resultados Acumulados', signedBalance: '(680)' },
      { accountCode: '700', accountName: 'Ingresos por Ventas', signedBalance: '(3,400)' },
      { accountCode: '600', accountName: 'Costo de Ventas', signedBalance: '1,900' },
      { accountCode: '620', accountName: 'Gastos Operativos', signedBalance: '750' },
      { accountCode: '681', accountName: 'Gasto por Depreciación', signedBalance: '150' },
      { accountCode: '662', accountName: 'Gastos Financieros', signedBalance: '50' },
      { accountCode: '630', accountName: 'Impuesto sobre Beneficios', signedBalance: '100' },
    ],
    ajes: [],
    config: {
      entityName: 'Soluciones Ibéricas S.A.',
      fiscalPeriodEnd: '2025-12-31',
      fiscalPeriodType: 'annual_calendar',
      currency: 'EUR',
      scale: 'thousands',
      framework: 'IFRS_ISA',
      industryProfile: 'general',
      covenants: [],
    },
    expected: {
      fiscalPeriodSlug: 'FY2025',
      draftRevenue: 3400000,
      draftPbt: 550000,
      fullyAdjustedPbt: 550000,
      fullyAdjustedTotalAssets: 3150000,
      fullyAdjustedClosingEquity: 1830000,
      draftDebtReclassified: 0,
      fullyAdjustedDebtReclassified: 0,
      covenantsConfigured: false,
      materialityBenchmarkUsed: 'pbt',
    },
  },

  // F10: Regression Fixture — Vanguard ColdChain Logistics Inc.
  {
    id: 'F10',
    title: 'Vanguard ColdChain Logistics Inc. (Regression Fixture)',
    description: 'Regression verification confirming exact universal engine parity on the original sample dataset.',
    rawRecords: F10_VANGUARD_RAW_RECORDS,
    ajes: F10_VANGUARD_UNIVERSAL_AJES,
    config: F10_VANGUARD_CONFIG,
    expected: {
      fiscalPeriodSlug: 'FY2025',
      draftRevenue: 25000000,
      draftPbt: 3000000,
      fullyAdjustedPbt: 1960000,
      fullyAdjustedTotalAssets: 21860000,
      fullyAdjustedClosingEquity: 11160000,
      draftDebtReclassified: 0,
      fullyAdjustedDebtReclassified: 6000000,
      covenantsConfigured: true,
      materialityBenchmarkUsed: 'pbt',
    },
  },
];

export function executeFixture(fixture: UniversalTestFixture) {
  const ingested = ingestAndValidateTrialBalance({
    records: fixture.rawRecords,
    signConvention: fixture.signConvention,
    scale: fixture.scale ?? fixture.config.scale ?? 'units',
    baseCurrency: fixture.config.currency,
  });
  const output = runUniversalEngine({
    mappedTB: ingested.accounts,
    ajes: fixture.ajes,
    config: {
      ...fixture.config,
      hasUnmappedBlockers: !ingested.canProceedToFinalRatios,
    },
  });
  return { ingested, output };
}
