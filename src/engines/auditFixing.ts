import Decimal from 'decimal.js';
import {
  compileFinancialStatements,
  evaluateCompletionGate,
  validateTrialBalance,
  type AuditAdjustmentLine,
  type AuditClient,
  type AuditEngagement,
  type AuditFinding,
  type AuditOpinionStatus,
  type CompiledFinancialStatements,
  type CovenantBreachNote,
  type MaterialityResult,
  type TrialBalanceRow,
  type WorkingPaper,
} from './audit';
import { formatMoney } from './currency';
import type { UnifiedReportPayload } from './exportEngine';
import {
  validateBeforeExport,
  type ExportSanityGateResult,
} from './exportSanityGate';

// ============================================================================
// FINAL FIXING & FIXED FILE STUDIO ENGINE (DETERMINISTIC DOUBLE-ENTRY ENGINE)
// Applies individual or bulk audit fixes (AJEs, Reclassifications, Cutoff
// Reversals, Provision Updates, Disclosure Notes) to produce a clean Fixed TB,
// Before vs. After Financial Impact, and downloadable Fixed Audit Output.
// ============================================================================

export interface FixQueueItem {
  findingId: string;
  ajeCode: string;
  title: string;
  standardRef: string;
  riskClassification: 'High' | 'Medium' | 'Low';
  fixCategory: NonNullable<AuditFinding['fixCategory']>;
  proposedFixSummary: string;
  financialImpact: number;
  isApplied: boolean;
  hasJournalEntry: boolean;
  hasExplicitLines?: boolean;
  adjustmentLines: AuditAdjustmentLine[];
  totalDebit: number;
  totalCredit: number;
  isDoubleEntryBalanced: boolean;
}

export interface FixedTrialBalanceRow {
  accountCode: string;
  accountName: string;
  fsCategory: TrialBalanceRow['fsCategory'];
  origDebit: number;
  origCredit: number;
  adjDebit: number;
  adjCredit: number;
  finalDebit: number;
  finalCredit: number;
  isAddedAccount: boolean;
  appliedAjeCodes: string[];
}

export interface AppliedAJE {
  ajeCode: string;
  findingId: string;
  title: string;
  standardRef: string;
  fixCategory: NonNullable<AuditFinding['fixCategory']>;
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
  lines: AuditAdjustmentLine[];
}

export interface AuditSnapshotMetrics {
  tbTotalDebits: number;
  tbTotalCredits: number;
  tbDifference: number;
  tbBalanced: boolean;
  totalRevenue: number;
  grossProfit: number;
  operatingProfit: number;
  profitBeforeTax: number;
  netProfit: number;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  bookedAdjustmentsCount: number;
  bookedAdjustmentsAmount: number;
  remainingUnadjustedCount: number;
  remainingUnadjustedAmount: number;
  exceedsPerformanceMateriality: boolean;
  exceedsOverallMateriality: boolean;
  opinionStatus: AuditOpinionStatus;
}

export interface FinalFixingStudioResult {
  fixQueue: FixQueueItem[];
  appliedAJEs: AppliedAJE[];
  unbalancedAjeErrors: string[];
  fixedTrialBalance: FixedTrialBalanceRow[];
  fixedTrialBalanceAsRows: TrialBalanceRow[];
  beforeFs: CompiledFinancialStatements;
  afterFs: CompiledFinancialStatements;
  beforeMetrics: AuditSnapshotMetrics;
  afterMetrics: AuditSnapshotMetrics;
  appliedDisclosureNotes: { findingId: string; standardRef: string; title: string; note: string }[];
  fixedCsvHeaders: string[];
  fixedCsvRows: (string | number)[][];
  fixedJsonOutput: Record<string, unknown>;
  sanityGate: ExportSanityGateResult;
}

