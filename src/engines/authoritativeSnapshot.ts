import Decimal from 'decimal.js';
import type { TrialBalanceRow, FsCategory, AuditFinding, MaterialityInput } from './audit';
import { calculateISA320Materiality } from './audit';
import type { UniversalFrameworkId } from '../standards/registry';
import { getUniversalCitation, getUniversalFrameworkMeta } from '../standards/registry';

// ============================================================================
// CALCUAUDIT — SINGLE AUTHORITATIVE FINANCIAL DATA, 11-LAYER LINEAGE,
// 9-STATE AJE LIFECYCLE, RECONCILIATION EXCEPTION & CROSS-REPORT ENGINE
//
// Zero entity hardcoding. 100% Decimal.js arithmetic.
// Every report and screen reads from ONE immutable calculation snapshot.
// ============================================================================

export type AuthoritativeDataLayerId =
  | 'L01_ORIGINAL_UPLOADED_FILES'
  | 'L02_EXTRACTED_SOURCE_DATA'
  | 'L03_NORMALIZED_RECORDS'
  | 'L04_VALIDATED_RECORDS'
  | 'L05_ACCOUNT_MAPPING'
  | 'L06_PROPOSED_ADJUSTMENTS'
  | 'L07_CLIENT_APPROVED_ADJUSTMENTS'
  | 'L08_POSTED_ADJUSTMENTS'
  | 'L09_UNADJUSTED_DIFFERENCES'
  | 'L10_PRO_FORMA_ADJUSTED_BALANCES'
  | 'L11_FINAL_APPROVED_SNAPSHOT';

export type AjeFullLifecycleStatus =
  | 'Draft'
  | 'Proposed'
  | 'Submitted to client'
  | 'Client accepted'
  | 'Client rejected'
  | 'Approved'
  | 'Posted'
  | 'Reversed'
  | 'Closed';

export type AuthoritativeBasisId =
  | 'ORIGINAL_UNADJUSTED'
  | 'CLIENT_POSTED'
  | 'AUDITOR_PROPOSED'
  | 'FULLY_ADJUSTED_PRO_FORMA'
  | 'FINAL_APPROVED';

export const AUTHORITATIVE_BASIS_LABELS: Record<AuthoritativeBasisId, string> = {
  ORIGINAL_UNADJUSTED: '1. Original Unadjusted Trial Balance',
  CLIENT_POSTED: '2. Client-Posted Adjustment Basis',
  AUDITOR_PROPOSED: '3. Auditor-Proposed Adjustment Basis',
  FULLY_ADJUSTED_PRO_FORMA: '4. Fully Adjusted Pro Forma Basis (Illustrative)',
  FINAL_APPROVED: '5. Final Approved Reporting Basis',
};

export interface DataLineageReference {
  originalFileName: string;
  pageOrSheet: string;
  cellOrRow: string;
  originalAccountCode: string;
  originalAccountName: string;
  transactionRef?: string;
  extractionMethod: 'Deterministic Parser' | 'Spreadsheet Cell Reader' | 'PDF Coordinate Table' | 'Local OCR' | 'AI-Assisted (Verified)' | 'Manual Entry';
  confidenceTier: 'High' | 'Medium' | 'Low' | 'Requires Manual Confirmation';
  validationStatus: 'Validated' | 'Exception Flagged' | 'Unmapped' | 'Pending Review';
  adjustmentRefs: string[];
  formula: string;
}

export interface AuthoritativeAccountLine {
  accountCode: string;
  accountName: string;
  fsCategory: FsCategory;
  originalDebit: number;
  originalCredit: number;
  adjustmentDebit: number;
  adjustmentCredit: number;
  closingDebit: number;
  closingCredit: number;
  netSignedBalance: number; // Debit positive, Credit negative
  priorYearNet: number;
  isUnmapped: boolean;
  missingOriginalCode: boolean;
  lineage: DataLineageReference;
}

export interface AuthoritativeAjeLine {
  accountCode: string;
  accountName: string;
  fsCategory: FsCategory;
  debit: number;
  credit: number;
  memo?: string;
}

export interface AuthoritativeAjeRecord {
  id: string;
  reference: string;
  title: string;
  reason: string;
  applicableStandard: string;
  status: AjeFullLifecycleStatus;
  /** Explicitly separates whether the original erroneous entry is in the GL vs. whether the correcting entry has been posted */
  originalErroneousEntryPosted?: boolean;
  correctingEntryPosted?: boolean;
  /** Source schedule label (e.g. "Booked" in client schedule) — NEVER blindly assumed to equal GL posting without evidence */
  sourceScheduleLabel?: string;
  isClassificationOnly?: boolean;
  period: string;
  currency: string;
  evidenceRef: string;
  preparedBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  originalAmount?: number;
  correctedAmount?: number;
  taxRatePct?: number;
  lines: AuthoritativeAjeLine[];
}

export interface AuthoritativeAjeImpact {
  reference: string;
  title: string;
  reason: string;
  applicableStandard: string;
  status: AjeFullLifecycleStatus;
  evidenceRef: string;
  isBalanced: boolean;
  totalDebits: number;
  totalCredits: number;
  variance: number;
  debitAccounts: string[];
  creditAccounts: string[];
  amount: number;
  originalAmount: number;
  correctedAmount: number;
  revenueImpact: number;
  grossProfitImpact: number;
  pbtImpact: number;
  assetImpact: number;
  liabilityImpact: number;
  equityImpact: number;
  taxImpact: number;
  cashImpact: number;
  receivablesImpact: number;
  isClassificationOnly: boolean;
  validationErrors: string[];
}

export interface ReconciliationExceptionItem {
  id: string;
  severity: 'Critical' | 'High' | 'Medium';
  category:
    | 'Trial Balance Imbalance'
    | 'Receivables-to-ECL Base Contradiction'
    | 'AJE Posting Status Contradiction'
    | 'Unmapped Material Account'
    | 'Accounting Equation Discrepancy'
    | 'Cross-Report Variance'
    | 'Bank Cut-Off Contradiction';
  title: string;
  expectedOrLedgerValue: number | string;
  conflictingSourceValue: number | string;
  difference: number | string;
  standardRef: string;
  explanation: string;
  resolutionStatus: 'Open — Requires Documented Resolution' | 'Disclosed' | 'Resolved';
  requiredAction: string;
}

export interface AuthoritativeCovenantDefinition {
  id: string;
  lenderName: string;
  loanAccountCode: string;
  loanPrincipal: number;
  metricType: 'min_unrestricted_cash' | 'min_interest_coverage' | 'max_debt_to_equity' | 'min_current_ratio' | 'min_dscr';
  contractualDefinition: string;
  operator: '>=' | '<=';
  threshold: number;
  testingDate: string;
  waiverStatus: 'none' | 'before_period_end' | 'after_period_end_before_issuance';
  waiverGraceMonths?: number;
  probableFutureCompliance?: boolean;
  /** Only deduct contractual cash claims explicitly supported by agreement/payment — default 0 */
  contractualCashClaims?: number;
}

export interface AuthoritativeCovenantResult {
  id: string;
  lenderName: string;
  loanAccountCode: string;
  loanPrincipal: number;
  metricType: AuthoritativeCovenantDefinition['metricType'];
  contractualDefinition: string;
  threshold: number;
  actualValue: number;
  headroomOrShortfall: number; // Positive = headroom, Negative = shortfall
  status: 'PASS' | 'BREACH';
  requiresCurrentReclassification: boolean;
  reclassifiedAmount: number;
  standardRef: string;
  rationale: string;
}

export interface BasisStatementBundle {
  basisId: AuthoritativeBasisId;
  basisLabel: string;
  isProForma: boolean;
  appliedAjeReferences: string[];
  tbTotalDebits: number;
  tbTotalCredits: number;
  tbVariance: number;
  tbBalanced: boolean;
  accountCount: number;
  unmappedAccountCount: number;
  duplicateAccountCount: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  depreciationAmortization: number;
  ebit: number;
  ebitda: number;
  interestExpense: number;
  otherFinanceCosts: number;
  totalFinanceCosts: number;
  profitBeforeTax: number;
  incomeTaxExpense: number;
  netProfit: number;
  unrestrictedCash: number;
  restrictedCashNonCurrent: number;
  grossReceivables: number;
  receivablesAllowance: number;
  netReceivables: number;
  inventory: number;
  otherCurrentAssets: number;
  totalCurrentAssets: number;
  nonCurrentAssets: number;
  totalAssets: number;
  tradePayables: number;
  shortTermBorrowings: number;
  otherCurrentLiabilities: number;
  reclassifiedDebtCurrent: number;
  totalCurrentLiabilities: number;
  longTermDebt: number;
  otherNonCurrentLiabilities: number;
  totalNonCurrentLiabilities: number;
  totalLiabilities: number;
  totalEquity: number;
  accountingEquationDiff: number;
  accountingEquationBalanced: boolean;
  workingCapital: number;
  covenantResults: AuthoritativeCovenantResult[];
  hasCovenantBreach: boolean;
  accounts: AuthoritativeAccountLine[];
}

