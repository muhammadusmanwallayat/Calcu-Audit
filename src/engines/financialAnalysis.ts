import Decimal from 'decimal.js';
import { formatMoney, formatNumber } from './currency';
import {
  compileFinancialStatements,
  type AuditAdjustmentLine,
  type CompiledFinancialStatements,
  type TrialBalanceRow,
} from './audit';

export interface FinancialDatasetInput {
  entityName: string;
  periodLabel: string;
  priorPeriodLabel: string;
  currency: string;
  // Current Period P&L
  revenue: number;
  cogs: number;
  operatingExpenses: number;
  depreciationAmortization: number;
  interestExpense: number; // Strictly Gross Interest Expense (e.g. Acct 7010)
  fxAndOtherFinanceNet?: number; // Strictly Net FX Loss/(Gain) & Other Finance Costs (e.g. Acct 7050–7099)
  taxExpense: number;
  // Prior Period P&L (optional — 0 means not supplied if priorRevenue === 0)
  priorRevenue: number;
  priorCogs: number;
  priorOperatingExpenses: number;
  priorNetProfit: number;
  // Balance Sheet
  cashAndEquivalents: number; // Unrestricted Cash ONLY (Accts 1010–1029)
  restrictedCashNonCurrent?: number; // Restricted Cash Non-Current (Acct 1030 — excluded from Current Assets)
  accountsReceivable: number; // Net Trade Receivables (1110–1120)
  inventory: number; // Net Inventory (1210–1240)
  otherCurrentAssets: number; // Other Current Assets (1150, 1310)
  fixedAssets: number; // Non-Current Assets (PPE, Intangibles/R&D, excluding Restricted Cash stored separately)
  accountsPayable: number; // Trade Payables (2010)
  shortTermDebt: number; // Current Portion / Short-Term Borrowings (2150/24xx)
  otherCurrentLiabilities: number; // Accruals, Contract Liabilities, Current Tax, Current Provisions
  longTermDebt: number; // Non-Current Debt (2510–2599) before IAS 1.74 reclassification
  otherNonCurrentLiabilities?: number; // Deferred Tax Liabilities (2610) & non-debt non-current provisions
  debtInDefaultReclassified?: number; // Portion of Long-Term Debt reclassified to Current Liabilities under IAS 1.74
  totalEquity: number; // Actual Balance Sheet Total Equity (Share Capital + Reserves + Retained Earnings + Net Profit)
  // Cash Flow
  operatingCashFlow: number;
  capitalExpenditures: number;
  hasExplicitCashFlowData?: boolean;
  // Optional SaaS / Customer concentration metrics (NEVER synthesized)
  topCustomerRevenueSharePct?: number;
  hasCustomerConcentrationData?: boolean;
  monthlyChurnPct?: number;
  // Provenance & GL Audit Trail
  dataSource?: 'sample' | 'trial-balance' | 'manual' | 'uploaded-pack';
  glAccountRefs?: Record<string, string[]>;
}

export interface ComputedRatio {
  id: string;
  category: 'Profitability' | 'Liquidity' | 'Leverage' | 'Efficiency' | 'Cash Flow';
  name: string;
  value: number | null;
  formatted: string;
  benchmark: string;
  status: 'Healthy' | 'Watch' | 'Risk' | 'Insufficient Data';
  explanation: string;
  formulaNote?: string;
}

export interface FinancialRecommendation {
  id: string;
  problemIdentified: string;
  relevantFigures: string;
  whyItMatters: string;
  possibleCauses: string[];
  financialImpact: string;
  recommendedAction: string;
  expectedBenefit: string;
  priority: 'High' | 'Medium' | 'Low';
  confidenceAndLimitations: string;
  followUpMetric: string;
  evidenceCitations?: string[];
}

export interface FinancialAnalysisOutput {
  summary: {
    revenue: number;
    cogs: number;
    grossProfit: number;
    operatingExpenses: number;
    operatingProfit: number;
    ebitda: number;
    interestExpense: number;
    fxAndOtherFinanceNet: number;
    profitBeforeTax: number;
    taxExpense: number;
    netProfit: number;
    unrestrictedCash: number;
    restrictedCashNonCurrent: number;
    totalCurrentAssets: number;
    totalAssets: number;
    totalCurrentLiabilities: number;
    debtInDefaultReclassified: number;
    totalDebt: number;
    totalLiabilities: number;
    totalEquity: number;
    workingCapital: number;
    freeCashFlow: number;
    balanceSheetDifference: number;
    totalDebtToEquity: number | null;
    totalLiabilitiesToEquity: number | null;
  };
  ratios: ComputedRatio[];
  recommendations: FinancialRecommendation[];
  missingDataNotes: string[];
}

export interface ScenarioLevers {
  revenueChangePct: number;
  priceChangePct: number;
  cogsChangePct: number;
  opexChangePct: number;
  debtReductionAmount: number;
  dsoImprovementDays: number;
}

export interface ScenarioComparisonRow {
  metric: string;
  baseline: number;
  scenario: number;
  delta: number;
  deltaPct: number | null;
  isPercent?: boolean;
}

export interface StructuredAjeItem {
  id: string;
  title: string;
  standardRef: string;
  status: 'Booked' | 'Unbooked';
  revenueImpact: number; // signed: negative reduces revenue
  cogsImpact: number; // signed: positive increases COGS
  opexImpact: number; // signed: positive increases OpEx
  daImpact?: number;
  interestImpact?: number;
  fxImpact?: number;
  taxImpact?: number;
  pbtImpact: number; // signed: negative reduces PBT
  cashImpact?: number; // signed: negative reduces unrestricted cash directly
  unrecordedPayablesCashImpact?: number; // immediate payables cash claim affecting cash covenant
  arImpact?: number;
  inventoryImpact?: number;
  otherCurrentAssetsImpact?: number;
  restrictedCashImpact?: number;
  apImpact?: number;
  otherCurrentLiabImpact?: number;
  nonCurrentAssetsImpact?: number;
  reclassDebtToCurrent?: number;
  glAccounts: string[];
  rationale: string;
  adjustmentLines?: AuditAdjustmentLine[];
}

export interface LoanCovenantInput {
  minInterestCoverage?: number;
  minUnrestrictedCash?: number;
  maxDebtToEquity?: number;
  minCurrentRatio?: number;
  relatedPartyProhibition?: boolean;
  unauthorizedRelatedPartyLoanAmount?: number;
  unauthorizedRelatedPartyDescription?: string;
  unrecordedPayablesCashClaim?: number;
  /** Only deduct payables from unrestricted cash when the loan agreement explicitly requires it (defaults true ONLY if explicit unrecordedPayablesCashClaim was passed by caller; false for ordinary AP). */
  deductUnrecordedPayablesPerContract?: boolean;
  waiverObtainedAtReportingDate?: boolean;
  complianceTestedAfterReportingDate?: boolean;
  longTermDebtSubjectToCovenant?: number;
}

export interface CovenantTestResult {
  id: string;
  name: string;
  thresholdLabel: string;
  unadjustedValue: string;
  adjustedValue: string;
  status: 'Compliant' | 'Borderline' | 'Breach' | 'Event of Default';
  detail: string;
}

export interface CovenantEvaluationResult {
  tests: CovenantTestResult[];
  hasCovenantBreach: boolean;
  hasEventOfDefault: boolean;
  ias174DebtReclassifiedAmount: number;
  goingConcernWarning: boolean;
  overallMateriality: number;
  performanceMateriality: number;
  unadjustedMisstatementsTotal: number;
  sudToOverallMaterialityMultiple: number;
  exceedsPerformanceMateriality: boolean;
  exceedsOverallMateriality: boolean;
  opinionTrigger: 'Unmodified Opinion' | 'Qualified Opinion (ISA 705.07)' | 'Adverse Opinion (ISA 705.08)';
  summaryBanner: string;
}

export interface DualColumnComparisonRow {
  metric: string;
  glRange: string;
  unadjusted: number | null;
  bookedDelta: number | null;
  adjustedDraft: number | null;
  unbookedSudDelta: number | null;
  fullyAdjusted: number | null;
  format: 'money' | 'percent' | 'multiple' | 'days';
}

export interface DualColumnAuditAnalysis {
  unadjusted: FinancialDatasetInput;
  unadjustedAnalysis: FinancialAnalysisOutput;
  bookedDraft: FinancialDatasetInput;
  bookedDraftAnalysis: FinancialAnalysisOutput;
  unadjustedPlusSud: FinancialDatasetInput;
  unadjustedPlusSudAnalysis: FinancialAnalysisOutput;
  fullyAdjusted: FinancialDatasetInput;
  fullyAdjustedAnalysis: FinancialAnalysisOutput;
  bookedAjes: StructuredAjeItem[];
  unbookedAjes: StructuredAjeItem[];
  bookedPbtImpact: number;
  unbookedSudPbtImpact: number;
  totalPbtImpact: number;
  unrestrictedCashAfterUnrecordedPayables: number;
  comparisonTable: DualColumnComparisonRow[];
  covenantEvaluation: CovenantEvaluationResult;
}

export const SAMPLE_FINANCIAL_DATASET: FinancialDatasetInput = {
  entityName: 'Helvetia Precision Components AG',
  periodLabel: 'FY 2026',
  priorPeriodLabel: 'FY 2025',
  currency: 'USD',
  revenue: 4850000,
  cogs: 3180000,
  operatingExpenses: 1290000,
  depreciationAmortization: 185000,
  interestExpense: 142000,
  fxAndOtherFinanceNet: 0,
  taxExpense: 62000,
  priorRevenue: 4520000,
  priorCogs: 2712000,
  priorOperatingExpenses: 1120000,
  priorNetProfit: 410000,
  cashAndEquivalents: 310000,
  restrictedCashNonCurrent: 0,
  accountsReceivable: 1140000,
  inventory: 720000,
  otherCurrentAssets: 95000,
  fixedAssets: 2680000,
  accountsPayable: 690000,
  shortTermDebt: 860000,
  otherCurrentLiabilities: 410000,
  longTermDebt: 1640000,
  debtInDefaultReclassified: 0,
  totalEquity: 1345000,
  operatingCashFlow: 145000,
  capitalExpenditures: 260000,
  hasExplicitCashFlowData: true,
  topCustomerRevenueSharePct: undefined,
  hasCustomerConcentrationData: false,
  dataSource: 'sample',
};

export function createEmptyFinancialDataset(meta?: {
  entityName?: string;
  periodLabel?: string;
  priorPeriodLabel?: string;
  currency?: string;
  dataSource?: FinancialDatasetInput['dataSource'];
}): FinancialDatasetInput {
  return {
    entityName: meta?.entityName || 'Uploaded Entity',
    periodLabel: meta?.periodLabel || 'Current Period',
    priorPeriodLabel: meta?.priorPeriodLabel || 'Prior Period',
    currency: meta?.currency || 'USD',
    revenue: 0,
    cogs: 0,
    operatingExpenses: 0,
    depreciationAmortization: 0,
    interestExpense: 0,
    fxAndOtherFinanceNet: 0,
    taxExpense: 0,
    priorRevenue: 0,
    priorCogs: 0,
    priorOperatingExpenses: 0,
    priorNetProfit: 0,
    cashAndEquivalents: 0,
    restrictedCashNonCurrent: 0,
    accountsReceivable: 0,
    inventory: 0,
    otherCurrentAssets: 0,
    fixedAssets: 0,
    accountsPayable: 0,
    shortTermDebt: 0,
    otherCurrentLiabilities: 0,
    longTermDebt: 0,
    debtInDefaultReclassified: 0,
    totalEquity: 0,
    operatingCashFlow: 0,
    capitalExpenditures: 0,
    hasExplicitCashFlowData: false,
    topCustomerRevenueSharePct: undefined,
    hasCustomerConcentrationData: false,
    dataSource: meta?.dataSource || 'trial-balance',
  };
}

/**
 * Deterministically compiles a clean FinancialDatasetInput strictly from Trial Balance rows
 * using GL account-range roll-ups (4010-4099 Rev, 5010-5099 COGS, 6010-6399 OpEx, 7010 Interest,
 * 7050 FX, 8010 Tax, 1010-1020 Unrestricted Cash, 1030 Restricted Cash Non-Current).
 * NEVER spreads or inherits figures from SAMPLE_FINANCIAL_DATASET.
 */