function synthesizeAdjustmentLinesForFinding(
  finding: AuditFinding,
  originalTrialBalance: TrialBalanceRow[]
): AuditAdjustmentLine[] {
  if (finding.adjustmentLines && finding.adjustmentLines.length > 0) {
    return finding.adjustmentLines;
  }
  const text = `${finding.title} ${finding.proposedAdjustment} ${finding.rootCause}`.toLowerCase();
  let amt = new Decimal(Math.abs(finding.financialImpact || 0)).toDecimalPlaces(2).toNumber();

  // For IAS 1.74 debt covenant reclassification, NEVER emit $0.00 placeholder — resolve Long-Term Debt balance from TB
  if (amt <= 0 && /covenant|ias\s*1\.74|reclass.*debt|event\s*of\s*default/.test(text)) {
    amt = originalTrialBalance
      .filter((r) => r.fsCategory === 'Long-Term Debt')
      .reduce((s, r) => s.plus(r.credit).minus(r.debit), new Decimal(0))
      .abs()
      .toDecimalPlaces(2)
      .toNumber();
  }
  if (amt <= 0) return [];

  if (/stale\s*(check|cheque)|unpresented\s*>?\s*180/.test(text)) {
    return [
      { accountCode: '1010', accountName: 'Cash & Equivalents', fsCategory: 'Cash & Equivalents', debit: amt, credit: 0 },
      { accountCode: '2110', accountName: 'Accrued Liabilities', fsCategory: 'Other Current Liabilities', debit: 0, credit: amt },
    ];
  }
  if (/window[- ]?dress|deposit\s*in\s*transit|cash\s*cutoff/.test(text)) {
    return [
      { accountCode: '1110', accountName: 'Trade Receivables', fsCategory: 'Trade Receivables', debit: amt, credit: 0 },
      { accountCode: '1010', accountName: 'Cash & Equivalents', fsCategory: 'Cash & Equivalents', debit: 0, credit: amt },
    ];
  }
  if (/restricted\s*cash|litigation\s*hold|non[- ]?current\s*escrow|escrow\s*collateral/.test(text) && !/payroll|tax\s*escrow/.test(text)) {
    return [
      { accountCode: '1710', accountName: 'Non-Current Restricted Cash', fsCategory: 'Restricted Cash (Non-Current)', debit: amt, credit: 0 },
      { accountCode: '1010', accountName: 'Cash & Equivalents', fsCategory: 'Cash & Equivalents', debit: 0, credit: amt },
    ];
  }
  if (/receivable|ecl|credit loss|bad debt|allowance/.test(text)) {
    return [
      { accountCode: '6310', accountName: 'Bad Debt / Credit Loss Expense (IFRS 9)', fsCategory: 'Operating Expenses', debit: amt, credit: 0 },
      { accountCode: '1120', accountName: 'Allowance for Expected Credit Losses', fsCategory: 'Trade Receivables', debit: 0, credit: amt },
    ];
  }
  if (/inventory|nrv|shrinkage|wip|stock/.test(text)) {
    return [
      { accountCode: '5010', accountName: 'Cost of Sales — IAS 2 Inventory Adjustment', fsCategory: 'Cost of Sales', debit: amt, credit: 0 },
      { accountCode: '1210', accountName: 'Inventory', fsCategory: 'Inventory', debit: 0, credit: amt },
    ];
  }
  if (/r&d|research|intangible|ias 38/.test(text)) {
    return [
      { accountCode: '6010', accountName: 'Research & Development Expense (IAS 38)', fsCategory: 'Operating Expenses', debit: amt, credit: 0 },
      { accountCode: '1610', accountName: 'Capitalized R&D / Intangible Assets', fsCategory: 'Intangible & R&D Assets', debit: 0, credit: amt },
    ];
  }
  if (/repair|maintenance|capitali[sz]ed\s*repair/.test(text)) {
    return [
      { accountCode: '6210', accountName: 'Repairs & Maintenance Expense', fsCategory: 'Operating Expenses', debit: amt, credit: 0 },
      { accountCode: '1510', accountName: 'Property, Plant & Equipment', fsCategory: 'Property, Plant & Equipment', debit: 0, credit: amt },
    ];
  }
  if (/depreciation|fixed asset|ppe|ias 16/.test(text)) {
    return [
      { accountCode: '6250', accountName: 'Depreciation Expense', fsCategory: 'Operating Expenses', debit: amt, credit: 0 },
      { accountCode: '1590', accountName: 'Accumulated Depreciation', fsCategory: 'Property, Plant & Equipment', debit: 0, credit: amt },
    ];
  }
  if (/covenant|ias\s*1\.74|reclass.*debt|event\s*of\s*default/.test(text)) {
    return [
      { accountCode: '2510', accountName: 'Long-Term Debt (Term Loan)', fsCategory: 'Long-Term Debt', debit: amt, credit: 0 },
      { accountCode: '2410', accountName: 'Current Portion of Long-Term Debt (Default)', fsCategory: 'Short-Term Borrowings', debit: 0, credit: amt },
    ];
  }
  if (/revenue|sales|cutoff|deferred/.test(text)) {
    return [
      { accountCode: '4010', accountName: 'Revenue', fsCategory: 'Revenue', debit: amt, credit: 0 },
      { accountCode: '2150', accountName: 'Deferred Revenue / Contract Liability', fsCategory: 'Other Current Liabilities', debit: 0, credit: amt },
    ];
  }
  if (/payable|unrecorded liab|accrued|supplier/.test(text)) {
    return [
      { accountCode: '6200', accountName: 'Operating Expenses (Accrued Cutoff)', fsCategory: 'Operating Expenses', debit: amt, credit: 0 },
      { accountCode: '2010', accountName: 'Trade Payables & Accruals', fsCategory: 'Trade Payables', debit: 0, credit: amt },
    ];
  }

  return [
    { accountCode: '6390', accountName: 'Audit Adjustment Expense', fsCategory: 'Operating Expenses', debit: amt, credit: 0 },
    { accountCode: '2110', accountName: 'Accrued Liabilities', fsCategory: 'Other Current Liabilities', debit: 0, credit: amt },
  ];
}