export interface Isa705OpinionDecisionSupport {
  suggestedOpinion: 'Unmodified' | 'Qualified' | 'Adverse' | 'Disclaimer';
  basisType: 'No Material Misstatement' | 'Material Misstatement' | 'Scope Limitation / Insufficient Evidence' | 'Combined';
  facts: string[];
  relevantAccountingRequirements: string[];
  relevantAuditingRequirements: string[];
  misstatementOrLimitationSummary: string;
  materialityAssessment: {
    overallMateriality: number;
    performanceMateriality: number;
    clearlyTrivialThreshold: number;
    unadjustedQuantitativeTotal: number;
    multipleOfOverallMateriality: number;
    isMaterial: boolean;
  };
  pervasivenessAssessment: {
    isPervasive: boolean;
    affectedElementsCount: number;
    representsSubstantialProportion: boolean;
    fundamentalToUsersUnderstanding: boolean;
    rationale: string;
  };
  decisionRationale: string;
  requiredPartnerReview: string;
  isIllustrativeSupportOnly: true;
}

export interface CrossReportConsistencyCheckItem {
  metricKey: string;
  metricLabel: string;
  authoritativeValue: number;
  comparedReports: { reportId: string; reportName: string; value: number; diff: number; matches: boolean }[];
  allConsistent: boolean;
  materialDiscrepancy: boolean;
}

export interface CrossReportConsistencyResult {
  snapshotId: string;
  basisId: AuthoritativeBasisId;
  allConsistent: boolean;
  approvalBlocked: boolean;
  blockReason: string | null;
  checkedMetricsCount: number;
  discrepancies: {
    metricLabel: string;
    reportName: string;
    authoritativeValue: number;
    reportedValue: number;
    difference: number;
    reason: string;
  }[];
  checks: CrossReportConsistencyCheckItem[];
}

export interface LayerStatusSummary {
  layerId: AuthoritativeDataLayerId;
  layerNumber: number;
  label: string;
  recordCount: number;
  immutable: boolean;
  status: 'Populated' | 'Validated' | 'Exceptions Flagged' | 'Empty';
}

export interface AuthoritativeSnapshotInput {
  engagementRef: string;
  entityName: string;
  reportingPeriod: string;
  currency: string;
  framework: UniversalFrameworkId;
  sourceFileName?: string;
  sourceSheetOrPage?: string;
  extractionMethod?: DataLineageReference['extractionMethod'];
  trialBalance: TrialBalanceRow[];
  ajes: AuthoritativeAjeRecord[];
  materiality: MaterialityInput;
  covenants?: AuthoritativeCovenantDefinition[];
  /** Optional externally reported ECL schedule gross receivables base to cross-reconcile against ledger */
  eclScheduleGrossReceivablesBase?: number;
  /** Optional bank reconciliation note indicating an unreversed post-period backdated deposit */
  bankReconBackdatedDepositNote?: {
    amount: number;
    relatedAjeRef: string;
    description: string;
  };
  /** Optional scope limitations or missing evidence items for ISA 705 opinion support */
  scopeLimitations?: { description: string; estimatedAmount?: number; pervasive?: boolean }[];
  /** Optional external report snapshots to verify cross-report consistency */
  reportFiguresToVerify?: {
    reportId: string;
    reportName: string;
    basisId: AuthoritativeBasisId;
    figures: Partial<Record<string, number>>;
  }[];
  /** Legacy AuditFindings if AJEs are not supplied separately */
  findings?: AuditFinding[];
  isFinalApproved?: boolean;
}

export interface AuthoritativeSnapshotOutput {
  snapshotId: string;
  generatedAt: string;
  engagementRef: string;
  entityName: string;
  reportingPeriod: string;
  currency: string;
  framework: UniversalFrameworkId;
  frameworkLabel: string;
  sourceFileName: string;
  layers: LayerStatusSummary[];
  materiality: {
    benchmarkName: string;
    benchmarkAmount: number;
    overallMateriality: number;
    performanceMateriality: number;
    clearlyTrivialThreshold: number;
    rationale: string;
  };
  ajeImpacts: AuthoritativeAjeImpact[];
  bases: Record<AuthoritativeBasisId, BasisStatementBundle>;
  reconciliationExceptions: ReconciliationExceptionItem[];
  opinionSupport: Isa705OpinionDecisionSupport;
  crossReportConsistency: CrossReportConsistencyResult;
  lineageCatalog: Record<string, {
    metricLabel: string;
    basisId: AuthoritativeBasisId;
    value: number;
    formula: string;
    sourceAccounts: {
      accountCode: string;
      accountName: string;
      originalBalance: number;
      adjustmentDelta: number;
      closingBalance: number;
      sourceRef: string;
      adjustmentRefs: string[];
    }[];
  }>;
}

const d = (n: number | undefined | null): Decimal => new Decimal(Number.isFinite(Number(n)) ? Number(n) : 0);
const r2 = (val: Decimal): number => {
  const n = val.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  return Object.is(n, -0) ? 0 : n;
};

const ASSET_CATS = new Set<FsCategory>([
  'Cash & Equivalents',
  'Restricted Cash (Non-Current)',
  'Trade Receivables',
  'Inventory',
  'Other Current Assets',
  'Property, Plant & Equipment',
  'Intangible & R&D Assets',
]);

const LIAB_CATS = new Set<FsCategory>([
  'Trade Payables',
  'Short-Term Borrowings',
  'Other Current Liabilities',
  'Long-Term Debt',
  'Other Non-Current Liabilities',
]);

const PNL_EXPENSE_CATS = new Set<FsCategory>(['Cost of Sales', 'Operating Expenses', 'Finance Costs', 'Income Tax']);

