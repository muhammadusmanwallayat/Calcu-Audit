import Decimal from 'decimal.js';
import type { StructuredAuditPdfExtraction } from '../engines/structuredPdfSchema';

// ============================================================================
// PURE DETERMINISTIC ACCOUNTING, THREE-COLUMN AJE, COVENANT & ISA 705 ENGINE
// Zero LLM math. Zero hardcoded company figures. Works for any uploaded pack.
// ============================================================================

export type AccountingBasis = 'unadjusted' | 'adjustedDraft' | 'unadjustedPlusSud' | 'fullyAdjusted';

export interface CanonicalEngagement {
  entityName: string;
  engagementId: string;
  currency: string;
  framework: string;
  auditPeriod: string;
  fiscalYear: string;
  partner: string;
  manager: string;
  senior: string;
  governance: string;
  overallRisk: string;
  bonusTrigger: string;
}

export interface CanonicalMateriality {
  benchmarkName: string;
  benchmarkAmount: number;
  overallMateriality: number;
  performanceMateriality: number;
  clearlyTrivial: number;
  specificMateriality: number;
}

export interface CanonicalTrialBalanceRow {
  accountCode: string;
  accountName: string;
  fsMapping: string;
  priorBalance: number;
  unadjustedBalance: number; // positive = Debit, negative = Credit
}

export interface CanonicalIsa240Journal {
  jeId: string;
  timestamp: string;
  postedBy: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  riskLevel: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  finding: string;
  linkedAje: string;
}

export interface CanonicalBankReconciliation {
  accountCode: string;
  confirmationRef?: string;
  confirmedBankBalance: number;
  depositsInTransit: {
    description: string;
    ref: string;
    amount: number;
    isWindowDressing: boolean;
  }[];
  outstandingChecks: {
    description: string;
    ref: string;
    amount: number;
  }[];
  staleChecks: {
    description: string;
    ref: string;
    amount: number;
    ageMonths?: number;
  }[];
  unadjustedGlBalance: number;
  restrictedCashItems: {
    accountCode: string;
    description: string;
    amount: number;
    standard: string;
  }[];
}

export interface CanonicalEclBucket {
  bucket: string;
  adjustedGrossAr: number;
  clientEclPct: number;
  clientEcl: number;
  auditorEclPct: number;
  auditorEcl: number;
  shortfall: number;
}

export interface CanonicalUnrecordedLiability {
  vendor: string;
  description: string;
  amount: number;
  expenseAccount: string;
  linkedAje?: string;
}

export interface CanonicalInventoryPpeItem {
  accountCode: string;
  category: string;
  bookValue: number;
  misstatementAmount: number;
  type: 'shrinkage' | 'nrv' | 'wip_overhead' | 'ppe_repairs' | 'other';
  finding: string;
  linkedAje: string;
}

export interface CanonicalAuditAdjustment {
  ajeId: string;
  area: string;
  standard: string;
  description?: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  pbtImpact: number; // signed: negative reduces PBT
  revenueImpact?: number; // optional explicit override (negative reduces revenue)
  cogsImpact?: number; // optional explicit override (positive increases COGS)
  opexImpact?: number; // optional explicit override (positive increases OpEx)
  cashImpact?: number;
  clientStatus: 'Booked' | 'Unadjusted';
  /** Optional explicit multi-leg breakdown if an AJE hits >2 GL accounts */
  legs?: { accountCode: string; debit: number; credit: number }[];
}

export interface CanonicalCovenants {
  lenderName: string;
  loanAccountCode: string;
  loanPrincipal: number;
  minInterestCoverage: number | null;
  minUnrestrictedCash: number | null;
  maxDebtToEquity?: number | null;
  relatedPartyProhibited: boolean;
  relatedPartyLoanAccount: string;
  relatedPartyLoanAmount: number;
  unrecordedPayablesCashDrain: number;
  totalDepreciationAmortization?: number;
}

export interface NormalizedAuditExtraction {
  engagement: CanonicalEngagement;
  materiality: CanonicalMateriality;
  trialBalance: CanonicalTrialBalanceRow[];
  isa240Journals: CanonicalIsa240Journal[];
  bankReconciliation?: CanonicalBankReconciliation;
  eclAgingMatrix: CanonicalEclBucket[];
  unrecordedLiabilities: CanonicalUnrecordedLiability[];
  inventoryAndPpe: CanonicalInventoryPpeItem[];
  auditAdjustments: CanonicalAuditAdjustment[];
  covenants?: CanonicalCovenants;
}

export interface FinancialColumnSnapshot {
  basis: AccountingBasis;
  label: string;
  // Income Statement
  revenue: number;
  costOfSales: number;
  grossProfit: number;
  operatingExpenses: number;
  ebit: number;
  ebitda: number;
  interestExpense: number; // Strictly 7010-7049
  fxAndOtherFinance: number; // Strictly 7050-7099
  netFinanceCosts: number;
  pbt: number;
  incomeTaxExpense: number;
  netProfit: number;
  // Balance Sheet
  unrestrictedCash: number;
  restrictedCashNonCurrent: number;
  netTradeReceivables: number;
  netInventory: number;
  otherCurrentAssets: number;
  currentAssets: number;
  nonCurrentAssets: number;
  totalAssets: number;
  tradePayables: number;
  shortTermDebt: number;
  reclassifiedDebtIAS1_74: number;
  otherCurrentLiabilities: number;
  currentLiabilities: number;
  nonCurrentDebt: number;
  otherNonCurrentLiabilities: number;
  totalDebt: number;
  totalLiabilities: number;
  totalEquity: number;
  workingCapital: number;
  postPayablesCash: number;
  glNetVariance: number;
  // Ratios (null ONLY if denominator === 0)
  grossMarginPct: number | null;
  ebitMarginPct: number | null;
  ebitdaMarginPct: number | null;
  netMarginPct: number | null;
  currentRatio: number | null;
  quickRatio: number | null;
  interestCoverage: number | null;
  dso: number | null;
  dio: number | null;
  dpo: number | null;
  debtToEquity: number | null;
  liabilitiesToEquity: number | null;
  roe: number | null;
  roa: number | null;
  assetTurnover: number | null;
}

export type AuditOpinionType =
  | 'Adverse Opinion (ISA 705.08)'
  | 'Qualified Opinion (ISA 705.07)'
  | 'Unmodified Opinion';

