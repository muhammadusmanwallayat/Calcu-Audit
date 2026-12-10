import Decimal from 'decimal.js';
import type { AccountingFrameworkId, AuditingFrameworkId } from './standardsRegistry';
import type { TrialBalanceRow } from './audit';
import {
  type UniversalJournalEntry,
  type AjeLifecycleStatus,
  isAjePostedStatus,
  isAjeUnadjustedStatus,
  validateUniversalJournalEntry,
} from './universalAuditEngine';

// ============================================================================
// CALCUAUDIT — CENTRALIZED FINANCIAL DATA, SNAPSHOT, COVENANT, GOING-CONCERN,
// RATIO TRANSPARENCY, ANOMALY SCORING, CROSS-REPORT RECONCILIATION &
// 22-POINT FINAL REPORT RELEASE GATE ENGINE
//
// Universal, framework-neutral, zero entity hardcoding, Decimal.js precision.
// ============================================================================

export type ReportingBasisId =
  | 'ORIGINAL_UNADJUSTED'
  | 'POSTED_ADJUSTMENTS'
  | 'REMAINING_UNADJUSTED_DIFFERENCES'
  | 'FULLY_ADJUSTED_PRO_FORMA';

export const REPORTING_BASIS_LABELS: Record<ReportingBasisId, string> = {
  ORIGINAL_UNADJUSTED: 'A. Original / Unadjusted Basis',
  POSTED_ADJUSTMENTS: 'B. Posted Adjustments Basis (Verified GL Postings Only)',
  REMAINING_UNADJUSTED_DIFFERENCES: 'C. Remaining Unadjusted Differences Basis (Posted + Open SUD)',
  FULLY_ADJUSTED_PRO_FORMA: 'D. Fully Adjusted Pro Forma Basis (Illustrative — Not Official Ledger)',
};

export interface AuditedLineMetadata {
  engagementId: string;
  entityId: string;
  period: string;
  currency: string;
  accountCode: string;
  accountName: string;
  fsCategory: TrialBalanceRow['fsCategory'];
  original: number;
  adjustment: number;
  final: number;
  sourceRef: string;
  formula: string;
  timestamp: string;
  reviewStatus: 'Unreviewed' | 'Prepared' | 'Reviewed' | 'Approved';
}

export interface BasisFinancialSummary {
  basisId: ReportingBasisId;
  basisLabel: string;
  isProFormaOnly: boolean;
  tbTotalDebits: number;
  tbTotalCredits: number;
  tbVariance: number;
  tbBalanced: boolean;
  revenue: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  depreciationAmortization: number;
  operatingProfit: number;
  ebitda: number;
  interestExpense: number;
  otherFinanceNet: number;
  profitBeforeTax: number;
  taxExpense: number;
  netProfit: number;
  unrestrictedCash: number;
  restrictedCash: number;
  tradeReceivablesGross: number;
  receivablesAllowance: number;
  tradeReceivablesNet: number;
  inventoryGross: number;
  inventoryProvision: number;
  inventoryNet: number;
  otherCurrentAssets: number;
  totalCurrentAssets: number;
  nonCurrentAssets: number;
  totalAssets: number;
  accountsPayable: number;
  shortTermDebt: number;
  otherCurrentLiabilities: number;
  reclassifiedDebtCurrent: number;
  totalCurrentLiabilities: number;
  longTermDebt: number;
  otherNonCurrentLiabilities: number;
  totalNonCurrentLiabilities: number;
  totalLiabilities: number;
  totalEquity: number;
  workingCapital: number;
  balanceSheetDifference: number;
  operatingCashFlow: number | null;
  investingCashFlow: number | null;
  financingCashFlow: number | null;
  restrictedCashReclassAmount: number;
  appliedEntryIds: string[];
  lineMetadata: AuditedLineMetadata[];
}

// ----------------------------------------------------------------------------
// MISSTATEMENT REGISTER (SEPARATED TYPES, ZERO DOUBLE-COUNTING)
// ----------------------------------------------------------------------------

export type MisstatementType =
  | 'Factual'
  | 'Judgmental'
  | 'Projected'
  | 'Reclassification'
  | 'Disclosure'
  | 'Scope Limitation';

export interface MisstatementItem {
  id: string;
  ajeReference: string;
  description: string;
  type: MisstatementType;
  accountCodes: string[];
  assertion: string;
  standardRef: string;
  pbtImpact: number; // Signed P&L / PBT impact (0 for pure BS reclassifications)
  balanceSheetReclassAmount: number; // Non-zero for BS reclassifications only
  grossAmount: number;
  existingProvisionAlreadyBooked: number;
  netIncrementalImpact: number;
  status: 'Unadjusted' | 'Posted' | 'Resolved' | 'Duplicate Blocked';
  duplicateOfId?: string;
}

export interface MisstatementRegisterSummary {
  items: MisstatementItem[];
  factualPbtTotal: number;
  judgmentalPbtTotal: number;
  projectedPbtTotal: number;
  totalPbtMisstatements: number;
  reclassificationTotal: number; // Strictly excluded from P&L misstatement totals
  disclosureIssuesCount: number;
  scopeLimitationsCount: number;
  duplicatesPreventedCount: number;
}

// ----------------------------------------------------------------------------
// TRANSPARENT FINANCIAL RATIO ENGINE (WITH MISSING-DATA PROTECTION)
// ----------------------------------------------------------------------------

export type RatioCategory = 'Profitability' | 'Liquidity' | 'Leverage' | 'Efficiency' | 'Cash Flow';

export interface ValidatedFinancialRatio {
  id: string;
  name: string;
  category: RatioCategory;
  value: number | null;
  display: string;
  status: 'Calculated' | 'Not Calculable — Insufficient Source Data';
  formula: string;
  numeratorLabel: string;
  numeratorValue: number | null;
  denominatorLabel: string;
  denominatorValue: number | null;
  sourceAccounts: string[];
  reportingBasis: ReportingBasisId;
  period: string;
  currency: string;
  unit: 'percent' | 'multiple' | 'days' | 'currency';
  limitation: string;
}

// ----------------------------------------------------------------------------
// INDEPENDENT GOING-CONCERN ENGINE (ISA 570)
// ----------------------------------------------------------------------------

export type GoingConcernOutcome =
  | 'No material uncertainty identified'
  | 'Material uncertainty — adequate disclosure'
  | 'Material uncertainty — inadequate disclosure'
  | 'Inappropriate use of going-concern basis'
  | 'Insufficient audit evidence';

export interface GoingConcernAssessmentInput {
  entityName: string;
  reportingPeriodEnd: string;
  cashFlowForecastAvailable: boolean;
  forecastCovers12Months: boolean;
  projected12MonthLiquiditySurplus: number | null; // negative = shortfall
  unrestrictedCash: number;
  undrawnCommittedCreditFacilities: number;
  debtMaturingWithin12Months: number;
  workingCapital: number;
  hasCovenantBreachAtReportingDate: boolean;
  waiverOrRefinancingObtained: boolean;
  managementMitigationPlansFeasible: boolean;
  subsequentEventsAdverse: boolean;
  liquidationIntendedOrNoRealisticAlternative: boolean;
  disclosureAdequateInNotes: boolean;
  evidenceSufficient: boolean;
  auditingFramework?: AuditingFrameworkId;
}

export interface GoingConcernAssessmentResult {
  outcome: GoingConcernOutcome;
  standardRef: string;
  financialDistressLevel: 'Low' | 'Elevated' | 'Severe';
  materialUncertaintyExists: boolean;
  goingConcernBasisAppropriate: boolean;
  disclosureAdequate: boolean;
  liquidityHeadroom: number | null;
  keyIndicators: string[];
  mitigatingFactors: string[];
  requiredReportTreatment: string;
  requiresProfessionalJudgment: boolean;
}

export function evaluateGoingConcernISA570(input: GoingConcernAssessmentInput): GoingConcernAssessmentResult {
  const fw = input.auditingFramework || 'ISA_IAASB';
  const standardRef =
    fw === 'PCAOB'
      ? 'PCAOB AS 2415'
      : fw === 'AICPA_SAS'
      ? 'AU-C 570'
      : fw === 'ISA_LCE'
      ? 'ISA for LCE Part 8'
      : 'ISA 570 (Revised)';

  const keyIndicators: string[] = [];
  const mitigatingFactors: string[] = [];

  const liquidityHeadroom =
    input.projected12MonthLiquiditySurplus !== null
      ? new Decimal(input.projected12MonthLiquiditySurplus).toDecimalPlaces(2).toNumber()
      : new Decimal(input.unrestrictedCash)
          .plus(input.undrawnCommittedCreditFacilities)
          .minus(input.debtMaturingWithin12Months)
          .toDecimalPlaces(2)
          .toNumber();

  if (input.workingCapital < 0) keyIndicators.push('Negative working capital at reporting date.');
  if (input.hasCovenantBreachAtReportingDate && !input.waiverOrRefinancingObtained) {
    keyIndicators.push('Unwaived debt covenant breach at reporting date.');
  }
  if (liquidityHeadroom !== null && liquidityHeadroom < 0) {
    keyIndicators.push('Projected 12-month liquidity headroom is negative.');
  }
  if (input.subsequentEventsAdverse) {
    keyIndicators.push('Adverse post-period subsequent events impact liquidity or operations.');
  }
  if (!input.cashFlowForecastAvailable || !input.forecastCovers12Months) {
    keyIndicators.push('Management 12-month cash flow forecast is incomplete or unavailable.');
  }

  if (input.waiverOrRefinancingObtained) mitigatingFactors.push('Written lender waiver or refinancing agreement obtained.');
  if (input.undrawnCommittedCreditFacilities > 0) mitigatingFactors.push('Undrawn committed credit facilities available.');
  if (input.managementMitigationPlansFeasible) mitigatingFactors.push('Management mitigation plans assessed as feasible.');
  if (liquidityHeadroom !== null && liquidityHeadroom >= 0) mitigatingFactors.push('Positive projected 12-month liquidity coverage.');

  const distressScore =
    (input.workingCapital < 0 ? 1 : 0) +
    (input.hasCovenantBreachAtReportingDate && !input.waiverOrRefinancingObtained ? 2 : 0) +
    (liquidityHeadroom !== null && liquidityHeadroom < 0 ? 2 : 0) +
    (input.subsequentEventsAdverse ? 1 : 0);

  const financialDistressLevel: GoingConcernAssessmentResult['financialDistressLevel'] =
    distressScore >= 3 ? 'Severe' : distressScore >= 1 ? 'Elevated' : 'Low';

  // 1. Liquidation / no realistic alternative -> Inappropriate going-concern basis (ISA 570.21)
  if (input.liquidationIntendedOrNoRealisticAlternative) {
    return {
      outcome: 'Inappropriate use of going-concern basis',
      standardRef: `${standardRef} (ISA 570.21)`,
      financialDistressLevel: 'Severe',
      materialUncertaintyExists: true,
      goingConcernBasisAppropriate: false,
      disclosureAdequate: false,
      liquidityHeadroom,
      keyIndicators: [...keyIndicators, 'Management intends to liquidate or has no realistic alternative but to cease trading.'],
      mitigatingFactors,
      requiredReportTreatment:
        'Adverse Opinion required if financial statements are prepared on a going-concern basis when that basis is inappropriate (ISA 570.21).',
      requiresProfessionalJudgment: true,
    };
  }

  // 2. Insufficient audit evidence (missing forecast / refusal to extend assessment / uncorroborated plans)
  if (!input.evidenceSufficient || !input.cashFlowForecastAvailable || !input.forecastCovers12Months) {
    return {
      outcome: 'Insufficient audit evidence',
      standardRef: `${standardRef} (ISA 570.24)`,
      financialDistressLevel,
      materialUncertaintyExists: distressScore >= 2,
      goingConcernBasisAppropriate: true,
      disclosureAdequate: input.disclosureAdequateInNotes,
      liquidityHeadroom,
      keyIndicators,
      mitigatingFactors,
      requiredReportTreatment:
        'Evaluate scope limitation under ISA 705 (Qualified Opinion or Disclaimer of Opinion depending on pervasiveness) until sufficient going-concern evidence is obtained.',
      requiresProfessionalJudgment: true,
    };
  }

  // 3. Determine whether material uncertainty remains after feasible mitigating factors
  const materialUncertaintyExists =
    (distressScore >= 2 && !(input.waiverOrRefinancingObtained && input.managementMitigationPlansFeasible && liquidityHeadroom >= 0)) ||
    (input.hasCovenantBreachAtReportingDate && !input.waiverOrRefinancingObtained);

  if (!materialUncertaintyExists) {
    return {
      outcome: 'No material uncertainty identified',
      standardRef,
      financialDistressLevel,
      materialUncertaintyExists: false,
      goingConcernBasisAppropriate: true,
      disclosureAdequate: true,
      liquidityHeadroom,
      keyIndicators,
      mitigatingFactors,
      requiredReportTreatment:
        'No Material Uncertainty Related to Going Concern section required. Document close-call judgments if distress indicators were elevated.',
      requiresProfessionalJudgment: true,
    };
  }

  if (input.disclosureAdequateInNotes) {
    return {
      outcome: 'Material uncertainty — adequate disclosure',
      standardRef: `${standardRef} (ISA 570.22)`,
      financialDistressLevel,
      materialUncertaintyExists: true,
      goingConcernBasisAppropriate: true,
      disclosureAdequate: true,
      liquidityHeadroom,
      keyIndicators,
      mitigatingFactors,
      requiredReportTreatment:
        'Express an Unmodified Opinion (absent other modifying matters) and include a separate "Material Uncertainty Related to Going Concern" section drawing attention to the note disclosure (ISA 570.22).',
      requiresProfessionalJudgment: true,
    };
  }

  return {
    outcome: 'Material uncertainty — inadequate disclosure',
    standardRef: `${standardRef} (ISA 570.23)`,
    financialDistressLevel,
    materialUncertaintyExists: true,
    goingConcernBasisAppropriate: true,
    disclosureAdequate: false,
    liquidityHeadroom,
    keyIndicators,
    mitigatingFactors,
    requiredReportTreatment:
      'Express a Qualified Opinion or Adverse Opinion under ISA 705 (depending on pervasiveness) and state in the Basis for Opinion that a material uncertainty exists and has not been adequately disclosed (ISA 570.23).',
    requiresProfessionalJudgment: true,
  };
}

