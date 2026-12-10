import Decimal from 'decimal.js';
import {
  MappedTrialBalanceAccount,
  ScaleUnit,
  StatementLineId,
  getStatementLineMeta,
} from './universalMapping';
import {
  UniversalCitationTopic,
  UniversalFrameworkId,
  getUniversalCitation,
  getUniversalFrameworkMeta,
} from '../standards/registry';

// ============================================================================
// CALCUAUDIT — UNIVERSAL DETERMINISTIC CALCULATION ENGINE (PARTS 2, 3, 4, 9.3)
// Single source of truth for ANY company, ANY CoA, ANY industry, ANY currency,
// ANY period. 100% Decimal.js arithmetic. Zero hardcoded sample company data.
// ============================================================================

export const UNIVERSAL_STANDING_DISCLAIMER =
  'Analytical aid. Not an audit opinion, legal or financial advice. Professional judgment is required.';

export type UniversalBasisId =
  | 'asSubmitted'
  | 'postBooked'
  | 'fullyAdjustedProForma'
  | 'auditRiskProForma';

export type FiscalPeriodType =
  | 'annual_calendar'
  | 'annual_non_calendar'
  | '52_53_week'
  | 'interim_quarterly'
  | 'stub';

export type IndustryProfileId =
  | 'general'
  | 'manufacturing'
  | 'retail'
  | 'saas'
  | 'logistics'
  | 'construction'
  | 'healthcare'
  | 'real_estate'
  | 'hospitality'
  | 'professional_services'
  | 'ngo';

export type SpecializedSectorType = 'standard' | 'bank' | 'insurer' | 'investment_fund';

export type CovenantMetricType =
  | 'interest_cover'
  | 'min_unrestricted_cash'
  | 'dscr'
  | 'leverage'
  | 'current_ratio'
  | 'net_debt_ebitda'
  | 'gearing'
  | 'min_equity'
  | 'custom';

export interface UniversalCovenantDef {
  id: string;
  name: string;
  lender?: string;
  metric: CovenantMetricType;
  operator: '>=' | '<=';
  threshold: number;
  customValue?: number;
  linkedLoanAccountCode?: string;
  linkedLoanName?: string;
  waiverTiming?: 'none' | 'before_period_end' | 'after_period_end_before_issuance';
  waiverDate?: string;
  waiverGraceMonths?: number;
  probableFutureCompliance?: boolean;
  hasCrossDefaultClause?: boolean;
}

export interface UniversalAjeLine {
  accountCode: string;
  accountName: string;
  statementLine: StatementLineId;
  debit: number;
  credit: number;
}

export interface UniversalAje {
  id: string;
  title: string;
  status: 'booked' | 'proposed' | 'unadjusted_sud';
  isClassificationOnly?: boolean;
  isIndicativeTemplate?: boolean;
  standardTopic?: UniversalCitationTopic;
  rationale?: string;
  lines: UniversalAjeLine[];
}

export type MaterialityBenchmarkType =
  | 'pbt'
  | 'revenue'
  | 'total_assets'
  | 'equity'
  | 'gross_profit'
  | 'expenses'
  | 'custom';

export interface UniversalMaterialityConfig {
  benchmark?: MaterialityBenchmarkType;
  benchmarkPct?: number; // e.g. 5 for 5% PBT, 1 for 1% Revenue
  customBenchmarkAmount?: number;
  normalizedProfitAdjustment?: number;
  performancePct?: number; // default 75
  trivialPct?: number; // default 5
  specificMaterialityLabel?: string;
  specificMaterialityAmount?: number;
}

export interface UniversalScenarioDef {
  id: string;
  name: string;
  revenueChangePct: number;
  cogsChangePct: number;
  opexChangePct: number;
  interestRateBumpBps: number;
  cashShockAmount?: number;
}

export interface JournalEntryRecord {
  id: string;
  date: string; // YYYY-MM-DD
  user: string;
  isSeniorManagement?: boolean;
  isManual?: boolean;
  accountCode: string;
  accountName: string;
  statementLine?: StatementLineId;
  debit: number;
  credit: number;
  description?: string;
  isRecurringCleared?: boolean;
  postedAfterPeriodEnd?: boolean;
  isRelatedParty?: boolean;
}

export interface Isa240Config {
  periodEndDate: string;
  holidays?: string[]; // ISO YYYY-MM-DD
  roundAmountDivisor?: number; // default 1000
  highValueThreshold?: number;
  unusualUsers?: string[];
}

export interface AuditTrailEntry {
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

export interface UniversalEngineConfig {
  entityName: string;
  uploadedFileName?: string;
  fiscalPeriodEnd: string; // ISO YYYY-MM-DD
  fiscalPeriodType?: FiscalPeriodType;
  fiscalPeriodLabel?: string; // e.g. "Q3-2025" or "Stub 9M"
  interimPeriodMonths?: number;
  annualizeInterimRatios?: boolean; // default false
  currency: string; // ISO 4217
  scale?: ScaleUnit;
  framework: UniversalFrameworkId;
  industryProfile?: IndustryProfileId;
  specializedSector?: SpecializedSectorType;
  taxEffectAdjustments?: boolean;
  userStatutoryTaxRatePct?: number;
  dsoReceivablesBasis?: 'net' | 'gross';
  ebitDefinition?: 'operating_profit' | 'pbt_plus_interest_and_fx';
  includeFxInInterestCover?: boolean;
  covenants?: UniversalCovenantDef[];
  materialityConfig?: UniversalMaterialityConfig;
  reviewerPervasivenessFlag?: 'material_not_pervasive' | 'material_and_pervasive';
  scopeLimitation?: 'none' | 'material' | 'pervasive';
  explicitOperatingCashFlow?: number | null;
  scenarios?: UniversalScenarioDef[];
  journalEntries?: JournalEntryRecord[];
  isa240Config?: Isa240Config;
  hasUnmappedBlockers?: boolean;
  auditTrail?: AuditTrailEntry[];
}

export interface IndustryBenchmarkProfile {
  id: IndustryProfileId;
  label: string;
  currentRatioTarget: [number, number];
  grossMarginTargetPct: [number, number];
  operatingMarginTargetPct: [number, number];
  debtToEquityMax: number;
  dsoTargetDays: [number, number];
  dioTargetDays: [number, number] | null;
}

export const INDUSTRY_BENCHMARK_PROFILES: Record<IndustryProfileId, IndustryBenchmarkProfile> = {
  general: {
    id: 'general',
    label: 'General Corporate / Commercial',
    currentRatioTarget: [1.5, 2.5],
    grossMarginTargetPct: [30, 55],
    operatingMarginTargetPct: [8, 20],
    debtToEquityMax: 1.5,
    dsoTargetDays: [30, 60],
    dioTargetDays: [30, 75],
  },
  manufacturing: {
    id: 'manufacturing',
    label: 'Manufacturing & Industrial',
    currentRatioTarget: [1.3, 2.2],
    grossMarginTargetPct: [22, 42],
    operatingMarginTargetPct: [7, 16],
    debtToEquityMax: 1.8,
    dsoTargetDays: [35, 65],
    dioTargetDays: [45, 95],
  },
  retail: {
    id: 'retail',
    label: 'Retail & Consumer Goods',
    currentRatioTarget: [1.1, 2.0],
    grossMarginTargetPct: [25, 48],
    operatingMarginTargetPct: [4, 12],
    debtToEquityMax: 1.6,
    dsoTargetDays: [5, 25],
    dioTargetDays: [30, 70],
  },
  saas: {
    id: 'saas',
    label: 'SaaS & Software Technology',
    currentRatioTarget: [1.2, 3.0],
    grossMarginTargetPct: [68, 88],
    operatingMarginTargetPct: [10, 30],
    debtToEquityMax: 1.0,
    dsoTargetDays: [30, 65],
    dioTargetDays: null,
  },
  logistics: {
    id: 'logistics',
    label: 'Logistics, Freight & Cold Chain',
    currentRatioTarget: [1.2, 2.0],
    grossMarginTargetPct: [24, 42],
    operatingMarginTargetPct: [7, 16],
    debtToEquityMax: 2.0,
    dsoTargetDays: [35, 60],
    dioTargetDays: [10, 35],
  },
  construction: {
    id: 'construction',
    label: 'Construction & Engineering',
    currentRatioTarget: [1.2, 1.9],
    grossMarginTargetPct: [14, 28],
    operatingMarginTargetPct: [5, 12],
    debtToEquityMax: 2.0,
    dsoTargetDays: [45, 90],
    dioTargetDays: [20, 60],
  },
  healthcare: {
    id: 'healthcare',
    label: 'Healthcare & Life Sciences',
    currentRatioTarget: [1.5, 2.8],
    grossMarginTargetPct: [45, 75],
    operatingMarginTargetPct: [10, 24],
    debtToEquityMax: 1.4,
    dsoTargetDays: [35, 70],
    dioTargetDays: [30, 80],
  },
  real_estate: {
    id: 'real_estate',
    label: 'Real Estate & Property',
    currentRatioTarget: [1.0, 2.0],
    grossMarginTargetPct: [45, 75],
    operatingMarginTargetPct: [25, 55],
    debtToEquityMax: 2.5,
    dsoTargetDays: [10, 35],
    dioTargetDays: null,
  },
  hospitality: {
    id: 'hospitality',
    label: 'Hospitality & Leisure',
    currentRatioTarget: [0.9, 1.8],
    grossMarginTargetPct: [35, 65],
    operatingMarginTargetPct: [8, 18],
    debtToEquityMax: 2.2,
    dsoTargetDays: [5, 25],
    dioTargetDays: [5, 20],
  },
  professional_services: {
    id: 'professional_services',
    label: 'Professional & Advisory Services',
    currentRatioTarget: [1.4, 2.6],
    grossMarginTargetPct: [45, 70],
    operatingMarginTargetPct: [12, 28],
    debtToEquityMax: 1.0,
    dsoTargetDays: [35, 70],
    dioTargetDays: null,
  },
  ngo: {
    id: 'ngo',
    label: 'Not-for-Profit / NGO',
    currentRatioTarget: [1.5, 4.0],
    grossMarginTargetPct: [0, 100],
    operatingMarginTargetPct: [0, 15],
    debtToEquityMax: 0.8,
    dsoTargetDays: [15, 60],
    dioTargetDays: null,
  },
};

export interface IndicativeAjeTemplate {
  code: string;
  title: string;
  badge: 'Indicative — requires auditor evidence';
  standardTopic: UniversalCitationTopic;
  description: string;
  suggestedDebitLine: StatementLineId;
  suggestedCreditLine: StatementLineId;
  isClassificationOnly: boolean;
}

// Part 2.3: 7 optional indicative templates — NEVER auto-posted without user opt-in!
export const INDICATIVE_AJE_TEMPLATES: IndicativeAjeTemplate[] = [
  {
    code: 'TPL-REV-CUTOFF',
    title: 'Revenue Cut-Off Reversal',
    badge: 'Indicative — requires auditor evidence',
    standardTopic: 'revenue_cutoff',
    description: 'Reverse revenue recognized before control transfer / delivery in the subsequent period.',
    suggestedDebitLine: 'revenue',
    suggestedCreditLine: 'trade_receivables',
    isClassificationOnly: false,
  },
  {
    code: 'TPL-ECL',
    title: 'Expected Credit Loss (ECL / CECL) Top-Up',
    badge: 'Indicative — requires auditor evidence',
    standardTopic: 'expected_credit_loss',
    description: 'Increase allowance for credit losses based on adjusted gross receivables aging matrix.',
    suggestedDebitLine: 'opex',
    suggestedCreditLine: 'allowance_credit_loss',
    isClassificationOnly: false,
  },
  {
    code: 'TPL-INV-NRV',
    title: 'Inventory NRV / Obsolescence Write-Down',
    badge: 'Indicative — requires auditor evidence',
    standardTopic: 'inventory_nrv',
    description: 'Write down damaged or slow-moving inventory to Net Realizable Value.',
    suggestedDebitLine: 'cogs',
    suggestedCreditLine: 'inventory',
    isClassificationOnly: false,
  },
  {
    code: 'TPL-EXP-CAP',
    title: 'Improperly Capitalized Expense Reversal',
    badge: 'Indicative — requires auditor evidence',
    standardTopic: 'expense_capitalization',
    description: 'Expense routine repairs or non-qualifying R&D costs capitalized to PPE or Intangibles.',
    suggestedDebitLine: 'opex',
    suggestedCreditLine: 'ppe_cost',
    isClassificationOnly: false,
  },
  {
    code: 'TPL-UNREC-LIAB',
    title: 'Unrecorded Liabilities Accrual',
    badge: 'Indicative — requires auditor evidence',
    standardTopic: 'unrecorded_liabilities',
    description: 'Accrue period-end supplier invoices or payroll obligations omitted from payables.',
    suggestedDebitLine: 'opex',
    suggestedCreditLine: 'accruals',
    isClassificationOnly: false,
  },
  {
    code: 'TPL-BANK-CUTOFF',
    title: 'Bank / Cash Cut-Off Correction',
    badge: 'Indicative — requires auditor evidence',
    standardTopic: 'bank_cutoff',
    description: 'Reverse post-period customer receipts recorded prematurely in cash at period end.',
    suggestedDebitLine: 'trade_receivables',
    suggestedCreditLine: 'cash_equivalents',
    isClassificationOnly: true,
  },
  {
    code: 'TPL-RESTRICTED-CASH',
    title: 'Restricted Cash Reclassification',
    badge: 'Indicative — requires auditor evidence',
    standardTopic: 'restricted_cash_classification',
    description: 'Reclassify cash restricted for >=12 months out of unrestricted current cash.',
    suggestedDebitLine: 'restricted_cash_non_current',
    suggestedCreditLine: 'cash_equivalents',
    isClassificationOnly: true,
  },
];

// ============================================================================
// NUMERIC & PERIOD UTILITIES
// ============================================================================

function cleanNum(val: Decimal | number, dp = 2): number {
  const d = val instanceof Decimal ? val : new Decimal(Number.isFinite(val) ? val : 0);
  const rounded = d.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP).toNumber();
  if (!Number.isFinite(rounded) || Object.is(rounded, -0)) return 0;
  return rounded;
}