export interface CovenantCheckLine {
  id: string;
  name: string;
  threshold: string;
  unadjusted: string;
  adjusted: string;
  status: 'Compliant' | 'Borderline' | 'Breach' | 'Event of Default';
  detail: string;
}

export interface AccountingEngineResult {
  engagement: CanonicalEngagement;
  materiality: CanonicalMateriality;
  trialBalance: CanonicalTrialBalanceRow[];
  trialBalanceVariance: number;
  isa240FlaggedCount: number;
  bookedAJEsCount: number;
  unbookedAJEsCount: number;
  bookedAJEsPbtImpact: number;
  unbookedAJEsPbtImpact: number;
  totalAJEsPbtImpact: number;
  unbookedMultipleOfOM: number;
  adjustedDraftPBT: number;
  unadjusted: FinancialColumnSnapshot;
  adjustedDraft: FinancialColumnSnapshot;
  unadjustedPlusSud: FinancialColumnSnapshot;
  fullyAdjusted: FinancialColumnSnapshot;
  bankRec: {
    confirmedBankBalance: number;
    validDepositsInTransit: number;
    windowDressingDeposit: number;
    outstandingChecksTotal: number;
    staleChecksTotal: number;
    restrictedCash: number;
    unadjustedGlBalance: number;
  };
  ecl: {
    totalGrossAr: number;
    clientEcl: number;
    auditorEcl: number;
    shortfall: number;
  };
  inventory: {
    shrinkage: number;
    nrvWriteDown: number;
    wipOverhead: number;
    ppeRepairs: number;
    totalAje14: number;
    totalBookValue: number;
  };
  covenants: {
    lenderName: string;
    relatedPartyLoan: number;
    reclassifiedDebtIAS1_74: number;
    eventOfDefault: boolean;
    hasCovenantBreach: boolean;
    postPayablesCash: number;
    checks: CovenantCheckLine[];
  };
  opinion: AuditOpinionType;
  opinionRationale: string;
}

function glCodeNumber(code: string): number {
  const m = String(code || '').match(/\d{4}/);
  return m ? Number(m[0]) : NaN;
}

function round2(d: Decimal): number {
  const n = d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  return Object.is(n, -0) || Math.abs(n) < 1e-9 ? 0 : n;
}

function safeDivPct(num: Decimal, den: Decimal): number | null {
  if (den.abs().lt(1e-9)) return null;
  return round2(num.div(den).mul(100));
}

function safeDivRatio(num: Decimal, den: Decimal): number | null {
  if (den.abs().lt(1e-9)) return null;
  return round2(num.div(den));
}

function safeDivDays(num: Decimal, den: Decimal): number | null {
  if (den.abs().lt(1e-9)) return null;
  return new Decimal(num.div(den).mul(365)).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber();
}

function extractPrimaryGlCode(raw: string): string {
  const m = String(raw || '').match(/\d{4}/);
  return m ? m[0] : String(raw || '').trim();
}

function extractAllGlCodes(raw: string): string[] {
  const matches = String(raw || '').match(/\d{4}/g);
  return matches ? Array.from(new Set(matches)) : [];
}

/**
 * Applies a subset of double-entry AJEs onto a signed GL balance map (Debit > 0, Credit < 0).
 * Handles:
 *  1) Explicit multi-leg `legs[]`
 *  2) Multi-account unrecorded liability splits via `unrecordedLiabilities[].expenseAccount`
 *  3) Sales cutoff reversals where `amount > |pbtImpact|` implies automatic COGS/Inventory reversal
 *  4) Standard 2-leg DR/CR postings
 */