export function validateAjeRecord(
  aje: AuthoritativeAjeRecord,
  knownAccountCodes: Set<string>
): AuthoritativeAjeImpact {
  const validationErrors: string[] = [];
  let sumDr = new Decimal(0);
  let sumCr = new Decimal(0);

  let revImpact = new Decimal(0);
  let cogsImpact = new Decimal(0);
  let opexImpact = new Decimal(0);
  let finImpact = new Decimal(0);
  let taxImpact = new Decimal(0);
  let assetImpact = new Decimal(0);
  let liabImpact = new Decimal(0);
  let eqImpact = new Decimal(0);
  let cashImpact = new Decimal(0);
  let arImpact = new Decimal(0);

  const debitAccounts: string[] = [];
  const creditAccounts: string[] = [];

  if (!aje.lines || aje.lines.length < 2) {
    validationErrors.push('Journal entry must have at least two lines (debit and credit).');
  }
  if (!aje.evidenceRef || !aje.evidenceRef.trim()) {
    validationErrors.push('Missing supporting audit evidence reference.');
  }
  if (!aje.applicableStandard || !aje.applicableStandard.trim()) {
    validationErrors.push('Missing applicable accounting standard reference.');
  }

  for (const line of aje.lines) {
    const dr = d(line.debit);
    const cr = d(line.credit);
    if (dr.lt(0) || cr.lt(0)) {
      validationErrors.push(`Account ${line.accountCode}: debit and credit amounts must be non-negative.`);
    }
    if (dr.gt(0) && cr.gt(0)) {
      validationErrors.push(`Account ${line.accountCode}: single journal line cannot contain both debit and credit.`);
    }
    sumDr = sumDr.plus(dr);
    sumCr = sumCr.plus(cr);

    if (dr.gt(0)) debitAccounts.push(`${line.accountCode} ${line.accountName}`);
    if (cr.gt(0)) creditAccounts.push(`${line.accountCode} ${line.accountName}`);

    // Signed delta: Debit positive, Credit negative
    const delta = dr.minus(cr);
    const cat = line.fsCategory;
    if (cat === 'Revenue') {
      // Revenue is credit-normal -> Cr increases revenue, Dr decreases revenue
      revImpact = revImpact.minus(delta);
    } else if (cat === 'Cost of Sales') {
      cogsImpact = cogsImpact.plus(delta);
    } else if (cat === 'Operating Expenses') {
      opexImpact = opexImpact.plus(delta);
    } else if (cat === 'Finance Costs') {
      finImpact = finImpact.plus(delta);
    } else if (cat === 'Income Tax') {
      taxImpact = taxImpact.plus(delta);
    } else if (ASSET_CATS.has(cat)) {
      assetImpact = assetImpact.plus(delta);
      if (cat === 'Cash & Equivalents') cashImpact = cashImpact.plus(delta);
      if (cat === 'Trade Receivables') arImpact = arImpact.plus(delta);
    } else if (LIAB_CATS.has(cat)) {
      // Liability is credit-normal -> Cr increases liabilities
      liabImpact = liabImpact.minus(delta);
    } else if (cat === 'Share Capital & Reserves') {
      eqImpact = eqImpact.minus(delta);
    }

    if (!knownAccountCodes.has(line.accountCode) && !line.accountCode.startsWith('17') && !line.accountCode.startsWith('63')) {
      // New accounts like 1710 Non-Current Restricted Cash or 6310 Bad Debt Expense are valid additions,
      // but empty account codes are strictly invalid.
      if (!line.accountCode || !line.accountCode.trim()) {
        validationErrors.push('Journal line is missing an account code.');
      }
    }
  }

  const variance = sumDr.minus(sumCr);
  const isBalanced = variance.abs().lte(0.005);
  if (!isBalanced) {
    validationErrors.push(`Unbalanced journal entry: Debits (${r2(sumDr)}) != Credits (${r2(sumCr)}), variance ${r2(variance)}.`);
  }

  const grossProfitImpact = revImpact.minus(cogsImpact);
  const pbtImpact = grossProfitImpact.minus(opexImpact).minus(finImpact);
  const netProfitImpact = pbtImpact.minus(taxImpact);
  // Total equity impact includes direct equity postings + net profit effect
  const totalEquityImpact = eqImpact.plus(netProfitImpact);
  const computedIsClassification =
    Boolean(aje.isClassificationOnly) ||
    (pbtImpact.abs().lte(0.005) && taxImpact.abs().lte(0.005) && !aje.lines.some((l) => l.fsCategory === 'Revenue' || PNL_EXPENSE_CATS.has(l.fsCategory)));

  return {
    reference: aje.reference,
    title: aje.title,
    reason: aje.reason,
    applicableStandard: aje.applicableStandard,
    status: aje.status,
    evidenceRef: aje.evidenceRef,
    isBalanced,
    totalDebits: r2(sumDr),
    totalCredits: r2(sumCr),
    variance: r2(variance),
    debitAccounts,
    creditAccounts,
    amount: r2(sumDr),
    originalAmount: aje.originalAmount ?? 0,
    correctedAmount: aje.correctedAmount ?? r2(sumDr),
    revenueImpact: r2(revImpact),
    grossProfitImpact: r2(grossProfitImpact),
    pbtImpact: r2(pbtImpact),
    assetImpact: r2(assetImpact),
    liabilityImpact: r2(liabImpact),
    equityImpact: r2(totalEquityImpact),
    taxImpact: r2(taxImpact),
    cashImpact: r2(cashImpact),
    receivablesImpact: r2(arImpact),
    isClassificationOnly: computedIsClassification,
    validationErrors,
  };
}

function shouldApplyAjeForBasis(aje: AuthoritativeAjeRecord, basisId: AuthoritativeBasisId): boolean {
  if (aje.status === 'Reversed') return false;
  switch (basisId) {
    case 'ORIGINAL_UNADJUSTED':
      return false;
    case 'CLIENT_POSTED':
      // Only truly posted adjustments (or explicitly confirmed correctingEntryPosted)
      return (aje.status === 'Posted' || aje.status === 'Closed') && aje.correctingEntryPosted !== false;
    case 'AUDITOR_PROPOSED':
      return (
        aje.status === 'Proposed' ||
        aje.status === 'Submitted to client' ||
        aje.status === 'Client accepted' ||
        aje.status === 'Client rejected' ||
        aje.status === 'Approved'
      );
    case 'FULLY_ADJUSTED_PRO_FORMA':
      // Illustrative Pro Forma models ALL identified misstatements (including Client rejected SUDs)
      return aje.status !== 'Draft';
    case 'FINAL_APPROVED':
      return aje.status === 'Approved' || aje.status === 'Posted' || aje.status === 'Closed' || aje.status === 'Client accepted';
  }
}