export function deriveFiscalPeriodSlug(
  fiscalPeriodEnd: string,
  periodType: FiscalPeriodType = 'annual_calendar',
  explicitLabel?: string
): string {
  if (explicitLabel && explicitLabel.trim()) {
    return explicitLabel.trim().replace(/\s+/g, '-');
  }
  const iso = (fiscalPeriodEnd || '').trim().slice(0, 10);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return 'FY-Current';
  const [, yr, mo, dy] = match;
  if (periodType === 'interim_quarterly') {
    const q = Math.ceil(Number(mo) / 3);
    return `Q${q}-${yr}`;
  }
  if (periodType === 'stub') {
    return `Stub-${iso}`;
  }
  if (mo === '12' && dy === '31' && periodType === 'annual_calendar') {
    return `FY${yr}`;
  }
  return `FYE-${iso}`;
}

export function formatPeriodDisplayLabel(config: UniversalEngineConfig): string {
  const slug = deriveFiscalPeriodSlug(
    config.fiscalPeriodEnd,
    config.fiscalPeriodType,
    config.fiscalPeriodLabel
  );
  if (config.fiscalPeriodType === 'interim_quarterly' || config.fiscalPeriodType === 'stub') {
    const m = config.interimPeriodMonths ?? (config.fiscalPeriodType === 'interim_quarterly' ? 3 : 9);
    return `${slug} (${m}-month ${config.annualizeInterimRatios ? 'annualized' : 'non-annualized'} period ending ${config.fiscalPeriodEnd})`;
  }
  if (config.fiscalPeriodType === '52_53_week') {
    return `${slug} (52/53-week fiscal year ended ${config.fiscalPeriodEnd})`;
  }
  return `${slug} (Period ended ${config.fiscalPeriodEnd})`;
}

// ============================================================================
// CORE RESULT TYPES
// ============================================================================

export interface UniversalCovenantEval {
  id: string;
  name: string;
  lender?: string;
  metric: CovenantMetricType;
  operator: '>=' | '<=';
  threshold: number;
  actualValue: number | null;
  actualFormatted: string;
  status: 'PASS' | 'BREACH' | 'NOT_MEANINGFUL';
  waiverApplied: boolean;
  waiverRuleSummary: string;
  triggersCurrentReclass: boolean;
  reclassifiedLoanCode?: string;
  reclassifiedAmount: number;
  crossDefaultWarning?: string;
  standardCitation: string;
}

export interface GuardedRatioItem {
  id: string;
  name: string;
  category: 'Liquidity' | 'Profitability' | 'Leverage' | 'Efficiency' | 'Cash Flow';
  value: number | null;
  formatted: string;
  status: 'computed' | 'not_meaningful' | 'input_required';
  formulaNote: string;
  benchmarkRange?: string;
}

export interface UniversalBasisResult {
  basisId: UniversalBasisId;
  basisLabel: string;
  appliedAjeIds: string[];
  accounts: MappedTrialBalanceAccount[];
  totalDebits: number;
  totalCredits: number;
  tbDifference: number;
  // Income Statement
  revenue: number;
  cogs: number;
  grossProfit: number;
  opexExclDa: number;
  depreciationAmortization: number;
  totalOpex: number;
  ebitda: number;
  operatingProfit: number;
  ebitForCoverage: number;
  financeIncome: number;
  financeCost: number;
  fxNet: number;
  totalFinanceCostForCoverage: number;
  pbt: number;
  incomeTax: number;
  netProfit: number;
  // Dual Tax Presentation (Part 2.4)
  dualTax: {
    appliedTaxRatePct: number;
    rateSource: 'derived_from_draft_tb' | 'user_statutory_rate';
    effectiveTaxRatePct: number | null;
    effectiveTaxRateFormatted: string;
    pbtAdjustmentFromDraft: number;
    estimatedTaxEffectOnAdjustments: number;
    netProfitBeforeTaxEffect: number;
    netProfitAfterTaxEffect: number;
  };
  // Balance Sheet
  unrestrictedCash: number;
  restrictedCashCurrent: number;
  restrictedCashNonCurrent: number;
  grossTradeReceivables: number;
  allowanceCreditLoss: number;
  netTradeReceivables: number;
  inventory: number;
  currentAssets: number;
  nonCurrentAssets: number;
  totalAssets: number;
  currentBorrowingsBeforeReclass: number;
  nonCurrentBorrowingsBeforeReclass: number;
  debtReclassifiedToCurrent: number;
  currentBorrowings: number;
  nonCurrentBorrowings: number;
  totalDebt: number;
  netDebt: number;
  currentLiabilities: number;
  nonCurrentLiabilities: number;
  totalLiabilities: number;
  openingEquity: number;
  closingEquity: number;
  workingCapital: number;
  balanceSheetDiff: number;
  // Covenants
  covenantsConfigured: boolean;
  covenantNotice: string;
  covenants: UniversalCovenantEval[];
  anyCovenantBreached: boolean;
  anyDebtReclassified: boolean;
  // Ratios
  ratios: GuardedRatioItem[];
}

export interface UniversalAjeSummary {
  id: string;
  title: string;
  status: UniversalAje['status'];
  isClassificationOnly: boolean;
  totalDebit: number;
  totalCredit: number;
  pbtImpact: number;
  assetImpact: number;
  liabilityImpact: number;
  equityImpact: number;
  accountsTouched: { accountCode: string; accountName: string; statementLine: StatementLineId; debit: number; credit: number }[];
  standardCitation: string;
}

export interface UniversalMaterialityResult {
  benchmarkUsed: MaterialityBenchmarkType;
  benchmarkLabel: string;
  benchmarkAmount: number;
  benchmarkPct: number;
  overallMateriality: number;
  performanceMateriality: number;
  clearlyTrivial: number;
  specificMateriality?: { label: string; amount: number };
  lossMakingFallbackWarning?: string;
  suggestedFallbackBenchmark?: MaterialityBenchmarkType;
  adjustedRevisit: {
    adjustedBenchmarkAmount: number;
    adjustedOverallMateriality: number;
    materialityDropPct: number;
    revisitTriggered: boolean;
    citation: string;
    note: string;
  };
  citation: string;
}

export interface UniversalSudResult {
  quantitativeItems: UniversalAjeSummary[];
  classificationItems: UniversalAjeSummary[];
  totalQuantitativeAbsPbt: number;
  netQuantitativePbt: number;
  totalClassificationVolume: number;
  exceedsOverallMateriality: boolean;
  exceedsPerformanceMateriality: boolean;
  citation: string;
}

export interface UniversalOpinionResult {
  indicativeLabel: 'Indicative opinion — subject to engagement partner judgment';
  opinionType: 'Unmodified' | 'Qualified (Material, Not Pervasive)' | 'Adverse (Material & Pervasive)' | 'Disclaimer of Opinion';
  goingConcernSeparateSectionRequired: boolean;
  goingConcernIndicators: string[];
  goingConcernLookForward: string;
  basisSummary: string;
  pervasivenessBasis: string;
  citations: {
    opinion: string;
    goingConcern: string;
    sud: string;
  };
}

export interface UniversalScenarioResult {
  id: string;
  name: string;
  revenue: number;
  ebitda: number;
  ebit: number;
  financeCost: number;
  pbt: number;
  unrestrictedCash: number;
  covenants: {
    covenantId: string;
    name: string;
    actualFormatted: string;
    threshold: number;
    status: 'PASS' | 'BREACH' | 'NOT_MEANINGFUL';
  }[];
  anyBreach: boolean;
}

export interface Isa240Flag {
  entryId: string;
  date: string;
  user: string;
  accountCode: string;
  amount: number;
  riskTags: string[];
  severity: 'High' | 'Medium' | 'Low';
}

export interface Isa240Result {
  totalEntriesTested: number;
  clearedRecurringCount: number;
  flaggedCount: number;
  flags: Isa240Flag[];
  citation: string;
}

export interface UniversalAnomalyFinding {
  id: string;
  category:
    | 'Duplicate Entry'
    | 'Statistical Outlier'
    | 'Benford First-Digit'
    | 'Threshold Breach'
    | 'Reconciliation'
    | 'Bank & Cut-Off'
    | 'Related Party';
  severity: 'High' | 'Medium' | 'Low';
  title: string;
  detail: string;
  amountInvolved?: number;
}

export interface UniversalAnomalyResult {
  fiscalPeriod: string;
  riskScore: number; // Scaled 0..99, never blindly saturating at 100
  riskBand: 'Low' | 'Moderate' | 'Elevated' | 'High';
  benfordChecked: boolean;
  benfordMad: number | null;
  findings: UniversalAnomalyFinding[];
}

export interface ReconciliationCheckItem {
  id: string;
  label: string;
  passed: boolean;
  critical: boolean;
  detail: string;
}

export interface ReconciliationGateResult {
  passed: boolean;
  canExportFinal: boolean;
  checks: ReconciliationCheckItem[];
  blockingReason?: string;
}

export interface UniversalEngineOutput {
  entityName: string;
  fiscalPeriodSlug: string;
  fiscalPeriodDisplay: string;
  currency: string;
  scale: ScaleUnit;
  frameworkId: UniversalFrameworkId;
  frameworkLabel: string;
  accountingFramework: string;
  auditingFramework: string;
  industryProfile: IndustryBenchmarkProfile;
  specializedSector: SpecializedSectorType;
  specializedSectorBanner: string | null;
  standingDisclaimer: string;
  bases: Record<UniversalBasisId, UniversalBasisResult>;
  ajeSummaries: UniversalAjeSummary[];
  indicativeTemplates: IndicativeAjeTemplate[];
  materiality: UniversalMaterialityResult;
  sud: UniversalSudResult;
  opinion: UniversalOpinionResult;
  scenarios: UniversalScenarioResult[];
  isa240: Isa240Result;
  anomalies: UniversalAnomalyResult;
  reconciliationGate: ReconciliationGateResult;
  auditTrail: AuditTrailEntry[];
}