function applyAjesToGlLedger(
  baseRows: CanonicalTrialBalanceRow[],
  ajes: CanonicalAuditAdjustment[],
  unrecordedLiabilities: CanonicalUnrecordedLiability[]
): Map<string, Decimal> {
  const ledger = new Map<string, Decimal>();
  for (const r of baseRows) {
    const code = extractPrimaryGlCode(r.accountCode);
    const prev = ledger.get(code) ?? new Decimal(0);
    ledger.set(code, prev.plus(r.unadjustedBalance));
  }

  const post = (code: string, signedDelta: Decimal) => {
    if (!code || signedDelta.abs().lt(1e-9)) return;
    const prev = ledger.get(code) ?? new Decimal(0);
    ledger.set(code, prev.plus(signedDelta));
  };

  const unrecTotal = unrecordedLiabilities.reduce((s, u) => s.plus(u.amount), new Decimal(0));

  for (const aje of ajes) {
    // 1. Explicit multi-leg journal lines take top precedence
    if (aje.legs && aje.legs.length >= 2) {
      for (const leg of aje.legs) {
        const code = extractPrimaryGlCode(leg.accountCode);
        post(code, new Decimal(leg.debit || 0).minus(leg.credit || 0));
      }
      continue;
    }

    const amt = new Decimal(Math.abs(aje.amount || 0));
    const drCodes = extractAllGlCodes(aje.debitAccount);
    const crCodes = extractAllGlCodes(aje.creditAccount);
    const drPrimary = drCodes[0] || '';
    const crPrimary = crCodes[0] || '';
    const drNum = glCodeNumber(drPrimary);
    const crNum = glCodeNumber(crPrimary);

    // 2. Check if this AJE is an unrecorded liabilities multi-account split (e.g., COGS 5010 + G&A 6210 -> AP 2010)
    const linkedUnrec = unrecordedLiabilities.filter(
      (u) => u.linkedAje && u.linkedAje.toLowerCase() === aje.ajeId.toLowerCase()
    );
    const matchingUnrec =
      linkedUnrec.length > 0
        ? linkedUnrec
        : unrecordedLiabilities.length > 0 &&
          (drCodes.length > 1 || /unrecorded|payables|cutoff/i.test(`${aje.area} ${aje.description || ''}`)) &&
          unrecTotal.minus(amt).abs().lt(1)
        ? unrecordedLiabilities
        : [];

    if (matchingUnrec.length > 0 && crPrimary) {
      let allocated = new Decimal(0);
      for (const item of matchingUnrec) {
        const expCode = extractPrimaryGlCode(item.expenseAccount || drPrimary || '6210');
        const itemAmt = new Decimal(item.amount);
        post(expCode, itemAmt);
        allocated = allocated.plus(itemAmt);
      }
      const remainder = amt.minus(allocated);
      if (remainder.abs().gt(0.01) && drPrimary) {
        post(drPrimary, remainder);
      }
      post(crPrimary, amt.negated());
      continue;
    }

    // 3. Revenue cutoff / returns reversal with implied COGS + Inventory leg
    // e.g. DR 4010 $620,000 / CR 1110 $620,000 with pbtImpact = -$330,000 -> DR 1230 $290,000 / CR 5010 $290,000
    const isRevenueDebit = !isNaN(drNum) && drNum >= 4000 && drNum <= 4999;
    if (isRevenueDebit && drPrimary && crPrimary) {
      post(drPrimary, amt);
      post(crPrimary, amt.negated());

      const explicitCogsRev =
        aje.cogsImpact !== undefined && aje.cogsImpact < 0
          ? new Decimal(Math.abs(aje.cogsImpact))
          : Math.abs(aje.pbtImpact || 0) > 0 && amt.minus(Math.abs(aje.pbtImpact)).gt(0.01)
          ? amt.minus(Math.abs(aje.pbtImpact))
          : new Decimal(0);

      if (explicitCogsRev.gt(0.01)) {
        // Restore Inventory (1230 or first 12xx in TB) and credit Cost of Sales (5010 or first 5xxx in TB)
        const invCode =
          baseRows.find((r) => glCodeNumber(r.accountCode) === 1230)?.accountCode ||
          baseRows.find((r) => {
            const n = glCodeNumber(r.accountCode);
            return n >= 1200 && n <= 1299 && r.unadjustedBalance >= 0;
          })?.accountCode ||
          '1230';
        const cogsCode =
          baseRows.find((r) => glCodeNumber(r.accountCode) === 5010)?.accountCode ||
          baseRows.find((r) => {
            const n = glCodeNumber(r.accountCode);
            return n >= 5000 && n <= 5999;
          })?.accountCode ||
          '5010';
        post(extractPrimaryGlCode(invCode), explicitCogsRev);
        post(extractPrimaryGlCode(cogsCode), explicitCogsRev.negated());
      }
      continue;
    }

    // 4. Explicit COGS / OpEx / Revenue overrides when debit/credit accounts are incomplete
    if (!drPrimary || !crPrimary) {
      if (aje.revenueImpact && aje.revenueImpact !== 0) {
        post('4010', new Decimal(aje.revenueImpact).negated());
        post('1110', new Decimal(aje.revenueImpact));
      }
      if (aje.cogsImpact && aje.cogsImpact !== 0) {
        post('5010', new Decimal(aje.cogsImpact));
        post('1240', new Decimal(aje.cogsImpact).negated());
      }
      if (aje.opexImpact && aje.opexImpact !== 0) {
        post('6210', new Decimal(aje.opexImpact));
        post('2110', new Decimal(aje.opexImpact).negated());
      }
      continue;
    }

    // 5. Standard balanced 2-leg double-entry posting
    // Handle restricted cash reclass (e.g. DR 1810 Restricted Cash Non-Current / CR 1030) or debt reclass (DR 2510 / CR 2150)
    post(drPrimary, amt);
    post(crPrimary, amt.negated());
    void crNum;
  }

  return ledger;
}

/**
 * Rolls up a signed GL balance map into a complete, sign-safe FinancialColumnSnapshot.
 */