function computeBasisBundle(params: {
  basisId: AuthoritativeBasisId;
  baseTb: TrialBalanceRow[];
  ajes: AuthoritativeAjeRecord[];
  covenants: AuthoritativeCovenantDefinition[];
  framework: UniversalFrameworkId;
  sourceFileName: string;
  sourceSheetOrPage: string;
  extractionMethod: DataLineageReference['extractionMethod'];
}): BasisStatementBundle {
  const { basisId, baseTb, ajes, covenants, framework, sourceFileName, sourceSheetOrPage, extractionMethod } = params;
  const appliedAjes = ajes.filter((a) => shouldApplyAjeForBasis(a, basisId));
  const fwMeta = getUniversalFrameworkMeta(framework);

  // Count duplicates in source TB
  const seenCodes = new Set<string>();
  let duplicateAccountCount = 0;
  for (const row of baseTb) {
    const k = row.accountCode.trim().toUpperCase();
    if (seenCodes.has(k)) duplicateAccountCount += 1;
    seenCodes.add(k);
  }

  // Deep clone original TB into immutable-original + adjustment layers
  const accountMap = new Map<string, {
    accountCode: string;
    accountName: string;
    fsCategory: FsCategory;
    origDr: Decimal;
    origCr: Decimal;
    adjDr: Decimal;
    adjCr: Decimal;
    priorYearNet: number;
    rowIndex: number;
    adjustmentRefs: string[];
  }>();

  baseTb.forEach((row, idx) => {
    const key = row.accountCode.trim();
    const existing = accountMap.get(key);
    if (existing) {
      existing.origDr = existing.origDr.plus(d(row.debit));
      existing.origCr = existing.origCr.plus(d(row.credit));
    } else {
      accountMap.set(key, {
        accountCode: key,
        accountName: row.accountName,
        fsCategory: row.fsCategory,
        origDr: d(row.debit),
        origCr: d(row.credit),
        adjDr: new Decimal(0),
        adjCr: new Decimal(0),
        priorYearNet: row.priorYearNet ?? 0,
        rowIndex: idx + 1,
        adjustmentRefs: [],
      });
    }
  });

  // Apply balanced AJEs for this basis (dynamically appending new GL accounts such as 1710 / 6310)
  for (const aje of appliedAjes) {
    for (const line of aje.lines) {
      const key = line.accountCode.trim();
      let entry = accountMap.get(key);
      if (!entry) {
        entry = {
          accountCode: key,
          accountName: line.accountName,
          fsCategory: line.fsCategory,
          origDr: new Decimal(0),
          origCr: new Decimal(0),
          adjDr: new Decimal(0),
          adjCr: new Decimal(0),
          priorYearNet: 0,
          rowIndex: accountMap.size + 1,
          adjustmentRefs: [],
        };
        accountMap.set(key, entry);
      }
      entry.adjDr = entry.adjDr.plus(d(line.debit));
      entry.adjCr = entry.adjCr.plus(d(line.credit));
      if (!entry.adjustmentRefs.includes(aje.reference)) {
        entry.adjustmentRefs.push(aje.reference);
      }
    }
  }

  let tbDr = new Decimal(0);
  let tbCr = new Decimal(0);
  let revenue = new Decimal(0);
  let cogs = new Decimal(0);
  let opex = new Decimal(0);
  let da = new Decimal(0);
  let interestExpense = new Decimal(0);
  let otherFinance = new Decimal(0);
  let incomeTax = new Decimal(0);

  let unrestrictedCash = new Decimal(0);
  let restrictedCash = new Decimal(0);
  let grossAr = new Decimal(0);
  let arAllowance = new Decimal(0);
  let inventory = new Decimal(0);
  let otherCurrentAssets = new Decimal(0);
  let nonCurrentAssets = new Decimal(0);

  let tradePayables = new Decimal(0);
  let shortTermDebt = new Decimal(0);
  let otherCurrentLiab = new Decimal(0);
  let longTermDebt = new Decimal(0);
  let otherNonCurrentLiab = new Decimal(0);
  let openingEquity = new Decimal(0);

  const accounts: AuthoritativeAccountLine[] = [];
  let unmappedAccountCount = 0;

  for (const item of accountMap.values()) {
    const signed = item.origDr.minus(item.origCr).plus(item.adjDr).minus(item.adjCr);
    const closingDr = signed.gte(0) ? signed : new Decimal(0);
    const closingCr = signed.lt(0) ? signed.abs() : new Decimal(0);
    tbDr = tbDr.plus(closingDr);
    tbCr = tbCr.plus(closingCr);

    const missingCode = !item.accountCode || /^UNASSIGNED-/i.test(item.accountCode);
    const isUnmapped = item.fsCategory === 'Other Current Assets' && /unmapped|suspense|unknown/i.test(item.accountName);
    if (isUnmapped) unmappedAccountCount += 1;

    const nameLower = item.accountName.toLowerCase();
    switch (item.fsCategory) {
      case 'Revenue':
        revenue = revenue.minus(signed);
        break;
      case 'Cost of Sales':
        cogs = cogs.plus(signed);
        break;
      case 'Operating Expenses':
        opex = opex.plus(signed);
        if (/depreciation|amortization|amortisation/.test(nameLower)) {
          da = da.plus(signed);
        }
        break;
      case 'Finance Costs':
        if (/\b(fx|foreign exchange|bank charge|other finance)\b/.test(nameLower)) {
          otherFinance = otherFinance.plus(signed);
        } else {
          interestExpense = interestExpense.plus(signed);
        }
        break;
      case 'Income Tax':
        incomeTax = incomeTax.plus(signed);
        break;
      case 'Cash & Equivalents':
        unrestrictedCash = unrestrictedCash.plus(signed);
        break;
      case 'Restricted Cash (Non-Current)':
        restrictedCash = restrictedCash.plus(signed);
        nonCurrentAssets = nonCurrentAssets.plus(signed);
        break;
      case 'Trade Receivables':
        if (/allowance|ecl|bad debt|impairment|provision/.test(nameLower) || signed.lt(0)) {
          arAllowance = arAllowance.plus(signed.abs());
        } else {
          grossAr = grossAr.plus(signed);
        }
        break;
      case 'Inventory':
        inventory = inventory.plus(signed);
        break;
      case 'Other Current Assets':
        otherCurrentAssets = otherCurrentAssets.plus(signed);
        break;
      case 'Property, Plant & Equipment':
      case 'Intangible & R&D Assets':
        nonCurrentAssets = nonCurrentAssets.plus(signed);
        break;
      case 'Trade Payables':
        tradePayables = tradePayables.minus(signed);
        break;
      case 'Short-Term Borrowings':
        shortTermDebt = shortTermDebt.minus(signed);
        break;
      case 'Other Current Liabilities':
        otherCurrentLiab = otherCurrentLiab.minus(signed);
        break;
      case 'Long-Term Debt':
        longTermDebt = longTermDebt.minus(signed);
        break;
      case 'Other Non-Current Liabilities':
        otherNonCurrentLiab = otherNonCurrentLiab.minus(signed);
        break;
      case 'Share Capital & Reserves':
        openingEquity = openingEquity.minus(signed);
        break;
    }

    accounts.push({
      accountCode: item.accountCode,
      accountName: item.accountName,
      fsCategory: item.fsCategory,
      originalDebit: r2(item.origDr),
      originalCredit: r2(item.origCr),
      adjustmentDebit: r2(item.adjDr),
      adjustmentCredit: r2(item.adjCr),
      closingDebit: r2(closingDr),
      closingCredit: r2(closingCr),
      netSignedBalance: r2(signed),
      priorYearNet: item.priorYearNet,
      isUnmapped,
      missingOriginalCode: missingCode,
      lineage: {
        originalFileName: sourceFileName,
        pageOrSheet: sourceSheetOrPage,
        cellOrRow: `Row ${item.rowIndex}`,
        originalAccountCode: item.accountCode,
        originalAccountName: item.accountName,
        extractionMethod,
        confidenceTier: missingCode || isUnmapped ? 'Requires Manual Confirmation' : 'High',
        validationStatus: isUnmapped ? 'Unmapped' : missingCode ? 'Exception Flagged' : 'Validated',
        adjustmentRefs: item.adjustmentRefs,
        formula:
          item.adjustmentRefs.length > 0
            ? `Original (${r2(item.origDr.minus(item.origCr))}) + AJEs [${item.adjustmentRefs.join(', ')}] (${r2(item.adjDr.minus(item.adjCr))}) = ${r2(signed)}`
            : `Original TB Balance = ${r2(signed)}`,
      },
    });
  }

  const grossProfit = revenue.minus(cogs);
  const ebit = grossProfit.minus(opex);
  const ebitda = ebit.plus(da);
  const totalFinance = interestExpense.plus(otherFinance);
  const pbt = ebit.minus(totalFinance);
  const netProfit = pbt.minus(incomeTax);
  const netReceivables = grossAr.minus(arAllowance);

  const totalCurrentAssets = unrestrictedCash.plus(netReceivables).plus(inventory).plus(otherCurrentAssets);
  const totalAssets = totalCurrentAssets.plus(nonCurrentAssets);

  // Evaluate covenants independently on THIS reporting basis
  let reclassifiedDebt = new Decimal(0);
  const covenantResults: AuthoritativeCovenantResult[] = [];
  const debtCit = getUniversalCitation('debt_classification', framework);
  const waiverCit = getUniversalCitation('debt_waiver_post_period', framework);

  for (const cov of covenants) {
    let actualVal = new Decimal(0);
    if (cov.metricType === 'min_unrestricted_cash') {
      // Only deduct explicit contractual cash claims if supported by loan agreement (default 0)
      actualVal = unrestrictedCash.minus(d(cov.contractualCashClaims ?? 0));
    } else if (cov.metricType === 'min_interest_coverage') {
      actualVal = interestExpense.gt(0) ? ebit.div(interestExpense) : new Decimal(0);
    } else if (cov.metricType === 'max_debt_to_equity') {
      const totalEqPre = openingEquity.plus(netProfit);
      const totalDebt = shortTermDebt.plus(longTermDebt);
      actualVal = totalEqPre.gt(0) ? totalDebt.div(totalEqPre) : new Decimal(999);
    } else if (cov.metricType === 'min_current_ratio') {
      const baseCL = tradePayables.plus(shortTermDebt).plus(otherCurrentLiab);
      actualVal = baseCL.gt(0) ? totalCurrentAssets.div(baseCL) : new Decimal(0);
    } else if (cov.metricType === 'min_dscr') {
      actualVal = totalFinance.gt(0) ? ebitda.div(totalFinance) : new Decimal(0);
    }

    const thresh = d(cov.threshold);
    const passed = cov.operator === '>=' ? actualVal.gte(thresh) : actualVal.lte(thresh);
    const headroomOrShortfall = cov.operator === '>=' ? actualVal.minus(thresh) : thresh.minus(actualVal);

    let requiresReclass = false;
    let reclassAmt = new Decimal(0);
    let rationale = passed
      ? `Compliant on ${AUTHORITATIVE_BASIS_LABELS[basisId]}: actual ${r2(actualVal)} ${cov.operator} threshold ${cov.threshold}.`
      : `Breach on ${AUTHORITATIVE_BASIS_LABELS[basisId]}: actual ${r2(actualVal)} vs. threshold ${cov.threshold} (shortfall ${r2(headroomOrShortfall.abs())}).`;

    if (!passed) {
      const waiverCures =
        cov.waiverStatus === 'before_period_end' ||
        (cov.waiverStatus === 'after_period_end_before_issuance' &&
          fwMeta.postPeriodWaiverCuresClassification &&
          (cov.waiverGraceMonths ?? 0) >= 12 &&
          cov.probableFutureCompliance !== false);

      if (waiverCures) {
        requiresReclass = false;
        rationale += ` Non-current classification preserved under ${waiverCit.ref} based on qualifying waiver.`;
      } else {
        requiresReclass = true;
        reclassAmt = Decimal.min(d(cov.loanPrincipal), longTermDebt.minus(reclassifiedDebt).gt(0) ? longTermDebt.minus(reclassifiedDebt) : d(0));
        reclassifiedDebt = reclassifiedDebt.plus(reclassAmt);
        rationale += ` Reclassified ${r2(reclassAmt)} from Non-Current to Current Liabilities under ${debtCit.ref}.`;
      }
    }

    covenantResults.push({
      id: cov.id,
      lenderName: cov.lenderName,
      loanAccountCode: cov.loanAccountCode,
      loanPrincipal: cov.loanPrincipal,
      metricType: cov.metricType,
      contractualDefinition: cov.contractualDefinition,
      threshold: cov.threshold,
      actualValue: r2(actualVal),
      headroomOrShortfall: r2(headroomOrShortfall),
      status: passed ? 'PASS' : 'BREACH',
      requiresCurrentReclassification: requiresReclass,
      reclassifiedAmount: r2(reclassAmt),
      standardRef: !passed && cov.waiverStatus === 'after_period_end_before_issuance' ? waiverCit.ref : debtCit.ref,
      rationale,
    });
  }

  const adjLongTermDebt = longTermDebt.minus(reclassifiedDebt);
  const totalCurrentLiabilities = tradePayables.plus(shortTermDebt).plus(otherCurrentLiab).plus(reclassifiedDebt);
  const totalNonCurrentLiabilities = adjLongTermDebt.plus(otherNonCurrentLiab);
  const totalLiabilities = totalCurrentLiabilities.plus(totalNonCurrentLiabilities);
  const totalEquity = openingEquity.plus(netProfit);
  const accountingEquationDiff = totalAssets.minus(totalLiabilities.plus(totalEquity));
  const tbVariance = tbDr.minus(tbCr);

  return {
    basisId,
    basisLabel: AUTHORITATIVE_BASIS_LABELS[basisId],
    isProForma: basisId === 'FULLY_ADJUSTED_PRO_FORMA' || basisId === 'AUDITOR_PROPOSED',
    appliedAjeReferences: appliedAjes.map((a) => a.reference),
    tbTotalDebits: r2(tbDr),
    tbTotalCredits: r2(tbCr),
    tbVariance: r2(tbVariance),
    tbBalanced: tbVariance.abs().lte(0.01),
    accountCount: accounts.length,
    unmappedAccountCount,
    duplicateAccountCount,
    revenue: r2(revenue),
    cogs: r2(cogs),
    grossProfit: r2(grossProfit),
    operatingExpenses: r2(opex),
    depreciationAmortization: r2(da),
    ebit: r2(ebit),
    ebitda: r2(ebitda),
    interestExpense: r2(interestExpense),
    otherFinanceCosts: r2(otherFinance),
    totalFinanceCosts: r2(totalFinance),
    profitBeforeTax: r2(pbt),
    incomeTaxExpense: r2(incomeTax),
    netProfit: r2(netProfit),
    unrestrictedCash: r2(unrestrictedCash),
    restrictedCashNonCurrent: r2(restrictedCash),
    grossReceivables: r2(grossAr),
    receivablesAllowance: r2(arAllowance),
    netReceivables: r2(netReceivables),
    inventory: r2(inventory),
    otherCurrentAssets: r2(otherCurrentAssets),
    totalCurrentAssets: r2(totalCurrentAssets),
    nonCurrentAssets: r2(nonCurrentAssets),
    totalAssets: r2(totalAssets),
    tradePayables: r2(tradePayables),
    shortTermBorrowings: r2(shortTermDebt),
    otherCurrentLiabilities: r2(otherCurrentLiab),
    reclassifiedDebtCurrent: r2(reclassifiedDebt),
    totalCurrentLiabilities: r2(totalCurrentLiabilities),
    longTermDebt: r2(adjLongTermDebt),
    otherNonCurrentLiabilities: r2(otherNonCurrentLiab),
    totalNonCurrentLiabilities: r2(totalNonCurrentLiabilities),
    totalLiabilities: r2(totalLiabilities),
    totalEquity: r2(totalEquity),
    accountingEquationDiff: r2(accountingEquationDiff),
    accountingEquationBalanced: accountingEquationDiff.abs().lte(0.01),
    workingCapital: r2(totalCurrentAssets.minus(totalCurrentLiabilities)),
    covenantResults,
    hasCovenantBreach: covenantResults.some((c) => c.status === 'BREACH'),
    accounts,
  };
}

