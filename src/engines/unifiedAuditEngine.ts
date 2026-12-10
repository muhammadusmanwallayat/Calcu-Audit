import Decimal from 'decimal.js';
import type { FsCategory, TrialBalanceRow } from './audit';
import {
  getFindingStandardCitation,
  type FrameworkBundleId,
  type StandardCitationTopic,
} from './standardsRegistry';

// ============================================================================
// CALCUAUDIT — UNIFIED SINGLE-SOURCE-OF-TRUTH ACCOUNTING & AUDIT ENGINE (D1-D10)
// Deterministic Decimal.js engine for ANY entity, ANY Trial Balance, ANY AJEs.
// Zero hardcoded client figures. Every screen, report & export reads from here.
// ============================================================================

export type ReportingBasisId =
  | 'CLIENT_DRAFT'
  | 'POST_BOOKED'
  | 'FULLY_ADJUSTED_PRO_FORMA'
  | 'AUDIT_RISK_PRO_FORMA';

export type WaiverTiming = 'none' | 'before-reporting-date' | 'after-reporting-date';
export type DsoReceivablesBasis = 'net' | 'gross';
export type PeriodBalanceBasis = 'year-end' | 'average';

export interface UnifiedAjeLine {
  accountCode: string;
  accountName: string;
  fsCategory: FsCategory;
  debit: number;
  credit: number;
  lineMemo?: string;
}

export interface UnifiedAjeEntry {
  ajeId: string;
  title: string;
  area: string;
  standardTopic: StandardCitationTopic;
  customStandardRef?: string;
  status: 'Booked' | 'Unbooked';
  isClassificationOnly?: boolean; // e.g., AJE-07 restricted cash reclass (0 P&L impact, tracked separately on SUD)
  rationale: string;
  lines: UnifiedAjeLine[];
}

export interface EclAgingBucket {
  id: string;
  label: string;
  grossAmount: number;
  lossRatePct: number;
}

export interface UnifiedCovenantConfig {
  minUnrestrictedCash?: number;
  minInterestCoverage?: number;
  maxDebtToEquity?: number;
  waiverTiming: WaiverTiming;
  waiverGraceMonths?: number; // IAS 1.75 requires >= 12 months grace at reporting date
  covenantTestDate?: string;
  covenantCashDefinition?: string;
  contractualCashClaims?: number; // D9: default 0 unless explicitly entered by user
  loanAgreementProvided?: boolean;
}

export interface UnifiedEngineSettings {
  frameworkBundle: FrameworkBundleId;
  currency: string;
  reportingPeriodLabel: string;
  reportingPeriodEnd: string;
  entityName: string;
  engagementRef?: string;
  sourceDataLabel?: string;

  // D4: Tax-effect adjustments
  taxEffectAdjustments: boolean;
  statutoryTaxRatePct?: number; // Default derived from Draft TB (8010 / Draft PBT) if > 0

  // D3: Working capital ratio configuration
  dsoReceivablesBasis: DsoReceivablesBasis;
  periodBalanceBasis: PeriodBalanceBasis;
  openingBalances?: {
    netReceivables?: number;
    grossReceivables?: number;
    inventory?: number;
    tradePayables?: number;
    totalAssets?: number;
    totalEquity?: number;
    accumulatedAmortization?: number;
  };
  explicitOperatingCashFlow?: number | null; // D9: Only used if explicitly uploaded/entered

  // D10: Configurable EBIT & Interest definitions
  ebitFormulaMode: 'standard_pbt_plus_finance' | 'operating_before_fx';
  includeFxInInterestCoverageDenominator?: boolean;

  // Materiality inputs (ISA 320)
  materialityBenchmarkPct?: number; // default 5% of Draft PBT
  performanceMaterialityPct?: number; // default 70% of OM
  trivialThresholdPct?: number; // default 5% of OM

  // D7: Reviewer pervasiveness override
  reviewerPervasivenessOverride?: boolean | null;

  // D6: Optional ECL Aging Matrix
  eclAgingMatrix?: EclAgingBucket[];

  // D10: Data completeness flags
  missingAuditSections?: string[];
}

export interface UnifiedEngineInput {
  draftTrialBalance: TrialBalanceRow[];
  ajes: UnifiedAjeEntry[];
  covenants: UnifiedCovenantConfig;
  settings: UnifiedEngineSettings;
}

export interface BasisCovenantTest {
  id: string;
  name: string;
  formula: string;
  thresholdLabel: string;
  actualValue: number | null;
  actualFormatted: string;
  status: 'PASS' | 'BREACH' | 'NOT_APPLICABLE';
  standardRef: string;
  detail: string;
}

export interface BasisRatioMetric {
  id: string;
  name: string;
  value: number | null;
  formatted: string;
  formula: string;
  status: 'OK' | 'WARNING' | 'CRITICAL' | 'INPUT_REQUIRED';
}

export interface BasisTrialBalanceLine {
  accountCode: string;
  accountName: string;
  fsCategory: FsCategory;
  debit: number;
  credit: number;
  appliedAjeIds: string[];
}

export interface BasisSnapshot {
  basisId: ReportingBasisId;
  label: string;
  shortLabel: string;
  isProForma: boolean;
  basisDescription: string;

  // Trial balance integrity
  trialBalance: BasisTrialBalanceLine[];
  tbTotalDebits: number;
  tbTotalCredits: number;
  tbDifference: number;
  tbBalanced: boolean;

  // Income Statement
  revenue: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  depreciationExpense: number;
  amortizationExpense: number | null;
  amortizationStatus: string;
  ebit: number;
  ebitda: number;
  ebitDefinition: string;
  interestExpense: number;
  fxAndOtherFinance: number;
  profitBeforeTax: number;

  // D4: Dual Tax Presentation
  taxExpensePreTaxEffect: number;
  netProfitPreTaxEffect: number;
  effectiveTaxRatePreTaxEffectPct: number | null;
  taxRateMovedWarning: string | null;

  taxEffectAppliedAmount: number;
  taxExpenseTaxEffected: number;
  netProfitTaxEffected: number;
  effectiveTaxRateTaxEffectedPct: number | null;
  deferredTaxDeductibilityFlag: string | null;

  // Balance Sheet (Pre-Tax-Effect primary ledger values + Tax-Effected equity option)
  unrestrictedCash: number;
  restrictedCashNonCurrent: number;
  grossTradeReceivables: number;
  allowanceForEcl: number;
  netTradeReceivables: number;
  inventory: number;
  otherCurrentAssets: number;
  currentAssets: number;
  nonCurrentAssets: number;
  totalAssets: number;

  tradePayables: number;
  accruedAndOtherCurrentLiabilities: number;
  shortTermBorrowingsBeforeReclass: number;
  ias174DebtReclassifiedAmount: number;
  currentLiabilities: number;
  longTermDebtRemaining: number;
  otherNonCurrentLiabilities: number;
  nonCurrentLiabilities: number;
  totalLiabilities: number;

  openingEquity: number;
  totalEquityPreTaxEffect: number;
  totalEquityTaxEffected: number;
  balanceSheetDifference: number;
  balanceSheetBalanced: boolean;

  // D1 Assertion verification
  currentPlusNonCurrentEqualsTotalLiab: boolean;
  currentLiabLeqTotalLiab: boolean;

  // Liquidity & Solvency
  workingCapital: number;
  currentRatio: number | null;
  quickRatio: number | null;
  debtToEquity: number | null;
  totalLiabilitiesToEquity: number | null;
  interestCoverage: number | null;

  // D3 & D9 Cash Flow & Ratios
  operatingCashFlow: number | null;
  operatingCashFlowStatus: string;
  cashConversionRatio: number | null;
  ratios: BasisRatioMetric[];

  // D2 & D8 Covenant tests for THIS specific basis
  covenantTests: BasisCovenantTest[];
  hasCovenantBreach: boolean;
  waiverDisclosureNote: string | null;
  covenantCashClaimsDeducted: number;
}

export interface SudScheduleItem {
  ajeId: string;
  title: string;
  area: string;
  standardRef: string;
  isClassificationOnly: boolean;
  pbtImpact: number;
  absoluteAmount: number;
  affectedFsLines: string[];
}

export interface EclAssessmentResult {
  adjustedGrossReceivables: number;
  bookedAllowanceBeforeAdjustment: number;
  adjustedAllowanceAfterAdjustment: number;
  agingMatrixTotalGross: number | null;
  agingMatrixComputedEcl: number | null;
  agingMatrixShortfallVsBooked: number | null;
  baseMatchesAdjustedLedger: boolean;
  mismatchWarning: string | null;
  standardRef: string;
  buckets: (EclAgingBucket & { computedEcl: number })[];
}

export interface MaterialityAssessmentResult {
  benchmark: string;
  draftPbt: number;
  overallMateriality: number;
  performanceMateriality: number;
  clearlyTrivialThreshold: number;
  // D10 Optional Revisit on Adjusted PBT
  revisitedOnAdjustedPbt: {
    isOptionalPartnerJudgment: true;
    adjustedPbt: number;
    overallMateriality: number;
    performanceMateriality: number;
    clearlyTrivialThreshold: number;
    materialityDropPct: number;
    note: string;
  };
}