export function buildFinancialDatasetFromTrialBalance(
  rows: TrialBalanceRow[],
  meta: {
    entityName: string;
    periodLabel: string;
    priorPeriodLabel?: string;
    currency: string;
    dataSource?: FinancialDatasetInput['dataSource'];
  },
  overrides?: {
    depreciationAmortization?: number;
    operatingCashFlow?: number;
    capitalExpenditures?: number;
    topCustomerRevenueSharePct?: number;
    hasCustomerConcentrationData?: boolean;
    reclassifyDebtToCurrent?: boolean;
  },
  precompiledFs?: CompiledFinancialStatements
): FinancialDatasetInput {
  const fs =
    precompiledFs ??
    compileFinancialStatements(rows, {
      reclassifyDebtToCurrent: overrides?.reclassifyDebtToCurrent,
    });

  const getBs = (lineItem: string) =>
    fs.statementOfFinancialPosition.find((l) => l.lineItem === lineItem)?.currentAmount ?? 0;
  const getBsPrior = (lineItem: string) =>
    fs.statementOfFinancialPosition.find((l) => l.lineItem === lineItem)?.priorAmount ?? 0;
  const getPlPrior = (lineItem: string) =>
    fs.statementOfProfitOrLoss.find((l) => l.lineItem === lineItem)?.priorAmount ?? 0;

  const cash = fs.unrestrictedCash;
  const restrictedCashNonCurrent = fs.restrictedCashNonCurrent;
  const ar = getBs('Trade Receivables');
  const inv = getBs('Inventory');
  const oca = getBs('Other Current Assets');
  const ppe = getBs('Property, Plant & Equipment');
  const intang = getBs('Intangible & R&D Assets');
  const fixedAssets = new Decimal(ppe).plus(intang).toDecimalPlaces(2).toNumber();

  const ap = getBs('Trade Payables');
  const stDebt = getBs('Short-Term Borrowings');
  const ocl = getBs('Other Current Liabilities');
  const ltDebt = getBs('Long-Term Debt');
  const otherNonCurrentLiab = getBs('Other Non-Current Liabilities');
  const debtReclass = fs.reclassifiedDebtToCurrent;

  const grossInterest = fs.grossInterestExpense;
  const fxAndOtherFinance = new Decimal(fs.netFinanceAndFxCosts)
    .minus(grossInterest)
    .toDecimalPlaces(2)
    .toNumber();

  const da =
    overrides?.depreciationAmortization !== undefined
      ? overrides.depreciationAmortization
      : fs.depreciationAndAmortization;

  // Indirect method Operating Cash Flow: Net Profit + Non-Cash D&A +/- ΔWC (only if prior WC exists)
  const priorAr = getBsPrior('Trade Receivables');
  const priorInv = getBsPrior('Inventory');
  const priorOca = getBsPrior('Other Current Assets');
  const priorAp = getBsPrior('Trade Payables');
  const priorOcl = getBsPrior('Other Current Liabilities');
  const hasPriorWc = Math.abs(priorAr) + Math.abs(priorInv) + Math.abs(priorAp) > 0;

  let computedOcf = new Decimal(fs.netProfit).plus(da);
  if (hasPriorWc) {
    const deltaAr = new Decimal(ar).minus(priorAr);
    const deltaInv = new Decimal(inv).minus(priorInv);
    const deltaOca = new Decimal(oca).minus(priorOca);
    const deltaAp = new Decimal(ap).minus(priorAp);
    const deltaOcl = new Decimal(ocl).minus(priorOcl);
    computedOcf = computedOcf.minus(deltaAr).minus(deltaInv).minus(deltaOca).plus(deltaAp).plus(deltaOcl);
  }

  const operatingCashFlow =
    overrides?.operatingCashFlow !== undefined
      ? overrides.operatingCashFlow
      : computedOcf.toDecimalPlaces(2).toNumber();

  const glAccountRefs: Record<string, string[]> = {};
  for (const line of [...fs.statementOfProfitOrLoss, ...fs.statementOfFinancialPosition]) {
    if (line.sourceAccounts.length > 0) {
      glAccountRefs[line.lineItem] = line.sourceAccounts;
    }
  }

  // Note: When reclassifyDebtToCurrent was already applied inside compileFinancialStatements,
  // stDebt already includes debtReclass and ltDebt was reduced by debtReclass.
  // Keep longTermDebt = original LT Debt and shortTermDebt = original ST Debt if debtReclass > 0,
  // so FinancialDatasetInput doesn't double-count.
  const rawShortTermDebt = new Decimal(stDebt).minus(debtReclass).toDecimalPlaces(2).toNumber();
  const rawLongTermDebt = new Decimal(ltDebt).plus(debtReclass).toDecimalPlaces(2).toNumber();

  return {
    entityName: meta.entityName,
    periodLabel: meta.periodLabel,
    priorPeriodLabel: meta.priorPeriodLabel || 'Prior Period',
    currency: meta.currency || 'USD',
    revenue: fs.totalRevenue,
    cogs: fs.costOfSales,
    operatingExpenses: fs.operatingExpenses,
    depreciationAmortization: da,
    interestExpense: grossInterest,
    fxAndOtherFinanceNet: fxAndOtherFinance,
    taxExpense: fs.incomeTaxExpense,
    priorRevenue: getPlPrior('Revenue'),
    priorCogs: Math.abs(getPlPrior('Cost of Sales')),
    priorOperatingExpenses: Math.abs(getPlPrior('Operating Expenses')),
    priorNetProfit: getPlPrior('Net Profit / (Loss)'),
    cashAndEquivalents: cash,
    restrictedCashNonCurrent,
    accountsReceivable: ar,
    inventory: inv,
    otherCurrentAssets: oca,
    fixedAssets,
    accountsPayable: ap,
    shortTermDebt: Math.max(0, rawShortTermDebt),
    otherCurrentLiabilities: ocl,
    longTermDebt: Math.max(0, rawLongTermDebt),
    otherNonCurrentLiabilities: otherNonCurrentLiab,
    debtInDefaultReclassified: debtReclass,
    totalEquity: fs.totalEquity,
    operatingCashFlow,
    capitalExpenditures: overrides?.capitalExpenditures ?? 0,
    hasExplicitCashFlowData: overrides?.operatingCashFlow !== undefined,
    topCustomerRevenueSharePct: overrides?.hasCustomerConcentrationData
      ? overrides.topCustomerRevenueSharePct
      : undefined,
    hasCustomerConcentrationData: Boolean(overrides?.hasCustomerConcentrationData),
    dataSource: meta.dataSource || 'trial-balance',
    glAccountRefs,
  };
}

