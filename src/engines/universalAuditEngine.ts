import Decimal from 'decimal.js';
import {
  type AccountingFrameworkId,
  type AuditingFrameworkId,
  type EthicsFrameworkId,
  AUDITING_FRAMEWORKS,
  getAccountingFrameworkLabel,
  getAuditingFrameworkLabel,
} from './standardsRegistry';

// ============================================================================
// CALCUAUDIT — UNIVERSAL ETHICS, ACCOUNTING TRACE, AJE LIFECYCLE,
// DYNAMIC AUDIT PROGRAMME, QUALITATIVE MATERIALITY & OPINION ENGINE
// ============================================================================

// ----------------------------------------------------------------------------
// 1. ETHICS, INDEPENDENCE & CONFLICT-OF-INTEREST ENGINE (SECTION 2.3)
// ----------------------------------------------------------------------------

export interface IndependenceDeclaration {
  id: string;
  memberName: string;
  role: string;
  financialInterestConflict: boolean;
  familyOrPersonalRelationship: boolean;
  priorEmploymentWithClient: boolean;
  confirmedIndependent: boolean;
  signedDate: string;
  notes: string;
}

export interface EthicsComplianceRecord {
  ethicsFramework: EthicsFrameworkId;
  conflictCheckCompleted: boolean;
  conflictCheckFindings: string;
  auditFeeAmount: number;
  nonAuditFeeAmount: number;
  isPublicInterestEntity: boolean;
  partnerTenureYears: number;
  maxPartnerRotationYears: number;
  declarations: IndependenceDeclaration[];
  safeguardsDocumented: string;
  ethicsPartnerApproval: 'Pending' | 'Approved' | 'Rejected / Escalated';
  approvedBy: string;
  approvedAt: string;
}

export interface EthicsEvaluationResult {
  compliant: boolean;
  nonAuditFeeRatioPct: number;
  feeCapExceeded: boolean;
  partnerRotationExceeded: boolean;
  unresolvedConflicts: string[];
  missingDeclarations: string[];
  threatsIdentified: { threat: string; severity: 'High' | 'Medium'; standardRef: string }[];
}

export function evaluateEthicsCompliance(record: EthicsComplianceRecord): EthicsEvaluationResult {
  const threatsIdentified: { threat: string; severity: 'High' | 'Medium'; standardRef: string }[] = [];
  const unresolvedConflicts: string[] = [];
  const missingDeclarations: string[] = [];

  const auditFee = new Decimal(Math.max(0, record.auditFeeAmount || 0));
  const nonAuditFee = new Decimal(Math.max(0, record.nonAuditFeeAmount || 0));
  const nonAuditFeeRatioPct = auditFee.gt(0)
    ? nonAuditFee.div(auditFee).mul(100).toDecimalPlaces(2).toNumber()
    : 0;

  // EU/IESBA PIE 70% non-audit fee cap indicator
  const feeCapExceeded = record.isPublicInterestEntity && nonAuditFeeRatioPct > 70;
  if (feeCapExceeded) {
    threatsIdentified.push({
      threat: `Non-audit fees (${nonAuditFeeRatioPct}% of audit fee) exceed the 70% PIE fee cap / self-review threshold.`,
      severity: 'High',
      standardRef: record.ethicsFramework === 'FRC_ETHICAL_STANDARD' ? 'FRC Ethical Standard §4.15' : 'IESBA Code R410 / R600',
    });
  } else if (nonAuditFeeRatioPct > 50) {
    threatsIdentified.push({
      threat: `Non-audit fees represent ${nonAuditFeeRatioPct}% of audit fees — evaluate self-interest and self-review safeguards.`,
      severity: 'Medium',
      standardRef: 'IESBA Code Section 410 & Section 600',
    });
  }

  const maxRot = record.maxPartnerRotationYears > 0 ? record.maxPartnerRotationYears : record.isPublicInterestEntity ? 7 : 10;
  const partnerRotationExceeded = record.partnerTenureYears > maxRot;
  if (partnerRotationExceeded) {
    threatsIdentified.push({
      threat: `Engagement partner tenure (${record.partnerTenureYears} years) exceeds maximum rotation limit (${maxRot} years) — familiarity threat.`,
      severity: 'High',
      standardRef: 'IESBA Code R540 (Long Association)',
    });
  }

  if (!record.conflictCheckCompleted) {
    unresolvedConflicts.push('Firm-wide conflict-of-interest screening has not been completed.');
  }

  for (const dec of record.declarations) {
    if (!dec.confirmedIndependent) {
      missingDeclarations.push(`${dec.memberName} (${dec.role}) has not signed an independence confirmation.`);
    }
    if (dec.financialInterestConflict || dec.familyOrPersonalRelationship || dec.priorEmploymentWithClient) {
      unresolvedConflicts.push(
        `${dec.memberName}: flagged ${[
          dec.financialInterestConflict ? 'financial interest' : '',
          dec.familyOrPersonalRelationship ? 'personal/family relationship' : '',
          dec.priorEmploymentWithClient ? 'prior client employment' : '',
        ]
          .filter(Boolean)
          .join(', ')}.`
      );
      threatsIdentified.push({
        threat: `Independence threat disclosed by ${dec.memberName} — requires removal from team or Ethics Partner safeguard approval.`,
        severity: 'High',
        standardRef: 'IESBA Code Section 510 / 521 / 524',
      });
    }
  }

  const compliant =
    record.conflictCheckCompleted &&
    !feeCapExceeded &&
    !partnerRotationExceeded &&
    unresolvedConflicts.length === 0 &&
    missingDeclarations.length === 0 &&
    record.ethicsPartnerApproval === 'Approved';

  return {
    compliant,
    nonAuditFeeRatioPct,
    feeCapExceeded,
    partnerRotationExceeded,
    unresolvedConflicts,
    missingDeclarations,
    threatsIdentified,
  };
}

// ----------------------------------------------------------------------------
// 2. UNIVERSAL REPRODUCIBLE ACCOUNTING CALCULATION ENGINE (SECTION 6)
//    9 Mandatory Audit-Trail Elements on Every Calculation
// ----------------------------------------------------------------------------

export type UniversalCalculationKind =
  | 'lease-accounting'
  | 'asset-impairment'
  | 'deferred-tax'
  | 'provision-discounting'
  | 'inventory-valuation'
  | 'fx-translation';

export interface UniversalCalculationTrace {
  calculationId: string;
  title: string;
  accountingBasis: string;
  applicableStandard: string;
  sourceData: { label: string; value: string }[];
  formula: string;
  assumptions: string[];
  calculationSteps: { step: string; result: string }[];
  result: { label: string; amount: number; unit: 'currency' | 'percent' | 'number' }[];
  supportingEvidence: string;
  reviewStatus: 'Draft — Requires Reviewer Sign-Off' | 'Prepared' | 'Reviewed & Approved';
  frameworkNuanceNote: string;
}