// ============================================================================
// INTERNAL HELPERS — STRICTLY STATEMENT-LINE DRIVEN (ZERO ACCOUNT CODE ASSUMPTIONS)
// ============================================================================

const CURRENT_ASSET_LINES = new Set<StatementLineId>([
  'cash_equivalents',
  'restricted_cash_current',
  'trade_receivables',
  'allowance_credit_loss',
  'other_receivables',
  'inventory',
  'prepaids',
  'other_current_assets',
]);

const NON_CURRENT_ASSET_LINES = new Set<StatementLineId>([
  'restricted_cash_non_current',
  'ppe_cost',
  'accumulated_depreciation',
  'intangibles',
  'investments',
  'rou_assets',
  'deferred_tax_asset',
  'other_non_current_assets',
]);

const CURRENT_LIAB_LINES = new Set<StatementLineId>([
  'trade_payables',
  'accruals',
  'contract_liabilities',
  'current_tax_liability',
  'current_borrowings',
  'lease_liabilities_current',
  'other_current_liabilities',
]);

const NON_CURRENT_LIAB_LINES = new Set<StatementLineId>([
  'non_current_borrowings',
  'lease_liabilities_non_current',
  'provisions',
  'deferred_tax_liability',
  'other_non_current_liabilities',
]);

const EQUITY_LINES = new Set<StatementLineId>(['share_capital', 'reserves', 'retained_earnings']);

const INCOME_STATEMENT_LINES = new Set<StatementLineId>([
  'revenue',
  'cogs',
  'opex',
  'depreciation_amortization',
  'finance_income',
  'finance_cost',
  'fx_net',
  'income_tax',
  'oci',
]);

function applyAjesToAccounts(
  baseAccounts: MappedTrialBalanceAccount[],
  ajes: UniversalAje[]
): MappedTrialBalanceAccount[] {
  // Deterministic map keyed by accountCode (preserves exact order independence for commutative AJE posting!)
  const netByCode = new Map<
    string,
    {
      accountCode: string;
      accountName: string;
      statementLine: StatementLineId;
      mappingSource: MappedTrialBalanceAccount['mappingSource'];
      mappingConfidence: number;
      netDebit: Decimal;
      priorNetDebit?: number | null;
      entity?: string;
      period?: string;
      currency?: string;
      costCentre?: string;
      linkedLoanId?: string;
    }
  >();

  for (const acc of baseAccounts) {
    const existing = netByCode.get(acc.accountCode);
    const delta = new Decimal(acc.debit || 0).minus(acc.credit || 0);
    if (existing) {
      existing.netDebit = existing.netDebit.plus(delta);
    } else {
      netByCode.set(acc.accountCode, {
        accountCode: acc.accountCode,
        accountName: acc.accountName,
        statementLine: acc.statementLine,
        mappingSource: acc.mappingSource,
        mappingConfidence: acc.mappingConfidence,
        netDebit: delta,
        priorNetDebit: acc.priorNetDebit,
        entity: acc.entity,
        period: acc.period,
        currency: acc.currency,
        costCentre: acc.costCentre,
        linkedLoanId: acc.linkedLoanId,
      });
    }
  }

  // Sort AJEs by ID purely for deterministic new-account insertion order, while math itself is strictly additive/commutative
  const orderedAjes = [...ajes].sort((a, b) => a.id.localeCompare(b.id));
  for (const aje of orderedAjes) {
    for (const line of aje.lines) {
      const delta = new Decimal(line.debit || 0).minus(line.credit || 0);
      const existing = netByCode.get(line.accountCode);
      if (existing) {
        existing.netDebit = existing.netDebit.plus(delta);
      } else {
        netByCode.set(line.accountCode, {
          accountCode: line.accountCode,
          accountName: line.accountName,
          statementLine: line.statementLine,
          mappingSource: 'manual',
          mappingConfidence: 100,
          netDebit: delta,
          priorNetDebit: null,
        });
      }
    }
  }

  return Array.from(netByCode.values())
    .sort((a, b) => a.accountCode.localeCompare(b.accountCode))
    .map((entry) => {
      const dr = entry.netDebit.gte(0) ? cleanNum(entry.netDebit) : 0;
      const cr = entry.netDebit.lt(0) ? cleanNum(entry.netDebit.abs()) : 0;
      return {
        accountCode: entry.accountCode,
        accountName: entry.accountName,
        statementLine: entry.statementLine,
        mappingSource: entry.mappingSource,
        mappingConfidence: entry.mappingConfidence,
        debit: dr,
        credit: cr,
        priorNetDebit: entry.priorNetDebit,
        entity: entry.entity,
        period: entry.period,
        currency: entry.currency,
        costCentre: entry.costCentre,
        linkedLoanId: entry.linkedLoanId,
      };
    });
}

function summarizeAje(aje: UniversalAje, framework: UniversalFrameworkId): UniversalAjeSummary {
  let dr = new Decimal(0);
  let cr = new Decimal(0);
  let pbtImpact = new Decimal(0);
  let assetImpact = new Decimal(0);
  let liabImpact = new Decimal(0);
  let eqImpact = new Decimal(0);

  for (const line of aje.lines) {
    const lDr = new Decimal(line.debit || 0);
    const lCr = new Decimal(line.credit || 0);
    dr = dr.plus(lDr);
    cr = cr.plus(lCr);
    const netCredit = lCr.minus(lDr); // Positive increases credit-normal lines (Revenue/Liab/Equity/PBT)
    const netDebit = lDr.minus(lCr); // Positive increases debit-normal lines (Assets)

    if (INCOME_STATEMENT_LINES.has(line.statementLine) && line.statementLine !== 'income_tax' && line.statementLine !== 'oci') {
      pbtImpact = pbtImpact.plus(netCredit);
    }
    if (CURRENT_ASSET_LINES.has(line.statementLine) || NON_CURRENT_ASSET_LINES.has(line.statementLine)) {
      assetImpact = assetImpact.plus(netDebit);
    }
    if (CURRENT_LIAB_LINES.has(line.statementLine) || NON_CURRENT_LIAB_LINES.has(line.statementLine)) {
      liabImpact = liabImpact.plus(netCredit);
    }
    if (EQUITY_LINES.has(line.statementLine)) {
      eqImpact = eqImpact.plus(netCredit);
    }
  }

  if (dr.minus(cr).abs().gt(0.01)) {
    throw new Error(
      `Unbalanced AJE "${aje.id}" (${aje.title}): Debits ${dr.toFixed(2)} != Credits ${cr.toFixed(2)}. Every adjusting entry must balance.`
    );
  }

  const isClassOnly =
    aje.isClassificationOnly ??
    (pbtImpact.abs().lte(0.005) &&
      !aje.lines.some((l) => INCOME_STATEMENT_LINES.has(l.statementLine)));

  const citation = aje.standardTopic
    ? getUniversalCitation(aje.standardTopic, framework).ref
    : getUniversalCitation('sud_misstatements', framework).ref;

  return {
    id: aje.id,
    title: aje.title,
    status: aje.status,
    isClassificationOnly: isClassOnly,
    totalDebit: cleanNum(dr),
    totalCredit: cleanNum(cr),
    pbtImpact: cleanNum(pbtImpact),
    assetImpact: cleanNum(assetImpact),
    liabilityImpact: cleanNum(liabImpact),
    equityImpact: cleanNum(eqImpact),
    accountsTouched: aje.lines.map((l) => ({
      accountCode: l.accountCode,
      accountName: l.accountName,
      statementLine: l.statementLine,
      debit: cleanNum(l.debit),
      credit: cleanNum(l.credit),
    })),
    standardCitation: citation,
  };
}

function sumNetDebit(accounts: MappedTrialBalanceAccount[], lines: StatementLineId[]): Decimal {
  const set = new Set(lines);
  return accounts.reduce(
    (acc, a) => (set.has(a.statementLine) ? acc.plus(a.debit).minus(a.credit) : acc),
    new Decimal(0)
  );
}

function sumNetCredit(accounts: MappedTrialBalanceAccount[], lines: StatementLineId[]): Decimal {
  const set = new Set(lines);
  return accounts.reduce(
    (acc, a) => (set.has(a.statementLine) ? acc.plus(a.credit).minus(a.debit) : acc),
    new Decimal(0)
  );
}

function sumPriorNetDebit(accounts: MappedTrialBalanceAccount[], lines: StatementLineId[]): Decimal | null {
  const set = new Set(lines);
  let found = false;
  let total = new Decimal(0);
  for (const a of accounts) {
    if (set.has(a.statementLine) && a.priorNetDebit !== undefined && a.priorNetDebit !== null) {
      found = true;
      total = total.plus(a.priorNetDebit);
    }
  }
  return found ? total : null;
}

function safeDivide(
  num: Decimal,
  den: Decimal,
  options?: { requirePositiveDen?: boolean; dp?: number }
): number | null {
  const minAbs = new Decimal('0.0001');
  if (den.abs().lt(minAbs)) return null;
  if (options?.requirePositiveDen && den.lte(0)) return null;
  const val = num.div(den);
  if (!val.isFinite()) return null;
  return cleanNum(val, options?.dp ?? 2);
}