// ----------------------------------------------------------------------------
// CONTRACTUAL LOAN CLASSIFICATION (IAS 1) & CONFIGURABLE COVENANT ENGINE
// ----------------------------------------------------------------------------

export type CovenantMetricType =
  | 'min_unrestricted_cash'
  | 'min_interest_coverage'
  | 'max_debt_to_equity'
  | 'max_leverage_debt_to_ebitda'
  | 'min_current_ratio'
  | 'min_dscr'
  | 'max_borrowing_limit'
  | 'min_net_worth';

export interface ContractualCovenantRule {
  id: string;
  name: string;
  metricType: CovenantMetricType;
  threshold: number;
  contractReference: string;
  definitionText: string;
  definitionConfirmed: boolean;
  testingDate: string; // e.g., '2025-12-31' or '2026-03-31'
  complianceRequiredAtReportingDate: boolean; // IAS 1 (2022 Non-current Liabilities with Covenants): covenants tested AFTER reporting date do not affect reporting-date classification
  deductPayablesPerContract?: boolean; // Defaults FALSE — ordinary AP is NEVER deducted unless explicitly specified in contract
  gracePeriodActive?: boolean;
  waiverObtainedAtReportingDate?: boolean;
  refinancingUnconditionalAtReportingDate?: boolean;
}

export interface CashRestrictionBreakdown {
  unrestrictedCash: number;
  restrictedCash: number;
  escrowDeposits: number;
  pledgedOrCollateralCash: number;
  blockedDeposits: number;
  ordinaryAccountsPayable: number;
  overdueContractualCashClaims?: number; // Only deducted if contract explicitly requires it
}

export interface ContractualCovenantEvaluationItem {
  ruleId: string;
  name: string;
  contractReference: string;
  definitionStatus: 'Contract Confirmed' | 'Provisional — Contract Required';
  thresholdDisplay: string;
  actualValue: number | null;
  actualDisplay: string;
  status: 'Compliant' | 'Borderline' | 'Breach — Reporting Date' | 'Future Covenant (Disclose Only)' | 'Waived at Reporting Date' | 'Not Calculable';
  triggersIas1Reclassification: boolean;
  rationale: string;
}

export interface LoanClassificationAndCovenantResult {
  ias1VersionApplied: string;
  evaluations: ContractualCovenantEvaluationItem[];
  unrestrictedCashConfirmed: number;
  totalRestrictedAndEncumberedCash: number;
  ordinaryPayablesDeductedFromCash: boolean;
  hasReportingDateBreachWithoutWaiver: boolean;
  reclassifyNonCurrentDebtToCurrent: boolean;
  reclassifiedDebtAmount: number;
  nonCurrentDebtAfterClassification: number;
  currentDebtAfterClassification: number;
  totalDebtBefore: number;
  totalDebtAfter: number;
  totalLiabilitiesUnchanged: boolean;
  classificationRationale: string;
  provisionalWarnings: string[];
}