export function analyzeFinancialDataset(input: FinancialDatasetInput): FinancialAnalysisOutput {
  const c = input.currency || 'USD';
  const rev = new Decimal(input.revenue || 0);
  const cogs = new Decimal(input.cogs || 0);
  const opex = new Decimal(input.operatingExpenses || 0);
  const da = new Decimal(input.depreciationAmortization || 0);
  const interest = new Decimal(input.interestExpense || 0);
  const fxOther = new Decimal(input.fxAndOtherFinanceNet || 0);
  const tax = new Decimal(input.taxExpense || 0);

  // Strict Income Statement Roll-Up
  const grossProfit = rev.minus(cogs);
  const operatingProfit = grossProfit.minus(opex); // EBIT
  const ebitda = operatingProfit.plus(da);
  const netFinanceAndFx = interest.plus(fxOther);
  const profitBeforeTax = operatingProfit.minus(netFinanceAndFx);
  const netProfit = profitBeforeTax.minus(tax);

  // Strict Balance Sheet Roll-Up (Restricted Cash Non-Current 1030 excluded from Current Assets)
  const cash = new Decimal(input.cashAndEquivalents || 0);
  const restrictedCash = new Decimal(input.restrictedCashNonCurrent || 0);
  const ar = new Decimal(input.accountsReceivable || 0);
  const inv = new Decimal(input.inventory || 0);
  const oca = new Decimal(input.otherCurrentAssets || 0);
  const fa = new Decimal(input.fixedAssets || 0);
  const totalCurrentAssets = cash.plus(ar).plus(inv).plus(oca);
  const totalAssets = totalCurrentAssets.plus(fa).plus(restrictedCash);

  const ap = new Decimal(input.accountsPayable || 0);
  const stDebtBase = new Decimal(input.shortTermDebt || 0);
  const ocl = new Decimal(input.otherCurrentLiabilities || 0);
  const ltDebtBase = new Decimal(input.longTermDebt || 0);
  const otherNonCurrentLiab = new Decimal(input.otherNonCurrentLiabilities || 0);
  const reclassDebt = Decimal.min(ltDebtBase, Decimal.max(0, new Decimal(input.debtInDefaultReclassified || 0)));
  const effectiveCurrentDebt = stDebtBase.plus(reclassDebt);
  const effectiveNonCurrentDebt = ltDebtBase.minus(reclassDebt);
  const equity = new Decimal(input.totalEquity || 0);

  const totalCurrentLiabilities = ap.plus(effectiveCurrentDebt).plus(ocl);
  const totalDebt = stDebtBase.plus(ltDebtBase);
  const totalLiabilities = totalCurrentLiabilities.plus(effectiveNonCurrentDebt).plus(otherNonCurrentLiab);
  const workingCapital = totalCurrentAssets.minus(totalCurrentLiabilities);

  const ocf = new Decimal(input.operatingCashFlow || 0);
  const capex = new Decimal(input.capitalExpenditures || 0);
  const freeCashFlow = ocf.minus(capex);
  const balanceSheetDifference = totalAssets.minus(totalLiabilities.plus(equity));

  const missingDataNotes: string[] = [];
  if (rev.lte(0)) missingDataNotes.push('Current period revenue is zero or missing; margin and turnover ratios cannot be computed.');
  if (input.priorRevenue <= 0) missingDataNotes.push('Prior period revenue is not present in this dataset; YoY growth diagnostics are omitted.');
  if (!input.hasExplicitCashFlowData) {
    missingDataNotes.push('Operating Cash Flow is derived via the indirect method (Net Profit + Non-Cash D&A +/- ΔWorking Capital) because no explicit Statement of Cash Flows schedule was attached.');
  }
  if (restrictedCash.gt(0)) {
    missingDataNotes.push(`Non-Current Restricted Cash (${formatMoney(restrictedCash, c)}, GL 1710) is excluded from Current Assets, Working Capital, and Quick Ratio per IAS 1.66 / IAS 1.69 (classification) and disclosed per IAS 7.48.`);
  }
  if (reclassDebt.gt(0)) {
    missingDataNotes.push(`IAS 1.74 Reclassification applied: ${formatMoney(reclassDebt, c)} of non-current debt moved to Current Liabilities due to covenant breach / Event of Default.`);
  }
  if (balanceSheetDifference.abs().gt(1)) {
    missingDataNotes.push(
      `Balance Sheet Bridge Warning: Total Assets (${formatMoney(totalAssets, c)}) do not reconcile to Liabilities + Equity (${formatMoney(totalLiabilities.plus(equity), c)}); variance of ${formatMoney(balanceSheetDifference, c)}.`
    );
  }

  const safeDiv = (num: Decimal, den: Decimal, dp = 4): number | null =>
    den.abs().lt(0.01) ? null : num.div(den).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP).toNumber();

  const grossMargin = rev.gt(0) ? grossProfit.div(rev).mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber() : null;
  const operatingMargin = rev.gt(0) ? operatingProfit.div(rev).mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber() : null;
  const netMargin = rev.gt(0) ? netProfit.div(rev).mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber() : null;
  const ebitdaMargin = rev.gt(0) ? ebitda.div(rev).mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber() : null;
  const currentRatio = safeDiv(totalCurrentAssets, totalCurrentLiabilities, 2);
  const quickRatio = safeDiv(cash.plus(ar), totalCurrentLiabilities, 2);
  const totalDebtToEquity = safeDiv(totalDebt, equity, 2);
  const totalLiabilitiesToEquity = safeDiv(totalLiabilities, equity, 2);
  const interestCoverage = interest.gt(0) ? safeDiv(operatingProfit, interest, 2) : null;
  const roe = safeDiv(netProfit.mul(100), equity, 2);
  const roa = safeDiv(netProfit.mul(100), totalAssets, 2);
  const dso = rev.gt(0) ? ar.div(rev).mul(365).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber() : null;
  const dio = cogs.gt(0) ? inv.div(cogs).mul(365).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber() : null;
  const dpo = cogs.gt(0) ? ap.div(cogs).mul(365).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber() : null;
  const ocfToNetIncome = netProfit.gt(0) ? safeDiv(ocf, netProfit, 2) : null;

  const ratios: ComputedRatio[] = [
    {
      id: 'gross-margin',
      category: 'Profitability',
      name: 'Gross Profit Margin',
      value: grossMargin,
      formatted: grossMargin !== null ? `${formatNumber(grossMargin, 2)}%` : 'N/A',
      benchmark: '>= 35% (industry dependent)',
      status: grossMargin === null ? 'Insufficient Data' : grossMargin >= 35 ? 'Healthy' : grossMargin >= 20 ? 'Watch' : 'Risk',
      explanation: 'Share of revenue retained after direct Cost of Sales (4010-4099 minus 5010-5099).',
      formulaNote: '(Revenue - Cost of Sales) / Revenue',
    },
    {
      id: 'operating-margin',
      category: 'Profitability',
      name: 'Operating Margin (EBIT)',
      value: operatingMargin,
      formatted: operatingMargin !== null ? `${formatNumber(operatingMargin, 2)}%` : 'N/A',
      benchmark: '>= 10%',
      status: operatingMargin === null ? 'Insufficient Data' : operatingMargin >= 10 ? 'Healthy' : operatingMargin >= 4 ? 'Watch' : 'Risk',
      explanation: 'Core operating profitability after all 6010-6399 Operating Expenses, before Finance Costs & Tax.',
      formulaNote: '(Gross Profit - Operating Expenses) / Revenue',
    },
    {
      id: 'net-margin',
      category: 'Profitability',
      name: 'Net Profit Margin',
      value: netMargin,
      formatted: netMargin !== null ? `${formatNumber(netMargin, 2)}%` : 'N/A',
      benchmark: '>= 8%',
      status: netMargin === null ? 'Insufficient Data' : netMargin >= 8 ? 'Healthy' : netMargin >= 3 ? 'Watch' : 'Risk',
      explanation: 'Bottom-line earnings after Net Finance Costs & FX (7010-7099) and Income Tax (8010-8099).',
      formulaNote: '(EBIT - Net Finance & FX - Income Tax) / Revenue',
    },
    {
      id: 'ebitda-margin',
      category: 'Profitability',
      name: 'EBITDA Margin',
      value: ebitdaMargin,
      formatted: ebitdaMargin !== null ? `${formatNumber(ebitdaMargin, 2)}%` : 'N/A',
      benchmark: '>= 15%',
      status: ebitdaMargin === null ? 'Insufficient Data' : ebitdaMargin >= 15 ? 'Healthy' : ebitdaMargin >= 8 ? 'Watch' : 'Risk',
      explanation: 'Operating profit plus explicitly extracted Depreciation & Amortization.',
      formulaNote: '(EBIT + D&A) / Revenue',
    },
    {
      id: 'current-ratio',
      category: 'Liquidity',
      name: 'Current Ratio',
      value: currentRatio,
      formatted: currentRatio !== null ? `${formatNumber(currentRatio, 2)}x` : 'N/A',
      benchmark: '1.50x - 2.50x',
      status: currentRatio === null ? 'Insufficient Data' : currentRatio >= 1.5 ? 'Healthy' : currentRatio >= 1.1 ? 'Watch' : 'Risk',
      explanation: 'Current Assets (excluding Non-Current Restricted Cash GL 1710 per IAS 1.66 / IAS 1.69) divided by Current Liabilities (including IAS 1.74 reclassified debt only on bases with an unwaived reporting-date breach).',
      formulaNote: 'Current Assets / Current Liabilities',
    },
    {
      id: 'quick-ratio',
      category: 'Liquidity',
      name: 'Quick Ratio (Acid-Test)',
      value: quickRatio,
      formatted: quickRatio !== null ? `${formatNumber(quickRatio, 2)}x` : 'N/A',
      benchmark: '>= 1.00x',
      status: quickRatio === null ? 'Insufficient Data' : quickRatio >= 1.0 ? 'Healthy' : quickRatio >= 0.75 ? 'Watch' : 'Risk',
      explanation: 'Immediate liquidity using Unrestricted Cash + Net Trade Receivables over Current Liabilities.',
      formulaNote: '(Unrestricted Cash + Net Trade Receivables) / Current Liabilities',
    },
    {
      id: 'debt-to-equity',
      category: 'Leverage',
      name: 'Debt-to-Equity (Total Debt / Equity)',
      value: totalDebtToEquity,
      formatted: totalDebtToEquity !== null ? `${formatNumber(totalDebtToEquity, 2)}x` : 'N/A',
      benchmark: '<= 1.25x',
      status: totalDebtToEquity === null ? 'Insufficient Data' : totalDebtToEquity <= 1.25 ? 'Healthy' : totalDebtToEquity <= 2.0 ? 'Watch' : 'Risk',
      explanation: `Interest-bearing Total Debt (${formatMoney(totalDebt, c)}) divided by Balance Sheet Total Equity (${formatMoney(equity, c)}). Total Liabilities / Equity is ${totalLiabilitiesToEquity !== null ? `${formatNumber(totalLiabilitiesToEquity, 2)}x` : 'N/A'}.`,
      formulaNote: 'Total Debt / Total Equity',
    },
    {
      id: 'liabilities-to-equity',
      category: 'Leverage',
      name: 'Total Liabilities / Total Equity',
      value: totalLiabilitiesToEquity,
      formatted: totalLiabilitiesToEquity !== null ? `${formatNumber(totalLiabilitiesToEquity, 2)}x` : 'N/A',
      benchmark: '<= 2.00x',
      status: totalLiabilitiesToEquity === null ? 'Insufficient Data' : totalLiabilitiesToEquity <= 2.0 ? 'Healthy' : totalLiabilitiesToEquity <= 3.0 ? 'Watch' : 'Risk',
      explanation: 'Total Balance Sheet Liabilities divided by Total Balance Sheet Equity.',
      formulaNote: 'Total Liabilities / Total Equity',
    },
    {
      id: 'interest-coverage',
      category: 'Leverage',
      name: 'Interest Coverage (EBIT / Gross Int.)',
      value: interestCoverage,
      formatted: interestCoverage !== null ? `${formatNumber(interestCoverage, 2)}x` : input.interestExpense === 0 ? 'No Debt Interest' : 'N/A',
      benchmark: '>= 5.00x (or per covenant)',
      status: interestCoverage === null ? 'Insufficient Data' : interestCoverage >= 5.25 ? 'Healthy' : interestCoverage >= 3.5 ? 'Watch' : 'Risk',
      explanation: 'Operating Profit (EBIT) divided strictly by Gross Interest Expense.',
      formulaNote: 'EBIT / Gross Interest Expense',
    },
    {
      id: 'dso',
      category: 'Efficiency',
      name: 'Days Sales Outstanding (DSO)',
      value: dso,
      formatted: dso !== null ? `${formatNumber(dso, 1)} days` : 'N/A',
      benchmark: '<= 45 days',
      status: dso === null ? 'Insufficient Data' : dso <= 45 ? 'Healthy' : dso <= 65 ? 'Watch' : 'Risk',
      explanation: 'Average collection days on Net Trade Receivables (365-day convention).',
      formulaNote: '(Net Trade Receivables / Revenue) * 365',
    },
    {
      id: 'dio',
      category: 'Efficiency',
      name: 'Days Inventory Outstanding (DIO)',
      value: dio,
      formatted: dio !== null ? `${formatNumber(dio, 1)} days` : 'N/A',
      benchmark: '<= 75 days',
      status: dio === null ? 'Insufficient Data' : dio <= 75 ? 'Healthy' : dio <= 110 ? 'Watch' : 'Risk',
      explanation: 'Average days inventory is held before sale (365-day convention).',
      formulaNote: '(Net Inventory / Cost of Sales) * 365',
    },
    {
      id: 'dpo',
      category: 'Efficiency',
      name: 'Days Payable Outstanding (DPO)',
      value: dpo,
      formatted: dpo !== null ? `${formatNumber(dpo, 1)} days` : 'N/A',
      benchmark: '30 - 60 days',
      status: dpo === null ? 'Insufficient Data' : dpo <= 75 ? 'Healthy' : 'Watch',
      explanation: 'Average days taken to pay trade suppliers (365-day convention).',
      formulaNote: '(Trade Payables / Cost of Sales) * 365',
    },
    {
      id: 'roe',
      category: 'Profitability',
      name: 'Return on Equity (ROE)',
      value: roe,
      formatted: roe !== null ? `${formatNumber(roe, 2)}%` : 'N/A',
      benchmark: '>= 12%',
      status: roe === null ? 'Insufficient Data' : roe >= 12 ? 'Healthy' : roe >= 5 ? 'Watch' : 'Risk',
      explanation: 'Net Profit relative to Total Shareholders’ Equity.',
      formulaNote: 'Net Profit / Total Equity',
    },
    {
      id: 'roa',
      category: 'Efficiency',
      name: 'Return on Assets (ROA)',
      value: roa,
      formatted: roa !== null ? `${formatNumber(roa, 2)}%` : 'N/A',
      benchmark: '>= 5%',
      status: roa === null ? 'Insufficient Data' : roa >= 5 ? 'Healthy' : roa >= 2 ? 'Watch' : 'Risk',
      explanation: 'Net Profit generated per unit of Total Assets.',
      formulaNote: 'Net Profit / Total Assets',
    },
    {
      id: 'ocf-quality',
      category: 'Cash Flow',
      name: 'Cash Conversion (OCF / Net Profit)',
      value: ocfToNetIncome,
      formatted: ocfToNetIncome !== null ? `${formatNumber(ocfToNetIncome, 2)}x` : 'N/A',
      benchmark: '>= 1.00x',
      status: ocfToNetIncome === null ? 'Insufficient Data' : ocfToNetIncome >= 1.0 ? 'Healthy' : ocfToNetIncome >= 0.7 ? 'Watch' : 'Risk',
      explanation: input.hasExplicitCashFlowData
        ? 'Reported Operating Cash Flow divided by Net Profit.'
        : 'Indirect-method Operating Cash Flow (Net Profit + D&A +/- ΔWC) divided by Net Profit.',
      formulaNote: 'Operating Cash Flow / Net Profit',
    },
  ];

  // Transparent threshold-based problem detection — ZERO synthetic/hallucinated findings
  const recommendations: FinancialRecommendation[] = [];

  // 1. Margin compression vs prior period (ONLY if priorRevenue > 0)
  if (input.priorRevenue > 0 && grossMargin !== null) {
    const priorGm = new Decimal(input.priorRevenue - input.priorCogs).div(input.priorRevenue).mul(100).toDecimalPlaces(2).toNumber();
    const gmDrop = Number((priorGm - grossMargin).toFixed(2));
    if (gmDrop >= 3.0) {
      const marginLossVal = rev.mul(gmDrop / 100);
      recommendations.push({
        id: 'rec-margin-drop',
        problemIdentified: `Gross Margin Compression (-${gmDrop} percentage points YoY)`,
        relevantFigures: `Current Gross Margin: ${grossMargin}% vs Prior Period: ${priorGm}% (Revenue 4010-4099: ${formatMoney(rev, c)}, COGS 5010-5099: ${formatMoney(cogs, c)})`,
        whyItMatters: 'Direct cost inflation, inventory write-downs, or discounting outpaced top-line revenue, compressing cash available to cover fixed OpEx and debt service.',
        possibleCauses: [
          'Supplier raw-material or production cost increases not passed to customers',
          'IAS 2 inventory NRV write-downs or abnormal idle capacity overhead charged to COGS',
          'Revenue cut-off reversals or product mix shifting toward lower-margin lines',
        ],
        financialImpact: `At current revenue, the ${gmDrop}pp margin drop reduces gross profit by ${formatMoney(marginLossVal, c)} per year.`,
        recommendedAction: 'Audit SKU-level gross margin variance across GL 4010-5099, resolve inventory obsolescence, and renegotiate top supplier pricing.',
        expectedBenefit: `Recovering half of the lost margin (+${(gmDrop / 2).toFixed(1)}pp) adds ${formatMoney(marginLossVal.div(2), c)} directly to EBIT.`,
        priority: gmDrop >= 5 ? 'High' : 'Medium',
        confidenceAndLimitations: 'Derived directly from reported Revenue and Cost of Sales GL balances.',
        followUpMetric: 'Monthly Gross Margin % (target >= prior period baseline).',
        evidenceCitations: ['GL 4010-4099 Revenue', 'GL 5010-5099 Cost of Sales'],
      });
    }
  }

  // 2. Slow Receivable Collection (DSO > 60 days)
  if (dso !== null && dso > 60) {
    const targetAr = rev.mul(45).div(365);
    const trappedCash = Decimal.max(0, ar.minus(targetAr));
    recommendations.push({
      id: 'rec-dso',
      problemIdentified: `Elevated Receivable Collection Cycle (DSO at ${formatNumber(dso, 1)} days)`,
      relevantFigures: `Net Trade Receivables (GL 1110-1120): ${formatMoney(ar, c)} | Revenue (GL 4010-4099): ${formatMoney(rev, c)} | Formula: (Net AR / Revenue) * 365 = ${formatNumber(dso, 1)} days`,
      whyItMatters: 'Receivables held beyond standard payment terms strain unrestricted cash liquidity and heighten IFRS 9 expected credit loss exposure.',
      possibleCauses: [
        'Uncollected overdue invoices (>90 days) requiring IFRS 9 ECL provisioning',
        'Year-end bill-and-hold or cutoff shipments inflating closing receivables without near-term cash settlement',
        'Extended customer credit terms or disputed billings',
      ],
      financialImpact: `Receivables above a 45-day cycle lock up ${formatMoney(trappedCash, c)} in working capital.`,
      recommendedAction: 'Enforce 30/60-day credit holds, reconcile aging buckets >90 days against IFRS 9 ECL reserves, and tie sales commissions to cash collection.',
      expectedBenefit: `Reducing DSO from ${formatNumber(dso, 1)} days to 45 days frees approximately ${formatMoney(trappedCash, c)} in unrestricted cash.`,
      priority: dso > 75 ? 'High' : 'Medium',
      confidenceAndLimitations: 'Calculated strictly on closing Net Trade Receivables and annualized revenue (365-day basis).',
      followUpMetric: 'Monthly DSO and % of AR aged > 90 days.',
      evidenceCitations: ['GL 1110-1120 Trade Receivables (Net)', 'Formula: (Net AR / Revenue) * 365'],
    });
  }

  // 3. Elevated Inventory Holding (DIO > 95 days)
  if (dio !== null && dio > 95) {
    const targetInv = cogs.mul(75).div(365);
    const excessInv = Decimal.max(0, inv.minus(targetInv));
    recommendations.push({
      id: 'rec-dio',
      problemIdentified: `Slow Inventory Turnover (DIO at ${formatNumber(dio, 1)} days)`,
      relevantFigures: `Net Inventory (GL 1210-1240): ${formatMoney(inv, c)} | COGS (GL 5010-5099): ${formatMoney(cogs, c)} | Formula: (Net Inventory / COGS) * 365 = ${formatNumber(dio, 1)} days`,
      whyItMatters: 'Slow-moving or excess inventory ties up operating cash and increases risk of IAS 2 NRV write-downs and obsolescence.',
      possibleCauses: [
        'Slow-moving or superseded product lines carried above Net Realizable Value',
        'Over-production or unallocated fixed factory overhead trapped in WIP',
      ],
      financialImpact: `Inventory exceeding a 75-day holding target ties up ${formatMoney(excessInv, c)} in working capital.`,
      recommendedAction: 'Perform SKU aging and IAS 2 NRV review, liquidate slow-moving stock, and tighten purchase order reorder points.',
      expectedBenefit: `Bringing DIO down to 75 days releases approximately ${formatMoney(excessInv, c)} in cash.`,
      priority: dio > 120 ? 'High' : 'Medium',
      confidenceAndLimitations: 'Calculated strictly from closing Net Inventory and Cost of Sales.',
      followUpMetric: 'DIO (target <= 75 days) and obsolete stock reserve coverage.',
      evidenceCitations: ['GL 1210-1240 Inventory', 'Formula: (Net Inventory / COGS) * 365'],
    });
  }

  // 4. Liquidity / Working Capital / IAS 1.74 Reclassification Pressure
  if (workingCapital.lt(0) || freeCashFlow.lt(0) || (quickRatio !== null && quickRatio < 0.85) || reclassDebt.gt(0)) {
    recommendations.push({
      id: 'rec-liquidity',
      problemIdentified:
        reclassDebt.gt(0)
          ? `Severe Liquidity & Working Capital Compression Post-IAS 1.74 Debt Reclassification`
          : `Liquidity & Cash Buffer Pressure (Working Capital: ${formatMoney(workingCapital, c)})`,
      relevantFigures: `Unrestricted Cash (GL 1010-1020): ${formatMoney(cash, c)} | Current Assets: ${formatMoney(totalCurrentAssets, c)} | Current Liabilities: ${formatMoney(totalCurrentLiabilities, c)} | Quick Ratio: ${quickRatio !== null ? formatNumber(quickRatio, 2) + 'x' : 'N/A'}`,
      whyItMatters:
        reclassDebt.gt(0)
          ? `Reclassifying ${formatMoney(reclassDebt, c)} of long-term debt to Current Liabilities under IAS 1.74 significantly compresses Working Capital and raises ISA 570 going-concern risk.`
          : 'Negative free cash flow or thin quick liquidity leaves minimal buffer against operating shocks or short-term obligations.',
      possibleCauses: [
        ...(reclassDebt.gt(0) ? ['Loan covenant breach or Event of Default triggering immediate acceleration / IAS 1.74 current classification'] : []),
        'Working capital build-up in AR and Inventory absorbing operating cash',
        'Restricted Cash (Non-Current) unavailable for general liquidity needs',
      ],
      financialImpact: `Unrestricted Cash (${formatMoney(cash, c)}) covers ${totalCurrentLiabilities.gt(0) ? formatNumber(cash.div(totalCurrentLiabilities).mul(100), 1) : '0'}% of Current Liabilities (${formatMoney(totalCurrentLiabilities, c)}).`,
      recommendedAction:
        reclassDebt.gt(0)
          ? 'Negotiate a formal lender waiver/standstill and 13-week cash flow forecast for ISA 570 going-concern assessment. Under IAS 1.69-76, a waiver obtained AFTER the reporting date does NOT remove current classification at the reporting date — it is disclosed as a non-adjusting post-period event under IAS 1.76.'
          : 'Institute a rolling 13-week cash forecast, accelerate AR collections, and defer non-essential CapEx.',
      expectedBenefit: 'Stabilizes solvency headroom and mitigates technical insolvency / loan acceleration risk.',
      priority: 'High',
      confidenceAndLimitations: 'Excludes Non-Current Restricted Cash from Current Assets per IAS 1.66 / IAS 1.69 (classification) and disclosed per IAS 7.48.',
      followUpMetric: 'Unrestricted Cash vs. Covenant Floor & Current Ratio (target >= 1.50x).',
      evidenceCitations: ['Unrestricted Cash (Mapped GL)', ...(restrictedCash.gt(0) ? ['Non-Current Restricted Cash (Excluded)'] : []), ...(reclassDebt.gt(0) ? ['Non-Current Borrowings Reclassified under IAS 1.74'] : [])],
    });
  }

  // 5. Elevated Leverage / Debt Exposure
  if (
    (totalDebtToEquity !== null && totalDebtToEquity > 1.5) ||
    (totalLiabilitiesToEquity !== null && totalLiabilitiesToEquity > 2.5) ||
    (interestCoverage !== null && interestCoverage < 3.5)
  ) {
    recommendations.push({
      id: 'rec-leverage',
      problemIdentified: `Elevated Leverage & Debt-Service Sensitivity`,
      relevantFigures: `Total Debt: ${formatMoney(totalDebt, c)} | Total Equity: ${formatMoney(equity, c)} | Debt/Equity: ${totalDebtToEquity !== null ? formatNumber(totalDebtToEquity, 2) + 'x' : 'N/A'} | Total Liab/Equity: ${totalLiabilitiesToEquity !== null ? formatNumber(totalLiabilitiesToEquity, 2) + 'x' : 'N/A'} | Interest Coverage: ${interestCoverage !== null ? formatNumber(interestCoverage, 2) + 'x' : 'N/A'}`,
      whyItMatters: 'High leverage and thin interest coverage leave limited cushion against EBIT compression or covenant threshold breaches.',
      possibleCauses: [
        'Substantial debt load relative to adjusted retained earnings and equity',
        'Audit adjustments reducing EBIT and compressing EBIT / Gross Interest Coverage',
      ],
      financialImpact: `Gross Interest Expense (${formatMoney(interest, c)}) absorbs ${operatingProfit.gt(0) ? formatNumber(interest.div(operatingProfit).mul(100), 1) : '100+'}% of EBIT (${formatMoney(operatingProfit, c)}).`,
      recommendedAction: 'Prioritize working-capital cash release toward debt reduction and monitor loan covenant headroom monthly.',
      expectedBenefit: `Reducing debt by 20% (${formatMoney(totalDebt.mul(0.2), c)}) improves Debt-to-Equity to ${equity.gt(0) ? formatNumber(totalDebt.mul(0.8).div(equity), 2) + 'x' : 'N/A'}.`,
      priority: interestCoverage !== null && interestCoverage < 2.5 ? 'High' : 'Medium',
      confidenceAndLimitations: 'Computed using Balance Sheet Total Equity and Gross Interest Expense.',
      followUpMetric: 'Interest Coverage (EBIT / Gross Interest) and Total Debt / Equity.',
      evidenceCitations: ['Gross Interest Expense (Mapped GL)', 'Long-Term Borrowings (Mapped GL)', 'Balance Sheet Total Equity'],
    });
  }

  // Note: Synthetic/template Customer Concentration findings are strictly prohibited;
  // every diagnostic must derive directly from parsed GL balances, ratios, AJEs, or covenants.

  // 7. Operating expense growth outpacing revenue (ONLY when prior data exists)
  if (input.priorRevenue > 0 && input.priorOperatingExpenses > 0) {
    const revGrowth = (input.revenue - input.priorRevenue) / input.priorRevenue;
    const opexGrowth = (input.operatingExpenses - input.priorOperatingExpenses) / input.priorOperatingExpenses;
    if (opexGrowth - revGrowth > 0.05) {
      recommendations.push({
        id: 'rec-opex',
        problemIdentified: `Operating Expenses Growing Faster Than Revenue (+${(opexGrowth * 100).toFixed(1)}% OpEx vs +${(revGrowth * 100).toFixed(1)}% Rev)`,
        relevantFigures: `OpEx (GL 6010-6399) rose from ${formatMoney(input.priorOperatingExpenses, c)} to ${formatMoney(input.operatingExpenses, c)}`,
        whyItMatters: 'Negative operating leverage compresses EBIT margin even while sales expand.',
        possibleCauses: ['Unbudgeted headcount or R&D expensing', 'Rising bad debt / ECL charges or G&A overhead'],
        financialImpact: `Excess OpEx growth absorbed ${formatMoney(opex.minus(new Decimal(input.priorOperatingExpenses).mul(1 + revGrowth)), c)} in operating profit.`,
        recommendedAction: 'Conduct zero-based review of non-revenue-generating overhead across GL 6010-6399.',
        expectedBenefit: 'Restores positive operating leverage so incremental revenue converts at higher EBIT margin.',
        priority: 'Medium',
        confidenceAndLimitations: 'Derived from comparative current vs. prior period OpEx totals.',
        followUpMetric: 'OpEx-to-Revenue ratio (target declining YoY).',
        evidenceCitations: ['GL 6010-6399 Operating Expenses'],
      });
    }
  }

  return {
    summary: {
      revenue: rev.toDecimalPlaces(2).toNumber(),
      cogs: cogs.toDecimalPlaces(2).toNumber(),
      grossProfit: grossProfit.toDecimalPlaces(2).toNumber(),
      operatingExpenses: opex.toDecimalPlaces(2).toNumber(),
      operatingProfit: operatingProfit.toDecimalPlaces(2).toNumber(),
      ebitda: ebitda.toDecimalPlaces(2).toNumber(),
      interestExpense: interest.toDecimalPlaces(2).toNumber(),
      fxAndOtherFinanceNet: fxOther.toDecimalPlaces(2).toNumber(),
      profitBeforeTax: profitBeforeTax.toDecimalPlaces(2).toNumber(),
      taxExpense: tax.toDecimalPlaces(2).toNumber(),
      netProfit: netProfit.toDecimalPlaces(2).toNumber(),
      unrestrictedCash: cash.toDecimalPlaces(2).toNumber(),
      restrictedCashNonCurrent: restrictedCash.toDecimalPlaces(2).toNumber(),
      totalCurrentAssets: totalCurrentAssets.toDecimalPlaces(2).toNumber(),
      totalAssets: totalAssets.toDecimalPlaces(2).toNumber(),
      totalCurrentLiabilities: totalCurrentLiabilities.toDecimalPlaces(2).toNumber(),
      debtInDefaultReclassified: reclassDebt.toDecimalPlaces(2).toNumber(),
      totalDebt: totalDebt.toDecimalPlaces(2).toNumber(),
      totalLiabilities: totalLiabilities.toDecimalPlaces(2).toNumber(),
      totalEquity: equity.toDecimalPlaces(2).toNumber(),
      workingCapital: workingCapital.toDecimalPlaces(2).toNumber(),
      freeCashFlow: freeCashFlow.toDecimalPlaces(2).toNumber(),
      balanceSheetDifference: balanceSheetDifference.toDecimalPlaces(2).toNumber(),
      totalDebtToEquity,
      totalLiabilitiesToEquity,
    },
    ratios,
    recommendations,
    missingDataNotes,
  };
}