function rollUpLedgerToSnapshot(params: {
  basis: AccountingBasis;
  label: string;
  ledger: Map<string, Decimal>;
  baseRows: CanonicalTrialBalanceRow[];
  reclassifiedDebtIAS1_74: number;
  unrecordedPayablesCashDrain: number;
  explicitDA?: number;
  include1030InUnrestricted?: boolean;
}): FinancialColumnSnapshot {
  const { ledger, baseRows } = params;
  const nameByCode = new Map<string, string>();
  const mappingByCode = new Map<string, string>();
  for (const r of baseRows) {
    const code = extractPrimaryGlCode(r.accountCode);
    nameByCode.set(code, r.accountName.toLowerCase());
    mappingByCode.set(code, r.fsMapping.toLowerCase());
  }

  let revSigned = new Decimal(0);
  let cogs = new Decimal(0);
  let opex = new Decimal(0);
  let interest = new Decimal(0);
  let fxOther = new Decimal(0);
  let tax = new Decimal(0);
  let inferredDA = new Decimal(0);

  let unrestrictedCash = new Decimal(0);
  let restrictedCashNonCurrent = new Decimal(0);
  let netAr = new Decimal(0);
  let netInv = new Decimal(0);
  let otherCurrentAssets = new Decimal(0);
  let nonCurrentAssets = new Decimal(0);

  let tradePayables = new Decimal(0);
  let shortTermDebt = new Decimal(0);
  let otherCurrentLiab = new Decimal(0);
  let nonCurrentDebt = new Decimal(0);
  let otherNonCurrentLiab = new Decimal(0);
  let openingEquity = new Decimal(0);
  let glNetSum = new Decimal(0);

  for (const [code, bal] of ledger.entries()) {
    glNetSum = glNetSum.plus(bal);
    const n = glCodeNumber(code);
    const name = nameByCode.get(code) || '';
    const mapStr = mappingByCode.get(code) || '';

    if (isNaN(n)) continue;

    // INCOME STATEMENT (4000-8999)
    if (n >= 4000 && n <= 4999) {
      revSigned = revSigned.plus(bal); // Credit is negative -> negated gives positive revenue
    } else if (n >= 5000 && n <= 5999) {
      cogs = cogs.plus(bal);
      if (/depreciat|amortiz/.test(name)) inferredDA = inferredDA.plus(bal);
    } else if (n >= 6000 && n <= 6999) {
      opex = opex.plus(bal);
      if (/depreciat|amortiz/.test(name)) inferredDA = inferredDA.plus(bal);
    } else if (n >= 7010 && n <= 7049) {
      interest = interest.plus(bal);
    } else if (n >= 7000 && n <= 7009) {
      interest = interest.plus(bal);
    } else if (n >= 7050 && n <= 7999) {
      fxOther = fxOther.plus(bal);
    } else if (n >= 8000 && n <= 8999) {
      tax = tax.plus(bal);
    }
    // BALANCE SHEET ASSETS (1000-1999)
    else if (n >= 1000 && n <= 1029) {
      if (
        /restricted\s*cash|litigation\s*hold|non[- ]?current\s*restricted|pledged\s*collateral/.test(name) &&
        !/unrestricted|payroll|tax\s*escrow|operating/.test(name)
      ) {
        restrictedCashNonCurrent = restrictedCashNonCurrent.plus(bal);
      } else {
        unrestrictedCash = unrestrictedCash.plus(bal);
      }
    } else if (n >= 1030 && n <= 1039) {
      if (params.include1030InUnrestricted) {
        unrestrictedCash = unrestrictedCash.plus(bal);
      } else {
        restrictedCashNonCurrent = restrictedCashNonCurrent.plus(bal);
      }
    } else if (n >= 1040 && n <= 1099) {
      unrestrictedCash = unrestrictedCash.plus(bal);
    } else if (n >= 1100 && n <= 1149) {
      if (/officer|related|ceo|director|loan/.test(name)) {
        otherCurrentAssets = otherCurrentAssets.plus(bal);
      } else {
        netAr = netAr.plus(bal);
      }
    } else if (n >= 1150 && n <= 1199) {
      otherCurrentAssets = otherCurrentAssets.plus(bal);
    } else if (n >= 1200 && n <= 1299) {
      netInv = netInv.plus(bal);
    } else if (n >= 1300 && n <= 1499) {
      otherCurrentAssets = otherCurrentAssets.plus(bal);
    } else if (n >= 1500 && n <= 1999) {
      if (/restricted/.test(name) || /restricted/.test(mapStr) || n === 1810 || n === 1910) {
        restrictedCashNonCurrent = restrictedCashNonCurrent.plus(bal);
      } else {
        nonCurrentAssets = nonCurrentAssets.plus(bal);
      }
    }
    // BALANCE SHEET LIABILITIES (2000-2999) — Credit balances are negative, negate for positive display
    else if (n >= 2000 && n <= 2049) {
      tradePayables = tradePayables.plus(bal.negated());
    } else if (
      (n >= 2400 && n <= 2499) ||
      (n >= 2050 &&
        n <= 2399 &&
        /debt|loan|borrowing|line of credit|revolver|overdraft|lease.*current|current portion/i.test(name) &&
        !/deferred\s*rev|contract\s*liab|unearned|tax\s*pay|payroll/i.test(name))
    ) {
      shortTermDebt = shortTermDebt.plus(bal.negated());
    } else if (n >= 2050 && n <= 2499) {
      otherCurrentLiab = otherCurrentLiab.plus(bal.negated());
    } else if (n >= 2500 && n <= 2999) {
      if (
        /deferred\s*tax|tax\s*liab|pension|post[- ]?employment|warranty|provision|other\s*non[- ]?current/i.test(name) ||
        (n >= 2600 && !/debt|loan|borrowing|bond|note|mortgage|facility|syndicated|lease/i.test(name))
      ) {
        otherNonCurrentLiab = otherNonCurrentLiab.plus(bal.negated());
      } else {
        nonCurrentDebt = nonCurrentDebt.plus(bal.negated());
      }
    }
    // EQUITY (3000-3999)
    else if (n >= 3000 && n <= 3999) {
      openingEquity = openingEquity.plus(bal.negated());
    }
  }

  const revenue = revSigned.negated();
  const grossProfit = revenue.minus(cogs);
  const ebit = grossProfit.minus(opex);
  const da =
    params.explicitDA !== undefined && params.explicitDA > 0
      ? new Decimal(params.explicitDA)
      : inferredDA;
  const ebitda = ebit.plus(da);
  const netFinanceCosts = interest.plus(fxOther);
  const pbt = ebit.minus(netFinanceCosts);
  const netProfit = pbt.minus(tax);

  // IAS 1.74 Reclassification: ensure debt already reclassified by an AJE isn't double-counted
  const targetReclass = new Decimal(Math.max(0, params.reclassifiedDebtIAS1_74 || 0));
  const incrementalReclass = Decimal.min(nonCurrentDebt, targetReclass);
  // If nonCurrentDebt is already 0 because an IAS 1.74 AJE moved it to 2150, keep reported reclass figure
  const effectiveShortTermDebt = shortTermDebt.plus(incrementalReclass);
  const effectiveNonCurrentDebt = nonCurrentDebt.minus(incrementalReclass);

  const currentAssets = unrestrictedCash.plus(netAr).plus(netInv).plus(otherCurrentAssets);
  const totalNonCurrentAssets = nonCurrentAssets.plus(restrictedCashNonCurrent);
  const totalAssets = currentAssets.plus(totalNonCurrentAssets);

  const currentLiabilities = tradePayables.plus(effectiveShortTermDebt).plus(otherCurrentLiab);
  const totalDebt = effectiveShortTermDebt.plus(effectiveNonCurrentDebt);
  const totalLiabilities = currentLiabilities.plus(effectiveNonCurrentDebt).plus(otherNonCurrentLiab);
  const totalEquity = openingEquity.plus(netProfit);
  const workingCapital = currentAssets.minus(currentLiabilities);
  const postPayablesCash = unrestrictedCash.minus(params.unrecordedPayablesCashDrain || 0);

  return {
    basis: params.basis,
    label: params.label,
    revenue: round2(revenue),
    costOfSales: round2(cogs),
    grossProfit: round2(grossProfit),
    operatingExpenses: round2(opex),
    ebit: round2(ebit),
    ebitda: round2(ebitda),
    interestExpense: round2(interest),
    fxAndOtherFinance: round2(fxOther),
    netFinanceCosts: round2(netFinanceCosts),
    pbt: round2(pbt),
    incomeTaxExpense: round2(tax),
    netProfit: round2(netProfit),
    unrestrictedCash: round2(unrestrictedCash),
    restrictedCashNonCurrent: round2(restrictedCashNonCurrent),
    netTradeReceivables: round2(netAr),
    netInventory: round2(netInv),
    otherCurrentAssets: round2(otherCurrentAssets),
    currentAssets: round2(currentAssets),
    nonCurrentAssets: round2(totalNonCurrentAssets),
    totalAssets: round2(totalAssets),
    tradePayables: round2(tradePayables),
    shortTermDebt: round2(effectiveShortTermDebt),
    reclassifiedDebtIAS1_74: round2(targetReclass),
    otherCurrentLiabilities: round2(otherCurrentLiab),
    currentLiabilities: round2(currentLiabilities),
    nonCurrentDebt: round2(effectiveNonCurrentDebt),
    otherNonCurrentLiabilities: round2(otherNonCurrentLiab),
    totalDebt: round2(totalDebt),
    totalLiabilities: round2(totalLiabilities),
    totalEquity: round2(totalEquity),
    workingCapital: round2(workingCapital),
    postPayablesCash: round2(postPayablesCash),
    glNetVariance: round2(glNetSum),
    grossMarginPct: safeDivPct(grossProfit, revenue),
    ebitMarginPct: safeDivPct(ebit, revenue),
    ebitdaMarginPct: safeDivPct(ebitda, revenue),
    netMarginPct: safeDivPct(netProfit, revenue),
    currentRatio: safeDivRatio(currentAssets, currentLiabilities),
    quickRatio: safeDivRatio(unrestrictedCash.plus(netAr), currentLiabilities),
    interestCoverage: safeDivRatio(ebit, interest),
    dso: safeDivDays(netAr, revenue),
    dio: safeDivDays(netInv, cogs),
    dpo: safeDivDays(tradePayables, cogs),
    debtToEquity: safeDivRatio(totalDebt, totalEquity),
    liabilitiesToEquity: safeDivRatio(totalLiabilities, totalEquity),
    roe: safeDivPct(netProfit, totalEquity),
    roa: safeDivPct(netProfit, totalAssets),
    assetTurnover: safeDivRatio(revenue, totalAssets),
  };
}