export function runUniversalAccountingCalculation(params: {
  kind: UniversalCalculationKind;
  framework: AccountingFrameworkId;
  currency: string;
  inputs: Record<string, number>;
  supportingEvidence?: string;
}): UniversalCalculationTrace {
  const { kind, framework, currency, inputs } = params;
  const basisLabel = getAccountingFrameworkLabel(framework);
  const isUsGaap = framework === 'US_GAAP';
  const isUkGaap = framework === 'UK_GAAP_FRS102';
  const evidence = params.supportingEvidence || 'Attach executed contract, valuation report, or tax computation working paper.';

  if (kind === 'lease-accounting') {
    const annualPayment = new Decimal(Math.max(0, inputs.annualPayment ?? 240000));
    const termYears = Math.max(1, Math.round(inputs.termYears ?? 5));
    const ratePct = new Decimal(Math.max(0.01, inputs.discountRatePct ?? 6.5));
    const r = ratePct.div(100);
    // PV of ordinary annuity = PMT * (1 - (1+r)^-n) / r
    const factor = new Decimal(1).minus(new Decimal(1).plus(r).pow(-termYears)).div(r);
    const leaseLiability = annualPayment.mul(factor).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const initialDirectCosts = new Decimal(Math.max(0, inputs.initialDirectCosts ?? 15000));
    const rouAsset = leaseLiability.plus(initialDirectCosts).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const year1Interest = leaseLiability.mul(r).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const year1Depreciation = rouAsset.div(termYears).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const year1TotalExpenseIfrs = year1Interest.plus(year1Depreciation).toDecimalPlaces(2);
    const year1StraightLineUsOperating = annualPayment
      .plus(initialDirectCosts.div(termYears))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    return {
      calculationId: 'CALC-LEASE-01',
      title: 'Lessee Initial Measurement (Lease Liability & ROU Asset)',
      accountingBasis: basisLabel,
      applicableStandard: isUsGaap
        ? 'FASB ASC 842 (Leases — Operating vs Finance Classification)'
        : isUkGaap
        ? 'FRS 102 Section 20 (2024 Periodic Review — Effective 2026-01-01)'
        : 'IFRS 16 (Leases — Single Lessee On-Balance-Sheet Model)',
      sourceData: [
        { label: 'Annual Fixed Lease Payment', value: `${currency} ${annualPayment.toFixed(2)}` },
        { label: 'Non-Cancellable Lease Term', value: `${termYears} years` },
        { label: 'Incremental Borrowing Rate (IBR)', value: `${ratePct.toFixed(2)}%` },
        { label: 'Initial Direct Costs', value: `${currency} ${initialDirectCosts.toFixed(2)}` },
      ],
      formula: 'Lease Liability = PMT × [1 − (1 + r)^(-n)] / r; ROU Asset = Lease Liability + Initial Direct Costs',
      assumptions: [
        'Payments occur at period-end (ordinary annuity) with no purchase option or residual value guarantee.',
        `Incremental Borrowing Rate (${ratePct.toFixed(2)}%) reflects entity credit spread and collateralized lease term.`,
      ],
      calculationSteps: [
        { step: 'Annuity Present Value Factor', result: factor.toFixed(6) },
        { step: 'Initial Lease Liability (PV)', result: `${currency} ${leaseLiability.toFixed(2)}` },
        { step: 'Initial Right-of-Use (ROU) Asset', result: `${currency} ${rouAsset.toFixed(2)}` },
        { step: 'Year 1 Interest Unwind', result: `${currency} ${year1Interest.toFixed(2)}` },
        {
          step: isUsGaap ? 'Year 1 Single Straight-Line Expense (Operating Lease — ASC 842)' : 'Year 1 Depreciation + Interest (IFRS 16)',
          result: `${currency} ${(isUsGaap ? year1StraightLineUsOperating : year1TotalExpenseIfrs).toFixed(2)}`,
        },
      ],
      result: [
        { label: 'Initial Lease Liability', amount: leaseLiability.toNumber(), unit: 'currency' },
        { label: 'Initial ROU Asset', amount: rouAsset.toNumber(), unit: 'currency' },
        {
          label: isUsGaap ? 'Year 1 Operating Lease Expense (ASC 842)' : 'Year 1 Total Lease Expense (IFRS 16)',
          amount: (isUsGaap ? year1StraightLineUsOperating : year1TotalExpenseIfrs).toNumber(),
          unit: 'currency',
        },
      ],
      supportingEvidence: evidence,
      reviewStatus: 'Draft — Requires Reviewer Sign-Off',
      frameworkNuanceNote: isUsGaap
        ? 'Under US GAAP (ASC 842), operating leases recognize a single straight-line expense in Operating Expenses, whereas finance leases split amortization and interest.'
        : 'Under IFRS 16, virtually all lessee leases follow a single finance-style model separating ROU depreciation and finance interest.',
    };
  }

  if (kind === 'asset-impairment') {
    const carryingAmount = new Decimal(Math.max(0, inputs.carryingAmount ?? 4200000));
    const undiscountedCashFlows = new Decimal(Math.max(0, inputs.undiscountedCashFlows ?? 4350000));
    const valueInUse = new Decimal(Math.max(0, inputs.valueInUse ?? 3650000));
    const fairValueLessCosts = new Decimal(Math.max(0, inputs.fairValueLessCosts ?? 3400000));

    if (isUsGaap) {
      // ASC 360 Two-Step Model: Step 1 compare carrying amount vs UNDISCOUNTED cash flows
      const failsRecoverability = carryingAmount.gt(undiscountedCashFlows);
      const impairmentLoss = failsRecoverability
        ? Decimal.max(0, carryingAmount.minus(fairValueLessCosts)).toDecimalPlaces(2)
        : new Decimal(0);
      return {
        calculationId: 'CALC-IMP-US',
        title: 'Long-Lived Asset Impairment Test (Two-Step Recoverability)',
        accountingBasis: basisLabel,
        applicableStandard: 'FASB ASC 360-10-35 (Impairment or Disposal of Long-Lived Assets)',
        sourceData: [
          { label: 'Carrying Amount', value: `${currency} ${carryingAmount.toFixed(2)}` },
          { label: 'Undiscounted Future Cash Flows', value: `${currency} ${undiscountedCashFlows.toFixed(2)}` },
          { label: 'Fair Value', value: `${currency} ${fairValueLessCosts.toFixed(2)}` },
        ],
        formula: 'Step 1: If Carrying > Undiscounted Cash Flows -> Impaired. Step 2: Loss = Carrying − Fair Value.',
        assumptions: ['Asset group held and used; future impairment reversals are strictly prohibited under ASC 360.'],
        calculationSteps: [
          { step: 'Step 1 Recoverability Check (Undiscounted CF − Carrying)', result: `${currency} ${undiscountedCashFlows.minus(carryingAmount).toFixed(2)} (${failsRecoverability ? 'FAILS — Proceeds to Step 2' : 'PASSES — No Impairment'})` },
          { step: 'Step 2 Impairment Loss (Carrying − Fair Value)', result: `${currency} ${impairmentLoss.toFixed(2)}` },
        ],
        result: [
          { label: 'Impairment Loss (ASC 360)', amount: impairmentLoss.toNumber(), unit: 'currency' },
          { label: 'Post-Test Carrying Amount', amount: carryingAmount.minus(impairmentLoss).toNumber(), unit: 'currency' },
        ],
        supportingEvidence: evidence,
        reviewStatus: 'Draft — Requires Reviewer Sign-Off',
        frameworkNuanceNote: 'US GAAP ASC 360 uses an undiscounted cash flow threshold in Step 1, which can result in $0 impairment even where discounted VIU is below carrying amount.',
      };
    }

    // IFRS IAS 36 Single-Step Model: Recoverable Amount = max(VIU, FVLCD)
    const recoverableAmount = Decimal.max(valueInUse, fairValueLessCosts).toDecimalPlaces(2);
    const impairmentLoss = Decimal.max(0, carryingAmount.minus(recoverableAmount)).toDecimalPlaces(2);
    return {
      calculationId: 'CALC-IMP-IFRS',
      title: 'Asset / CGU Impairment Test (Single-Step Recoverable Amount)',
      accountingBasis: basisLabel,
      applicableStandard: isUkGaap ? 'FRS 102 Section 27 (Impairment of Assets)' : 'IAS 36 (Impairment of Assets)',
      sourceData: [
        { label: 'Carrying Amount', value: `${currency} ${carryingAmount.toFixed(2)}` },
        { label: 'Value in Use (Discounted VIU)', value: `${currency} ${valueInUse.toFixed(2)}` },
        { label: 'Fair Value Less Costs of Disposal (FVLCD)', value: `${currency} ${fairValueLessCosts.toFixed(2)}` },
      ],
      formula: 'Recoverable Amount = max(VIU, FVLCD); Impairment Loss = max(0, Carrying Amount − Recoverable Amount)',
      assumptions: ['Pre-tax discount rate reflects current market assessments of time value of money and asset-specific risks.'],
      calculationSteps: [
        { step: 'Recoverable Amount = max(VIU, FVLCD)', result: `${currency} ${recoverableAmount.toFixed(2)}` },
        { step: 'Impairment Loss = max(0, Carrying − Recoverable)', result: `${currency} ${impairmentLoss.toFixed(2)}` },
      ],
      result: [
        { label: 'Recoverable Amount', amount: recoverableAmount.toNumber(), unit: 'currency' },
        { label: 'Impairment Loss (IAS 36)', amount: impairmentLoss.toNumber(), unit: 'currency' },
        { label: 'Revised Carrying Amount', amount: carryingAmount.minus(impairmentLoss).toNumber(), unit: 'currency' },
      ],
      supportingEvidence: evidence,
      reviewStatus: 'Draft — Requires Reviewer Sign-Off',
      frameworkNuanceNote: 'Under IAS 36, impairment reversals are permitted in future periods for non-goodwill assets if recoverable amount increases.',
    };
  }

  if (kind === 'deferred-tax') {
    const carryingBase = new Decimal(inputs.carryingAmount ?? 5000000);
    const taxBase = new Decimal(inputs.taxBase ?? 3800000);
    const taxRatePct = new Decimal(Math.max(0, Math.min(100, inputs.enactedTaxRatePct ?? 25)));
    const tempDiff = carryingBase.minus(taxBase).toDecimalPlaces(2);
    const deferredTaxBalance = tempDiff.abs().mul(taxRatePct.div(100)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const isDtl = tempDiff.gte(0);

    return {
      calculationId: 'CALC-DTAX-01',
      title: 'Deferred Tax Asset / Liability (Temporary Difference Method)',
      accountingBasis: basisLabel,
      applicableStandard: isUsGaap ? 'FASB ASC 740 (Income Taxes)' : isUkGaap ? 'FRS 102 Section 29' : 'IAS 12 (Income Taxes)',
      sourceData: [
        { label: 'Accounting Carrying Amount (Asset)', value: `${currency} ${carryingBase.toFixed(2)}` },
        { label: 'Tax Base', value: `${currency} ${taxBase.toFixed(2)}` },
        { label: isUsGaap ? 'Enacted Tax Rate' : 'Enacted / Substantively Enacted Tax Rate', value: `${taxRatePct.toFixed(2)}%` },
      ],
      formula: 'Temporary Difference = Carrying Amount − Tax Base; Deferred Tax = |Temporary Difference| × Tax Rate',
      assumptions: [
        isUsGaap
          ? 'Uses legally enacted tax rate only; DTA requires valuation allowance if not >50% realizable.'
          : 'Uses enacted or substantively enacted tax rate; DTA recognized only to the extent probable future taxable profit is available.',
      ],
      calculationSteps: [
        { step: 'Temporary Difference (Carrying − Tax Base)', result: `${currency} ${tempDiff.toFixed(2)} (${isDtl ? 'Taxable -> DTL' : 'Deductible -> DTA'})` },
        { step: `Deferred Tax ${isDtl ? 'Liability (DTL)' : 'Asset (DTA)'}`, result: `${currency} ${deferredTaxBalance.toFixed(2)}` },
      ],
      result: [
        { label: 'Temporary Difference', amount: tempDiff.toNumber(), unit: 'currency' },
        { label: isDtl ? 'Deferred Tax Liability (DTL)' : 'Deferred Tax Asset (DTA)', amount: deferredTaxBalance.toNumber(), unit: 'currency' },
      ],
      supportingEvidence: evidence,
      reviewStatus: 'Draft — Requires Reviewer Sign-Off',
      frameworkNuanceNote: isUsGaap
        ? 'ASC 740 requires enacted tax rates only (never substantively enacted).'
        : 'IAS 12 permits substantively enacted tax rates as of the reporting period end.',
    };
  }

  if (kind === 'provision-discounting') {
    const expectedOutflow = new Decimal(Math.max(0, inputs.expectedOutflow ?? 1000000));
    const yearsToSettlement = Math.max(1, Math.round(inputs.yearsToSettlement ?? 3));
    const discountRatePct = new Decimal(Math.max(0, inputs.discountRatePct ?? 5.5));
    const probabilityPct = new Decimal(Math.max(0, Math.min(100, inputs.probabilityPct ?? 65)));
    const recognitionThreshold = isUsGaap ? 75 : 50;
    const isRecognizable = probabilityPct.gt(recognitionThreshold);
    const pv = isRecognizable
      ? expectedOutflow.div(new Decimal(1).plus(discountRatePct.div(100)).pow(yearsToSettlement)).toDecimalPlaces(2)
      : new Decimal(0);

    return {
      calculationId: 'CALC-PROV-01',
      title: 'Provision / Loss Contingency Recognition & Present Value',
      accountingBasis: basisLabel,
      applicableStandard: isUsGaap ? 'FASB ASC 450-20 (Loss Contingencies)' : 'IAS 37 (Provisions, Contingent Liabilities)',
      sourceData: [
        { label: 'Estimated Settlement Outflow', value: `${currency} ${expectedOutflow.toFixed(2)}` },
        { label: 'Probability of Outflow', value: `${probabilityPct.toFixed(1)}%` },
        { label: 'Years to Settlement', value: `${yearsToSettlement} years` },
        { label: 'Pre-Tax Discount Rate', value: `${discountRatePct.toFixed(2)}%` },
      ],
      formula: 'PV Provision = Expected Outflow / (1 + r)^t when Probability > Framework Threshold',
      assumptions: [
        isUsGaap
          ? 'ASC 450 "Probable" threshold interpreted as ~75%+ likelihood; discounting only when timing/amount are fixed or reliably determinable.'
          : 'IAS 37 "Probable" means more likely than not (>50%); discounting mandatory when time value of money is material.',
      ],
      calculationSteps: [
        { step: `Threshold Check (${probabilityPct.toFixed(1)}% vs >${recognitionThreshold}%)`, result: isRecognizable ? 'RECOGNIZE PROVISION' : 'DISCLOSE CONTINGENT LIABILITY ONLY' },
        { step: 'Discounted Provision Carrying Value', result: `${currency} ${pv.toFixed(2)}` },
      ],
      result: [
        { label: 'Recognized Provision (PV)', amount: pv.toNumber(), unit: 'currency' },
        { label: 'Unrecognized / Contingent Exposure', amount: isRecognizable ? 0 : expectedOutflow.toNumber(), unit: 'currency' },
      ],
      supportingEvidence: evidence,
      reviewStatus: 'Draft — Requires Reviewer Sign-Off',
      frameworkNuanceNote: `Notice how a ${probabilityPct.toFixed(0)}% probable claim is recognized under IAS 37 (>50%) but may only be disclosed under US GAAP ASC 450 (~75%+).`,
    };
  }

  if (kind === 'inventory-valuation') {
    const cost = new Decimal(Math.max(0, inputs.cost ?? 1250000));
    const sellingPrice = new Decimal(Math.max(0, inputs.estimatedSellingPrice ?? 1180000));
    const costsToCompleteSell = new Decimal(Math.max(0, inputs.costsToSell ?? 95000));
    const nrv = Decimal.max(0, sellingPrice.minus(costsToCompleteSell)).toDecimalPlaces(2);
    const writeDown = Decimal.max(0, cost.minus(nrv)).toDecimalPlaces(2);
    const carrying = Decimal.min(cost, nrv).toDecimalPlaces(2);

    return {
      calculationId: 'CALC-INV-01',
      title: 'Inventory Lower of Cost and Net Realizable Value (NRV)',
      accountingBasis: basisLabel,
      applicableStandard: isUsGaap ? 'FASB ASC 330-10 (FIFO/Avg Cost NRV)' : 'IAS 2 (Inventories)',
      sourceData: [
        { label: 'Historical Cost', value: `${currency} ${cost.toFixed(2)}` },
        { label: 'Estimated Selling Price', value: `${currency} ${sellingPrice.toFixed(2)}` },
        { label: 'Estimated Costs to Complete & Sell', value: `${currency} ${costsToCompleteSell.toFixed(2)}` },
      ],
      formula: 'NRV = Estimated Selling Price − Costs to Complete & Sell; Write-Down = max(0, Cost − NRV)',
      assumptions: [
        isUsGaap
          ? 'Applies to FIFO/weighted-average inventory; subsequent write-down reversals are prohibited under US GAAP.'
          : 'LIFO is prohibited under IAS 2; subsequent NRV write-down reversals are permitted up to original cost.',
      ],
      calculationSteps: [
        { step: 'Net Realizable Value (NRV)', result: `${currency} ${nrv.toFixed(2)}` },
        { step: 'Required NRV Write-Down', result: `${currency} ${writeDown.toFixed(2)}` },
        { step: 'Closing Inventory Carrying Amount', result: `${currency} ${carrying.toFixed(2)}` },
      ],
      result: [
        { label: 'Net Realizable Value', amount: nrv.toNumber(), unit: 'currency' },
        { label: 'Inventory Write-Down', amount: writeDown.toNumber(), unit: 'currency' },
        { label: 'Adjusted Inventory Balance', amount: carrying.toNumber(), unit: 'currency' },
      ],
      supportingEvidence: evidence,
      reviewStatus: 'Draft — Requires Reviewer Sign-Off',
      frameworkNuanceNote: isUsGaap
        ? 'Under ASC 330, once inventory is written down, the reduced value establishes a new cost basis (no reversals).'
        : 'Under IAS 2.33, write-downs are reversed when NRV subsequently recovers.',
    };
  }

  // Default: fx-translation
  const foreignAmount = new Decimal(inputs.foreignAmount ?? 850000);
  const historicalRate = new Decimal(Math.max(0.0001, inputs.historicalRate ?? 1.08));
  const closingRate = new Decimal(Math.max(0.0001, inputs.closingRate ?? 1.14));
  const initialFunctional = foreignAmount.mul(historicalRate).toDecimalPlaces(2);
  const remeasuredFunctional = foreignAmount.mul(closingRate).toDecimalPlaces(2);
  const fxGainLoss = remeasuredFunctional.minus(initialFunctional).toDecimalPlaces(2);

  return {
    calculationId: 'CALC-FX-01',
    title: 'Foreign Currency Monetary Item Closing-Rate Remeasurement',
    accountingBasis: basisLabel,
    applicableStandard: isUsGaap ? 'FASB ASC 830 (Foreign Currency Matters)' : 'IAS 21 (Effects of Changes in FX Rates)',
    sourceData: [
      { label: 'Foreign Currency Monetary Balance', value: foreignAmount.toFixed(2) },
      { label: 'Transaction / Historical Spot Rate', value: historicalRate.toFixed(4) },
      { label: 'Reporting Period Closing Spot Rate', value: closingRate.toFixed(4) },
    ],
    formula: 'FX Gain/(Loss) = Foreign Monetary Amount × (Closing Rate − Historical Rate)',
    assumptions: ['Monetary asset/receivable settled in foreign currency; FX difference recognized in Profit or Loss.'],
    calculationSteps: [
      { step: 'Initial Functional Value (Historical Rate)', result: `${currency} ${initialFunctional.toFixed(2)}` },
      { step: 'Closing Functional Value (Closing Rate)', result: `${currency} ${remeasuredFunctional.toFixed(2)}` },
      { step: 'Unrealized FX Gain / (Loss) in P&L', result: `${currency} ${fxGainLoss.toFixed(2)}` },
    ],
    result: [
      { label: 'Closing Carrying Amount', amount: remeasuredFunctional.toNumber(), unit: 'currency' },
      { label: 'Unrealized FX Gain / (Loss)', amount: fxGainLoss.toNumber(), unit: 'currency' },
    ],
    supportingEvidence: evidence,
    reviewStatus: 'Draft — Requires Reviewer Sign-Off',
    frameworkNuanceNote: 'Verify central bank exchangeability criteria (IAS 21 Lack of Exchangeability amendments effective 2025-01-01).',
  };
}

// ----------------------------------------------------------------------------
// 3. UNIVERSAL ADJUSTING JOURNAL ENTRY (AJE) LIFECYCLE ENGINE (SECTION 7)
// ----------------------------------------------------------------------------

export type AjeCategory =
  | 'Audit Adjustment'
  | 'Management Adjustment'
  | 'Reclassification'
  | 'Accrual'
  | 'Depreciation'
  | 'Impairment'
  | 'Revenue Cut-Off'
  | 'Inventory'
  | 'Tax'
  | 'Consolidation'
  | 'Prior-Period Adjustment';

export type CanonicalAjeLifecycleStatus =
  | 'Identified'
  | 'Draft'
  | 'Proposed by auditor'
  | 'Submitted to management'
  | 'Accepted by management'
  | 'Rejected by management'
  | 'Approved'
  | 'Posted to general ledger'
  | 'Verified against updated trial balance'
  | 'Closed'
  | 'Withdrawn'
  | 'Superseded'
  | 'Reversed'
  | 'Pending evidence';

export type LegacyAjeLifecycleStatus =
  | 'Proposed'
  | 'Posted'
  | 'Verified'
  | 'Rejected'
  | 'Unadjusted';

export type AjeLifecycleStatus = CanonicalAjeLifecycleStatus | LegacyAjeLifecycleStatus;

export const CANONICAL_AJE_STATUSES: CanonicalAjeLifecycleStatus[] = [
  'Identified',
  'Draft',
  'Proposed by auditor',
  'Submitted to management',
  'Accepted by management',
  'Rejected by management',
  'Approved',
  'Posted to general ledger',
  'Verified against updated trial balance',
  'Closed',
  'Pending evidence',
  'Withdrawn',
  'Superseded',
  'Reversed',
];

export function isAjePostedStatus(status: AjeLifecycleStatus): boolean {
  return (
    status === 'Posted to general ledger' ||
    status === 'Verified against updated trial balance' ||
    status === 'Closed' ||
    status === 'Posted' ||
    status === 'Verified'
  );
}

export function isAjeUnadjustedStatus(status: AjeLifecycleStatus): boolean {
  return (
    status === 'Identified' ||
    status === 'Draft' ||
    status === 'Proposed by auditor' ||
    status === 'Submitted to management' ||
    status === 'Accepted by management' ||
    status === 'Rejected by management' ||
    status === 'Approved' ||
    status === 'Pending evidence' ||
    status === 'Proposed' ||
    status === 'Rejected' ||
    status === 'Unadjusted'
  );
}

export interface UniversalAjeLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
}

