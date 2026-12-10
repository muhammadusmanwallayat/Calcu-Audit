import Decimal from 'decimal.js';

// ============================================================================
// CALCUAUDIT PROFESSIONAL AUDIT SUITE — DETERMINISTIC ENGINES (ISA / IFRS)
// ============================================================================

export type AuditRole = 'Owner' | 'Partner' | 'Manager' | 'Preparer' | 'Reviewer' | 'Read-only';
export type EngagementStatus = 'Planning' | 'Fieldwork' | 'Review' | 'Completed';

export interface AuditClient {
  id: string;
  name: string;
  registrationNumber: string;
  industry: string;
  country: string;
  defaultCurrency: string;
  accountingFramework:
    | 'IFRS'
    | 'IFRS for SMEs'
    | 'US GAAP'
    | 'UK GAAP (FRS 102)'
    | 'IFRS (EU-Endorsed)'
    | 'UK-Adopted IFRS'
    | 'Canadian ASPE'
    | 'Australian AASB'
    | 'Indian Ind AS'
    | 'Swiss CO'
    | 'German HGB'
    | 'Local National GAAP'
    | string;
  createdAt: string;
}

export interface AuditEngagement {
  id: string;
  clientId: string;
  clientName: string;
  reference: string;
  reportingPeriodEnd: string;
  engagementType: 'Statutory Audit' | 'Voluntary Audit' | 'Review Engagement' | 'Internal Audit' | 'Agreed-Upon Procedures';
  reportingCurrency: string;
  accountingFramework: string;
  auditingStandards:
    | 'ISA (IAASB)'
    | 'ISQM + ISA'
    | 'ISA for LCE'
    | 'PCAOB'
    | 'AICPA SAS'
    | 'ISA (UK)'
    | 'ASA (AUASB)'
    | 'Local Statutory Audit'
    | string;
  partnerName: string;
  managerName: string;
  teamMembers: { name: string; email: string; role: AuditRole }[];
  status: EngagementStatus;
  createdAt: string;
  jurisdictionCountry?: string;
  jurisdictionConfirmed?: boolean;
  isListedOrPie?: boolean;
  dualFrameworkEnabled?: boolean;
  secondaryFramework?: string;
  allowEarlyAdoption?: boolean;
}

export interface MaterialityInput {
  benchmark: 'Profit Before Tax' | 'Total Revenue' | 'Gross Profit' | 'Total Assets' | 'Total Equity' | 'Total Expenses';
  benchmarkAmount: number;
  overallPct: number; // e.g. 5% PBT, 0.5-1% Revenue, 1-2% Assets/Expenses
  performancePctOfOverall: number; // typically 50% - 75%
  trivialPctOfOverall: number; // typically 3% - 5%
  specificMateriality?: number; // ISA 320.10 specific materiality (e.g. related-party / management bonuses / covenants)
  rationale: string;
}

export interface MaterialityResult {
  overallMateriality: number;
  performanceMateriality: number;
  clearlyTrivialThreshold: number;
  specificMateriality: number;
  benchmark: string;
  benchmarkAmount: number;
  overallPct: number;
  warnings: string[];
}