/**
 * Pure deterministic accounting engine entry point.
 * Produces 100% mathematically reconciled Three-Column Financials + Unadjusted+SUD,
 * Bank Rec, ECL, Inventory/PPE, Loan Covenants (IAS 1.74), and ISA 705 Opinion.
 */
export function runAccountingEngine(input: NormalizedAuditExtraction): AccountingEngineResult {
  const tbVariance = round2(
    input.trialBalance.reduce((s, r) => s.plus(r.unadjustedBalance), new Decimal(0))
  );

  const isa240FlaggedCount = input.isa240Journals.filter((j) =>
    j.riskLevel === 'CRITICAL' || j.riskLevel === 'HIGH' || j.riskLevel === 'MEDIUM'
  ).length;

  const bookedAjes = input.auditAdjustments.filter((a) => a.clientStatus === 'Booked');
  const unbookedAjes = input.auditAdjustments.filter((a) => a.clientStatus === 'Unadjusted');

  const bookedAJEsPbtImpact = round2(
    bookedAjes.reduce((s, a) => s.plus(a.pbtImpact || 0), new Decimal(0))
  );
  const unbookedAJEsPbtImpact = round2(
    unbookedAjes.reduce((s, a) => s.plus(a.pbtImpact || 0), new Decimal(0))
  );
  const totalAJEsPbtImpact = round2(new Decimal(bookedAJEsPbtImpact).plus(unbookedAJEsPbtImpact));

  const overallMat = input.materiality.overallMateriality || 0;
  const unbookedMultipleOfOM =
    overallMat > 0
      ? new Decimal(Math.abs(unbookedAJEsPbtImpact)).div(overallMat).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber()
      : 0;

  // Subledger roll-ups (pure aggregation — zero hardcoding)
  const bankRecRaw = input.bankReconciliation;
  const validDepositsInTransit = round2(
    (bankRecRaw?.depositsInTransit ?? [])
      .filter((d) => !d.isWindowDressing)
      .reduce((s, d) => s.plus(d.amount || 0), new Decimal(0))
  );
  const windowDressingDeposit = round2(
    (bankRecRaw?.depositsInTransit ?? [])
      .filter((d) => d.isWindowDressing)
      .reduce((s, d) => s.plus(d.amount || 0), new Decimal(0))
  );
  const outstandingChecksTotal = round2(
    (bankRecRaw?.outstandingChecks ?? []).reduce((s, c) => s.plus(c.amount || 0), new Decimal(0))
  );
  const staleChecksTotal = round2(
    (bankRecRaw?.staleChecks ?? []).reduce((s, c) => s.plus(c.amount || 0), new Decimal(0))
  );
  const restrictedCashFromBank = round2(
    (bankRecRaw?.restrictedCashItems ?? []).reduce((s, r) => s.plus(r.amount || 0), new Decimal(0))
  );
  const restrictedCashFromTb = round2(
    input.trialBalance
      .filter((r) => {
        const n = glCodeNumber(r.accountCode);
        return n >= 1030 && n <= 1039;
      })
      .reduce((s, r) => s.plus(r.unadjustedBalance), new Decimal(0))
  );
  const restrictedCash = restrictedCashFromBank > 0 ? restrictedCashFromBank : restrictedCashFromTb;

  const totalGrossAr = round2(
    input.eclAgingMatrix.reduce((s, b) => s.plus(b.adjustedGrossAr || 0), new Decimal(0))
  );
  const clientEcl = round2(
    input.eclAgingMatrix.reduce((s, b) => s.plus(b.clientEcl || 0), new Decimal(0))
  );
  const auditorEcl = round2(
    input.eclAgingMatrix.reduce((s, b) => s.plus(b.auditorEcl || 0), new Decimal(0))
  );
  const eclShortfall = round2(
    input.eclAgingMatrix.reduce((s, b) => s.plus(b.shortfall || Math.max(0, (b.auditorEcl || 0) - (b.clientEcl || 0))), new Decimal(0))
  );

  const shrinkage = round2(
    input.inventoryAndPpe
      .filter((i) => i.type === 'shrinkage')
      .reduce((s, i) => s.plus(Math.abs(i.misstatementAmount || 0)), new Decimal(0))
  );
  const nrvWriteDown = round2(
    input.inventoryAndPpe
      .filter((i) => i.type === 'nrv')
      .reduce((s, i) => s.plus(Math.abs(i.misstatementAmount || 0)), new Decimal(0))
  );
  const wipOverhead = round2(
    input.inventoryAndPpe
      .filter((i) => i.type === 'wip_overhead')
      .reduce((s, i) => s.plus(Math.abs(i.misstatementAmount || 0)), new Decimal(0))
  );
  const ppeRepairs = round2(
    input.inventoryAndPpe
      .filter((i) => i.type === 'ppe_repairs')
      .reduce((s, i) => s.plus(Math.abs(i.misstatementAmount || 0)), new Decimal(0))
  );
  const totalBookValue = round2(
    input.inventoryAndPpe.reduce((s, i) => s.plus(i.bookValue || 0), new Decimal(0))
  );
  const totalAje14 = round2(new Decimal(shrinkage).plus(nrvWriteDown));

  const unrecordedPayablesTotal = round2(
    input.unrecordedLiabilities.reduce((s, u) => s.plus(u.amount || 0), new Decimal(0))
  );
  const unrecordedPayablesCashDrain =
    input.covenants && input.covenants.unrecordedPayablesCashDrain > 0
      ? input.covenants.unrecordedPayablesCashDrain
      : unrecordedPayablesTotal;

  // Build GL Ledgers for all 4 bases
  const unadjLedger = applyAjesToGlLedger(input.trialBalance, [], input.unrecordedLiabilities);
  const bookedLedger = applyAjesToGlLedger(input.trialBalance, bookedAjes, input.unrecordedLiabilities);
  const sudOnlyLedger = applyAjesToGlLedger(input.trialBalance, unbookedAjes, input.unrecordedLiabilities);
  const fullLedger = applyAjesToGlLedger(input.trialBalance, input.auditAdjustments, input.unrecordedLiabilities);

  const explicitDA = input.covenants?.totalDepreciationAmortization;

  const unadjusted = rollUpLedgerToSnapshot({
    basis: 'unadjusted',
    label: 'Unadjusted (As-Reported)',
    ledger: unadjLedger,
    baseRows: input.trialBalance,
    reclassifiedDebtIAS1_74: 0,
    unrecordedPayablesCashDrain,
    explicitDA,
    include1030InUnrestricted: false,
  });

  const adjustedDraft = rollUpLedgerToSnapshot({
    basis: 'adjustedDraft',
    label: 'Adjusted Draft (Booked AJEs)',
    ledger: bookedLedger,
    baseRows: input.trialBalance,
    reclassifiedDebtIAS1_74: 0,
    unrecordedPayablesCashDrain,
    explicitDA,
    include1030InUnrestricted: false,
  });

  // Preliminary fully-adjusted pass (before covenant-driven IAS 1.74 reclass)
  const prelimFull = rollUpLedgerToSnapshot({
    basis: 'fullyAdjusted',
    label: 'Fully Adjusted (All AJEs)',
    ledger: fullLedger,
    baseRows: input.trialBalance,
    reclassifiedDebtIAS1_74: 0,
    unrecordedPayablesCashDrain,
    explicitDA,
    include1030InUnrestricted: false,
  });

  // Covenant Evaluator (reads related-party loan strictly from relatedPartyLoanAccount / covenants, NEVER payables)
  const cov = input.covenants;
  const rptAcctCode = extractPrimaryGlCode(cov?.relatedPartyLoanAccount || '1150');
  const rptFromTb = round2(
    new Decimal(Math.abs(unadjLedger.get(rptAcctCode)?.toNumber() || 0))
  );
  const relatedPartyLoan =
    cov && cov.relatedPartyLoanAmount > 0 ? cov.relatedPartyLoanAmount : cov?.relatedPartyProhibited ? rptFromTb : 0;

  const loanAcctCode = extractPrimaryGlCode(cov?.loanAccountCode || '2510');
  const loanFromTb = round2(new Decimal(Math.abs(unadjLedger.get(loanAcctCode)?.toNumber() || 0)));
  const loanPrincipal = cov && cov.loanPrincipal > 0 ? cov.loanPrincipal : loanFromTb;

  const checks: CovenantCheckLine[] = [];
  let hasCovenantBreach = false;
  let eventOfDefault = false;

  if (cov?.minInterestCoverage !== null && cov?.minInterestCoverage !== undefined && cov.minInterestCoverage > 0) {
    const minIc = cov.minInterestCoverage;
    const adjIc = prelimFull.interestCoverage;
    const unadjIc = unadjusted.interestCoverage;
    let status: CovenantCheckLine['status'] = 'Compliant';
    if (adjIc !== null && adjIc < minIc) {
      status = 'Breach';
      hasCovenantBreach = true;
    } else if (adjIc !== null && adjIc <= minIc * 1.05) {
      status = 'Borderline';
    }
    checks.push({
      id: 'cov-ic',
      name: 'Minimum Interest Coverage (EBIT / Gross Interest)',
      threshold: `>= ${minIc.toFixed(2)}x`,
      unadjusted: unadjIc !== null ? `${unadjIc.toFixed(2)}x` : 'N/A',
      adjusted: adjIc !== null ? `${adjIc.toFixed(2)}x` : 'N/A',
      status,
      detail:
        status === 'Breach'
          ? `Adjusted Interest Coverage (${adjIc?.toFixed(2)}x) fell below ${minIc.toFixed(2)}x covenant minimum.`
          : status === 'Borderline'
          ? `Adjusted Interest Coverage compressed from ${unadjIc?.toFixed(2)}x to ${adjIc?.toFixed(2)}x (within 5% of ${minIc.toFixed(2)}x floor).`
          : `Adjusted Interest Coverage (${adjIc?.toFixed(2)}x) complies with >= ${minIc.toFixed(2)}x minimum.`,
    });
  }

  const postPayablesCash = prelimFull.postPayablesCash;
  if (cov?.minUnrestrictedCash !== null && cov?.minUnrestrictedCash !== undefined && cov.minUnrestrictedCash > 0) {
    const floor = cov.minUnrestrictedCash;
    const breach = prelimFull.unrestrictedCash < floor || postPayablesCash < floor;
    const borderline = !breach && prelimFull.unrestrictedCash <= floor * 1.05;
    const status: CovenantCheckLine['status'] = breach ? 'Breach' : borderline ? 'Borderline' : 'Compliant';
    if (breach) hasCovenantBreach = true;
    checks.push({
      id: 'cov-cash',
      name: 'Minimum Unrestricted Cash Floor (Excl. Restricted Cash)',
      threshold: `>= $${floor.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      unadjusted: `$${unadjusted.unrestrictedCash.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      adjusted: `$${postPayablesCash.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (Post-Payables)`,
      status,
      detail: breach
        ? `Unrestricted cash ($${prelimFull.unrestrictedCash.toLocaleString('en-US')}) drops to $${postPayablesCash.toLocaleString('en-US')} net of $${unrecordedPayablesCashDrain.toLocaleString('en-US')} unrecorded payables, breaching the $${floor.toLocaleString('en-US')} floor.`
        : `Unrestricted cash remains above the $${floor.toLocaleString('en-US')} floor.`,
    });
  }

  if (cov?.relatedPartyProhibited || relatedPartyLoan > 0) {
    const violated = Boolean(cov?.relatedPartyProhibited && relatedPartyLoan > 0);
    if (violated) {
      eventOfDefault = true;
      hasCovenantBreach = true;
    }
    checks.push({
      id: 'cov-rpt',
      name: `Negative Covenant — Related-Party / Officer Loan (Acct ${rptAcctCode})`,
      threshold: 'Prohibited ($0 without Lender Waiver)',
      unadjusted: relatedPartyLoan > 0 ? `$${relatedPartyLoan.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '$0.00',
      adjusted: violated ? `EVENT OF DEFAULT ($${relatedPartyLoan.toLocaleString('en-US')})` : 'Compliant',
      status: violated ? 'Event of Default' : 'Compliant',
      detail: violated
        ? `Unauthorized officer/related-party loan of $${relatedPartyLoan.toLocaleString('en-US')} in GL ${rptAcctCode} violates negative covenant -> immediate Event of Default and IAS 1.74 reclassification.`
        : 'No unauthorized related-party loans detected.',
    });
  }

  const reclassifiedDebtIAS1_74 = hasCovenantBreach || eventOfDefault ? loanPrincipal : 0;

  // Final Fully Adjusted & Unadjusted+SUD snapshots WITH IAS 1.74 Debt Reclassification
  const fullyAdjusted = rollUpLedgerToSnapshot({
    basis: 'fullyAdjusted',
    label: 'Fully Adjusted (All AJEs & IAS 1.74)',
    ledger: fullLedger,
    baseRows: input.trialBalance,
    reclassifiedDebtIAS1_74,
    unrecordedPayablesCashDrain,
    explicitDA,
    include1030InUnrestricted: false,
  });

  const unadjustedPlusSud = rollUpLedgerToSnapshot({
    basis: 'unadjustedPlusSud',
    label: 'Unadjusted + SUD (Audit Risk Basis)',
    ledger: sudOnlyLedger,
    baseRows: input.trialBalance,
    reclassifiedDebtIAS1_74,
    unrecordedPayablesCashDrain,
    explicitDA,
    include1030InUnrestricted: false,
  });

  // ISA 705 Opinion Logic (strictly Adverse when material AND pervasive across multiple FS areas)
  const distinctUnbookedAreas = new Set(
    unbookedAjes.map((a) => a.area.trim().toLowerCase()).filter(Boolean)
  ).size;
  const materialSud = overallMat > 0 && Math.abs(unbookedAJEsPbtImpact) > overallMat;
  const pervasive = distinctUnbookedAreas >= 2 || eventOfDefault || hasCovenantBreach;

  let opinion: AuditOpinionType = 'Unmodified Opinion';
  let opinionRationale =
    'Unadjusted misstatements are below Overall Materiality and no unwaived loan covenant breaches or Events of Default exist.';

  if (materialSud && pervasive) {
    opinion = 'Adverse Opinion (ISA 705.08)';
    opinionRationale = `Unadjusted misstatements of $${Math.abs(unbookedAJEsPbtImpact).toLocaleString('en-US')} (${unbookedMultipleOfOM}x Overall Materiality of $${overallMat.toLocaleString('en-US')}) are both material and pervasive across ${distinctUnbookedAreas} financial statement area(s)${
      eventOfDefault
        ? `, compounded by an Event of Default triggering $${reclassifiedDebtIAS1_74.toLocaleString('en-US')} IAS 1.74 current debt reclassification`
        : ''
    }.`;
  } else if (materialSud || eventOfDefault || hasCovenantBreach) {
    opinion = 'Qualified Opinion (ISA 705.07)';
    opinionRationale = materialSud
      ? `Unadjusted misstatements of $${Math.abs(unbookedAJEsPbtImpact).toLocaleString('en-US')} exceed Overall Materiality ($${overallMat.toLocaleString('en-US')}) in a localized area.`
      : `Unresolved loan covenant breach / Event of Default requires IAS 1.74 reclassification ($${reclassifiedDebtIAS1_74.toLocaleString('en-US')}) and ISA 570 disclosure.`;
  }

  return {
    engagement: input.engagement,
    materiality: input.materiality,
    trialBalance: input.trialBalance,
    trialBalanceVariance: tbVariance,
    isa240FlaggedCount,
    bookedAJEsCount: bookedAjes.length,
    unbookedAJEsCount: unbookedAjes.length,
    bookedAJEsPbtImpact,
    unbookedAJEsPbtImpact,
    totalAJEsPbtImpact,
    unbookedMultipleOfOM,
    adjustedDraftPBT: adjustedDraft.pbt,
    unadjusted,
    adjustedDraft,
    unadjustedPlusSud,
    fullyAdjusted,
    bankRec: {
      confirmedBankBalance: round2(new Decimal(bankRecRaw?.confirmedBankBalance || 0)),
      validDepositsInTransit,
      windowDressingDeposit,
      outstandingChecksTotal,
      staleChecksTotal,
      restrictedCash,
      unadjustedGlBalance: round2(new Decimal(bankRecRaw?.unadjustedGlBalance || 0)),
    },
    ecl: {
      totalGrossAr,
      clientEcl,
      auditorEcl,
      shortfall: eclShortfall,
    },
    inventory: {
      shrinkage,
      nrvWriteDown,
      wipOverhead,
      ppeRepairs,
      totalAje14,
      totalBookValue,
    },
    covenants: {
      lenderName: cov?.lenderName || 'Lender',
      relatedPartyLoan,
      reclassifiedDebtIAS1_74,
      eventOfDefault,
      hasCovenantBreach,
      postPayablesCash,
      checks,
    },
    opinion,
    opinionRationale,
  };
}

/**
 * Adapter from server-side StructuredAuditPdfExtraction (snake_case) to NormalizedAuditExtraction (camelCase).
 */
export function fromStructuredPdfExtraction(ext: StructuredAuditPdfExtraction): NormalizedAuditExtraction {
  const m = ext.engagement_metadata;
  const periodText = m.audit_period || m.fiscal_year || m.period_end || 'Current Period';
  const yearMatch = periodText.match(/\b(20\d{2})\b/);

  return {
    engagement: {
      entityName: m.client_name,
      engagementId: m.engagement_id || '',
      currency: m.currency || 'USD',
      framework: m.framework || 'IFRS',
      auditPeriod: periodText,
      fiscalYear: m.fiscal_year || (yearMatch ? `FY${yearMatch[1]}` : periodText),
      partner: m.partner || 'Assigned Engagement Partner',
      manager: m.manager || 'Assigned Audit Reviewer',
      senior: m.senior || m.preparer || 'Lead Audit Preparer',
      governance: m.governance || 'Audit Committee / Board of Directors',
      overallRisk: m.overall_risk || 'High',
      bonusTrigger: m.management_bonus_triggers || '',
    },
    materiality: {
      benchmarkName: ext.materiality.benchmark_name || 'Profit Before Tax',
      benchmarkAmount: ext.materiality.benchmark_pbt || 0,
      overallMateriality: ext.materiality.overall_materiality || 0,
      performanceMateriality: ext.materiality.performance_materiality || 0,
      clearlyTrivial: ext.materiality.clearly_trivial || 0,
      specificMateriality: ext.materiality.specific_materiality || 0,
    },
    trialBalance: ext.trial_balance.map((r) => ({
      accountCode: r.account_code,
      accountName: r.account_name,
      fsMapping: r.fs_mapping || '',
      priorBalance: r.prior_balance || 0,
      unadjustedBalance: r.unadjusted_balance || 0,
    })),
    isa240Journals: ext.isa240_journals.map((j) => ({
      jeId: j.je_id,
      timestamp: j.timestamp || '',
      postedBy: j.posted_by || '',
      debitAccount: j.debit_account || '',
      creditAccount: j.credit_account || '',
      amount: j.amount || 0,
      riskLevel:
        j.risk_level === 'Critical'
          ? 'CRITICAL'
          : j.risk_level === 'High'
          ? 'HIGH'
          : j.risk_level === 'Low'
          ? 'LOW'
          : 'MEDIUM',
      finding: j.finding || '',
      linkedAje: j.linked_aje || '',
    })),
    bankReconciliation: ext.bank_reconciliation
      ? {
          accountCode: ext.bank_reconciliation.account_code || '1010',
          confirmationRef: ext.bank_reconciliation.confirmation_ref || '',
          confirmedBankBalance: ext.bank_reconciliation.confirmed_bank_balance || 0,
          depositsInTransit: ext.bank_reconciliation.deposits_in_transit.map((d) => ({
            description: d.description || '',
            ref: d.reference || '',
            amount: d.amount || 0,
            isWindowDressing: Boolean(d.is_window_dressing),
          })),
          outstandingChecks: ext.bank_reconciliation.outstanding_checks.map((c) => ({
            description: c.description || '',
            ref: c.reference || '',
            amount: c.amount || 0,
          })),
          staleChecks: ext.bank_reconciliation.stale_checks.map((c) => ({
            description: c.description || '',
            ref: c.reference || '',
            amount: c.amount || 0,
            ageMonths: c.age_months,
          })),
          unadjustedGlBalance: ext.bank_reconciliation.gl_balance || 0,
          restrictedCashItems: ext.bank_reconciliation.restricted_cash_items.map((r) => ({
            accountCode: r.account_code || '1030',
            description: r.description || 'Restricted Cash',
            amount: r.amount || 0,
            standard: r.standard || 'IAS 7.48',
          })),
        }
      : undefined,
    eclAgingMatrix: ext.ecl_aging_matrix.map((b) => ({
      bucket: b.bucket_label,
      adjustedGrossAr: b.gross_ar || 0,
      clientEclPct: b.client_ecl_pct || 0,
      clientEcl: b.client_ecl || 0,
      auditorEclPct: b.auditor_ecl_pct || 0,
      auditorEcl: b.auditor_ecl || 0,
      shortfall: b.shortfall || 0,
    })),
    unrecordedLiabilities: ext.unrecorded_liabilities.map((u) => ({
      vendor: u.supplier,
      description: u.description || u.service_period || u.invoice_number || '',
      amount: u.amount || 0,
      expenseAccount: u.expense_account || '6210',
      linkedAje: u.linked_aje || '',
    })),
    inventoryAndPpe: ext.inventory_and_fixed_assets.map((i) => ({
      accountCode: i.account_code || '',
      category: i.category,
      bookValue: i.book_value || 0,
      misstatementAmount: i.misstatement_amount || 0,
      type: i.type || 'other',
      finding: i.finding || '',
      linkedAje: i.linked_aje || '',
    })),
    auditAdjustments: ext.audit_adjustments.map((a) => ({
      ajeId: a.aje_id,
      area: a.area || 'General Ledger',
      standard: a.standard || 'IFRS / ISA',
      description: a.description || '',
      debitAccount: a.debit_account || '',
      creditAccount: a.credit_account || '',
      amount: a.amount || 0,
      pbtImpact: a.pbt_impact || 0,
      revenueImpact: a.revenue_impact || undefined,
      cogsImpact: a.cogs_impact || undefined,
      opexImpact: a.opex_impact || undefined,
      cashImpact: a.cash_impact || undefined,
      clientStatus: a.client_status,
    })),
    covenants: ext.covenants_and_completion
      ? {
          lenderName: ext.covenants_and_completion.lender_name || 'Lender',
          loanAccountCode: ext.covenants_and_completion.loan_account_code || '2510',
          loanPrincipal: ext.covenants_and_completion.long_term_debt_amount || 0,
          minInterestCoverage: ext.covenants_and_completion.min_interest_coverage ?? null,
          minUnrestrictedCash: ext.covenants_and_completion.min_cash ?? null,
          maxDebtToEquity: ext.covenants_and_completion.max_debt_to_equity ?? null,
          relatedPartyProhibited: Boolean(ext.covenants_and_completion.related_party_restriction),
          relatedPartyLoanAccount: ext.covenants_and_completion.related_party_loan_account || '1150',
          relatedPartyLoanAmount: ext.covenants_and_completion.unauthorized_officer_loan_amount || 0,
          unrecordedPayablesCashDrain: ext.covenants_and_completion.unrecorded_payables_total || 0,
          totalDepreciationAmortization: ext.covenants_and_completion.total_da || 0,
        }
      : undefined,
  };
}