export interface DerivedBalanceSheetDeltas {
  hasCashLine: boolean;
  cashImpact: number;
  restrictedCashImpact: number;
  arImpact: number;
  inventoryImpact: number;
  otherCurrentAssetsImpact: number;
  nonCurrentAssetsImpact: number;
  apImpact: number;
  otherCurrentLiabImpact: number;
  shortTermDebtImpact: number;
  longTermDebtImpact: number;
  otherNonCurrentLiabImpact: number;
}

/**
 * Derives exact Balance Sheet deltas directly from balanced double-entry adjustmentLines:
 * - Asset categories use (debit - credit)
 * - Liability categories use (credit - debit)
 */
export function deriveBalanceSheetDeltasFromLines(
  lines?: AuditAdjustmentLine[]
): DerivedBalanceSheetDeltas {
  let hasCashLine = false;
  let cash = new Decimal(0);
  let restrictedCash = new Decimal(0);
  let ar = new Decimal(0);
  let inv = new Decimal(0);
  let oca = new Decimal(0);
  let nonCurrentAssets = new Decimal(0);
  let ap = new Decimal(0);
  let ocl = new Decimal(0);
  let stDebt = new Decimal(0);
  let ltDebt = new Decimal(0);
  let otherNcl = new Decimal(0);

  for (const line of lines ?? []) {
    const dr = new Decimal(line.debit || 0);
    const cr = new Decimal(line.credit || 0);
    const assetDelta = dr.minus(cr);
    const liabDelta = cr.minus(dr);

    switch (line.fsCategory) {
      case 'Cash & Equivalents':
        hasCashLine = true;
        cash = cash.plus(assetDelta);
        break;
      case 'Restricted Cash (Non-Current)':
        restrictedCash = restrictedCash.plus(assetDelta);
        break;
      case 'Trade Receivables':
        ar = ar.plus(assetDelta);
        break;
      case 'Inventory':
        inv = inv.plus(assetDelta);
        break;
      case 'Other Current Assets':
        oca = oca.plus(assetDelta);
        break;
      case 'Property, Plant & Equipment':
      case 'Intangible & R&D Assets':
        nonCurrentAssets = nonCurrentAssets.plus(assetDelta);
        break;
      case 'Trade Payables':
        ap = ap.plus(liabDelta);
        break;
      case 'Other Current Liabilities':
        ocl = ocl.plus(liabDelta);
        break;
      case 'Short-Term Borrowings':
        stDebt = stDebt.plus(liabDelta);
        break;
      case 'Long-Term Debt':
        ltDebt = ltDebt.plus(liabDelta);
        break;
      case 'Other Non-Current Liabilities':
        otherNcl = otherNcl.plus(liabDelta);
        break;
      default:
        break;
    }
  }

  return {
    hasCashLine,
    cashImpact: cash.toDecimalPlaces(2).toNumber(),
    restrictedCashImpact: restrictedCash.toDecimalPlaces(2).toNumber(),
    arImpact: ar.toDecimalPlaces(2).toNumber(),
    inventoryImpact: inv.toDecimalPlaces(2).toNumber(),
    otherCurrentAssetsImpact: oca.toDecimalPlaces(2).toNumber(),
    nonCurrentAssetsImpact: nonCurrentAssets.toDecimalPlaces(2).toNumber(),
    apImpact: ap.toDecimalPlaces(2).toNumber(),
    otherCurrentLiabImpact: ocl.toDecimalPlaces(2).toNumber(),
    shortTermDebtImpact: stDebt.toDecimalPlaces(2).toNumber(),
    longTermDebtImpact: ltDebt.toDecimalPlaces(2).toNumber(),
    otherNonCurrentLiabImpact: otherNcl.toDecimalPlaces(2).toNumber(),
  };
}