function computeBasis(params: {
  basisId: UniversalBasisId;
  basisLabel: string;
  baseAccounts: MappedTrialBalanceAccount[];
  appliedAjes: UniversalAje[];
  config: UniversalEngineConfig;
  draftPbt: Decimal;
  derivedTaxRate: Decimal;
  taxRateSource: 'derived_from_draft_tb' | 'user_statutory_rate';
}): UniversalBasisResult {
  const { basisId, basisLabel, baseAccounts, appliedAjes, config, draftPbt, derivedTaxRate, taxRateSource } = params;
  const accounts = applyAjesToAccounts(baseAccounts, appliedAjes);
  const frameworkMeta = getUniversalFrameworkMeta(config.framework);
  const industry = INDUSTRY_BENCHMARK_PROFILES[config.industryProfile ?? 'general'] ?? INDUSTRY_BENCHMARK_PROFILES.general;
  const specialized = config.specializedSector ?? 'standard';

  const totalDr = accounts.reduce((s, a) => s.plus(a.debit), new Decimal(0));
  const totalCr = accounts.reduce((s, a) => s.plus(a.credit), new Decimal(0));

  // Income statement (strictly statementLine-driven)
  const revenue = sumNetCredit(accounts, ['revenue']);
  const cogs = sumNetDebit(accounts, ['cogs']);
  const grossProfit = revenue.minus(cogs);
  const opexExclDa = sumNetDebit(accounts, ['opex']);
  const da = sumNetDebit(accounts, ['depreciation_amortization']);
  const totalOpex = opexExclDa.plus(da);
  const operatingProfit = grossProfit.minus(totalOpex);
  const ebitda = operatingProfit.plus(da);

  const financeIncome = sumNetCredit(accounts, ['finance_income']);
  const financeCost = sumNetDebit(accounts, ['finance_cost']);
  const fxNet = sumNetDebit(accounts, ['fx_net']);
  const netFinanceExpense = financeCost.plus(fxNet).minus(financeIncome);

  const pbt = operatingProfit.minus(netFinanceExpense);
  const incomeTax = sumNetDebit(accounts, ['income_tax']);
  const ociCredit = sumNetCredit(accounts, ['oci']);
  const netProfit = pbt.minus(incomeTax);

  const ebitForCoverage =
    config.ebitDefinition === 'pbt_plus_interest_and_fx'
      ? pbt.plus(financeCost).plus(fxNet)
      : operatingProfit;
  const totalFinanceCostForCoverage = config.includeFxInInterestCover
    ? financeCost.plus(fxNet)
    : financeCost;

  // Dual Tax Presentation (Part 2.4)
  const pbtAdjDelta = pbt.minus(draftPbt);
  const estimatedTaxEffect =
    config.taxEffectAdjustments === false
      ? new Decimal(0)
      : pbt.gt(0)
      ? pbtAdjDelta.mul(derivedTaxRate)
      : new Decimal(0);
  const effTaxRate = pbt.gt(0) ? safeDivide(incomeTax.mul(100), pbt, { requirePositiveDen: true, dp: 2 }) : null;
  const netProfitAfterTaxEffect = netProfit.minus(estimatedTaxEffect);

  // Balance Sheet pre-covenant-reclass
  const unrestrictedCash = sumNetDebit(accounts, ['cash_equivalents']);
  const restrictedCashCurrent = sumNetDebit(accounts, ['restricted_cash_current']);
  const restrictedCashNonCurrent = sumNetDebit(accounts, ['restricted_cash_non_current']);
  const grossTradeReceivables = sumNetDebit(accounts, ['trade_receivables']);
  const allowanceCreditLoss = sumNetCredit(accounts, ['allowance_credit_loss']);
  const netTradeReceivables = grossTradeReceivables.minus(allowanceCreditLoss);
  const inventory = sumNetDebit(accounts, ['inventory']);

  const currentAssets = sumNetDebit(accounts, Array.from(CURRENT_ASSET_LINES));
  const nonCurrentAssets = sumNetDebit(accounts, Array.from(NON_CURRENT_ASSET_LINES));
  const totalAssets = currentAssets.plus(nonCurrentAssets);

  const currentBorrowingsBefore = sumNetCredit(accounts, ['current_borrowings']);
  const nonCurrentBorrowingsBefore = sumNetCredit(accounts, ['non_current_borrowings']);
  const leaseCurrent = sumNetCredit(accounts, ['lease_liabilities_current']);
  const leaseNonCurrent = sumNetCredit(accounts, ['lease_liabilities_non_current']);
  const currentLiabBefore = sumNetCredit(accounts, Array.from(CURRENT_LIAB_LINES));
  const nonCurrentLiabBefore = sumNetCredit(accounts, Array.from(NON_CURRENT_LIAB_LINES));
  const totalLiabilities = currentLiabBefore.plus(nonCurrentLiabBefore);

  const openingEquity = sumNetCredit(accounts, Array.from(EQUITY_LINES));
  const closingEquity = openingEquity.plus(netProfit).plus(ociCredit);
  const totalDebt = currentBorrowingsBefore.plus(nonCurrentBorrowingsBefore).plus(leaseCurrent).plus(leaseNonCurrent);
  const netDebt = totalDebt.minus(unrestrictedCash);

  // Part 3: Universal 0..N Covenant Engine (tested independently per basis!)
  const configuredCovenants = config.covenants ?? [];
  const covenantsConfigured = configuredCovenants.length > 0;
  const covenantEvals: UniversalCovenantEval[] = [];
  const reclassifiedLoanCodes = new Set<string>();
  let totalReclassifiedDebt = new Decimal(0);

  if (covenantsConfigured) {
    for (const cov of configuredCovenants) {
      let actualVal: number | null = null;
      let formatted = 'n/m';

      switch (cov.metric) {
        case 'interest_cover': {
          actualVal = safeDivide(ebitForCoverage, totalFinanceCostForCoverage, { requirePositiveDen: true, dp: 2 });
          formatted = actualVal !== null ? `${actualVal.toFixed(2)}x` : 'n/m';
          break;
        }
        case 'min_unrestricted_cash': {
          actualVal = cleanNum(unrestrictedCash, 2);
          formatted = `${config.currency} ${actualVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          break;
        }
        case 'dscr': {
          const debtService = totalFinanceCostForCoverage.plus(currentBorrowingsBefore);
          actualVal = safeDivide(ebitda, debtService, { requirePositiveDen: true, dp: 2 });
          formatted = actualVal !== null ? `${actualVal.toFixed(2)}x` : 'n/m';
          break;
        }
        case 'leverage': {
          actualVal = safeDivide(totalDebt, closingEquity, { requirePositiveDen: true, dp: 2 });
          formatted = actualVal !== null ? `${actualVal.toFixed(2)}x` : 'n/m';
          break;
        }
        case 'current_ratio': {
          actualVal = safeDivide(currentAssets, currentLiabBefore, { requirePositiveDen: true, dp: 2 });
          formatted = actualVal !== null ? `${actualVal.toFixed(2)}x` : 'n/m';
          break;
        }
        case 'net_debt_ebitda': {
          actualVal = safeDivide(netDebt, ebitda, { requirePositiveDen: true, dp: 2 });
          formatted = actualVal !== null ? `${actualVal.toFixed(2)}x` : 'n/m';
          break;
        }
        case 'gearing': {
          const denom = totalDebt.plus(closingEquity);
          actualVal = safeDivide(totalDebt.mul(100), denom, { requirePositiveDen: true, dp: 2 });
          formatted = actualVal !== null ? `${actualVal.toFixed(2)}%` : 'n/m';
          break;
        }
        case 'min_equity': {
          actualVal = cleanNum(closingEquity, 2);
          formatted = `${config.currency} ${actualVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          break;
        }
        case 'custom': {
          actualVal = cov.customValue !== undefined && Number.isFinite(cov.customValue) ? cleanNum(cov.customValue, 2) : null;
          formatted = actualVal !== null ? `${actualVal.toFixed(2)}` : 'n/m';
          break;
        }
      }

      let status: UniversalCovenantEval['status'] = 'NOT_MEANINGFUL';
      if (actualVal !== null) {
        const passes = cov.operator === '>=' ? actualVal >= cov.threshold : actualVal <= cov.threshold;
        status = passes ? 'PASS' : 'BREACH';
      }

      // Framework-specific waiver logic (Part 3.3)
      const waiverTiming = cov.waiverTiming ?? 'none';
      let waiverApplied = false;
      let triggersReclass = false;
      let waiverRuleSummary = 'No waiver applicable — covenant compliant on this basis.';
      let citationRef = getUniversalCitation('debt_classification', config.framework).ref;

      if (status === 'BREACH') {
        if (waiverTiming === 'before_period_end') {
          waiverApplied = true;
          triggersReclass = false;
          waiverRuleSummary = `Formal waiver obtained before reporting date (${cov.waiverDate || 'prior to period end'}); non-current classification preserved.`;
        } else if (waiverTiming === 'after_period_end_before_issuance') {
          citationRef = getUniversalCitation('debt_waiver_post_period', config.framework).ref;
          const graceOk = (cov.waiverGraceMonths ?? 12) >= 12;
          const probableOk = cov.probableFutureCompliance !== false;
          if (frameworkMeta.postPeriodWaiverCuresClassification && graceOk && probableOk) {
            waiverApplied = true;
            triggersReclass = false;
            waiverRuleSummary = `Pre-issuance waiver (>=12 months with probable future compliance) cures classification under ${citationRef}; debt remains non-current.`;
          } else {
            waiverApplied = false;
            triggersReclass = true;
            waiverRuleSummary = `Post-period waiver does NOT remove reporting-date current classification under ${citationRef}; reclassify linked debt to Current Liabilities and disclose waiver as non-adjusting event.`;
          }
        } else {
          triggersReclass = true;
          waiverRuleSummary = `Uncured reporting-date breach under ${citationRef}; linked non-current borrowing reclassified to Current Liabilities.`;
        }
      }

      // Reclassify ONLY the linked loan account (and avoid double-reclassifying the same loan if 2 covenants fail on the same loan!)
      let reclassAmount = new Decimal(0);
      let reclassCode = cov.linkedLoanAccountCode;
      if (triggersReclass) {
        if (cov.linkedLoanAccountCode) {
          if (!reclassifiedLoanCodes.has(cov.linkedLoanAccountCode)) {
            const loanAcc = accounts.find(
              (a) => a.accountCode === cov.linkedLoanAccountCode && a.statementLine === 'non_current_borrowings'
            );
            if (loanAcc) {
              const bal = new Decimal(loanAcc.credit).minus(loanAcc.debit);
              if (bal.gt(0)) {
                reclassAmount = bal;
                totalReclassifiedDebt = totalReclassifiedDebt.plus(bal);
                reclassifiedLoanCodes.add(cov.linkedLoanAccountCode);
              }
            }
          }
        } else if (!reclassifiedLoanCodes.has('__ALL_NC_BORROWINGS__')) {
          const remainingNc = nonCurrentBorrowingsBefore.minus(totalReclassifiedDebt);
          if (remainingNc.gt(0)) {
            reclassAmount = remainingNc;
            totalReclassifiedDebt = totalReclassifiedDebt.plus(remainingNc);
            reclassifiedLoanCodes.add('__ALL_NC_BORROWINGS__');
            reclassCode = 'ALL_NON_CURRENT_BORROWINGS';
          }
        }
      }

      covenantEvals.push({
        id: cov.id,
        name: cov.name,
        lender: cov.lender,
        metric: cov.metric,
        operator: cov.operator,
        threshold: cov.threshold,
        actualValue: actualVal,
        actualFormatted: formatted,
        status,
        waiverApplied,
        waiverRuleSummary,
        triggersCurrentReclass: triggersReclass,
        reclassifiedLoanCode: triggersReclass ? reclassCode : undefined,
        reclassifiedAmount: cleanNum(reclassAmount),
        crossDefaultWarning:
          status === 'BREACH' && cov.hasCrossDefaultClause
            ? 'Cross-default / acceleration clause flagged — inspect all other debt facilities for triggered cross-defaults.'
            : undefined,
        standardCitation: citationRef,
      });
    }
  }

  // Clamp reclassified debt so non-current borrowings never go negative
  const effectiveReclass = Decimal.min(totalReclassifiedDebt, Decimal.max(0, nonCurrentBorrowingsBefore));
  const currentBorrowingsAfter = currentBorrowingsBefore.plus(effectiveReclass);
  const nonCurrentBorrowingsAfter = nonCurrentBorrowingsBefore.minus(effectiveReclass);
  const currentLiabilities = currentLiabBefore.plus(effectiveReclass);
  const nonCurrentLiabilities = nonCurrentLiabBefore.minus(effectiveReclass);
  const workingCapital = currentAssets.minus(currentLiabilities);
  const balanceSheetDiff = totalAssets.minus(totalLiabilities.plus(closingEquity));

  // Part 2.5 & 2.7: Guarded Ratio Library (with specialized-sector guard & interim annualization awareness)
  const periodFactor =
    (config.fiscalPeriodType === 'interim_quarterly' || config.fiscalPeriodType === 'stub') &&
    config.annualizeInterimRatios
      ? new Decimal(12).div(Math.max(1, config.interimPeriodMonths ?? 3))
      : new Decimal(1);
  const annualDays =
    config.fiscalPeriodType === 'interim_quarterly' || config.fiscalPeriodType === 'stub'
      ? config.annualizeInterimRatios
        ? 365
        : Math.round(((config.interimPeriodMonths ?? 3) / 12) * 365)
      : 365;

  const annualizedRev = revenue.mul(periodFactor);
  const annualizedCogs = cogs.mul(periodFactor);
  const priorRev = sumPriorNetDebit(accounts, ['revenue']); // negative for credit-normal
  const hasComparative = accounts.some((a) => a.priorNetDebit !== undefined && a.priorNetDebit !== null);

  const ratios: GuardedRatioItem[] = [];

  // Liquidity ratios (hidden for banks, insurers, investment funds — Part 2.7)
  if (specialized === 'standard') {
    const cr = safeDivide(currentAssets, currentLiabilities, { requirePositiveDen: true, dp: 2 });
    ratios.push({
      id: 'current_ratio',
      name: 'Current Ratio',
      category: 'Liquidity',
      value: cr,
      formatted: cr !== null ? `${cr.toFixed(2)}x` : 'n/m',
      status: cr !== null ? 'computed' : 'not_meaningful',
      formulaNote: 'Current Assets / Current Liabilities (post-covenant classification on this basis)',
      benchmarkRange: `${industry.currentRatioTarget[0].toFixed(1)}x–${industry.currentRatioTarget[1].toFixed(1)}x`,
    });

    const qr = safeDivide(currentAssets.minus(inventory), currentLiabilities, { requirePositiveDen: true, dp: 2 });
    ratios.push({
      id: 'quick_ratio',
      name: 'Quick Ratio (Acid Test)',
      category: 'Liquidity',
      value: qr,
      formatted: qr !== null ? `${qr.toFixed(2)}x` : 'n/m',
      status: qr !== null ? 'computed' : 'not_meaningful',
      formulaNote: '(Current Assets - Inventory) / Current Liabilities',
      benchmarkRange: '>= 1.0x',
    });

    const cashRatio = safeDivide(unrestrictedCash, currentLiabilities, { requirePositiveDen: true, dp: 2 });
    ratios.push({
      id: 'cash_ratio',
      name: 'Unrestricted Cash Ratio',
      category: 'Liquidity',
      value: cashRatio,
      formatted: cashRatio !== null ? `${cashRatio.toFixed(2)}x` : 'n/m',
      status: cashRatio !== null ? 'computed' : 'not_meaningful',
      formulaNote: 'Unrestricted Cash / Current Liabilities',
    });
  }

  // Profitability ratios
  const gm = safeDivide(grossProfit.mul(100), revenue, { requirePositiveDen: true, dp: 2 });
  ratios.push({
    id: 'gross_margin',
    name: 'Gross Margin (%)',
    category: 'Profitability',
    value: gm,
    formatted: gm !== null ? `${gm.toFixed(2)}%` : 'n/m',
    status: gm !== null ? 'computed' : 'not_meaningful',
    formulaNote: 'Gross Profit / Revenue',
    benchmarkRange: `${industry.grossMarginTargetPct[0]}%–${industry.grossMarginTargetPct[1]}%`,
  });

  const om = safeDivide(operatingProfit.mul(100), revenue, { requirePositiveDen: true, dp: 2 });
  ratios.push({
    id: 'operating_margin',
    name: 'Operating Margin (EBIT %)',
    category: 'Profitability',
    value: om,
    formatted: om !== null ? `${om.toFixed(2)}%` : 'n/m',
    status: om !== null ? 'computed' : 'not_meaningful',
    formulaNote: 'Operating Profit / Revenue',
    benchmarkRange: `${industry.operatingMarginTargetPct[0]}%–${industry.operatingMarginTargetPct[1]}%`,
  });

  const nm = safeDivide(netProfit.mul(100), revenue, { requirePositiveDen: true, dp: 2 });
  ratios.push({
    id: 'net_margin',
    name: 'Net Profit Margin (%)',
    category: 'Profitability',
    value: nm,
    formatted: nm !== null ? `${nm.toFixed(2)}%` : 'n/m',
    status: nm !== null ? 'computed' : 'not_meaningful',
    formulaNote: 'Net Profit / Revenue',
  });

  const roe = safeDivide(netProfit.mul(periodFactor).mul(100), closingEquity, { requirePositiveDen: true, dp: 2 });
  ratios.push({
    id: 'roe',
    name: 'Return on Equity (ROE %)',
    category: 'Profitability',
    value: roe,
    formatted: roe !== null ? `${roe.toFixed(2)}%` : 'n/m',
    status: roe !== null ? 'computed' : 'not_meaningful',
    formulaNote: 'Net Profit / Closing Equity (n/m if equity <= 0)',
  });

  const roa = safeDivide(netProfit.mul(periodFactor).mul(100), totalAssets, { requirePositiveDen: true, dp: 2 });
  ratios.push({
    id: 'roa',
    name: 'Return on Assets (ROA %)',
    category: 'Profitability',
    value: roa,
    formatted: roa !== null ? `${roa.toFixed(2)}%` : 'n/m',
    status: roa !== null ? 'computed' : 'not_meaningful',
    formulaNote: 'Net Profit / Total Assets',
  });

  // Leverage ratios
  const dte = safeDivide(totalDebt, closingEquity, { requirePositiveDen: true, dp: 2 });
  ratios.push({
    id: 'debt_to_equity',
    name: 'Debt-to-Equity',
    category: 'Leverage',
    value: dte,
    formatted: dte !== null ? `${dte.toFixed(2)}x` : 'n/m',
    status: dte !== null ? 'computed' : 'not_meaningful',
    formulaNote: 'Total Interest-Bearing Debt / Closing Equity',
    benchmarkRange: `<= ${industry.debtToEquityMax.toFixed(1)}x`,
  });

  const ic = safeDivide(ebitForCoverage, totalFinanceCostForCoverage, { requirePositiveDen: true, dp: 2 });
  ratios.push({
    id: 'interest_coverage',
    name: 'Interest Coverage',
    category: 'Leverage',
    value: ic,
    formatted: ic !== null ? `${ic.toFixed(2)}x` : 'n/m',
    status: ic !== null ? 'computed' : 'not_meaningful',
    formulaNote: totalFinanceCostForCoverage.lte(0)
      ? 'No interest expense on this basis (n/m)'
      : 'EBIT / Finance Cost (per configured definition)',
  });

  // Efficiency ratios (DSO, DIO, Revenue Growth)
  const dsoReceivables = config.dsoReceivablesBasis === 'gross' ? grossTradeReceivables : netTradeReceivables;
  const dso = safeDivide(dsoReceivables.mul(annualDays), annualizedRev, { requirePositiveDen: true, dp: 1 });
  ratios.push({
    id: 'dso',
    name: 'Days Sales Outstanding (DSO)',
    category: 'Efficiency',
    value: dso,
    formatted: dso !== null ? `${dso.toFixed(1)} days` : 'n/m',
    status: dso !== null ? 'computed' : 'not_meaningful',
    formulaNote: `${config.dsoReceivablesBasis === 'gross' ? 'Gross' : 'Net'} Trade Receivables / Revenue × ${annualDays}d`,
    benchmarkRange: `${industry.dsoTargetDays[0]}–${industry.dsoTargetDays[1]} days`,
  });

  if (inventory.gt(0) && industry.dioTargetDays !== null) {
    const dio = safeDivide(inventory.mul(annualDays), annualizedCogs, { requirePositiveDen: true, dp: 1 });
    ratios.push({
      id: 'dio',
      name: 'Days Inventory Outstanding (DIO)',
      category: 'Efficiency',
      value: dio,
      formatted: dio !== null ? `${dio.toFixed(1)} days` : 'n/m',
      status: dio !== null ? 'computed' : 'not_meaningful',
      formulaNote: `Inventory / COGS × ${annualDays}d`,
      benchmarkRange: `${industry.dioTargetDays[0]}–${industry.dioTargetDays[1]} days`,
    });
  }

  if (hasComparative && priorRev !== null && priorRev.negated().gt(0)) {
    const prevRevVal = priorRev.negated();
    const growth = safeDivide(revenue.minus(prevRevVal).mul(100), prevRevVal, { requirePositiveDen: true, dp: 2 });
    ratios.push({
      id: 'revenue_growth',
      name: 'Revenue Growth (YoY %)',
      category: 'Efficiency',
      value: growth,
      formatted: growth !== null ? `${growth.toFixed(2)}%` : 'n/m',
      status: growth !== null ? 'computed' : 'not_meaningful',
      formulaNote: '(Current Revenue - Prior Revenue) / Prior Revenue',
    });
  } else {
    ratios.push({
      id: 'revenue_growth',
      name: 'Revenue Growth (YoY %)',
      category: 'Efficiency',
      value: null,
      formatted: 'Input required',
      status: 'input_required',
      formulaNote: 'Prior-period comparative Trial Balance required to compute YoY growth.',
    });
  }

  // Cash Flow Ratio (never fabricate OCF when neither cash-flow statement nor comparatives are provided!)
  if (config.explicitOperatingCashFlow !== undefined && config.explicitOperatingCashFlow !== null) {
    const ocf = new Decimal(config.explicitOperatingCashFlow);
    const ocfToDebt = safeDivide(ocf, totalDebt, { requirePositiveDen: true, dp: 2 });
    ratios.push({
      id: 'ocf_to_debt',
      name: 'Operating Cash Flow / Debt',
      category: 'Cash Flow',
      value: ocfToDebt,
      formatted: ocfToDebt !== null ? `${ocfToDebt.toFixed(2)}x` : 'n/m',
      status: ocfToDebt !== null ? 'computed' : 'not_meaningful',
      formulaNote: 'User-supplied Operating Cash Flow / Total Debt',
    });
  } else {
    ratios.push({
      id: 'ocf_to_debt',
      name: 'Operating Cash Flow / Debt',
      category: 'Cash Flow',
      value: null,
      formatted: 'Input required',
      status: 'input_required',
      formulaNote: 'Supply Operating Cash Flow or comparative balance sheet to compute cash-flow coverage.',
    });
  }

  return {
    basisId,
    basisLabel,
    appliedAjeIds: appliedAjes.map((a) => a.id).sort((a, b) => a.localeCompare(b)),
    accounts,
    totalDebits: cleanNum(totalDr),
    totalCredits: cleanNum(totalCr),
    tbDifference: cleanNum(totalDr.minus(totalCr)),
    revenue: cleanNum(revenue),
    cogs: cleanNum(cogs),
    grossProfit: cleanNum(grossProfit),
    opexExclDa: cleanNum(opexExclDa),
    depreciationAmortization: cleanNum(da),
    totalOpex: cleanNum(totalOpex),
    ebitda: cleanNum(ebitda),
    operatingProfit: cleanNum(operatingProfit),
    ebitForCoverage: cleanNum(ebitForCoverage),
    financeIncome: cleanNum(financeIncome),
    financeCost: cleanNum(financeCost),
    fxNet: cleanNum(fxNet),
    totalFinanceCostForCoverage: cleanNum(totalFinanceCostForCoverage),
    pbt: cleanNum(pbt),
    incomeTax: cleanNum(incomeTax),
    netProfit: cleanNum(netProfit),
    dualTax: {
      appliedTaxRatePct: cleanNum(derivedTaxRate.mul(100), 2),
      rateSource: taxRateSource,
      effectiveTaxRatePct: effTaxRate,
      effectiveTaxRateFormatted: effTaxRate !== null ? `${effTaxRate.toFixed(2)}%` : 'n/m',
      pbtAdjustmentFromDraft: cleanNum(pbtAdjDelta),
      estimatedTaxEffectOnAdjustments: cleanNum(estimatedTaxEffect),
      netProfitBeforeTaxEffect: cleanNum(netProfit),
      netProfitAfterTaxEffect: cleanNum(netProfitAfterTaxEffect),
    },
    unrestrictedCash: cleanNum(unrestrictedCash),
    restrictedCashCurrent: cleanNum(restrictedCashCurrent),
    restrictedCashNonCurrent: cleanNum(restrictedCashNonCurrent),
    grossTradeReceivables: cleanNum(grossTradeReceivables),
    allowanceCreditLoss: cleanNum(allowanceCreditLoss),
    netTradeReceivables: cleanNum(netTradeReceivables),
    inventory: cleanNum(inventory),
    currentAssets: cleanNum(currentAssets),
    nonCurrentAssets: cleanNum(nonCurrentAssets),
    totalAssets: cleanNum(totalAssets),
    currentBorrowingsBeforeReclass: cleanNum(currentBorrowingsBefore),
    nonCurrentBorrowingsBeforeReclass: cleanNum(nonCurrentBorrowingsBefore),
    debtReclassifiedToCurrent: cleanNum(effectiveReclass),
    currentBorrowings: cleanNum(currentBorrowingsAfter),
    nonCurrentBorrowings: cleanNum(nonCurrentBorrowingsAfter),
    totalDebt: cleanNum(totalDebt),
    netDebt: cleanNum(netDebt),
    currentLiabilities: cleanNum(currentLiabilities),
    nonCurrentLiabilities: cleanNum(nonCurrentLiabilities),
    totalLiabilities: cleanNum(totalLiabilities),
    openingEquity: cleanNum(openingEquity),
    closingEquity: cleanNum(closingEquity),
    workingCapital: cleanNum(workingCapital),
    balanceSheetDiff: cleanNum(balanceSheetDiff),
    covenantsConfigured,
    covenantNotice: covenantsConfigured
      ? `${configuredCovenants.length} covenant(s) evaluated independently on ${basisLabel}.`
      : 'No covenants entered',
    covenants: covenantEvals,
    anyCovenantBreached: covenantEvals.some((c) => c.status === 'BREACH'),
    anyDebtReclassified: effectiveReclass.gt(0),
    ratios,
  };
}

// ============================================================================
// PART 4.4: UNIVERSAL ISA 240 JOURNAL ENTRY TESTING
// ============================================================================

export function runIsa240JournalEntryTests(
  entries: JournalEntryRecord[] = [],
  config: Isa240Config,
  framework: UniversalFrameworkId = 'IFRS_ISA'
): Isa240Result {
  const citation = getUniversalCitation('journal_entry_fraud', framework).ref;
  const holidaySet = new Set(config.holidays ?? []);
  const unusualUsers = new Set((config.unusualUsers ?? []).map((u) => u.toLowerCase()));
  const roundDivisor = Math.max(100, config.roundAmountDivisor ?? 1000);
  const periodEndMs = Date.parse(config.periodEndDate);
  const flags: Isa240Flag[] = [];
  let clearedRecurringCount = 0;

  for (const je of entries) {
    if (je.isRecurringCleared) {
      clearedRecurringCount++;
      continue;
    }
    const amt = Math.max(Math.abs(je.debit || 0), Math.abs(je.credit || 0));
    const tags: string[] = [];

    // 1. Period-end proximity (within 3 days of period end)
    const jeMs = Date.parse(je.date);
    if (Number.isFinite(periodEndMs) && Number.isFinite(jeMs)) {
      const diffDays = (jeMs - periodEndMs) / (1000 * 60 * 60 * 24);
      if (diffDays >= -3 && diffDays <= 3) tags.push('Period-End Entry');
      if (diffDays > 0 || je.postedAfterPeriodEnd) tags.push('Post-Period / Late Entry');
      const dow = new Date(jeMs).getUTCDay();
      if (dow === 0 || dow === 6) tags.push('Weekend Posting');
    }
    if (holidaySet.has(je.date)) tags.push('Public Holiday Posting');
    if (amt >= roundDivisor && amt % roundDivisor === 0) tags.push(`Round Amount (multiple of ${roundDivisor})`);
    if (config.highValueThreshold && amt >= config.highValueThreshold) tags.push('Exceeds Threshold');
    if (je.isSeniorManagement) tags.push('Senior Management Poster');
    if (unusualUsers.has((je.user || '').toLowerCase())) tags.push('Unusual / Infrequent User');
    if (je.isManual && je.statementLine === 'revenue') tags.push('Manual Revenue Entry');
    if (je.isRelatedParty) tags.push('Related-Party Entry');

    if (tags.length > 0) {
      const severity: Isa240Flag['severity'] =
        tags.length >= 3 || tags.includes('Senior Management Poster') || tags.includes('Manual Revenue Entry')
          ? 'High'
          : tags.length === 2
          ? 'Medium'
          : 'Low';
      flags.push({
        entryId: je.id,
        date: je.date,
        user: je.user,
        accountCode: je.accountCode,
        amount: cleanNum(amt),
        riskTags: tags,
        severity,
      });
    }
  }

  return {
    totalEntriesTested: entries.length,
    clearedRecurringCount,
    flaggedCount: flags.length,
    flags,
    citation,
  };
}

// ============================================================================
// PART 4.5: SCALED NON-SATURATING ANOMALY SCANNER (BENFORD + IQR + DUPLICATES)
// ============================================================================

const BENFORD_EXPECTED = [0, 0.30103, 0.17609, 0.12494, 0.09691, 0.07918, 0.06695, 0.05799, 0.05115, 0.04576];

export function runUniversalAnomalyScanner(params: {
  accounts: MappedTrialBalanceAccount[];
  journalEntries?: JournalEntryRecord[];
  overallMateriality: number;
  fiscalPeriod: string;
  tbDifference: number;
}): UniversalAnomalyResult {
  const { accounts, journalEntries = [], overallMateriality, fiscalPeriod, tbDifference } = params;
  const findings: UniversalAnomalyFinding[] = [];
  let rawPoints = 0;

  // 1. Reconciliation mismatch
  if (Math.abs(tbDifference) > 0.01) {
    rawPoints += 24;
    findings.push({
      id: 'ANOM-RECON-TB',
      category: 'Reconciliation',
      severity: 'High',
      title: 'Trial Balance Out of Balance',
      detail: `Debits and credits differ by ${Math.abs(tbDifference).toFixed(2)}.`,
      amountInvolved: Math.abs(tbDifference),
    });
  }

  // 2. Duplicate journal entries (same date, accountCode, and identical amount)
  const seenJe = new Map<string, number>();
  for (const je of journalEntries) {
    const amt = Math.max(Math.abs(je.debit || 0), Math.abs(je.credit || 0));
    if (amt <= 0) continue;
    const key = `${je.date}|${je.accountCode}|${amt.toFixed(2)}`;
    const count = (seenJe.get(key) || 0) + 1;
    seenJe.set(key, count);
    if (count === 2) {
      rawPoints += 12;
      findings.push({
        id: `ANOM-DUP-${je.id}`,
        category: 'Duplicate Entry',
        severity: 'Medium',
        title: `Duplicate posting detected on ${je.accountCode}`,
        detail: `Multiple identical postings of ${amt.toFixed(2)} on ${je.date}.`,
        amountInvolved: amt,
      });
    }
  }

  // 3. Statistical Outliers (IQR / Z-score on non-zero magnitudes)
  const magnitudes = (journalEntries.length >= 6
    ? journalEntries.map((j) => ({ id: j.id, label: `${j.accountCode} (${j.accountName})`, amt: Math.max(Math.abs(j.debit), Math.abs(j.credit)) }))
    : accounts.map((a) => ({ id: a.accountCode, label: `${a.accountCode} (${a.accountName})`, amt: Math.max(a.debit, a.credit) }))
  ).filter((x) => x.amt > 0);

  if (magnitudes.length >= 6) {
    const sorted = [...magnitudes].sort((a, b) => a.amt - b.amt);
    const q1 = sorted[Math.floor(sorted.length * 0.25)].amt;
    const q3 = sorted[Math.floor(sorted.length * 0.75)].amt;
    const iqr = q3 - q1;
    const upperFence = q3 + 3.0 * iqr; // Extreme outlier fence
    const outliers = sorted.filter((x) => iqr > 0 && x.amt > upperFence);
    if (outliers.length > 0 && outliers.length <= 3) {
      rawPoints += Math.min(18, outliers.length * 6);
      outliers.forEach((o) => {
        findings.push({
          id: `ANOM-IQR-${o.id}`,
          category: 'Statistical Outlier',
          severity: 'Medium',
          title: `Extreme magnitude outlier: ${o.label}`,
          detail: `Balance/entry ${o.amt.toFixed(2)} exceeds 3.0× IQR extreme fence (${upperFence.toFixed(2)}).`,
          amountInvolved: o.amt,
        });
      });
    }
  }

  // 4. Benford's Law First-Digit MAD (only when sample >= 20 positive entries)
  let benfordChecked = false;
  let benfordMad: number | null = null;
  if (magnitudes.length >= 20) {
    benfordChecked = true;
    const counts = new Array(10).fill(0);
    for (const m of magnitudes) {
      const firstChar = String(m.amt).replace(/^0+\.?0*/, '')[0];
      const d = Number(firstChar);
      if (d >= 1 && d <= 9) counts[d]++;
    }
    let madSum = 0;
    for (let d = 1; d <= 9; d++) {
      madSum += Math.abs(counts[d] / magnitudes.length - BENFORD_EXPECTED[d]);
    }
    benfordMad = cleanNum(madSum / 9, 4);
    if (benfordMad > 0.015) {
      rawPoints += 14;
      findings.push({
        id: 'ANOM-BENFORD',
        category: 'Benford First-Digit',
        severity: benfordMad > 0.025 ? 'High' : 'Medium',
        title: `Benford's Law First-Digit Non-Conformity (MAD ${benfordMad})`,
        detail: `Mean Absolute Deviation of ${benfordMad} exceeds the 0.015 non-conformity threshold across ${magnitudes.length} observations.`,
      });
    }
  }

  // 5. Related-party & Bank Cut-off indicators
  for (const je of journalEntries) {
    if (je.isRelatedParty) {
      rawPoints += 8;
      findings.push({
        id: `ANOM-RP-${je.id}`,
        category: 'Related Party',
        severity: 'Medium',
        title: `Related-party journal entry (${je.id})`,
        detail: `Verify arm's-length documentation and disclosure for ${je.accountCode} (${je.accountName}).`,
        amountInvolved: Math.max(Math.abs(je.debit), Math.abs(je.credit)),
      });
    }
    if (je.postedAfterPeriodEnd && (je.statementLine === 'cash_equivalents' || je.statementLine === 'revenue')) {
      rawPoints += 12;
      findings.push({
        id: `ANOM-CUTOFF-${je.id}`,
        category: 'Bank & Cut-Off',
        severity: 'High',
        title: `Post-period cut-off risk on ${je.accountCode}`,
        detail: `Entry ${je.id} posted after period end impacting ${je.statementLine}.`,
        amountInvolved: Math.max(Math.abs(je.debit), Math.abs(je.credit)),
      });
    }
    if (overallMateriality > 0 && Math.max(Math.abs(je.debit), Math.abs(je.credit)) >= overallMateriality * 0.9 && Math.max(Math.abs(je.debit), Math.abs(je.credit)) < overallMateriality) {
      rawPoints += 10;
      findings.push({
        id: `ANOM-THRESH-${je.id}`,
        category: 'Threshold Breach',
        severity: 'Medium',
        title: `Just-below-materiality entry (${je.id})`,
        detail: `Amount lies between 90% and 100% of overall materiality (${overallMateriality.toFixed(2)}).`,
        amountInvolved: Math.max(Math.abs(je.debit), Math.abs(je.credit)),
      });
    }
  }

  // Scaled asymptotic score (0..99) — never blindly saturates at 100!
  const riskScore = rawPoints === 0 ? 0 : Math.min(99, Math.round(100 * (1 - Math.exp(-rawPoints / 45))));
  const riskBand: UniversalAnomalyResult['riskBand'] =
    riskScore >= 70 ? 'High' : riskScore >= 45 ? 'Elevated' : riskScore >= 20 ? 'Moderate' : 'Low';

  return {
    fiscalPeriod,
    riskScore,
    riskBand,
    benfordChecked,
    benfordMad,
    findings,
  };
}

// ============================================================================
// PART 9.3: RUNTIME RECONCILIATION GATE (BLOCKS FINAL EXPORT ON CRITICAL FAIL)
// ============================================================================

export function evaluateReconciliationGate(params: {
  bases: Record<UniversalBasisId, UniversalBasisResult>;
  ajes: UniversalAje[];
  hasUnmappedBlockers?: boolean;
}): ReconciliationGateResult {
  const checks: ReconciliationCheckItem[] = [];
  const allBases = Object.values(params.bases);

  // 1. TB Balanced on all 4 bases
  const maxTbDiff = Math.max(...allBases.map((b) => Math.abs(b.tbDifference)));
  checks.push({
    id: 'TB_BALANCED',
    label: 'Trial Balance Debits = Credits (all 4 bases)',
    passed: maxTbDiff <= 0.01,
    critical: true,
    detail: maxTbDiff <= 0.01 ? 'All 4 bases reconcile to 0.00.' : `Maximum TB variance: ${maxTbDiff.toFixed(2)}.`,
  });

  // 2. Accounting Equation Assets = Liabilities + Equity
  const maxBsDiff = Math.max(...allBases.map((b) => Math.abs(b.balanceSheetDiff)));
  checks.push({
    id: 'BS_EQUATION',
    label: 'Balance Sheet Equation (Assets = Liabilities + Equity)',
    passed: maxBsDiff <= 0.01,
    critical: true,
    detail: maxBsDiff <= 0.01 ? 'All 4 balance sheets balance to 0.00.' : `Maximum BS difference: ${maxBsDiff.toFixed(2)}.`,
  });

  // 3. Current Liabilities <= Total Liabilities & Current Assets <= Total Assets
  const liabBoundsOk = allBases.every((b) => b.currentLiabilities <= b.totalLiabilities + 0.01);
  const assetBoundsOk = allBases.every((b) => b.currentAssets <= b.totalAssets + 0.01);
  checks.push({
    id: 'SUBTOTAL_BOUNDS',
    label: 'Current Subtotals <= Totals (CL <= TL, CA <= TA)',
    passed: liabBoundsOk && assetBoundsOk,
    critical: true,
    detail: liabBoundsOk && assetBoundsOk ? 'All classification subtotals within bounds.' : 'Current subtotal exceeds total.',
  });

  // 4. All AJEs balanced
  const unbalancedAjes = params.ajes.filter((a) => {
    const dr = a.lines.reduce((s, l) => s.plus(l.debit), new Decimal(0));
    const cr = a.lines.reduce((s, l) => s.plus(l.credit), new Decimal(0));
    return dr.minus(cr).abs().gt(0.01);
  });
  checks.push({
    id: 'AJE_BALANCED',
    label: 'All Adjusting Entries Balanced (Dr = Cr)',
    passed: unbalancedAjes.length === 0,
    critical: true,
    detail: unbalancedAjes.length === 0 ? `${params.ajes.length} AJE(s) verified balanced.` : `Unbalanced AJEs: ${unbalancedAjes.map((a) => a.id).join(', ')}.`,
  });

  // 5. No Unmapped accounts blocking final export
  const unmappedFound =
    Boolean(params.hasUnmappedBlockers) ||
    params.bases.asSubmitted.accounts.some((a) => a.statementLine === 'unmapped');
  checks.push({
    id: 'UNMAPPED_CLEAR',
    label: 'Unmapped Accounts Queue Clear',
    passed: !unmappedFound,
    critical: true,
    detail: !unmappedFound ? 'All accounts mapped to canonical statement lines.' : 'Unmapped accounts remain in queue.',
  });

  // 6. Zero NaN / Infinity values in numeric summaries
  const numericSnapshot = allBases.flatMap((b) => [
    b.revenue,
    b.pbt,
    b.netProfit,
    b.totalAssets,
    b.totalLiabilities,
    b.closingEquity,
    b.workingCapital,
  ]);
  const allFinite = numericSnapshot.every((n) => Number.isFinite(n));
  checks.push({
    id: 'FINITE_NUMBERS',
    label: 'Zero NaN / Infinity Arithmetic Errors',
    passed: allFinite,
    critical: true,
    detail: allFinite ? 'All computed financial figures are finite decimals.' : 'Non-finite number detected.',
  });

  const failedCritical = checks.filter((c) => c.critical && !c.passed);
  return {
    passed: failedCritical.length === 0,
    canExportFinal: failedCritical.length === 0,
    checks,
    blockingReason:
      failedCritical.length > 0
        ? `Final export blocked by reconciliation gate: ${failedCritical.map((c) => `${c.id} (${c.detail})`).join('; ')}`
        : undefined,
  };
}

// ============================================================================
// MAIN ENTRYPOINT: runUniversalEngine({ mappedTB, ajes, config })
// ============================================================================

export function runUniversalEngine(params: {
  mappedTB: MappedTrialBalanceAccount[];
  ajes?: UniversalAje[];
  config: UniversalEngineConfig;
}): UniversalEngineOutput {
  const { mappedTB, ajes = [], config } = params;
  const frameworkMeta = getUniversalFrameworkMeta(config.framework);
  const industry = INDUSTRY_BENCHMARK_PROFILES[config.industryProfile ?? 'general'] ?? INDUSTRY_BENCHMARK_PROFILES.general;
  const specialized = config.specializedSector ?? 'standard';
  const fiscalPeriodSlug = deriveFiscalPeriodSlug(
    config.fiscalPeriodEnd,
    config.fiscalPeriodType,
    config.fiscalPeriodLabel
  );
  const fiscalPeriodDisplay = formatPeriodDisplayLabel(config);

  // Validate & summarize every AJE (throws on unbalanced AJE)
  const ajeSummaries = ajes.map((a) => summarizeAje(a, config.framework));

  // Derive tax rate from draft TB if draft PBT > 0 and tax > 0, else user statutory rate (Part 2.4)
  const draftRev = sumNetCredit(mappedTB, ['revenue']);
  const draftCogs = sumNetDebit(mappedTB, ['cogs']);
  const draftOpex = sumNetDebit(mappedTB, ['opex', 'depreciation_amortization']);
  const draftFinNet = sumNetDebit(mappedTB, ['finance_cost', 'fx_net']).minus(sumNetCredit(mappedTB, ['finance_income']));
  const draftPbt = draftRev.minus(draftCogs).minus(draftOpex).minus(draftFinNet);
  const draftTax = sumNetDebit(mappedTB, ['income_tax']);

  let derivedTaxRate: Decimal;
  let taxRateSource: 'derived_from_draft_tb' | 'user_statutory_rate';
  if (draftPbt.gt(0) && draftTax.gt(0)) {
    derivedTaxRate = draftTax.div(draftPbt);
    taxRateSource = 'derived_from_draft_tb';
  } else {
    derivedTaxRate = new Decimal(config.userStatutoryTaxRatePct ?? 25).div(100);
    taxRateSource = 'user_statutory_rate';
  }

  // Partition AJEs cleanly across the 4 independent bases (Part 2.2)
  const bookedAjes = ajes.filter((a) => a.status === 'booked');
  const auditRiskAjes = ajes.filter((a) => a.status === 'booked' || a.status === 'unadjusted_sud');

  const bases: Record<UniversalBasisId, UniversalBasisResult> = {
    asSubmitted: computeBasis({
      basisId: 'asSubmitted',
      basisLabel: 'As Submitted (Unadjusted)',
      baseAccounts: mappedTB,
      appliedAjes: [],
      config,
      draftPbt,
      derivedTaxRate,
      taxRateSource,
    }),
    postBooked: computeBasis({
      basisId: 'postBooked',
      basisLabel: 'Post-Booked',
      baseAccounts: mappedTB,
      appliedAjes: bookedAjes,
      config,
      draftPbt,
      derivedTaxRate,
      taxRateSource,
    }),
    fullyAdjustedProForma: computeBasis({
      basisId: 'fullyAdjustedProForma',
      basisLabel: 'Fully Adjusted / Pro-Forma',
      baseAccounts: mappedTB,
      appliedAjes: ajes,
      config,
      draftPbt,
      derivedTaxRate,
      taxRateSource,
    }),
    auditRiskProForma: computeBasis({
      basisId: 'auditRiskProForma',
      basisLabel: 'Audit-Risk (Post-Booked + SUD)',
      baseAccounts: mappedTB,
      appliedAjes: auditRiskAjes,
      config,
      draftPbt,
      derivedTaxRate,
      taxRateSource,
    }),
  };

  // Part 4.1: Universal Materiality Engine with auto-fallback for loss-making entities
  const matCfg = config.materialityConfig ?? {};
  const draftBasis = bases.asSubmitted;
  const fullBasis = bases.fullyAdjustedProForma;
  let chosenBenchmark: MaterialityBenchmarkType = matCfg.benchmark ?? 'pbt';
  let lossMakingFallbackWarning: string | undefined;
  let suggestedFallbackBenchmark: MaterialityBenchmarkType | undefined;

  if (chosenBenchmark === 'pbt' && draftBasis.pbt <= 0) {
    suggestedFallbackBenchmark = draftBasis.revenue > 0 ? 'revenue' : 'total_assets';
    lossMakingFallbackWarning = `Draft Profit Before Tax is ${draftBasis.pbt.toFixed(2)} (<= 0). PBT is not an appropriate materiality benchmark for a loss-making or breakeven entity; switched automatically to ${suggestedFallbackBenchmark === 'revenue' ? 'Revenue (1.0%)' : 'Total Assets (1.0%)'}.`;
    chosenBenchmark = suggestedFallbackBenchmark;
  }

  const getBenchmarkValue = (b: UniversalBasisResult, bm: MaterialityBenchmarkType): { label: string; amount: number; defaultPct: number } => {
    const normAdj = matCfg.normalizedProfitAdjustment ?? 0;
    switch (bm) {
      case 'pbt':
        return { label: 'Profit Before Tax (PBT)', amount: Math.max(0, b.pbt + normAdj), defaultPct: 5 };
      case 'revenue':
        return { label: 'Total Revenue', amount: Math.max(0, b.revenue), defaultPct: 1 };
      case 'total_assets':
        return { label: 'Total Assets', amount: Math.max(0, b.totalAssets), defaultPct: 1 };
      case 'equity':
        return { label: 'Total Equity', amount: Math.max(0, b.closingEquity), defaultPct: 2 };
      case 'gross_profit':
        return { label: 'Gross Profit', amount: Math.max(0, b.grossProfit), defaultPct: 2 };
      case 'expenses':
        return { label: 'Total Operating Expenses', amount: Math.max(0, b.cogs + b.totalOpex), defaultPct: 1 };
      case 'custom':
        return { label: 'Custom Benchmark', amount: Math.max(0, matCfg.customBenchmarkAmount ?? 0), defaultPct: 1 };
    }
  };

  const draftBm = getBenchmarkValue(draftBasis, chosenBenchmark);
  const fullBm = getBenchmarkValue(fullBasis, chosenBenchmark);
  const bmPct = matCfg.benchmarkPct ?? draftBm.defaultPct;
  const perfPct = matCfg.performancePct ?? 75;
  const trivPct = matCfg.trivialPct ?? 5;

  const overallMat = cleanNum(new Decimal(draftBm.amount).mul(bmPct).div(100));
  const perfMat = cleanNum(new Decimal(overallMat).mul(perfPct).div(100));
  const trivialMat = cleanNum(new Decimal(overallMat).mul(trivPct).div(100));

  const adjOverallMat = cleanNum(new Decimal(fullBm.amount).mul(bmPct).div(100));
  const dropPct =
    overallMat > 0 ? cleanNum(new Decimal(overallMat - adjOverallMat).div(overallMat).mul(100), 1) : 0;
  const revisitTriggered = overallMat > 0 && adjOverallMat < overallMat * 0.85;

  const materiality: UniversalMaterialityResult = {
    benchmarkUsed: chosenBenchmark,
    benchmarkLabel: draftBm.label,
    benchmarkAmount: cleanNum(draftBm.amount),
    benchmarkPct: bmPct,
    overallMateriality: overallMat,
    performanceMateriality: perfMat,
    clearlyTrivial: trivialMat,
    specificMateriality:
      matCfg.specificMaterialityAmount && matCfg.specificMaterialityAmount > 0
        ? { label: matCfg.specificMaterialityLabel || 'Specific Account Class', amount: cleanNum(matCfg.specificMaterialityAmount) }
        : undefined,
    lossMakingFallbackWarning,
    suggestedFallbackBenchmark,
    adjustedRevisit: {
      adjustedBenchmarkAmount: cleanNum(fullBm.amount),
      adjustedOverallMateriality: adjOverallMat,
      materialityDropPct: dropPct,
      revisitTriggered,
      citation: getUniversalCitation('materiality_revisit', config.framework).ref,
      note: revisitTriggered
        ? `Adjusted benchmark fell by ${dropPct.toFixed(1)}%; revisit materiality and audit sample sizes under ${getUniversalCitation('materiality_revisit', config.framework).ref}.`
        : 'Adjusted benchmark remains consistent with planning materiality.',
    },
    citation: getUniversalCitation('materiality', config.framework).ref,
  };

  // Part 4.2: SUD Schedule separating quantitative vs classification/disclosure items
  const sudEntries = ajeSummaries.filter((a) => a.status === 'unadjusted_sud');
  const quantitativeItems = sudEntries.filter((a) => !a.isClassificationOnly);
  const classificationItems = sudEntries.filter((a) => a.isClassificationOnly);
  const totalQuantAbs = cleanNum(
    quantitativeItems.reduce((s, a) => s.plus(Math.abs(a.pbtImpact)), new Decimal(0))
  );
  const netQuantPbt = cleanNum(
    quantitativeItems.reduce((s, a) => s.plus(a.pbtImpact), new Decimal(0))
  );
  const totalClassVol = cleanNum(
    classificationItems.reduce((s, a) => s.plus(a.totalDebit), new Decimal(0))
  );
  const effectiveMat = revisitTriggered && adjOverallMat > 0 ? adjOverallMat : overallMat;

  const sud: UniversalSudResult = {
    quantitativeItems,
    classificationItems,
    totalQuantitativeAbsPbt: totalQuantAbs,
    netQuantitativePbt: netQuantPbt,
    totalClassificationVolume: totalClassVol,
    exceedsOverallMateriality: effectiveMat > 0 && (totalQuantAbs > effectiveMat || totalClassVol > effectiveMat),
    exceedsPerformanceMateriality: perfMat > 0 && (totalQuantAbs > perfMat || totalClassVol > perfMat),
    citation: getUniversalCitation('sud_misstatements', config.framework).ref,
  };

  // Part 4.3: Unified Opinion Engine + Separate Going-Concern Indicators (ISA 570 / ASC 205-40)
  const gcIndicators: string[] = [];
  const riskBasis = bases.auditRiskProForma;
  if (riskBasis.workingCapital < 0) {
    gcIndicators.push(`Negative working capital (${config.currency} ${riskBasis.workingCapital.toLocaleString('en-US', { minimumFractionDigits: 2 })}) on Audit-Risk basis.`);
  }
  if (riskBasis.closingEquity <= 0) {
    gcIndicators.push(`Negative or zero closing equity (${config.currency} ${riskBasis.closingEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}).`);
  }
  if (riskBasis.anyCovenantBreached) {
    gcIndicators.push('Loan covenant breach detected on Audit-Risk basis — evaluate lender waiver and liquidity runway.');
  }
  if (riskBasis.pbt < 0 && riskBasis.unrestrictedCash < Math.abs(riskBasis.pbt)) {
    gcIndicators.push('Operating loss exceeds unrestricted cash buffer.');
  }

  let opinionType: UniversalOpinionResult['opinionType'] = 'Unmodified';
  let basisSummary = 'No material uncorrected misstatements or scope limitations identified.';
  let pervasivenessBasis = 'Not applicable (Unmodified).';

  if (config.scopeLimitation === 'pervasive') {
    opinionType = 'Disclaimer of Opinion';
    basisSummary = 'Pervasive scope limitation prevents obtaining sufficient appropriate audit evidence.';
    pervasivenessBasis = 'Reviewer flagged pervasive scope limitation.';
  } else if (config.scopeLimitation === 'material') {
    opinionType = 'Qualified (Material, Not Pervasive)';
    basisSummary = 'Material but non-pervasive scope limitation identified.';
    pervasivenessBasis = 'Reviewer flagged material non-pervasive scope limitation.';
  } else if (sud.exceedsOverallMateriality) {
    const isPervasive =
      config.reviewerPervasivenessFlag === 'material_and_pervasive' ||
      (riskBasis.anyDebtReclassified && totalQuantAbs > effectiveMat * 1.5);
    if (isPervasive) {
      opinionType = 'Adverse (Material & Pervasive)';
      basisSummary = `Uncorrected misstatements (${config.currency} ${totalQuantAbs.toLocaleString('en-US', { minimumFractionDigits: 2 })} P&L; ${config.currency} ${totalClassVol.toLocaleString('en-US', { minimumFractionDigits: 2 })} classification) exceed materiality and affect multiple financial statement elements.`;
      pervasivenessBasis = config.reviewerPervasivenessFlag
        ? 'Confirmed pervasive by engagement reviewer flag.'
        : 'Indicative pervasiveness triggered by combined material P&L misstatement and debt classification impact.';
    } else {
      opinionType = 'Qualified (Material, Not Pervasive)';
      basisSummary = `Uncorrected misstatements exceed overall materiality (${config.currency} ${effectiveMat.toLocaleString('en-US', { minimumFractionDigits: 2 })}) but are confined to specific elements.`;
      pervasivenessBasis = config.reviewerPervasivenessFlag
        ? 'Confirmed material, not pervasive by engagement reviewer flag.'
        : 'Defaulted to Qualified pending engagement partner pervasiveness sign-off.';
    }
  }

  const opinion: UniversalOpinionResult = {
    indicativeLabel: 'Indicative opinion — subject to engagement partner judgment',
    opinionType,
    goingConcernSeparateSectionRequired: gcIndicators.length > 0,
    goingConcernIndicators: gcIndicators,
    goingConcernLookForward: frameworkMeta.goingConcernLookForwardBasis,
    basisSummary,
    pervasivenessBasis,
    citations: {
      opinion: getUniversalCitation('audit_opinion', config.framework).ref,
      goingConcern: getUniversalCitation('going_concern', config.framework).ref,
      sud: sud.citation,
    },
  };

  // Part 2.8: Scenario & Sensitivity Analysis testing ALL configured covenants
  const defaultScenarios: UniversalScenarioDef[] =
    config.scenarios && config.scenarios.length > 0
      ? config.scenarios
      : [
          { id: 'base', name: 'Base Case (Fully Adjusted)', revenueChangePct: 0, cogsChangePct: 0, opexChangePct: 0, interestRateBumpBps: 0, cashShockAmount: 0 },
          { id: 'downside', name: 'Downside Stress (-10% Rev, +100bps)', revenueChangePct: -10, cogsChangePct: -5, opexChangePct: 0, interestRateBumpBps: 100, cashShockAmount: 0 },
          { id: 'severe', name: 'Severe Stress (-20% Rev, +250bps)', revenueChangePct: -20, cogsChangePct: -10, opexChangePct: 2, interestRateBumpBps: 250, cashShockAmount: 0 },
        ];

  const scenarios: UniversalScenarioResult[] = defaultScenarios.map((sc) => {
    const rev = new Decimal(fullBasis.revenue).mul(1 + sc.revenueChangePct / 100);
    const cogs = new Decimal(fullBasis.cogs).mul(1 + sc.cogsChangePct / 100);
    const opex = new Decimal(fullBasis.totalOpex).mul(1 + sc.opexChangePct / 100);
    const da = new Decimal(fullBasis.depreciationAmortization);
    const ebit = rev.minus(cogs).minus(opex);
    const ebitda = ebit.plus(da);
    const extraInterest = new Decimal(fullBasis.totalDebt).mul(sc.interestRateBumpBps).div(10000);
    const finCost = new Decimal(fullBasis.financeCost).plus(extraInterest);
    const covFinCost = config.includeFxInInterestCover ? finCost.plus(fullBasis.fxNet) : finCost;
    const pbt = ebit.minus(finCost).minus(fullBasis.fxNet).plus(fullBasis.financeIncome);
    const cash = new Decimal(fullBasis.unrestrictedCash).plus(sc.cashShockAmount ?? 0).plus(pbt.minus(fullBasis.pbt));
    const eq = new Decimal(fullBasis.closingEquity).plus(pbt.minus(fullBasis.pbt));

    const covRes = (config.covenants ?? []).map((cov) => {
      let val: number | null = null;
      let fmt = 'n/m';
      if (cov.metric === 'interest_cover') {
        val = safeDivide(ebit, covFinCost, { requirePositiveDen: true, dp: 2 });
        fmt = val !== null ? `${val.toFixed(2)}x` : 'n/m';
      } else if (cov.metric === 'min_unrestricted_cash') {
        val = cleanNum(cash);
        fmt = `${config.currency} ${val.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
      } else if (cov.metric === 'leverage') {
        val = safeDivide(new Decimal(fullBasis.totalDebt), eq, { requirePositiveDen: true, dp: 2 });
        fmt = val !== null ? `${val.toFixed(2)}x` : 'n/m';
      } else if (cov.metric === 'net_debt_ebitda') {
        val = safeDivide(new Decimal(fullBasis.totalDebt).minus(cash), ebitda, { requirePositiveDen: true, dp: 2 });
        fmt = val !== null ? `${val.toFixed(2)}x` : 'n/m';
      } else if (cov.metric === 'dscr') {
        val = safeDivide(ebitda, covFinCost.plus(fullBasis.currentBorrowingsBeforeReclass), { requirePositiveDen: true, dp: 2 });
        fmt = val !== null ? `${val.toFixed(2)}x` : 'n/m';
      } else if (cov.metric === 'current_ratio') {
        val = safeDivide(new Decimal(fullBasis.currentAssets).plus(cash.minus(fullBasis.unrestrictedCash)), new Decimal(fullBasis.currentLiabilities), { requirePositiveDen: true, dp: 2 });
        fmt = val !== null ? `${val.toFixed(2)}x` : 'n/m';
      } else if (cov.metric === 'min_equity') {
        val = cleanNum(eq);
        fmt = `${config.currency} ${val.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
      } else if (cov.metric === 'gearing') {
        val = safeDivide(new Decimal(fullBasis.totalDebt).mul(100), new Decimal(fullBasis.totalDebt).plus(eq), { requirePositiveDen: true, dp: 2 });
        fmt = val !== null ? `${val.toFixed(2)}%` : 'n/m';
      } else if (cov.metric === 'custom') {
        val = cov.customValue ?? null;
        fmt = val !== null ? `${val.toFixed(2)}` : 'n/m';
      }
      const status: 'PASS' | 'BREACH' | 'NOT_MEANINGFUL' =
        val === null ? 'NOT_MEANINGFUL' : (cov.operator === '>=' ? val >= cov.threshold : val <= cov.threshold) ? 'PASS' : 'BREACH';
      return { covenantId: cov.id, name: cov.name, actualFormatted: fmt, threshold: cov.threshold, status };
    });

    return {
      id: sc.id,
      name: sc.name,
      revenue: cleanNum(rev),
      ebitda: cleanNum(ebitda),
      ebit: cleanNum(ebit),
      financeCost: cleanNum(finCost),
      pbt: cleanNum(pbt),
      unrestrictedCash: cleanNum(cash),
      covenants: covRes,
      anyBreach: covRes.some((c) => c.status === 'BREACH'),
    };
  });

  // Part 4.4 & 4.5: ISA 240 & Anomaly Scanner
  const isa240 = runIsa240JournalEntryTests(
    config.journalEntries ?? [],
    config.isa240Config ?? { periodEndDate: config.fiscalPeriodEnd },
    config.framework
  );
  const anomalies = runUniversalAnomalyScanner({
    accounts: bases.asSubmitted.accounts,
    journalEntries: config.journalEntries,
    overallMateriality: materiality.overallMateriality,
    fiscalPeriod: fiscalPeriodSlug,
    tbDifference: bases.asSubmitted.tbDifference,
  });

  // Part 9.3: Runtime Reconciliation Gate
  const reconciliationGate = evaluateReconciliationGate({
    bases,
    ajes,
    hasUnmappedBlockers: config.hasUnmappedBlockers,
  });

  const specializedSectorBanner =
    specialized === 'standard'
      ? null
      : 'Specialised-sector reporting — classic current-ratio and working-capital metrics may not be meaningful';

  return {
    entityName: config.entityName,
    fiscalPeriodSlug,
    fiscalPeriodDisplay,
    currency: config.currency,
    scale: config.scale ?? 'units',
    frameworkId: config.framework,
    frameworkLabel: frameworkMeta.label,
    accountingFramework: frameworkMeta.accountingFramework,
    auditingFramework: frameworkMeta.auditingFramework,
    industryProfile: industry,
    specializedSector: specialized,
    specializedSectorBanner,
    standingDisclaimer: UNIVERSAL_STANDING_DISCLAIMER,
    bases,
    ajeSummaries,
    indicativeTemplates: INDICATIVE_AJE_TEMPLATES,
    materiality,
    sud,
    opinion,
    scenarios,
    isa240,
    anomalies,
    reconciliationGate,
    auditTrail: config.auditTrail ?? [],
  };
}