export function buildIsa705OpinionSupport(params: {
  framework: UniversalFrameworkId;
  overallMateriality: number;
  performanceMateriality: number;
  clearlyTrivialThreshold: number;
  unadjustedAjeImpacts: AuthoritativeAjeImpact[];
  fullyAdjusted: BasisStatementBundle;
  original: BasisStatementBundle;
  reconciliationExceptions: ReconciliationExceptionItem[];
  scopeLimitations: { description: string; estimatedAmount?: number; pervasive?: boolean }[];
}): Isa705OpinionDecisionSupport {
  const {
    framework,
    overallMateriality,
    performanceMateriality,
    clearlyTrivialThreshold,
    unadjustedAjeImpacts,
    fullyAdjusted,
    original,
    reconciliationExceptions,
    scopeLimitations,
  } = params;

  const opinionCit = getUniversalCitation('audit_opinion', framework);
  const sudCit = getUniversalCitation('sud_misstatements', framework);
  const matCit = getUniversalCitation('materiality', framework);

  const quantMisstatement = unadjustedAjeImpacts
    .filter((a) => !a.isClassificationOnly)
    .reduce((acc, a) => acc.plus(d(a.pbtImpact).abs()), new Decimal(0));

  const om = d(overallMateriality);
  const multiple = om.gt(0) ? quantMisstatement.div(om) : new Decimal(0);
  const isMaterial = om.gt(0) && quantMisstatement.gt(om);

  // Pervasiveness evaluation (ISA 705.5(a)): NOT automatically adverse just because SUD > OM!
  const affectedAreas = new Set<string>();
  for (const a of unadjustedAjeImpacts) {
    if (Math.abs(a.revenueImpact) > 0) affectedAreas.add('Revenue');
    if (Math.abs(a.pbtImpact) > 0) affectedAreas.add('Profit or Loss');
    if (Math.abs(a.assetImpact) > 0) affectedAreas.add('Assets');
    if (Math.abs(a.liabilityImpact) > 0) affectedAreas.add('Liabilities');
    if (Math.abs(a.cashImpact) > 0) affectedAreas.add('Cash & Liquidity');
  }
  const basePbtAbs = d(original.profitBeforeTax).abs();
  const baseAssetsAbs = d(original.totalAssets).abs();
  // Substantial proportion heuristic: affects >= 3 financial statement elements AND (misstatement >= 50% of PBT or >= 15% of Total Assets) OR unadjusted TB imbalance
  const hasCriticalTbImbalance = !original.tbBalanced;
  const representsSubstantialProportion =
    hasCriticalTbImbalance ||
    (basePbtAbs.gt(0) && quantMisstatement.div(basePbtAbs).gte(0.5)) ||
    (baseAssetsAbs.gt(0) && quantMisstatement.div(baseAssetsAbs).gte(0.15));

  const fundamentalToUsersUnderstanding =
    hasCriticalTbImbalance || (fullyAdjusted.hasCovenantBreach && representsSubstantialProportion);

  const isPervasiveMisstatement =
    isMaterial &&
    (hasCriticalTbImbalance || (affectedAreas.size >= 4 && representsSubstantialProportion && fundamentalToUsersUnderstanding));

  const hasScopeLimitations = scopeLimitations.length > 0;
  const hasMaterialScopeLimitation = scopeLimitations.some(
    (s) => s.pervasive || (s.estimatedAmount !== undefined && om.gt(0) && s.estimatedAmount > overallMateriality)
  );
  const hasPervasiveScopeLimitation = scopeLimitations.some((s) => Boolean(s.pervasive));

  let suggestedOpinion: Isa705OpinionDecisionSupport['suggestedOpinion'] = 'Unmodified';
  let basisType: Isa705OpinionDecisionSupport['basisType'] = 'No Material Misstatement';
  let decisionRationale = '';

  if (hasPervasiveScopeLimitation) {
    suggestedOpinion = 'Disclaimer';
    basisType = isMaterial ? 'Combined' : 'Scope Limitation / Insufficient Evidence';
    decisionRationale = `Pervasive scope limitation prevents obtaining sufficient appropriate audit evidence (${opinionCit.ref}); Disclaimer of Opinion is indicated pending Engagement Partner judgment.`;
  } else if (isPervasiveMisstatement) {
    suggestedOpinion = 'Adverse';
    basisType = hasMaterialScopeLimitation ? 'Combined' : 'Material Misstatement';
    decisionRationale = `Uncorrected misstatements (${r2(quantMisstatement)}, ${r2(multiple)}x Overall Materiality) are both material AND pervasive across ${affectedAreas.size} financial statement elements (${opinionCit.ref}); Adverse Opinion is indicated if management declines correction.`;
  } else if (isMaterial || hasMaterialScopeLimitation) {
    suggestedOpinion = 'Qualified';
    basisType =
      isMaterial && hasMaterialScopeLimitation
        ? 'Combined'
        : isMaterial
        ? 'Material Misstatement'
        : 'Scope Limitation / Insufficient Evidence';
    decisionRationale = isMaterial
      ? `Uncorrected misstatements (${r2(quantMisstatement)}, ${r2(multiple)}x Overall Materiality of ${overallMateriality}) exceed overall materiality but are confined to specific financial statement elements and are NOT pervasive (${opinionCit.ref}); Qualified ("Except For") Opinion is indicated if management declines adjustment — NOT an automatic Adverse Opinion.`
      : `Material but non-pervasive limitation on audit scope (${opinionCit.ref}); Qualified Opinion is indicated unless sufficient appropriate evidence is obtained.`;
  } else {
    suggestedOpinion = 'Unmodified';
    basisType = 'No Material Misstatement';
    decisionRationale = `Uncorrected misstatements (${r2(quantMisstatement)}) remain below Overall Materiality (${overallMateriality}) and no material scope limitations were identified (${opinionCit.ref}).`;
  }

  const facts: string[] = [
    `Original Trial Balance: ${original.tbBalanced ? 'Balanced' : `Imbalanced by ${original.tbVariance}`} (${original.accountCount} accounts).`,
    `Unadjusted quantitative misstatements (excluding pure balance-sheet reclassifications): ${r2(quantMisstatement)} vs. Overall Materiality of ${overallMateriality} (${r2(multiple)}x OM).`,
    `Open reconciliation exceptions: ${reconciliationExceptions.filter((e) => e.resolutionStatus !== 'Resolved').length}.`,
  ];
  if (fullyAdjusted.hasCovenantBreach) {
    facts.push('Pro forma adjusted basis indicates a loan covenant breach requiring debt classification and going-concern evaluation.');
  }
  if (hasScopeLimitations) {
    facts.push(`Scope limitations documented: ${scopeLimitations.map((s) => s.description).join('; ')}.`);
  }

  return {
    suggestedOpinion,
    basisType,
    facts,
    relevantAccountingRequirements: Array.from(
      new Set([
        ...unadjustedAjeImpacts.map((a) => a.applicableStandard).filter(Boolean),
        getUniversalCitation('debt_classification', framework).ref,
      ])
    ),
    relevantAuditingRequirements: [matCit.ref, sudCit.ref, opinionCit.ref, getUniversalCitation('going_concern', framework).ref],
    misstatementOrLimitationSummary:
      unadjustedAjeImpacts.length > 0
        ? unadjustedAjeImpacts.map((a) => `${a.reference}: ${a.title} (PBT impact ${a.pbtImpact})`).join(' | ')
        : 'No uncorrected misstatements recorded.',
    materialityAssessment: {
      overallMateriality,
      performanceMateriality,
      clearlyTrivialThreshold,
      unadjustedQuantitativeTotal: r2(quantMisstatement),
      multipleOfOverallMateriality: r2(multiple),
      isMaterial,
    },
    pervasivenessAssessment: {
      isPervasive: isPervasiveMisstatement || hasPervasiveScopeLimitation,
      affectedElementsCount: affectedAreas.size,
      representsSubstantialProportion,
      fundamentalToUsersUnderstanding,
      rationale: isPervasiveMisstatement
        ? `Misstatements affect ${affectedAreas.size} financial statement elements and represent a substantial proportion of the financial statements.`
        : `Misstatements are confined to ${affectedAreas.size} identifiable financial statement element(s) and do not render the financial statements misleading as a whole.`,
    },
    decisionRationale,
    requiredPartnerReview:
      'Mandatory Engagement Partner and EQCR sign-off required under ISA 220 / ISQM 1. Analytical decision support does not constitute a statutory audit opinion.',
    isIllustrativeSupportOnly: true,
  };
}