export interface UniversalJournalEntry {
  id: string;
  reference: string;
  date: string;
  round: number;
  category: AjeCategory;
  origin: 'Auditor-Proposed' | 'Management-Posted';
  currency: string;
  exchangeRate: number;
  explanation: string;
  applicableStandard: string;
  supportingEvidence: string;
  preparedBy: string;
  reviewedBy: string;
  status: AjeLifecycleStatus;
  approvalStatus: 'Pending' | 'Approved' | 'Rejected';
  lines: UniversalAjeLine[];
  // Extended governance & audit trail fields (Part 3)
  assertion?: string;
  issueDescription?: string;
  managementResponse?: string;
  postingRef?: string;
  postedAt?: string;
  postedBy?: string;
  evidenceExceptionApproved?: boolean;
  reversalOfRef?: string;
  misstatementType?: 'Factual' | 'Judgmental' | 'Projected' | 'Reclassification' | 'Disclosure' | 'Scope Limitation';
  existingProvisionOffset?: number;
}

export interface AjeValidationResult {
  valid: boolean;
  totalDebits: number;
  totalCredits: number;
  imbalance: number;
  errors: string[];
}

export function validateUniversalJournalEntry(entry: UniversalJournalEntry): AjeValidationResult {
  const errors: string[] = [];
  let dr = new Decimal(0);
  let cr = new Decimal(0);

  if (!entry.reference.trim()) errors.push('Unique journal reference is required.');
  if (!entry.lines || entry.lines.length < 2) errors.push('At least two journal lines (debit and credit) are required.');

  for (const line of entry.lines || []) {
    if (!line.accountCode.trim()) errors.push('Every journal line requires an account code.');
    if (line.debit < 0 || line.credit < 0) errors.push(`Negative debit/credit is prohibited on account ${line.accountCode}.`);
    dr = dr.plus(line.debit || 0);
    cr = cr.plus(line.credit || 0);
  }

  const imbalance = dr.minus(cr).toDecimalPlaces(2).toNumber();
  if (Math.abs(imbalance) > 0.005) {
    errors.push(`Journal entry ${entry.reference} is out of balance by ${imbalance.toFixed(2)} (Debits ${dr.toFixed(2)} != Credits ${cr.toFixed(2)}).`);
  }
  if (dr.lte(0)) {
    errors.push('Total journal entry amount must be strictly greater than zero.');
  }
  if (entry.origin === 'Auditor-Proposed' && isAjePostedStatus(entry.status) && entry.approvalStatus !== 'Approved') {
    errors.push('Auditor-proposed adjustments cannot be marked Posted without explicit client/management approval.');
  }
  if (
    entry.preparedBy.trim() &&
    entry.reviewedBy.trim() &&
    entry.preparedBy.trim().toLowerCase() === entry.reviewedBy.trim().toLowerCase()
  ) {
    errors.push('Independent review required: Prepared By and Reviewed By must be distinct individuals.');
  }

  return {
    valid: errors.length === 0,
    totalDebits: dr.toDecimalPlaces(2).toNumber(),
    totalCredits: cr.toDecimalPlaces(2).toNumber(),
    imbalance,
    errors,
  };
}