function applyStructuredAjesToDataset(
  base: FinancialDatasetInput,
  ajes: StructuredAjeItem[],
  reclassDebtOverride?: number
): FinancialDatasetInput {
  let rev = new Decimal(base.revenue || 0);
  let cogs = new Decimal(base.cogs || 0);
  let opex = new Decimal(base.operatingExpenses || 0);
  let da = new Decimal(base.depreciationAmortization || 0);
  let interest = new Decimal(base.interestExpense || 0);
  let fxOther = new Decimal(base.fxAndOtherFinanceNet || 0);
  let tax = new Decimal(base.taxExpense || 0);

  let cash = new Decimal(base.cashAndEquivalents || 0);
  let restrictedCash = new Decimal(base.restrictedCashNonCurrent || 0);
  let ar = new Decimal(base.accountsReceivable || 0);
  let inv = new Decimal(base.inventory || 0);
  let oca = new Decimal(base.otherCurrentAssets || 0);
  let fa = new Decimal(base.fixedAssets || 0);
  let ap = new Decimal(base.accountsPayable || 0);
  let stDebt = new Decimal(base.shortTermDebt || 0);
  let ocl = new Decimal(base.otherCurrentLiabilities || 0);
  let ltDebt = new Decimal(base.longTermDebt || 0);
  let otherNcl = new Decimal(base.otherNonCurrentLiabilities || 0);
  let equity = new Decimal(base.totalEquity || 0);
  let ocf = new Decimal(base.operatingCashFlow || 0);
  let explicitDebtReclass = new Decimal(base.debtInDefaultReclassified || 0);

  for (const aje of ajes) {
    rev = rev.plus(aje.revenueImpact || 0);
    cogs = cogs.plus(aje.cogsImpact || 0);
    opex = opex.plus(aje.opexImpact || 0);
    da = da.plus(aje.daImpact || 0);
    interest = interest.plus(aje.interestImpact || 0);
    fxOther = fxOther.plus(aje.fxImpact || 0);
    tax = tax.plus(aje.taxImpact || 0);

    // Equity moves with Net Profit impact (= pbtImpact - taxImpact)
    const netProfitDelta = new Decimal(aje.pbtImpact || 0).minus(aje.taxImpact || 0);
    equity = equity.plus(netProfitDelta);

    // Derive exact double-entry BS deltas from adjustmentLines whenever explicit BS impact fields are omitted.
    // Prevent double-counting cashImpact when Cash & Equivalents lines are already reflected in adjustmentLines.
    const hasLines = Boolean(aje.adjustmentLines && aje.adjustmentLines.length > 0);
    const derived = hasLines ? deriveBalanceSheetDeltasFromLines(aje.adjustmentLines) : null;

    const cashDelta =
      derived && derived.hasCashLine
        ? derived.cashImpact
        : aje.cashImpact || 0;
    const restrictedCashDelta =
      aje.restrictedCashImpact !== undefined
        ? aje.restrictedCashImpact
        : derived?.restrictedCashImpact ?? 0;
    const arDelta =
      aje.arImpact !== undefined
        ? aje.arImpact
        : derived?.arImpact ?? 0;
    const invDelta =
      aje.inventoryImpact !== undefined
        ? aje.inventoryImpact
        : derived?.inventoryImpact ?? 0;
    const ocaDelta =
      aje.otherCurrentAssetsImpact !== undefined
        ? aje.otherCurrentAssetsImpact
        : derived?.otherCurrentAssetsImpact ?? 0;
    const faDelta =
      aje.nonCurrentAssetsImpact !== undefined
        ? aje.nonCurrentAssetsImpact
        : derived?.nonCurrentAssetsImpact ?? 0;
    const apDelta =
      aje.apImpact !== undefined
        ? aje.apImpact
        : derived?.apImpact ?? 0;
    const oclDelta =
      aje.otherCurrentLiabImpact !== undefined
        ? aje.otherCurrentLiabImpact
        : derived?.otherCurrentLiabImpact ?? 0;

    cash = cash.plus(cashDelta);
    restrictedCash = restrictedCash.plus(restrictedCashDelta);
    ar = ar.plus(arDelta);
    inv = inv.plus(invDelta);
    oca = oca.plus(ocaDelta);
    fa = fa.plus(faDelta);
    ap = ap.plus(apDelta);
    ocl = ocl.plus(oclDelta);
    if (derived) {
      stDebt = stDebt.plus(derived.shortTermDebtImpact);
      ltDebt = ltDebt.plus(derived.longTermDebtImpact);
      otherNcl = otherNcl.plus(derived.otherNonCurrentLiabImpact);
    }

    if (aje.reclassDebtToCurrent && aje.reclassDebtToCurrent > 0) {
      explicitDebtReclass = explicitDebtReclass.plus(aje.reclassDebtToCurrent);
    }

    // D1 Zero-Plug Rule: NEVER silently plug residual differences into Other Current Liabilities.
    // Asset write-downs (AR, Inventory, PPE) reduce Assets and Equity only; only explicit liability legs change Liabilities.
    // OCF tracks explicit cash impact only (excluding pure non-current restricted cash reclassifications if cashDelta moved to 1710).
    ocf = ocf.plus(aje.cashImpact || 0);
  }

  const finalDebtReclass =
    reclassDebtOverride !== undefined
      ? Math.max(explicitDebtReclass.toNumber(), reclassDebtOverride)
      : explicitDebtReclass.toNumber();

  return {
    ...base,
    revenue: rev.toDecimalPlaces(2).toNumber(),
    cogs: cogs.toDecimalPlaces(2).toNumber(),
    operatingExpenses: opex.toDecimalPlaces(2).toNumber(),
    depreciationAmortization: da.toDecimalPlaces(2).toNumber(),
    interestExpense: interest.toDecimalPlaces(2).toNumber(),
    fxAndOtherFinanceNet: fxOther.toDecimalPlaces(2).toNumber(),
    taxExpense: tax.toDecimalPlaces(2).toNumber(),
    cashAndEquivalents: cash.toDecimalPlaces(2).toNumber(),
    restrictedCashNonCurrent: restrictedCash.toDecimalPlaces(2).toNumber(),
    accountsReceivable: ar.toDecimalPlaces(2).toNumber(),
    inventory: inv.toDecimalPlaces(2).toNumber(),
    otherCurrentAssets: oca.toDecimalPlaces(2).toNumber(),
    fixedAssets: fa.toDecimalPlaces(2).toNumber(),
    accountsPayable: ap.toDecimalPlaces(2).toNumber(),
    shortTermDebt: stDebt.toDecimalPlaces(2).toNumber(),
    otherCurrentLiabilities: ocl.toDecimalPlaces(2).toNumber(),
    longTermDebt: ltDebt.toDecimalPlaces(2).toNumber(),
    otherNonCurrentLiabilities: otherNcl.toDecimalPlaces(2).toNumber(),
    debtInDefaultReclassified: Math.min(Math.max(0, ltDebt.toNumber()), Math.max(0, finalDebtReclass)),
    totalEquity: equity.toDecimalPlaces(2).toNumber(),
    operatingCashFlow: ocf.toDecimalPlaces(2).toNumber(),
  };
}

/**
 * Dual-Column AJE / SUD & Covenant / Going-Concern Engine:
 * Produces side-by-side Unadjusted (Draft), Booked AJEs (Adjusted Draft),
 * Unbooked AJEs (SUD), and Fully Adjusted financials, evaluates loan covenants,
 * triggers IAS 1.74 debt reclassification on breach/Event of Default, and evaluates
 * ISA 705 Modified/Adverse Opinion when SUD exceeds Overall Materiality.
 */