export function buildFinalFixingStudio(params: {
  client?: AuditClient;
  engagement?: AuditEngagement;
  sourceFileName?: string;
  originalTrialBalance: TrialBalanceRow[];
  findings: AuditFinding[];
  workingPapers: WorkingPaper[];
  appliedFixIds: string[];
  materialityResult: MaterialityResult;
  covenantBreaches: CovenantBreachNote[];
}): FinalFixingStudioResult {
  const appliedSet = new Set(params.appliedFixIds);

  // 1. Build Fix Queue Items with Strict Balanced Double-Entry Validation
  const fixQueue: FixQueueItem[] = params.findings.map((f, idx) => {
    const ajeCode = /^AJE-\d+/i.test(f.id) ? f.id.toUpperCase() : `AJE-${String(idx + 1).padStart(2, '0')}`;
    const hasExplicitLines = Boolean(f.adjustmentLines && f.adjustmentLines.length > 0);
    const lines = synthesizeAdjustmentLinesForFinding(f, params.originalTrialBalance);
    const totalDebit = lines.reduce((s, l) => s.plus(l.debit || 0), new Decimal(0)).toDecimalPlaces(2).toNumber();
    const totalCredit = lines.reduce((s, l) => s.plus(l.credit || 0), new Decimal(0)).toDecimalPlaces(2).toNumber();
    const isApplied = appliedSet.has(f.id) || f.status === 'Adjusted' || f.status === 'Adjusted / Resolved';
    const hasBalancedLegs =
      lines.length >= 2 &&
      totalDebit > 0 &&
      totalCredit > 0 &&
      Math.abs(totalDebit - totalCredit) <= 0.01;

    return {
      findingId: f.id,
      ajeCode,
      title: f.title,
      standardRef: f.standardRef || 'ISA / IFRS',
      riskClassification: f.riskClassification,
      fixCategory: f.fixCategory || (lines.length === 0 ? 'Disclosure & Covenant' : 'Journal Adjustment'),
      proposedFixSummary: f.proposedFixSummary || f.proposedAdjustment,
      financialImpact: Math.abs(f.financialImpact || 0),
      isApplied,
      hasJournalEntry: lines.length > 0,
      hasExplicitLines,
      adjustmentLines: lines,
      totalDebit,
      totalCredit,
      isDoubleEntryBalanced: lines.length === 0 ? true : hasBalancedLegs,
    };
  });

  // 2. Apply Selected Fixes to Trial Balance (match by code or fsCategory/name, or add adjustment account)
  const workingMap = new Map<string, FixedTrialBalanceRow>();
  const orderedKeys: string[] = [];

  for (const row of params.originalTrialBalance) {
    const key = row.accountCode;
    orderedKeys.push(key);
    workingMap.set(key, {
      accountCode: row.accountCode,
      accountName: row.accountName,
      fsCategory: row.fsCategory,
      origDebit: new Decimal(row.debit || 0).toDecimalPlaces(2).toNumber(),
      origCredit: new Decimal(row.credit || 0).toDecimalPlaces(2).toNumber(),
      adjDebit: 0,
      adjCredit: 0,
      finalDebit: new Decimal(row.debit || 0).toDecimalPlaces(2).toNumber(),
      finalCredit: new Decimal(row.credit || 0).toDecimalPlaces(2).toNumber(),
      isAddedAccount: false,
      appliedAjeCodes: [],
    });
  }

  const findTargetKey = (line: AuditAdjustmentLine, hasExplicitLines: boolean): string | null => {
    const trimmedCode = (line.accountCode || '').trim();
    // 1. Exact account code match
    if (trimmedCode && workingMap.has(trimmedCode)) return trimmedCode;
    // 2. Exact account name match (case-insensitive)
    const lowerName = (line.accountName || '').trim().toLowerCase();
    for (const [k, row] of workingMap.entries()) {
      if (row.accountName.trim().toLowerCase() === lowerName) return k;
    }
    // 3. Explicit AJE posting to a new GL account code not in the original TB (e.g. 1710 Non-Current Restricted Cash):
    // ALWAYS dynamically append a new Fixed TB row — NEVER fall back to an unrelated existing account (e.g. 1610 Intangibles).
    if (hasExplicitLines && /^[1-9]\d{2,5}$/.test(trimmedCode)) {
      return null;
    }
    // 4. Matching category for synthesized fallback lines on core control accounts
    // (never merge restricted, non-current, allowance, suspense, deferred, or IAS 1.74 current-debt-in-default accounts into unrelated accounts)
    const isSpecializedNewAccount = /restricted|non[- ]?current|allowance|suspense|deferred|write-?down|credit loss expense|r&d expense|current portion|default|ias\s*1\.74/i.test(
      `${line.accountName} ${line.fsCategory}`
    );
    if (!isSpecializedNewAccount) {
      for (const [k, row] of workingMap.entries()) {
        if (row.fsCategory === line.fsCategory && !/allowance|accumulated|restricted|deferred/i.test(row.accountName)) {
          return k;
        }
      }
    }
    return null;
  };

  const appliedAJEs: AppliedAJE[] = [];
  const unbalancedAjeErrors: string[] = [];
  const appliedDisclosureNotes: { findingId: string; standardRef: string; title: string; note: string }[] = [];

  for (const item of fixQueue) {
    if (!item.isApplied) continue;

    if (item.fixCategory === 'Disclosure & Covenant' || item.adjustmentLines.length === 0) {
      appliedDisclosureNotes.push({
        findingId: item.findingId,
        standardRef: item.standardRef,
        title: item.title,
        note: item.proposedFixSummary,
      });
    }

    if (item.adjustmentLines.length > 0) {
      // Strictly block single-legged or unbalanced AJEs from corrupting the Fixed Trial Balance
      if (!item.isDoubleEntryBalanced) {
        unbalancedAjeErrors.push(
          `${item.ajeCode} (${item.title}) blocked from posting: Debits (${item.totalDebit.toLocaleString()}) != Credits (${item.totalCredit.toLocaleString()}). Double-entry balance is required.`
        );
        continue;
      }

      appliedAJEs.push({
        ajeCode: item.ajeCode,
        findingId: item.findingId,
        title: item.title,
        standardRef: item.standardRef,
        fixCategory: item.fixCategory,
        totalDebit: item.totalDebit,
        totalCredit: item.totalCredit,
        isBalanced: item.isDoubleEntryBalanced,
        lines: item.adjustmentLines,
      });

      for (const line of item.adjustmentLines) {
        const matchedKey = findTargetKey(line, Boolean(item.hasExplicitLines));
        if (matchedKey) {
          const target = workingMap.get(matchedKey)!;
          target.adjDebit = new Decimal(target.adjDebit).plus(line.debit || 0).toDecimalPlaces(2).toNumber();
          target.adjCredit = new Decimal(target.adjCredit).plus(line.credit || 0).toDecimalPlaces(2).toNumber();
          if (!target.appliedAjeCodes.includes(item.ajeCode)) {
            target.appliedAjeCodes.push(item.ajeCode);
          }
        } else {
          const newKey = workingMap.has(line.accountCode) ? `${line.accountCode}-ADJ` : line.accountCode;
          orderedKeys.push(newKey);
          workingMap.set(newKey, {
            accountCode: newKey,
            accountName: line.accountName,
            fsCategory: line.fsCategory,
            origDebit: 0,
            origCredit: 0,
            adjDebit: new Decimal(line.debit || 0).toDecimalPlaces(2).toNumber(),
            adjCredit: new Decimal(line.credit || 0).toDecimalPlaces(2).toNumber(),
            finalDebit: 0,
            finalCredit: 0,
            isAddedAccount: true,
            appliedAjeCodes: [item.ajeCode],
          });
        }
      }
    }
  }

  // Finalize net debit / credit per fixed row cleanly
  const fixedTrialBalance: FixedTrialBalanceRow[] = orderedKeys.map((k) => {
    const r = workingMap.get(k)!;
    const net = new Decimal(r.origDebit)
      .minus(r.origCredit)
      .plus(r.adjDebit)
      .minus(r.adjCredit)
      .toDecimalPlaces(2);
    return {
      ...r,
      finalDebit: net.gt(0) ? net.toNumber() : 0,
      finalCredit: net.lt(0) ? net.abs().toNumber() : 0,
    };
  });

  const fixedTrialBalanceAsRows: TrialBalanceRow[] = fixedTrialBalance.map((r) => {
    const orig = params.originalTrialBalance.find((o) => o.accountCode === r.accountCode);
    return {
      accountCode: r.accountCode,
      accountName: r.accountName,
      fsCategory: r.fsCategory,
      debit: r.finalDebit,
      credit: r.finalCredit,
      priorYearNet: orig?.priorYearNet ?? 0,
    };
  });

  // 3. Before vs. After Validation, FS Compilation & Completion Gate Comparison
  const origTbVal = validateTrialBalance(params.originalTrialBalance);
  const fixedTbVal = validateTrialBalance(fixedTrialBalanceAsRows);
  const beforeFs = compileFinancialStatements(params.originalTrialBalance);
  const afterFs = compileFinancialStatements(fixedTrialBalanceAsRows);

  const beforeFindings: AuditFinding[] = params.findings.map((f) => ({
    ...f,
    status: f.status === 'Adjusted' || f.status === 'Adjusted / Resolved' ? 'Open' : f.status,
    isBooked: false,
  }));

  const afterFindings: AuditFinding[] = params.findings.map((f) => {
    const isApplied = appliedSet.has(f.id) || f.status === 'Adjusted' || f.status === 'Adjusted / Resolved';
    return {
      ...f,
      status: isApplied ? 'Adjusted' : f.status,
      isBooked: isApplied,
    };
  });

  const beforeGate = evaluateCompletionGate({
    trialBalanceBalanced: origTbVal.isBalanced,
    materialityDocumented: params.materialityResult.overallMateriality > 0,
    workingPapers: params.workingPapers,
    findings: beforeFindings,
    requireIndependentReview: true,
    overallMateriality: params.materialityResult.overallMateriality,
    performanceMateriality: params.materialityResult.performanceMateriality,
    covenantBreachesCount: params.covenantBreaches.length,
  });

  const afterGate = evaluateCompletionGate({
    trialBalanceBalanced: fixedTbVal.isBalanced,
    materialityDocumented: params.materialityResult.overallMateriality > 0,
    workingPapers: params.workingPapers,
    findings: afterFindings,
    requireIndependentReview: true,
    overallMateriality: params.materialityResult.overallMateriality,
    performanceMateriality: params.materialityResult.performanceMateriality,
    covenantBreachesCount: params.covenantBreaches.length,
  });

  const pm = params.materialityResult.performanceMateriality;
  const om = params.materialityResult.overallMateriality;

  const beforeMetrics: AuditSnapshotMetrics = {
    tbTotalDebits: origTbVal.totalDebits,
    tbTotalCredits: origTbVal.totalCredits,
    tbDifference: origTbVal.difference,
    tbBalanced: origTbVal.isBalanced,
    totalRevenue: beforeFs.totalRevenue,
    grossProfit: beforeFs.grossProfit,
    operatingProfit: beforeFs.operatingProfit,
    profitBeforeTax: beforeFs.profitBeforeTax,
    netProfit: beforeFs.netProfit,
    totalAssets: beforeFs.totalAssets,
    totalLiabilities: beforeFs.totalLiabilities,
    totalEquity: beforeFs.totalEquity,
    bookedAdjustmentsCount: 0,
    bookedAdjustmentsAmount: 0,
    remainingUnadjustedCount: beforeFindings.length,
    remainingUnadjustedAmount: beforeGate.unadjustedMisstatementsTotal,
    exceedsPerformanceMateriality: pm > 0 && beforeGate.unadjustedMisstatementsTotal >= pm,
    exceedsOverallMateriality: om > 0 && beforeGate.unadjustedMisstatementsTotal >= om,
    opinionStatus: beforeGate.opinionStatus,
  };

  const appliedCount = appliedAJEs.length;
  const remainingCount = fixQueue.filter((i) => !i.isApplied).length;
  const appliedTotalDebits = appliedAJEs
    .reduce((s, a) => s.plus(a.totalDebit), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();

  const afterMetrics: AuditSnapshotMetrics = {
    tbTotalDebits: fixedTbVal.totalDebits,
    tbTotalCredits: fixedTbVal.totalCredits,
    tbDifference: fixedTbVal.difference,
    tbBalanced: fixedTbVal.isBalanced,
    totalRevenue: afterFs.totalRevenue,
    grossProfit: afterFs.grossProfit,
    operatingProfit: afterFs.operatingProfit,
    profitBeforeTax: afterFs.profitBeforeTax,
    netProfit: afterFs.netProfit,
    totalAssets: afterFs.totalAssets,
    totalLiabilities: afterFs.totalLiabilities,
    totalEquity: afterFs.totalEquity,
    bookedAdjustmentsCount: appliedCount,
    bookedAdjustmentsAmount: appliedTotalDebits > 0 ? appliedTotalDebits : afterGate.bookedAdjustmentsTotal,
    remainingUnadjustedCount: remainingCount,
    remainingUnadjustedAmount: afterGate.unadjustedMisstatementsTotal,
    exceedsPerformanceMateriality: pm > 0 && afterGate.unadjustedMisstatementsTotal >= pm,
    exceedsOverallMateriality: om > 0 && afterGate.unadjustedMisstatementsTotal >= om,
    opinionStatus: afterGate.opinionStatus,
  };

  // 4. Structured Export Payloads (Fixed CSV & Fixed JSON)
  const fixedCsvHeaders = [
    'Account Code',
    'Account Name',
    'FS Category',
    'Original Debit',
    'Original Credit',
    'Adjustment Debit',
    'Adjustment Credit',
    'Fixed Debit',
    'Fixed Credit',
    'Applied AJEs',
  ];

  const fixedCsvRows: (string | number)[][] = fixedTrialBalance.map((r) => [
    r.accountCode,
    r.accountName,
    r.fsCategory,
    r.origDebit.toFixed(2),
    r.origCredit.toFixed(2),
    r.adjDebit.toFixed(2),
    r.adjCredit.toFixed(2),
    r.finalDebit.toFixed(2),
    r.finalCredit.toFixed(2),
    r.appliedAjeCodes.join('; '),
  ]);

  const fixedJsonOutput: Record<string, unknown> = {
    schema: 'CalcuAudit-Fixed-Engagement-v2',
    generatedAt: new Date().toISOString(),
    sourceFileName: params.sourceFileName || 'Manual / Demo Engagement',
    entity: {
      name: params.client?.name || params.engagement?.clientName || 'Active Audit Entity',
      engagementRef: params.engagement?.reference || 'N/A',
      reportingPeriodEnd: params.engagement?.reportingPeriodEnd || 'N/A',
      currency: params.engagement?.reportingCurrency || 'USD',
      framework: params.engagement?.accountingFramework || 'IFRS',
    },
    materiality: params.materialityResult,
    beforeSummary: beforeMetrics,
    afterSummary: afterMetrics,
    appliedAdjustingJournalEntries: appliedAJEs,
    unbalancedAjeErrors,
    appliedDisclosureNotes,
    fixedTrialBalance,
    remainingUnadjustedFindings: fixQueue.filter((f) => !f.isApplied),
  };

  const sanityGate = validateBeforeExport({
    trialBalanceRows: fixedTrialBalanceAsRows,
    currency: params.engagement?.reportingCurrency || 'USD',
    csvRows: fixedCsvRows,
    crossReportSnapshots: {
      fixedPackage: {
        netProfit: afterMetrics.netProfit,
        profitBeforeTax: afterMetrics.profitBeforeTax,
        unadjustedMisstatements: afterMetrics.remainingUnadjustedAmount,
        opinionStatus: afterMetrics.opinionStatus,
      },
      csvExport: {
        netProfit: afterFs.netProfit,
        profitBeforeTax: afterFs.profitBeforeTax,
      },
    },
  });

  return {
    fixQueue,
    appliedAJEs,
    unbalancedAjeErrors,
    fixedTrialBalance,
    fixedTrialBalanceAsRows,
    beforeFs,
    afterFs,
    beforeMetrics,
    afterMetrics,
    appliedDisclosureNotes,
    fixedCsvHeaders,
    fixedCsvRows,
    fixedJsonOutput,
    sanityGate,
  };
}

/**
 * Pure executive-grade PDF & Excel report payload builder for Finalized Fixed Audit Package.
 * Guarantees 100% currency-formatted cells (thousands separators & consistent leading signs),
 * exact Before -> After Financial Statement Bridge (including PBT), and ALL applied balanced DR=CR AJEs.
 */
export function buildFixedAuditPackagePayload(params: {
  engagement: AuditEngagement;
  currency: string;
  sourceLabel: string;
  fixingResult: FinalFixingStudioResult;
  generatedDate?: string;
}): UnifiedReportPayload {
  const { engagement, currency, sourceLabel, fixingResult } = params;
  const { beforeMetrics, afterMetrics, fixQueue, appliedAJEs, fixedTrialBalance } = fixingResult;
  const fmtCell = (v: number) => (Math.abs(v) < 0.005 ? '-' : formatMoney(v, currency));
  const totalAjeDr = appliedAJEs.reduce((s, a) => s.plus(a.totalDebit), new Decimal(0)).toDecimalPlaces(2).toNumber();
  const totalAjeCr = appliedAJEs.reduce((s, a) => s.plus(a.totalCredit), new Decimal(0)).toDecimalPlaces(2).toNumber();

  const bridgeRows: (string | number)[][] = [
    ['Total Revenue', formatMoney(beforeMetrics.totalRevenue, currency), formatMoney(afterMetrics.totalRevenue, currency), formatMoney(afterMetrics.totalRevenue - beforeMetrics.totalRevenue, currency)],
    ['Gross Profit', formatMoney(beforeMetrics.grossProfit, currency), formatMoney(afterMetrics.grossProfit, currency), formatMoney(afterMetrics.grossProfit - beforeMetrics.grossProfit, currency)],
    ['Operating Profit (EBIT)', formatMoney(beforeMetrics.operatingProfit, currency), formatMoney(afterMetrics.operatingProfit, currency), formatMoney(afterMetrics.operatingProfit - beforeMetrics.operatingProfit, currency)],
    ['Profit Before Tax (PBT)', formatMoney(beforeMetrics.profitBeforeTax, currency), formatMoney(afterMetrics.profitBeforeTax, currency), formatMoney(afterMetrics.profitBeforeTax - beforeMetrics.profitBeforeTax, currency)],
    ['Net Profit / (Loss)', formatMoney(beforeMetrics.netProfit, currency), formatMoney(afterMetrics.netProfit, currency), formatMoney(afterMetrics.netProfit - beforeMetrics.netProfit, currency)],
    ['Total Assets', formatMoney(beforeMetrics.totalAssets, currency), formatMoney(afterMetrics.totalAssets, currency), formatMoney(afterMetrics.totalAssets - beforeMetrics.totalAssets, currency)],
    ['Total Liabilities', formatMoney(beforeMetrics.totalLiabilities, currency), formatMoney(afterMetrics.totalLiabilities, currency), formatMoney(afterMetrics.totalLiabilities - beforeMetrics.totalLiabilities, currency)],
    ['Total Equity', formatMoney(beforeMetrics.totalEquity, currency), formatMoney(afterMetrics.totalEquity, currency), formatMoney(afterMetrics.totalEquity - beforeMetrics.totalEquity, currency)],
  ];

  const formattedFixedTbRows: (string | number)[][] = [
    ...fixedTrialBalance.map((r) => [
      r.accountCode,
      r.accountName,
      r.fsCategory,
      fmtCell(r.origDebit),
      fmtCell(r.origCredit),
      fmtCell(r.adjDebit),
      fmtCell(r.adjCredit),
      fmtCell(r.finalDebit),
      fmtCell(r.finalCredit),
      r.appliedAjeCodes.join(', ') || '-',
    ]),
    [
      'TOTAL',
      'Fixed Trial Balance Totals',
      afterMetrics.tbBalanced ? 'Balanced (0.00)' : `Var ${formatMoney(afterMetrics.tbDifference, currency)}`,
      formatMoney(beforeMetrics.tbTotalDebits, currency),
      formatMoney(beforeMetrics.tbTotalCredits, currency),
      formatMoney(totalAjeDr, currency),
      formatMoney(totalAjeCr, currency),
      formatMoney(afterMetrics.tbTotalDebits, currency),
      formatMoney(afterMetrics.tbTotalCredits, currency),
      `${appliedAJEs.length} AJEs`,
    ],
  ];

  const ajeRows: (string | number)[][] = [
    ...appliedAJEs.flatMap((aje) =>
      aje.lines.map((l) => [
        aje.ajeCode,
        aje.standardRef,
        l.accountCode,
        l.accountName,
        l.debit > 0 ? formatMoney(l.debit, currency) : '-',
        l.credit > 0 ? formatMoney(l.credit, currency) : '-',
      ])
    ),
    ...(appliedAJEs.length > 0
      ? [[
          'TOTAL',
          `${appliedAJEs.length} Balanced AJEs`,
          'DR = CR',
          Math.abs(totalAjeDr - totalAjeCr) <= 0.01 ? 'Verified Balanced' : 'Check Variance',
          formatMoney(totalAjeDr, currency),
          formatMoney(totalAjeCr, currency),
        ]]
      : []),
  ];

  const payload: UnifiedReportPayload = {
    reportType: 'Fixed Audit Package (Pro Forma / Reconciled Adjustments Schedule)',
    title: `${engagement.clientName} - Fixed Trial Balance & Adjusting Entries (${engagement.reference})`,
    organization: engagement.clientName,
    reportingPeriod: `FYE ${engagement.reportingPeriodEnd}`,
    currency,
    generatedDate: params.generatedDate || new Date().toISOString().slice(0, 10),
    reviewStatus: afterMetrics.remainingUnadjustedCount === 0 && afterMetrics.tbBalanced ? 'Prepared' : 'Draft — Unreviewed',
    executiveSummary: `Pro-Forma Basis (Analytical Aid — Indicative opinion subject to engagement partner judgment): Applied in pro-forma: ${afterMetrics.bookedAdjustmentsCount} of ${fixQueue.length} | Booked by client: ${beforeMetrics.bookedAdjustmentsCount} of ${fixQueue.length} | Remaining unbooked by client: ${beforeMetrics.remainingUnadjustedCount} (${formatMoney(beforeMetrics.remainingUnadjustedAmount, currency)}). Fixed Trial Balance variance: ${formatMoney(afterMetrics.tbDifference, currency)} (${afterMetrics.tbBalanced ? 'Balanced' : 'Unbalanced'}). Profit Before Tax adjusted from ${formatMoney(beforeMetrics.profitBeforeTax, currency)} to ${formatMoney(afterMetrics.profitBeforeTax, currency)} (Delta ${formatMoney(afterMetrics.profitBeforeTax - beforeMetrics.profitBeforeTax, currency)}). Net Profit adjusted from ${formatMoney(beforeMetrics.netProfit, currency)} to ${formatMoney(afterMetrics.netProfit, currency)}.`,
    purpose: 'Provide a reconciled Pro-Forma Fixed Trial Balance, balanced Adjusting Journal Entries (AJEs), and Before vs. After financial statement bridge with explicit basis disclosure.',
    methodology: 'Deterministic Decimal.js double-entry audit adjustment engine preserving DR = CR integrity across every applied finding.',
    keyMetrics: [
      { label: 'Original TB Variance', value: formatMoney(beforeMetrics.tbDifference, currency) },
      { label: 'Fixed TB Variance', value: `${formatMoney(afterMetrics.tbDifference, currency)} (${afterMetrics.tbBalanced ? 'Balanced' : 'Unbalanced'})` },
      { label: 'Pro-Forma vs Client-Booked Status', value: `Applied in pro-forma: ${afterMetrics.bookedAdjustmentsCount} of ${fixQueue.length} | Booked by client: ${beforeMetrics.bookedAdjustmentsCount} of ${fixQueue.length} | Remaining unbooked: ${beforeMetrics.remainingUnadjustedCount} (${formatMoney(beforeMetrics.remainingUnadjustedAmount, currency)})` },
      { label: 'Revenue (Before -> After)', value: `${formatMoney(beforeMetrics.totalRevenue, currency)} -> ${formatMoney(afterMetrics.totalRevenue, currency)}` },
      { label: 'Profit Before Tax (Before -> After)', value: `${formatMoney(beforeMetrics.profitBeforeTax, currency)} -> ${formatMoney(afterMetrics.profitBeforeTax, currency)}` },
      { label: 'Net Profit (Before -> After)', value: `${formatMoney(beforeMetrics.netProfit, currency)} -> ${formatMoney(afterMetrics.netProfit, currency)}` },
      { label: 'Total Assets (Before -> After)', value: `${formatMoney(beforeMetrics.totalAssets, currency)} -> ${formatMoney(afterMetrics.totalAssets, currency)}` },
      { label: 'Total Liabilities (Before -> After)', value: `${formatMoney(beforeMetrics.totalLiabilities, currency)} -> ${formatMoney(afterMetrics.totalLiabilities, currency)}` },
      { label: 'Indicative Opinion (Partner Judgment Required)', value: afterMetrics.opinionStatus },
    ],
    tables: [
      {
        title: 'Before vs. After Financial Statement Bridge',
        headers: ['Financial Statement Line', 'Before Fixes', 'After Fixes', 'Adjustment Delta'],
        rows: bridgeRows,
      },
      {
        title: 'Fixed Trial Balance',
        headers: ['Code', 'Account', 'FS Category', 'Orig Dr', 'Orig Cr', 'Adj Dr', 'Adj Cr', 'Fixed Dr', 'Fixed Cr', 'AJEs'],
        rows: formattedFixedTbRows,
      },
      {
        title: 'Applied Adjusting Journal Entries (AJEs)',
        headers: ['AJE Code', 'Standard', 'Account Code', 'Account Name', 'Debit', 'Credit'],
        rows: ajeRows,
      },
    ],
    sourceReferences: [sourceLabel, engagement.reference],
  };

  const payloadGate = validateBeforeExport({
    trialBalanceRows: fixingResult.fixedTrialBalanceAsRows,
    currency,
    payload,
    csvRows: fixingResult.fixedCsvRows,
    crossReportSnapshots: {
      fixedPackage: {
        netProfit: afterMetrics.netProfit,
        profitBeforeTax: afterMetrics.profitBeforeTax,
        unadjustedMisstatements: afterMetrics.remainingUnadjustedAmount,
        opinionStatus: afterMetrics.opinionStatus,
      },
      csvExport: {
        netProfit: fixingResult.afterFs.netProfit,
        profitBeforeTax: fixingResult.afterFs.profitBeforeTax,
      },
    },
  });
  payload.sanityGate = payloadGate;
  return payload;
}