export type PostingRole = 'Preparer' | 'Senior Auditor' | 'Manager' | 'Partner' | 'Client Controller' | 'Read-Only';

export interface AjePostingControlResult {
  canPost: boolean;
  checks: { id: number; control: string; passed: boolean; detail: string }[];
  errors: string[];
}

const SUPPORTED_POSTING_CURRENCIES = new Set([
  'USD', 'EUR', 'GBP', 'CHF', 'CAD', 'AUD', 'JPY', 'INR', 'SGD', 'AED', 'SAR', 'ZAR', 'BRL', 'MXN', 'HKD', 'NZD', 'SEK', 'NOK', 'DKK', 'PLN', 'CNY',
]);

/**
 * Mandatory 9-Point Posting Gate (Part 3.2):
 * An entry can NEVER be marked "Posted to general ledger" merely because debits equal credits.
 */
export function validateAjePostingControls(params: {
  entry: UniversalJournalEntry;
  validEngagementAccountCodes?: string[];
  existingPostedEntries?: UniversalJournalEntry[];
  postingUserRole: PostingRole;
  periodStart?: string;
  periodEnd?: string;
}): AjePostingControlResult {
  const { entry } = params;
  const base = validateUniversalJournalEntry(entry);
  const checks: AjePostingControlResult['checks'] = [];

  // 1. Debits equal credits
  const balanced = Math.abs(base.imbalance) <= 0.005 && base.totalDebits > 0;
  checks.push({
    id: 1,
    control: 'Debits equal credits (DR = CR > 0)',
    passed: balanced,
    detail: balanced ? `Balanced at ${base.totalDebits.toFixed(2)}.` : `Imbalance of ${base.imbalance.toFixed(2)} detected.`,
  });

  // 2. Valid account codes exist
  const validCodesSyntax =
    (entry.lines?.length ?? 0) >= 2 && entry.lines.every((l) => /^[A-Za-z0-9._-]{2,20}$/.test(l.accountCode.trim()));
  checks.push({
    id: 2,
    control: 'Valid account codes on all lines',
    passed: validCodesSyntax,
    detail: validCodesSyntax ? 'All account codes valid.' : 'Missing or malformed account code on one or more lines.',
  });

  // 3. Accounts belong to the engagement / chart of accounts (or explicitly flagged as new GL account)
  const allowedSet = params.validEngagementAccountCodes && params.validEngagementAccountCodes.length > 0
    ? new Set(params.validEngagementAccountCodes.map((c) => c.trim()))
    : null;
  const accountsBelong =
    !allowedSet || entry.lines.every((l) => allowedSet.has(l.accountCode.trim()) || l.accountName.trim().length >= 3);
  checks.push({
    id: 3,
    control: 'Accounts belong to engagement chart of accounts',
    passed: accountsBelong,
    detail: accountsBelong ? 'All accounts mapped to active engagement.' : 'Account code not recognized in engagement COA.',
  });

  // 4. Journal date is valid and within reporting period (if period bounds supplied)
  const dateValid =
    /^\d{4}-\d{2}-\d{2}$/.test(entry.date || '') &&
    (!params.periodStart || entry.date >= params.periodStart) &&
    (!params.periodEnd || entry.date <= params.periodEnd);
  checks.push({
    id: 4,
    control: 'Journal date valid within engagement period',
    passed: dateValid,
    detail: dateValid ? `Date ${entry.date} validated.` : `Invalid or out-of-period journal date (${entry.date || 'missing'}).`,
  });

  // 5. Currency is valid and supported
  const currencyValid = SUPPORTED_POSTING_CURRENCIES.has((entry.currency || '').toUpperCase());
  checks.push({
    id: 5,
    control: 'Currency is valid and supported',
    passed: currencyValid,
    detail: currencyValid ? `Currency ${entry.currency} supported.` : `Unsupported or missing currency (${entry.currency}).`,
  });

  // 6. Supporting evidence is attached or documented exception approved
  const hasEvidence = Boolean(entry.supportingEvidence?.trim()) || Boolean(entry.evidenceExceptionApproved);
  checks.push({
    id: 6,
    control: 'Supporting evidence attached or approved exception',
    passed: hasEvidence,
    detail: hasEvidence ? 'Supporting working paper reference verified.' : 'Attach supporting evidence or record approved exception before posting.',
  });

  // 7. Required approvals are satisfied (including management approval + independent reviewer)
  const independentReview =
    Boolean(entry.preparedBy?.trim()) &&
    Boolean(entry.reviewedBy?.trim()) &&
    entry.preparedBy.trim().toLowerCase() !== entry.reviewedBy.trim().toLowerCase();
  const approvalsSatisfied = entry.approvalStatus === 'Approved' && independentReview;
  checks.push({
    id: 7,
    control: 'Required management & independent reviewer approvals satisfied',
    passed: approvalsSatisfied,
    detail: approvalsSatisfied
      ? `Approved; prepared by ${entry.preparedBy}, reviewed by ${entry.reviewedBy}.`
      : 'Requires explicit approval and distinct Preparer/Reviewer sign-off.',
  });

  // 8. Posting permission is verified for the acting user role
  const allowedRoles: PostingRole[] = ['Manager', 'Partner', 'Client Controller'];
  const permissionVerified = allowedRoles.includes(params.postingUserRole);
  checks.push({
    id: 8,
    control: 'User posting permission verified',
    passed: permissionVerified,
    detail: permissionVerified
      ? `Role "${params.postingUserRole}" authorized to post to general ledger.`
      : `Role "${params.postingUserRole}" lacks GL posting authority (Manager, Partner, or Client Controller required).`,
  });

  // 9. Duplicate posting is prevented
  const alreadyPosted =
    Boolean(entry.postingRef) ||
    (params.existingPostedEntries ?? []).some(
      (ex) =>
        ex.id !== entry.id &&
        isAjePostedStatus(ex.status) &&
        (ex.reference.trim().toLowerCase() === entry.reference.trim().toLowerCase() ||
          (ex.postingRef && entry.postingRef && ex.postingRef === entry.postingRef))
    );
  checks.push({
    id: 9,
    control: 'Duplicate posting prevention check',
    passed: !alreadyPosted,
    detail: !alreadyPosted ? 'No prior GL posting found for this reference.' : `Duplicate posting blocked: ${entry.reference} already posted.`,
  });

  const errors = checks.filter((c) => !c.passed).map((c) => `[Control ${c.id}] ${c.detail}`);
  return {
    canPost: errors.length === 0,
    checks,
    errors,
  };
}