export function evaluateContractualCovenantsAndLoanClassification(params: {
  reportingPeriodEnd: string;
  accountingFramework: AccountingFrameworkId;
  longTermDebt: number;
  shortTermDebt: number;
  ebit: number;
  ebitda: number;
  interestExpense: number;
  totalDebt: number;
  totalEquity: number;
  totalCurrentAssets: number;
  totalCurrentLiabilities: number;
  annualDebtService?: number;
  cashBreakdown: CashRestrictionBreakdown;
  covenantRules: ContractualCovenantRule[];
  hasUnconditionalRightToDefer12Months: boolean;
}): LoanClassificationAndCovenantResult {
  const isPost2024 = params.reportingPeriodEnd >= '2024-01-01';
  const ias1VersionApplied =
    params.accountingFramework === 'US_GAAP'
      ? 'FASB ASC 470-10-45 (Debt Classification & Covenant Violations)'
      : isPost2024
      ? 'IAS 1 (Amended 2020 & 2022 — Non-current Liabilities with Covenants, effective 2024-01-01)'
      : 'IAS 1.69–76 (Pre-2024 Amendments)';

  const totalRestrictedAndEncumberedCash = new Decimal(params.cashBreakdown.restrictedCash || 0)
    .plus(params.cashBreakdown.escrowDeposits || 0)
    .plus(params.cashBreakdown.pledgedOrCollateralCash || 0)
    .plus(params.cashBreakdown.blockedDeposits || 0)
    .toDecimalPlaces(2)
    .toNumber();

  const unrestrictedCashConfirmed = new Decimal(params.cashBreakdown.unrestrictedCash || 0).toDecimalPlaces(2).toNumber();
  const evaluations: ContractualCovenantEvaluationItem[] = [];
  const provisionalWarnings: string[] = [];
  let ordinaryPayablesDeductedFromCash = false;
  let hasReportingDateBreachWithoutWaiver = false;

  for (const rule of params.covenantRules) {
    const defStatus = rule.definitionConfirmed ? 'Contract Confirmed' : 'Provisional — Contract Required';
    if (!rule.definitionConfirmed) {
      provisionalWarnings.push(
        `Covenant "${rule.name}" (${rule.contractReference || 'Unreferenced'}) is provisional until executed loan agreement definitions are verified.`
      );
    }

    let actual: number | null = null;
    let breached = false;
    let borderline = false;
    let thresholdDisplay = '';
    let actualDisplay = 'Not Calculable';

    if (rule.metricType === 'min_unrestricted_cash') {
      // CRITICAL RULE (Part 5.2): NEVER deduct ordinary AP from unrestricted cash unless contract explicitly requires it!
      const deductAp = Boolean(rule.deductPayablesPerContract);
      if (deductAp) ordinaryPayablesDeductedFromCash = true;
      const cashMetric = deductAp
        ? new Decimal(unrestrictedCashConfirmed).minus(params.cashBreakdown.overdueContractualCashClaims ?? params.cashBreakdown.ordinaryAccountsPayable).toDecimalPlaces(2).toNumber()
        : unrestrictedCashConfirmed;
      actual = cashMetric;
      thresholdDisplay = `>= ${rule.threshold.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      actualDisplay = cashMetric.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      breached = cashMetric < rule.threshold;
      borderline = !breached && cashMetric <= rule.threshold * 1.05;
    } else if (rule.metricType === 'min_interest_coverage') {
      thresholdDisplay = `>= ${rule.threshold.toFixed(2)}x`;
      if (params.interestExpense > 0) {
        actual = new Decimal(params.ebit).div(params.interestExpense).toDecimalPlaces(2).toNumber();
        actualDisplay = `${actual.toFixed(2)}x`;
        breached = actual < rule.threshold;
        borderline = !breached && actual <= rule.threshold * 1.05;
      }
    } else if (rule.metricType === 'max_debt_to_equity') {
      thresholdDisplay = `<= ${rule.threshold.toFixed(2)}x`;
      if (params.totalEquity > 0) {
        actual = new Decimal(params.totalDebt).div(params.totalEquity).toDecimalPlaces(2).toNumber();
        actualDisplay = `${actual.toFixed(2)}x`;
        breached = actual > rule.threshold;
        borderline = !breached && actual >= rule.threshold * 0.95;
      }
    } else if (rule.metricType === 'max_leverage_debt_to_ebitda') {
      thresholdDisplay = `<= ${rule.threshold.toFixed(2)}x`;
      if (params.ebitda > 0) {
        actual = new Decimal(params.totalDebt).div(params.ebitda).toDecimalPlaces(2).toNumber();
        actualDisplay = `${actual.toFixed(2)}x`;
        breached = actual > rule.threshold;
        borderline = !breached && actual >= rule.threshold * 0.95;
      }
    } else if (rule.metricType === 'min_current_ratio') {
      thresholdDisplay = `>= ${rule.threshold.toFixed(2)}x`;
      if (params.totalCurrentLiabilities > 0) {
        actual = new Decimal(params.totalCurrentAssets).div(params.totalCurrentLiabilities).toDecimalPlaces(2).toNumber();
        actualDisplay = `${actual.toFixed(2)}x`;
        breached = actual < rule.threshold;
        borderline = !breached && actual <= rule.threshold * 1.05;
      }
    } else if (rule.metricType === 'min_dscr') {
      thresholdDisplay = `>= ${rule.threshold.toFixed(2)}x`;
      if (params.annualDebtService && params.annualDebtService > 0) {
        actual = new Decimal(params.ebitda).div(params.annualDebtService).toDecimalPlaces(2).toNumber();
        actualDisplay = `${actual.toFixed(2)}x`;
        breached = actual < rule.threshold;
        borderline = !breached && actual <= rule.threshold * 1.05;
      }
    } else if (rule.metricType === 'max_borrowing_limit') {
      thresholdDisplay = `<= ${rule.threshold.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      actual = params.totalDebt;
      actualDisplay = actual.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      breached = actual > rule.threshold;
      borderline = !breached && actual >= rule.threshold * 0.95;
    } else if (rule.metricType === 'min_net_worth') {
      thresholdDisplay = `>= ${rule.threshold.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      actual = params.totalEquity;
      actualDisplay = actual.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      breached = actual < rule.threshold;
      borderline = !breached && actual <= rule.threshold * 1.05;
    }

    let status: ContractualCovenantEvaluationItem['status'] = 'Not Calculable';
    let triggersIas1Reclassification = false;
    let rationale = '';

    if (actual === null) {
      status = 'Not Calculable';
      rationale = 'Required financial denominator or contractual metric is missing or zero.';
    } else if (!breached) {
      status = borderline ? 'Borderline' : 'Compliant';
      rationale =
        rule.metricType === 'min_unrestricted_cash' && !rule.deductPayablesPerContract
          ? 'Unrestricted cash evaluated strictly per contractual cash definition without deducting ordinary accounts payable.'
          : 'Observed metric satisfies contractual covenant threshold.';
    } else if (!rule.complianceRequiredAtReportingDate && isPost2024 && params.accountingFramework !== 'US_GAAP') {
      // IAS 1.72B (2022 Amendments): covenants to be complied with AFTER the reporting date do NOT affect classification at reporting date — disclose under IAS 1.76ZA instead
      status = 'Future Covenant (Disclose Only)';
      triggersIas1Reclassification = false;
      rationale = 'Covenant is tested AFTER the reporting date. Under IAS 1.72B (2022 Amendments), future covenants do not trigger reporting-date reclassification; disclose risk under IAS 1.76ZA.';
    } else if (rule.waiverObtainedAtReportingDate || rule.refinancingUnconditionalAtReportingDate || rule.gracePeriodActive) {
      status = 'Waived at Reporting Date';
      triggersIas1Reclassification = false;
      rationale = rule.waiverObtainedAtReportingDate
        ? 'Valid lender waiver obtained on or before reporting date (IAS 1.75) preserving unconditional right to defer settlement >= 12 months.'
        : rule.refinancingUnconditionalAtReportingDate
        ? 'Unconditional refinancing right existed at reporting date.'
        : 'Contractual grace period >= 12 months confirmed at reporting date.';
    } else {
      status = 'Breach — Reporting Date';
      triggersIas1Reclassification = true;
      hasReportingDateBreachWithoutWaiver = true;
      rationale = 'Reporting-date covenant breach without valid waiver or 12-month grace period removes unconditional right to defer settlement (IAS 1.74).';
    }

    evaluations.push({
      ruleId: rule.id,
      name: rule.name,
      contractReference: rule.contractReference || 'Unreferenced Loan Facility',
      definitionStatus: defStatus,
      thresholdDisplay,
      actualValue: actual,
      actualDisplay,
      status,
      triggersIas1Reclassification,
      rationale,
    });
  }

  const reclassifyNonCurrentDebtToCurrent =
    params.longTermDebt > 0 &&
    (hasReportingDateBreachWithoutWaiver || !params.hasUnconditionalRightToDefer12Months);

  const reclassifiedDebtAmount = reclassifyNonCurrentDebtToCurrent
    ? new Decimal(params.longTermDebt).toDecimalPlaces(2).toNumber()
    : 0;
  const nonCurrentDebtAfterClassification = new Decimal(params.longTermDebt)
    .minus(reclassifiedDebtAmount)
    .toDecimalPlaces(2)
    .toNumber();
  const currentDebtAfterClassification = new Decimal(params.shortTermDebt)
    .plus(reclassifiedDebtAmount)
    .toDecimalPlaces(2)
    .toNumber();
  const totalDebtBefore = new Decimal(params.shortTermDebt).plus(params.longTermDebt).toDecimalPlaces(2).toNumber();
  const totalDebtAfter = new Decimal(currentDebtAfterClassification).plus(nonCurrentDebtAfterClassification).toDecimalPlaces(2).toNumber();

  const classificationRationale = reclassifyNonCurrentDebtToCurrent
    ? `${ias1VersionApplied}: Reclassify ${reclassifiedDebtAmount.toFixed(2)} from Non-Current Debt to Current Liabilities because reporting-date deferral rights were not met without waiver. Total Debt and Total Liabilities remain strictly unchanged (${totalDebtAfter.toFixed(2)}).`
    : `${ias1VersionApplied}: Non-current loan classification (${params.longTermDebt.toFixed(2)}) remains appropriate at reporting date; no unwaived reporting-date covenant breach removes the entity's right to defer settlement for at least 12 months.`;

  return {
    ias1VersionApplied,
    evaluations,
    unrestrictedCashConfirmed,
    totalRestrictedAndEncumberedCash,
    ordinaryPayablesDeductedFromCash,
    hasReportingDateBreachWithoutWaiver,
    reclassifyNonCurrentDebtToCurrent,
    reclassifiedDebtAmount,
    nonCurrentDebtAfterClassification,
    currentDebtAfterClassification,
    totalDebtBefore,
    totalDebtAfter,
    totalLiabilitiesUnchanged: Math.abs(totalDebtBefore - totalDebtAfter) < 0.005,
    classificationRationale,
    provisionalWarnings,
  };
}

// ----------------------------------------------------------------------------
// TRANSPARENT NON-FRAUD ANOMALY CLASSIFICATION & RISK SCORING (PART 8)
// ----------------------------------------------------------------------------

export type AuditAnomalyClassification =
  | 'Confirmed error'
  | 'Potential error'
  | 'Unusual transaction'
  | 'Statistical outlier'
  | 'Missing documentation'
  | 'Reconciliation difference'
  | 'Control weakness'
  | 'Possible fraud indicator'
  | 'Accounting policy exception'
  | 'Expected legitimate transaction';

export interface AnomalyRiskScoringInput {
  id: string;
  title: string;
  description: string;
  amount: number;
  overallMateriality: number;
  populationSize: number;
  sampleSize: number;
  isStandardAccountingAdjustment: boolean;
  hasManagementOverrideOrConcealmentEvidence: boolean;
  hasMissingDocumentation: boolean;
  hasReconciliationDifference: boolean;
  hasControlDeficiency: boolean;
  inherentRisk: 1 | 2 | 3 | 4 | 5;
  controlRisk: 1 | 2 | 3 | 4 | 5;
  detectionRisk: 1 | 2 | 3 | 4 | 5;
  fraudIndicators: 0 | 1 | 2 | 3 | 4 | 5;
  financialImpactScore: 1 | 2 | 3 | 4 | 5;
  likelihoodScore: 1 | 2 | 3 | 4 | 5;
  evidenceReliability: 1 | 2 | 3 | 4 | 5; // 5 = strong independent evidence, 1 = weak/missing
}

export interface ScoredAuditAnomaly {
  id: string;
  title: string;
  classification: AuditAnomalyClassification;
  isFraudIndicator: boolean;
  compositeScore: number; // 0-100 transparent weighted score
  riskBand: 'Low' | 'Medium' | 'High' | 'Elevated — Fraud Inquiry Required';
  factorBreakdown: {
    inherentRisk: number;
    controlRisk: number;
    detectionRisk: number;
    fraudIndicators: number;
    financialImpact: number;
    likelihood: number;
    evidenceWeaknessPenalty: number;
  };
  populationWarning: string | null;
  canGenerateAutomaticAje: boolean;
  rationale: string;
}

export function classifyAndScoreAuditAnomaly(input: AnomalyRiskScoringInput): ScoredAuditAnomaly {
  // CRITICAL RULE (Part 8): Never label a standard accounting adjustment as a fraud anomaly merely because it is material!
  let classification: AuditAnomalyClassification = 'Unusual transaction';
  if (input.hasManagementOverrideOrConcealmentEvidence && input.fraudIndicators >= 3) {
    classification = 'Possible fraud indicator';
  } else if (input.isStandardAccountingAdjustment) {
    classification = input.hasMissingDocumentation ? 'Potential error' : 'Accounting policy exception';
  } else if (input.hasReconciliationDifference) {
    classification = 'Reconciliation difference';
  } else if (input.hasMissingDocumentation) {
    classification = 'Missing documentation';
  } else if (input.hasControlDeficiency) {
    classification = 'Control weakness';
  } else if (input.amount > 0 && input.overallMateriality > 0 && input.amount >= input.overallMateriality) {
    classification = 'Statistical outlier';
  } else {
    classification = 'Expected legitimate transaction';
  }

  const evidenceWeakness = 6 - input.evidenceReliability; // 1..5
  // Transparent weighted formula (max raw = 100)
  const weighted =
    (input.inherentRisk / 5) * 15 +
    (input.controlRisk / 5) * 15 +
    (input.detectionRisk / 5) * 10 +
    (input.fraudIndicators / 5) * 20 +
    (input.financialImpactScore / 5) * 20 +
    (input.likelihoodScore / 5) * 10 +
    (evidenceWeakness / 5) * 10;

  const compositeScore = new Decimal(weighted).toDecimalPlaces(1).toNumber();
  const isFraudIndicator = classification === 'Possible fraud indicator';

  const riskBand: ScoredAuditAnomaly['riskBand'] = isFraudIndicator
    ? 'Elevated — Fraud Inquiry Required'
    : compositeScore >= 70
    ? 'High'
    : compositeScore >= 45
    ? 'Medium'
    : 'Low';

  const populationWarning =
    input.populationSize < 30 || input.sampleSize < 15
      ? `Small population / sample size warning (N=${input.populationSize}, n=${input.sampleSize}): statistical outlier tests have limited inference power and require substantive corroboration.`
      : null;

  // Part 3.1: Never generate AJEs purely from unexplained statistical anomalies
  const canGenerateAutomaticAje =
    classification === ('Confirmed error' as AuditAnomalyClassification) ||
    classification === 'Accounting policy exception';

  return {
    id: input.id,
    title: input.title,
    classification,
    isFraudIndicator,
    compositeScore,
    riskBand,
    factorBreakdown: {
      inherentRisk: input.inherentRisk,
      controlRisk: input.controlRisk,
      detectionRisk: input.detectionRisk,
      fraudIndicators: input.fraudIndicators,
      financialImpact: input.financialImpactScore,
      likelihood: input.likelihoodScore,
      evidenceWeaknessPenalty: evidenceWeakness,
    },
    populationWarning,
    canGenerateAutomaticAje,
    rationale: isFraudIndicator
      ? 'Corroborated fraud risk indicators (override/concealment) present; escalate under ISA 240.'
      : input.isStandardAccountingAdjustment
      ? 'Classified as accounting valuation / policy adjustment — NOT a fraud anomaly unless corroborating fraud evidence exists.'
      : 'Evaluated using transparent multi-factor risk methodology; requires substantive audit verification before proposing any AJE.',
  };
}

// ----------------------------------------------------------------------------
// CENTRALIZED MULTI-BASIS FINANCIAL SNAPSHOT ENGINE (PART 2 & PART 6 & PART 7)
// ----------------------------------------------------------------------------

function classifyAccountCategory(
  code: string,
  name: string,
  existing?: TrialBalanceRow['fsCategory']
): TrialBalanceRow['fsCategory'] {
  if (existing && existing !== 'Unmapped') return existing;
  const n = `${code} ${name}`.toLowerCase();
  // Check P&L expense / income keywords BEFORE balance sheet keywords so "ECL Expense" or "Bad Debt Expense" never maps to Trade Receivables
  if (/income tax|tax expense/.test(n)) return 'Income Tax';
  if (/interest expense|finance cost|\bfx\b|foreign exchange|interest income/.test(n)) return 'Finance Costs';
  if (/cost of|\bcogs\b|direct cost|claims incurred/.test(n)) return 'Cost of Sales';
  if (/\bexpense\b|\bdepreciation\b|\bamortization\b|\brent\b|\butilities\b|\bmaintenance\b|\bfuel\b|\bpayroll\b|\bsalaries\b|bad debt expense|ecl expense|credit loss expense/.test(n)) {
    return 'Operating Expenses';
  }
  if (/revenue|sales|fee income|tuition|grant income|premium/.test(n)) return 'Revenue';
  if (/restricted\s*cash|escrow|pledged\s*cash/.test(n)) return 'Restricted Cash (Non-Current)';
  if (/cash|bank/.test(n)) return 'Cash & Equivalents';
  if (/receivable|allowance.*credit|allowance.*ecl|bad debt.*allow|doubtful/.test(n)) return 'Trade Receivables';
  if (/inventory|stock|obsolescence.*prov|nrv.*prov/.test(n)) return 'Inventory';
  if (/prepaid|other current asset/.test(n)) return 'Other Current Assets';
  if (/intangible|goodwill|r&d|development asset/.test(n)) return 'Intangible & R&D Assets';
  if (/property|plant|equipment|ppe|right-of-use|rou|fixed asset|accumulated dep/.test(n)) return 'Property, Plant & Equipment';
  if (/accounts payable|trade payable/.test(n)) return 'Trade Payables';
  if (/short[- ]term.*debt|short[- ]term.*borrow|current portion.*debt|bank overdraft|revolving/.test(n)) return 'Short-Term Borrowings';
  if (/accrued|deferred rev|vat|tax payable|current liab|provision/.test(n)) return 'Other Current Liabilities';
  if (/long[- ]term.*debt|senior loan|term loan|bond|lease liab.*non/.test(n)) return 'Long-Term Debt';
  if (/deferred tax liab|non[- ]current liab/.test(n)) return 'Other Non-Current Liabilities';
  if (/share capital|common stock|retained earnings|equity|reserves|dividend/.test(n)) return 'Share Capital & Reserves';
  return 'Operating Expenses';
}

function isContraReceivableAccount(code: string, name: string): boolean {
  const s = `${code} ${name}`.toLowerCase();
  if (/expense/.test(s)) return false;
  return /allowance|ecl|credit\s*loss|bad\s*debt.*prov|doubtful/i.test(s);
}

function isContraInventoryAccount(code: string, name: string): boolean {
  const s = `${code} ${name}`.toLowerCase();
  if (/expense|cost of/.test(s)) return false;
  return /provision|reserve|write[- ]?down|obsolescence|nrv\s*allowance/i.test(s);
}

function computeBasisFromTrialBalanceAndEntries(params: {
  basisId: ReportingBasisId;
  engagementId: string;
  entityId: string;
  period: string;
  currency: string;
  trialBalance: TrialBalanceRow[];
  entriesToApply: UniversalJournalEntry[];
  reclassifyDebtAmount?: number;
  explicitOperatingCashFlow?: number | null;
  explicitInvestingCashFlow?: number | null;
  explicitFinancingCashFlow?: number | null;
  timestamp: string;
}): BasisFinancialSummary {
  const accMap = new Map<
    string,
    {
      accountCode: string;
      accountName: string;
      fsCategory: TrialBalanceRow['fsCategory'];
      origDr: Decimal;
      origCr: Decimal;
      adjDr: Decimal;
      adjCr: Decimal;
      sourceRefs: Set<string>;
    }
  >();

  for (const row of params.trialBalance) {
    const key = row.accountCode.trim();
    const prev = accMap.get(key);
    if (prev) {
      prev.origDr = prev.origDr.plus(row.debit || 0);
      prev.origCr = prev.origCr.plus(row.credit || 0);
    } else {
      accMap.set(key, {
        accountCode: key,
        accountName: row.accountName,
        fsCategory: row.fsCategory,
        origDr: new Decimal(row.debit || 0),
        origCr: new Decimal(row.credit || 0),
        adjDr: new Decimal(0),
        adjCr: new Decimal(0),
        sourceRefs: new Set(['Source Trial Balance']),
      });
    }
  }

  let restrictedCashReclassAmount = new Decimal(0);
  const appliedEntryIds: string[] = [];

  for (const entry of params.entriesToApply) {
    const check = validateUniversalJournalEntry(entry);
    if (Math.abs(check.imbalance) > 0.005) continue;
    appliedEntryIds.push(entry.reference);

    // Detect pure restricted cash reclassification (Dr Restricted Cash / Cr Unrestricted Cash)
    let hasRestrictedDr = false;
    let hasCashCr = false;
    let reclassAmt = new Decimal(0);

    for (const line of entry.lines) {
      const key = line.accountCode.trim();
      const existing = accMap.get(key);
      const cat = classifyAccountCategory(key, line.accountName, existing?.fsCategory);
      if (cat === 'Restricted Cash (Non-Current)' && line.debit > 0) {
        hasRestrictedDr = true;
        reclassAmt = reclassAmt.plus(line.debit);
      }
      if (cat === 'Cash & Equivalents' && line.credit > 0) {
        hasCashCr = true;
      }

      if (existing) {
        existing.adjDr = existing.adjDr.plus(line.debit || 0);
        existing.adjCr = existing.adjCr.plus(line.credit || 0);
        existing.sourceRefs.add(entry.reference);
      } else {
        accMap.set(key, {
          accountCode: key,
          accountName: line.accountName,
          fsCategory: cat,
          origDr: new Decimal(0),
          origCr: new Decimal(0),
          adjDr: new Decimal(line.debit || 0),
          adjCr: new Decimal(line.credit || 0),
          sourceRefs: new Set([entry.reference]),
        });
      }
    }
    if (hasRestrictedDr && hasCashCr) {
      restrictedCashReclassAmount = restrictedCashReclassAmount.plus(reclassAmt);
    }
  }

  let tbDr = new Decimal(0);
  let tbCr = new Decimal(0);
  let revenue = new Decimal(0);
  let cogs = new Decimal(0);
  let opex = new Decimal(0);
  let da = new Decimal(0);
  let interestExpense = new Decimal(0);
  let otherFinanceNet = new Decimal(0);
  let taxExpense = new Decimal(0);

  let unrestrictedCash = new Decimal(0);
  let restrictedCash = new Decimal(0);
  let arGross = new Decimal(0);
  let arAllowance = new Decimal(0);
  let invGross = new Decimal(0);
  let invProvision = new Decimal(0);
  let otherCurrentAssets = new Decimal(0);
  let nonCurrentAssets = new Decimal(0);

  let ap = new Decimal(0);
  let shortTermDebt = new Decimal(0);
  let otherCurrentLiabilities = new Decimal(0);
  let longTermDebt = new Decimal(0);
  let otherNonCurrentLiabilities = new Decimal(0);
  let openingEquity = new Decimal(0);

  const lineMetadata: AuditedLineMetadata[] = [];

  for (const acc of accMap.values()) {
    const netOrig = acc.origDr.minus(acc.origCr);
    const netAdj = acc.adjDr.minus(acc.adjCr);
    const netFinal = netOrig.plus(netAdj);

    const finalDr = netFinal.gt(0) ? netFinal : new Decimal(0);
    const finalCr = netFinal.lt(0) ? netFinal.abs() : new Decimal(0);
    tbDr = tbDr.plus(finalDr);
    tbCr = tbCr.plus(finalCr);

    const isCreditNormal = [
      'Revenue',
      'Trade Payables',
      'Short-Term Borrowings',
      'Other Current Liabilities',
      'Long-Term Debt',
      'Other Non-Current Liabilities',
      'Share Capital & Reserves',
    ].includes(acc.fsCategory);

    const signedOrig = isCreditNormal ? netOrig.neg() : netOrig;
    const signedAdj = isCreditNormal ? netAdj.neg() : netAdj;
    const signedFinal = isCreditNormal ? netFinal.neg() : netFinal;

    lineMetadata.push({
      engagementId: params.engagementId,
      entityId: params.entityId,
      period: params.period,
      currency: params.currency,
      accountCode: acc.accountCode,
      accountName: acc.accountName,
      fsCategory: acc.fsCategory,
      original: signedOrig.toDecimalPlaces(2).toNumber(),
      adjustment: signedAdj.toDecimalPlaces(2).toNumber(),
      final: signedFinal.toDecimalPlaces(2).toNumber(),
      sourceRef: Array.from(acc.sourceRefs).join(', '),
      formula: isCreditNormal ? 'Credits − Debits' : 'Debits − Credits',
      timestamp: params.timestamp,
      reviewStatus: params.basisId === 'POSTED_ADJUSTMENTS' ? 'Approved' : 'Prepared',
    });

    switch (acc.fsCategory) {
      case 'Revenue':
        revenue = revenue.plus(netFinal.neg());
        break;
      case 'Cost of Sales':
        cogs = cogs.plus(netFinal);
        break;
      case 'Operating Expenses':
        if (/depreciation|amortization/i.test(acc.accountName)) {
          da = da.plus(netFinal);
        } else {
          opex = opex.plus(netFinal);
        }
        break;
      case 'Finance Costs':
        if (/interest expense|finance cost/i.test(acc.accountName) || netFinal.gte(0)) {
          interestExpense = interestExpense.plus(netFinal);
        } else {
          otherFinanceNet = otherFinanceNet.plus(netFinal.neg());
        }
        break;
      case 'Income Tax':
        taxExpense = taxExpense.plus(netFinal);
        break;
      case 'Cash & Equivalents':
        unrestrictedCash = unrestrictedCash.plus(netFinal);
        break;
      case 'Restricted Cash (Non-Current)':
        restrictedCash = restrictedCash.plus(netFinal);
        break;
      case 'Trade Receivables':
        if (isContraReceivableAccount(acc.accountCode, acc.accountName)) {
          arAllowance = arAllowance.plus(netFinal.neg());
        } else {
          arGross = arGross.plus(netFinal);
        }
        break;
      case 'Inventory':
        if (isContraInventoryAccount(acc.accountCode, acc.accountName)) {
          invProvision = invProvision.plus(netFinal.neg());
        } else {
          invGross = invGross.plus(netFinal);
        }
        break;
      case 'Other Current Assets':
        otherCurrentAssets = otherCurrentAssets.plus(netFinal);
        break;
      case 'Property, Plant & Equipment':
      case 'Intangible & R&D Assets':
        nonCurrentAssets = nonCurrentAssets.plus(netFinal);
        break;
      case 'Trade Payables':
        ap = ap.plus(netFinal.neg());
        break;
      case 'Short-Term Borrowings':
        shortTermDebt = shortTermDebt.plus(netFinal.neg());
        break;
      case 'Other Current Liabilities':
        otherCurrentLiabilities = otherCurrentLiabilities.plus(netFinal.neg());
        break;
      case 'Long-Term Debt':
        longTermDebt = longTermDebt.plus(netFinal.neg());
        break;
      case 'Other Non-Current Liabilities':
        otherNonCurrentLiabilities = otherNonCurrentLiabilities.plus(netFinal.neg());
        break;
      case 'Share Capital & Reserves':
        openingEquity = openingEquity.plus(netFinal.neg());
        break;
      case 'Unmapped':
        break;
    }
  }

  // IAS 1 Debt Reclassification (strictly shifts Non-Current -> Current, NEVER changes Total Liabilities!)
  const reclassDebt = Decimal.min(
    Decimal.max(0, longTermDebt),
    new Decimal(Math.max(0, params.reclassifyDebtAmount || 0))
  );
  const effectiveLongTermDebt = longTermDebt.minus(reclassDebt);
  const effectiveCurrentLiabilities = ap.plus(shortTermDebt).plus(otherCurrentLiabilities).plus(reclassDebt);
  const totalNonCurrentLiabilities = effectiveLongTermDebt.plus(otherNonCurrentLiabilities);
  const totalLiabilities = effectiveCurrentLiabilities.plus(totalNonCurrentLiabilities);

  const grossProfit = revenue.minus(cogs);
  const operatingProfit = grossProfit.minus(opex).minus(da);
  const ebitda = operatingProfit.plus(da);
  const profitBeforeTax = operatingProfit.minus(interestExpense).plus(otherFinanceNet);
  const netProfit = profitBeforeTax.minus(taxExpense);

  const tradeReceivablesNet = arGross.minus(arAllowance);
  const inventoryNet = invGross.minus(invProvision);
  const totalCurrentAssets = unrestrictedCash.plus(tradeReceivablesNet).plus(inventoryNet).plus(otherCurrentAssets);
  const totalNonCurrentAssetsAll = nonCurrentAssets.plus(restrictedCash);
  const totalAssets = totalCurrentAssets.plus(totalNonCurrentAssetsAll);
  const totalEquity = openingEquity.plus(netProfit);
  const workingCapital = totalCurrentAssets.minus(effectiveCurrentLiabilities);
  const balanceSheetDifference = totalAssets.minus(totalLiabilities.plus(totalEquity));

  const tbVariance = tbDr.minus(tbCr).toDecimalPlaces(2).toNumber();

  // Restricted cash reclassification NEVER alters Operating Cash Flow (Part 6.2 & Test 6)
  const operatingCashFlow =
    params.explicitOperatingCashFlow !== undefined ? params.explicitOperatingCashFlow : null;
  const investingCashFlow =
    params.explicitInvestingCashFlow !== undefined ? params.explicitInvestingCashFlow : null;
  const financingCashFlow =
    params.explicitFinancingCashFlow !== undefined ? params.explicitFinancingCashFlow : null;

  return {
    basisId: params.basisId,
    basisLabel: REPORTING_BASIS_LABELS[params.basisId],
    isProFormaOnly: params.basisId === 'FULLY_ADJUSTED_PRO_FORMA',
    tbTotalDebits: tbDr.toDecimalPlaces(2).toNumber(),
    tbTotalCredits: tbCr.toDecimalPlaces(2).toNumber(),
    tbVariance,
    tbBalanced: Math.abs(tbVariance) <= 0.01,
    revenue: revenue.toDecimalPlaces(2).toNumber(),
    cogs: cogs.toDecimalPlaces(2).toNumber(),
    grossProfit: grossProfit.toDecimalPlaces(2).toNumber(),
    operatingExpenses: opex.toDecimalPlaces(2).toNumber(),
    depreciationAmortization: da.toDecimalPlaces(2).toNumber(),
    operatingProfit: operatingProfit.toDecimalPlaces(2).toNumber(),
    ebitda: ebitda.toDecimalPlaces(2).toNumber(),
    interestExpense: interestExpense.toDecimalPlaces(2).toNumber(),
    otherFinanceNet: otherFinanceNet.toDecimalPlaces(2).toNumber(),
    profitBeforeTax: profitBeforeTax.toDecimalPlaces(2).toNumber(),
    taxExpense: taxExpense.toDecimalPlaces(2).toNumber(),
    netProfit: netProfit.toDecimalPlaces(2).toNumber(),
    unrestrictedCash: unrestrictedCash.toDecimalPlaces(2).toNumber(),
    restrictedCash: restrictedCash.toDecimalPlaces(2).toNumber(),
    tradeReceivablesGross: arGross.toDecimalPlaces(2).toNumber(),
    receivablesAllowance: arAllowance.toDecimalPlaces(2).toNumber(),
    tradeReceivablesNet: tradeReceivablesNet.toDecimalPlaces(2).toNumber(),
    inventoryGross: invGross.toDecimalPlaces(2).toNumber(),
    inventoryProvision: invProvision.toDecimalPlaces(2).toNumber(),
    inventoryNet: inventoryNet.toDecimalPlaces(2).toNumber(),
    otherCurrentAssets: otherCurrentAssets.toDecimalPlaces(2).toNumber(),
    totalCurrentAssets: totalCurrentAssets.toDecimalPlaces(2).toNumber(),
    nonCurrentAssets: totalNonCurrentAssetsAll.toDecimalPlaces(2).toNumber(),
    totalAssets: totalAssets.toDecimalPlaces(2).toNumber(),
    accountsPayable: ap.toDecimalPlaces(2).toNumber(),
    shortTermDebt: shortTermDebt.toDecimalPlaces(2).toNumber(),
    otherCurrentLiabilities: otherCurrentLiabilities.toDecimalPlaces(2).toNumber(),
    reclassifiedDebtCurrent: reclassDebt.toDecimalPlaces(2).toNumber(),
    totalCurrentLiabilities: effectiveCurrentLiabilities.toDecimalPlaces(2).toNumber(),
    longTermDebt: effectiveLongTermDebt.toDecimalPlaces(2).toNumber(),
    otherNonCurrentLiabilities: otherNonCurrentLiabilities.toDecimalPlaces(2).toNumber(),
    totalNonCurrentLiabilities: totalNonCurrentLiabilities.toDecimalPlaces(2).toNumber(),
    totalLiabilities: totalLiabilities.toDecimalPlaces(2).toNumber(),
    totalEquity: totalEquity.toDecimalPlaces(2).toNumber(),
    workingCapital: workingCapital.toDecimalPlaces(2).toNumber(),
    balanceSheetDifference: balanceSheetDifference.toDecimalPlaces(2).toNumber(),
    operatingCashFlow,
    investingCashFlow,
    financingCashFlow,
    restrictedCashReclassAmount: restrictedCashReclassAmount.toDecimalPlaces(2).toNumber(),
    appliedEntryIds,
    lineMetadata,
  };
}

export function buildDeDuplicatedMisstatementRegister(
  entries: UniversalJournalEntry[],
  trialBalance: TrialBalanceRow[]
): MisstatementRegisterSummary {
  const tbMap = new Map<string, TrialBalanceRow>();
  for (const r of trialBalance) tbMap.set(r.accountCode.trim(), r);

  const items: MisstatementItem[] = [];
  const seenKeys = new Map<string, string>();
  let factualPbt = new Decimal(0);
  let judgmentalPbt = new Decimal(0);
  let projectedPbt = new Decimal(0);
  let reclassTotal = new Decimal(0);
  let disclosureCount = 0;
  let scopeCount = 0;
  let dupCount = 0;

  for (const e of entries) {
    const check = validateUniversalJournalEntry(e);
    if (check.totalDebits <= 0) continue;

    let pbtDelta = new Decimal(0);
    let isPureBsReclass = true;

    for (const l of e.lines) {
      const cat = classifyAccountCategory(l.accountCode, l.accountName, tbMap.get(l.accountCode.trim())?.fsCategory);
      if (cat === 'Revenue') {
        pbtDelta = pbtDelta.plus(l.credit).minus(l.debit);
        isPureBsReclass = false;
      } else if (['Cost of Sales', 'Operating Expenses', 'Finance Costs'].includes(cat)) {
        pbtDelta = pbtDelta.minus(l.debit).plus(l.credit);
        isPureBsReclass = false;
      } else if (cat === 'Income Tax') {
        isPureBsReclass = false;
      }
    }

    const type: MisstatementType =
      e.misstatementType ??
      (isPureBsReclass || e.category === 'Reclassification'
        ? 'Reclassification'
        : /estimate|ecl|impairment|provision|nrv|fair value/i.test(`${e.explanation} ${e.category}`)
        ? 'Judgmental'
        : 'Factual');

    const accountCodes = e.lines.map((l) => l.accountCode.trim()).sort();
    const dedupKey = `${accountCodes.join('|')}|${e.category}|${Math.abs(pbtDelta.toNumber()).toFixed(2)}|${check.totalDebits.toFixed(2)}`;
    const existingId = seenKeys.get(dedupKey);

    const existingProvision = e.existingProvisionOffset || 0;
    // Prevent double-counting when an existing provision is already booked
    const netIncremental = isPureBsReclass
      ? 0
      : pbtDelta.abs().gt(existingProvision)
      ? pbtDelta.isNegative()
        ? pbtDelta.plus(existingProvision).toDecimalPlaces(2).toNumber()
        : pbtDelta.minus(existingProvision).toDecimalPlaces(2).toNumber()
      : 0;

    const posted = isAjePostedStatus(e.status) && Boolean(e.postingRef);
    const unadjusted = isAjeUnadjustedStatus(e.status);

    let itemStatus: MisstatementItem['status'] = posted ? 'Posted' : unadjusted ? 'Unadjusted' : 'Resolved';
    if (existingId && existingId !== e.reference) {
      itemStatus = 'Duplicate Blocked';
      dupCount++;
    } else {
      seenKeys.set(dedupKey, e.reference);
    }

    items.push({
      id: `MS-${e.reference}`,
      ajeReference: e.reference,
      description: e.explanation,
      type,
      accountCodes,
      assertion: e.assertion || 'Valuation & Allocation',
      standardRef: e.applicableStandard,
      pbtImpact: isPureBsReclass ? 0 : netIncremental,
      balanceSheetReclassAmount: isPureBsReclass ? check.totalDebits : 0,
      grossAmount: check.totalDebits,
      existingProvisionAlreadyBooked: existingProvision,
      netIncrementalImpact: isPureBsReclass ? check.totalDebits : Math.abs(netIncremental),
      status: itemStatus,
      duplicateOfId: existingId && existingId !== e.reference ? existingId : undefined,
    });

    if (itemStatus === 'Unadjusted') {
      if (type === 'Reclassification') {
        reclassTotal = reclassTotal.plus(check.totalDebits);
      } else if (type === 'Disclosure') {
        disclosureCount++;
      } else if (type === 'Scope Limitation') {
        scopeCount++;
      } else if (type === 'Judgmental') {
        judgmentalPbt = judgmentalPbt.plus(Math.abs(netIncremental));
      } else if (type === 'Projected') {
        projectedPbt = projectedPbt.plus(Math.abs(netIncremental));
      } else {
        factualPbt = factualPbt.plus(Math.abs(netIncremental));
      }
    }
  }

  return {
    items,
    factualPbtTotal: factualPbt.toDecimalPlaces(2).toNumber(),
    judgmentalPbtTotal: judgmentalPbt.toDecimalPlaces(2).toNumber(),
    projectedPbtTotal: projectedPbt.toDecimalPlaces(2).toNumber(),
    totalPbtMisstatements: factualPbt.plus(judgmentalPbt).plus(projectedPbt).toDecimalPlaces(2).toNumber(),
    reclassificationTotal: reclassTotal.toDecimalPlaces(2).toNumber(),
    disclosureIssuesCount: disclosureCount,
    scopeLimitationsCount: scopeCount,
    duplicatesPreventedCount: dupCount,
  };
}

export function computeValidatedFinancialRatios(
  summary: BasisFinancialSummary,
  period: string,
  currency: string,
  daysInPeriod = 365
): ValidatedFinancialRatio[] {
  const NOT_CALC = 'Not Calculable — Insufficient Source Data' as const;

  const makeRatio = (opts: {
    id: string;
    name: string;
    category: RatioCategory;
    formula: string;
    numeratorLabel: string;
    numeratorValue: number | null;
    denominatorLabel: string;
    denominatorValue: number | null;
    sourceAccounts: string[];
    unit: ValidatedFinancialRatio['unit'];
    limitation: string;
    multiplier?: number;
    requirePositiveDenom?: boolean;
  }): ValidatedFinancialRatio => {
    const num = opts.numeratorValue;
    const den = opts.denominatorValue;
    const denomInvalid =
      den === null || Math.abs(den) < 0.005 || (opts.requirePositiveDenom && den <= 0);

    if (num === null || denomInvalid) {
      return {
        id: opts.id,
        name: opts.name,
        category: opts.category,
        value: null,
        display: NOT_CALC,
        status: NOT_CALC,
        formula: opts.formula,
        numeratorLabel: opts.numeratorLabel,
        numeratorValue: num,
        denominatorLabel: opts.denominatorLabel,
        denominatorValue: den,
        sourceAccounts: opts.sourceAccounts,
        reportingBasis: summary.basisId,
        period,
        currency,
        unit: opts.unit,
        limitation: `${opts.limitation} Denominator (${opts.denominatorLabel}) or required source data is missing/zero.`,
      };
    }

    const mult = opts.multiplier ?? 1;
    const val = new Decimal(num).div(den).mul(mult).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
    const display =
      opts.unit === 'percent'
        ? `${val.toFixed(2)}%`
        : opts.unit === 'days'
        ? `${val.toFixed(1)} days`
        : opts.unit === 'multiple'
        ? `${val.toFixed(2)}x`
        : `${currency} ${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    return {
      id: opts.id,
      name: opts.name,
      category: opts.category,
      value: val,
      display,
      status: 'Calculated',
      formula: opts.formula,
      numeratorLabel: opts.numeratorLabel,
      numeratorValue: num,
      denominatorLabel: opts.denominatorLabel,
      denominatorValue: den,
      sourceAccounts: opts.sourceAccounts,
      reportingBasis: summary.basisId,
      period,
      currency,
      unit: opts.unit,
      limitation: opts.limitation,
    };
  };

  const totalDebt = new Decimal(summary.shortTermDebt)
    .plus(summary.reclassifiedDebtCurrent)
    .plus(summary.longTermDebt)
    .toDecimalPlaces(2)
    .toNumber();
  const quickAssets = new Decimal(summary.unrestrictedCash)
    .plus(summary.tradeReceivablesNet)
    .toDecimalPlaces(2)
    .toNumber();

  return [
    makeRatio({
      id: 'gross-margin',
      name: 'Gross Profit Margin',
      category: 'Profitability',
      formula: '(Gross Profit / Revenue) × 100',
      numeratorLabel: 'Gross Profit',
      numeratorValue: summary.revenue > 0 ? summary.grossProfit : null,
      denominatorLabel: 'Revenue',
      denominatorValue: summary.revenue > 0 ? summary.revenue : null,
      sourceAccounts: ['Revenue', 'Cost of Sales'],
      unit: 'percent',
      multiplier: 100,
      requirePositiveDenom: true,
      limitation: 'Sensitive to cost classification between Cost of Sales and Operating Expenses.',
    }),
    makeRatio({
      id: 'operating-margin',
      name: 'Operating Profit (EBIT) Margin',
      category: 'Profitability',
      formula: '(Operating Profit / Revenue) × 100',
      numeratorLabel: 'Operating Profit (EBIT)',
      numeratorValue: summary.revenue > 0 ? summary.operatingProfit : null,
      denominatorLabel: 'Revenue',
      denominatorValue: summary.revenue > 0 ? summary.revenue : null,
      sourceAccounts: ['Revenue', 'Cost of Sales', 'Operating Expenses', 'Depreciation & Amortization'],
      unit: 'percent',
      multiplier: 100,
      requirePositiveDenom: true,
      limitation: 'Excludes non-operating finance costs and income tax.',
    }),
    makeRatio({
      id: 'net-margin',
      name: 'Net Profit Margin',
      category: 'Profitability',
      formula: '(Net Profit / Revenue) × 100',
      numeratorLabel: 'Net Profit',
      numeratorValue: summary.revenue > 0 ? summary.netProfit : null,
      denominatorLabel: 'Revenue',
      denominatorValue: summary.revenue > 0 ? summary.revenue : null,
      sourceAccounts: ['Revenue', 'Total Expenses', 'Tax Expense'],
      unit: 'percent',
      multiplier: 100,
      requirePositiveDenom: true,
      limitation: 'Includes finance costs, non-recurring adjustments, and income tax.',
    }),
    makeRatio({
      id: 'roa',
      name: 'Return on Assets (ROA)',
      category: 'Profitability',
      formula: '(Net Profit / Total Assets) × 100',
      numeratorLabel: 'Net Profit',
      numeratorValue: summary.totalAssets > 0 ? summary.netProfit : null,
      denominatorLabel: 'Ending Total Assets',
      denominatorValue: summary.totalAssets > 0 ? summary.totalAssets : null,
      sourceAccounts: ['Net Profit', 'Total Assets'],
      unit: 'percent',
      multiplier: 100,
      requirePositiveDenom: true,
      limitation: 'Uses ending Total Assets when comparative opening balance sheet is unavailable.',
    }),
    makeRatio({
      id: 'roe',
      name: 'Return on Equity (ROE)',
      category: 'Profitability',
      formula: '(Net Profit / Total Equity) × 100',
      numeratorLabel: 'Net Profit',
      numeratorValue: summary.totalEquity > 0 ? summary.netProfit : null,
      denominatorLabel: 'Ending Total Equity',
      denominatorValue: summary.totalEquity > 0 ? summary.totalEquity : null,
      sourceAccounts: ['Net Profit', 'Total Equity'],
      unit: 'percent',
      multiplier: 100,
      requirePositiveDenom: true,
      limitation: 'Not meaningful when Total Equity is negative or near zero.',
    }),
    makeRatio({
      id: 'current-ratio',
      name: 'Current Ratio',
      category: 'Liquidity',
      formula: 'Total Current Assets / Total Current Liabilities',
      numeratorLabel: 'Total Current Assets',
      numeratorValue: summary.totalCurrentAssets,
      denominatorLabel: 'Total Current Liabilities',
      denominatorValue: summary.totalCurrentLiabilities > 0 ? summary.totalCurrentLiabilities : null,
      sourceAccounts: ['Current Assets (Excl. Non-Current Restricted Cash)', 'Current Liabilities'],
      unit: 'multiple',
      requirePositiveDenom: true,
      limitation: 'Reflects reporting-date classification of debt and excludes non-current restricted cash.',
    }),
    makeRatio({
      id: 'quick-ratio',
      name: 'Quick Ratio (Acid-Test)',
      category: 'Liquidity',
      formula: '(Unrestricted Cash + Net Trade Receivables) / Total Current Liabilities',
      numeratorLabel: 'Unrestricted Cash + Net Receivables',
      numeratorValue: quickAssets,
      denominatorLabel: 'Total Current Liabilities',
      denominatorValue: summary.totalCurrentLiabilities > 0 ? summary.totalCurrentLiabilities : null,
      sourceAccounts: ['Unrestricted Cash', 'Net Trade Receivables', 'Current Liabilities'],
      unit: 'multiple',
      requirePositiveDenom: true,
      limitation: 'Excludes inventory, prepaids, and restricted cash.',
    }),
    makeRatio({
      id: 'debt-to-equity',
      name: 'Total Debt-to-Equity Ratio',
      category: 'Leverage',
      formula: 'Total Interest-Bearing Debt / Total Equity',
      numeratorLabel: 'Total Debt (Current + Non-Current)',
      numeratorValue: totalDebt,
      denominatorLabel: 'Total Equity',
      denominatorValue: summary.totalEquity > 0 ? summary.totalEquity : null,
      sourceAccounts: ['Short-Term Debt', 'Reclassified Current Debt', 'Long-Term Debt', 'Total Equity'],
      unit: 'multiple',
      requirePositiveDenom: true,
      limitation: 'Not calculable when equity is zero or negative; verify contractual lease debt inclusion.',
    }),
    makeRatio({
      id: 'interest-coverage',
      name: 'Interest Coverage Ratio',
      category: 'Leverage',
      formula: 'Operating Profit (EBIT) / Interest Expense',
      numeratorLabel: 'Operating Profit (EBIT)',
      numeratorValue: summary.operatingProfit,
      denominatorLabel: 'Interest Expense',
      denominatorValue: summary.interestExpense > 0 ? summary.interestExpense : null,
      sourceAccounts: ['Operating Profit', 'Interest Expense'],
      unit: 'multiple',
      requirePositiveDenom: true,
      limitation: 'Not calculable if interest expense is zero or not separately disclosed.',
    }),
    makeRatio({
      id: 'dso',
      name: 'Days Sales Outstanding (DSO)',
      category: 'Efficiency',
      formula: `(Net Trade Receivables / Revenue) × ${daysInPeriod}`,
      numeratorLabel: 'Net Trade Receivables',
      numeratorValue: summary.tradeReceivablesNet > 0 ? summary.tradeReceivablesNet : null,
      denominatorLabel: 'Revenue',
      denominatorValue: summary.revenue > 0 ? summary.revenue : null,
      sourceAccounts: ['Gross Trade Receivables', 'Allowance for ECL', 'Revenue'],
      unit: 'days',
      multiplier: daysInPeriod,
      requirePositiveDenom: true,
      limitation: 'Computed strictly on Net Trade Receivables (after ECL allowance) and reconciled revenue on the active reporting basis.',
    }),
    makeRatio({
      id: 'dio',
      name: 'Days Inventory Outstanding (DIO)',
      category: 'Efficiency',
      formula: `(Net Inventory / Cost of Sales) × ${daysInPeriod}`,
      numeratorLabel: 'Net Inventory',
      numeratorValue: summary.inventoryNet > 0 ? summary.inventoryNet : null,
      denominatorLabel: 'Cost of Sales',
      denominatorValue: summary.cogs > 0 ? summary.cogs : null,
      sourceAccounts: ['Inventory Gross', 'Inventory Provision', 'Cost of Sales'],
      unit: 'days',
      multiplier: daysInPeriod,
      requirePositiveDenom: true,
      limitation: 'Not applicable for pure service/software entities without inventory or COGS.',
    }),
    makeRatio({
      id: 'dpo',
      name: 'Days Payables Outstanding (DPO)',
      category: 'Efficiency',
      formula: `(Accounts Payable / Cost of Sales) × ${daysInPeriod}`,
      numeratorLabel: 'Accounts Payable',
      numeratorValue: summary.accountsPayable > 0 ? summary.accountsPayable : null,
      denominatorLabel: 'Cost of Sales',
      denominatorValue: summary.cogs > 0 ? summary.cogs : null,
      sourceAccounts: ['Accounts Payable', 'Cost of Sales'],
      unit: 'days',
      multiplier: daysInPeriod,
      requirePositiveDenom: true,
      limitation: 'Uses ending Accounts Payable against Cost of Sales.',
    }),
    makeRatio({
      id: 'ocf-to-debt',
      name: 'Operating Cash Flow to Total Debt',
      category: 'Cash Flow',
      formula: 'Operating Cash Flow / Total Debt',
      numeratorLabel: 'Operating Cash Flow',
      numeratorValue: summary.operatingCashFlow,
      denominatorLabel: 'Total Debt',
      denominatorValue: totalDebt > 0 ? totalDebt : null,
      sourceAccounts: ['Statement of Cash Flows (OCF)', 'Total Debt'],
      unit: 'multiple',
      requirePositiveDenom: true,
      limitation: 'Never fabricated: returns Not Calculable unless explicit cash flow data is provided.',
    }),
  ];
}

export interface CentralizedEngagementSnapshot {
  snapshotId: string;
  version: number;
  generatedAt: string;
  engagementId: string;
  entityId: string;
  entityName: string;
  period: string;
  currency: string;
  accountingFramework: AccountingFrameworkId;
  auditingFramework: AuditingFrameworkId;
  bases: Record<ReportingBasisId, BasisFinancialSummary>;
  ratiosByBasis: Record<ReportingBasisId, ValidatedFinancialRatio[]>;
  misstatementRegister: MisstatementRegisterSummary;
  covenantResult: LoanClassificationAndCovenantResult;
}

export function buildCentralizedEngagementSnapshot(params: {
  snapshotVersion?: number;
  engagementId: string;
  entityId: string;
  entityName: string;
  period: string;
  currency: string;
  accountingFramework: AccountingFrameworkId;
  auditingFramework: AuditingFrameworkId;
  trialBalance: TrialBalanceRow[];
  ajeEntries: UniversalJournalEntry[];
  covenantRules?: ContractualCovenantRule[];
  hasUnconditionalRightToDefer12Months?: boolean;
  explicitOperatingCashFlow?: number | null;
  explicitInvestingCashFlow?: number | null;
  explicitFinancingCashFlow?: number | null;
  daysInPeriod?: number;
}): CentralizedEngagementSnapshot {
  const timestamp = new Date().toISOString();
  const version = params.snapshotVersion ?? 1;

  // STRICT AJE SEPARATION (Part 2.2 & Part 3.3):
  // - Posted Basis: ONLY entries with canonical Posted/Verified/Closed status AND verified postingRef
  const postedEntries = params.ajeEntries.filter((e) => isAjePostedStatus(e.status) && Boolean(e.postingRef));
  // - Remaining Unadjusted Differences Basis: Posted + open unadjusted entries (excluding Rejected? No — rejected by management STILL remain unadjusted audit differences under ISA 450!)
  const unadjustedEntries = params.ajeEntries.filter((e) => isAjeUnadjustedStatus(e.status));
  const postedPlusUnadjusted = [...postedEntries, ...unadjustedEntries];
  // - Pro Forma Basis: All active (non-withdrawn, non-superseded, non-reversed) entries
  const activeProFormaEntries = params.ajeEntries.filter(
    (e) => e.status !== 'Withdrawn' && e.status !== 'Superseded' && e.status !== 'Reversed'
  );

  const originalPreCov = computeBasisFromTrialBalanceAndEntries({
    basisId: 'ORIGINAL_UNADJUSTED',
    engagementId: params.engagementId,
    entityId: params.entityId,
    period: params.period,
    currency: params.currency,
    trialBalance: params.trialBalance,
    entriesToApply: [],
    explicitOperatingCashFlow: params.explicitOperatingCashFlow,
    explicitInvestingCashFlow: params.explicitInvestingCashFlow,
    explicitFinancingCashFlow: params.explicitFinancingCashFlow,
    timestamp,
  });

  const proFormaPreCov = computeBasisFromTrialBalanceAndEntries({
    basisId: 'FULLY_ADJUSTED_PRO_FORMA',
    engagementId: params.engagementId,
    entityId: params.entityId,
    period: params.period,
    currency: params.currency,
    trialBalance: params.trialBalance,
    entriesToApply: activeProFormaEntries,
    explicitOperatingCashFlow: params.explicitOperatingCashFlow,
    explicitInvestingCashFlow: params.explicitInvestingCashFlow,
    explicitFinancingCashFlow: params.explicitFinancingCashFlow,
    timestamp,
  });

  // Evaluate contractual covenants strictly per loan contract rules
  const covenantResult = evaluateContractualCovenantsAndLoanClassification({
    reportingPeriodEnd: params.period,
    accountingFramework: params.accountingFramework,
    longTermDebt: proFormaPreCov.longTermDebt,
    shortTermDebt: proFormaPreCov.shortTermDebt,
    ebit: proFormaPreCov.operatingProfit,
    ebitda: proFormaPreCov.ebitda,
    interestExpense: proFormaPreCov.interestExpense,
    totalDebt: new Decimal(proFormaPreCov.shortTermDebt).plus(proFormaPreCov.longTermDebt).toNumber(),
    totalEquity: proFormaPreCov.totalEquity,
    totalCurrentAssets: proFormaPreCov.totalCurrentAssets,
    totalCurrentLiabilities: proFormaPreCov.totalCurrentLiabilities,
    cashBreakdown: {
      unrestrictedCash: proFormaPreCov.unrestrictedCash,
      restrictedCash: proFormaPreCov.restrictedCash,
      escrowDeposits: 0,
      pledgedOrCollateralCash: 0,
      blockedDeposits: 0,
      ordinaryAccountsPayable: proFormaPreCov.accountsPayable,
    },
    covenantRules: params.covenantRules ?? [],
    hasUnconditionalRightToDefer12Months: params.hasUnconditionalRightToDefer12Months ?? true,
  });

  const reclassAmt = covenantResult.reclassifiedDebtAmount;

  const postedBasis = computeBasisFromTrialBalanceAndEntries({
    basisId: 'POSTED_ADJUSTMENTS',
    engagementId: params.engagementId,
    entityId: params.entityId,
    period: params.period,
    currency: params.currency,
    trialBalance: params.trialBalance,
    entriesToApply: postedEntries,
    reclassifyDebtAmount: 0, // Posted basis reflects ONLY verified GL postings
    explicitOperatingCashFlow: params.explicitOperatingCashFlow,
    explicitInvestingCashFlow: params.explicitInvestingCashFlow,
    explicitFinancingCashFlow: params.explicitFinancingCashFlow,
    timestamp,
  });

  const unadjustedDiffBasis = computeBasisFromTrialBalanceAndEntries({
    basisId: 'REMAINING_UNADJUSTED_DIFFERENCES',
    engagementId: params.engagementId,
    entityId: params.entityId,
    period: params.period,
    currency: params.currency,
    trialBalance: params.trialBalance,
    entriesToApply: postedPlusUnadjusted,
    reclassifyDebtAmount: reclassAmt,
    explicitOperatingCashFlow: params.explicitOperatingCashFlow,
    explicitInvestingCashFlow: params.explicitInvestingCashFlow,
    explicitFinancingCashFlow: params.explicitFinancingCashFlow,
    timestamp,
  });

  const proFormaBasis = computeBasisFromTrialBalanceAndEntries({
    basisId: 'FULLY_ADJUSTED_PRO_FORMA',
    engagementId: params.engagementId,
    entityId: params.entityId,
    period: params.period,
    currency: params.currency,
    trialBalance: params.trialBalance,
    entriesToApply: activeProFormaEntries,
    reclassifyDebtAmount: reclassAmt,
    explicitOperatingCashFlow: params.explicitOperatingCashFlow,
    explicitInvestingCashFlow: params.explicitInvestingCashFlow,
    explicitFinancingCashFlow: params.explicitFinancingCashFlow,
    timestamp,
  });

  const bases: Record<ReportingBasisId, BasisFinancialSummary> = {
    ORIGINAL_UNADJUSTED: originalPreCov,
    POSTED_ADJUSTMENTS: postedBasis,
    REMAINING_UNADJUSTED_DIFFERENCES: unadjustedDiffBasis,
    FULLY_ADJUSTED_PRO_FORMA: proFormaBasis,
  };

  const days = params.daysInPeriod ?? 365;
  const ratiosByBasis: Record<ReportingBasisId, ValidatedFinancialRatio[]> = {
    ORIGINAL_UNADJUSTED: computeValidatedFinancialRatios(originalPreCov, params.period, params.currency, days),
    POSTED_ADJUSTMENTS: computeValidatedFinancialRatios(postedBasis, params.period, params.currency, days),
    REMAINING_UNADJUSTED_DIFFERENCES: computeValidatedFinancialRatios(unadjustedDiffBasis, params.period, params.currency, days),
    FULLY_ADJUSTED_PRO_FORMA: computeValidatedFinancialRatios(proFormaBasis, params.period, params.currency, days),
  };

  const misstatementRegister = buildDeDuplicatedMisstatementRegister(params.ajeEntries, params.trialBalance);

  return {
    snapshotId: `SNAP-${params.engagementId}-V${version}`,
    version,
    generatedAt: timestamp,
    engagementId: params.engagementId,
    entityId: params.entityId,
    entityName: params.entityName,
    period: params.period,
    currency: params.currency,
    accountingFramework: params.accountingFramework,
    auditingFramework: params.auditingFramework,
    bases,
    ratiosByBasis,
    misstatementRegister,
    covenantResult,
  };
}

// ----------------------------------------------------------------------------
// CROSS-REPORT RECONCILIATION ENGINE (PART 10 — ALL 23 METRICS)
// ----------------------------------------------------------------------------

export type ReconciliationStatus =
  | 'Reconciled'
  | 'Reconciled with disclosed differences'
  | 'Pending review'
  | 'Not reconciled'
  | 'Insufficient source data';

export interface ReportMetricSnapshot {
  reportName: string;
  basisId: ReportingBasisId;
  revenue: number | null;
  costOfSales: number | null;
  grossProfit: number | null;
  operatingExpenses: number | null;
  ebit: number | null;
  ebitda: number | null;
  netProfit: number | null;
  unrestrictedCash: number | null;
  restrictedCash: number | null;
  tradeReceivablesGross: number | null;
  receivablesAllowance: number | null;
  tradeReceivablesNet: number | null;
  inventoryGross: number | null;
  inventoryProvision: number | null;
  inventoryNet: number | null;
  totalCurrentAssets: number | null;
  totalAssets: number | null;
  totalCurrentLiabilities: number | null;
  totalNonCurrentLiabilities: number | null;
  totalLiabilities: number | null;
  totalEquity: number | null;
  overallMateriality: number | null;
  postedAjeTotal: number | null;
  remainingUnadjustedTotal: number | null;
  auditOpinion: string;
  goingConcernOutcome: string;
  covenantStatus: string;
}

export interface CrossReportDiscrepancy {
  metric: string;
  reportA: string;
  valueA: string;
  reportB: string;
  valueB: string;
  variance: number | null;
  isBasisDifferenceDisclosed: boolean;
  blocksFinalization: boolean;
  explanation: string;
}

export interface CrossReportReconciliationResult {
  status: ReconciliationStatus;
  metricsCheckedCount: number;
  reconciledCount: number;
  discrepancies: CrossReportDiscrepancy[];
  blocksFinalRelease: boolean;
  summary: string;
}

export function extractReportMetricSnapshotFromBasis(params: {
  reportName: string;
  basis: BasisFinancialSummary;
  overallMateriality: number;
  postedAjeTotal: number;
  remainingUnadjustedTotal: number;
  auditOpinion: string;
  goingConcernOutcome: string;
  covenantStatus: string;
}): ReportMetricSnapshot {
  const b = params.basis;
  return {
    reportName: params.reportName,
    basisId: b.basisId,
    revenue: b.revenue,
    costOfSales: b.cogs,
    grossProfit: b.grossProfit,
    operatingExpenses: b.operatingExpenses,
    ebit: b.operatingProfit,
    ebitda: b.ebitda,
    netProfit: b.netProfit,
    unrestrictedCash: b.unrestrictedCash,
    restrictedCash: b.restrictedCash,
    tradeReceivablesGross: b.tradeReceivablesGross,
    receivablesAllowance: b.receivablesAllowance,
    tradeReceivablesNet: b.tradeReceivablesNet,
    inventoryGross: b.inventoryGross,
    inventoryProvision: b.inventoryProvision,
    inventoryNet: b.inventoryNet,
    totalCurrentAssets: b.totalCurrentAssets,
    totalAssets: b.totalAssets,
    totalCurrentLiabilities: b.totalCurrentLiabilities,
    totalNonCurrentLiabilities: b.totalNonCurrentLiabilities,
    totalLiabilities: b.totalLiabilities,
    totalEquity: b.totalEquity,
    overallMateriality: params.overallMateriality,
    postedAjeTotal: params.postedAjeTotal,
    remainingUnadjustedTotal: params.remainingUnadjustedTotal,
    auditOpinion: params.auditOpinion,
    goingConcernOutcome: params.goingConcernOutcome,
    covenantStatus: params.covenantStatus,
  };
}

export function runCrossReportReconciliation(
  reports: ReportMetricSnapshot[],
  tolerance = 0.01
): CrossReportReconciliationResult {
  if (reports.length < 2) {
    return {
      status: 'Insufficient source data',
      metricsCheckedCount: 0,
      reconciledCount: 0,
      discrepancies: [],
      blocksFinalRelease: true,
      summary: 'At least two report snapshots are required to perform cross-report consistency verification.',
    };
  }

  const numericFields: { key: keyof ReportMetricSnapshot; label: string }[] = [
    { key: 'revenue', label: 'Revenue' },
    { key: 'costOfSales', label: 'Cost of Sales' },
    { key: 'grossProfit', label: 'Gross Profit' },
    { key: 'operatingExpenses', label: 'Operating Expenses' },
    { key: 'ebit', label: 'EBIT' },
    { key: 'ebitda', label: 'EBITDA' },
    { key: 'netProfit', label: 'Net Profit' },
    { key: 'unrestrictedCash', label: 'Unrestricted Cash' },
    { key: 'restrictedCash', label: 'Restricted Cash' },
    { key: 'tradeReceivablesGross', label: 'Trade Receivables (Gross)' },
    { key: 'receivablesAllowance', label: 'Receivables Allowance' },
    { key: 'tradeReceivablesNet', label: 'Trade Receivables (Net)' },
    { key: 'inventoryGross', label: 'Inventory (Gross)' },
    { key: 'inventoryProvision', label: 'Inventory Provision' },
    { key: 'inventoryNet', label: 'Inventory (Net)' },
    { key: 'totalCurrentAssets', label: 'Total Current Assets' },
    { key: 'totalAssets', label: 'Total Assets' },
    { key: 'totalCurrentLiabilities', label: 'Total Current Liabilities' },
    { key: 'totalNonCurrentLiabilities', label: 'Total Non-Current Liabilities' },
    { key: 'totalLiabilities', label: 'Total Liabilities' },
    { key: 'totalEquity', label: 'Total Equity' },
    { key: 'overallMateriality', label: 'Overall Materiality' },
    { key: 'postedAjeTotal', label: 'Posted Adjustments Total' },
    { key: 'remainingUnadjustedTotal', label: 'Remaining Unadjusted Differences Total' },
  ];

  const stringFields: { key: keyof ReportMetricSnapshot; label: string }[] = [
    { key: 'auditOpinion', label: 'Audit Opinion' },
    { key: 'goingConcernOutcome', label: 'Going-Concern Assessment' },
    { key: 'covenantStatus', label: 'Covenant Compliance Status' },
  ];

  const anchor = reports[0];
  const discrepancies: CrossReportDiscrepancy[] = [];
  let checks = 0;
  let passed = 0;

  for (let i = 1; i < reports.length; i++) {
    const other = reports[i];
    const sameBasis = anchor.basisId === other.basisId;

    for (const f of numericFields) {
      checks++;
      const a = anchor[f.key] as number | null;
      const b = other[f.key] as number | null;
      if (a === null || b === null) {
        discrepancies.push({
          metric: f.label,
          reportA: anchor.reportName,
          valueA: a === null ? 'Missing' : a.toFixed(2),
          reportB: other.reportName,
          valueB: b === null ? 'Missing' : b.toFixed(2),
          variance: null,
          isBasisDifferenceDisclosed: false,
          blocksFinalization: true,
          explanation: `Missing metric "${f.label}" in one of the compared reports.`,
        });
        continue;
      }
      const diff = new Decimal(a).minus(b).toDecimalPlaces(2).toNumber();
      if (Math.abs(diff) <= tolerance) {
        passed++;
      } else {
        discrepancies.push({
          metric: f.label,
          reportA: `${anchor.reportName} (${anchor.basisId})`,
          valueA: a.toFixed(2),
          reportB: `${other.reportName} (${other.basisId})`,
          valueB: b.toFixed(2),
          variance: diff,
          isBasisDifferenceDisclosed: !sameBasis,
          blocksFinalization: sameBasis, // Same-basis mismatch ALWAYS blocks final release!
          explanation: sameBasis
            ? `Unexplained same-basis variance of ${diff.toFixed(2)} between ${anchor.reportName} and ${other.reportName}.`
            : `Basis difference (${anchor.basisId} vs ${other.basisId}) produces ${diff.toFixed(2)} variance — must be explicitly disclosed.`,
        });
      }
    }

    for (const f of stringFields) {
      checks++;
      const a = String(anchor[f.key] || '').trim();
      const b = String(other[f.key] || '').trim();
      if (a.toLowerCase() === b.toLowerCase()) {
        passed++;
      } else {
        discrepancies.push({
          metric: f.label,
          reportA: anchor.reportName,
          valueA: a || 'Missing',
          reportB: other.reportName,
          valueB: b || 'Missing',
          variance: null,
          isBasisDifferenceDisclosed: false,
          blocksFinalization: true,
          explanation: `Conflicting ${f.label} conclusion across reports ("${a}" vs "${b}").`,
        });
      }
    }
  }

  const blocking = discrepancies.filter((d) => d.blocksFinalization);
  let status: ReconciliationStatus = 'Reconciled';
  if (blocking.length > 0) {
    status = 'Not reconciled';
  } else if (discrepancies.length > 0) {
    status = 'Reconciled with disclosed differences';
  }

  return {
    status,
    metricsCheckedCount: checks,
    reconciledCount: passed,
    discrepancies,
    blocksFinalRelease: blocking.length > 0,
    summary:
      blocking.length > 0
        ? `BLOCKED: ${blocking.length} unexplained cross-report discrepancy(ies) detected across ${reports.length} reports.`
        : discrepancies.length > 0
        ? `Reconciled with ${discrepancies.length} explicitly disclosed reporting-basis difference(s).`
        : `100% Reconciled across all ${checks} checks (${reports.length} reports on unified engagement snapshot).`,
  };
}

// ----------------------------------------------------------------------------
// 22-POINT FINAL REPORT RELEASE GATE (PART 15)
// ----------------------------------------------------------------------------

export type ReportReleaseStatus =
  | 'Draft'
  | 'In Progress'
  | 'Pending Evidence'
  | 'Pending Review'
  | 'Reconciliation Required'
  | 'Blocked'
  | 'Ready for Approval'
  | 'Approved'
  | 'Finalized';

export interface ReleaseGateControl {
  id: number;
  code: string;
  label: string;
  passed: boolean;
  blocking: boolean;
  detail: string;
}

export interface ReleaseGateExceptionOverride {
  controlCode: string;
  reason: string;
  approvedBy: string;
  timestamp: string;
}

export interface FinalReportReleaseGateInput {
  companyDetailsComplete: boolean;
  engagementDetailsComplete: boolean;
  reportingPeriodValid: boolean;
  jurisdictionConfirmed: boolean;
  accountingFrameworkConfirmed: boolean;
  standardsVersionValidated: boolean;
  sourceDataComplete: boolean;
  trialBalanceBalanced: boolean;
  financialStatementsReconciled: boolean;
  ajeStatusesAccurate: boolean;
  postedEntriesValidated: boolean;
  remainingMisstatementsReconciled: boolean;
  materialityConsistent: boolean;
  auditOpinionLogicComplete: boolean;
  goingConcernAssessmentComplete: boolean;
  loanClassificationValidated: boolean;
  covenantCalculationsValidated: boolean;
  ratioCalculationsValidated: boolean;
  crossReportConsistencyVerified: boolean;
  evidenceComplete: boolean;
  reviewerApprovalsCompleted: boolean;
  pdfFormattingAndTableIntegrityVerified: boolean;
  partnerFinalApprovalSigned?: boolean;
  documentedExceptionOverrides?: ReleaseGateExceptionOverride[];
}

export interface FinalReportReleaseGateResult {
  releaseStatus: ReportReleaseStatus;
  canExportFinal: boolean;
  passedCount: number;
  totalControls: number;
  controls: ReleaseGateControl[];
  blockingIssues: ReleaseGateControl[];
  activeOverrides: ReleaseGateExceptionOverride[];
  watermarkLabel: string;
}

export function evaluateFinalReportReleaseGate(
  input: FinalReportReleaseGateInput
): FinalReportReleaseGateResult {
  const overrides = input.documentedExceptionOverrides ?? [];
  const overriddenCodes = new Set(overrides.map((o) => o.controlCode));

  const rawControls: Omit<ReleaseGateControl, 'blocking'>[] = [
    { id: 1, code: 'CTRL-01', label: 'Company details completeness', passed: input.companyDetailsComplete, detail: input.companyDetailsComplete ? 'Legal entity profile verified.' : 'Complete legal entity name and registration.' },
    { id: 2, code: 'CTRL-02', label: 'Engagement details completeness', passed: input.engagementDetailsComplete, detail: input.engagementDetailsComplete ? 'Engagement scope and team defined.' : 'Complete engagement scope and roles.' },
    { id: 3, code: 'CTRL-03', label: 'Reporting period validation', passed: input.reportingPeriodValid, detail: input.reportingPeriodValid ? 'Reporting period dates validated.' : 'Valid period start and end dates required.' },
    { id: 4, code: 'CTRL-04', label: 'Jurisdiction confirmation', passed: input.jurisdictionConfirmed, detail: input.jurisdictionConfirmed ? 'Jurisdictional statutory rules locked.' : 'Confirm jurisdiction before finalization.' },
    { id: 5, code: 'CTRL-05', label: 'Accounting framework confirmation', passed: input.accountingFrameworkConfirmed, detail: input.accountingFrameworkConfirmed ? 'Primary accounting framework confirmed.' : 'Select and confirm accounting framework.' },
    { id: 6, code: 'CTRL-06', label: 'Applicable standards version validation', passed: input.standardsVersionValidated, detail: input.standardsVersionValidated ? 'Period-aware standards verified (no premature future standards).' : 'Verify applicable standards effective dates.' },
    { id: 7, code: 'CTRL-07', label: 'Source data completeness', passed: input.sourceDataComplete, detail: input.sourceDataComplete ? 'Trial balance & schedules loaded.' : 'Upload complete source financial data.' },
    { id: 8, code: 'CTRL-08', label: 'Trial balance balance check', passed: input.trialBalanceBalanced, detail: input.trialBalanceBalanced ? 'Debits equal Credits (0.00 variance).' : 'Trial balance is out of balance.' },
    { id: 9, code: 'CTRL-09', label: 'Financial statement reconciliation', passed: input.financialStatementsReconciled, detail: input.financialStatementsReconciled ? 'Assets = Liabilities + Equity verified.' : 'Balance sheet equation variance detected.' },
    { id: 10, code: 'CTRL-10', label: 'AJE status accuracy', passed: input.ajeStatusesAccurate, detail: input.ajeStatusesAccurate ? 'Proposed, approved, rejected, and posted states cleanly separated.' : 'Unverified AJE status transitions detected.' },
    { id: 11, code: 'CTRL-11', label: 'Posted-entry validation', passed: input.postedEntriesValidated, detail: input.postedEntriesValidated ? 'All posted entries carry verified posting references and approvals.' : 'One or more posted entries lack posting controls/approval.' },
    { id: 12, code: 'CTRL-12', label: 'Remaining misstatement reconciliation', passed: input.remainingMisstatementsReconciled, detail: input.remainingMisstatementsReconciled ? 'SUD de-duplicated and reconciled to materiality.' : 'Reconcile remaining unadjusted differences.' },
    { id: 13, code: 'CTRL-13', label: 'Materiality consistency', passed: input.materialityConsistent, detail: input.materialityConsistent ? 'Single materiality threshold applied across all schedules.' : 'Materiality thresholds inconsistent or unapproved.' },
    { id: 14, code: 'CTRL-14', label: 'Audit opinion logic completeness', passed: input.auditOpinionLogicComplete, detail: input.auditOpinionLogicComplete ? 'ISA 705 materiality vs pervasiveness documented.' : 'Complete ISA 705 opinion evaluation.' },
    { id: 15, code: 'CTRL-15', label: 'Going-concern assessment completeness', passed: input.goingConcernAssessmentComplete, detail: input.goingConcernAssessmentComplete ? 'Independent ISA 570 evaluation documented.' : 'Complete ISA 570 going-concern assessment.' },
    { id: 16, code: 'CTRL-16', label: 'Loan classification validation', passed: input.loanClassificationValidated, detail: input.loanClassificationValidated ? 'IAS 1 / ASC 470 contractual deferral rights verified.' : 'Verify loan agreement reporting-date classification.' },
    { id: 17, code: 'CTRL-17', label: 'Covenant calculations validation', passed: input.covenantCalculationsValidated, detail: input.covenantCalculationsValidated ? 'Contractual covenant definitions verified.' : 'Provisional covenant definitions require executed loan agreement.' },
    { id: 18, code: 'CTRL-18', label: 'Ratio calculations validation', passed: input.ratioCalculationsValidated, detail: input.ratioCalculationsValidated ? 'All ratios carry formula, basis, and missing-data protection.' : 'Review ratio inputs and denominator completeness.' },
    { id: 19, code: 'CTRL-19', label: 'Cross-report consistency', passed: input.crossReportConsistencyVerified, detail: input.crossReportConsistencyVerified ? 'All reports reconciled to unified snapshot.' : 'Cross-report variance detected — reconciliation required.' },
    { id: 20, code: 'CTRL-20', label: 'Evidence completeness', passed: input.evidenceComplete, detail: input.evidenceComplete ? 'Working paper evidence references verified.' : 'Attach missing audit evidence or document exception.' },
    { id: 21, code: 'CTRL-21', label: 'Reviewer approvals', passed: input.reviewerApprovalsCompleted, detail: input.reviewerApprovalsCompleted ? 'Independent preparer/reviewer sign-offs recorded.' : 'Pending Manager / Partner review sign-off.' },
    { id: 22, code: 'CTRL-22', label: 'PDF formatting and table integrity', passed: input.pdfFormattingAndTableIntegrityVerified, detail: input.pdfFormattingAndTableIntegrityVerified ? 'Currency formatting, basis headers, and pagination validated.' : 'Verify PDF layout integrity.' },
  ];

  const controls: ReleaseGateControl[] = rawControls.map((c) => {
    const overridden = overriddenCodes.has(c.code);
    return {
      ...c,
      passed: c.passed || overridden,
      blocking: !c.passed && !overridden,
      detail: overridden && !c.passed ? `Approved exception override active (${overrides.find((o) => o.controlCode === c.code)?.approvedBy}).` : c.detail,
    };
  });

  const blockingIssues = controls.filter((c) => c.blocking);
  const passedCount = controls.filter((c) => c.passed).length;

  let releaseStatus: ReportReleaseStatus = 'Draft';
  if (blockingIssues.length === 0) {
    releaseStatus = input.partnerFinalApprovalSigned ? 'Finalized' : 'Ready for Approval';
  } else if (!input.crossReportConsistencyVerified || !input.trialBalanceBalanced || !input.financialStatementsReconciled) {
    releaseStatus = 'Reconciliation Required';
  } else if (!input.evidenceComplete || !input.sourceDataComplete) {
    releaseStatus = 'Pending Evidence';
  } else if (blockingIssues.length === 1 && !input.reviewerApprovalsCompleted) {
    releaseStatus = 'Pending Review';
  } else if (!input.postedEntriesValidated || !input.ajeStatusesAccurate) {
    releaseStatus = 'Blocked';
  } else if (passedCount >= 12) {
    releaseStatus = 'In Progress';
  } else {
    releaseStatus = 'Draft';
  }

  const canExportFinal = releaseStatus === 'Finalized';
  const watermarkLabel = canExportFinal
    ? 'FINALIZED — RECONCILED & APPROVED'
    : `PRELIMINARY / ${releaseStatus.toUpperCase()} — NOT FOR EXTERNAL SIGN-OFF`;

  return {
    releaseStatus,
    canExportFinal,
    passedCount,
    totalControls: controls.length,
    controls,
    blockingIssues,
    activeOverrides: overrides,
    watermarkLabel,
  };
}