export interface UnifiedOpinionResult {
  opinionType: 'Unmodified' | 'Qualified' | 'Adverse' | 'Disclaimer';
  opinionHeading: string;
  indicativeLabel: string; // D7: "Indicative opinion — subject to engagement partner judgment"
  standardRef: string;
  goingConcernRef: string;
  goingConcernMaterialUncertainty: boolean;
  goingConcernParagraph: string;
  quantitativeSudTotal: number;
  classificationSudTotal: number;
  combinedSudIncludingClassification: number;
  sudMultipleOfOm: number;
  sudPctOfPostBookedPbt: number | null;
  sudPctOfTotalAssets: number | null;
  affectedFsLinesCount: number;
  pervasivenessIndicators: string[];
  isPervasive: boolean;
  fixedPackageStatusBanner: string; // D7: "Applied in pro-forma: X of Y | Booked by client: A of Y | Remaining unbooked: B ($amount)"
  rationale: string;
}

export interface ScenarioAssumptionRow {
  scenarioKey: 'base' | 'bull' | 'bear' | 'custom';
  label: string;
  revenueGrowthPct: number;
  cogsDeltaPct: number;
  opexDeltaPct: number;
  cashShockAmount: number;
  interestDeltaPct: number;
}

export interface ScenarioCovenantResult {
  scenarioKey: 'base' | 'bull' | 'bear' | 'custom';
  label: string;
  assumptions: ScenarioAssumptionRow;
  revenue: number;
  grossProfit: number;
  ebit: number;
  interestExpense: number;
  profitBeforeTax: number;
  netProfit: number;
  projectedUnrestrictedCash: number;
  interestCoverage: number | null;
  interestCoverageStatus: 'PASS' | 'BREACH' | 'NOT_APPLICABLE';
  unrestrictedCashStatus: 'PASS' | 'BREACH' | 'NOT_APPLICABLE';
  overallCovenantStatus: 'PASS' | 'BREACH';
}

export interface DataCompletenessItem {
  id: string;
  item: string;
  status: 'Provided' | 'Missing';
  impactIfMissing: string;
}

export interface UnifiedAuditEngineOutput {
  metadata: {
    entityName: string;
    engagementRef: string;
    reportingPeriodLabel: string;
    reportingPeriodEnd: string;
    currency: string;
    frameworkBundle: FrameworkBundleId;
    sourceDataLabel: string;
    standingDisclaimer: string;
  };
  bases: {
    clientDraft: BasisSnapshot;
    postBooked: BasisSnapshot;
    fullyAdjustedProForma: BasisSnapshot;
    auditRiskProForma: BasisSnapshot;
  };
  materiality: MaterialityAssessmentResult;
  sudSchedule: {
    quantitativeItems: SudScheduleItem[];
    classificationItems: SudScheduleItem[];
    quantitativeSudTotal: number;
    classificationSudTotal: number;
    combinedTotalWithClassification: number;
    sudMultipleOfOm: number;
    bookedAjesCount: number;
    bookedAjesPbtImpact: number;
    unbookedAjesCount: number;
    totalAjesCount: number;
  };
  eclAssessment: EclAssessmentResult;
  opinion: UnifiedOpinionResult;
  scenarios: ScenarioCovenantResult[];
  dataCompleteness: DataCompletenessItem[];
  citations: Record<StandardCitationTopic, ReturnType<typeof getFindingStandardCitation>>;
}

export const STANDING_ANALYTICAL_DISCLAIMER =
  'Analytical aid. Not an audit opinion, legal or financial advice. Professional judgment is required.';

const round2 = (d: Decimal): number => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
const round1 = (d: Decimal): number => d.toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber();

/**
 * Standardizes restricted non-current cash label while keeping universal account naming intact.
 */
function normalizeAccountName(_code: string, name: string, fsCategory: FsCategory): string {
  if (fsCategory === 'Restricted Cash (Non-Current)' && /restricted\s*cash/i.test(name)) {
    return 'Non-Current Restricted Cash';
  }
  return name;
}

/**
 * Applies a set of balanced AJEs to a base Trial Balance without ANY unexplained plugs.
 * Preserves exact line-level multi-account splits.
 */
function applyAjesToTrialBalance(
  baseTb: TrialBalanceRow[],
  ajes: UnifiedAjeEntry[]
): BasisTrialBalanceLine[] {
  const map = new Map<string, BasisTrialBalanceLine>();
  const order: string[] = [];

  for (const row of baseTb) {
    const key = row.accountCode.trim();
    if (!map.has(key)) {
      order.push(key);
      map.set(key, {
        accountCode: key,
        accountName: normalizeAccountName(key, row.accountName, row.fsCategory),
        fsCategory: row.fsCategory,
        debit: round2(new Decimal(row.debit || 0)),
        credit: round2(new Decimal(row.credit || 0)),
        appliedAjeIds: [],
      });
    } else {
      const existing = map.get(key)!;
      existing.debit = round2(new Decimal(existing.debit).plus(row.debit || 0));
      existing.credit = round2(new Decimal(existing.credit).plus(row.credit || 0));
    }
  }

  for (const aje of ajes) {
    // Validate double-entry balance on every AJE before posting
    const ajeDr = aje.lines.reduce((s, l) => s.plus(l.debit || 0), new Decimal(0));
    const ajeCr = aje.lines.reduce((s, l) => s.plus(l.credit || 0), new Decimal(0));
    if (ajeDr.minus(ajeCr).abs().gt(0.01)) {
      throw new Error(
        `Unbalanced AJE ${aje.ajeId} (${aje.title}): Dr ${ajeDr.toFixed(2)} != Cr ${ajeCr.toFixed(2)}`
      );
    }

    for (const line of aje.lines) {
      const key = line.accountCode.trim();
      if (!map.has(key)) {
        order.push(key);
        map.set(key, {
          accountCode: key,
          accountName: normalizeAccountName(key, line.accountName, line.fsCategory),
          fsCategory: line.fsCategory,
          debit: 0,
          credit: 0,
          appliedAjeIds: [],
        });
      }
      const target = map.get(key)!;
      // Net debit/credit cleanly on each account line (preserving natural balance side)
      const currentNetDr = new Decimal(target.debit).minus(target.credit);
      const nextNetDr = currentNetDr.plus(line.debit || 0).minus(line.credit || 0);
      if (nextNetDr.gte(0)) {
        target.debit = round2(nextNetDr);
        target.credit = 0;
      } else {
        target.debit = 0;
        target.credit = round2(nextNetDr.abs());
      }
      if (!target.appliedAjeIds.includes(aje.ajeId)) {
        target.appliedAjeIds.push(aje.ajeId);
      }
    }
  }

  return order.map((k) => map.get(k)!);
}

/**
 * Computes a complete, self-contained financial snapshot for ONE reporting basis,
 * running covenant tests strictly inside THIS basis (D2) and enforcing D1 assertions.
 */