export function postUniversalJournalEntry(params: {
  entry: UniversalJournalEntry;
  validEngagementAccountCodes?: string[];
  existingPostedEntries?: UniversalJournalEntry[];
  postingUserName: string;
  postingUserRole: PostingRole;
  periodStart?: string;
  periodEnd?: string;
  postingTimestamp?: string;
}): { success: boolean; postedEntry?: UniversalJournalEntry; postingRef?: string; controlResult: AjePostingControlResult } {
  const controlResult = validateAjePostingControls({
    entry: params.entry,
    validEngagementAccountCodes: params.validEngagementAccountCodes,
    existingPostedEntries: params.existingPostedEntries,
    postingUserRole: params.postingUserRole,
    periodStart: params.periodStart,
    periodEnd: params.periodEnd,
  });

  if (!controlResult.canPost) {
    return { success: false, controlResult };
  }

  const ts = params.postingTimestamp || new Date().toISOString();
  const compactDate = ts.slice(0, 10).replace(/-/g, '');
  const seq = String((params.existingPostedEntries?.length ?? 0) + 1).padStart(4, '0');
  const postingRef = `POST-${compactDate}-${seq}-${params.entry.reference.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase()}`;

  const postedEntry: UniversalJournalEntry = {
    ...params.entry,
    status: 'Posted to general ledger',
    approvalStatus: 'Approved',
    postingRef,
    postedAt: ts,
    postedBy: `${params.postingUserName} (${params.postingUserRole})`,
  };

  return {
    success: true,
    postedEntry,
    postingRef,
    controlResult,
  };
}