export function runDualColumnAuditAnalysis(params: {
  unadjustedDataset: FinancialDatasetInput;
  ajes: StructuredAjeItem[];
  covenants?: LoanCovenantInput;
  overallMateriality?: number;
  performanceMateriality?: number;
}): DualColumnAuditAnalysis {
  const c = params.unadjustedDataset.currency || 'USD';
  const unadjusted = params.unadjustedDataset;
  const unadjustedAnalysis = analyzeFinancialDataset(unadjusted);

  const bookedAjes = params.ajes.filter((a) => a.status === 'Booked');
  const unbookedAjes = params.ajes.filter((a) => a.status === 'Unbooked');

  const bookedPbtImpact = bookedAjes
    .reduce((sum, a) => sum.plus(a.pbtImpact || 0), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();
  const unbookedSudPbtImpact = unbookedAjes
    .reduce((sum, a) => sum.plus(a.pbtImpact || 0), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();
  const totalPbtImpact = new Decimal(bookedPbtImpact)
    .plus(unbookedSudPbtImpact)
    .toDecimalPlaces(2)
    .toNumber();

  const bookedDraft = applyStructuredAjesToDataset(unadjusted, bookedAjes);
  const bookedDraftAnalysis = analyzeFinancialDataset(bookedDraft);

  // Preliminary fully-adjusted pass before covenant-triggered IAS 1.74 reclassification
  const prelimFullyAdjusted = applyStructuredAjesToDataset(unadjusted, params.ajes);
  const prelimAnalysis = analyzeFinancialDataset(prelimFullyAdjusted);

  const cov = params.covenants ?? {};
  const tests: CovenantTestResult[] = [];
  let hasCovenantBreach = false;
  let hasEventOfDefault = false;

  // 1. Minimum Interest Coverage Covenant (EBIT / Gross Interest Expense)
  const unadjIc = unadjustedAnalysis.ratios.find((r) => r.id === 'interest-coverage')?.value ?? null;
  const adjIc = prelimAnalysis.ratios.find((r) => r.id === 'interest-coverage')?.value ?? null;
  if (cov.minInterestCoverage !== undefined && cov.minInterestCoverage > 0) {
    const minIc = cov.minInterestCoverage;
    let status: CovenantTestResult['status'] = 'Compliant';
    if (adjIc !== null && adjIc < minIc) {
      status = 'Breach';
      hasCovenantBreach = true;
    } else if (adjIc !== null && adjIc <= minIc * 1.05) {
      status = 'Borderline';
    }
    tests.push({
      id: 'cov-ic',
      name: 'Minimum Interest Coverage Ratio (EBIT / Gross Interest)',
      thresholdLabel: `>= ${formatNumber(minIc, 2)}x`,
      unadjustedValue: unadjIc !== null ? `${formatNumber(unadjIc, 2)}x` : 'N/A',
      adjustedValue: adjIc !== null ? `${formatNumber(adjIc, 2)}x` : 'N/A',
      status,
      detail:
        status === 'Breach'
          ? `Adjusted EBIT (${formatMoney(prelimAnalysis.summary.operatingProfit, c)}) / Gross Interest (${formatMoney(prelimAnalysis.summary.interestExpense, c)}) = ${adjIc !== null ? formatNumber(adjIc, 2) + 'x' : 'N/A'}, below covenant minimum ${formatNumber(minIc, 2)}x.`
          : status === 'Borderline'
          ? `Adjusted Interest Coverage dropped from ${unadjIc !== null ? formatNumber(unadjIc, 2) + 'x' : 'N/A'} to ${adjIc !== null ? formatNumber(adjIc, 2) + 'x' : 'N/A'} (within 5% of ${formatNumber(minIc, 2)}x floor — Borderline / High Sensitivity).`
          : `Adjusted Interest Coverage of ${adjIc !== null ? formatNumber(adjIc, 2) + 'x' : 'N/A'} remains above ${formatNumber(minIc, 2)}x floor.`,
    });
  }

  // 2. Minimum Unrestricted Cash Covenant (D9: default $0 contractual cash claims unless explicitly supplied per contract)
  const unrecordedPayablesFromAjes = params.ajes
    .reduce((sum, a) => sum.plus(Math.abs(a.unrecordedPayablesCashImpact || 0)), new Decimal(0))
    .toNumber();
  const deductPayables =
    cov.deductUnrecordedPayablesPerContract !== false &&
    ((cov.unrecordedPayablesCashClaim || 0) > 0 || unrecordedPayablesFromAjes > 0);
  const effectiveUnrecordedPayablesClaim = deductPayables
    ? Math.max(cov.unrecordedPayablesCashClaim || 0, unrecordedPayablesFromAjes)
    : 0;
  const unrestrictedCashAfterUnrecordedPayables = new Decimal(prelimAnalysis.summary.unrestrictedCash)
    .minus(effectiveUnrecordedPayablesClaim)
    .toDecimalPlaces(2)
    .toNumber();

  if (cov.minUnrestrictedCash !== undefined && cov.minUnrestrictedCash > 0) {
    const floor = cov.minUnrestrictedCash;
    const breachesBase = prelimAnalysis.summary.unrestrictedCash < floor;
    const breachesPostPayables = deductPayables && unrestrictedCashAfterUnrecordedPayables < floor;
    const status: CovenantTestResult['status'] =
      breachesBase || breachesPostPayables
        ? 'Breach'
        : prelimAnalysis.summary.unrestrictedCash <= floor * 1.05
        ? 'Borderline'
        : 'Compliant';
    if (status === 'Breach') hasCovenantBreach = true;
    tests.push({
      id: 'cov-cash',
      name: 'Minimum Unrestricted Cash Covenant (Excl. Restricted Cash)',
      thresholdLabel: `>= ${formatMoney(floor, c)}`,
      unadjustedValue: formatMoney(unadjustedAnalysis.summary.unrestrictedCash, c),
      adjustedValue:
        effectiveUnrecordedPayablesClaim > 0
          ? `${formatMoney(prelimAnalysis.summary.unrestrictedCash, c)} (${formatMoney(unrestrictedCashAfterUnrecordedPayables, c)} net of ${formatMoney(effectiveUnrecordedPayablesClaim, c)} contractual cash claims)`
          : formatMoney(prelimAnalysis.summary.unrestrictedCash, c),
      status,
      detail:
        status === 'Breach'
          ? `Unrestricted Cash (${formatMoney(prelimAnalysis.summary.unrestrictedCash, c)})${effectiveUnrecordedPayablesClaim > 0 ? ` falls to ${formatMoney(unrestrictedCashAfterUnrecordedPayables, c)} after contractual cash claims of ${formatMoney(effectiveUnrecordedPayablesClaim, c)}` : ''} — BREACHING the ${formatMoney(floor, c)} minimum unrestricted cash covenant.`
          : `Unrestricted Cash (${formatMoney(prelimAnalysis.summary.unrestrictedCash, c)}) remains above the ${formatMoney(floor, c)} covenant minimum (ordinary accounts payable not deducted unless required by contract).`,
    });
  }

  // 3. Related-Party Transaction Prohibition / Unauthorized CEO Loan (Event of Default)
  if (cov.relatedPartyProhibition || (cov.unauthorizedRelatedPartyLoanAmount && cov.unauthorizedRelatedPartyLoanAmount > 0)) {
    const loanAmt = cov.unauthorizedRelatedPartyLoanAmount || 0;
    const isDefault = loanAmt > 0 || Boolean(cov.unauthorizedRelatedPartyDescription);
    if (isDefault) {
      hasEventOfDefault = true;
      hasCovenantBreach = true;
    }
    tests.push({
      id: 'cov-rpt-default',
      name: 'Negative Covenant — Related-Party Transaction / Unauthorized Officer Loan',
      thresholdLabel: 'Prohibited ($0 allowed without Lender Consent)',
      unadjustedValue: isDefault ? (loanAmt > 0 ? formatMoney(loanAmt, c) : 'Violation Detected') : 'None',
      adjustedValue: isDefault ? `EVENT OF DEFAULT (${loanAmt > 0 ? formatMoney(loanAmt, c) : 'Unauthorized Officer Loan'})` : 'Compliant',
      status: isDefault ? 'Event of Default' : 'Compliant',
      detail: isDefault
        ? cov.unauthorizedRelatedPartyDescription ||
          `Unauthorized related-party / officer loan (${formatMoney(loanAmt, c)}) violates loan negative covenant, triggering an immediate Event of Default and IAS 1.74 debt reclassification.`
        : 'No unauthorized related-party loans detected.',
    });
  }

  // 4. Optional Max Debt-to-Equity & Min Current Ratio
  const adjDe = prelimAnalysis.summary.totalDebtToEquity;
  if (cov.maxDebtToEquity !== undefined && cov.maxDebtToEquity > 0) {
    const breach = adjDe !== null && adjDe > cov.maxDebtToEquity;
    if (breach) hasCovenantBreach = true;
    tests.push({
      id: 'cov-de',
      name: 'Maximum Debt-to-Equity Ratio',
      thresholdLabel: `<= ${formatNumber(cov.maxDebtToEquity, 2)}x`,
      unadjustedValue:
        unadjustedAnalysis.summary.totalDebtToEquity !== null
          ? `${formatNumber(unadjustedAnalysis.summary.totalDebtToEquity, 2)}x`
          : 'N/A',
      adjustedValue: adjDe !== null ? `${formatNumber(adjDe, 2)}x` : 'N/A',
      status: breach ? 'Breach' : 'Compliant',
      detail: breach
        ? `Adjusted Total Debt / Equity (${adjDe !== null ? formatNumber(adjDe, 2) + 'x' : 'N/A'}) exceeds maximum ${formatNumber(cov.maxDebtToEquity, 2)}x.`
        : `Adjusted Total Debt / Equity remains within ${formatNumber(cov.maxDebtToEquity, 2)}x limit.`,
    });
  }

  // Reclassify Long-Term Debt to Current Liabilities under IAS 1.74 ONLY when reporting-date breach exists without valid waiver
  const debtToReclassify =
    (hasCovenantBreach || hasEventOfDefault) && !cov.waiverObtainedAtReportingDate && !cov.complianceTestedAfterReportingDate
      ? Math.max(cov.longTermDebtSubjectToCovenant || 0, prelimFullyAdjusted.longTermDebt || 0)
      : 0;

  const fullyAdjusted = applyStructuredAjesToDataset(unadjusted, params.ajes, debtToReclassify);
  const fullyAdjustedAnalysis = analyzeFinancialDataset(fullyAdjusted);

  // Unadjusted + SUD (Audit Risk / Worst-Case Unadjusted basis: raw reported figures + remaining unbooked findings + IAS 1.74 default impact)
  const unadjustedPlusSud = applyStructuredAjesToDataset(unadjusted, unbookedAjes, debtToReclassify);
  const unadjustedPlusSudAnalysis = analyzeFinancialDataset(unadjustedPlusSud);

  // Materiality (ISA 320 / 450) & ISA 705 Opinion Assessment
  const overallMateriality =
    params.overallMateriality && params.overallMateriality > 0
      ? params.overallMateriality
      : unadjusted.revenue > 0
      ? new Decimal(unadjusted.revenue).mul(0.01).toDecimalPlaces(2).toNumber()
      : 100000;

  const performanceMateriality =
    params.performanceMateriality && params.performanceMateriality > 0
      ? params.performanceMateriality
      : new Decimal(overallMateriality).mul(0.65).toDecimalPlaces(2).toNumber();

  // Unadjusted misstatements total = absolute PBT impact of unbooked SUD items
  const unadjustedMisstatementsTotal = Math.abs(unbookedSudPbtImpact);
  const sudToOverallMaterialityMultiple =
    overallMateriality > 0
      ? new Decimal(unadjustedMisstatementsTotal).div(overallMateriality).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber()
      : 0;
  const exceedsPerformanceMateriality = unadjustedMisstatementsTotal >= performanceMateriality && unadjustedMisstatementsTotal > 0;
  const exceedsOverallMateriality = unadjustedMisstatementsTotal > overallMateriality;

  // ISA 705.05(a): Pervasiveness requires pervasive impact across multiple financial statement elements/standards or Event of Default.
  // A single isolated misstatement exceeding Overall Materiality is NOT automatically pervasive (produces Qualified Opinion, not Adverse).
  const distinctUnbookedStandards = new Set(unbookedAjes.map((a) => a.standardRef || a.title)).size;
  const isPervasive =
    distinctUnbookedStandards >= 2 ||
    hasEventOfDefault ||
    (hasCovenantBreach && !cov.waiverObtainedAtReportingDate && distinctUnbookedStandards >= 1);

  let opinionTrigger: CovenantEvaluationResult['opinionTrigger'] = 'Unmodified Opinion';
  if (exceedsOverallMateriality && isPervasive) {
    opinionTrigger = 'Adverse Opinion (ISA 705.08)';
  } else if (exceedsOverallMateriality || hasEventOfDefault || (hasCovenantBreach && !cov.waiverObtainedAtReportingDate)) {
    opinionTrigger = 'Qualified Opinion (ISA 705.07)';
  }

  const goingConcernWarning =
    hasEventOfDefault ||
    hasCovenantBreach ||
    fullyAdjustedAnalysis.summary.workingCapital < 0 ||
    (fullyAdjustedAnalysis.ratios.find((r) => r.id === 'current-ratio')?.value ?? 2) < 1.0;

  const summaryBanner =
    hasEventOfDefault && opinionTrigger === 'Adverse Opinion (ISA 705.08)'
      ? `CRITICAL - Event of Default (Unauthorized Officer Loan) & Covenant Breach Detected. ${formatMoney(debtToReclassify, c)} of non-current debt reclassified to Current Liabilities (IAS 1.74). Unbooked misstatements (${formatMoney(unadjustedMisstatementsTotal, c)}, ${sudToOverallMaterialityMultiple}x OM) exceed Overall Materiality (${formatMoney(overallMateriality, c)}) -> Adverse Opinion (ISA 705.08).`
      : hasCovenantBreach
      ? `CRITICAL - Debt Covenant Breach Detected. ${formatMoney(debtToReclassify, c)} reclassified to Current Liabilities (IAS 1.74); ISA 570 Going-Concern & ${opinionTrigger} required.`
      : exceedsOverallMateriality
      ? `MATERIAL MISSTATEMENT - Unbooked SUD (${formatMoney(unadjustedMisstatementsTotal, c)}, ${sudToOverallMaterialityMultiple}x OM) exceeds Overall Materiality (${formatMoney(overallMateriality, c)}) -> ${opinionTrigger}.`
      : exceedsPerformanceMateriality
      ? `AUDIT WARNING (ISA 450) - Unbooked SUD (${formatMoney(unadjustedMisstatementsTotal, c)}) exceeds Performance Materiality (${formatMoney(performanceMateriality, c)}) and approaches Overall Materiality (${formatMoney(overallMateriality, c)}).`
      : 'No unwaived loan covenant breaches detected; unbooked misstatements remain below Performance Materiality.';

  const makeRow = (
    metric: string,
    glRange: string,
    unadjVal: number | null,
    draftVal: number | null,
    fullVal: number | null,
    format: DualColumnComparisonRow['format']
  ): DualColumnComparisonRow => ({
    metric,
    glRange,
    unadjusted: unadjVal,
    bookedDelta: unadjVal !== null && draftVal !== null ? Number((draftVal - unadjVal).toFixed(2)) : null,
    adjustedDraft: draftVal,
    unbookedSudDelta: draftVal !== null && fullVal !== null ? Number((fullVal - draftVal).toFixed(2)) : null,
    fullyAdjusted: fullVal,
    format,
  });

  const pickRatio = (analysis: FinancialAnalysisOutput, id: string) =>
    analysis.ratios.find((r) => r.id === id)?.value ?? null;

  const comparisonTable: DualColumnComparisonRow[] = [
    makeRow('Revenue', 'Revenue', unadjustedAnalysis.summary.revenue, bookedDraftAnalysis.summary.revenue, fullyAdjustedAnalysis.summary.revenue, 'money'),
    makeRow('Cost of Sales', 'COGS', unadjustedAnalysis.summary.cogs, bookedDraftAnalysis.summary.cogs, fullyAdjustedAnalysis.summary.cogs, 'money'),
    makeRow('Gross Profit', 'Rev - COGS', unadjustedAnalysis.summary.grossProfit, bookedDraftAnalysis.summary.grossProfit, fullyAdjustedAnalysis.summary.grossProfit, 'money'),
    makeRow('Gross Margin %', 'GP / Rev', pickRatio(unadjustedAnalysis, 'gross-margin'), pickRatio(bookedDraftAnalysis, 'gross-margin'), pickRatio(fullyAdjustedAnalysis, 'gross-margin'), 'percent'),
    makeRow('Operating Expenses (OpEx)', 'OpEx', unadjustedAnalysis.summary.operatingExpenses, bookedDraftAnalysis.summary.operatingExpenses, fullyAdjustedAnalysis.summary.operatingExpenses, 'money'),
    makeRow('Operating Profit (EBIT)', 'GP - OpEx', unadjustedAnalysis.summary.operatingProfit, bookedDraftAnalysis.summary.operatingProfit, fullyAdjustedAnalysis.summary.operatingProfit, 'money'),
    makeRow('EBITDA', 'EBIT + D&A', unadjustedAnalysis.summary.ebitda, bookedDraftAnalysis.summary.ebitda, fullyAdjustedAnalysis.summary.ebitda, 'money'),
    makeRow('Gross Interest Expense', 'Finance Cost', unadjustedAnalysis.summary.interestExpense, bookedDraftAnalysis.summary.interestExpense, fullyAdjustedAnalysis.summary.interestExpense, 'money'),
    makeRow('Net FX & Other Finance', 'Other Finance', unadjustedAnalysis.summary.fxAndOtherFinanceNet, bookedDraftAnalysis.summary.fxAndOtherFinanceNet, fullyAdjustedAnalysis.summary.fxAndOtherFinanceNet, 'money'),
    makeRow('Profit Before Tax (PBT)', 'EBIT - Fin', unadjustedAnalysis.summary.profitBeforeTax, bookedDraftAnalysis.summary.profitBeforeTax, fullyAdjustedAnalysis.summary.profitBeforeTax, 'money'),
    makeRow('Income Tax Expense', 'Tax', unadjustedAnalysis.summary.taxExpense, bookedDraftAnalysis.summary.taxExpense, fullyAdjustedAnalysis.summary.taxExpense, 'money'),
    makeRow('Net Profit', 'PBT - Tax', unadjustedAnalysis.summary.netProfit, bookedDraftAnalysis.summary.netProfit, fullyAdjustedAnalysis.summary.netProfit, 'money'),
    makeRow('Unrestricted Cash', 'Cash', unadjustedAnalysis.summary.unrestrictedCash, bookedDraftAnalysis.summary.unrestrictedCash, fullyAdjustedAnalysis.summary.unrestrictedCash, 'money'),
    makeRow('Current Liabilities (Incl. IAS 1.74)', 'Curr Liab + Reclass', unadjustedAnalysis.summary.totalCurrentLiabilities, bookedDraftAnalysis.summary.totalCurrentLiabilities, fullyAdjustedAnalysis.summary.totalCurrentLiabilities, 'money'),
    makeRow('Working Capital', 'CA - CL', unadjustedAnalysis.summary.workingCapital, bookedDraftAnalysis.summary.workingCapital, fullyAdjustedAnalysis.summary.workingCapital, 'money'),
    makeRow('Current Ratio', 'CA / CL', pickRatio(unadjustedAnalysis, 'current-ratio'), pickRatio(bookedDraftAnalysis, 'current-ratio'), pickRatio(fullyAdjustedAnalysis, 'current-ratio'), 'multiple'),
    makeRow('Interest Coverage', 'EBIT / Int', pickRatio(unadjustedAnalysis, 'interest-coverage'), pickRatio(bookedDraftAnalysis, 'interest-coverage'), pickRatio(fullyAdjustedAnalysis, 'interest-coverage'), 'multiple'),
    makeRow('Days Sales Outstanding (DSO)', '(AR / Rev)*365', pickRatio(unadjustedAnalysis, 'dso'), pickRatio(bookedDraftAnalysis, 'dso'), pickRatio(fullyAdjustedAnalysis, 'dso'), 'days'),
  ];

  return {
    unadjusted,
    unadjustedAnalysis,
    bookedDraft,
    bookedDraftAnalysis,
    unadjustedPlusSud,
    unadjustedPlusSudAnalysis,
    fullyAdjusted,
    fullyAdjustedAnalysis,
    bookedAjes,
    unbookedAjes,
    bookedPbtImpact,
    unbookedSudPbtImpact,
    totalPbtImpact,
    unrestrictedCashAfterUnrecordedPayables,
    comparisonTable,
    covenantEvaluation: {
      tests,
      hasCovenantBreach,
      hasEventOfDefault,
      ias174DebtReclassifiedAmount: debtToReclassify,
      goingConcernWarning,
      overallMateriality,
      performanceMateriality,
      unadjustedMisstatementsTotal,
      sudToOverallMaterialityMultiple,
      exceedsPerformanceMateriality,
      exceedsOverallMateriality,
      opinionTrigger,
      summaryBanner,
    },
  };
}

export function runScenarioModel(
  base: FinancialDatasetInput,
  levers: ScenarioLevers
): ScenarioComparisonRow[] {
  const baseRev = new Decimal(base.revenue || 0);
  const baseCogs = new Decimal(base.cogs || 0);
  const baseOpex = new Decimal(base.operatingExpenses || 0);
  const baseInterest = new Decimal(base.interestExpense || 0);
  const baseFx = new Decimal(base.fxAndOtherFinanceNet || 0);
  const baseTax = new Decimal(base.taxExpense || 0);
  const baseDebt = new Decimal((base.shortTermDebt || 0) + (base.longTermDebt || 0));

  const baseGp = baseRev.minus(baseCogs);
  const baseEbit = baseGp.minus(baseOpex);
  const baseEbt = baseEbit.minus(baseInterest).minus(baseFx);
  const baseNet = baseEbt.minus(baseTax);
  const baseOcf = new Decimal(base.operatingCashFlow || 0);

  const volFactor = new Decimal(1).plus(new Decimal(levers.revenueChangePct).div(100));
  const priceFactor = new Decimal(1).plus(new Decimal(levers.priceChangePct).div(100));
  const cogsFactor = new Decimal(1).plus(new Decimal(levers.cogsChangePct).div(100));
  const opexFactor = new Decimal(1).plus(new Decimal(levers.opexChangePct).div(100));

  const scenRev = baseRev.mul(volFactor).mul(priceFactor);
  const scenCogs = baseCogs.mul(volFactor).mul(cogsFactor);
  const scenOpex = baseOpex.mul(opexFactor);

  const avgIntRate = baseDebt.gt(0) ? baseInterest.div(baseDebt) : new Decimal(0);
  const actualDebtReduction = Decimal.min(baseDebt, Decimal.max(0, new Decimal(levers.debtReductionAmount || 0)));
  const interestSavings = actualDebtReduction.mul(avgIntRate);
  const scenInterest = Decimal.max(0, baseInterest.minus(interestSavings));

  const scenGp = scenRev.minus(scenCogs);
  const scenEbit = scenGp.minus(scenOpex);

  const isZeroLevers =
    (levers.revenueChangePct || 0) === 0 &&
    (levers.priceChangePct || 0) === 0 &&
    (levers.cogsChangePct || 0) === 0 &&
    (levers.opexChangePct || 0) === 0 &&
    (levers.debtReductionAmount || 0) === 0 &&
    (levers.dsoImprovementDays || 0) === 0;

  const scenEbt = scenEbit.minus(scenInterest).minus(baseFx);
  let scenTax: Decimal;
  if (isZeroLevers || scenEbt.eq(baseEbt)) {
    // Lock Base Case strictly to the active reporting basis tax expense & Net Profit
    scenTax = baseTax;
  } else if (baseEbt.gt(0) && baseTax.gt(0)) {
    const rawEffTaxRate = baseTax.div(baseEbt);
    if (rawEffTaxRate.lte(0.45)) {
      scenTax = scenEbt.gt(0) ? scenEbt.mul(rawEffTaxRate) : new Decimal(0);
    } else {
      // When unadjusted statutory tax exceeds 45% of adjusted PBT, flex smoothly from exact baseTax at 25% marginal rate
      const marginalDeltaTax = scenEbt.minus(baseEbt).mul(0.25);
      scenTax = Decimal.max(0, baseTax.plus(marginalDeltaTax));
    }
  } else {
    scenTax = scenEbt.gt(0) ? scenEbt.mul(0.22) : new Decimal(0);
  }
  const scenNet = scenEbt.minus(scenTax);

  const dsoCashRelease = scenRev.mul(new Decimal(levers.dsoImprovementDays || 0)).div(365);
  const scenOcf = baseOcf.plus(scenNet.minus(baseNet)).plus(dsoCashRelease);

  const row = (metric: string, b: Decimal, s: Decimal, isPercent = false): ScenarioComparisonRow => {
    const delta = s.minus(b);
    const deltaPct = !isPercent && !b.eq(0) ? delta.div(b.abs()).mul(100).toDecimalPlaces(2).toNumber() : null;
    return {
      metric,
      baseline: b.toDecimalPlaces(2).toNumber(),
      scenario: s.toDecimalPlaces(2).toNumber(),
      delta: delta.toDecimalPlaces(2).toNumber(),
      deltaPct,
      isPercent,
    };
  };

  const baseGm = baseRev.gt(0) ? baseGp.div(baseRev).mul(100) : new Decimal(0);
  const scenGm = scenRev.gt(0) ? scenGp.div(scenRev).mul(100) : new Decimal(0);
  const baseNm = baseRev.gt(0) ? baseNet.div(baseRev).mul(100) : new Decimal(0);
  const scenNm = scenRev.gt(0) ? scenNet.div(scenRev).mul(100) : new Decimal(0);

  return [
    row('Revenue', baseRev, scenRev),
    row('Gross Profit', baseGp, scenGp),
    row('Gross Margin %', baseGm, scenGm, true),
    row('Operating Profit (EBIT)', baseEbit, scenEbit),
    row('Net Profit', baseNet, scenNet),
    row('Net Margin %', baseNm, scenNm, true),
    row('Operating Cash Flow (incl. DSO Impact)', baseOcf, scenOcf),
  ];
}

export interface ScenarioSnapshot {
  key: 'base' | 'bull' | 'bear' | 'custom';
  label: string;
  revenue: number;
  grossProfit: number;
  ebitda: number;
  operatingProfit: number;
  netProfit: number;
  operatingCashFlow: number;
  grossMarginPct: number;
  netMarginPct: number;
}

export interface YoYVarianceRow {
  metric: string;
  prior: number;
  current: number;
  delta: number;
  deltaPct: number | null;
}

export interface ProjectionPoint {
  period: string;
  Base: number;
  Bull: number;
  Bear: number;
  Custom: number;
}

export interface MultiScenarioOutput {
  scenarios: {
    base: ScenarioSnapshot;
    bull: ScenarioSnapshot;
    bear: ScenarioSnapshot;
    custom: ScenarioSnapshot;
  };
  yoyVariance: YoYVarianceRow[];
  revenueTrajectory: ProjectionPoint[];
  netProfitTrajectory: ProjectionPoint[];
}

export interface ExecutiveInsight {
  id: string;
  scope: 'statutory-audit' | 'operational';
  tone: 'strength' | 'watch' | 'risk' | 'opportunity';
  category: string;
  title: string;
  metricBadge: string;
  detail: string;
}

export const BASE_SCENARIO_LEVERS: ScenarioLevers = {
  revenueChangePct: 0,
  priceChangePct: 0,
  cogsChangePct: 0,
  opexChangePct: 0,
  debtReductionAmount: 0,
  dsoImprovementDays: 0,
};

export const BULL_SCENARIO_LEVERS: ScenarioLevers = {
  revenueChangePct: 16,
  priceChangePct: 4,
  cogsChangePct: -4,
  opexChangePct: -3,
  debtReductionAmount: 350000,
  dsoImprovementDays: 15,
};

export const BEAR_SCENARIO_LEVERS: ScenarioLevers = {
  revenueChangePct: -15,
  priceChangePct: -3,
  cogsChangePct: 5,
  opexChangePct: 3,
  debtReductionAmount: 0,
  dsoImprovementDays: -12,
};

function computeScenarioSnapshot(
  base: FinancialDatasetInput,
  levers: ScenarioLevers,
  key: ScenarioSnapshot['key'],
  label: string
): ScenarioSnapshot {
  const rows = runScenarioModel(base, levers);
  const pick = (name: string) => rows.find((r) => r.metric === name)?.scenario ?? 0;
  const ebit = pick('Operating Profit (EBIT)');
  const da = base.depreciationAmortization || 0;
  return {
    key,
    label,
    revenue: pick('Revenue'),
    grossProfit: pick('Gross Profit'),
    ebitda: Number((ebit + da).toFixed(2)),
    operatingProfit: ebit,
    netProfit: pick('Net Profit'),
    operatingCashFlow: pick('Operating Cash Flow (incl. DSO Impact)'),
    grossMarginPct: pick('Gross Margin %'),
    netMarginPct: pick('Net Margin %'),
  };
}

export function runMultiScenarioComparison(
  base: FinancialDatasetInput,
  customLevers: ScenarioLevers
): MultiScenarioOutput {
  const baseSnap = computeScenarioSnapshot(base, BASE_SCENARIO_LEVERS, 'base', 'Base Case');
  const bullSnap = computeScenarioSnapshot(base, BULL_SCENARIO_LEVERS, 'bull', 'Bull / Optimistic');
  const bearSnap = computeScenarioSnapshot(base, BEAR_SCENARIO_LEVERS, 'bear', 'Bear / Stress');
  const customSnap = computeScenarioSnapshot(base, customLevers, 'custom', 'Custom What-If');

  const priorGp = (base.priorRevenue || 0) - (base.priorCogs || 0);
  const currGp = (base.revenue || 0) - (base.cogs || 0);
  const currNet =
    currGp -
    (base.operatingExpenses || 0) -
    (base.interestExpense || 0) -
    (base.fxAndOtherFinanceNet || 0) -
    (base.taxExpense || 0);

  const makeYoY = (metric: string, prior: number, current: number): YoYVarianceRow => {
    const delta = Number((current - prior).toFixed(2));
    const deltaPct = prior !== 0 ? Number(((delta / Math.abs(prior)) * 100).toFixed(2)) : null;
    return { metric, prior: Number(prior.toFixed(2)), current: Number(current.toFixed(2)), delta, deltaPct };
  };

  const yoyVariance: YoYVarianceRow[] = [
    makeYoY('Revenue', base.priorRevenue || 0, base.revenue || 0),
    makeYoY('COGS', base.priorCogs || 0, base.cogs || 0),
    makeYoY('Gross Profit', priorGp, currGp),
    makeYoY('Operating Expenses', base.priorOperatingExpenses || 0, base.operatingExpenses || 0),
    makeYoY('Net Profit', base.priorNetProfit || 0, currNet),
  ];

  const growthFrom = (y1: number, y0: number, clampMin: number, clampMax: number) => {
    if (y0 <= 0) return 0.05;
    const raw = (y1 - y0) / y0;
    return Math.max(clampMin, Math.min(clampMax, raw));
  };

  const baseG = Math.max(0.03, Math.min(0.12, base.priorRevenue > 0 ? (base.revenue - base.priorRevenue) / base.priorRevenue : 0.06));
  const bullG = growthFrom(bullSnap.revenue, baseSnap.revenue, 0.08, 0.32);
  const bearG = growthFrom(bearSnap.revenue, baseSnap.revenue, -0.22, -0.02);
  const custG = growthFrom(customSnap.revenue, baseSnap.revenue, -0.3, 0.4);

  const projRev = (y0: number, y1: number, g: number, yr: number) => {
    if (yr === 0) return Number(y0.toFixed(0));
    if (yr === 1) return Number(y1.toFixed(0));
    return Number((y1 * Math.pow(1 + g * (yr === 2 ? 0.85 : 0.75), yr - 1)).toFixed(0));
  };

  const projNet = (revVal: number, marginPct: number, yr: number, bonusMarginBps: number) => {
    const effMargin = (marginPct + (yr > 1 ? bonusMarginBps * (yr - 1) : 0)) / 100;
    return Number((revVal * effMargin).toFixed(0));
  };

  const years = ['Y0 Actual', 'Y1 Forecast', 'Y2 Forecast', 'Y3 Forecast'];
  const revenueTrajectory: ProjectionPoint[] = years.map((period, yr) => ({
    period,
    Base: projRev(baseSnap.revenue, baseSnap.revenue * (1 + baseG), baseG, yr),
    Bull: projRev(baseSnap.revenue, bullSnap.revenue, bullG, yr),
    Bear: projRev(baseSnap.revenue, bearSnap.revenue, bearG, yr),
    Custom: projRev(baseSnap.revenue, customSnap.revenue, custG, yr),
  }));

  const netProfitTrajectory: ProjectionPoint[] = years.map((period, yr) => {
    const r = revenueTrajectory[yr];
    return {
      period,
      Base: yr === 0 ? Math.round(baseSnap.netProfit) : projNet(r.Base, baseSnap.netMarginPct, yr, 0.35),
      Bull: yr === 0 ? Math.round(baseSnap.netProfit) : yr === 1 ? Math.round(bullSnap.netProfit) : projNet(r.Bull, bullSnap.netMarginPct, yr, 0.8),
      Bear: yr === 0 ? Math.round(baseSnap.netProfit) : yr === 1 ? Math.round(bearSnap.netProfit) : projNet(r.Bear, bearSnap.netMarginPct, yr, -0.5),
      Custom: yr === 0 ? Math.round(baseSnap.netProfit) : yr === 1 ? Math.round(customSnap.netProfit) : projNet(r.Custom, customSnap.netMarginPct, yr, 0.4),
    };
  });

  return {
    scenarios: {
      base: baseSnap,
      bull: bullSnap,
      bear: bearSnap,
      custom: customSnap,
    },
    yoyVariance,
    revenueTrajectory,
    netProfitTrajectory,
  };
}

export function generateExecutiveInsights(
  dataset: FinancialDatasetInput,
  analysis: FinancialAnalysisOutput,
  multiScenario: MultiScenarioOutput,
  covenantEval?: CovenantEvaluationResult
): ExecutiveInsight[] {
  const c = dataset.currency || 'USD';
  const insights: ExecutiveInsight[] = [];

  // STATUTORY AUDIT, COVENANT & MATERIALITY INSIGHTS (strictly separated from operational metrics)
  if (covenantEval && (covenantEval.hasEventOfDefault || covenantEval.hasCovenantBreach)) {
    insights.push({
      id: 'exec-covenant-breach',
      scope: 'statutory-audit',
      tone: 'risk',
      category: 'Statutory Covenant & IAS 1.74 Alert',
      title: covenantEval.hasEventOfDefault
        ? 'Event of Default & IAS 1.74 Debt Reclassification'
        : 'Loan Covenant Breach Detected',
      metricBadge: covenantEval.opinionTrigger,
      detail: covenantEval.summaryBanner,
    });
  }

  if (covenantEval && (covenantEval.exceedsOverallMateriality || covenantEval.exceedsPerformanceMateriality)) {
    insights.push({
      id: 'exec-sud-materiality',
      scope: 'statutory-audit',
      tone: covenantEval.exceedsOverallMateriality ? 'risk' : 'watch',
      category: 'ISA 320 / 450 Unadjusted Differences (SUD)',
      title: covenantEval.exceedsOverallMateriality
        ? `Unadjusted SUD (${covenantEval.sudToOverallMaterialityMultiple}x OM) Exceeds Overall Materiality`
        : 'Unadjusted SUD Exceeds Performance Materiality',
      metricBadge: formatMoney(covenantEval.unadjustedMisstatementsTotal, c),
      detail: `Remaining unbooked audit differences total ${formatMoney(covenantEval.unadjustedMisstatementsTotal, c)} vs. Performance Materiality of ${formatMoney(covenantEval.performanceMateriality, c)} and Overall Materiality of ${formatMoney(covenantEval.overallMateriality, c)} -> ${covenantEval.opinionTrigger}.`,
    });
  }

  // OPERATIONAL & WORKING-CAPITAL OBSERVATIONS
  const revYoY = multiScenario.yoyVariance.find((r) => r.metric === 'Revenue');
  const netYoY = multiScenario.yoyVariance.find((r) => r.metric === 'Net Profit');
  const gmRatio = analysis.ratios.find((r) => r.id === 'gross-margin');
  const currRatio = analysis.ratios.find((r) => r.id === 'current-ratio');
  const deRatio = analysis.ratios.find((r) => r.id === 'debt-to-equity');
  const icRatio = analysis.ratios.find((r) => r.id === 'interest-coverage');
  const dsoRatio = analysis.ratios.find((r) => r.id === 'dso');
  const dioRatio = analysis.ratios.find((r) => r.id === 'dio');
  const dpoRatio = analysis.ratios.find((r) => r.id === 'dpo');

  if (revYoY && revYoY.deltaPct !== null && dataset.priorRevenue > 0) {
    insights.push({
      id: 'exec-yoy-growth',
      scope: 'operational',
      tone: revYoY.deltaPct >= 5 && (netYoY?.deltaPct ?? 0) >= 0 ? 'strength' : revYoY.deltaPct >= 0 ? 'watch' : 'risk',
      category: 'Operational Earnings & Margin',
      title:
        revYoY.deltaPct >= 0
          ? `Top-line grew +${revYoY.deltaPct}% YoY`
          : `Revenue contracted ${revYoY.deltaPct}% YoY`,
      metricBadge: `${revYoY.deltaPct >= 0 ? '+' : ''}${revYoY.deltaPct}% Rev`,
      detail:
        netYoY && netYoY.deltaPct !== null && netYoY.deltaPct < revYoY.deltaPct - 5
          ? `Net profit changed ${netYoY.deltaPct}% (${formatMoney(netYoY.delta, c)}), lagging revenue growth due to cost pressure. Gross Margin sits at ${gmRatio?.formatted ?? 'N/A'}.`
          : `Revenue reached ${formatMoney(analysis.summary.revenue, c)} with EBIT of ${formatMoney(analysis.summary.operatingProfit, c)} and Net Profit of ${formatMoney(analysis.summary.netProfit, c)}.`,
    });
  } else {
    insights.push({
      id: 'exec-earnings-summary',
      scope: 'operational',
      tone: analysis.summary.profitBeforeTax > 0 ? 'strength' : 'risk',
      category: 'Operational Earnings Roll-Up',
      title: `Gross Margin ${gmRatio?.formatted ?? 'N/A'} | EBIT ${formatMoney(analysis.summary.operatingProfit, c)}`,
      metricBadge: `PBT ${formatMoney(analysis.summary.profitBeforeTax, c)}`,
      detail: `Revenue ${formatMoney(analysis.summary.revenue, c)} less COGS ${formatMoney(analysis.summary.cogs, c)} yields Gross Profit ${formatMoney(analysis.summary.grossProfit, c)}. After OpEx (${formatMoney(analysis.summary.operatingExpenses, c)}) and Finance/FX (${formatMoney(analysis.summary.interestExpense + analysis.summary.fxAndOtherFinanceNet, c)}), Net Profit is ${formatMoney(analysis.summary.netProfit, c)}.`,
    });
  }

  insights.push({
    id: 'exec-working-capital-cycle',
    scope: 'operational',
    tone: analysis.summary.workingCapital >= 0 && (currRatio?.value ?? 0) >= 1.5 ? 'strength' : analysis.summary.workingCapital < 0 ? 'risk' : 'watch',
    category: 'Working-Capital Efficiency (DSO / DIO / DPO)',
    title: analysis.summary.workingCapital >= 0 ? 'Positive Working Capital Position' : 'Working Capital Deficit Detected',
    metricBadge: `CR ${currRatio?.formatted ?? 'N/A'}`,
    detail: `Working Capital is ${formatMoney(analysis.summary.workingCapital, c)} (Unrestricted Cash ${formatMoney(analysis.summary.unrestrictedCash, c)}; Current Liabilities ${formatMoney(analysis.summary.totalCurrentLiabilities, c)}). Cycle: DSO ${dsoRatio?.formatted ?? 'N/A'}, DIO ${dioRatio?.formatted ?? 'N/A'}, DPO ${dpoRatio?.formatted ?? 'N/A'}.`,
  });

  insights.push({
    id: 'exec-leverage',
    scope: 'operational',
    tone: (deRatio?.value ?? 0) <= 1.25 && (icRatio?.value ?? 10) >= 5.25 ? 'strength' : (icRatio?.value ?? 10) < 3.5 || (deRatio?.value ?? 0) > 2.0 ? 'risk' : 'watch',
    category: 'Capital Structure & Coverage',
    title: (icRatio?.value ?? 10) < 5.25 ? 'Tight Interest Coverage Headroom' : 'Balanced Capital Leverage',
    metricBadge: `IC ${icRatio?.formatted ?? 'N/A'}`,
    detail: `Total Debt is ${formatMoney(analysis.summary.totalDebt, c)} against Total Equity of ${formatMoney(analysis.summary.totalEquity, c)} (Debt/Equity ${deRatio?.formatted ?? 'N/A'}), with Gross Interest Expense of ${formatMoney(dataset.interestExpense, c)}.`,
  });

  const bullDelta = multiScenario.scenarios.bull.netProfit - multiScenario.scenarios.base.netProfit;
  const bearNet = multiScenario.scenarios.bear.netProfit;
  insights.push({
    id: 'exec-scenario-resilience',
    scope: 'operational',
    tone: bearNet > 0 ? 'opportunity' : 'risk',
    category: 'Scenario Resilience (Base / Bull / Bear)',
    title: bearNet > 0 ? 'Profitable Under Bear Stress' : 'Negative Earnings Under Bear Stress',
    metricBadge: `Bull ${bullDelta >= 0 ? '+' : ''}${formatMoney(bullDelta, c)}`,
    detail: `Bull case expands Net Profit to ${formatMoney(multiScenario.scenarios.bull.netProfit, c)} (${multiScenario.scenarios.bull.netMarginPct}% margin), while a -15% volume Bear stress moves Net Profit to ${formatMoney(bearNet, c)}.`,
  });

  return insights;
}