function buildBasisSnapshot(params: {
  basisId: ReportingBasisId;
  label: string;
  shortLabel: string;
  isProForma: boolean;
  basisDescription: string;
  baseTb: TrialBalanceRow[];
  ajesToApply: UnifiedAjeEntry[];
  covenants: UnifiedCovenantConfig;
  settings: UnifiedEngineSettings;
  draftTaxRateDecimal: Decimal;
  draftPbt: Decimal | null;
}): BasisSnapshot {
  const { covenants, settings } = params;
  const fw = settings.frameworkBundle;

  // Step 1: Apply explicit AJEs to TB
  let tbLines = applyAjesToTrialBalance(params.baseTb, params.ajesToApply);

  // Helper to aggregate net balance (Dr - Cr) for debit-normal accounts or (Cr - Dr) for credit-normal
  const summarizeTb = (lines: BasisTrialBalanceLine[]) => {
    let revenue = new Decimal(0);
    let cogs = new Decimal(0);
    let opex = new Decimal(0);
    let depreciationExpense = new Decimal(0);
    let amortizationExpenseDirect = new Decimal(0);
    let hasAmortizationAccount = false;
    let interestExpense = new Decimal(0);
    let fxAndOtherFinance = new Decimal(0);
    let taxExpense = new Decimal(0);

    let unrestrictedCash = new Decimal(0);
    let restrictedCashNonCurrent = new Decimal(0);
    let grossTradeReceivables = new Decimal(0);
    let allowanceForEcl = new Decimal(0);
    let inventory = new Decimal(0);
    let otherCurrentAssets = new Decimal(0);
    let nonCurrentAssetsOther = new Decimal(0);
    let accumAmortizationBalance = new Decimal(0);
    let hasAccumAmortAccount = false;

    let tradePayables = new Decimal(0);
    let accruedAndOtherCurrentLiabilities = new Decimal(0);
    let shortTermBorrowings = new Decimal(0);
    let longTermDebt = new Decimal(0);
    let otherNonCurrentLiabilities = new Decimal(0);
    let openingEquity = new Decimal(0);

    let totalDebits = new Decimal(0);
    let totalCredits = new Decimal(0);

    for (const r of lines) {
      const dr = new Decimal(r.debit || 0);
      const cr = new Decimal(r.credit || 0);
      totalDebits = totalDebits.plus(dr);
      totalCredits = totalCredits.plus(cr);

      const netDr = dr.minus(cr);
      const netCr = cr.minus(dr);
      const code = r.accountCode.trim();
      const nameLower = r.accountName.toLowerCase();

      switch (r.fsCategory) {
        case 'Revenue':
          revenue = revenue.plus(netCr);
          break;
        case 'Cost of Sales':
          cogs = cogs.plus(netDr);
          break;
        case 'Operating Expenses':
          opex = opex.plus(netDr);
          if (/depreciat/.test(nameLower)) {
            depreciationExpense = depreciationExpense.plus(netDr);
          }
          if (/amorti[sz]/.test(nameLower)) {
            amortizationExpenseDirect = amortizationExpenseDirect.plus(netDr);
            hasAmortizationAccount = true;
          }
          break;
        case 'Finance Costs':
          if (/interest|borrowing\s*cost/.test(nameLower) && !/fx|foreign|exchange|other/.test(nameLower)) {
            interestExpense = interestExpense.plus(netDr);
          } else {
            fxAndOtherFinance = fxAndOtherFinance.plus(netDr);
          }
          break;
        case 'Income Tax':
          taxExpense = taxExpense.plus(netDr);
          break;
        case 'Cash & Equivalents':
          unrestrictedCash = unrestrictedCash.plus(netDr);
          break;
        case 'Restricted Cash (Non-Current)':
          restrictedCashNonCurrent = restrictedCashNonCurrent.plus(netDr);
          break;
        case 'Trade Receivables':
          if (/allowance|ecl|cecl|credit\s*loss|provision|bad\s*debt|doubtful/.test(nameLower)) {
            allowanceForEcl = allowanceForEcl.plus(netCr);
          } else {
            grossTradeReceivables = grossTradeReceivables.plus(netDr);
          }
          break;
        case 'Inventory':
          inventory = inventory.plus(netDr);
          break;
        case 'Other Current Assets':
          otherCurrentAssets = otherCurrentAssets.plus(netDr);
          break;
        case 'Property, Plant & Equipment':
        case 'Intangible & R&D Assets':
          nonCurrentAssetsOther = nonCurrentAssetsOther.plus(netDr);
          if (/accumulated\s*amorti[sz]/.test(nameLower)) {
            accumAmortizationBalance = accumAmortizationBalance.plus(netCr);
            hasAccumAmortAccount = true;
          }
          break;
        case 'Trade Payables':
          tradePayables = tradePayables.plus(netCr);
          break;
        case 'Other Current Liabilities':
          accruedAndOtherCurrentLiabilities = accruedAndOtherCurrentLiabilities.plus(netCr);
          break;
        case 'Short-Term Borrowings':
          shortTermBorrowings = shortTermBorrowings.plus(netCr);
          break;
        case 'Long-Term Debt':
          longTermDebt = longTermDebt.plus(netCr);
          break;
        case 'Other Non-Current Liabilities':
          otherNonCurrentLiabilities = otherNonCurrentLiabilities.plus(netCr);
          break;
        case 'Share Capital & Reserves':
          openingEquity = openingEquity.plus(netCr);
          break;
      }
    }

    const grossProfit = revenue.minus(cogs);
    const operatingProfit = grossProfit.minus(opex);
    const pbt = operatingProfit.minus(interestExpense).minus(fxAndOtherFinance);
    const ebit =
      settings.ebitFormulaMode === 'operating_before_fx'
        ? operatingProfit
        : pbt.plus(interestExpense).plus(fxAndOtherFinance);

    return {
      revenue,
      cogs,
      grossProfit,
      opex,
      depreciationExpense,
      amortizationExpenseDirect,
      hasAmortizationAccount,
      accumAmortizationBalance,
      hasAccumAmortAccount,
      interestExpense,
      fxAndOtherFinance,
      pbt,
      ebit,
      taxExpense,
      unrestrictedCash,
      restrictedCashNonCurrent,
      grossTradeReceivables,
      allowanceForEcl,
      netTradeReceivables: grossTradeReceivables.minus(allowanceForEcl),
      inventory,
      otherCurrentAssets,
      nonCurrentAssetsOther,
      tradePayables,
      accruedAndOtherCurrentLiabilities,
      shortTermBorrowings,
      longTermDebt,
      otherNonCurrentLiabilities,
      openingEquity,
      totalDebits,
      totalCredits,
    };
  };

  // Step 2: Preliminary summary BEFORE IAS 1.74 covenant test for THIS basis
  const prelim = summarizeTb(tbLines);

  // Step 3: D2 & D8 Covenant Evaluation INSIDE THIS BASIS ONLY
  const covenantTests: BasisCovenantTest[] = [];
  let hasCovenantBreach = false;

  const cashClaims = new Decimal(Math.max(0, covenants.contractualCashClaims || 0));
  const testedUnrestrictedCash = prelim.unrestrictedCash.minus(cashClaims);
  const debtCitation = getFindingStandardCitation('debt_covenant_reclassification', fw);

  if (covenants.minUnrestrictedCash !== undefined && covenants.minUnrestrictedCash > 0) {
    const floor = new Decimal(covenants.minUnrestrictedCash);
    const breached = testedUnrestrictedCash.lt(floor);
    if (breached) hasCovenantBreach = true;
    covenantTests.push({
      id: 'cov-unrestricted-cash',
      name: 'Minimum Unrestricted Cash Covenant',
      formula: cashClaims.gt(0)
        ? 'Unrestricted Cash - Explicit Contractual Cash Claims >= Covenant Floor'
        : 'Unrestricted Cash >= Covenant Floor',
      thresholdLabel: `>= ${covenants.minUnrestrictedCash.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      actualValue: round2(testedUnrestrictedCash),
      actualFormatted: round2(testedUnrestrictedCash).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      status: breached ? 'BREACH' : 'PASS',
      standardRef: debtCitation.primaryRef,
      detail: breached
        ? `Unrestricted cash (${round2(testedUnrestrictedCash).toLocaleString('en-US', { minimumFractionDigits: 2 })}) is below covenant floor (${covenants.minUnrestrictedCash.toLocaleString('en-US', { minimumFractionDigits: 2 })}) on ${params.shortLabel} basis.`
        : `Unrestricted cash (${round2(testedUnrestrictedCash).toLocaleString('en-US', { minimumFractionDigits: 2 })}) satisfies the covenant floor (${covenants.minUnrestrictedCash.toLocaleString('en-US', { minimumFractionDigits: 2 })}) on ${params.shortLabel} basis.`,
    });
  }

  const icDenom = settings.includeFxInInterestCoverageDenominator
    ? prelim.interestExpense.plus(prelim.fxAndOtherFinance)
    : prelim.interestExpense;
  const prelimIc = icDenom.gt(0) ? prelim.ebit.div(icDenom) : null;

  if (covenants.minInterestCoverage !== undefined && covenants.minInterestCoverage > 0) {
    const floor = new Decimal(covenants.minInterestCoverage);
    const breached = prelimIc !== null && prelimIc.lt(floor);
    if (breached) hasCovenantBreach = true;
    covenantTests.push({
      id: 'cov-interest-coverage',
      name: 'Minimum Interest Coverage Ratio',
      formula: settings.includeFxInInterestCoverageDenominator
        ? 'EBIT / (Interest Expense + FX & Other Finance)'
        : 'EBIT / Gross Interest Expense',
      thresholdLabel: `>= ${covenants.minInterestCoverage.toFixed(2)}x`,
      actualValue: prelimIc !== null ? round2(prelimIc) : null,
      actualFormatted: prelimIc !== null ? `${round2(prelimIc).toFixed(2)}x` : 'N/A',
      status: prelimIc === null ? 'NOT_APPLICABLE' : breached ? 'BREACH' : 'PASS',
      standardRef: debtCitation.primaryRef,
      detail:
        prelimIc === null
          ? 'No interest expense in basis TB.'
          : breached
          ? `Interest coverage ${round2(prelimIc).toFixed(2)}x is below ${covenants.minInterestCoverage.toFixed(2)}x floor.`
          : `Interest coverage ${round2(prelimIc).toFixed(2)}x exceeds ${covenants.minInterestCoverage.toFixed(2)}x floor.`,
    });
  }

  // D8: IAS 1.69-76 Waiver Before vs After Reporting Date
  // Only a waiver obtained BEFORE/ON reporting date with >= 12 months grace prevents current reclassification.
  // A waiver obtained AFTER reporting date does NOT remove current classification at reporting date (IAS 1.76 post-period disclosure only).
  const graceMonths = covenants.waiverGraceMonths ?? 12;
  const hasValidReportingDateWaiver =
    covenants.waiverTiming === 'before-reporting-date' && graceMonths >= 12;

  let waiverDisclosureNote: string | null = null;
  if (hasCovenantBreach) {
    if (hasValidReportingDateWaiver) {
      waiverDisclosureNote = `Waiver obtained before/at reporting date with ${graceMonths}-month grace period (>= 12 months): non-current classification retained under ${debtCitation.primaryRef} / IAS 1.75.`;
    } else if (covenants.waiverTiming === 'after-reporting-date') {
      waiverDisclosureNote = `Waiver obtained AFTER reporting date does NOT remove current classification at the reporting date (${debtCitation.primaryRef} / IAS 1.74-76). Debt remains Current at reporting date; disclose non-adjusting post-period waiver under IAS 1.76 / IAS 10 and evaluate ISA 570 going concern.`;
    } else if (covenants.waiverTiming === 'before-reporting-date' && graceMonths < 12) {
      waiverDisclosureNote = `Pre-reporting-date waiver has only ${graceMonths} months grace (< 12 months required by IAS 1.75): debt MUST be reclassified to Current Liabilities.`;
    } else {
      waiverDisclosureNote = `No reporting-date waiver obtained: breached long-term debt reclassified to Current Liabilities under ${debtCitation.primaryRef}.`;
    }
  }

  const ias174ReclassAmount =
    hasCovenantBreach && !hasValidReportingDateWaiver && prelim.longTermDebt.gt(0)
      ? round2(prelim.longTermDebt)
      : 0;

  // Step 4: If IAS 1.74 reclassification triggered FOR THIS BASIS, post balanced reclass entry to THIS basis TB
  const shortTermBorrowingsBeforeReclass = round2(prelim.shortTermBorrowings);
  if (ias174ReclassAmount > 0) {
    const ltdRow = tbLines.find((r) => r.fsCategory === 'Long-Term Debt' && r.credit > 0);
    const stRow = tbLines.find((r) => r.fsCategory === 'Short-Term Borrowings');
    const ltdCode = ltdRow?.accountCode || 'LT-DEBT';
    const ltdName = ltdRow?.accountName || 'Long-Term Borrowings (Non-Current)';
    const stCode = stRow?.accountCode || `${ltdCode}-CURR`;
    const reclassAje: UnifiedAjeEntry = {
      ajeId: 'DEBT-RECLASS',
      title: `Current Reclassification of Breached Long-Term Debt (${debtCitation.primaryRef})`,
      area: 'Debt & Covenants',
      standardTopic: 'debt_covenant_reclassification',
      status: 'Unbooked',
      isClassificationOnly: true,
      rationale: waiverDisclosureNote || `Debt reclassified under ${debtCitation.primaryRef}.`,
      lines: [
        {
          accountCode: ltdCode,
          accountName: ltdName,
          fsCategory: 'Long-Term Debt',
          debit: ias174ReclassAmount,
          credit: 0,
        },
        {
          accountCode: stCode,
          accountName: `Current Portion of Long-Term Debt (${debtCitation.primaryRef})`,
          fsCategory: 'Short-Term Borrowings',
          debit: 0,
          credit: ias174ReclassAmount,
        },
      ],
    };
    tbLines = applyAjesToTrialBalance(
      tbLines.map((l) => ({
        accountCode: l.accountCode,
        accountName: l.accountName,
        fsCategory: l.fsCategory,
        debit: l.debit,
        credit: l.credit,
        priorYearNet: 0,
      })),
      [reclassAje]
    );
  }

  // Step 5: Finalize ALL figures strictly from THIS basis's exact TB (D1, D3)
  const fin = summarizeTb(tbLines);

  const currentAssets = fin.unrestrictedCash
    .plus(fin.netTradeReceivables)
    .plus(fin.inventory)
    .plus(fin.otherCurrentAssets);
  const nonCurrentAssets = fin.nonCurrentAssetsOther.plus(fin.restrictedCashNonCurrent);
  const totalAssets = currentAssets.plus(nonCurrentAssets);

  // D1: Current Liabilities derived STRICTLY from basis TB accounts — ZERO PLUGS!
  const currentLiabilities = fin.tradePayables
    .plus(fin.accruedAndOtherCurrentLiabilities)
    .plus(fin.shortTermBorrowings);
  const nonCurrentLiabilities = fin.longTermDebt.plus(fin.otherNonCurrentLiabilities);
  const totalLiabilities = currentLiabilities.plus(nonCurrentLiabilities);

  // D1 Mandatory Runtime Assertions — Fail loudly if broken!
  const currentPlusNonCurrentEqualsTotalLiab = currentLiabilities
    .plus(nonCurrentLiabilities)
    .minus(totalLiabilities)
    .abs()
    .lte(0.01);
  const currentLiabLeqTotalLiab = currentLiabilities.lte(totalLiabilities.plus(0.01));
  if (!currentPlusNonCurrentEqualsTotalLiab || !currentLiabLeqTotalLiab) {
    throw new Error(
      `D1 Integrity Violation in ${params.basisId}: Current Liabilities (${currentLiabilities.toFixed(2)}) + Non-Current (${nonCurrentLiabilities.toFixed(2)}) != Total Liabilities (${totalLiabilities.toFixed(2)})`
    );
  }

  // D4: Tax-Effect Calculation (Pre-Tax-Effect AND Tax-Effected)
  const netProfitPreTaxEffect = fin.pbt.minus(fin.taxExpense);
  const effTaxPrePct = !fin.pbt.eq(0) ? round2(fin.taxExpense.div(fin.pbt).mul(100)) : null;

  const baseDraftPbt = params.draftPbt ?? fin.pbt;
  const pbtDeltaFromDraft = fin.pbt.minus(baseDraftPbt);
  const taxRateDec =
    settings.statutoryTaxRatePct !== undefined && settings.statutoryTaxRatePct >= 0
      ? new Decimal(settings.statutoryTaxRatePct).div(100)
      : params.draftTaxRateDecimal;

  const taxEffectAmount =
    params.basisId !== 'CLIENT_DRAFT' && !pbtDeltaFromDraft.eq(0)
      ? pbtDeltaFromDraft.mul(taxRateDec)
      : new Decimal(0);
  const taxExpenseTaxEffected = Decimal.max(0, fin.taxExpense.plus(taxEffectAmount));
  const netProfitTaxEffected = fin.pbt.minus(taxExpenseTaxEffected);
  const effTaxEffectedPct = !fin.pbt.eq(0) ? round2(taxExpenseTaxEffected.div(fin.pbt).mul(100)) : null;

  const draftEffTaxPct = round2(params.draftTaxRateDecimal.mul(100));
  const taxRateMovedWarning =
    effTaxPrePct !== null && Math.abs(effTaxPrePct - draftEffTaxPct) >= 0.5
      ? `Pre-tax-effect presentation holds income tax fixed at Draft (${fin.taxExpense.toFixed(2)}), moving effective tax rate from ${draftEffTaxPct.toFixed(1)}% to ${effTaxPrePct.toFixed(1)}%.`
      : null;
  const deferredTaxDeductibilityFlag =
    !taxEffectAmount.eq(0)
      ? `Tax-effected at ${round2(taxRateDec.mul(100)).toFixed(1)}% (${round2(taxEffectAmount).toLocaleString('en-US', { minimumFractionDigits: 2 })} tax delta); review deferred-tax deductibility of ECL provisions and NRV write-downs under ${getFindingStandardCitation('deferred_tax_adjustments', fw).primaryRef}.`
      : null;

  const totalEquityPreTaxEffect = fin.openingEquity.plus(netProfitPreTaxEffect);
  const totalEquityTaxEffected = fin.openingEquity.plus(netProfitTaxEffected);
  const balanceSheetDiff = totalAssets.minus(totalLiabilities.plus(totalEquityPreTaxEffect));

  // D10: Amortization expense visibility
  let amortizationExpense: number | null = null;
  let amortizationStatus = 'Not visible in TB';
  if (fin.hasAmortizationAccount) {
    amortizationExpense = round2(fin.amortizationExpenseDirect);
    amortizationStatus = 'Direct from TB expense account';
  } else if (
    fin.hasAccumAmortAccount &&
    settings.openingBalances?.accumulatedAmortization !== undefined
  ) {
    amortizationExpense = round2(
      fin.accumAmortizationBalance.minus(settings.openingBalances.accumulatedAmortization)
    );
    amortizationStatus = 'Derived from Accumulated Amortization movement';
  }

  const ebitda = fin.ebit.plus(fin.depreciationExpense).plus(amortizationExpense || 0);
  const ebitDefinition =
    settings.ebitFormulaMode === 'operating_before_fx'
      ? 'EBIT = Gross Profit - Operating Expenses'
      : 'EBIT = PBT + Interest Expense + FX & Other Finance Costs';

  // Liquidity, Solvency & Activity Ratios strictly on THIS basis's balances (D3)
  const workingCapital = currentAssets.minus(currentLiabilities);
  const currentRatio = currentLiabilities.gt(0) ? round2(currentAssets.div(currentLiabilities)) : null;
  const quickAssets = fin.unrestrictedCash.plus(fin.netTradeReceivables);
  const quickRatio = currentLiabilities.gt(0) ? round2(quickAssets.div(currentLiabilities)) : null;

  const totalDebt = fin.shortTermBorrowings.plus(fin.longTermDebt);
  const activeEquityForRatios = totalEquityPreTaxEffect; // Matches acceptance test pre-tax-effect basis
  const debtToEquity = activeEquityForRatios.gt(0) ? round2(totalDebt.div(activeEquityForRatios)) : null;
  const totalLiabilitiesToEquity = activeEquityForRatios.gt(0)
    ? round2(totalLiabilities.div(activeEquityForRatios))
    : null;
  const interestCoverage = prelimIc !== null ? round2(prelimIc) : null;

  // D3 Configurable DSO / DIO / DPO with explicit printed formula
  const useAverage = settings.periodBalanceBasis === 'average';
  const arNumeratorBase =
    settings.dsoReceivablesBasis === 'gross' ? fin.grossTradeReceivables : fin.netTradeReceivables;
  const openingAr =
    settings.dsoReceivablesBasis === 'gross'
      ? settings.openingBalances?.grossReceivables
      : settings.openingBalances?.netReceivables;
  const arForDso =
    useAverage && openingAr !== undefined
      ? arNumeratorBase.plus(openingAr).div(2)
      : arNumeratorBase;
  const dsoActualPeriodLabel = useAverage && openingAr !== undefined ? 'Average' : 'Year-End';
  const dsoBasisLabel = settings.dsoReceivablesBasis === 'gross' ? 'Gross AR' : 'Net AR';
  const dso = fin.revenue.gt(0) ? round1(arForDso.div(fin.revenue).mul(365)) : null;
  const dsoFormula = `(${dsoActualPeriodLabel} ${dsoBasisLabel} / Revenue) × 365`;

  const invForDio =
    useAverage && settings.openingBalances?.inventory !== undefined
      ? fin.inventory.plus(settings.openingBalances.inventory).div(2)
      : fin.inventory;
  const dioActualPeriodLabel =
    useAverage && settings.openingBalances?.inventory !== undefined ? 'Average' : 'Year-End';
  const dio = fin.cogs.gt(0) ? round1(invForDio.div(fin.cogs).mul(365)) : null;
  const dioFormula = `(${dioActualPeriodLabel} Inventory / COGS) × 365`;

  const apForDpo =
    useAverage && settings.openingBalances?.tradePayables !== undefined
      ? fin.tradePayables.plus(settings.openingBalances.tradePayables).div(2)
      : fin.tradePayables;
  const dpoActualPeriodLabel =
    useAverage && settings.openingBalances?.tradePayables !== undefined ? 'Average' : 'Year-End';
  const dpo = fin.cogs.gt(0) ? round1(apForDpo.div(fin.cogs).mul(365)) : null;
  const dpoFormula = `(${dpoActualPeriodLabel} Trade Payables / COGS) × 365`;

  // D9: Operating Cash Flow & Cash Conversion — NEVER fabricated!
  let operatingCashFlow: number | null = null;
  let operatingCashFlowStatus = 'Input required (provide opening balance sheet or uploaded cash flow statement)';
  if (settings.explicitOperatingCashFlow !== undefined && settings.explicitOperatingCashFlow !== null) {
    operatingCashFlow = round2(new Decimal(settings.explicitOperatingCashFlow));
    operatingCashFlowStatus = 'From uploaded cash flow statement / user input';
  } else if (
    settings.openingBalances?.netReceivables !== undefined &&
    settings.openingBalances?.inventory !== undefined &&
    settings.openingBalances?.tradePayables !== undefined
  ) {
    const deltaAr = fin.netTradeReceivables.minus(settings.openingBalances.netReceivables);
    const deltaInv = fin.inventory.minus(settings.openingBalances.inventory);
    const deltaAp = fin.tradePayables.minus(settings.openingBalances.tradePayables);
    const ocfDerived = netProfitPreTaxEffect
      .plus(fin.depreciationExpense)
      .plus(amortizationExpense || 0)
      .minus(deltaAr)
      .minus(deltaInv)
      .plus(deltaAp);
    operatingCashFlow = round2(ocfDerived);
    operatingCashFlowStatus = 'Derived from indirect method using opening & closing TB working capital movements';
  }

  const cashConversionRatio =
    operatingCashFlow !== null && ebitda.gt(0)
      ? round2(new Decimal(operatingCashFlow).div(ebitda).mul(100))
      : null;

  const ratios: BasisRatioMetric[] = [
    {
      id: 'current-ratio',
      name: 'Current Ratio',
      value: currentRatio,
      formatted: currentRatio !== null ? `${currentRatio.toFixed(2)}x` : 'N/A',
      formula: 'Current Assets / Current Liabilities (incl. IAS 1.74 reclass if breached)',
      status: currentRatio === null ? 'WARNING' : currentRatio < 1 ? 'CRITICAL' : currentRatio < 1.25 ? 'WARNING' : 'OK',
    },
    {
      id: 'quick-ratio',
      name: 'Quick Ratio (Acid-Test)',
      value: quickRatio,
      formatted: quickRatio !== null ? `${quickRatio.toFixed(2)}x` : 'N/A',
      formula: '(Unrestricted Cash + Net Trade Receivables) / Current Liabilities',
      status: quickRatio === null ? 'WARNING' : quickRatio < 0.8 ? 'CRITICAL' : quickRatio < 1 ? 'WARNING' : 'OK',
    },
    {
      id: 'interest-coverage',
      name: 'Interest Coverage',
      value: interestCoverage,
      formatted: interestCoverage !== null ? `${interestCoverage.toFixed(2)}x` : 'N/A',
      formula: settings.includeFxInInterestCoverageDenominator
        ? 'EBIT / (Interest Expense + FX & Other Finance)'
        : 'EBIT / Gross Interest Expense',
      status:
        interestCoverage === null
          ? 'WARNING'
          : covenants.minInterestCoverage && interestCoverage < covenants.minInterestCoverage
          ? 'CRITICAL'
          : 'OK',
    },
    {
      id: 'debt-to-equity',
      name: 'Debt / Equity',
      value: debtToEquity,
      formatted: debtToEquity !== null ? `${debtToEquity.toFixed(2)}x` : 'N/A',
      formula: '(Short-Term Debt + Long-Term Debt) / Total Equity (pre-tax-effect)',
      status: debtToEquity !== null && debtToEquity > 2 ? 'WARNING' : 'OK',
    },
    {
      id: 'total-liabilities-to-equity',
      name: 'Total Liabilities / Equity',
      value: totalLiabilitiesToEquity,
      formatted: totalLiabilitiesToEquity !== null ? `${totalLiabilitiesToEquity.toFixed(2)}x` : 'N/A',
      formula: 'Total Liabilities / Total Equity (pre-tax-effect)',
      status: totalLiabilitiesToEquity !== null && totalLiabilitiesToEquity > 2 ? 'WARNING' : 'OK',
    },
    {
      id: 'dso',
      name: 'Days Sales Outstanding (DSO)',
      value: dso,
      formatted: dso !== null ? `${dso.toFixed(1)} days` : 'N/A',
      formula: dsoFormula,
      status: dso !== null && dso > 75 ? 'WARNING' : 'OK',
    },
    {
      id: 'dio',
      name: 'Days Inventory Outstanding (DIO)',
      value: dio,
      formatted: dio !== null ? `${dio.toFixed(1)} days` : 'N/A',
      formula: dioFormula,
      status: dio !== null && dio > 90 ? 'WARNING' : 'OK',
    },
    {
      id: 'dpo',
      name: 'Days Payables Outstanding (DPO)',
      value: dpo,
      formatted: dpo !== null ? `${dpo.toFixed(1)} days` : 'N/A',
      formula: dpoFormula,
      status: 'OK',
    },
    {
      id: 'cash-conversion',
      name: 'Cash Conversion (OCF / EBITDA)',
      value: cashConversionRatio,
      formatted: cashConversionRatio !== null ? `${cashConversionRatio.toFixed(1)}%` : 'Input required',
      formula: 'Operating Cash Flow / EBITDA (requires opening TB balances or cash flow statement)',
      status: cashConversionRatio === null ? 'INPUT_REQUIRED' : cashConversionRatio < 60 ? 'WARNING' : 'OK',
    },
  ];

  const tbDiff = round2(fin.totalDebits.minus(fin.totalCredits));

  return {
    basisId: params.basisId,
    label: params.label,
    shortLabel: params.shortLabel,
    isProForma: params.isProForma,
    basisDescription: params.basisDescription,

    trialBalance: tbLines,
    tbTotalDebits: round2(fin.totalDebits),
    tbTotalCredits: round2(fin.totalCredits),
    tbDifference: tbDiff,
    tbBalanced: Math.abs(tbDiff) <= 0.01,

    revenue: round2(fin.revenue),
    cogs: round2(fin.cogs),
    grossProfit: round2(fin.grossProfit),
    operatingExpenses: round2(fin.opex),
    depreciationExpense: round2(fin.depreciationExpense),
    amortizationExpense,
    amortizationStatus,
    ebit: round2(fin.ebit),
    ebitda: round2(ebitda),
    ebitDefinition,
    interestExpense: round2(fin.interestExpense),
    fxAndOtherFinance: round2(fin.fxAndOtherFinance),
    profitBeforeTax: round2(fin.pbt),

    taxExpensePreTaxEffect: round2(fin.taxExpense),
    netProfitPreTaxEffect: round2(netProfitPreTaxEffect),
    effectiveTaxRatePreTaxEffectPct: effTaxPrePct,
    taxRateMovedWarning,

    taxEffectAppliedAmount: round2(taxEffectAmount),
    taxExpenseTaxEffected: round2(taxExpenseTaxEffected),
    netProfitTaxEffected: round2(netProfitTaxEffected),
    effectiveTaxRateTaxEffectedPct: effTaxEffectedPct,
    deferredTaxDeductibilityFlag,

    unrestrictedCash: round2(fin.unrestrictedCash),
    restrictedCashNonCurrent: round2(fin.restrictedCashNonCurrent),
    grossTradeReceivables: round2(fin.grossTradeReceivables),
    allowanceForEcl: round2(fin.allowanceForEcl),
    netTradeReceivables: round2(fin.netTradeReceivables),
    inventory: round2(fin.inventory),
    otherCurrentAssets: round2(fin.otherCurrentAssets),
    currentAssets: round2(currentAssets),
    nonCurrentAssets: round2(nonCurrentAssets),
    totalAssets: round2(totalAssets),

    tradePayables: round2(fin.tradePayables),
    accruedAndOtherCurrentLiabilities: round2(fin.accruedAndOtherCurrentLiabilities),
    shortTermBorrowingsBeforeReclass,
    ias174DebtReclassifiedAmount: ias174ReclassAmount,
    currentLiabilities: round2(currentLiabilities),
    longTermDebtRemaining: round2(fin.longTermDebt),
    otherNonCurrentLiabilities: round2(fin.otherNonCurrentLiabilities),
    nonCurrentLiabilities: round2(nonCurrentLiabilities),
    totalLiabilities: round2(totalLiabilities),

    openingEquity: round2(fin.openingEquity),
    totalEquityPreTaxEffect: round2(totalEquityPreTaxEffect),
    totalEquityTaxEffected: round2(totalEquityTaxEffected),
    balanceSheetDifference: round2(balanceSheetDiff),
    balanceSheetBalanced: balanceSheetDiff.abs().lte(0.01),

    currentPlusNonCurrentEqualsTotalLiab,
    currentLiabLeqTotalLiab,

    workingCapital: round2(workingCapital),
    currentRatio,
    quickRatio,
    debtToEquity,
    totalLiabilitiesToEquity,
    interestCoverage,

    operatingCashFlow,
    operatingCashFlowStatus,
    cashConversionRatio,
    ratios,

    covenantTests,
    hasCovenantBreach,
    waiverDisclosureNote,
    covenantCashClaimsDeducted: round2(cashClaims),
  };
}

/**
 * Helper to compute exact P&L (PBT) impact of a single AJE entry directly from its journal lines.
 */
function computeAjePbtImpact(aje: UnifiedAjeEntry): number {
  let impact = new Decimal(0);
  for (const l of aje.lines) {
    if (l.fsCategory === 'Revenue') {
      impact = impact.plus(l.credit || 0).minus(l.debit || 0);
    } else if (
      l.fsCategory === 'Cost of Sales' ||
      l.fsCategory === 'Operating Expenses' ||
      l.fsCategory === 'Finance Costs'
    ) {
      impact = impact.minus(l.debit || 0).plus(l.credit || 0);
    }
  }
  return round2(impact);
}

/**
 * Runs the complete Unified Single-Source-of-Truth Calculation Engine (D1-D10 + Part 2).
 */
export function runUnifiedAuditEngine(input: UnifiedEngineInput): UnifiedAuditEngineOutput {
  const { draftTrialBalance, ajes, covenants, settings } = input;
  const fw = settings.frameworkBundle;

  const bookedAjes = ajes.filter((a) => a.status === 'Booked');
  const unbookedAjes = ajes.filter((a) => a.status === 'Unbooked');

  // Step 1: Compute Client Draft first to establish baseline Draft PBT & default effective tax rate
  const prelimDraft = buildBasisSnapshot({
    basisId: 'CLIENT_DRAFT',
    label: '(A) Client Draft (Unadjusted GL)',
    shortLabel: 'Client Draft',
    isProForma: false,
    basisDescription: 'Raw unadjusted general ledger balances prior to any audit adjustments.',
    baseTb: draftTrialBalance,
    ajesToApply: [],
    covenants,
    settings,
    draftTaxRateDecimal: new Decimal(0),
    draftPbt: null,
  });

  const draftPbtDec = new Decimal(prelimDraft.profitBeforeTax);
  const derivedDraftTaxRate =
    draftPbtDec.gt(0) && prelimDraft.taxExpensePreTaxEffect > 0
      ? new Decimal(prelimDraft.taxExpensePreTaxEffect).div(draftPbtDec)
      : new Decimal(0.2);

  // Re-run Client Draft with finalized derivedDraftTaxRate
  const clientDraft = buildBasisSnapshot({
    basisId: 'CLIENT_DRAFT',
    label: '(A) Client Draft (Unadjusted GL)',
    shortLabel: 'Client Draft',
    isProForma: false,
    basisDescription: 'Raw unadjusted general ledger balances prior to any audit adjustments.',
    baseTb: draftTrialBalance,
    ajesToApply: [],
    covenants,
    settings,
    draftTaxRateDecimal: derivedDraftTaxRate,
    draftPbt: draftPbtDec,
  });

  // (B) Post-Booked (Client-booked AJEs only)
  const postBooked = buildBasisSnapshot({
    basisId: 'POST_BOOKED',
    label: '(B) Post-Booked (Client-Booked AJEs Only)',
    shortLabel: 'Post-Booked',
    isProForma: false,
    basisDescription:
      'Client ledger after posting client-accepted/booked AJEs only. Remaining unbooked findings are evaluated on the SUD against this basis.',
    baseTb: draftTrialBalance,
    ajesToApply: bookedAjes,
    covenants,
    settings,
    draftTaxRateDecimal: derivedDraftTaxRate,
    draftPbt: draftPbtDec,
  });

  // (C) Fully Adjusted / Pro-Forma (All AJEs applied; SUD = $0 by definition)
  const fullyAdjustedProForma = buildBasisSnapshot({
    basisId: 'FULLY_ADJUSTED_PRO_FORMA',
    label: '(C) Fully Adjusted (Pro-Forma — All AJEs Applied)',
    shortLabel: 'Fully Adjusted (Pro-Forma)',
    isProForma: true,
    basisDescription:
      'Pro-Forma financial position assuming ALL booked and unbooked AJEs are posted (SUD = $0 by definition). Requires formal client GL posting.',
    baseTb: draftTrialBalance,
    ajesToApply: ajes,
    covenants,
    settings,
    draftTaxRateDecimal: derivedDraftTaxRate,
    draftPbt: draftPbtDec,
  });

  // (D) Audit-Risk / Pro-Forma (= Post-Booked + Remaining Unbooked SUD measured against Post-Booked ledger)
  // Notice: Applying bookedAjes + unbookedAjes yields exact double-entry balances with zero liability plugs!
  // Asset write-downs reduce assets & equity ONLY; only liability AJEs (e.g. AJE-06) increase liabilities!
  const auditRiskProForma = buildBasisSnapshot({
    basisId: 'AUDIT_RISK_PRO_FORMA',
    label: '(D) Audit-Risk View (Pro-Forma — Post-Booked + SUD)',
    shortLabel: 'Audit-Risk (Pro-Forma)',
    isProForma: true,
    basisDescription:
      'Pro-Forma Audit-Risk view showing Post-Booked ledger impacted by remaining unbooked SUD items (evaluated against Post-Booked ledger).',
    baseTb: draftTrialBalance,
    ajesToApply: [...bookedAjes, ...unbookedAjes],
    covenants,
    settings,
    draftTaxRateDecimal: derivedDraftTaxRate,
    draftPbt: draftPbtDec,
  });

  // Step 2: Materiality (ISA 320 + Optional Adjusted PBT Revisit per D10)
  const omPct = new Decimal(settings.materialityBenchmarkPct ?? 5).div(100);
  const pmPct = new Decimal(settings.performanceMaterialityPct ?? 70).div(100);
  const cttPct = new Decimal(settings.trivialThresholdPct ?? 5).div(100);

  const om = round2(draftPbtDec.abs().mul(omPct));
  const pm = round2(new Decimal(om).mul(pmPct));
  const ctt = round2(new Decimal(om).mul(cttPct));

  const adjPbtDec = new Decimal(fullyAdjustedProForma.profitBeforeTax);
  const revOm = round2(adjPbtDec.abs().mul(omPct));
  const revPm = round2(new Decimal(revOm).mul(pmPct));
  const revCtt = round2(new Decimal(revOm).mul(cttPct));
  const materialityDropPct = om > 0 ? round1(new Decimal(om - revOm).div(om).mul(100)) : 0;

  const materiality: MaterialityAssessmentResult = {
    benchmark: 'Draft Profit Before Tax (PBT)',
    draftPbt: clientDraft.profitBeforeTax,
    overallMateriality: om,
    performanceMateriality: pm,
    clearlyTrivialThreshold: ctt,
    revisitedOnAdjustedPbt: {
      isOptionalPartnerJudgment: true,
      adjustedPbt: fullyAdjustedProForma.profitBeforeTax,
      overallMateriality: revOm,
      performanceMateriality: revPm,
      clearlyTrivialThreshold: revCtt,
      materialityDropPct,
      note: `Optional partner-judgment revisit (${getFindingStandardCitation('materiality', fw).primaryRef}): Adjusted PBT dropped from ${clientDraft.profitBeforeTax.toLocaleString('en-US')} to ${fullyAdjustedProForma.profitBeforeTax.toLocaleString('en-US')}, which would lower Overall Materiality by ${materialityDropPct}% to ${revOm.toLocaleString('en-US')}.`,
    },
  };

  // Step 3: SUD Schedule (D10: separate quantitative & classification items so both totals are shown!)
  const bookedAjesPbtImpact = round2(
    bookedAjes.reduce((s, a) => s.plus(computeAjePbtImpact(a)), new Decimal(0))
  );

  const quantitativeItems: SudScheduleItem[] = [];
  const classificationItems: SudScheduleItem[] = [];
  const affectedFsLinesSet = new Set<string>();

  for (const aje of unbookedAjes) {
    const pbtImpact = computeAjePbtImpact(aje);
    const grossEntryAmount = round2(
      aje.lines.reduce((s, l) => s.plus(l.debit || 0), new Decimal(0))
    );
    const isClassification = aje.isClassificationOnly || Math.abs(pbtImpact) < 0.01;
    const linesTouched = Array.from(new Set(aje.lines.map((l) => l.fsCategory)));
    linesTouched.forEach((cat) => affectedFsLinesSet.add(cat));

    const citation = aje.customStandardRef || getFindingStandardCitation(aje.standardTopic, fw).primaryRef;
    const item: SudScheduleItem = {
      ajeId: aje.ajeId,
      title: aje.title,
      area: aje.area,
      standardRef: citation,
      isClassificationOnly: isClassification,
      pbtImpact,
      absoluteAmount: isClassification ? grossEntryAmount : Math.abs(pbtImpact),
      affectedFsLines: linesTouched,
    };

    if (isClassification) {
      classificationItems.push(item);
    } else {
      quantitativeItems.push(item);
    }
  }

  const quantitativeSudTotal = round2(
    quantitativeItems.reduce((s, i) => s.plus(i.absoluteAmount), new Decimal(0))
  );
  const classificationSudTotal = round2(
    classificationItems.reduce((s, i) => s.plus(i.absoluteAmount), new Decimal(0))
  );
  const combinedTotalWithClassification = round2(
    new Decimal(quantitativeSudTotal).plus(classificationSudTotal)
  );
  const sudMultipleOfOm =
    om > 0 ? round2(new Decimal(quantitativeSudTotal).div(om)) : 0;

  // Step 4: D6 IFRS 9 / ASC 326 ECL Assessment on Fully Adjusted Gross Receivables
  const eclCitation = getFindingStandardCitation('expected_credit_loss', fw);
  const adjustedGrossReceivables = fullyAdjustedProForma.grossTradeReceivables;
  const bookedAllowanceBeforeAdjustment = postBooked.allowanceForEcl;
  const adjustedAllowanceAfterAdjustment = fullyAdjustedProForma.allowanceForEcl;

  const agingBuckets = (settings.eclAgingMatrix || []).map((b) => ({
    ...b,
    computedEcl: round2(new Decimal(b.grossAmount || 0).mul(new Decimal(b.lossRatePct || 0).div(100))),
  }));
  const hasAgingMatrix = agingBuckets.length > 0;
  const agingMatrixTotalGross = hasAgingMatrix
    ? round2(agingBuckets.reduce((s, b) => s.plus(b.grossAmount || 0), new Decimal(0)))
    : null;
  const agingMatrixComputedEcl = hasAgingMatrix
    ? round2(agingBuckets.reduce((s, b) => s.plus(b.computedEcl), new Decimal(0)))
    : null;
  const agingMatrixShortfallVsBooked =
    agingMatrixComputedEcl !== null
      ? round2(new Decimal(agingMatrixComputedEcl).minus(bookedAllowanceBeforeAdjustment))
      : null;

  const baseMatchesAdjustedLedger =
    !hasAgingMatrix ||
    Math.abs((agingMatrixTotalGross || 0) - adjustedGrossReceivables) <= 0.01;
  const mismatchWarning =
    hasAgingMatrix && !baseMatchesAdjustedLedger
      ? `ECL aging matrix gross base (${agingMatrixTotalGross?.toLocaleString('en-US', { minimumFractionDigits: 2 })}) differs from adjusted gross trade receivables ledger (${adjustedGrossReceivables.toLocaleString('en-US', { minimumFractionDigits: 2 })}). Reconcile cutoff & cash window-dressing entries before finalizing ECL.`
      : null;

  const eclAssessment: EclAssessmentResult = {
    adjustedGrossReceivables,
    bookedAllowanceBeforeAdjustment,
    adjustedAllowanceAfterAdjustment,
    agingMatrixTotalGross,
    agingMatrixComputedEcl,
    agingMatrixShortfallVsBooked,
    baseMatchesAdjustedLedger,
    mismatchWarning,
    standardRef: eclCitation.primaryRef,
    buckets: agingBuckets,
  };

  // Step 5: D7 Consistent, Non-Hardcoded ISA 705 / ISA 570 Opinion Engine
  const opinionCitation = getFindingStandardCitation('audit_opinion', fw);
  const gcCitation = getFindingStandardCitation('going_concern', fw);

  const sudPctOfPostBookedPbt =
    postBooked.profitBeforeTax !== 0
      ? round1(new Decimal(quantitativeSudTotal).div(Math.abs(postBooked.profitBeforeTax)).mul(100))
      : null;
  const sudPctOfTotalAssets =
    postBooked.totalAssets > 0
      ? round2(new Decimal(quantitativeSudTotal).div(postBooked.totalAssets).mul(100))
      : null;

  const pervasivenessIndicators: string[] = [];
  if (quantitativeSudTotal > om && om > 0) {
    pervasivenessIndicators.push(
      `Quantitative unbooked SUD (${quantitativeSudTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}) is ${sudMultipleOfOm.toFixed(2)}x Overall Materiality (${om.toLocaleString('en-US', { minimumFractionDigits: 2 })}).`
    );
  }
  if (sudPctOfPostBookedPbt !== null && sudPctOfPostBookedPbt >= 15) {
    pervasivenessIndicators.push(
      `Unbooked SUD represents ${sudPctOfPostBookedPbt.toFixed(1)}% of Post-Booked PBT (${postBooked.profitBeforeTax.toLocaleString('en-US', { minimumFractionDigits: 2 })}).`
    );
  }
  if (affectedFsLinesSet.size >= 4) {
    pervasivenessIndicators.push(
      `Unbooked findings impact ${affectedFsLinesSet.size} distinct financial statement line categories (${Array.from(affectedFsLinesSet).join(', ')}).`
    );
  }
  if (classificationSudTotal > om && om > 0) {
    pervasivenessIndicators.push(
      `Material classification misstatement (${classificationSudTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}) affects Balance Sheet liquidity presentation and covenant compliance.`
    );
  }

  // Pervasiveness test (ISA 705.5(a)): material AND pervasive across substantial proportion of FS (or explicit partner override).
  // Going concern uncertainty is reported SEPARATELY under ISA 570 and does NOT automatically force Adverse.
  const autoPervasive =
    quantitativeSudTotal > om &&
    affectedFsLinesSet.size >= 4 &&
    ((sudPctOfPostBookedPbt !== null && sudPctOfPostBookedPbt >= 25) ||
      (sudPctOfTotalAssets !== null && sudPctOfTotalAssets >= 5));

  const isPervasive =
    settings.reviewerPervasivenessOverride !== undefined &&
    settings.reviewerPervasivenessOverride !== null
      ? settings.reviewerPervasivenessOverride
      : autoPervasive;

  const hasMaterialUnbookedMisstatement =
    (om > 0 && quantitativeSudTotal > om) || (om > 0 && classificationSudTotal > om);

  let opinionType: UnifiedOpinionResult['opinionType'] = 'Unmodified';
  if (hasMaterialUnbookedMisstatement && isPervasive) {
    opinionType = 'Adverse';
  } else if (hasMaterialUnbookedMisstatement) {
    opinionType = 'Qualified';
  }

  const goingConcernMaterialUncertainty =
    fullyAdjustedProForma.hasCovenantBreach ||
    fullyAdjustedProForma.workingCapital < 0 ||
    (fullyAdjustedProForma.currentRatio !== null && fullyAdjustedProForma.currentRatio < 1.0);

  const goingConcernParagraph = goingConcernMaterialUncertainty
    ? `Separate Material Uncertainty Related to Going Concern paragraph (${gcCitation.primaryRef}) warranted: Pro-Forma unrestricted cash (${fullyAdjustedProForma.unrestrictedCash.toLocaleString('en-US', { minimumFractionDigits: 2 })}) breaches covenant threshold, triggering debt reclassification of ${fullyAdjustedProForma.ias174DebtReclassifiedAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} and negative working capital (${fullyAdjustedProForma.workingCapital.toLocaleString('en-US', { minimumFractionDigits: 2 })}). Reported separately from the ${opinionCitation.primaryRef} modification.`
    : `No material going-concern uncertainty triggered on current inputs (${gcCitation.primaryRef}); confirm 12-month cash-flow forecast from approval date.`;

  const opinionHeading = `${opinionType} Opinion (${opinionCitation.primaryRef})${
    goingConcernMaterialUncertainty ? ` + Separate ${gcCitation.primaryRef} Going-Concern Paragraph` : ''
  }`;

  const fixedPackageStatusBanner = `Applied in pro-forma: ${ajes.length} of ${ajes.length} | Booked by client: ${bookedAjes.length} of ${ajes.length} | Remaining unbooked: ${unbookedAjes.length} (${settings.currency} ${quantitativeSudTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })} P&L SUD${classificationSudTotal > 0 ? ` + ${settings.currency} ${classificationSudTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })} classification` : ''})`;

  const opinion: UnifiedOpinionResult = {
    opinionType,
    opinionHeading,
    indicativeLabel: 'Indicative opinion — subject to engagement partner judgment',
    standardRef: opinionCitation.primaryRef,
    goingConcernRef: gcCitation.primaryRef,
    goingConcernMaterialUncertainty,
    goingConcernParagraph,
    quantitativeSudTotal,
    classificationSudTotal,
    combinedSudIncludingClassification: combinedTotalWithClassification,
    sudMultipleOfOm,
    sudPctOfPostBookedPbt,
    sudPctOfTotalAssets,
    affectedFsLinesCount: affectedFsLinesSet.size,
    pervasivenessIndicators,
    isPervasive,
    fixedPackageStatusBanner,
    rationale:
      opinionType === 'Unmodified'
        ? `Unbooked misstatements (${quantitativeSudTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}) do not exceed Overall Materiality (${om.toLocaleString('en-US', { minimumFractionDigits: 2 })}).`
        : `${opinionType} opinion indicated because unbooked SUD (${quantitativeSudTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}, ${sudMultipleOfOm.toFixed(2)}x OM) exceeds Overall Materiality (${om.toLocaleString('en-US', { minimumFractionDigits: 2 })}) and is evaluated as ${isPervasive ? 'pervasive' : 'material but not pervasive'} across ${affectedFsLinesSet.size} FS categories.`,
  };

  // Step 6: D9 Scenario Analysis with Explicit Assumptions & Per-Scenario Covenant Pass/Breach
  const scenarioAssumptions: ScenarioAssumptionRow[] = [
    {
      scenarioKey: 'base',
      label: 'Base Case (Fully Adjusted Pro-Forma)',
      revenueGrowthPct: 0,
      cogsDeltaPct: 0,
      opexDeltaPct: 0,
      cashShockAmount: 0,
      interestDeltaPct: 0,
    },
    {
      scenarioKey: 'bull',
      label: 'Bull / Recovery Case',
      revenueGrowthPct: 12,
      cogsDeltaPct: -2,
      opexDeltaPct: -2,
      cashShockAmount: 450000,
      interestDeltaPct: -5,
    },
    {
      scenarioKey: 'bear',
      label: 'Bear / Downside Stress Case',
      revenueGrowthPct: -12,
      cogsDeltaPct: 4,
      opexDeltaPct: 3,
      cashShockAmount: -500000,
      interestDeltaPct: 15,
    },
    {
      scenarioKey: 'custom',
      label: 'Custom Stress Sensitivity',
      revenueGrowthPct: -5,
      cogsDeltaPct: 2,
      opexDeltaPct: 1,
      cashShockAmount: -150000,
      interestDeltaPct: 5,
    },
  ];

  const baseSnap = fullyAdjustedProForma;
  const scenarios: ScenarioCovenantResult[] = scenarioAssumptions.map((a) => {
    const rev = new Decimal(baseSnap.revenue).mul(new Decimal(1).plus(new Decimal(a.revenueGrowthPct).div(100)));
    const cogs = new Decimal(baseSnap.cogs)
      .mul(new Decimal(1).plus(new Decimal(a.revenueGrowthPct).div(100)))
      .mul(new Decimal(1).plus(new Decimal(a.cogsDeltaPct).div(100)));
    const opex = new Decimal(baseSnap.operatingExpenses).mul(
      new Decimal(1).plus(new Decimal(a.opexDeltaPct).div(100))
    );
    const interest = new Decimal(baseSnap.interestExpense).mul(
      new Decimal(1).plus(new Decimal(a.interestDeltaPct).div(100))
    );
    const gp = rev.minus(cogs);
    const ebit = gp.minus(opex);
    const pbt = ebit.minus(interest).minus(baseSnap.fxAndOtherFinance);
    const tax =
      a.scenarioKey === 'base'
        ? new Decimal(
            settings.taxEffectAdjustments
              ? baseSnap.taxExpenseTaxEffected
              : baseSnap.taxExpensePreTaxEffect
          )
        : pbt.gt(0)
        ? pbt.mul(derivedDraftTaxRate)
        : new Decimal(0);
    const netProfit = pbt.minus(tax);

    const ebitDelta = ebit.minus(baseSnap.ebit);
    const projectedUnrestrictedCash =
      a.scenarioKey === 'base'
        ? new Decimal(baseSnap.unrestrictedCash)
        : new Decimal(baseSnap.unrestrictedCash).plus(ebitDelta.mul(0.5)).plus(a.cashShockAmount);

    const ic = interest.gt(0) ? round2(ebit.div(interest)) : null;
    const icStatus: ScenarioCovenantResult['interestCoverageStatus'] =
      covenants.minInterestCoverage && covenants.minInterestCoverage > 0 && ic !== null
        ? ic < covenants.minInterestCoverage
          ? 'BREACH'
          : 'PASS'
        : 'NOT_APPLICABLE';

    const cashStatus: ScenarioCovenantResult['unrestrictedCashStatus'] =
      covenants.minUnrestrictedCash && covenants.minUnrestrictedCash > 0
        ? projectedUnrestrictedCash.lt(covenants.minUnrestrictedCash)
          ? 'BREACH'
          : 'PASS'
        : 'NOT_APPLICABLE';

    return {
      scenarioKey: a.scenarioKey,
      label: a.label,
      assumptions: a,
      revenue: round2(rev),
      grossProfit: round2(gp),
      ebit: round2(ebit),
      interestExpense: round2(interest),
      profitBeforeTax: round2(pbt),
      netProfit: round2(netProfit),
      projectedUnrestrictedCash: round2(projectedUnrestrictedCash),
      interestCoverage: ic,
      interestCoverageStatus: icStatus,
      unrestrictedCashStatus: cashStatus,
      overallCovenantStatus: icStatus === 'BREACH' || cashStatus === 'BREACH' ? 'BREACH' : 'PASS',
    };
  });

  // Step 7: D10 Data Completeness Checklist
  const hasOpeningBs = Boolean(
    settings.openingBalances &&
      (settings.openingBalances.netReceivables !== undefined ||
        settings.openingBalances.inventory !== undefined ||
        settings.openingBalances.tradePayables !== undefined)
  );
  const missingSectionsList = settings.missingAuditSections || [];

  const dataCompleteness: DataCompletenessItem[] = [
    {
      id: 'dc-aging-matrix',
      item: 'Accounts Receivable Aging Matrix & Loss Rates',
      status: hasAgingMatrix ? 'Provided' : 'Missing',
      impactIfMissing:
        'Prevents independent recalculation of lifetime ECL provision matrix and bucket-level credit loss verification under IFRS 9 / ASC 326.',
    },
    {
      id: 'dc-opening-balances',
      item: 'Prior-Year / Opening Balance Sheet (Comparative TB)',
      status: hasOpeningBs ? 'Provided' : 'Missing',
      impactIfMissing:
        'Prevents indirect Operating Cash Flow derivation, Cash Conversion ratio, average-balance DSO/DIO/DPO, and Accumulated Amortization movement check.',
    },
    {
      id: 'dc-loan-agreement',
      item: 'Signed Loan Agreement (Covenant Definitions, Test Dates & Waiver Terms)',
      status: covenants.loanAgreementProvided ? 'Provided' : 'Missing',
      impactIfMissing:
        'Prevents legal verification of exact covenant EBIT/Cash definitions, testing frequency, cure periods, and IAS 1.69-76 / ASC 470-10-45 classification.',
    },
    {
      id: 'dc-cash-flow',
      item: 'Cash Flow Statement / 12-Month Going-Concern Forecast',
      status:
        settings.explicitOperatingCashFlow !== undefined && settings.explicitOperatingCashFlow !== null
          ? 'Provided'
          : 'Missing',
      impactIfMissing:
        'Prevents direct OCF verification and limits ISA 570 12-month liquidity sufficiency testing.',
    },
    {
      id: 'dc-missing-sections',
      item:
        missingSectionsList.length > 0
          ? `Substantive Audit Pack Sections (${missingSectionsList.join(', ')})`
          : 'Substantive Audit Pack Sections (D, F, G — PPE, Intangibles, Tax/Equity)',
      status: missingSectionsList.length > 0 ? 'Missing' : 'Provided',
      impactIfMissing:
        'Prevents complete substantive testing of fixed asset roll-forwards, intangible amortization schedules, and deferred-tax recoverability.',
    },
  ];

  // Framework-specific citations map (Part 2)
  const topics: StandardCitationTopic[] = [
    'debt_covenant_reclassification',
    'restricted_cash_classification',
    'restricted_cash_disclosure',
    'expected_credit_loss',
    'inventory_nrv',
    'revenue_cutoff',
    'unrecorded_liabilities',
    'deferred_tax_adjustments',
    'materiality',
    'audit_misstatements_sud',
    'audit_opinion',
    'going_concern',
  ];
  const citations = topics.reduce(
    (acc, t) => {
      acc[t] = getFindingStandardCitation(t, fw);
      return acc;
    },
    {} as Record<StandardCitationTopic, ReturnType<typeof getFindingStandardCitation>>
  );

  return {
    metadata: {
      entityName: settings.entityName,
      engagementRef: settings.engagementRef || 'N/A',
      reportingPeriodLabel: settings.reportingPeriodLabel,
      reportingPeriodEnd: settings.reportingPeriodEnd,
      currency: settings.currency,
      frameworkBundle: fw,
      sourceDataLabel: settings.sourceDataLabel || 'Uploaded Trial Balance & AJE Schedule',
      standingDisclaimer: STANDING_ANALYTICAL_DISCLAIMER,
    },
    bases: {
      clientDraft,
      postBooked,
      fullyAdjustedProForma,
      auditRiskProForma,
    },
    materiality,
    sudSchedule: {
      quantitativeItems,
      classificationItems,
      quantitativeSudTotal,
      classificationSudTotal,
      combinedTotalWithClassification,
      sudMultipleOfOm,
      bookedAjesCount: bookedAjes.length,
      bookedAjesPbtImpact,
      unbookedAjesCount: unbookedAjes.length,
      totalAjesCount: ajes.length,
    },
    eclAssessment,
    opinion,
    scenarios,
    dataCompleteness,
    citations,
  };
}