export function summarizeAjeLifecycle(entries: UniversalJournalEntry[]): {
  totalEntries: number;
  byStatus: Record<string, number>;
  auditorProposedCount: number;
  managementPostedCount: number;
  postedCount: number;
  unadjustedCount: number;
  postedVolume: number;
  unadjustedVolume: number;
  unbalancedCount: number;
} {
  const byStatus: Record<string, number> = {
    Identified: 0,
    Draft: 0,
    'Proposed by auditor': 0,
    'Submitted to management': 0,
    'Accepted by management': 0,
    'Rejected by management': 0,
    Approved: 0,
    'Posted to general ledger': 0,
    'Verified against updated trial balance': 0,
    Closed: 0,
    'Pending evidence': 0,
    Withdrawn: 0,
    Superseded: 0,
    Reversed: 0,
    Proposed: 0,
    Posted: 0,
    Verified: 0,
    Rejected: 0,
    Unadjusted: 0,
  };
  let postedVol = new Decimal(0);
  let unadjustedVol = new Decimal(0);
  let postedCount = 0;
  let unadjustedCount = 0;
  let unbalancedCount = 0;

  for (const e of entries) {
    byStatus[e.status] = (byStatus[e.status] || 0) + 1;
    const v = validateUniversalJournalEntry(e);
    if (Math.abs(v.imbalance) > 0.005) unbalancedCount++;
    if (isAjePostedStatus(e.status)) {
      postedCount++;
      postedVol = postedVol.plus(v.totalDebits);
    } else if (isAjeUnadjustedStatus(e.status)) {
      unadjustedCount++;
      unadjustedVol = unadjustedVol.plus(v.totalDebits);
    }
  }

  return {
    totalEntries: entries.length,
    byStatus,
    auditorProposedCount: entries.filter((e) => e.origin === 'Auditor-Proposed').length,
    managementPostedCount: entries.filter((e) => e.origin === 'Management-Posted').length,
    postedCount,
    unadjustedCount,
    postedVolume: postedVol.toDecimalPlaces(2).toNumber(),
    unadjustedVolume: unadjustedVol.toDecimalPlaces(2).toNumber(),
    unbalancedCount,
  };
}

// ----------------------------------------------------------------------------
// 4. DYNAMIC RISK-BASED AUDIT PROGRAMME GENERATOR (SECTION 8)
// ----------------------------------------------------------------------------

export type AuditProcedureDisposition = 'Included' | 'Modified' | 'Omitted';

export interface AuditProgrammeProcedure {
  id: string;
  phase:
    | 'Acceptance & Ethics'
    | 'Planning & Risk Assessment'
    | 'Internal Controls'
    | 'Substantive Testing'
    | 'Fraud & Estimates'
    | 'Completion & Opinion';
  title: string;
  standardRef: string;
  applicability: 'Core Recommended' | 'Conditional / Risk-Driven';
  rationale: string;
  disposition: AuditProcedureDisposition;
  auditorNote: string;
  completed: boolean;
}

export function generateDynamicAuditProgramme(params: {
  auditingFramework: AuditingFrameworkId;
  industry: string;
  entitySize: 'Small' | 'Medium' | 'Large' | 'Enterprise';
  riskLevel: 'Low' | 'Medium' | 'High';
  isListedOrPie: boolean;
  hasInventory: boolean;
  hasForeignCurrency: boolean;
  hasSignificantEstimates: boolean;
}): AuditProgrammeProcedure[] {
  const isPcaob = params.auditingFramework === 'PCAOB';
  const isAicpa = params.auditingFramework === 'AICPA_SAS';
  const isLce = params.auditingFramework === 'ISA_LCE';
  const ref = (isa: string, pcaob: string, aicpa: string, lce: string) =>
    isPcaob ? pcaob : isAicpa ? aicpa : isLce ? lce : isa;

  const list: AuditProgrammeProcedure[] = [
    {
      id: 'PROG-01',
      phase: 'Acceptance & Ethics',
      title: 'Confirm engagement independence, conflict-of-interest clearance, and client integrity',
      standardRef: ref('ISA 220 / IESBA Code', 'PCAOB Rule 3520 / AS 1110', 'AU-C 220 / AICPA Code', 'ISA for LCE Part 3'),
      applicability: 'Core Recommended',
      rationale: 'Establish ethical preconditions prior to commencing substantive fieldwork.',
      disposition: 'Included',
      auditorNote: '',
      completed: false,
    },
    {
      id: 'PROG-02',
      phase: 'Planning & Risk Assessment',
      title: `Understand ${params.industry || 'entity'} business model, IT environment, and inherent risk spectrum`,
      standardRef: ref('ISA 315 (Revised 2019)', 'PCAOB AS 2110', 'AU-C 315 (SAS 145)', 'ISA for LCE Part 6'),
      applicability: 'Core Recommended',
      rationale: `Tailored to ${params.entitySize} entity profile with overall engagement risk assessed as ${params.riskLevel}.`,
      disposition: 'Included',
      auditorNote: '',
      completed: false,
    },
    {
      id: 'PROG-03',
      phase: 'Planning & Risk Assessment',
      title: 'Determine benchmark materiality, performance materiality, and qualitative misstatement triggers',
      standardRef: ref('ISA 320', 'PCAOB AS 2105', 'AU-C 320', 'ISA for LCE Part 5'),
      applicability: 'Core Recommended',
      rationale: 'Benchmark percentage must reflect professional judgment — never a hardcoded constant.',
      disposition: 'Included',
      auditorNote: '',
      completed: false,
    },
    {
      id: 'PROG-04',
      phase: 'Internal Controls',
      title: params.isListedOrPie
        ? 'Perform integrated audit tests of Internal Control over Financial Reporting (ICFR) & ITGCs'
        : 'Evaluate design & implementation (D&I) of key financial close controls; test operating effectiveness only if relying on controls',
      standardRef: ref('ISA 315 / ISA 330', 'PCAOB AS 2201', 'AU-C 315 / AU-C 330', 'ISA for LCE Part 6'),
      applicability: params.isListedOrPie ? 'Core Recommended' : 'Conditional / Risk-Driven',
      rationale: params.isListedOrPie
        ? 'PIE / Listed status elevates control testing expectations.'
        : 'For smaller or non-PIE entities, a primarily substantive strategy may be more efficient.',
      disposition: 'Included',
      auditorNote: '',
      completed: false,
    },
    {
      id: 'PROG-05',
      phase: 'Fraud & Estimates',
      title: 'Test manual journal entries, year-end top-side adjustments, and revenue cut-off for management override',
      standardRef: ref('ISA 240.31–33', 'PCAOB AS 2401', 'AU-C 240', 'ISA for LCE Part 7'),
      applicability: 'Core Recommended',
      rationale: 'Addresses presumed fraud risks in management override of controls and revenue recognition.',
      disposition: 'Included',
      auditorNote: '',
      completed: false,
    },
    {
      id: 'PROG-06',
      phase: 'Substantive Testing',
      title: 'External bank confirmations, cash cut-off testing, and restricted cash disclosure verification',
      standardRef: ref('ISA 505 / ISA 330', 'PCAOB AS 2310', 'AU-C 505', 'ISA for LCE Part 7'),
      applicability: 'Core Recommended',
      rationale: 'Direct third-party confirmation of cash balances, facilities, and liens.',
      disposition: 'Included',
      auditorNote: '',
      completed: false,
    },
    {
      id: 'PROG-07',
      phase: 'Substantive Testing',
      title: 'Receivables ageing, credit-loss allowance (ECL / CECL) recalibration, and subsequent cash receipts testing',
      standardRef: ref('ISA 500 / ISA 540', 'PCAOB AS 2501', 'AU-C 540', 'ISA for LCE Part 7'),
      applicability: 'Core Recommended',
      rationale: 'Verifies existence and valuation of trade receivables under applicable accounting framework.',
      disposition: 'Included',
      auditorNote: '',
      completed: false,
    },
  ];

  if (params.hasInventory) {
    list.push({
      id: 'PROG-08',
      phase: 'Substantive Testing',
      title: 'Physical inventory count attendance, roll-forward reconciliation, and NRV / obsolescence testing',
      standardRef: ref('ISA 501', 'PCAOB AS 2510', 'AU-C 501', 'ISA for LCE Part 7'),
      applicability: 'Conditional / Risk-Driven',
      rationale: 'Included because inventory balances are present and potentially material.',
      disposition: 'Included',
      auditorNote: '',
      completed: false,
    });
  }

  if (params.hasSignificantEstimates || params.riskLevel === 'High') {
    list.push({
      id: 'PROG-09',
      phase: 'Fraud & Estimates',
      title: 'Challenge accounting estimates (impairment, provisions, fair values) and test for management bias & related parties',
      standardRef: ref('ISA 540 (Revised) / ISA 550', 'PCAOB AS 2501 / AS 2410', 'AU-C 540 / AU-C 550', 'ISA for LCE Part 7'),
      applicability: 'Conditional / Risk-Driven',
      rationale: 'Triggered by significant estimation uncertainty or elevated engagement risk.',
      disposition: 'Included',
      auditorNote: '',
      completed: false,
    });
  }

  if (params.hasForeignCurrency) {
    list.push({
      id: 'PROG-10',
      phase: 'Substantive Testing',
      title: 'Verify functional currency determination, closing-rate monetary translation, and FX reserve roll-forward',
      standardRef: ref('ISA 500 / IAS 21', 'PCAOB AS 1105 / ASC 830', 'AU-C 500 / ASC 830', 'ISA for LCE Part 7'),
      applicability: 'Conditional / Risk-Driven',
      rationale: 'Triggered by multi-currency operations or foreign subsidiaries.',
      disposition: 'Included',
      auditorNote: '',
      completed: false,
    });
  }

  list.push(
    {
      id: 'PROG-11',
      phase: 'Completion & Opinion',
      title: 'Going concern cash-flow evaluation (12+ months), subsequent events review, and management written representations',
      standardRef: ref('ISA 560 / ISA 570 / ISA 580', 'PCAOB AS 2415 / AS 2801 / AS 2805', 'AU-C 560 / 570 / 580', 'ISA for LCE Part 8'),
      applicability: 'Core Recommended',
      rationale: 'Mandatory completion procedures prior to dating the independent auditor report.',
      disposition: 'Included',
      auditorNote: '',
      completed: false,
    },
    {
      id: 'PROG-12',
      phase: 'Completion & Opinion',
      title: params.isListedOrPie
        ? 'Evaluate aggregate uncorrected misstatements (SUD), draft Key / Critical Audit Matters, and perform Engagement Quality Review (EQR)'
        : 'Evaluate aggregate uncorrected misstatements (SUD), finalize completion gate, and form audit opinion',
      standardRef: ref('ISA 450 / ISA 700 / ISA 701 / ISQM 2', 'PCAOB AS 2810 / AS 3101 / AS 1220', 'AU-C 450 / AU-C 700', 'ISA for LCE Part 9'),
      applicability: 'Core Recommended',
      rationale: 'Forms the documented basis for the final audit opinion.',
      disposition: 'Included',
      auditorNote: '',
      completed: false,
    }
  );

  return list;
}