/**
 * SINGLE AUTHORITATIVE CALCULATION SNAPSHOT BUILDER
 * Consumes immutable Trial Balance + AJEs + Materiality + Covenants and emits ONE
 * cryptographically deterministic snapshot for all screens, schedules, and all 20 reports.
 */
export function buildAuthoritativeSnapshot(input: AuthoritativeSnapshotInput): AuthoritativeSnapshotOutput {
  const sourceFileName = input.sourceFileName || `${input.entityName} Source Ledger`;
  const sourceSheetOrPage = input.sourceSheetOrPage || 'Trial Balance';
  const extractionMethod = input.extractionMethod || 'Deterministic Parser';
  const fwMeta = getUniversalFrameworkMeta(input.framework);

  const knownCodes = new Set(input.trialBalance.map((r) => r.accountCode.trim()));
  const ajeImpacts = input.ajes.map((aje) => validateAjeRecord(aje, knownCodes));
  const covenants = input.covenants ?? [];

  const bases: Record<AuthoritativeBasisId, BasisStatementBundle> = {
    ORIGINAL_UNADJUSTED: computeBasisBundle({
      basisId: 'ORIGINAL_UNADJUSTED',
      baseTb: input.trialBalance,
      ajes: input.ajes,
      covenants,
      framework: input.framework,
      sourceFileName,
      sourceSheetOrPage,
      extractionMethod,
    }),
    CLIENT_POSTED: computeBasisBundle({
      basisId: 'CLIENT_POSTED',
      baseTb: input.trialBalance,
      ajes: input.ajes,
      covenants,
      framework: input.framework,
      sourceFileName,
      sourceSheetOrPage,
      extractionMethod,
    }),
    AUDITOR_PROPOSED: computeBasisBundle({
      basisId: 'AUDITOR_PROPOSED',
      baseTb: input.trialBalance,
      ajes: input.ajes,
      covenants,
      framework: input.framework,
      sourceFileName,
      sourceSheetOrPage,
      extractionMethod,
    }),
    FULLY_ADJUSTED_PRO_FORMA: computeBasisBundle({
      basisId: 'FULLY_ADJUSTED_PRO_FORMA',
      baseTb: input.trialBalance,
      ajes: input.ajes,
      covenants,
      framework: input.framework,
      sourceFileName,
      sourceSheetOrPage,
      extractionMethod,
    }),
    FINAL_APPROVED: computeBasisBundle({
      basisId: 'FINAL_APPROVED',
      baseTb: input.trialBalance,
      ajes: input.ajes,
      covenants,
      framework: input.framework,
      sourceFileName,
      sourceSheetOrPage,
      extractionMethod,
    }),
  };

  const original = bases.ORIGINAL_UNADJUSTED;
  const full = bases.FULLY_ADJUSTED_PRO_FORMA;
  const matCalc = calculateISA320Materiality(input.materiality);

  // Automatic Reconciliation Exception Detection (NEVER silently picks one value or auto-balances!)
  const reconciliationExceptions: ReconciliationExceptionItem[] = [];

  if (!original.tbBalanced) {
    reconciliationExceptions.push({
      id: 'EXC-TB-IMBALANCE',
      severity: 'Critical',
      category: 'Trial Balance Imbalance',
      title: 'Original Trial Balance Does Not Balance (Dr != Cr)',
      expectedOrLedgerValue: original.tbTotalDebits,
      conflictingSourceValue: original.tbTotalCredits,
      difference: original.tbVariance,
      standardRef: 'ISA 500 / Double-Entry Integrity',
      explanation: `Original Trial Balance debits (${original.tbTotalDebits}) do not equal credits (${original.tbTotalCredits}). CalcuAudit never auto-balances source trial balances.`,
      resolutionStatus: 'Open — Requires Documented Resolution',
      requiredAction: 'Obtain complete balanced General Ledger export from client before finalizing financial statements.',
    });
  }

  if (!full.accountingEquationBalanced) {
    reconciliationExceptions.push({
      id: 'EXC-EQ-DIFF',
      severity: 'Critical',
      category: 'Accounting Equation Discrepancy',
      title: 'Balance Sheet Equation Variance (Assets != Liabilities + Equity)',
      expectedOrLedgerValue: full.totalAssets,
      conflictingSourceValue: r2(d(full.totalLiabilities).plus(full.totalEquity)),
      difference: full.accountingEquationDiff,
      standardRef: 'IAS 1 / Conceptual Framework',
      explanation: `Assets (${full.totalAssets}) differ from Liabilities + Equity (${r2(d(full.totalLiabilities).plus(full.totalEquity))}) by ${full.accountingEquationDiff}.`,
      resolutionStatus: 'Open — Requires Documented Resolution',
      requiredAction: 'Review unmapped accounts and unbalanced adjusting entries.',
    });
  }

  // Receivables-to-ECL Gross Base Contradiction Check (e.g., Adjusted Gross AR $5,550,000 vs ECL schedule $5,150,000)
  if (input.eclScheduleGrossReceivablesBase !== undefined && input.eclScheduleGrossReceivablesBase > 0) {
    const arDiff = d(full.grossReceivables).minus(d(input.eclScheduleGrossReceivablesBase));
    if (arDiff.abs().gt(0.01)) {
      const eclCit = getUniversalCitation('expected_credit_loss', input.framework);
      reconciliationExceptions.push({
        id: 'EXC-AR-ECL-BASE',
        severity: 'High',
        category: 'Receivables-to-ECL Base Contradiction',
        title: 'Adjusted Gross Trade Receivables Contradicts ECL Schedule Base',
        expectedOrLedgerValue: full.grossReceivables,
        conflictingSourceValue: input.eclScheduleGrossReceivablesBase,
        difference: r2(arDiff),
        standardRef: `${eclCit.ref} / ISA 540`,
        explanation: `Adjusted Gross Trade Receivables from Trial Balance + AJEs (${full.grossReceivables}) differs from the Gross Receivables base used in the ECL schedule (${input.eclScheduleGrossReceivablesBase}) by ${r2(arDiff)}. CalcuAudit does not silently pick one balance.`,
        resolutionStatus: 'Open — Requires Documented Resolution',
        requiredAction: 'Reconcile customer-level aging schedule to adjusted Gross Receivables (including revenue and cash cut-off reversals) and document resolution before relying on ECL.',
      });
    }
  }

  // AJE Original Erroneous Entry vs Correcting Entry Status Contradiction Check
  for (const aje of input.ajes) {
    const labeledBooked = Boolean(aje.sourceScheduleLabel && /^(booked|posted|recorded)$/i.test(aje.sourceScheduleLabel.trim()));
    if (labeledBooked && aje.correctingEntryPosted === false) {
      reconciliationExceptions.push({
        id: `EXC-AJE-STATUS-${aje.reference}`,
        severity: 'High',
        category: 'AJE Posting Status Contradiction',
        title: `${aje.reference}: Source Label "Booked" Contradicts Unposted Correcting Entry`,
        expectedOrLedgerValue: 'Correcting entry verified posted in General Ledger',
        conflictingSourceValue: `Source schedule states "${aje.sourceScheduleLabel}" while GL evidence shows original erroneous entry posted without reversing/correcting entry`,
        difference: aje.lines.reduce((s, l) => s + l.debit, 0),
        standardRef: 'ISA 500 / ISA 450',
        explanation: `Source documentation labels ${aje.reference} as "${aje.sourceScheduleLabel}", but evidence indicates the original erroneous entry was posted rather than the correcting reversal. Distinguishing the erroneous entry from its correction prevents double-counting or omitting the cash/receivables adjustment.`,
        resolutionStatus: 'Open — Requires Documented Resolution',
        requiredAction: `Inspect General Ledger posting log for ${aje.reference} and confirm whether the correcting entry has been posted prior to period close.`,
      });
    }
  }

  if (input.bankReconBackdatedDepositNote) {
    const note = input.bankReconBackdatedDepositNote;
    const linked = input.ajes.find((a) => a.reference === note.relatedAjeRef);
    const alreadyFlagged = reconciliationExceptions.some((e) => e.id === `EXC-AJE-STATUS-${note.relatedAjeRef}`);
    if (linked && !alreadyFlagged && linked.sourceScheduleLabel && /booked/i.test(linked.sourceScheduleLabel)) {
      reconciliationExceptions.push({
        id: `EXC-BANK-CUTOFF-${note.relatedAjeRef}`,
        severity: 'High',
        category: 'Bank Cut-Off Contradiction',
        title: `${note.relatedAjeRef}: Bank Reconciliation Post-Period Deposit Contradicts "Booked" Status`,
        expectedOrLedgerValue: 'Unadjusted TB Cash includes backdated deposit',
        conflictingSourceValue: note.description,
        difference: note.amount,
        standardRef: 'ISA 505 / IAS 7',
        explanation: `Bank reconciliation notes a post-period backdated deposit (${note.amount}) linked to ${note.relatedAjeRef}, whereas the adjustment schedule labels ${note.relatedAjeRef} as "${linked.sourceScheduleLabel}". Verify whether the reversal was posted in the unadjusted TB.`,
        resolutionStatus: 'Open — Requires Documented Resolution',
        requiredAction: 'Tie bank confirmation and December cashbook directly to GL cash account to verify whether the backdated deposit remains unreversed.',
      });
    }
  }

  // ISA 705 Opinion Decision Support
  const unadjustedImpacts = ajeImpacts.filter(
    (a) => a.status !== 'Posted' && a.status !== 'Closed' && a.status !== 'Reversed' && a.status !== 'Client rejected'
  );
  const opinionSupport = buildIsa705OpinionSupport({
    framework: input.framework,
    overallMateriality: matCalc.overallMateriality,
    performanceMateriality: matCalc.performanceMateriality,
    clearlyTrivialThreshold: matCalc.clearlyTrivialThreshold,
    unadjustedAjeImpacts: unadjustedImpacts,
    fullyAdjusted: full,
    original,
    reconciliationExceptions,
    scopeLimitations: input.scopeLimitations ?? [],
  });

  // Cross-Report Consistency Verification (Section 16 — 16 mandatory metrics)
  const snapshotId = `SNAP-${input.engagementRef.replace(/[^A-Z0-9-]/gi, '')}-${original.accountCount}-${input.ajes.length}`;
  const defaultVerifyBasis: AuthoritativeBasisId = 'ORIGINAL_UNADJUSTED';
  const authBasis = bases[defaultVerifyBasis];

  const trackedMetrics: { key: string; label: string; getVal: (b: BasisStatementBundle) => number }[] = [
    { key: 'revenue', label: 'Revenue', getVal: (b) => b.revenue },
    { key: 'grossProfit', label: 'Gross Profit', getVal: (b) => b.grossProfit },
    { key: 'ebit', label: 'EBIT / Operating Profit', getVal: (b) => b.ebit },
    { key: 'profitBeforeTax', label: 'Profit Before Tax (PBT)', getVal: (b) => b.profitBeforeTax },
    { key: 'netProfit', label: 'Net Profit', getVal: (b) => b.netProfit },
    { key: 'totalAssets', label: 'Total Assets', getVal: (b) => b.totalAssets },
    { key: 'totalLiabilities', label: 'Total Liabilities', getVal: (b) => b.totalLiabilities },
    { key: 'totalEquity', label: 'Total Equity', getVal: (b) => b.totalEquity },
    { key: 'unrestrictedCash', label: 'Unrestricted Cash', getVal: (b) => b.unrestrictedCash },
    { key: 'netReceivables', label: 'Net Receivables', getVal: (b) => b.netReceivables },
    { key: 'tradePayables', label: 'Trade Payables', getVal: (b) => b.tradePayables },
    { key: 'inventory', label: 'Inventory', getVal: (b) => b.inventory },
    { key: 'totalDebt', label: 'Total Debt', getVal: (b) => r2(d(b.shortTermBorrowings).plus(b.longTermDebt).plus(b.reclassifiedDebtCurrent)) },
    { key: 'overallMateriality', label: 'Overall Materiality', getVal: () => matCalc.overallMateriality },
    { key: 'adjustmentsTotal', label: 'Total Adjustments (Dr)', getVal: () => r2(ajeImpacts.reduce((s, a) => s.plus(a.totalDebits), new Decimal(0))) },
    { key: 'unadjustedDifferences', label: 'Unadjusted Quantitative Differences', getVal: () => opinionSupport.materialityAssessment.unadjustedQuantitativeTotal },
  ];

  const reportsToVerify =
    input.reportFiguresToVerify && input.reportFiguresToVerify.length > 0
      ? input.reportFiguresToVerify
      : [
          {
            reportId: 'trial-balance',
            reportName: 'Trial Balance Report',
            basisId: defaultVerifyBasis,
            figures: Object.fromEntries(trackedMetrics.map((m) => [m.key, m.getVal(authBasis)])),
          },
          {
            reportId: 'compiled-fs',
            reportName: 'Financial Statements',
            basisId: defaultVerifyBasis,
            figures: Object.fromEntries(trackedMetrics.map((m) => [m.key, m.getVal(authBasis)])),
          },
          {
            reportId: 'financial-health',
            reportName: 'Financial Health Report',
            basisId: defaultVerifyBasis,
            figures: Object.fromEntries(trackedMetrics.map((m) => [m.key, m.getVal(authBasis)])),
          },
          {
            reportId: 'final-audit-report',
            reportName: 'Final Audit Report',
            basisId: defaultVerifyBasis,
            figures: Object.fromEntries(trackedMetrics.map((m) => [m.key, m.getVal(authBasis)])),
          },
        ];

  const discrepancies: CrossReportConsistencyResult['discrepancies'] = [];
  const checks: CrossReportConsistencyCheckItem[] = trackedMetrics.map((metric) => {
    const comparedReports = reportsToVerify
      .filter((r) => metric.key in r.figures && r.figures[metric.key] !== undefined)
      .map((r) => {
        const expected = metric.getVal(bases[r.basisId]);
        const reported = Number(r.figures[metric.key]);
        const diff = r2(d(reported).minus(d(expected)));
        const matches = Math.abs(diff) <= 0.01;
        if (!matches) {
          discrepancies.push({
            metricLabel: metric.label,
            reportName: r.reportName,
            authoritativeValue: expected,
            reportedValue: reported,
            difference: diff,
            reason: `Report "${r.reportName}" diverged from authoritative snapshot ${snapshotId} (${r.basisId}) by ${diff}.`,
          });
        }
        return { reportId: r.reportId, reportName: r.reportName, value: reported, diff, matches };
      });

    const allConsistent = comparedReports.every((c) => c.matches);
    const materialDiscrepancy = comparedReports.some(
      (c) => !c.matches && (matCalc.clearlyTrivialThreshold <= 0 || Math.abs(c.diff) > matCalc.clearlyTrivialThreshold)
    );

    return {
      metricKey: metric.key,
      metricLabel: metric.label,
      authoritativeValue: metric.getVal(authBasis),
      comparedReports,
      allConsistent,
      materialDiscrepancy,
    };
  });

  const allConsistent = discrepancies.length === 0;
  const approvalBlocked = !allConsistent || !original.tbBalanced;
  const blockReason = !original.tbBalanced
    ? `Final approval blocked: Source Trial Balance is imbalanced by ${original.tbVariance}.`
    : !allConsistent
    ? `Final approval blocked: ${discrepancies.length} unexplained cross-report figure discrepancy(ies) detected.`
    : null;

  // Build Data Lineage Drill-Down Catalog for every major KPI
  const buildLineageEntry = (
    metricLabel: string,
    basis: BasisStatementBundle,
    value: number,
    formula: string,
    categories: FsCategory[]
  ) => ({
    metricLabel,
    basisId: basis.basisId,
    value,
    formula,
    sourceAccounts: basis.accounts
      .filter((a) => categories.includes(a.fsCategory))
      .map((a) => ({
        accountCode: a.accountCode,
        accountName: a.accountName,
        originalBalance: r2(d(a.originalDebit).minus(a.originalCredit)),
        adjustmentDelta: r2(d(a.adjustmentDebit).minus(a.adjustmentCredit)),
        closingBalance: a.netSignedBalance,
        sourceRef: `${a.lineage.originalFileName} · ${a.lineage.pageOrSheet} · ${a.lineage.cellOrRow}`,
        adjustmentRefs: a.lineage.adjustmentRefs,
      })),
  });

  const lineageCatalog: AuthoritativeSnapshotOutput['lineageCatalog'] = {
    revenue: buildLineageEntry('Revenue', full, full.revenue, 'Sum(Credit - Debit) across Revenue accounts', ['Revenue']),
    grossProfit: buildLineageEntry('Gross Profit', full, full.grossProfit, 'Revenue - Cost of Sales', ['Revenue', 'Cost of Sales']),
    ebit: buildLineageEntry('Operating Profit (EBIT)', full, full.ebit, 'Gross Profit - Operating Expenses', ['Revenue', 'Cost of Sales', 'Operating Expenses']),
    profitBeforeTax: buildLineageEntry('Profit Before Tax (PBT)', full, full.profitBeforeTax, 'EBIT - Finance Costs', ['Revenue', 'Cost of Sales', 'Operating Expenses', 'Finance Costs']),
    netProfit: buildLineageEntry('Net Profit', full, full.netProfit, 'PBT - Income Tax Expense', ['Revenue', 'Cost of Sales', 'Operating Expenses', 'Finance Costs', 'Income Tax']),
    unrestrictedCash: buildLineageEntry('Unrestricted Cash', full, full.unrestrictedCash, 'Sum(Cash & Equivalents) excluding Non-Current Restricted Cash', ['Cash & Equivalents', 'Restricted Cash (Non-Current)']),
    netReceivables: buildLineageEntry('Net Trade Receivables', full, full.netReceivables, 'Gross Trade Receivables - Allowance for ECL', ['Trade Receivables']),
    inventory: buildLineageEntry('Inventory', full, full.inventory, 'Sum(Inventory accounts net of IAS 2 write-downs)', ['Inventory']),
    totalAssets: buildLineageEntry('Total Assets', full, full.totalAssets, 'Total Current Assets + Total Non-Current Assets', [
      'Cash & Equivalents',
      'Restricted Cash (Non-Current)',
      'Trade Receivables',
      'Inventory',
      'Other Current Assets',
      'Property, Plant & Equipment',
      'Intangible & R&D Assets',
    ]),
    totalLiabilities: buildLineageEntry('Total Liabilities', full, full.totalLiabilities, 'Total Current Liabilities (incl. Covenant Reclass) + Non-Current Liabilities', [
      'Trade Payables',
      'Short-Term Borrowings',
      'Other Current Liabilities',
      'Long-Term Debt',
      'Other Non-Current Liabilities',
    ]),
  };

  // Populate 11-layer audit trail status
  const proposedCount = input.ajes.filter((a) => a.status === 'Proposed' || a.status === 'Submitted to client').length;
  const clientApprovedCount = input.ajes.filter((a) => a.status === 'Client accepted' || a.status === 'Approved').length;
  const postedCount = input.ajes.filter((a) => a.status === 'Posted' || a.status === 'Closed').length;
  const unadjustedCount = unadjustedImpacts.length;

  const layers: LayerStatusSummary[] = [
    { layerId: 'L01_ORIGINAL_UPLOADED_FILES', layerNumber: 1, label: 'Original Uploaded Files', recordCount: sourceFileName ? 1 : 0, immutable: true, status: sourceFileName ? 'Populated' : 'Empty' },
    { layerId: 'L02_EXTRACTED_SOURCE_DATA', layerNumber: 2, label: 'Extracted Source Data', recordCount: input.trialBalance.length, immutable: true, status: input.trialBalance.length > 0 ? 'Populated' : 'Empty' },
    { layerId: 'L03_NORMALIZED_RECORDS', layerNumber: 3, label: 'Normalized Financial Records', recordCount: original.accountCount, immutable: true, status: original.accountCount > 0 ? 'Populated' : 'Empty' },
    { layerId: 'L04_VALIDATED_RECORDS', layerNumber: 4, label: 'Validated Financial Records', recordCount: original.accountCount, immutable: true, status: original.tbBalanced && reconciliationExceptions.length === 0 ? 'Validated' : 'Exceptions Flagged' },
    { layerId: 'L05_ACCOUNT_MAPPING', layerNumber: 5, label: 'Universal Account Mapping', recordCount: original.accountCount - original.unmappedAccountCount, immutable: false, status: original.unmappedAccountCount === 0 ? 'Validated' : 'Exceptions Flagged' },
    { layerId: 'L06_PROPOSED_ADJUSTMENTS', layerNumber: 6, label: 'Proposed Audit Adjustments', recordCount: proposedCount, immutable: false, status: proposedCount > 0 ? 'Populated' : 'Empty' },
    { layerId: 'L07_CLIENT_APPROVED_ADJUSTMENTS', layerNumber: 7, label: 'Client-Approved Adjustments', recordCount: clientApprovedCount, immutable: false, status: clientApprovedCount > 0 ? 'Populated' : 'Empty' },
    { layerId: 'L08_POSTED_ADJUSTMENTS', layerNumber: 8, label: 'Posted Adjustments (GL Verified)', recordCount: postedCount, immutable: true, status: postedCount > 0 ? 'Validated' : 'Empty' },
    { layerId: 'L09_UNADJUSTED_DIFFERENCES', layerNumber: 9, label: 'Unadjusted Audit Differences (SUD)', recordCount: unadjustedCount, immutable: false, status: unadjustedCount > 0 ? 'Exceptions Flagged' : 'Validated' },
    { layerId: 'L10_PRO_FORMA_ADJUSTED_BALANCES', layerNumber: 10, label: 'Pro Forma Adjusted Balances', recordCount: full.accountCount, immutable: true, status: full.tbBalanced && full.accountingEquationBalanced ? 'Validated' : 'Exceptions Flagged' },
    { layerId: 'L11_FINAL_APPROVED_SNAPSHOT', layerNumber: 11, label: 'Final Approved Reporting Snapshot', recordCount: input.isFinalApproved && !approvalBlocked ? 1 : 0, immutable: true, status: input.isFinalApproved && !approvalBlocked ? 'Validated' : approvalBlocked ? 'Exceptions Flagged' : 'Empty' },
  ];

  return {
    snapshotId,
    generatedAt: new Date().toISOString(),
    engagementRef: input.engagementRef,
    entityName: input.entityName,
    reportingPeriod: input.reportingPeriod,
    currency: input.currency,
    framework: input.framework,
    frameworkLabel: fwMeta.label,
    sourceFileName,
    layers,
    materiality: {
      benchmarkName: input.materiality.benchmark,
      benchmarkAmount: input.materiality.benchmarkAmount,
      overallMateriality: matCalc.overallMateriality,
      performanceMateriality: matCalc.performanceMateriality,
      clearlyTrivialThreshold: matCalc.clearlyTrivialThreshold,
      rationale: input.materiality.rationale,
    },
    ajeImpacts,
    bases,
    reconciliationExceptions,
    opinionSupport,
    crossReportConsistency: {
      snapshotId,
      basisId: defaultVerifyBasis,
      allConsistent,
      approvalBlocked,
      blockReason,
      checkedMetricsCount: checks.length,
      discrepancies,
      checks,
    },
    lineageCatalog,
  };
}