export function calculateISA320Materiality(input: MaterialityInput): MaterialityResult {
  const warnings: string[] = [];
  const base = new Decimal(input.benchmarkAmount || 0);
  if (base.lte(0)) {
    warnings.push('Benchmark amount is zero or negative; consider switching to Revenue, Gross Profit, Total Assets, or Total Expenses benchmark under ISA 320.');
  }
  if (input.benchmark === 'Profit Before Tax' && (input.overallPct < 3 || input.overallPct > 10)) {
    warnings.push('Typical ISA 320 practice for Profit Before Tax is 5% (range 3%–10%). Document justification.');
  }
  if (input.benchmark === 'Total Revenue' && (input.overallPct < 0.25 || input.overallPct > 2)) {
    warnings.push('Typical ISA 320 practice for Total Revenue is 0.5%–1.0%. Document justification.');
  }
  if (input.benchmark === 'Gross Profit' && (input.overallPct < 0.5 || input.overallPct > 3)) {
    warnings.push('Typical ISA 320 practice for Gross Profit is 1.0%–2.0%. Document justification.');
  }
  if (input.benchmark === 'Total Expenses' && (input.overallPct < 0.5 || input.overallPct > 2)) {
    warnings.push('Typical ISA 320 practice for Total Expenses (pre-profit/cost-center entities) is 0.5%–2.0%. Document justification.');
  }
  if (input.performancePctOfOverall > 85 || input.performancePctOfOverall < 40) {
    warnings.push('Performance materiality typically ranges between 50% and 75% of overall materiality.');
  }

  const absBase = base.abs();
  const overall = absBase.mul(new Decimal(input.overallPct).div(100)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const perf = overall.mul(new Decimal(input.performancePctOfOverall).div(100)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const trivial = overall.mul(new Decimal(input.trivialPctOfOverall).div(100)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const specific = new Decimal(Math.max(0, input.specificMateriality || 0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    overallMateriality: overall.toNumber(),
    performanceMateriality: perf.toNumber(),
    clearlyTrivialThreshold: trivial.toNumber(),
    specificMateriality: specific.toNumber(),
    benchmark: input.benchmark,
    benchmarkAmount: input.benchmarkAmount,
    overallPct: input.overallPct,
    warnings,
  };
}

// ----------------------------------------------------------------------------
// C. Trial Balance & General Ledger Reconciliation
// ----------------------------------------------------------------------------
export type FsCategory =
  | 'Cash & Equivalents'
  | 'Restricted Cash (Non-Current)'
  | 'Trade Receivables'
  | 'Inventory'
  | 'Other Current Assets'
  | 'Property, Plant & Equipment'
  | 'Intangible & R&D Assets'
  | 'Trade Payables'
  | 'Short-Term Borrowings'
  | 'Other Current Liabilities'
  | 'Long-Term Debt'
  | 'Other Non-Current Liabilities'
  | 'Share Capital & Reserves'
  | 'Revenue'
  | 'Cost of Sales'
  | 'Operating Expenses'
  | 'Finance Costs'
  | 'Income Tax'
  | 'Unmapped';

export interface TrialBalanceRow {
  accountCode: string;
  accountName: string;
  fsCategory: FsCategory;
  debit: number;
  credit: number;
  priorYearNet: number; // Debit positive, Credit negative
}

export interface TrialBalanceVarianceContributor {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  reason: string;
}

export interface TrialBalanceValidation {
  totalDebits: number;
  totalCredits: number;
  difference: number;
  isBalanced: boolean;
  unmappedAccounts: TrialBalanceRow[];
  duplicateAccountCodes: string[];
  unusualBalances: { accountCode: string; accountName: string; reason: string }[];
  varianceContributors: TrialBalanceVarianceContributor[];
}

function isContraAccountName(name: string): boolean {
  return /\b(allowance|provision|accumulated|accum\.?|depreciation|amorti[sz]ation|impairment|contra|reserve for|bad debt reserve|discount|treasury)\b/i.test(
    name
  );
}

export function validateTrialBalance(rows: TrialBalanceRow[]): TrialBalanceValidation {
  let totalDr = new Decimal(0);
  let totalCr = new Decimal(0);
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  const unmapped: TrialBalanceRow[] = [];
  const unusual: { accountCode: string; accountName: string; reason: string }[] = [];

  for (const r of rows) {
    const dr = new Decimal(r.debit || 0);
    const cr = new Decimal(r.credit || 0);
    totalDr = totalDr.plus(dr);
    totalCr = totalCr.plus(cr);

    if (seen.has(r.accountCode)) duplicates.add(r.accountCode);
    seen.add(r.accountCode);

    if (!r.fsCategory || r.fsCategory === 'Unmapped') {
      unmapped.push(r);
    }

    const net = dr.minus(cr);
    const contra = isContraAccountName(r.accountName);
    // Detect abnormal balance directions (skip legitimate contra-asset accounts)
    if (r.fsCategory === 'Cash & Equivalents' && net.lt(0) && !contra) {
      unusual.push({
        accountCode: r.accountCode,
        accountName: r.accountName,
        reason: 'Credit (overdraft) balance in Cash account — verify reclassification to Short-Term Borrowings.',
      });
    }
    if (r.fsCategory === 'Revenue' && net.gt(0) && !contra && !/return|discount|rebate/i.test(r.accountName)) {
      unusual.push({
        accountCode: r.accountCode,
        accountName: r.accountName,
        reason: 'Net debit balance in Revenue account — investigate credit notes or misposting.',
      });
    }
    if (r.fsCategory === 'Trade Receivables' && net.lt(0) && !contra) {
      unusual.push({
        accountCode: r.accountCode,
        accountName: r.accountName,
        reason: 'Net credit balance in Receivables — verify customer prepayments/advances reclassification.',
      });
    }
    if (r.fsCategory === 'Inventory' && net.lt(0) && !contra) {
      unusual.push({
        accountCode: r.accountCode,
        accountName: r.accountName,
        reason: 'Negative Inventory balance — investigate cut-off or costing errors.',
      });
    }
    if (r.fsCategory === 'Trade Payables' && net.gt(0) && !contra) {
      unusual.push({
        accountCode: r.accountCode,
        accountName: r.accountName,
        reason: 'Debit balance in Trade Payables — verify vendor overpayments or reclassification to Advances/Prepaids.',
      });
    }
    if (
      (r.fsCategory === 'Cost of Sales' || r.fsCategory === 'Operating Expenses') &&
      net.lt(0) &&
      !contra &&
      !/gain|rebate|recovery|reversal|income/i.test(r.accountName)
    ) {
      unusual.push({
        accountCode: r.accountCode,
        accountName: r.accountName,
        reason: `Credit (negative) balance in ${r.fsCategory} account — verify expense reversal or misclassified income.`,
      });
    }
    if (r.priorYearNet && r.priorYearNet !== 0 && !net.eq(0)) {
      const flippedSign = (net.gt(0) && r.priorYearNet < 0) || (net.lt(0) && r.priorYearNet > 0);
      if (flippedSign && !/fx|foreign\s*exchange|tax|deferred|retained|profit/i.test(r.accountName)) {
        unusual.push({
          accountCode: r.accountCode,
          accountName: r.accountName,
          reason: `Abnormal sign flip vs. prior period (Prior: ${r.priorYearNet.toLocaleString()} -> Current: ${net.toFixed(2)}).`,
        });
      }
    }
  }

  const diff = totalDr.minus(totalCr).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const isBalanced = diff.abs().lte(0.01) && rows.length > 0;
  const varianceContributors: TrialBalanceVarianceContributor[] = [];

  if (!isBalanced && rows.length > 0) {
    const absDiff = diff.abs().toNumber();
    for (const r of rows) {
      const dr = r.debit || 0;
      const cr = r.credit || 0;
      if (Math.abs(dr - absDiff) <= 0.02 || Math.abs(cr - absDiff) <= 0.02) {
        varianceContributors.push({
          accountCode: r.accountCode,
          accountName: r.accountName,
          debit: dr,
          credit: cr,
          reason: `Exact match to Trial Balance out-of-balance variance (${absDiff.toLocaleString()}).`,
        });
      } else if (Math.abs(dr * 2 - absDiff) <= 0.02 || Math.abs(cr * 2 - absDiff) <= 0.02) {
        varianceContributors.push({
          accountCode: r.accountCode,
          accountName: r.accountName,
          debit: dr,
          credit: cr,
          reason: `Possible Debit/Credit transposition (2× account balance equals variance of ${absDiff.toLocaleString()}).`,
        });
      } else if (dr > 0 && cr > 0) {
        varianceContributors.push({
          accountCode: r.accountCode,
          accountName: r.accountName,
          debit: dr,
          credit: cr,
          reason: 'Both Debit and Credit populated on the same Trial Balance row — verify net posting.',
        });
      } else if (r.fsCategory === 'Unmapped') {
        varianceContributors.push({
          accountCode: r.accountCode,
          accountName: r.accountName,
          debit: dr,
          credit: cr,
          reason: 'Unmapped / suspense account present while Trial Balance is out of balance.',
        });
      }
    }
    if (varianceContributors.length === 0) {
      // Surface the accounts on the heavier side so the auditor can pinpoint the imbalance
      const heavySideRows = [...rows]
        .filter((r) => (diff.gt(0) ? r.debit > 0 : r.credit > 0))
        .sort((a, b) => (diff.gt(0) ? b.debit - a.debit : b.credit - a.credit))
        .slice(0, 3);
      for (const r of heavySideRows) {
        varianceContributors.push({
          accountCode: r.accountCode,
          accountName: r.accountName,
          debit: r.debit,
          credit: r.credit,
          reason: `High-value ${diff.gt(0) ? 'Debit' : 'Credit'} balance contributing to ${diff.gt(0) ? 'excess debits' : 'excess credits'}.`,
        });
      }
    }
  }

  return {
    totalDebits: totalDr.toDecimalPlaces(2).toNumber(),
    totalCredits: totalCr.toDecimalPlaces(2).toNumber(),
    difference: diff.toNumber(),
    isBalanced,
    unmappedAccounts: unmapped,
    duplicateAccountCodes: Array.from(duplicates),
    unusualBalances: unusual,
    varianceContributors,
  };
}

// ----------------------------------------------------------------------------
// D. Financial Statement Compilation from Mapped Trial Balance
// ----------------------------------------------------------------------------
export interface FinancialStatementLine {
  lineItem: string;
  section: 'Assets' | 'Liabilities' | 'Equity' | 'Profit & Loss';
  currentAmount: number;
  priorAmount: number;
  variance: number;
  variancePct: number | null;
  sourceAccounts: string[];
}

export interface BridgeIntegrityCheck {
  tbBalanced: boolean;
  tbDifference: number;
  hasUnmappedAccounts: boolean;
  unmappedAccountCodes: string[];
  netProfitReconcilesToEquity: boolean;
  equityBridgeVariance: number;
  errors: string[];
}

export interface CompiledFinancialStatements {
  statementOfFinancialPosition: FinancialStatementLine[];
  statementOfProfitOrLoss: FinancialStatementLine[];
  totalAssets: number;
  totalCurrentAssets: number;
  totalLiabilities: number;
  totalCurrentLiabilities: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  unrestrictedCash: number;
  restrictedCashNonCurrent: number;
  reclassifiedDebtToCurrent: number;
  totalRevenue: number;
  costOfSales: number;
  grossProfit: number;
  operatingExpenses: number;
  operatingProfit: number;
  depreciationAndAmortization: number;
  ebitda: number;
  grossInterestExpense: number;
  netFinanceAndFxCosts: number;
  profitBeforeTax: number;
  incomeTaxExpense: number;
  netProfit: number;
  bridgeIntegrity: BridgeIntegrityCheck;
}

export interface CompileFinancialStatementsOptions {
  reclassifyDebtToCurrent?: boolean;
  strictUnmappedCheck?: boolean;
}

function parseGlCodeNumber(code: string): number {
  const digits = String(code || '').replace(/[^0-9]/g, '').slice(0, 4);
  return digits.length >= 4 ? Number(digits) : NaN;
}

export function compileFinancialStatements(
  rows: TrialBalanceRow[],
  options?: CompileFinancialStatementsOptions
): CompiledFinancialStatements {
  const byCat = new Map<FsCategory, { cur: Decimal; prior: Decimal; codes: string[] }>();
  let totalDr = new Decimal(0);
  let totalCr = new Decimal(0);
  let grossInterestExpense = new Decimal(0);
  let depreciationAndAmortization = new Decimal(0);
  const unmappedCodes: string[] = [];

  for (const r of rows) {
    const dr = new Decimal(r.debit || 0);
    const cr = new Decimal(r.credit || 0);
    const net = dr.minus(cr);
    totalDr = totalDr.plus(dr);
    totalCr = totalCr.plus(cr);

    if (!r.fsCategory || r.fsCategory === 'Unmapped') {
      unmappedCodes.push(`${r.accountCode} ${r.accountName}`);
    }

    const entry = byCat.get(r.fsCategory) ?? { cur: new Decimal(0), prior: new Decimal(0), codes: [] };
    entry.cur = entry.cur.plus(net);
    entry.prior = entry.prior.plus(new Decimal(r.priorYearNet || 0));
    entry.codes.push(`${r.accountCode} ${r.accountName}`);
    byCat.set(r.fsCategory, entry);

    // Strictly track Gross Interest Expense (Acct 7010 or explicit Interest Expense in Finance Costs)
    const codeNum = parseGlCodeNumber(r.accountCode);
    const lowerName = r.accountName.toLowerCase();
    if (
      r.fsCategory === 'Finance Costs' &&
      (codeNum === 7010 ||
        (/interest\s*expense|borrowing\s*cost|loan\s*interest|bond\s*interest/.test(lowerName) &&
          !/fx|foreign|exchange|gain|income/.test(lowerName)))
    ) {
      grossInterestExpense = grossInterestExpense.plus(net);
    }

    // Strictly track Depreciation & Amortization expense from GL expense accounts (never guessed)
    if (
      (r.fsCategory === 'Operating Expenses' || r.fsCategory === 'Cost of Sales') &&
      /depreciation|amorti[sz]ation/.test(lowerName) &&
      !/accumulated|accum\.?/.test(lowerName)
    ) {
      depreciationAndAmortization = depreciationAndAmortization.plus(net);
    }
  }

  const makeLine = (
    cat: FsCategory,
    section: FinancialStatementLine['section'],
    creditNormal: boolean
  ): FinancialStatementLine => {
    const e = byCat.get(cat) ?? { cur: new Decimal(0), prior: new Decimal(0), codes: [] };
    const sign = creditNormal ? -1 : 1;
    const cur = e.cur.mul(sign).toDecimalPlaces(2);
    const prior = e.prior.mul(sign).toDecimalPlaces(2);
    const variance = cur.minus(prior).toDecimalPlaces(2);
    const variancePct = !prior.eq(0) ? variance.div(prior.abs()).mul(100).toDecimalPlaces(1).toNumber() : null;
    return {
      lineItem: cat,
      section,
      currentAmount: cur.toNumber(),
      priorAmount: prior.toNumber(),
      variance: variance.toNumber(),
      variancePct,
      sourceAccounts: e.codes,
    };
  };

  const plLines: FinancialStatementLine[] = [
    makeLine('Revenue', 'Profit & Loss', true),
    makeLine('Cost of Sales', 'Profit & Loss', false),
    makeLine('Operating Expenses', 'Profit & Loss', false),
    makeLine('Finance Costs', 'Profit & Loss', false),
    makeLine('Income Tax', 'Profit & Loss', false),
  ];

  const totalRevenue = new Decimal(plLines[0].currentAmount).toDecimalPlaces(2);
  const costOfSales = new Decimal(plLines[1].currentAmount).toDecimalPlaces(2);
  const grossProfit = totalRevenue.minus(costOfSales).toDecimalPlaces(2);
  const operatingExpenses = new Decimal(plLines[2].currentAmount).toDecimalPlaces(2);
  const operatingProfit = grossProfit.minus(operatingExpenses).toDecimalPlaces(2);
  const netFinanceAndFxCosts = new Decimal(plLines[3].currentAmount).toDecimalPlaces(2);
  const profitBeforeTax = operatingProfit.minus(netFinanceAndFxCosts).toDecimalPlaces(2);
  const incomeTaxExpense = new Decimal(plLines[4].currentAmount).toDecimalPlaces(2);
  const netProfit = profitBeforeTax.minus(incomeTaxExpense).toDecimalPlaces(2);

  // If no dedicated 7010 interest line was tagged, fall back to positive Finance Costs ONLY if non-FX
  if (grossInterestExpense.lte(0) && netFinanceAndFxCosts.gt(0)) {
    const finCodes = byCat.get('Finance Costs')?.codes ?? [];
    const hasOnlyFx = finCodes.length > 0 && finCodes.every((c) => /fx|foreign\s*exchange/i.test(c));
    if (!hasOnlyFx) {
      grossInterestExpense = netFinanceAndFxCosts;
    }
  }
  const ebitda = operatingProfit.plus(depreciationAndAmortization).toDecimalPlaces(2);

  const priorNetProfit = new Decimal(plLines[0].priorAmount)
    .minus(plLines[1].priorAmount)
    .minus(plLines[2].priorAmount)
    .minus(plLines[3].priorAmount)
    .minus(plLines[4].priorAmount)
    .toDecimalPlaces(2);

  const restrictedCashLine = makeLine('Restricted Cash (Non-Current)', 'Assets', false);
  const intangibleLine = makeLine('Intangible & R&D Assets', 'Assets', false);
  const cashLine = makeLine('Cash & Equivalents', 'Assets', false);
  const arLine = makeLine('Trade Receivables', 'Assets', false);
  const invLine = makeLine('Inventory', 'Assets', false);
  const ocaLine = makeLine('Other Current Assets', 'Assets', false);
  const ppeLine = makeLine('Property, Plant & Equipment', 'Assets', false);

  const apLine = makeLine('Trade Payables', 'Liabilities', true);
  const stDebtLine = makeLine('Short-Term Borrowings', 'Liabilities', true);
  const oclLine = makeLine('Other Current Liabilities', 'Liabilities', true);
  const ltDebtLine = makeLine('Long-Term Debt', 'Liabilities', true);
  const otherNonCurrentLiabLine = makeLine('Other Non-Current Liabilities', 'Liabilities', true);

  let reclassifiedDebtToCurrent = 0;
  if (options?.reclassifyDebtToCurrent && ltDebtLine.currentAmount > 0) {
    reclassifiedDebtToCurrent = ltDebtLine.currentAmount;
    stDebtLine.currentAmount = new Decimal(stDebtLine.currentAmount).plus(reclassifiedDebtToCurrent).toDecimalPlaces(2).toNumber();
    stDebtLine.sourceAccounts = [
      ...stDebtLine.sourceAccounts,
      ...ltDebtLine.sourceAccounts.map((a) => `${a} [Reclassified Current under IAS 1.74]`),
    ];
    ltDebtLine.currentAmount = 0;
  }

  const bsLines: FinancialStatementLine[] = [
    cashLine,
    arLine,
    invLine,
    ocaLine,
    ...(restrictedCashLine.sourceAccounts.length > 0 || restrictedCashLine.currentAmount !== 0 ? [restrictedCashLine] : []),
    ppeLine,
    ...(intangibleLine.sourceAccounts.length > 0 || intangibleLine.currentAmount !== 0 ? [intangibleLine] : []),
    apLine,
    stDebtLine,
    oclLine,
    ltDebtLine,
    ...(otherNonCurrentLiabLine.sourceAccounts.length > 0 || otherNonCurrentLiabLine.currentAmount !== 0 ? [otherNonCurrentLiabLine] : []),
    makeLine('Share Capital & Reserves', 'Equity', true),
    {
      lineItem: 'Current Period Retained Profit / (Loss)',
      section: 'Equity',
      currentAmount: netProfit.toNumber(),
      priorAmount: priorNetProfit.toNumber(),
      variance: netProfit.minus(priorNetProfit).toDecimalPlaces(2).toNumber(),
      variancePct: !priorNetProfit.eq(0) ? netProfit.minus(priorNetProfit).div(priorNetProfit.abs()).mul(100).toDecimalPlaces(1).toNumber() : null,
      sourceAccounts: ['Derived from Statement of Profit or Loss'],
    },
  ];

  const totalCurrentAssets = new Decimal(cashLine.currentAmount)
    .plus(arLine.currentAmount)
    .plus(invLine.currentAmount)
    .plus(ocaLine.currentAmount)
    .toDecimalPlaces(2)
    .toNumber();

  const totalAssets = bsLines
    .filter((l) => l.section === 'Assets')
    .reduce((acc, l) => acc.plus(l.currentAmount), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();

  const totalCurrentLiabilities = new Decimal(apLine.currentAmount)
    .plus(stDebtLine.currentAmount)
    .plus(oclLine.currentAmount)
    .toDecimalPlaces(2)
    .toNumber();

  const totalLiabilities = bsLines
    .filter((l) => l.section === 'Liabilities')
    .reduce((acc, l) => acc.plus(l.currentAmount), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();

  const totalEquity = bsLines
    .filter((l) => l.section === 'Equity')
    .reduce((acc, l) => acc.plus(l.currentAmount), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();

  const totalLiabilitiesAndEquity = new Decimal(totalLiabilities).plus(totalEquity).toDecimalPlaces(2).toNumber();

  const tbDifference = totalDr.minus(totalCr).toDecimalPlaces(2).toNumber();
  const tbBalanced = Math.abs(tbDifference) <= 0.01 && rows.length > 0;
  const equityBridgeVariance = new Decimal(totalAssets).minus(totalLiabilitiesAndEquity).toDecimalPlaces(2).toNumber();
  const netProfitReconcilesToEquity = Math.abs(equityBridgeVariance) <= 0.02;

  const errors: string[] = [];
  if (!tbBalanced && rows.length > 0) {
    errors.push(`Trial Balance is out of balance by ${tbDifference.toLocaleString()} (Debits ${totalDr.toFixed(2)} vs Credits ${totalCr.toFixed(2)}).`);
  }
  if (unmappedCodes.length > 0) {
    errors.push(`Unmapped GL account(s) detected: ${unmappedCodes.join(', ')}. Map every GL account before finalizing financial statements.`);
  }
  if (tbBalanced && !netProfitReconcilesToEquity) {
    errors.push(`Balance Sheet bridge variance of ${equityBridgeVariance.toLocaleString()}: Total Assets (${totalAssets.toLocaleString()}) do not reconcile to Liabilities + Equity (${totalLiabilitiesAndEquity.toLocaleString()}).`);
  }

  if (options?.strictUnmappedCheck && unmappedCodes.length > 0) {
    throw new Error(`GL Mapping Validation Error: ${unmappedCodes.length} unmapped account(s): ${unmappedCodes.join(', ')}`);
  }

  return {
    statementOfFinancialPosition: bsLines,
    statementOfProfitOrLoss: plLines,
    totalAssets,
    totalCurrentAssets,
    totalLiabilities,
    totalCurrentLiabilities,
    totalEquity,
    totalLiabilitiesAndEquity,
    unrestrictedCash: cashLine.currentAmount,
    restrictedCashNonCurrent: restrictedCashLine.currentAmount,
    reclassifiedDebtToCurrent,
    totalRevenue: totalRevenue.toNumber(),
    costOfSales: costOfSales.toNumber(),
    grossProfit: grossProfit.toNumber(),
    operatingExpenses: operatingExpenses.toNumber(),
    operatingProfit: operatingProfit.toNumber(),
    depreciationAndAmortization: depreciationAndAmortization.toDecimalPlaces(2).toNumber(),
    ebitda: ebitda.toNumber(),
    grossInterestExpense: grossInterestExpense.toDecimalPlaces(2).toNumber(),
    netFinanceAndFxCosts: netFinanceAndFxCosts.toNumber(),
    profitBeforeTax: profitBeforeTax.toNumber(),
    incomeTaxExpense: incomeTaxExpense.toNumber(),
    netProfit: netProfit.toNumber(),
    bridgeIntegrity: {
      tbBalanced,
      tbDifference,
      hasUnmappedAccounts: unmappedCodes.length > 0,
      unmappedAccountCodes: unmappedCodes,
      netProfitReconcilesToEquity,
      equityBridgeVariance,
      errors,
    },
  };
}

/**
 * Deterministically applies balanced double-entry adjustment lines to a Trial Balance,
 * returning a new TrialBalanceRow[] ready for 3-column financial statement compilation
 * (Unadjusted Draft | After Booked AJEs | Fully Adjusted).
 */
export function applyAuditAdjustmentsToTrialBalance(
  rows: TrialBalanceRow[],
  adjustmentLines: AuditAdjustmentLine[]
): TrialBalanceRow[] {
  const map = new Map<string, TrialBalanceRow>();
  const order: string[] = [];

  for (const r of rows) {
    order.push(r.accountCode);
    map.set(r.accountCode, { ...r });
  }

  for (const line of adjustmentLines) {
    const dr = new Decimal(line.debit || 0);
    const cr = new Decimal(line.credit || 0);
    if (dr.eq(0) && cr.eq(0)) continue;

    let targetKey: string | null = map.has(line.accountCode) ? line.accountCode : null;
    if (!targetKey) {
      const lower = line.accountName.toLowerCase();
      for (const [k, existing] of map.entries()) {
        if (existing.accountName.toLowerCase() === lower) {
          targetKey = k;
          break;
        }
      }
    }

    if (targetKey) {
      const existing = map.get(targetKey)!;
      const net = new Decimal(existing.debit || 0)
        .minus(existing.credit || 0)
        .plus(dr)
        .minus(cr)
        .toDecimalPlaces(2);
      existing.debit = net.gt(0) ? net.toNumber() : 0;
      existing.credit = net.lt(0) ? net.abs().toNumber() : 0;
    } else {
      const key = line.accountCode || `ADJ-${order.length + 1}`;
      const net = dr.minus(cr).toDecimalPlaces(2);
      order.push(key);
      map.set(key, {
        accountCode: key,
        accountName: line.accountName,
        fsCategory: line.fsCategory,
        debit: net.gt(0) ? net.toNumber() : 0,
        credit: net.lt(0) ? net.abs().toNumber() : 0,
        priorYearNet: 0,
      });
    }
  }

  return order.map((k) => map.get(k)!);
}

export interface EngagementAnalyticalRatios {
  currentRatio: number | null;
  quickRatio: number | null;
  grossMarginPct: number | null;
  operatingMarginPct: number | null;
  netMarginPct: number | null;
  debtToEquity: number | null;
  debtToAssetsPct: number | null;
  returnOnAssetsPct: number | null;
  assetTurnover: number | null;
  interestCoverage: number | null;
  dsoDays: number | null;
  dioDays: number | null;
  dpoDays: number | null;
}

export function computeEngagementRatios(fs: CompiledFinancialStatements): EngagementAnalyticalRatios {
  const getBs = (name: string) =>
    fs.statementOfFinancialPosition.find((l) => l.lineItem === name)?.currentAmount ?? 0;

  // Unrestricted Cash ONLY (excludes Restricted Cash Non-Current 1030)
  const cash = fs.unrestrictedCash;
  const ar = getBs('Trade Receivables');
  const inv = getBs('Inventory');
  const ap = getBs('Trade Payables');
  const currentAssets = fs.totalCurrentAssets;
  const currentLiabilities = fs.totalCurrentLiabilities;

  const safeDiv = (num: number, den: number, mult = 1, dp = 2): number | null => {
    if (!Number.isFinite(den) || Math.abs(den) < 0.01) return null;
    return new Decimal(num).div(den).mul(mult).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP).toNumber();
  };

  return {
    currentRatio: safeDiv(currentAssets, currentLiabilities, 1, 2),
    quickRatio: safeDiv(cash + ar, currentLiabilities, 1, 2),
    grossMarginPct: safeDiv(fs.grossProfit, fs.totalRevenue, 100, 2),
    operatingMarginPct: safeDiv(fs.operatingProfit, fs.totalRevenue, 100, 2),
    netMarginPct: safeDiv(fs.netProfit, fs.totalRevenue, 100, 2),
    debtToEquity: safeDiv(fs.totalLiabilities, fs.totalEquity, 1, 2),
    debtToAssetsPct: safeDiv(fs.totalLiabilities, fs.totalAssets, 100, 1),
    returnOnAssetsPct: safeDiv(fs.netProfit, fs.totalAssets, 100, 2),
    assetTurnover: safeDiv(fs.totalRevenue, fs.totalAssets, 1, 2),
    interestCoverage: fs.grossInterestExpense > 0 ? safeDiv(fs.operatingProfit, fs.grossInterestExpense, 1, 2) : null,
    dsoDays: fs.totalRevenue > 0 ? safeDiv(ar, fs.totalRevenue, 365, 1) : null,
    dioDays: fs.costOfSales > 0 ? safeDiv(inv, fs.costOfSales, 365, 1) : null,
    dpoDays: fs.costOfSales > 0 ? safeDiv(ap, fs.costOfSales, 365, 1) : null,
  };
}


// ----------------------------------------------------------------------------
// E. ISA 240 Journal Entry Testing
// ----------------------------------------------------------------------------
export interface JournalEntry {
  id: string;
  postingDate: string; // YYYY-MM-DD
  postingTime?: string; // HH:MM (24h)
  accountCode: string;
  accountName: string;
  counterAccount: string;
  description: string;
  amount: number;
  direction: 'Debit' | 'Credit';
  postedBy: string;
  isManual: boolean;
  isPostClose?: boolean;
  isRelatedParty?: boolean;
  isWireTransfer?: boolean;
  linkedAje?: string;
  findingNote?: string;
}

export interface FlaggedJournal {
  entry: JournalEntry;
  riskIndicators: string[];
  severity: 'High' | 'Medium' | 'Low';
}

function extractPostingHour(entry: JournalEntry): { hour: number; raw: string } | null {
  const candidates = [entry.postingTime || '', entry.description || ''];
  for (const text of candidates) {
    const m = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (m) {
      return { hour: Number(m[1]), raw: `${m[1].padStart(2, '0')}:${m[2]}` };
    }
  }
  return null;
}

export function runISA240JournalTests(
  entries: JournalEntry[],
  performanceMateriality: number,
  periodEndDate?: string
): FlaggedJournal[] {
  const flagged: FlaggedJournal[] = [];
  const dupMap = new Map<string, number>();

  for (const e of entries) {
    const key = `${e.postingDate}|${e.accountCode}|${e.amount.toFixed(2)}|${e.direction}`;
    dupMap.set(key, (dupMap.get(key) ?? 0) + 1);
  }

  for (const e of entries) {
    // Exclude routine automated ERP depreciation runs (system-generated, non-manual, non-post-close,
    // non-related-party, and not linked to any audit adjustment) from ISA 240 management-override flags
    const noteAndDesc = `${e.findingNote || ''} ${e.description || ''}`;
    const isRoutineAutomatedDepreciation =
      !e.isManual &&
      /^(?:sys[-_]?erp|system|erp[-_]?auto)/i.test((e.postedBy || '').trim()) &&
      !e.linkedAje &&
      !e.isRelatedParty &&
      !e.isPostClose &&
      !e.isWireTransfer &&
      /\b(?:depreciation|amorti[sz]ation)\b/i.test(`${noteAndDesc} ${e.accountName || ''}`) &&
      /\b(?:normal|routine|standard|auto(?:mated)?|monthly|scheduled|erp|recurring)\b/i.test(noteAndDesc);
    if (isRoutineAutomatedDepreciation) {
      continue;
    }

    const reasons: string[] = [];
    const absAmt = Math.abs(e.amount);

    // 1. High-value >= Performance Materiality
    if (performanceMateriality > 0 && absAmt >= performanceMateriality) {
      reasons.push(`Amount (${absAmt.toLocaleString()}) meets or exceeds Performance Materiality (${performanceMateriality.toLocaleString()}).`);
    }

    // 2. Round-number check (>= 1,000 exact multiple of 1,000)
    if (absAmt >= 1000 && absAmt % 1000 === 0) {
      reasons.push('Exact round thousand amount — potential manual estimate or top-side adjustment.');
    }

    // 3. Weekend posting check
    if (/^\d{4}-\d{2}-\d{2}$/.test(e.postingDate)) {
      const dt = new Date(`${e.postingDate}T12:00:00Z`);
      const day = dt.getUTCDay();
      if (day === 0 || day === 6) {
        reasons.push(`Posted on a weekend (${day === 0 ? 'Sunday' : 'Saturday'}, ${e.postingDate}).`);
      }
    }

    // 4. After-hours timestamp check (e.g. 23:54, < 06:00 or >= 20:00)
    const timeHit = extractPostingHour(e);
    if (timeHit && (timeHit.hour >= 20 || timeHit.hour < 6)) {
      reasons.push(`After-hours posting timestamp (${timeHit.raw}) — elevated ISA 240 management override risk.`);
    }

    // 5. Post-close / period-end manual adjustment
    const isAfterPeriodEnd = Boolean(periodEndDate && /^\d{4}-\d{2}-\d{2}$/.test(e.postingDate) && e.postingDate > periodEndDate);
    if ((e.isPostClose || isAfterPeriodEnd) && e.isManual) {
      reasons.push('Manual post-close / year-end top-side journal entry.');
    }

    // 6. Unusual account pairing or R&D / Suspense / Related-Party / Wire transfer
    const acctLower = `${e.accountName} ${e.counterAccount} ${e.description}`.toLowerCase();
    if (
      (e.accountName.toLowerCase().includes('revenue') && e.isManual && !e.counterAccount.toLowerCase().includes('receivable')) ||
      acctLower.includes('suspense') ||
      acctLower.includes('miscellaneous') ||
      acctLower.includes('override')
    ) {
      reasons.push(`Unusual account pairing or description (${e.accountName} ↔ ${e.counterAccount}).`);
    }

    if (
      e.isRelatedParty ||
      e.isWireTransfer ||
      /\b(related[- ]?party|shareholder|director loan|offshore|wire transfer|intercompany|ceo|cfo)\b/i.test(acctLower)
    ) {
      reasons.push('Related-party or large manual wire transfer indicator — inspect supporting contracts and approvals (IAS 24 / ISA 550).');
    }

    // 7. Duplicate entry detection
    const key = `${e.postingDate}|${e.accountCode}|${e.amount.toFixed(2)}|${e.direction}`;
    if ((dupMap.get(key) ?? 0) > 1) {
      reasons.push('Potential duplicate posting (identical date, account, direction, and amount).');
    }

    // 8. Blank or vague narration
    if (!e.description || e.description.trim().length < 6 || /\b(adj|misc|fix|temp|plug|top-?side)\b/i.test(e.description.trim())) {
      reasons.push('Insufficient, vague, or top-side journal narration.');
    }

    if (reasons.length > 0) {
      const hasOverrideSignal = Boolean(timeHit && (timeHit.hour >= 20 || timeHit.hour < 6)) || Boolean(e.isRelatedParty) || Boolean(e.isWireTransfer);
      const severity: FlaggedJournal['severity'] =
        reasons.length >= 3 ||
        ((e.isPostClose || hasOverrideSignal) && (performanceMateriality <= 0 || absAmt >= performanceMateriality * 0.5))
          ? 'High'
          : reasons.length >= 2 || hasOverrideSignal
          ? 'Medium'
          : 'Low';
      flagged.push({ entry: e, riskIndicators: reasons, severity });
    }
  }

  return flagged.sort((a, b) => {
    const order = { High: 3, Medium: 2, Low: 1 };
    return order[b.severity] - order[a.severity] || b.entry.amount - a.entry.amount;
  });
}

// ----------------------------------------------------------------------------
// G. ISA 530 Audit Sampling (Deterministic, Seeded & Reproducible)
// ----------------------------------------------------------------------------
export type SamplingMethod = 'Random' | 'Systematic' | 'Monetary-Unit (MUS)' | 'Stratified' | 'Judgmental';

export interface PopulationItem {
  id: string;
  reference: string;
  description: string;
  amount: number;
  stratum?: string;
}

export interface SamplingResult {
  method: SamplingMethod;
  seed: number;
  populationCount: number;
  populationValue: number;
  requestedSampleSize: number;
  selectedItems: PopulationItem[];
  selectedValue: number;
  coveragePct: number;
  interval?: number;
  assumptionsAndLimitations: string[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function runISA530Sampling(
  population: PopulationItem[],
  method: SamplingMethod,
  sampleSize: number,
  seed: number = 20261208,
  highValueThreshold?: number
): SamplingResult {
  const n = population.length;
  const targetSize = Math.max(1, Math.min(sampleSize, n));
  const popVal = population.reduce((acc, i) => acc.plus(Math.abs(i.amount)), new Decimal(0));
  const rng = mulberry32(seed);

  let selected: PopulationItem[] = [];
  let interval: number | undefined;
  const notes: string[] = [
    `Reproducible selection generated using deterministic seed ${seed} under ISA 530.`,
  ];

  if (n === 0) {
    return {
      method,
      seed,
      populationCount: 0,
      populationValue: 0,
      requestedSampleSize: sampleSize,
      selectedItems: [],
      selectedValue: 0,
      coveragePct: 0,
      assumptionsAndLimitations: ['Population is empty.'],
    };
  }

  if (method === 'Random') {
    const indices = population.map((_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    selected = indices.slice(0, targetSize).sort((a, b) => a - b).map((idx) => population[idx]);
    notes.push('Equal selection probability across all population units; does not weight toward larger monetary balances.');
  } else if (method === 'Systematic') {
    interval = Number((n / targetSize).toFixed(4));
    const start = rng() * interval;
    const pickedIdx = new Set<number>();
    for (let k = 0; k < targetSize; k++) {
      const idx = Math.min(n - 1, Math.floor(start + k * interval));
      pickedIdx.add(idx);
    }
    selected = Array.from(pickedIdx).map((i) => population[i]);
    notes.push(`Systematic sampling interval = ${interval} items; random start index = ${start.toFixed(2)}.`);
  } else if (method === 'Monetary-Unit (MUS)') {
    const totalAbs = popVal.toNumber();
    if (totalAbs > 0) {
      interval = Number((totalAbs / targetSize).toFixed(2));
      const start = rng() * interval;
      let cumulative = 0;
      let nextHit = start;
      const pickedIds = new Set<string>();
      for (const item of population) {
        const val = Math.abs(item.amount);
        cumulative += val;
        while (nextHit <= cumulative && pickedIds.size < targetSize) {
          pickedIds.add(item.id);
          nextHit += interval;
        }
      }
      selected = population.filter((i) => pickedIds.has(i.id));
      notes.push(`MUS sampling interval = ${interval.toLocaleString()} currency units; suited for overstatement testing (zero/negative items excluded from MUS probability).`);
    }
  } else if (method === 'Stratified') {
    const threshold = highValueThreshold ?? popVal.div(n).mul(1.5).toNumber();
    const highStratum = population.filter((i) => Math.abs(i.amount) >= threshold);
    const lowStratum = population.filter((i) => Math.abs(i.amount) < threshold);
    const remainingSlots = Math.max(0, targetSize - highStratum.length);
    const lowIndices = lowStratum.map((_, i) => i);
    for (let i = lowIndices.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [lowIndices[i], lowIndices[j]] = [lowIndices[j], lowIndices[i]];
    }
    const lowSelected = lowIndices.slice(0, remainingSlots).map((idx) => lowStratum[idx]);
    selected = [...highStratum.slice(0, targetSize), ...lowSelected];
    notes.push(`100% of items ≥ ${threshold.toLocaleString()} (${highStratum.length} items) targeted first, plus ${lowSelected.length} randomly sampled from residual stratum.`);
  } else {
    // Judgmental — top value / risk items
    selected = [...population].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, targetSize);
    notes.push('Non-statistical judgmental selection focused on highest-value items; results cannot be statistically extrapolated to the untested population under ISA 530.');
  }

  const selVal = selected.reduce((acc, i) => acc.plus(Math.abs(i.amount)), new Decimal(0));
  const coveragePct = popVal.gt(0) ? selVal.div(popVal).mul(100).toDecimalPlaces(2).toNumber() : 0;

  return {
    method,
    seed,
    populationCount: n,
    populationValue: popVal.toDecimalPlaces(2).toNumber(),
    requestedSampleSize: targetSize,
    selectedItems: selected,
    selectedValue: selVal.toDecimalPlaces(2).toNumber(),
    coveragePct,
    interval,
    assumptionsAndLimitations: notes,
  };
}

export interface SamplingProjectionResult {
  observedMisstatement: number;
  taintingRatePct: number;
  projectedMisstatement: number;
  upperErrorLimitEstimate: number;
  exceedsPerformanceMateriality: boolean;
}

export function projectSamplingMisstatement(
  sampleResult: SamplingResult,
  observedMisstatement: number,
  performanceMateriality = 0
): SamplingProjectionResult {
  const obs = new Decimal(Math.max(0, observedMisstatement || 0));
  const selVal = new Decimal(sampleResult.selectedValue || 0);
  const popVal = new Decimal(sampleResult.populationValue || 0);

  if (selVal.lte(0) || popVal.lte(0) || obs.lte(0)) {
    return {
      observedMisstatement: obs.toDecimalPlaces(2).toNumber(),
      taintingRatePct: 0,
      projectedMisstatement: 0,
      upperErrorLimitEstimate: 0,
      exceedsPerformanceMateriality: false,
    };
  }

  const taintingRatio = obs.div(selVal);
  const projected = taintingRatio.mul(popVal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  // Conservative incremental allowance for sampling risk (ISA 530 / 95% confidence precision factor)
  const upperErrorLimit = projected.mul(1.25).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    observedMisstatement: obs.toDecimalPlaces(2).toNumber(),
    taintingRatePct: taintingRatio.mul(100).toDecimalPlaces(2).toNumber(),
    projectedMisstatement: projected.toNumber(),
    upperErrorLimitEstimate: upperErrorLimit.toNumber(),
    exceedsPerformanceMateriality: performanceMateriality > 0 && projected.gte(performanceMateriality),
  };
}

// ----------------------------------------------------------------------------
// H. Bank Reconciliation Engine
// ----------------------------------------------------------------------------
export interface BankTx {
  id: string;
  date: string;
  reference: string;
  description: string;
  amount: number; // positive = inflow, negative = outflow
  isWindowDressing?: boolean;
  isStaleCheck?: boolean;
}

export interface BankReconciliationOptions {
  periodEndDate?: string;
  restrictedCashAmount?: number;
  restrictedCashNote?: string;
  staleCheckDays?: number;
}

export interface BankReconciliationResult {
  bankEndingBalance: number;
  ledgerEndingBalance: number;
  exactMatches: { bank: BankTx; ledger: BankTx }[];
  suggestedMatches: { bank: BankTx; ledger: BankTx; reason: string; verified: boolean }[];
  unmatchedBank: BankTx[];
  outstandingPayments: BankTx[]; // Ledger outflows not cleared on bank
  depositsInTransit: BankTx[]; // Ledger inflows not cleared on bank
  windowDressingDeposits: BankTx[]; // Post-period-end deposits booked in current period
  staleChecks: BankTx[]; // Outstanding checks > 180 days or flagged stale
  restrictedCashAmount: number;
  restrictedCashNote: string;
  adjustedBankBalance: number;
  adjustedLedgerBalance: number;
  unreconciledDifference: number;
  isReconciled: boolean;
}

export function reconcileBankAndLedger(
  bankTxs: BankTx[],
  ledgerTxs: BankTx[],
  bankClosingBalance: number,
  ledgerClosingBalance: number,
  dateToleranceDays = 5,
  options?: BankReconciliationOptions
): BankReconciliationResult {
  const usedBank = new Set<string>();
  const usedLedger = new Set<string>();
  const exactMatches: { bank: BankTx; ledger: BankTx }[] = [];
  const suggestedMatches: { bank: BankTx; ledger: BankTx; reason: string; verified: boolean }[] = [];

  // Pass 1: Exact match (same amount AND same date or reference)
  for (const b of bankTxs) {
    for (const l of ledgerTxs) {
      if (usedBank.has(b.id) || usedLedger.has(l.id)) continue;
      const sameAmt = new Decimal(b.amount).minus(l.amount).abs().lte(0.005);
      const sameRef = Boolean(b.reference && l.reference && b.reference.trim().toLowerCase() === l.reference.trim().toLowerCase());
      const sameDate = b.date === l.date;
      if (sameAmt && (sameRef || sameDate)) {
        usedBank.add(b.id);
        usedLedger.add(l.id);
        exactMatches.push({ bank: b, ledger: l });
      }
    }
  }

  // Pass 2: Tolerance-based SUGGESTED matches (never auto-verified!)
  for (const b of bankTxs) {
    if (usedBank.has(b.id)) continue;
    for (const l of ledgerTxs) {
      if (usedLedger.has(l.id)) continue;
      const sameAmt = new Decimal(b.amount).minus(l.amount).abs().lte(0.01);
      const dayDiff = Math.abs((new Date(b.date).getTime() - new Date(l.date).getTime()) / 86400000);
      if (sameAmt && dayDiff <= dateToleranceDays) {
        usedBank.add(b.id);
        usedLedger.add(l.id);
        suggestedMatches.push({
          bank: b,
          ledger: l,
          reason: `Amount matched within ${Math.round(dayDiff)} day(s) clearing window — requires auditor confirmation.`,
          verified: false,
        });
        break;
      }
    }
  }

  const unmatchedBank = bankTxs.filter((b) => !usedBank.has(b.id));
  const unmatchedLedger = ledgerTxs.filter((l) => !usedLedger.has(l.id));
  const depositsInTransit = unmatchedLedger.filter((l) => l.amount > 0);
  const outstandingPayments = unmatchedLedger.filter((l) => l.amount < 0);

  const periodEnd = options?.periodEndDate;
  const staleThresholdDays = options?.staleCheckDays ?? 180;

  const windowDressingDeposits = depositsInTransit.filter((d) => {
    if (d.isWindowDressing) return true;
    if (periodEnd && /^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.date > periodEnd) return true;
    return /post[- ]?(year[- ]?end|period|close)|window[- ]?dress|next period|cutoff|january|dated after/i.test(d.description);
  });

  const staleChecks = outstandingPayments.filter((c) => {
    if (c.isStaleCheck) return true;
    if (/stale|void|expired|old check|unpresented >?\s*180/i.test(c.description)) return true;
    if (periodEnd && /^\d{4}-\d{2}-\d{2}$/.test(c.date) && /^\d{4}-\d{2}-\d{2}$/.test(periodEnd)) {
      const ageDays = (new Date(periodEnd).getTime() - new Date(c.date).getTime()) / 86400000;
      return ageDays > staleThresholdDays;
    }
    return false;
  });

  const ditSum = depositsInTransit.reduce((a, t) => a.plus(t.amount), new Decimal(0));
  const opSum = outstandingPayments.reduce((a, t) => a.plus(Math.abs(t.amount)), new Decimal(0));
  const unrecordedBankNet = unmatchedBank.reduce((a, t) => a.plus(t.amount), new Decimal(0));

  const adjustedBank = new Decimal(bankClosingBalance).plus(ditSum).minus(opSum).toDecimalPlaces(2);
  const adjustedLedger = new Decimal(ledgerClosingBalance).plus(unrecordedBankNet).toDecimalPlaces(2);
  const diff = adjustedBank.minus(adjustedLedger).toDecimalPlaces(2);

  return {
    bankEndingBalance: bankClosingBalance,
    ledgerEndingBalance: ledgerClosingBalance,
    exactMatches,
    suggestedMatches,
    unmatchedBank,
    outstandingPayments,
    depositsInTransit,
    windowDressingDeposits,
    staleChecks,
    restrictedCashAmount: options?.restrictedCashAmount ?? 0,
    restrictedCashNote: options?.restrictedCashNote ?? '',
    adjustedBankBalance: adjustedBank.toNumber(),
    adjustedLedgerBalance: adjustedLedger.toNumber(),
    unreconciledDifference: diff.toNumber(),
    isReconciled: diff.abs().lte(0.01),
  };
}

// ----------------------------------------------------------------------------
// I. Receivables Ageing & IFRS 9 Expected Credit Loss (ECL)
// ----------------------------------------------------------------------------
export interface ReceivableInvoice {
  id: string;
  customer: string;
  invoiceNumber: string;
  amount: number;
  daysPastDue: number;
}

export interface EclBucketSummary {
  bucket: 'Current (0 days)' | '1–30 Days' | '31–60 Days' | '61–90 Days' | '90+ Days';
  count: number;
  grossAmount: number;
  lossRatePct: number;
  expectedCreditLoss: number;
}

export function calculateIFRS9ReceivablesECL(
  invoices: ReceivableInvoice[],
  lossRates = { current: 0.5, d30: 2.0, d60: 7.5, d90: 20.0, d90Plus: 50.0 },
  bookedAllowance = 0
): {
  buckets: EclBucketSummary[];
  totalGross: number;
  totalECL: number;
  bookedAllowance: number;
  eclShortfall: number;
  eclExcess: number;
  hasShortfall: boolean;
  netCarryingAmount: number;
} {
  const specs: { label: EclBucketSummary['bucket']; rate: number; pred: (d: number) => boolean }[] = [
    { label: 'Current (0 days)', rate: lossRates.current, pred: (d) => d <= 0 },
    { label: '1–30 Days', rate: lossRates.d30, pred: (d) => d >= 1 && d <= 30 },
    { label: '31–60 Days', rate: lossRates.d60, pred: (d) => d >= 31 && d <= 60 },
    { label: '61–90 Days', rate: lossRates.d90, pred: (d) => d >= 61 && d <= 90 },
    { label: '90+ Days', rate: lossRates.d90Plus, pred: (d) => d > 90 },
  ];

  let totalGross = new Decimal(0);
  let totalECL = new Decimal(0);

  const buckets: EclBucketSummary[] = specs.map((s) => {
    const items = invoices.filter((inv) => s.pred(inv.daysPastDue));
    const gross = items.reduce((acc, i) => acc.plus(i.amount), new Decimal(0));
    const ecl = gross.mul(new Decimal(s.rate).div(100)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    totalGross = totalGross.plus(gross);
    totalECL = totalECL.plus(ecl);
    return {
      bucket: s.label,
      count: items.length,
      grossAmount: gross.toDecimalPlaces(2).toNumber(),
      lossRatePct: s.rate,
      expectedCreditLoss: ecl.toNumber(),
    };
  });

  const booked = new Decimal(Math.max(0, bookedAllowance || 0)).toDecimalPlaces(2);
  const shortfall = Decimal.max(0, totalECL.minus(booked)).toDecimalPlaces(2);
  const excess = Decimal.max(0, booked.minus(totalECL)).toDecimalPlaces(2);

  return {
    buckets,
    totalGross: totalGross.toDecimalPlaces(2).toNumber(),
    totalECL: totalECL.toDecimalPlaces(2).toNumber(),
    bookedAllowance: booked.toNumber(),
    eclShortfall: shortfall.toNumber(),
    eclExcess: excess.toNumber(),
    hasShortfall: shortfall.gt(0.01),
    netCarryingAmount: totalGross.minus(totalECL).toDecimalPlaces(2).toNumber(),
  };
}

export interface AuthoritativeEclSummary {
  totalGross: number;
  clientEcl: number;
  auditorEcl: number;
  shortfall: number;
  netCarryingAmount: number;
  fromParsedMatrix: boolean;
}

/**
 * Resolves the authoritative IFRS 9 Receivables ECL summary:
 * prefers the parsed structured ECL ageing matrix (`auditor_ecl` & `shortfall`)
 * whenever present, falling back to invoice-level `calculateIFRS9ReceivablesECL`.
 */
export function resolveAuthoritativeEclSummary(
  eclAgingMatrix: {
    gross_ar: number;
    client_ecl: number;
    auditor_ecl: number;
    shortfall?: number;
  }[],
  fallbackArEcl: {
    totalGross: number;
    totalECL: number;
    bookedAllowance: number;
    eclShortfall: number;
    netCarryingAmount: number;
  }
): AuthoritativeEclSummary {
  if (eclAgingMatrix && eclAgingMatrix.length > 0) {
    const totalGross = eclAgingMatrix
      .reduce((s, b) => s.plus(b.gross_ar || 0), new Decimal(0))
      .toDecimalPlaces(2)
      .toNumber();
    const clientEcl = eclAgingMatrix
      .reduce((s, b) => s.plus(b.client_ecl || 0), new Decimal(0))
      .toDecimalPlaces(2)
      .toNumber();
    const auditorEcl = eclAgingMatrix
      .reduce((s, b) => s.plus(b.auditor_ecl || 0), new Decimal(0))
      .toDecimalPlaces(2)
      .toNumber();
    const shortfall = Decimal.max(0, new Decimal(auditorEcl).minus(clientEcl))
      .toDecimalPlaces(2)
      .toNumber();
    const netCarryingAmount = new Decimal(totalGross)
      .minus(auditorEcl)
      .toDecimalPlaces(2)
      .toNumber();
    return {
      totalGross,
      clientEcl,
      auditorEcl,
      shortfall,
      netCarryingAmount,
      fromParsedMatrix: true,
    };
  }
  return {
    totalGross: fallbackArEcl.totalGross,
    clientEcl: fallbackArEcl.bookedAllowance,
    auditorEcl: fallbackArEcl.totalECL,
    shortfall: fallbackArEcl.eclShortfall,
    netCarryingAmount: fallbackArEcl.netCarryingAmount,
    fromParsedMatrix: false,
  };
}

// ----------------------------------------------------------------------------
// J. Payables & Duplicate Invoice / Unrecorded Liabilities Review
// ----------------------------------------------------------------------------
export interface PayableInvoice {
  id: string;
  supplier: string;
  invoiceNumber: string;
  invoiceDate: string;
  amount: number;
  daysPastDue: number;
  paidAfterPeriodEnd?: boolean;
  servicePeriodPriorToCutoff?: boolean;
}

export function analyzePayables(invoices: PayableInvoice[]) {
  const dupKeyCounts = new Map<string, number>();
  for (const inv of invoices) {
    const k = `${inv.supplier.toLowerCase().trim()}|${inv.amount.toFixed(2)}`;
    dupKeyCounts.set(k, (dupKeyCounts.get(k) ?? 0) + 1);
  }
  const duplicateAlerts = invoices.filter((inv) => (dupKeyCounts.get(`${inv.supplier.toLowerCase().trim()}|${inv.amount.toFixed(2)}`) ?? 0) > 1);
  const unrecordedLiabilityCandidates = invoices.filter((inv) => inv.paidAfterPeriodEnd && inv.servicePeriodPriorToCutoff);
  const totalPayables = invoices.reduce((acc, i) => acc.plus(i.amount), new Decimal(0)).toDecimalPlaces(2).toNumber();
  return { totalPayables, duplicateAlerts, unrecordedLiabilityCandidates };
}

// ----------------------------------------------------------------------------
// K. IAS 2 Inventory Analysis
// ----------------------------------------------------------------------------
export interface InventoryItem {
  sku: string;
  description: string;
  quantity: number;
  unitCost: number;
  nrvPerUnit: number;
  daysSinceLastMovement: number;
}

export function analyzeIAS2Inventory(
  items: InventoryItem[],
  slowMovingThresholdDays = 180,
  extra?: { shrinkageAmount?: number; idleWipOverheadAmount?: number }
) {
  let totalCost = new Decimal(0);
  let totalCarryingValue = new Decimal(0);
  let totalNrvWriteDown = new Decimal(0);
  const negativeStock: InventoryItem[] = [];
  const slowMoving: InventoryItem[] = [];
  const nrvExceptions: { sku: string; description: string; costTotal: number; nrvTotal: number; writeDown: number }[] = [];

  for (const item of items) {
    if (item.quantity < 0) negativeStock.push(item);
    if (item.daysSinceLastMovement >= slowMovingThresholdDays && item.quantity > 0) slowMoving.push(item);

    const qty = new Decimal(Math.max(0, item.quantity));
    const costTot = qty.mul(item.unitCost);
    const nrvTot = qty.mul(item.nrvPerUnit);
    const carrying = Decimal.min(costTot, nrvTot);
    const writeDown = costTot.minus(carrying);

    totalCost = totalCost.plus(costTot);
    totalCarryingValue = totalCarryingValue.plus(carrying);
    totalNrvWriteDown = totalNrvWriteDown.plus(writeDown);

    if (writeDown.gt(0.01)) {
      nrvExceptions.push({
        sku: item.sku,
        description: item.description,
        costTotal: costTot.toDecimalPlaces(2).toNumber(),
        nrvTotal: nrvTot.toDecimalPlaces(2).toNumber(),
        writeDown: writeDown.toDecimalPlaces(2).toNumber(),
      });
    }
  }

  const shrinkageAmount = new Decimal(Math.max(0, extra?.shrinkageAmount ?? 0)).toDecimalPlaces(2);
  const idleWipOverheadAmount = new Decimal(Math.max(0, extra?.idleWipOverheadAmount ?? 0)).toDecimalPlaces(2);
  const totalInventoryAdjustments = totalNrvWriteDown.plus(shrinkageAmount).plus(idleWipOverheadAmount).toDecimalPlaces(2);

  return {
    totalCost: totalCost.toDecimalPlaces(2).toNumber(),
    totalCarryingValue: totalCarryingValue.toDecimalPlaces(2).toNumber(),
    totalNrvWriteDown: totalNrvWriteDown.toDecimalPlaces(2).toNumber(),
    shrinkageAmount: shrinkageAmount.toNumber(),
    idleWipOverheadAmount: idleWipOverheadAmount.toNumber(),
    totalInventoryAdjustments: totalInventoryAdjustments.toNumber(),
    negativeStock,
    slowMoving,
    nrvExceptions,
  };
}

// ----------------------------------------------------------------------------
// L. IAS 16 Fixed Assets Register & Depreciation Recalculation (+ IAS 38 R&D)
// ----------------------------------------------------------------------------
export interface FixedAssetItem {
  assetId: string;
  name: string;
  category: string;
  cost: number;
  residualValue: number;
  usefulLifeYears: number;
  method: 'Straight-Line' | 'Reducing-Balance';
  accumulatedDepOpening: number;
  clientDepRecorded: number;
}

export function analyzeIAS16FixedAssets(
  assets: FixedAssetItem[],
  extra?: { prematureRdCapitalizationAmount?: number }
) {
  let totalCost = new Decimal(0);
  let totalExpectedDep = new Decimal(0);
  let totalClientDep = new Decimal(0);
  let totalCarryingAmount = new Decimal(0);

  const schedule = assets.map((a) => {
    const cost = new Decimal(a.cost);
    const res = new Decimal(a.residualValue);
    const openAcc = new Decimal(a.accumulatedDepOpening);
    const depreciableBase = Decimal.max(0, cost.minus(res));
    const remainingDepreciable = Decimal.max(0, depreciableBase.minus(openAcc));

    let expectedDep: Decimal;
    if (a.usefulLifeYears <= 0 || remainingDepreciable.lte(0)) {
      expectedDep = new Decimal(0);
    } else if (a.method === 'Straight-Line') {
      expectedDep = Decimal.min(remainingDepreciable, depreciableBase.div(a.usefulLifeYears));
    } else {
      const rate = new Decimal(2).div(a.usefulLifeYears); // Double-declining
      const openNbv = Decimal.max(0, cost.minus(openAcc));
      expectedDep = Decimal.min(remainingDepreciable, openNbv.mul(rate));
    }
    expectedDep = expectedDep.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const clientDep = new Decimal(a.clientDepRecorded).toDecimalPlaces(2);
    const variance = clientDep.minus(expectedDep).toDecimalPlaces(2);
    const closingNbv = Decimal.max(0, cost.minus(openAcc).minus(expectedDep)).toDecimalPlaces(2);

    totalCost = totalCost.plus(cost);
    totalExpectedDep = totalExpectedDep.plus(expectedDep);
    totalClientDep = totalClientDep.plus(clientDep);
    totalCarryingAmount = totalCarryingAmount.plus(closingNbv);

    return {
      ...a,
      expectedDepreciation: expectedDep.toNumber(),
      variance: variance.toNumber(),
      closingCarryingAmount: closingNbv.toNumber(),
      hasException: variance.abs().gt(10) || a.residualValue > a.cost,
    };
  });

  const prematureRdCapitalizationAmount = new Decimal(Math.max(0, extra?.prematureRdCapitalizationAmount ?? 0))
    .toDecimalPlaces(2)
    .toNumber();

  return {
    schedule,
    totalCost: totalCost.toDecimalPlaces(2).toNumber(),
    totalExpectedDep: totalExpectedDep.toDecimalPlaces(2).toNumber(),
    totalClientDep: totalClientDep.toDecimalPlaces(2).toNumber(),
    totalVariance: totalClientDep.minus(totalExpectedDep).toDecimalPlaces(2).toNumber(),
    totalCarryingAmount: totalCarryingAmount.toDecimalPlaces(2).toNumber(),
    prematureRdCapitalizationAmount,
  };
}

// ----------------------------------------------------------------------------
// M, N, O. Working Papers, Findings & Completion Gate
// ----------------------------------------------------------------------------
export interface WorkingPaper {
  id: string;
  refCode: string;
  title: string;
  isaRef: string;
  preparerUid: string;
  preparerName: string;
  reviewerUid?: string;
  reviewerName?: string;
  status: 'Draft' | 'Ready for Review' | 'Reviewed & Approved';
  conclusion: string;
  evidenceRefs: string[];
  reviewNotes: string[];
  updatedAt: string;
}

export interface AuditAdjustmentLine {
  accountCode: string;
  accountName: string;
  fsCategory: FsCategory;
  debit: number;
  credit: number;
}

export type AuditFindingStatus =
  | 'Open'
  | 'Management Responded'
  | 'Adjusted'
  | 'Waived'
  | 'Adjusted / Resolved';

export interface AuditFinding {
  id: string;
  title: string;
  standardRef?: string;
  riskClassification: 'High' | 'Medium' | 'Low';
  rootCause: string;
  financialImpact: number;
  proposedAdjustment: string;
  proposedFixSummary?: string;
  fixCategory?: 'Journal Adjustment' | 'Reclassification' | 'Cutoff Reversal' | 'Provision Update' | 'Disclosure & Covenant';
  affectedAccounts?: string[];
  adjustmentLines?: AuditAdjustmentLine[];
  managementResponse: string;
  status: AuditFindingStatus;
  evidenceRef: string;
  isBooked?: boolean;
}

export interface CovenantBreachNote {
  id: string;
  covenant: string;
  required: string;
  actual: string;
  severity: 'High' | 'Medium';
  remediationNote: string;
}

export type AuditOpinionStatus =
  | 'Unmodified Opinion Ready'
  | 'Qualified Opinion Risk'
  | 'Adverse Opinion (ISA 705.08)'
  | 'Adverse Opinion Risk'
  | 'Blocked — Resolve Controls';

export interface CompletionCheckResult {
  canComplete: boolean;
  checks: { label: string; passed: boolean; detail: string }[];
  bookedAdjustmentsTotal: number;
  unadjustedMisstatementsTotal: number;
  opinionStatus: AuditOpinionStatus;
  opinionRationale: string;
}

export function isFindingAdjusted(f: Pick<AuditFinding, 'status' | 'isBooked'>): boolean {
  return f.isBooked === true || f.status === 'Adjusted' || f.status === 'Adjusted / Resolved';
}

export function evaluateCompletionGate(params: {
  trialBalanceBalanced: boolean;
  materialityDocumented: boolean;
  workingPapers: WorkingPaper[];
  findings: AuditFinding[];
  requireIndependentReview: boolean;
  overallMateriality?: number;
  performanceMateriality?: number;
  covenantBreachesCount?: number;
}): CompletionCheckResult {
  const checks: { label: string; passed: boolean; detail: string }[] = [];

  checks.push({
    label: 'Trial Balance Reconciliation',
    passed: params.trialBalanceBalanced,
    detail: params.trialBalanceBalanced
      ? 'Debits equal credits with zero unadjusted variance (0.00).'
      : 'Trial Balance is unbalanced or missing — resolve variance before sign-off.',
  });

  checks.push({
    label: 'ISA 320 Materiality Documented',
    passed: params.materialityDocumented,
    detail: params.materialityDocumented
      ? 'Overall, performance, and clearly trivial materiality benchmarks recorded.'
      : 'Materiality benchmark must be set.',
  });

  const unapprovedWps = params.workingPapers.filter((w) => w.status !== 'Reviewed & Approved');
  checks.push({
    label: 'All Working Papers Approved',
    passed: params.workingPapers.length > 0 && unapprovedWps.length === 0,
    detail:
      params.workingPapers.length === 0
        ? 'No working papers documented.'
        : unapprovedWps.length === 0
        ? `All ${params.workingPapers.length} working papers approved.`
        : `${unapprovedWps.length} working paper(s) still awaiting approval.`,
  });

  const selfReviewed = params.workingPapers.filter(
    (w) => w.status === 'Reviewed & Approved' && w.reviewerUid && w.reviewerUid === w.preparerUid
  );
  checks.push({
    label: 'Independent Review Control (Preparer ≠ Reviewer)',
    passed: !params.requireIndependentReview || selfReviewed.length === 0,
    detail:
      selfReviewed.length === 0
        ? 'Every approved working paper was independently reviewed.'
        : `${selfReviewed.length} working paper(s) violate independent review separation.`,
  });

  const openHighFindings = params.findings.filter(
    (f) => f.riskClassification === 'High' && !isFindingAdjusted(f)
  );
  checks.push({
    label: 'Zero Unresolved High-Risk Findings',
    passed: openHighFindings.length === 0,
    detail:
      openHighFindings.length === 0
        ? 'All high-risk audit findings resolved or adjusted.'
        : `${openHighFindings.length} high-risk finding(s) remain unadjusted.`,
  });

  const bookedAdjustmentsTotal = params.findings
    .filter((f) => isFindingAdjusted(f))
    .reduce((acc, f) => acc.plus(Math.abs(f.financialImpact || 0)), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();

  const unadjustedMisstatementsTotal = params.findings
    .filter((f) => !isFindingAdjusted(f))
    .reduce((acc, f) => acc.plus(Math.abs(f.financialImpact || 0)), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();

  const om = params.overallMateriality ?? 0;
  const pm = params.performanceMateriality ?? 0;

  if (om > 0 || pm > 0) {
    const threshold = pm > 0 ? pm : om;
    const withinMat = unadjustedMisstatementsTotal < threshold;
    checks.push({
      label: 'ISA 450 Unadjusted Misstatements vs. Materiality',
      passed: withinMat,
      detail: withinMat
        ? `Aggregate unadjusted differences (${unadjustedMisstatementsTotal.toLocaleString()}) are below Performance Materiality (${threshold.toLocaleString()}).`
        : `Unadjusted differences (${unadjustedMisstatementsTotal.toLocaleString()}) exceed ${
            om > 0 && unadjustedMisstatementsTotal >= om ? `Overall Materiality (${om.toLocaleString()})` : `Performance Materiality (${threshold.toLocaleString()})`
          } — book adjustments in Final Fixing Studio or modify audit opinion.`,
    });
  }

  const covenantCount = params.covenantBreachesCount ?? 0;
  if (covenantCount > 0) {
    const hasCovenantResolved = params.findings.some(
      (f) => f.fixCategory === 'Disclosure & Covenant' && isFindingAdjusted(f)
    );
    checks.push({
      label: 'IAS 1 Debt Covenant & Going-Concern Disclosure',
      passed: hasCovenantResolved,
      detail: hasCovenantResolved
        ? 'Debt covenant reclassification and going-concern note applied.'
        : `${covenantCount} debt covenant breach(es) require IAS 1 current-liability reclassification and going-concern disclosure.`,
    });
  }

  const canComplete = checks.every((c) => c.passed);
  let opinionStatus: AuditOpinionStatus = 'Unmodified Opinion Ready';
  let opinionRationale =
    'All completion controls passed, Trial Balance is balanced, and unadjusted misstatements remain below materiality.';

  if (!canComplete) {
    const omMultiple = om > 0 ? (unadjustedMisstatementsTotal / om).toFixed(1) : '0.0';
    if (
      om > 0 &&
      unadjustedMisstatementsTotal >= om &&
      (unadjustedMisstatementsTotal >= om * 2 || (openHighFindings.length >= 2 && covenantCount > 0))
    ) {
      opinionStatus = 'Adverse Opinion (ISA 705.08)';
      opinionRationale = `Pervasive unadjusted misstatements (${unadjustedMisstatementsTotal.toLocaleString()}, ${omMultiple}x Overall Materiality of ${om.toLocaleString()}) span multiple financial statement areas${
        covenantCount > 0 ? ' alongside an active debt covenant Event of Default (IAS 1.74)' : ''
      }. Apply adjusting entries in Final Fixing Studio or issue an Adverse Opinion under ISA 705.08.`;
    } else if ((om > 0 && unadjustedMisstatementsTotal >= om) || openHighFindings.length > 0 || covenantCount > 0) {
      opinionStatus = 'Qualified Opinion Risk';
      opinionRationale = `Material unadjusted misstatements (${unadjustedMisstatementsTotal.toLocaleString()}) or unresolved high-risk exceptions remain. Apply fixes in Final Fixing Studio or issue a Qualified Opinion (ISA 705).`;
    } else {
      opinionStatus = 'Blocked — Resolve Controls';
      opinionRationale = 'Administrative completion gates (Trial Balance balance, materiality, or working paper approvals) must be cleared before sign-off.';
    }
  }

  return {
    canComplete,
    checks,
    bookedAdjustmentsTotal,
    unadjustedMisstatementsTotal,
    opinionStatus,
    opinionRationale,
  };
}

// ----------------------------------------------------------------------------
// P. Automated Audit Scanner & Anomaly Engine (Uploaded Files + Engagement Data)
// ----------------------------------------------------------------------------
export type AuditIssueSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type AuditIssueCategory =
  | 'Duplicate'
  | 'Missing Data'
  | 'Statistical Outlier'
  | 'Variance Breach'
  | 'Reconciliation';

export interface AutomatedAuditIssue {
  id: string;
  sourceName: string;
  rowRef: string;
  title: string;
  category: AuditIssueCategory;
  severity: AuditIssueSeverity;
  amountImpact: number;
  ruleTriggered: string;
  evidenceDetail: string;
  recommendedProcedure: string;
  rowSnapshot: Record<string, string | number | null>;
}

export interface AutomatedAuditScanResult {
  sourceLabel: string;
  scannedRowCount: number;
  riskScore: number; // 0-100
  riskBand: 'Low' | 'Moderate' | 'Elevated' | 'Critical';
  countsBySeverity: Record<AuditIssueSeverity, number>;
  countsByCategory: Record<AuditIssueCategory, number>;
  issues: AutomatedAuditIssue[];
  scannedAt: string;
}

export function runAutomatedAuditScan(params: {
  sourceLabel: string;
  headers?: string[];
  rows?: Record<string, string | number | null>[];
  trialBalance?: TrialBalanceRow[];
  journals?: JournalEntry[];
  payables?: PayableInvoice[];
  inventory?: InventoryItem[];
  fixedAssets?: FixedAssetItem[];
  findings?: AuditFinding[];
  performanceMateriality?: number;
}): AutomatedAuditScanResult {
  const issues: AutomatedAuditIssue[] = [];
  const pm = params.performanceMateriality ?? 25000;
  let scannedRowCount = 0;

  const pushIssue = (item: Omit<AutomatedAuditIssue, 'id'>) => {
    issues.push({
      ...item,
      id: `SCAN-${String(issues.length + 1).padStart(3, '0')}`,
    });
  };

  // MODE A: Scan arbitrary uploaded tabular file (Excel / CSV / PDF / Word tables)
  if (params.rows && params.rows.length > 0 && params.headers && params.headers.length > 0) {
    const { headers, rows, sourceLabel } = params;
    scannedRowCount = rows.length;

    // 1. Duplicate Row Detection
    const seenRowSig = new Map<string, number>();
    rows.forEach((row, idx) => {
      const sig = headers
        .map((h) => String(row[h] ?? '').trim().toLowerCase())
        .join('|');
      if (!sig.replace(/\|/g, '')) return;
      const firstIdx = seenRowSig.get(sig);
      if (firstIdx !== undefined) {
        const numericVals = headers.map((h) => (typeof row[h] === 'number' ? Math.abs(row[h] as number) : 0));
        const maxAmt = Math.max(0, ...numericVals);
        pushIssue({
          sourceName: sourceLabel,
          rowRef: `Row ${idx + 2} (matches Row ${firstIdx + 2})`,
          title: 'Duplicate Record Detected',
          category: 'Duplicate',
          severity: maxAmt >= pm ? 'Critical' : maxAmt > 0 ? 'High' : 'Medium',
          amountImpact: maxAmt,
          ruleTriggered: 'Exact Duplicate Row Match',
          evidenceDetail: `Row ${idx + 2} contains identical field values to Row ${firstIdx + 2}. Potential double-posting or duplicate invoice.`,
          recommendedProcedure: 'Inspect source vouchers for both rows and confirm whether one entry requires reversal.',
          rowSnapshot: row,
        });
      } else {
        seenRowSig.set(sig, idx);
      }
    });

    // 2. Missing / Null / Blank Value Detection
    rows.forEach((row, idx) => {
      const missingCols = headers.filter((h) => row[h] === null || row[h] === undefined || String(row[h]).trim() === '');
      if (missingCols.length > 0 && missingCols.length < headers.length) {
        pushIssue({
          sourceName: sourceLabel,
          rowRef: `Row ${idx + 2}`,
          title: `Missing Value(s) in ${missingCols.slice(0, 2).join(', ')}`,
          category: 'Missing Data',
          severity: missingCols.length >= 2 ? 'High' : 'Medium',
          amountImpact: 0,
          ruleTriggered: 'Completeness & Null Field Check',
          evidenceDetail: `${missingCols.length} required column(s) blank/null: ${missingCols.join(', ')}.`,
          recommendedProcedure: 'Obtain complete source fields from client before relying on record for substantive testing.',
          rowSnapshot: row,
        });
      }
    });

    // 3. Statistical Outliers (Z-Score & IQR) + Round-Number Screening per numeric column
    for (const col of headers) {
      const colEntries: { idx: number; val: number; row: Record<string, string | number | null> }[] = [];
      rows.forEach((row, idx) => {
        const v = row[col];
        if (typeof v === 'number' && Number.isFinite(v)) {
          colEntries.push({ idx, val: v, row });
        }
      });
      if (colEntries.length < 4) continue;

      const vals = colEntries.map((e) => e.val);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (vals.length - 1);
      const stdDev = Math.sqrt(variance);
      const sorted = [...vals].sort((a, b) => a - b);
      const q1 = sorted[Math.floor(sorted.length * 0.25)];
      const q3 = sorted[Math.floor(sorted.length * 0.75)];
      const iqr = q3 - q1;
      const upperFence = q3 + 1.5 * iqr;
      const lowerFence = q1 - 1.5 * iqr;

      for (const entry of colEntries) {
        const z = stdDev > 0 ? Math.abs((entry.val - mean) / stdDev) : 0;
        const outsideIqr = iqr > 0 && (entry.val > upperFence || entry.val < lowerFence);
        if (z >= 2.2 || (outsideIqr && Math.abs(entry.val) >= Math.max(1000, mean * 2))) {
          pushIssue({
            sourceName: sourceLabel,
            rowRef: `Row ${entry.idx + 2} · ${col}`,
            title: `Statistical Outlier in "${col}" (${entry.val.toLocaleString()})`,
            category: 'Statistical Outlier',
            severity: z >= 3.0 || Math.abs(entry.val) >= pm * 2 ? 'Critical' : 'High',
            amountImpact: Math.abs(entry.val),
            ruleTriggered: `Z-Score = ${z.toFixed(2)} | Tukey IQR Fence [${lowerFence.toFixed(0)}, ${upperFence.toFixed(0)}]`,
            evidenceDetail: `Value ${entry.val.toLocaleString()} deviates ${z.toFixed(2)} standard deviations from column mean (${mean.toFixed(2)}).`,
            recommendedProcedure: 'Vouch transaction to supporting third-party invoice, contract, or bank settlement.',
            rowSnapshot: entry.row,
          });
        } else if (Math.abs(entry.val) >= 5000 && Math.abs(entry.val) % 1000 === 0 && !/year|id|code/i.test(col)) {
          pushIssue({
            sourceName: sourceLabel,
            rowRef: `Row ${entry.idx + 2} · ${col}`,
            title: `Exact Round-Thousand Amount (${entry.val.toLocaleString()})`,
            category: 'Reconciliation',
            severity: Math.abs(entry.val) >= pm ? 'Medium' : 'Low',
            amountImpact: Math.abs(entry.val),
            ruleTriggered: 'ISA 240 Round-Sum / Estimation Screening',
            evidenceDetail: `Exact multiple of 1,000 in "${col}" — frequently associated with manual top-side estimates or accruals.`,
            recommendedProcedure: 'Verify underlying calculation sheet or approval memo supporting the round estimate.',
            rowSnapshot: entry.row,
          });
        }
      }
    }

    // 4. Debit/Credit Reconciliation Check if Debit & Credit columns exist
    const drCol = headers.find((h) => /^debit$|\bdr\b/i.test(h));
    const crCol = headers.find((h) => /^credit$|\bcr\b/i.test(h));
    if (drCol && crCol) {
      let totDr = new Decimal(0);
      let totCr = new Decimal(0);
      rows.forEach((r) => {
        if (typeof r[drCol] === 'number') totDr = totDr.plus(r[drCol] as number);
        if (typeof r[crCol] === 'number') totCr = totCr.plus(r[crCol] as number);
      });
      const diff = totDr.minus(totCr).abs();
      if (diff.gt(0.01)) {
        pushIssue({
          sourceName: sourceLabel,
          rowRef: 'Summary Total',
          title: `Debit / Credit Reconciliation Mismatch (${diff.toFixed(2)})`,
          category: 'Reconciliation',
          severity: 'Critical',
          amountImpact: diff.toNumber(),
          ruleTriggered: 'Trial Balance Equilibrium Control (Debits = Credits)',
          evidenceDetail: `Total Debits (${totDr.toFixed(2)}) do not equal Total Credits (${totCr.toFixed(2)}); out-of-balance variance of ${diff.toFixed(2)}.`,
          recommendedProcedure: 'Obtain corrected balanced trial balance extract from client ERP; never force-balance.',
          rowSnapshot: { TotalDebits: totDr.toNumber(), TotalCredits: totCr.toNumber(), Variance: diff.toNumber() },
        });
      }
    }
  } else {
    // MODE B: Full Engagement Automated Scan (Trial Balance + ISA 240 Journals + Payables + Inventory + Fixed Assets)
    const tb = params.trialBalance ?? [];
    const jList = params.journals ?? [];
    const apList = params.payables ?? [];
    const invList = params.inventory ?? [];
    const faList = params.fixedAssets ?? [];
    scannedRowCount = tb.length + jList.length + apList.length + invList.length + faList.length;

    // 1. Trial Balance Equilibrium, Unmapped & YoY Variance Breaches
    const tbCheck = validateTrialBalance(tb);
    if (!tbCheck.isBalanced && tb.length > 0) {
      pushIssue({
        sourceName: 'Trial Balance',
        rowRef: 'TB Control Total',
        title: `Trial Balance Out of Balance (${Math.abs(tbCheck.difference).toLocaleString()})`,
        category: 'Reconciliation',
        severity: 'Critical',
        amountImpact: Math.abs(tbCheck.difference),
        ruleTriggered: 'ISA 500 Debit = Credit Equilibrium',
        evidenceDetail: `Debits (${tbCheck.totalDebits.toLocaleString()}) minus Credits (${tbCheck.totalCredits.toLocaleString()}) = ${tbCheck.difference.toLocaleString()}.`,
        recommendedProcedure: 'Request reconciled general ledger trial balance before compiling financial statements.',
        rowSnapshot: { TotalDebits: tbCheck.totalDebits, TotalCredits: tbCheck.totalCredits, Difference: tbCheck.difference },
      });
    }
    tbCheck.unmappedAccounts.forEach((u) => {
      pushIssue({
        sourceName: 'Trial Balance',
        rowRef: u.accountCode,
        title: `Unmapped GL Account: ${u.accountName}`,
        category: 'Missing Data',
        severity: 'Medium',
        amountImpact: Math.abs(u.debit - u.credit),
        ruleTriggered: 'Financial Statement Mapping Completeness',
        evidenceDetail: `Account ${u.accountCode} (${u.accountName}) has no FS line mapping and is excluded from compiled statements.`,
        recommendedProcedure: 'Assign appropriate IAS 1 financial statement category in Trial Balance tab.',
        rowSnapshot: { AccountCode: u.accountCode, AccountName: u.accountName, Debit: u.debit, Credit: u.credit },
      });
    });
    tb.forEach((r) => {
      const cy = r.debit - r.credit;
      const py = r.priorYearNet || 0;
      const diff = Math.abs(cy - py);
      const pct = py !== 0 ? (diff / Math.abs(py)) * 100 : 0;
      if (diff >= pm * 2 && pct >= 20) {
        pushIssue({
          sourceName: 'Trial Balance (ISA 520)',
          rowRef: r.accountCode,
          title: `Material YoY Variance on ${r.accountName} (${pct.toFixed(1)}%)`,
          category: 'Variance Breach',
          severity: diff >= pm * 5 ? 'High' : 'Medium',
          amountImpact: diff,
          ruleTriggered: `ISA 520 Variance ≥ 2× Performance Materiality (${(pm * 2).toLocaleString()}) & ≥ 20%`,
          evidenceDetail: `Current Net ${cy.toLocaleString()} vs Prior Year ${py.toLocaleString()} (Δ ${diff.toLocaleString()}, ${pct.toFixed(1)}%).`,
          recommendedProcedure: 'Obtain corroborated management explanation and inspect underlying sub-ledger movement.',
          rowSnapshot: { AccountCode: r.accountCode, AccountName: r.accountName, CurrentNet: cy, PriorYearNet: py, VariancePct: Number(pct.toFixed(1)) },
        });
      }
    });

    // 2. ISA 240 Flagged Journals
    const flaggedJ = runISA240JournalTests(jList, pm);
    flaggedJ.forEach((fj) => {
      const isDup = fj.riskIndicators.some((r) => r.toLowerCase().includes('duplicate'));
      pushIssue({
        sourceName: 'ISA 240 Journals',
        rowRef: fj.entry.id,
        title: `${fj.entry.id}: ${fj.entry.accountName} (${fj.entry.amount.toLocaleString()})`,
        category: isDup ? 'Duplicate' : 'Statistical Outlier',
        severity: fj.severity === 'High' && fj.entry.amount >= pm ? 'Critical' : fj.severity,
        amountImpact: Math.abs(fj.entry.amount),
        ruleTriggered: `${fj.riskIndicators.length} ISA 240 Risk Indicator(s)`,
        evidenceDetail: fj.riskIndicators.join(' '),
        recommendedProcedure: 'Inspect manual journal approval, posting timestamp, and supporting third-party evidence.',
        rowSnapshot: {
          JournalID: fj.entry.id,
          Date: fj.entry.postingDate,
          Account: `${fj.entry.accountCode} ${fj.entry.accountName}`,
          CounterAccount: fj.entry.counterAccount,
          Amount: fj.entry.amount,
          PostedBy: fj.entry.postedBy,
          Description: fj.entry.description,
        },
      });
    });

    // 3. Payables Duplicate & Cut-Off Alerts
    const apRes = analyzePayables(apList);
    apRes.duplicateAlerts.forEach((dup) => {
      pushIssue({
        sourceName: 'Accounts Payable',
        rowRef: dup.invoiceNumber,
        title: `Duplicate Supplier Invoice Alert: ${dup.supplier}`,
        category: 'Duplicate',
        severity: dup.amount >= pm ? 'High' : 'Medium',
        amountImpact: dup.amount,
        ruleTriggered: 'Duplicate Supplier + Exact Amount Match',
        evidenceDetail: `Invoice ${dup.invoiceNumber} from ${dup.supplier} (${dup.amount.toLocaleString()}) matches another payable record.`,
        recommendedProcedure: 'Confirm whether invoice was double-booked or double-paid and request vendor statement.',
        rowSnapshot: { Supplier: dup.supplier, Invoice: dup.invoiceNumber, Date: dup.invoiceDate, Amount: dup.amount },
      });
    });

    // 4. Inventory Negative Stock & IAS 2 NRV
    const invRes = analyzeIAS2Inventory(invList);
    invRes.negativeStock.forEach((neg) => {
      pushIssue({
        sourceName: 'Inventory (IAS 2)',
        rowRef: neg.sku,
        title: `Negative Inventory Quantity: ${neg.description}`,
        category: 'Reconciliation',
        severity: 'High',
        amountImpact: Math.abs(neg.quantity * neg.unitCost),
        ruleTriggered: 'Physical Existence / Negative Stock Control',
        evidenceDetail: `SKU ${neg.sku} shows quantity of ${neg.quantity} units at unit cost ${neg.unitCost}.`,
        recommendedProcedure: 'Investigate unrecorded receipts, cut-off timing errors, or ERP warehouse posting errors.',
        rowSnapshot: { SKU: neg.sku, Description: neg.description, Qty: neg.quantity, UnitCost: neg.unitCost },
      });
    });

    // 5. IAS 16 Fixed Asset Depreciation Variances
    const faRes = analyzeIAS16FixedAssets(faList);
    faRes.schedule
      .filter((a) => a.hasException)
      .forEach((ex) => {
        pushIssue({
          sourceName: 'Fixed Assets (IAS 16)',
          rowRef: ex.assetId,
          title: `Depreciation Recalculation Variance: ${ex.name}`,
          category: 'Variance Breach',
          severity: Math.abs(ex.variance) >= pm ? 'High' : 'Medium',
          amountImpact: Math.abs(ex.variance),
          ruleTriggered: 'IAS 16 Independent Depreciation Recomputation',
          evidenceDetail: `Client recorded ${ex.clientDepRecorded.toLocaleString()} vs expected ${ex.expectedDepreciation.toLocaleString()} (variance ${ex.variance.toLocaleString()}).`,
          recommendedProcedure: 'Verify useful life changes, mid-year acquisition pro-rating, or posting error.',
          rowSnapshot: {
            AssetID: ex.assetId,
            Name: ex.name,
            Method: ex.method,
            ExpectedDep: ex.expectedDepreciation,
            ClientDep: ex.clientDepRecorded,
            Variance: ex.variance,
          },
        });
      });

    // 6. Active Engagement Audit Findings (Cutoff, Bank Window-Dressing, Restricted Cash, IFRS 9 ECL, IAS 2, IAS 38 R&D, Covenants)
    const activeFindings = (params.findings ?? []).filter(
      (f) => f.status !== 'Adjusted' && f.status !== 'Adjusted / Resolved' && f.status !== 'Waived'
    );
    const existingRefs = new Set(issues.map((i) => i.rowRef.toLowerCase()));
    const existingTitles = issues.map((i) => i.title.toLowerCase());

    activeFindings.forEach((f) => {
      const lowerTitle = f.title.toLowerCase();
      // Skip if already surfaced via ISA 240 flagged journal or TB imbalance check
      if (
        (f.standardRef?.includes('ISA 240') && existingTitles.some((t) => lowerTitle.includes(t.split(':')[0]))) ||
        (lowerTitle.includes('trial balance out-of-balance') && existingRefs.has('tb control total'))
      ) {
        return;
      }
      const impact = Math.abs(f.financialImpact || 0);
      const category: AuditIssueCategory =
        f.fixCategory === 'Cutoff Reversal' || f.fixCategory === 'Reclassification'
          ? 'Reconciliation'
          : f.fixCategory === 'Provision Update'
          ? 'Variance Breach'
          : f.fixCategory === 'Disclosure & Covenant'
          ? 'Missing Data'
          : 'Statistical Outlier';
      const severity: AuditIssueSeverity =
        f.riskClassification === 'High' && (impact >= pm || f.fixCategory === 'Disclosure & Covenant')
          ? 'Critical'
          : f.riskClassification;

      pushIssue({
        sourceName: f.standardRef || 'Audit Findings',
        rowRef: f.id,
        title: f.title,
        category,
        severity,
        amountImpact: impact,
        ruleTriggered: `${f.standardRef || 'ISA / IFRS'} · ${f.fixCategory || 'Substantive Audit Check'}`,
        evidenceDetail: f.rootCause,
        recommendedProcedure: f.proposedFixSummary || f.proposedAdjustment,
        rowSnapshot: {
          FindingID: f.id,
          Standard: f.standardRef || 'ISA / IFRS',
          Risk: f.riskClassification,
          FinancialImpact: impact,
          Status: f.status,
          ProposedFix: f.proposedAdjustment,
        },
      });
    });
  }

  const countsBySeverity: Record<AuditIssueSeverity, number> = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
  };
  const countsByCategory: Record<AuditIssueCategory, number> = {
    Duplicate: 0,
    'Missing Data': 0,
    'Statistical Outlier': 0,
    'Variance Breach': 0,
    Reconciliation: 0,
  };

  for (const issue of issues) {
    countsBySeverity[issue.severity] += 1;
    countsByCategory[issue.category] += 1;
  }

  const rawScore =
    countsBySeverity.Critical * 26 +
    countsBySeverity.High * 14 +
    countsBySeverity.Medium * 7 +
    countsBySeverity.Low * 3;
  const riskScore = Math.min(100, rawScore);
  const riskBand: AutomatedAuditScanResult['riskBand'] =
    riskScore >= 70 ? 'Critical' : riskScore >= 45 ? 'Elevated' : riskScore >= 20 ? 'Moderate' : 'Low';

  const sevRank: Record<AuditIssueSeverity, number> = { Critical: 4, High: 3, Medium: 2, Low: 1 };
  issues.sort((a, b) => sevRank[b.severity] - sevRank[a.severity] || b.amountImpact - a.amountImpact);

  return {
    sourceLabel: params.sourceLabel,
    scannedRowCount,
    riskScore,
    riskBand,
    countsBySeverity,
    countsByCategory,
    issues,
    scannedAt: new Date().toISOString(),
  };
}