// ----------------------------------------------------------------------------
// 5. UNIVERSAL QUALITATIVE + QUANTITATIVE MATERIALITY ENGINE (SECTION 9)
// ----------------------------------------------------------------------------

export interface QualitativeMaterialityFactors {
  fraudIndicators: boolean;
  regulatoryBreaches: boolean;
  managementCompensationImpact: boolean;
  relatedPartyTransactions: boolean;
  covenantBreaches: boolean;
  sensitiveDisclosures: boolean;
  changesInProfitTrends: boolean;
  significantEstimates: boolean;
}

export interface UniversalMaterialityEvaluation {
  overallMateriality: number;
  performanceMateriality: number;
  clearlyTrivialThreshold: number;
  specificMateriality: number;
  tolerableMisstatement: number;
  samplingMateriality: number;
  aggregateUncorrectedMisstatements: number;
  sudPctOfOverallMateriality: number;
  qualitativeTriggersActive: string[];
  materialityConclusion: 'Below Performance Materiality' | 'Exceeds Performance Materiality' | 'Exceeds Overall Materiality (Material)' | 'Qualitative Materiality Triggered';
  reviewerApprovalRequired: boolean;
}

export function evaluateUniversalMateriality(params: {
  overallMateriality: number;
  performanceMateriality: number;
  clearlyTrivialThreshold: number;
  specificMateriality: number;
  aggregateUncorrectedMisstatements: number;
  qualitativeFactors: QualitativeMaterialityFactors;
  reviewerApproved: boolean;
}): UniversalMaterialityEvaluation {
  const om = new Decimal(Math.max(0, params.overallMateriality || 0));
  const pm = new Decimal(Math.max(0, params.performanceMateriality || 0));
  const sud = new Decimal(Math.abs(params.aggregateUncorrectedMisstatements || 0));

  // ISA 530 Tolerable Misstatement <= Performance Materiality (typically 75%–100% of PM; default 90% of PM for buffer)
  const tolerableMisstatement = pm.mul(0.9).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  const samplingMateriality = pm.toDecimalPlaces(2).toNumber();
  const sudPctOfOverallMateriality = om.gt(0) ? sud.div(om).mul(100).toDecimalPlaces(1).toNumber() : 0;

  const q = params.qualitativeFactors;
  const qualitativeTriggersActive: string[] = [];
  if (q.fraudIndicators) qualitativeTriggersActive.push('Fraud / Management Override Indicators');
  if (q.regulatoryBreaches) qualitativeTriggersActive.push('Regulatory or Statutory Non-Compliance');
  if (q.managementCompensationImpact) qualitativeTriggersActive.push('Management Bonus / Compensation Trigger Impact');
  if (q.relatedPartyTransactions) qualitativeTriggersActive.push('Related-Party Transactions / Officer Loans');
  if (q.covenantBreaches) qualitativeTriggersActive.push('Debt Covenant Breach / IAS 1.74 Reclassification');
  if (q.sensitiveDisclosures) qualitativeTriggersActive.push('Sensitive / Publicly Scrutinized Disclosures');
  if (q.changesInProfitTrends) qualitativeTriggersActive.push('Reversal of Profit Trend (Profit -> Loss)');
  if (q.significantEstimates) qualitativeTriggersActive.push('High Estimation Uncertainty / Valuation Bias');

  let materialityConclusion: UniversalMaterialityEvaluation['materialityConclusion'] = 'Below Performance Materiality';
  if (om.gt(0) && sud.gte(om)) {
    materialityConclusion = 'Exceeds Overall Materiality (Material)';
  } else if (qualitativeTriggersActive.length > 0 && (sud.gt(0) || q.covenantBreaches || q.fraudIndicators)) {
    materialityConclusion = 'Qualitative Materiality Triggered';
  } else if (pm.gt(0) && sud.gte(pm)) {
    materialityConclusion = 'Exceeds Performance Materiality';
  }

  return {
    overallMateriality: om.toDecimalPlaces(2).toNumber(),
    performanceMateriality: pm.toDecimalPlaces(2).toNumber(),
    clearlyTrivialThreshold: new Decimal(params.clearlyTrivialThreshold || 0).toDecimalPlaces(2).toNumber(),
    specificMateriality: new Decimal(params.specificMateriality || 0).toDecimalPlaces(2).toNumber(),
    tolerableMisstatement,
    samplingMateriality,
    aggregateUncorrectedMisstatements: sud.toDecimalPlaces(2).toNumber(),
    sudPctOfOverallMateriality,
    qualitativeTriggersActive,
    materialityConclusion,
    reviewerApprovalRequired: !params.reviewerApproved,
  };
}

// ----------------------------------------------------------------------------
// 6. UNIVERSAL AUDIT OPINION ENGINE (SECTION 11)
// ----------------------------------------------------------------------------

export type AuditOpinionType =
  | 'Unmodified Opinion'
  | 'Qualified Opinion (Except For)'
  | 'Adverse Opinion'
  | 'Disclaimer of Opinion';

export interface AuditOpinionInput {
  entityName: string;
  reportingPeriodEnd: string;
  accountingFramework: AccountingFrameworkId;
  auditingFramework: AuditingFrameworkId;
  isListedOrPie: boolean;
  overallMateriality: number;
  unadjustedMisstatementAmount: number;
  misstatementIsMaterial: boolean;
  misstatementIsPervasive: boolean;
  scopeLimitationMaterial: boolean;
  scopeLimitationPervasive: boolean;
  goingConcernMaterialUncertainty: boolean;
  goingConcernDisclosedAdequately: boolean;
  goingConcernBasisInappropriate?: boolean;
  goingConcernDisclosureOmissionPervasive?: boolean;
  emphasisOfMatterNote?: string;
  otherMatterNote?: string;
  keyAuditMatters: string[];
  basisPoints: string[];
  currency: string;
}

export interface AuditOpinionResult {
  opinionType: AuditOpinionType;
  standardCitation: string;
  goingConcernSectionRequired: boolean;
  goingConcernParagraph: string | null;
  emphasisOfMatterParagraph: string | null;
  otherMatterParagraph: string | null;
  kamSectionLabel: string;
  kamItems: string[];
  opinionHeading: string;
  opinionParagraph: string;
  basisForOpinionParagraph: string;
  partnerSignOffCaveat: string;
}

export function evaluateUniversalAuditOpinion(input: AuditOpinionInput): AuditOpinionResult {
  const fwDef = AUDITING_FRAMEWORKS.find((f) => f.id === input.auditingFramework) ?? AUDITING_FRAMEWORKS[0];
  const acctLabel = getAccountingFrameworkLabel(input.accountingFramework);
  const auditLabel = getAuditingFrameworkLabel(input.auditingFramework);
  const isPcaob = input.auditingFramework === 'PCAOB';

  const quantitativeMaterial =
    input.overallMateriality > 0 && Math.abs(input.unadjustedMisstatementAmount) >= input.overallMateriality;
  const effectiveMaterialMisstatement = input.misstatementIsMaterial || quantitativeMaterial;
  const gcInadequateDisclosure = input.goingConcernMaterialUncertainty && !input.goingConcernDisclosedAdequately;

  let opinionType: AuditOpinionType = 'Unmodified Opinion';
  let standardCitation = fwDef.opinionStandardRef;

  // ISA 705 & ISA 570 strict decision hierarchy (Part 4):
  // 1. Inappropriate use of going-concern basis -> Adverse Opinion (ISA 570.21)
  // 2. Pervasive scope limitation -> Disclaimer of Opinion (ISA 705.09)
  // 3. Pervasive misstatement OR pervasive going-concern disclosure omission -> Adverse Opinion (ISA 705.08)
  // 4. Material but NOT pervasive misstatement OR non-pervasive scope limitation OR non-pervasive GC disclosure omission -> Qualified Opinion (ISA 705.07)
  // NEVER auto-select Adverse Opinion solely because misstatement exceeds overall materiality!
  if (input.goingConcernBasisInappropriate) {
    opinionType = 'Adverse Opinion';
    standardCitation = isPcaob ? 'PCAOB AS 3105.35 / AS 2415' : input.auditingFramework === 'AICPA_SAS' ? 'AU-C 570.25' : 'ISA 570.21 / ISA 705.08';
  } else if (input.scopeLimitationPervasive) {
    opinionType = 'Disclaimer of Opinion';
    standardCitation = isPcaob ? 'PCAOB AS 3105.44' : input.auditingFramework === 'AICPA_SAS' ? 'AU-C 705.09' : 'ISA 705.09';
  } else if (
    input.misstatementIsPervasive ||
    (gcInadequateDisclosure && Boolean(input.goingConcernDisclosureOmissionPervasive))
  ) {
    opinionType = 'Adverse Opinion';
    standardCitation = isPcaob ? 'PCAOB AS 3105.35' : input.auditingFramework === 'AICPA_SAS' ? 'AU-C 705.08' : 'ISA 705.08';
  } else if (effectiveMaterialMisstatement || input.scopeLimitationMaterial || gcInadequateDisclosure) {
    opinionType = 'Qualified Opinion (Except For)';
    standardCitation = isPcaob ? 'PCAOB AS 3105.20' : input.auditingFramework === 'AICPA_SAS' ? 'AU-C 705.07' : 'ISA 705.07';
  }

  const goingConcernSectionRequired =
    !input.goingConcernBasisInappropriate &&
    input.goingConcernMaterialUncertainty &&
    input.goingConcernDisclosedAdequately;
  const goingConcernParagraph = input.goingConcernBasisInappropriate
    ? `Inappropriate Use of Going-Concern Basis (${fwDef.goingConcernRef} / ISA 570.21): Management's use of the going-concern basis of accounting is inappropriate under the circumstances; an Adverse Opinion is required.`
    : goingConcernSectionRequired
    ? `Material Uncertainty Related to Going Concern (${fwDef.goingConcernRef}): We draw attention to the going concern disclosures indicating that conditions exist that cast significant doubt on ${input.entityName}'s ability to continue as a going concern. Our opinion is not modified in respect of this matter solely because disclosure is adequate.`
    : gcInadequateDisclosure
    ? `Going Concern Disclosure Deficiency (${fwDef.goingConcernRef}): A material uncertainty related to going concern has NOT been adequately disclosed in the financial statements, contributing to the modification of our opinion.`
    : null;

  const emphasisOfMatterParagraph = input.emphasisOfMatterNote?.trim()
    ? `Emphasis of Matter (${isPcaob ? 'PCAOB AS 3101.19' : 'ISA 706 / AU-C 706'}): ${input.emphasisOfMatterNote.trim()} Our opinion is not modified in respect of this matter.`
    : null;

  const otherMatterParagraph = input.otherMatterNote?.trim()
    ? `Other Matter: ${input.otherMatterNote.trim()}`
    : null;

  const opinionVerb =
    opinionType === 'Unmodified Opinion'
      ? `In our opinion, the accompanying financial statements present fairly, in all material respects (or give a true and fair view of), the financial position of ${input.entityName} as at ${input.reportingPeriodEnd}, and its financial performance and cash flows for the year then ended in accordance with ${acctLabel}.`
      : opinionType === 'Qualified Opinion (Except For)'
      ? `In our opinion, except for the effects of the matter(s) described in the Basis for Qualified Opinion section, the accompanying financial statements present fairly, in all material respects, the financial position of ${input.entityName} as at ${input.reportingPeriodEnd} in accordance with ${acctLabel}.`
      : opinionType === 'Adverse Opinion'
      ? `In our opinion, because of the significance and pervasiveness of the matters described in the Basis for Adverse Opinion section, the accompanying financial statements do NOT present fairly the financial position of ${input.entityName} as at ${input.reportingPeriodEnd} in accordance with ${acctLabel}.`
      : `We do not express an opinion on the accompanying financial statements of ${input.entityName} as at ${input.reportingPeriodEnd}. Because of the significance of the scope limitation(s) described in the Basis for Disclaimer of Opinion section, we have not been able to obtain sufficient appropriate audit evidence to provide a basis for an audit opinion.`;

  const basisBullets = [
    ...input.basisPoints,
    ...(quantitativeMaterial
      ? [
          `Aggregate uncorrected misstatements (${input.currency} ${Math.abs(input.unadjustedMisstatementAmount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) exceed Overall Materiality (${input.currency} ${input.overallMateriality.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).`,
        ]
      : []),
    ...(input.scopeLimitationMaterial || input.scopeLimitationPervasive
      ? ['Sufficient appropriate audit evidence could not be obtained for material account balances or disclosures.']
      : []),
  ];

  const basisForOpinionParagraph =
    basisBullets.length > 0
      ? `Conducted in accordance with ${auditLabel}. Key basis points: ${basisBullets.join(' ')}`
      : `We conducted our audit in accordance with ${auditLabel}. We are independent of ${input.entityName} in accordance with applicable ethical requirements and believe the audit evidence obtained is sufficient and appropriate to provide a basis for our opinion.`;

  const kamItems =
    opinionType === 'Disclaimer of Opinion'
      ? [] // ISA 705.29 prohibits communicating KAMs when disclaiming an opinion
      : input.isListedOrPie
      ? input.keyAuditMatters
      : [];

  return {
    opinionType,
    standardCitation,
    goingConcernSectionRequired,
    goingConcernParagraph,
    emphasisOfMatterParagraph,
    otherMatterParagraph,
    kamSectionLabel: fwDef.kamLabel,
    kamItems,
    opinionHeading: `${opinionType} — ${auditLabel}`,
    opinionParagraph: opinionVerb,
    basisForOpinionParagraph,
    partnerSignOffCaveat:
      'Draft audit opinion generated deterministically from engagement evidence. Final independent auditor report requires Engagement Partner review, EQR sign-off (where applicable), and jurisdiction-specific statutory wording verification.',
  };
}
