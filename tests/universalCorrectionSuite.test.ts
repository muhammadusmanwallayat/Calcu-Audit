import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { TrialBalanceRow } from '../src/engines/audit';
import type { AccountingFrameworkId, AuditingFrameworkId } from '../src/engines/standardsRegistry';
import {
  validateAjePostingControls,
  postUniversalJournalEntry,
  evaluateUniversalAuditOpinion,
  CANONICAL_AJE_STATUSES,
  type UniversalJournalEntry,
} from '../src/engines/universalAuditEngine';
import {
  buildCentralizedEngagementSnapshot,
  evaluateGoingConcernISA570,
  evaluateContractualCovenantsAndLoanClassification,
  classifyAndScoreAuditAnomaly,
  extractReportMetricSnapshotFromBasis,
  runCrossReportReconciliation,
  evaluateFinalReportReleaseGate,
  type ContractualCovenantRule,
} from '../src/engines/centralFinancialEngine';

// Helper to build a balanced Trial Balance row
function tbRow(
  accountCode: string,
  accountName: string,
  fsCategory: TrialBalanceRow['fsCategory'],
  debit: number,
  credit: number
): TrialBalanceRow {
  return {
    accountCode,
    accountName,
    fsCategory,
    debit,
    credit,
    priorYearNet: 0,
  };
}

// ============================================================================
// PART 17.1 & 17.2 — ACCOUNTING & 10-STEP AJE LIFECYCLE / 9-POINT POSTING GATE
// ============================================================================

describe('Part 17.1 & 17.2 — Accounting Core & 9-Point AJE Posting Controls', () => {
  const sampleEntry: UniversalJournalEntry = {
    id: 'E-1',
    reference: 'AJE-101',
    date: '2025-12-31',
    round: 1,
    category: 'Accrual',
    origin: 'Auditor-Proposed',
    currency: 'USD',
    exchangeRate: 1,
    explanation: 'Accrue unrecorded December logistics expenses across cost centers',
    applicableStandard: 'IAS 37 / Accrual Basis',
    supportingEvidence: 'WP-K12 Vendor Invoices Post-Period',
    preparedBy: 'Alex Senior',
    reviewedBy: 'Morgan Manager',
    status: 'Proposed by auditor',
    approvalStatus: 'Pending',
    lines: [
      { accountCode: '6110', accountName: 'Warehouse Rent Expense', debit: 40000, credit: 0 },
      { accountCode: '6120', accountName: 'Cold-Storage Utilities', debit: 25000, credit: 0 },
      { accountCode: '2110', accountName: 'Accrued Liabilities', debit: 0, credit: 65000 },
    ],
  };

  it('exposes all 10 canonical AJE lifecycle states plus exception states', () => {
    for (const s of [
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
    ]) {
      assert.ok(CANONICAL_AJE_STATUSES.includes(s as never), `Missing canonical status ${s}`);
    }
  });

  it('blocks GL posting when entry is balanced but lacks approval, evidence, or posting permission', () => {
    // Unapproved + Preparer role (lacks posting authority)
    const blocked = postUniversalJournalEntry({
      entry: sampleEntry,
      postingUserName: 'Alex Senior',
      postingUserRole: 'Preparer',
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
    });
    assert.equal(blocked.success, false);
    assert.ok(blocked.controlResult.errors.some((e) => e.includes('Control 7')));
    assert.ok(blocked.controlResult.errors.some((e) => e.includes('Control 8')));

    // Missing evidence
    const noEvidence = validateAjePostingControls({
      entry: { ...sampleEntry, approvalStatus: 'Approved', supportingEvidence: '' },
      postingUserRole: 'Partner',
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
    });
    assert.equal(noEvidence.canPost, false);
    assert.ok(noEvidence.errors.some((e) => e.includes('Control 6')));

    // Out-of-period journal date
    const badDate = validateAjePostingControls({
      entry: { ...sampleEntry, approvalStatus: 'Approved', date: '2026-02-15' },
      postingUserRole: 'Manager',
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
    });
    assert.equal(badDate.canPost, false);
    assert.ok(badDate.errors.some((e) => e.includes('Control 4')));
  });

  it('posts approved entry with authorized role, generates unique postingRef, and prevents duplicate posting', () => {
    const approved: UniversalJournalEntry = { ...sampleEntry, approvalStatus: 'Approved', status: 'Approved' };
    const posted = postUniversalJournalEntry({
      entry: approved,
      postingUserName: 'Morgan Manager',
      postingUserRole: 'Manager',
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
      postingTimestamp: '2026-02-10T10:00:00.000Z',
    });
    assert.equal(posted.success, true);
    assert.ok(posted.postingRef?.startsWith('POST-20260210-0001-'));
    assert.equal(posted.postedEntry?.status, 'Posted to general ledger');

    // Attempt duplicate posting of same reference
    const dup = postUniversalJournalEntry({
      entry: { ...approved, id: 'E-2' },
      existingPostedEntries: [posted.postedEntry!],
      postingUserName: 'Morgan Manager',
      postingUserRole: 'Manager',
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
    });
    assert.equal(dup.success, false);
    assert.ok(dup.controlResult.errors.some((e) => e.includes('Control 9')));
  });
});

// ============================================================================
// PART 17.3 — ALL 8 AUDIT OPINION (ISA 705) & GOING-CONCERN (ISA 570) SCENARIOS
// ============================================================================

describe('Part 17.3 — All 8 ISA 705 Audit Opinion & ISA 570 Going-Concern Scenarios', () => {
  const baseOpinion = {
    entityName: 'Global Test Entity Ltd',
    reportingPeriodEnd: '2025-12-31',
    accountingFramework: 'IFRS_IASB' as AccountingFrameworkId,
    auditingFramework: 'ISA_IAASB' as AuditingFrameworkId,
    isListedOrPie: true,
    overallMateriality: 150000,
    unadjustedMisstatementAmount: 0,
    misstatementIsMaterial: false,
    misstatementIsPervasive: false,
    scopeLimitationMaterial: false,
    scopeLimitationPervasive: false,
    goingConcernMaterialUncertainty: false,
    goingConcernDisclosedAdequately: true,
    keyAuditMatters: ['Revenue Recognition Cut-Off', 'Impairment of Goodwill'],
    basisPoints: [],
    currency: 'USD',
  };

  it('Scenario 1: Clean financials -> Unmodified Opinion & No Going-Concern Material Uncertainty', () => {
    const op = evaluateUniversalAuditOpinion(baseOpinion);
    assert.equal(op.opinionType, 'Unmodified Opinion');
    assert.equal(op.goingConcernSectionRequired, false);
    assert.equal(op.kamItems.length, 2);

    const gc = evaluateGoingConcernISA570({
      entityName: 'Global Test Entity Ltd',
      reportingPeriodEnd: '2025-12-31',
      cashFlowForecastAvailable: true,
      forecastCovers12Months: true,
      projected12MonthLiquiditySurplus: 2500000,
      unrestrictedCash: 3000000,
      undrawnCommittedCreditFacilities: 1000000,
      debtMaturingWithin12Months: 500000,
      workingCapital: 2200000,
      hasCovenantBreachAtReportingDate: false,
      waiverOrRefinancingObtained: false,
      managementMitigationPlansFeasible: true,
      subsequentEventsAdverse: false,
      liquidationIntendedOrNoRealisticAlternative: false,
      disclosureAdequateInNotes: true,
      evidenceSufficient: true,
    });
    assert.equal(gc.outcome, 'No material uncertainty identified');
  });

  it('Scenario 2: Material, NON-PERVASIVE misstatement ($200k > $150k OM) -> Qualified Opinion (NEVER Adverse)', () => {
    const op = evaluateUniversalAuditOpinion({
      ...baseOpinion,
      unadjustedMisstatementAmount: 200000,
      misstatementIsMaterial: true,
      misstatementIsPervasive: false,
    });
    assert.equal(op.opinionType, 'Qualified Opinion (Except For)');
    assert.equal(op.standardCitation, 'ISA 705.07');
  });

  it('Scenario 3: Material AND Pervasive misstatement -> Adverse Opinion', () => {
    const op = evaluateUniversalAuditOpinion({
      ...baseOpinion,
      unadjustedMisstatementAmount: 2400000,
      misstatementIsMaterial: true,
      misstatementIsPervasive: true,
    });
    assert.equal(op.opinionType, 'Adverse Opinion');
    assert.equal(op.standardCitation, 'ISA 705.08');
  });

  it('Scenario 4: Material, Non-Pervasive Scope Limitation -> Qualified Opinion', () => {
    const op = evaluateUniversalAuditOpinion({
      ...baseOpinion,
      scopeLimitationMaterial: true,
      scopeLimitationPervasive: false,
    });
    assert.equal(op.opinionType, 'Qualified Opinion (Except For)');
  });

  it('Scenario 5: Pervasive Scope Limitation -> Disclaimer of Opinion (KAMs suppressed per ISA 705.29)', () => {
    const op = evaluateUniversalAuditOpinion({
      ...baseOpinion,
      scopeLimitationMaterial: true,
      scopeLimitationPervasive: true,
    });
    assert.equal(op.opinionType, 'Disclaimer of Opinion');
    assert.equal(op.kamItems.length, 0);
  });

  it('Scenario 6: Going-Concern Material Uncertainty with ADEQUATE Disclosure -> Unmodified Opinion + Separate GC Section', () => {
    const gc = evaluateGoingConcernISA570({
      entityName: 'Global Test Entity Ltd',
      reportingPeriodEnd: '2025-12-31',
      cashFlowForecastAvailable: true,
      forecastCovers12Months: true,
      projected12MonthLiquiditySurplus: -400000,
      unrestrictedCash: 200000,
      undrawnCommittedCreditFacilities: 0,
      debtMaturingWithin12Months: 600000,
      workingCapital: -350000,
      hasCovenantBreachAtReportingDate: true,
      waiverOrRefinancingObtained: false,
      managementMitigationPlansFeasible: false,
      subsequentEventsAdverse: false,
      liquidationIntendedOrNoRealisticAlternative: false,
      disclosureAdequateInNotes: true,
      evidenceSufficient: true,
    });
    assert.equal(gc.outcome, 'Material uncertainty — adequate disclosure');

    const op = evaluateUniversalAuditOpinion({
      ...baseOpinion,
      goingConcernMaterialUncertainty: true,
      goingConcernDisclosedAdequately: true,
    });
    assert.equal(op.opinionType, 'Unmodified Opinion');
    assert.equal(op.goingConcernSectionRequired, true);
    assert.ok(op.goingConcernParagraph?.includes('Material Uncertainty Related to Going Concern'));
  });

  it('Scenario 7: Going-Concern Material Uncertainty with INADEQUATE Disclosure -> Qualified (or Adverse if Pervasive)', () => {
    const gc = evaluateGoingConcernISA570({
      entityName: 'Global Test Entity Ltd',
      reportingPeriodEnd: '2025-12-31',
      cashFlowForecastAvailable: true,
      forecastCovers12Months: true,
      projected12MonthLiquiditySurplus: -500000,
      unrestrictedCash: 100000,
      undrawnCommittedCreditFacilities: 0,
      debtMaturingWithin12Months: 600000,
      workingCapital: -400000,
      hasCovenantBreachAtReportingDate: true,
      waiverOrRefinancingObtained: false,
      managementMitigationPlansFeasible: false,
      subsequentEventsAdverse: false,
      liquidationIntendedOrNoRealisticAlternative: false,
      disclosureAdequateInNotes: false,
      evidenceSufficient: true,
    });
    assert.equal(gc.outcome, 'Material uncertainty — inadequate disclosure');

    const opQualified = evaluateUniversalAuditOpinion({
      ...baseOpinion,
      goingConcernMaterialUncertainty: true,
      goingConcernDisclosedAdequately: false,
      goingConcernDisclosureOmissionPervasive: false,
    });
    assert.equal(opQualified.opinionType, 'Qualified Opinion (Except For)');

    const opAdverse = evaluateUniversalAuditOpinion({
      ...baseOpinion,
      goingConcernMaterialUncertainty: true,
      goingConcernDisclosedAdequately: false,
      goingConcernDisclosureOmissionPervasive: true,
    });
    assert.equal(opAdverse.opinionType, 'Adverse Opinion');
  });

  it('Scenario 8: Inappropriate Going-Concern Basis (Liquidation / Cessation) -> Adverse Opinion (ISA 570.21)', () => {
    const gc = evaluateGoingConcernISA570({
      entityName: 'Global Test Entity Ltd',
      reportingPeriodEnd: '2025-12-31',
      cashFlowForecastAvailable: true,
      forecastCovers12Months: true,
      projected12MonthLiquiditySurplus: -2000000,
      unrestrictedCash: 50000,
      undrawnCommittedCreditFacilities: 0,
      debtMaturingWithin12Months: 2500000,
      workingCapital: -2400000,
      hasCovenantBreachAtReportingDate: true,
      waiverOrRefinancingObtained: false,
      managementMitigationPlansFeasible: false,
      subsequentEventsAdverse: true,
      liquidationIntendedOrNoRealisticAlternative: true,
      disclosureAdequateInNotes: false,
      evidenceSufficient: true,
    });
    assert.equal(gc.outcome, 'Inappropriate use of going-concern basis');

    const op = evaluateUniversalAuditOpinion({
      ...baseOpinion,
      goingConcernBasisInappropriate: true,
    });
    assert.equal(op.opinionType, 'Adverse Opinion');
    assert.ok(op.standardCitation.includes('ISA 570.21'));
  });
});

// ============================================================================
// PART 17.5 — ALL 13 FICTIONAL INDUSTRY DATASETS (UNIVERSAL ENGINE VERIFICATION)
// ============================================================================

describe('Part 17.5 — 13 Fictional Industry Datasets Across Currencies, Code Schemes & Frameworks', () => {
  interface IndustryFixture {
    industry: string;
    entityName: string;
    currency: string;
    framework: AccountingFrameworkId;
    auditFw: AuditingFrameworkId;
    period: string;
    rows: TrialBalanceRow[];
    expectDioCalculable: boolean;
  }

  function makeBalancedIndustryTB(
    prefix: string,
    opts: {
      cash: number;
      ar: number;
      inv: number;
      fixed: number;
      ap: number;
      stDebt: number;
      ltDebt: number;
      revenue: number;
      cogs: number;
      opex: number;
      interest: number;
      tax: number;
    }
  ): TrialBalanceRow[] {
    const netProfit = opts.revenue - opts.cogs - opts.opex - opts.interest - opts.tax;
    const totalAssets = opts.cash + opts.ar + opts.inv + opts.fixed;
    const totalLiab = opts.ap + opts.stDebt + opts.ltDebt;
    const openingEquity = totalAssets - totalLiab - netProfit;
    return [
      tbRow(`${prefix}100`, 'Cash & Bank', 'Cash & Equivalents', opts.cash, 0),
      ...(opts.ar > 0 ? [tbRow(`${prefix}120`, 'Trade Receivables', 'Trade Receivables', opts.ar, 0)] : []),
      ...(opts.inv > 0 ? [tbRow(`${prefix}140`, 'Inventory', 'Inventory', opts.inv, 0)] : []),
      tbRow(`${prefix}180`, 'Property & Equipment', 'Property, Plant & Equipment', opts.fixed, 0),
      tbRow(`${prefix}200`, 'Accounts Payable', 'Trade Payables', 0, opts.ap),
      ...(opts.stDebt > 0 ? [tbRow(`${prefix}220`, 'Short-Term Borrowings', 'Short-Term Borrowings', 0, opts.stDebt)] : []),
      ...(opts.ltDebt > 0 ? [tbRow(`${prefix}260`, 'Long-Term Debt', 'Long-Term Debt', 0, opts.ltDebt)] : []),
      tbRow(`${prefix}300`, 'Share Capital & Reserves', 'Share Capital & Reserves', 0, openingEquity),
      tbRow(`${prefix}400`, 'Operating Revenue', 'Revenue', 0, opts.revenue),
      ...(opts.cogs > 0 ? [tbRow(`${prefix}500`, 'Cost of Sales', 'Cost of Sales', opts.cogs, 0)] : []),
      tbRow(`${prefix}600`, 'Operating Expenses', 'Operating Expenses', opts.opex, 0),
      ...(opts.interest > 0 ? [tbRow(`${prefix}700`, 'Interest Expense', 'Finance Costs', opts.interest, 0)] : []),
      ...(opts.tax > 0 ? [tbRow(`${prefix}800`, 'Income Tax Expense', 'Income Tax', opts.tax, 0)] : []),
    ];
  }

  const industryFixtures: IndustryFixture[] = [
    { industry: '1. Manufacturing', entityName: 'RheinWerk Precision GmbH', currency: 'EUR', framework: 'GERMAN_HGB', auditFw: 'ISA_IAASB', period: '2025-12-31', expectDioCalculable: true, rows: makeBalancedIndustryTB('MFG-', { cash: 1200000, ar: 2100000, inv: 1850000, fixed: 6400000, ap: 1100000, stDebt: 600000, ltDebt: 3200000, revenue: 14500000, cogs: 9200000, opex: 3400000, interest: 190000, tax: 420000 }) },
    { industry: '2. Trading', entityName: 'Meridian Commodity Trading Pte Ltd', currency: 'SGD', framework: 'IFRS_IASB', auditFw: 'ISA_IAASB', period: '2025-12-31', expectDioCalculable: true, rows: makeBalancedIndustryTB('TRD-', { cash: 950000, ar: 3400000, inv: 2700000, fixed: 800000, ap: 2900000, stDebt: 1400000, ltDebt: 500000, revenue: 28000000, cogs: 24500000, opex: 2100000, interest: 140000, tax: 215000 }) },
    { industry: '3. Retail', entityName: 'CrownStreet Retail PLC', currency: 'GBP', framework: 'UK_GAAP_FRS102', auditFw: 'ISA_UK', period: '2025-12-31', expectDioCalculable: true, rows: makeBalancedIndustryTB('RET-', { cash: 1650000, ar: 320000, inv: 3100000, fixed: 4800000, ap: 2200000, stDebt: 450000, ltDebt: 2100000, revenue: 19200000, cogs: 11800000, opex: 5900000, interest: 130000, tax: 340000 }) },
    { industry: '4. Construction', entityName: 'Apex Civil Infrastructure Corp', currency: 'CAD', framework: 'CANADA_ASPE', auditFw: 'ISA_IAASB', period: '2025-12-31', expectDioCalculable: true, rows: makeBalancedIndustryTB('CON-', { cash: 2200000, ar: 5400000, inv: 900000, fixed: 7500000, ap: 3800000, stDebt: 1200000, ltDebt: 4000000, revenue: 32000000, cogs: 26500000, opex: 3200000, interest: 260000, tax: 510000 }) },
    { industry: '5. Logistics', entityName: 'NordicPort Freight AB', currency: 'EUR', framework: 'IFRS_EU', auditFw: 'ISA_IAASB', period: '2025-12-31', expectDioCalculable: true, rows: makeBalancedIndustryTB('LOG-', { cash: 1400000, ar: 2600000, inv: 420000, fixed: 9800000, ap: 1600000, stDebt: 900000, ltDebt: 5200000, revenue: 18400000, cogs: 12900000, opex: 3600000, interest: 310000, tax: 390000 }) },
    { industry: '6. SaaS / Technology', entityName: 'Stratos Cloud Analytics Inc', currency: 'USD', framework: 'US_GAAP', auditFw: 'PCAOB', period: '2025-12-31', expectDioCalculable: false, rows: makeBalancedIndustryTB('SAAS-', { cash: 8500000, ar: 1950000, inv: 0, fixed: 2100000, ap: 740000, stDebt: 0, ltDebt: 1500000, revenue: 16800000, cogs: 2900000, opex: 11200000, interest: 85000, tax: 540000 }) },
    { industry: '7. Professional Services', entityName: 'Vantage Advisory Partners LLP', currency: 'GBP', framework: 'UK_IFRS', auditFw: 'ISA_UK', period: '2025-12-31', expectDioCalculable: false, rows: makeBalancedIndustryTB('PRO-', { cash: 3100000, ar: 4200000, inv: 0, fixed: 1100000, ap: 650000, stDebt: 200000, ltDebt: 0, revenue: 15400000, cogs: 0, opex: 11900000, interest: 15000, tax: 720000 }) },
    { industry: '8. Healthcare', entityName: 'Pacific Regional Clinics Pty Ltd', currency: 'AUD', framework: 'AUSTRALIA_AASB', auditFw: 'AUSTRALIA_ASA', period: '2025-06-30', expectDioCalculable: true, rows: makeBalancedIndustryTB('HLT-', { cash: 2700000, ar: 3100000, inv: 680000, fixed: 11200000, ap: 1450000, stDebt: 750000, ltDebt: 5800000, revenue: 24600000, cogs: 14200000, opex: 7400000, interest: 320000, tax: 780000 }) },
    { industry: '9. Financial Institutions', entityName: 'Helvetia Commercial Finance AG', currency: 'CHF', framework: 'SWISS_CO', auditFw: 'ISA_IAASB', period: '2025-12-31', expectDioCalculable: false, rows: makeBalancedIndustryTB('FIN-', { cash: 18000000, ar: 42000000, inv: 0, fixed: 3500000, ap: 2200000, stDebt: 19000000, ltDebt: 28000000, revenue: 9400000, cogs: 0, opex: 4600000, interest: 1850000, tax: 610000 }) },
    { industry: '10. Insurance', entityName: 'GulfShield Assurance PJSC', currency: 'AED', framework: 'IFRS_IASB', auditFw: 'ISA_IAASB', period: '2025-12-31', expectDioCalculable: false, rows: makeBalancedIndustryTB('INS-', { cash: 14500000, ar: 8200000, inv: 0, fixed: 22000000, ap: 6400000, stDebt: 1200000, ltDebt: 18000000, revenue: 31000000, cogs: 21500000, opex: 6100000, interest: 420000, tax: 270000 }) },
    { industry: '11. Nonprofit', entityName: 'Global Clean Water Foundation', currency: 'USD', framework: 'US_GAAP', auditFw: 'AICPA_SAS', period: '2025-12-31', expectDioCalculable: false, rows: makeBalancedIndustryTB('NPO-', { cash: 4900000, ar: 850000, inv: 0, fixed: 3200000, ap: 410000, stDebt: 0, ltDebt: 500000, revenue: 8600000, cogs: 0, opex: 7900000, interest: 20000, tax: 0 }) },
    { industry: '12. Holding Company', entityName: 'Deccan Industrial Holdings Ltd', currency: 'INR', framework: 'INDIA_IND_AS', auditFw: 'ISA_IAASB', period: '2025-03-31', expectDioCalculable: false, rows: makeBalancedIndustryTB('HLD-', { cash: 6200000, ar: 1200000, inv: 0, fixed: 45000000, ap: 800000, stDebt: 1500000, ltDebt: 12000000, revenue: 5400000, cogs: 0, opex: 1200000, interest: 880000, tax: 650000 }) },
    { industry: '13. Multinational Group', entityName: 'Atlas Consolidated Group NV', currency: 'EUR', framework: 'IFRS_EU', auditFw: 'ISQM_ISA', period: '2025-12-31', expectDioCalculable: true, rows: makeBalancedIndustryTB('MNC-', { cash: 22000000, ar: 34000000, inv: 19000000, fixed: 95000000, ap: 26000000, stDebt: 11000000, ltDebt: 54000000, revenue: 185000000, cogs: 121000000, opex: 42000000, interest: 3100000, tax: 4600000 }) },
  ];

  for (const fx of industryFixtures) {
    it(`reconciles balanced Trial Balance, FS equation, and missing-data ratio guards for ${fx.industry} (${fx.currency} / ${fx.framework})`, () => {
      const snap = buildCentralizedEngagementSnapshot({
        engagementId: `ENG-${fx.industry.slice(0, 2)}`,
        entityId: `ENT-${fx.industry.slice(0, 2)}`,
        entityName: fx.entityName,
        period: fx.period,
        currency: fx.currency,
        accountingFramework: fx.framework,
        auditingFramework: fx.auditFw,
        trialBalance: fx.rows,
        ajeEntries: [],
        explicitOperatingCashFlow: null, // Verify missing cash flow returns Not Calculable!
      });

      const orig = snap.bases.ORIGINAL_UNADJUSTED;
      assert.equal(orig.tbBalanced, true, `${fx.industry} TB must balance`);
      assert.equal(Math.abs(orig.balanceSheetDifference) <= 0.01, true, `${fx.industry} Assets must equal Liab + Equity`);
      assert.ok(orig.revenue > 0);

      const ratios = snap.ratiosByBasis.ORIGINAL_UNADJUSTED;
      const dio = ratios.find((r) => r.id === 'dio')!;
      if (fx.expectDioCalculable) {
        assert.equal(dio.status, 'Calculated');
        assert.ok(dio.value !== null && dio.value > 0);
      } else {
        assert.equal(dio.status, 'Not Calculable — Insufficient Source Data');
        assert.equal(dio.value, null);
      }

      // Cash flow ratio MUST NOT be fabricated when cash flow statement is missing
      const ocfDebt = ratios.find((r) => r.id === 'ocf-to-debt')!;
      assert.equal(ocfDebt.status, 'Not Calculable — Insufficient Source Data');
      assert.equal(ocfDebt.value, null);
    });
  }
});

// ============================================================================
// PART 19 — ALL 12 VANGUARD COLDCHAIN LOGISTICS INC. REGRESSION TESTS
// (Fictional test fixture ONLY — zero references exist in src/ production code)
// ============================================================================

describe('Part 19 — 12 Vanguard ColdChain Logistics Inc. Regression Tests (Test Fixture Only)', () => {
  // Fictional Vanguard ColdChain Logistics Inc. FY2025 Trial Balance (Balanced DR = CR)
  const vanguardTB: TrialBalanceRow[] = [
    tbRow('1010', 'Operating Cash & Bank', 'Cash & Equivalents', 1200000, 0),
    tbRow('1110', 'Trade Receivables — Gross', 'Trade Receivables', 3100000, 0),
    tbRow('1120', 'Allowance for Expected Credit Losses', 'Trade Receivables', 0, 100000),
    tbRow('1210', 'Cold-Chain Parts & Packaging Inventory', 'Inventory', 1600000, 0),
    tbRow('1220', 'Inventory Obsolescence Provision', 'Inventory', 0, 100000),
    tbRow('1510', 'Refrigerated Fleet & Cold Storage Facilities', 'Property, Plant & Equipment', 11000000, 0),
    tbRow('2010', 'Trade Accounts Payable', 'Trade Payables', 0, 650000),
    tbRow('2210', 'Current Portion of Equipment Debt', 'Short-Term Borrowings', 0, 500000),
    tbRow('2510', 'Senior Term Loan Facility (Non-Current)', 'Long-Term Debt', 0, 4000000),
    tbRow('3010', 'Share Capital & Retained Earnings', 'Share Capital & Reserves', 0, 9500000),
    tbRow('4010', 'Cold-Chain Logistics & Storage Revenue', 'Revenue', 0, 18000000),
    tbRow('5010', 'Direct Fleet & Cold-Storage Cost of Sales', 'Cost of Sales', 11200000, 0),
    tbRow('6110', 'Facility Rent Expense', 'Operating Expenses', 1400000, 0),
    tbRow('6120', 'Refrigeration Utilities Expense', 'Operating Expenses', 1100000, 0),
    tbRow('6130', 'Fleet Maintenance Expense', 'Operating Expenses', 900000, 0),
    tbRow('6140', 'Diesel & Cold-Unit Fuel Expense', 'Operating Expenses', 650000, 0),
    tbRow('6150', 'Third-Party Logistics Expense', 'Operating Expenses', 350000, 0),
    tbRow('7010', 'Interest Expense', 'Finance Costs', 250000, 0),
    tbRow('8010', 'Income Tax Expense', 'Income Tax', 200000, 0),
  ];

  // Test 1: Opinion Logic — Material ($200k) > Overall Materiality ($150k) but NOT pervasive -> Qualified Opinion (NOT Adverse)
  it('Test 1 (Opinion Logic): material non-pervasive misstatement produces Qualified Opinion, NOT Adverse', () => {
    const op = evaluateUniversalAuditOpinion({
      entityName: 'Vanguard ColdChain Logistics Inc.',
      reportingPeriodEnd: '2025-12-31',
      accountingFramework: 'IFRS_IASB',
      auditingFramework: 'ISA_IAASB',
      isListedOrPie: false,
      overallMateriality: 150000,
      unadjustedMisstatementAmount: 200000,
      misstatementIsMaterial: true,
      misstatementIsPervasive: false,
      scopeLimitationMaterial: false,
      scopeLimitationPervasive: false,
      goingConcernMaterialUncertainty: false,
      goingConcernDisclosedAdequately: true,
      keyAuditMatters: [],
      basisPoints: ['Unadjusted ECL shortfall of $200,000 exceeds Overall Materiality of $150,000 but is isolated to trade receivables.'],
      currency: 'USD',
    });
    assert.equal(op.opinionType, 'Qualified Opinion (Except For)');
    assert.notEqual(op.opinionType, 'Adverse Opinion');
  });

  // Test 2: AJE Lifecycle — Proposed entries are NEVER counted in Posted Adjustments Basis
  it('Test 2 (AJE Lifecycle): proposed unapproved entries stay out of Posted Basis until 9-point posting gate completes', () => {
    const proposedEcl: UniversalJournalEntry = {
      id: 'V-AJE-1',
      reference: 'AJE-V01',
      date: '2025-12-31',
      round: 1,
      category: 'Audit Adjustment',
      origin: 'Auditor-Proposed',
      currency: 'USD',
      exchangeRate: 1,
      explanation: 'Increase IFRS 9 Expected Credit Loss allowance by $200,000',
      applicableStandard: 'IFRS 9',
      supportingEvidence: 'WP-H04 Receivables Ageing',
      preparedBy: 'Junior Auditor',
      reviewedBy: 'Senior Manager',
      status: 'Proposed by auditor',
      approvalStatus: 'Pending',
      lines: [
        { accountCode: '6310', accountName: 'Credit Loss Expense', debit: 200000, credit: 0 },
        { accountCode: '1120', accountName: 'Allowance for Expected Credit Losses', debit: 0, credit: 200000 },
      ],
    };

    const snapBeforePost = buildCentralizedEngagementSnapshot({
      engagementId: 'VCL-2025',
      entityId: 'ENT-VCL',
      entityName: 'Vanguard ColdChain Logistics Inc.',
      period: '2025-12-31',
      currency: 'USD',
      accountingFramework: 'IFRS_IASB',
      auditingFramework: 'ISA_IAASB',
      trialBalance: vanguardTB,
      ajeEntries: [proposedEcl],
    });

    // Posted Basis must equal Original Unadjusted (entry is only Proposed, NOT Posted!)
    assert.equal(snapBeforePost.bases.POSTED_ADJUSTMENTS.receivablesAllowance, 100000);
    assert.equal(snapBeforePost.bases.POSTED_ADJUSTMENTS.netProfit, snapBeforePost.bases.ORIGINAL_UNADJUSTED.netProfit);
    // Remaining Unadjusted & Pro Forma reflect the $200k ECL adjustment
    assert.equal(snapBeforePost.bases.FULLY_ADJUSTED_PRO_FORMA.receivablesAllowance, 300000);
    assert.equal(snapBeforePost.bases.FULLY_ADJUSTED_PRO_FORMA.isProFormaOnly, true);

    // Post through 9-point gate
    const postRes = postUniversalJournalEntry({
      entry: { ...proposedEcl, approvalStatus: 'Approved' },
      postingUserName: 'Senior Manager',
      postingUserRole: 'Manager',
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
    });
    assert.equal(postRes.success, true);

    const snapAfterPost = buildCentralizedEngagementSnapshot({
      engagementId: 'VCL-2025',
      entityId: 'ENT-VCL',
      entityName: 'Vanguard ColdChain Logistics Inc.',
      period: '2025-12-31',
      currency: 'USD',
      accountingFramework: 'IFRS_IASB',
      auditingFramework: 'ISA_IAASB',
      trialBalance: vanguardTB,
      ajeEntries: [postRes.postedEntry!],
    });
    assert.equal(snapAfterPost.bases.POSTED_ADJUSTMENTS.receivablesAllowance, 300000);
  });

  // Test 3: Receivables, ECL & DSO Reconciliation
  it('Test 3 (Receivables/ECL/DSO): Gross AR, ECL allowance, Net AR, and DSO reconcile identically', () => {
    const eclPost = postUniversalJournalEntry({
      entry: {
        id: 'V-ECL',
        reference: 'AJE-ECL',
        date: '2025-12-31',
        round: 1,
        category: 'Audit Adjustment',
        origin: 'Auditor-Proposed',
        currency: 'USD',
        exchangeRate: 1,
        explanation: 'Additional ECL allowance',
        applicableStandard: 'IFRS 9',
        supportingEvidence: 'WP-ECL',
        preparedBy: 'Prep A',
        reviewedBy: 'Rev B',
        status: 'Approved',
        approvalStatus: 'Approved',
        lines: [
          { accountCode: '6310', accountName: 'ECL Expense', debit: 200000, credit: 0 },
          { accountCode: '1120', accountName: 'Allowance for Expected Credit Losses', debit: 0, credit: 200000 },
        ],
      },
      postingUserName: 'Rev B',
      postingUserRole: 'Partner',
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
    }).postedEntry!;

    const snap = buildCentralizedEngagementSnapshot({
      engagementId: 'VCL-2025',
      entityId: 'ENT-VCL',
      entityName: 'Vanguard ColdChain Logistics Inc.',
      period: '2025-12-31',
      currency: 'USD',
      accountingFramework: 'IFRS_IASB',
      auditingFramework: 'ISA_IAASB',
      trialBalance: vanguardTB,
      ajeEntries: [eclPost],
    });

    const posted = snap.bases.POSTED_ADJUSTMENTS;
    assert.equal(posted.tradeReceivablesGross, 3100000);
    assert.equal(posted.receivablesAllowance, 300000);
    assert.equal(posted.tradeReceivablesNet, 2800000);
    const dso = snap.ratiosByBasis.POSTED_ADJUSTMENTS.find((r) => r.id === 'dso')!;
    // Expected DSO = (2,800,000 / 18,000,000) * 365 = 56.78 days
    assert.equal(dso.value, 56.78);
    assert.equal(dso.numeratorValue, 2800000);
    assert.equal(dso.denominatorValue, 18000000);
  });

  // Test 4: Inventory Valuation Non-Double-Counting
  it('Test 4 (Inventory Non-Double-Counting): existing $100k inventory provision is offset so only incremental $150k write-down is counted', () => {
    const invAje: UniversalJournalEntry = {
      id: 'V-INV',
      reference: 'AJE-INV',
      date: '2025-12-31',
      round: 1,
      category: 'Inventory',
      origin: 'Auditor-Proposed',
      currency: 'USD',
      exchangeRate: 1,
      explanation: 'Total required NRV provision $250k vs existing $100k -> incremental $150k',
      applicableStandard: 'IAS 2',
      supportingEvidence: 'WP-I02',
      preparedBy: 'Prep A',
      reviewedBy: 'Rev B',
      status: 'Proposed by auditor',
      approvalStatus: 'Pending',
      existingProvisionOffset: 100000, // Already booked in GL 1220!
      lines: [
        { accountCode: '5010', accountName: 'Direct Fleet & Cold-Storage Cost of Sales', debit: 250000, credit: 0 },
        { accountCode: '1220', accountName: 'Inventory Obsolescence Provision', debit: 0, credit: 250000 },
      ],
    };

    const snap = buildCentralizedEngagementSnapshot({
      engagementId: 'VCL-2025',
      entityId: 'ENT-VCL',
      entityName: 'Vanguard ColdChain Logistics Inc.',
      period: '2025-12-31',
      currency: 'USD',
      accountingFramework: 'IFRS_IASB',
      auditingFramework: 'ISA_IAASB',
      trialBalance: vanguardTB,
      ajeEntries: [invAje],
    });

    // Misstatement register MUST reflect only the $150k incremental impact, NOT $250k!
    assert.equal(snap.misstatementRegister.totalPbtMisstatements, 150000);
    assert.equal(snap.misstatementRegister.items[0].existingProvisionAlreadyBooked, 100000);
    assert.equal(snap.misstatementRegister.items[0].netIncrementalImpact, 150000);
  });

  // Test 5: Multi-Account Expense Allocation
  it('Test 5 (Multi-Account Expense Allocation): accrual split across Rent, Utilities, Maintenance, Fuel, Logistics is preserved per account', () => {
    const splitAccrual = postUniversalJournalEntry({
      entry: {
        id: 'V-EXP',
        reference: 'AJE-EXP',
        date: '2025-12-31',
        round: 1,
        category: 'Accrual',
        origin: 'Auditor-Proposed',
        currency: 'USD',
        exchangeRate: 1,
        explanation: 'Unrecorded year-end operating invoices allocated to 5 specific accounts',
        applicableStandard: 'IAS 1 / Accrual Basis',
        supportingEvidence: 'WP-K05 Post-YE Invoices',
        preparedBy: 'Prep A',
        reviewedBy: 'Rev B',
        status: 'Approved',
        approvalStatus: 'Approved',
        lines: [
          { accountCode: '6110', accountName: 'Facility Rent Expense', debit: 30000, credit: 0 },
          { accountCode: '6120', accountName: 'Refrigeration Utilities Expense', debit: 22000, credit: 0 },
          { accountCode: '6130', accountName: 'Fleet Maintenance Expense', debit: 18000, credit: 0 },
          { accountCode: '6140', accountName: 'Diesel & Cold-Unit Fuel Expense', debit: 15000, credit: 0 },
          { accountCode: '6150', accountName: 'Third-Party Logistics Expense', debit: 10000, credit: 0 },
          { accountCode: '2010', accountName: 'Trade Accounts Payable', debit: 0, credit: 95000 },
        ],
      },
      postingUserName: 'Rev B',
      postingUserRole: 'Manager',
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
    }).postedEntry!;

    const snap = buildCentralizedEngagementSnapshot({
      engagementId: 'VCL-2025',
      entityId: 'ENT-VCL',
      entityName: 'Vanguard ColdChain Logistics Inc.',
      period: '2025-12-31',
      currency: 'USD',
      accountingFramework: 'IFRS_IASB',
      auditingFramework: 'ISA_IAASB',
      trialBalance: vanguardTB,
      ajeEntries: [splitAccrual],
    });

    const lines = snap.bases.POSTED_ADJUSTMENTS.lineMetadata;
    assert.equal(lines.find((l) => l.accountCode === '6110')?.adjustment, 30000);
    assert.equal(lines.find((l) => l.accountCode === '6120')?.adjustment, 22000);
    assert.equal(lines.find((l) => l.accountCode === '6130')?.adjustment, 18000);
    assert.equal(lines.find((l) => l.accountCode === '6140')?.adjustment, 15000);
    assert.equal(lines.find((l) => l.accountCode === '6150')?.adjustment, 10000);
    assert.equal(lines.find((l) => l.accountCode === '2010')?.adjustment, 95000);
  });

  // Test 6: Restricted Cash Reclassification — Non-Cash-Flow & Zero P&L Impact
  it('Test 6 (Restricted Cash Reclassification): moves cash to Non-Current Restricted Cash with ZERO OCF, ZERO P&L, and unchanged Total Assets', () => {
    const reclass = postUniversalJournalEntry({
      entry: {
        id: 'V-RCASH',
        reference: 'AJE-RCASH',
        date: '2025-12-31',
        round: 1,
        category: 'Reclassification',
        origin: 'Auditor-Proposed',
        currency: 'USD',
        exchangeRate: 1,
        explanation: 'Reclassify $300k bank escrow deposit to Non-Current Restricted Cash',
        applicableStandard: 'IAS 7.48 / IAS 1.66',
        supportingEvidence: 'Bank Confirmation Escrow Addendum',
        preparedBy: 'Prep A',
        reviewedBy: 'Rev B',
        status: 'Approved',
        approvalStatus: 'Approved',
        lines: [
          { accountCode: '1710', accountName: 'Non-Current Restricted Cash', debit: 300000, credit: 0 },
          { accountCode: '1010', accountName: 'Operating Cash & Bank', debit: 0, credit: 300000 },
        ],
      },
      postingUserName: 'Rev B',
      postingUserRole: 'Partner',
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
    }).postedEntry!;

    const snap = buildCentralizedEngagementSnapshot({
      engagementId: 'VCL-2025',
      entityId: 'ENT-VCL',
      entityName: 'Vanguard ColdChain Logistics Inc.',
      period: '2025-12-31',
      currency: 'USD',
      accountingFramework: 'IFRS_IASB',
      auditingFramework: 'ISA_IAASB',
      trialBalance: vanguardTB,
      ajeEntries: [reclass],
      explicitOperatingCashFlow: 2100000,
    });

    const orig = snap.bases.ORIGINAL_UNADJUSTED;
    const posted = snap.bases.POSTED_ADJUSTMENTS;
    assert.equal(posted.unrestrictedCash, 900000);
    assert.equal(posted.restrictedCash, 300000);
    assert.equal(posted.totalAssets, orig.totalAssets);
    assert.equal(posted.netProfit, orig.netProfit);
    // Operating Cash Flow MUST NOT change due to restricted cash reclassification!
    assert.equal(posted.operatingCashFlow, 2100000);
    // Pure BS reclassification MUST NOT add to P&L misstatement total!
    assert.equal(snap.misstatementRegister.totalPbtMisstatements, 0);
  });

  // Test 7 & Test 8 & Test 9: IAS 1 Loan Classification, Cash Covenant NOT Deducting Ordinary AP, and Total Liabilities Invariance
  it('Tests 7, 8 & 9 (IAS 1 Loan Classification, Cash Covenant AP Rule, and Total Liabilities Invariance)', () => {
    // Test 8: Unrestricted cash is $900k, minimum cash floor is $800k, ordinary AP is $650k.
    // Ordinary AP must NOT be deducted from unrestricted cash unless contract explicitly requires it!
    const cashRuleCompliant: ContractualCovenantRule = {
      id: 'V-COV-1',
      name: 'Minimum Unrestricted Cash',
      metricType: 'min_unrestricted_cash',
      threshold: 800000,
      contractReference: 'Term Loan §7.1',
      definitionText: 'Unrestricted cash and cash equivalents',
      definitionConfirmed: true,
      testingDate: '2025-12-31',
      complianceRequiredAtReportingDate: true,
      deductPayablesPerContract: false,
    };

    const resNoApDeduct = evaluateContractualCovenantsAndLoanClassification({
      reportingPeriodEnd: '2025-12-31',
      accountingFramework: 'IFRS_IASB',
      longTermDebt: 4000000,
      shortTermDebt: 500000,
      ebit: 2400000,
      ebitda: 3100000,
      interestExpense: 250000,
      totalDebt: 4500000,
      totalEquity: 11450000,
      totalCurrentAssets: 5400000,
      totalCurrentLiabilities: 1150000,
      cashBreakdown: {
        unrestrictedCash: 900000,
        restrictedCash: 300000,
        escrowDeposits: 0,
        pledgedOrCollateralCash: 0,
        blockedDeposits: 0,
        ordinaryAccountsPayable: 650000,
      },
      covenantRules: [cashRuleCompliant],
      hasUnconditionalRightToDefer12Months: true,
    });
    assert.equal(resNoApDeduct.ordinaryPayablesDeductedFromCash, false);
    assert.equal(resNoApDeduct.evaluations[0].status, 'Compliant');
    assert.equal(resNoApDeduct.reclassifyNonCurrentDebtToCurrent, false);

    // Test 7a: Future covenant tested AFTER reporting date (2026-03-31) under IAS 1 (2022 Amendments) -> Disclose Only, NO reclass!
    const futureBreachRes = evaluateContractualCovenantsAndLoanClassification({
      reportingPeriodEnd: '2025-12-31',
      accountingFramework: 'IFRS_IASB',
      longTermDebt: 4000000,
      shortTermDebt: 500000,
      ebit: 2400000,
      ebitda: 3100000,
      interestExpense: 250000,
      totalDebt: 4500000,
      totalEquity: 11450000,
      totalCurrentAssets: 5400000,
      totalCurrentLiabilities: 1150000,
      cashBreakdown: {
        unrestrictedCash: 700000,
        restrictedCash: 300000,
        escrowDeposits: 0,
        pledgedOrCollateralCash: 0,
        blockedDeposits: 0,
        ordinaryAccountsPayable: 650000,
      },
      covenantRules: [
        { ...cashRuleCompliant, testingDate: '2026-03-31', complianceRequiredAtReportingDate: false },
      ],
      hasUnconditionalRightToDefer12Months: true,
    });
    assert.equal(futureBreachRes.evaluations[0].status, 'Future Covenant (Disclose Only)');
    assert.equal(futureBreachRes.reclassifyNonCurrentDebtToCurrent, false);

    // Test 7b: Reporting-date breach WITH valid reporting-date waiver -> NO reclass!
    const waivedRes = evaluateContractualCovenantsAndLoanClassification({
      reportingPeriodEnd: '2025-12-31',
      accountingFramework: 'IFRS_IASB',
      longTermDebt: 4000000,
      shortTermDebt: 500000,
      ebit: 2400000,
      ebitda: 3100000,
      interestExpense: 250000,
      totalDebt: 4500000,
      totalEquity: 11450000,
      totalCurrentAssets: 5400000,
      totalCurrentLiabilities: 1150000,
      cashBreakdown: {
        unrestrictedCash: 700000,
        restrictedCash: 300000,
        escrowDeposits: 0,
        pledgedOrCollateralCash: 0,
        blockedDeposits: 0,
        ordinaryAccountsPayable: 650000,
      },
      covenantRules: [{ ...cashRuleCompliant, waiverObtainedAtReportingDate: true }],
      hasUnconditionalRightToDefer12Months: true,
    });
    assert.equal(waivedRes.evaluations[0].status, 'Waived at Reporting Date');
    assert.equal(waivedRes.reclassifyNonCurrentDebtToCurrent, false);

    // Test 7c & Test 9: Unwaived reporting-date breach -> Reclassifies $4M Non-Current Debt to Current, Total Liabilities STRICTLY UNCHANGED!
    const unwaivedRule: ContractualCovenantRule = { ...cashRuleCompliant, threshold: 1500000 };
    const snapBreach = buildCentralizedEngagementSnapshot({
      engagementId: 'VCL-2025-BREACH',
      entityId: 'ENT-VCL',
      entityName: 'Vanguard ColdChain Logistics Inc.',
      period: '2025-12-31',
      currency: 'USD',
      accountingFramework: 'IFRS_IASB',
      auditingFramework: 'ISA_IAASB',
      trialBalance: vanguardTB,
      ajeEntries: [],
      covenantRules: [unwaivedRule],
    });
    assert.equal(snapBreach.covenantResult.reclassifyNonCurrentDebtToCurrent, true);
    assert.equal(snapBreach.covenantResult.reclassifiedDebtAmount, 4000000);
    assert.equal(snapBreach.covenantResult.totalLiabilitiesUnchanged, true);
    assert.equal(
      snapBreach.bases.FULLY_ADJUSTED_PRO_FORMA.totalLiabilities,
      snapBreach.bases.ORIGINAL_UNADJUSTED.totalLiabilities
    );
    assert.equal(
      snapBreach.bases.FULLY_ADJUSTED_PRO_FORMA.totalCurrentLiabilities,
      snapBreach.bases.ORIGINAL_UNADJUSTED.totalCurrentLiabilities + 4000000
    );
    assert.equal(snapBreach.bases.FULLY_ADJUSTED_PRO_FORMA.longTermDebt, 0);
  });

  // Test 10: Ratio Transparency & Missing-Data Handling
  it('Test 10 (Ratio Transparency): returns exact formulas/components and Not Calculable when source data is missing', () => {
    const snap = buildCentralizedEngagementSnapshot({
      engagementId: 'VCL-2025',
      entityId: 'ENT-VCL',
      entityName: 'Vanguard ColdChain Logistics Inc.',
      period: '2025-12-31',
      currency: 'USD',
      accountingFramework: 'IFRS_IASB',
      auditingFramework: 'ISA_IAASB',
      trialBalance: vanguardTB,
      ajeEntries: [],
      explicitOperatingCashFlow: null,
    });

    const ratios = snap.ratiosByBasis.ORIGINAL_UNADJUSTED;
    const currentRatio = ratios.find((r) => r.id === 'current-ratio')!;
    assert.equal(currentRatio.status, 'Calculated');
    assert.ok(currentRatio.formula.includes('Total Current Assets / Total Current Liabilities'));
    assert.equal(currentRatio.reportingBasis, 'ORIGINAL_UNADJUSTED');

    const ocfDebt = ratios.find((r) => r.id === 'ocf-to-debt')!;
    assert.equal(ocfDebt.status, 'Not Calculable — Insufficient Source Data');
    assert.equal(ocfDebt.value, null);
  });

  // Test 11: Non-Fraud Anomaly Risk Scoring
  it('Test 11 (Non-Fraud Risk Scoring): material ECL accounting adjustment is NOT classified as fraud, and small population triggers warning', () => {
    const scored = classifyAndScoreAuditAnomaly({
      id: 'ANOM-1',
      title: 'IFRS 9 ECL Allowance Shortfall ($200k)',
      description: 'Model update required for aging bucket >90 days',
      amount: 200000,
      overallMateriality: 150000,
      populationSize: 18,
      sampleSize: 10,
      isStandardAccountingAdjustment: true,
      hasManagementOverrideOrConcealmentEvidence: false,
      hasMissingDocumentation: false,
      hasReconciliationDifference: false,
      hasControlDeficiency: false,
      inherentRisk: 3,
      controlRisk: 2,
      detectionRisk: 2,
      fraudIndicators: 0,
      financialImpactScore: 4,
      likelihoodScore: 3,
      evidenceReliability: 4,
    });
    assert.equal(scored.isFraudIndicator, false);
    assert.equal(scored.classification, 'Accounting policy exception');
    assert.notEqual(scored.riskBand, 'Elevated — Fraud Inquiry Required');
    assert.ok(scored.populationWarning?.includes('Small population'));
  });

  // Test 12: Cross-Report 3-Way Consistency & 22-Point Release Gate Blocking
  it('Test 12 (Cross-Report Consistency & Release Gate): 3 aligned reports pass; injected mismatch blocks final release', () => {
    const snap = buildCentralizedEngagementSnapshot({
      engagementId: 'VCL-2025',
      entityId: 'ENT-VCL',
      entityName: 'Vanguard ColdChain Logistics Inc.',
      period: '2025-12-31',
      currency: 'USD',
      accountingFramework: 'IFRS_IASB',
      auditingFramework: 'ISA_IAASB',
      trialBalance: vanguardTB,
      ajeEntries: [],
    });

    const basis = snap.bases.POSTED_ADJUSTMENTS;
    const r1 = extractReportMetricSnapshotFromBasis({
      reportName: 'Audit Engagement Summary',
      basis,
      overallMateriality: 150000,
      postedAjeTotal: 0,
      remainingUnadjustedTotal: 0,
      auditOpinion: 'Unmodified Opinion',
      goingConcernOutcome: 'No material uncertainty identified',
      covenantStatus: 'Compliant',
    });
    const r2 = { ...r1, reportName: 'Financial Health Analysis' };
    const r3 = { ...r1, reportName: 'Automated Audit Scan' };

    const reconClean = runCrossReportReconciliation([r1, r2, r3]);
    assert.equal(reconClean.status, 'Reconciled');
    assert.equal(reconClean.blocksFinalRelease, false);

    // Inject unexplained same-basis mismatch (e.g., Net Profit diverges by $50,000 in Report 2)
    const r2Broken = { ...r2, netProfit: (r2.netProfit ?? 0) - 50000 };
    const reconBroken = runCrossReportReconciliation([r1, r2Broken, r3]);
    assert.equal(reconBroken.status, 'Not reconciled');
    assert.equal(reconBroken.blocksFinalRelease, true);
    assert.ok(reconBroken.discrepancies.some((d) => d.metric === 'Net Profit'));

    // 22-Point Release Gate blocks finalization when cross-report consistency fails
    const gateBlocked = evaluateFinalReportReleaseGate({
      companyDetailsComplete: true,
      engagementDetailsComplete: true,
      reportingPeriodValid: true,
      jurisdictionConfirmed: true,
      accountingFrameworkConfirmed: true,
      standardsVersionValidated: true,
      sourceDataComplete: true,
      trialBalanceBalanced: true,
      financialStatementsReconciled: true,
      ajeStatusesAccurate: true,
      postedEntriesValidated: true,
      remainingMisstatementsReconciled: true,
      materialityConsistent: true,
      auditOpinionLogicComplete: true,
      goingConcernAssessmentComplete: true,
      loanClassificationValidated: true,
      covenantCalculationsValidated: true,
      ratioCalculationsValidated: true,
      crossReportConsistencyVerified: false, // Failed!
      evidenceComplete: true,
      reviewerApprovalsCompleted: true,
      pdfFormattingAndTableIntegrityVerified: true,
      partnerFinalApprovalSigned: true,
    });
    assert.equal(gateBlocked.canExportFinal, false);
    assert.equal(gateBlocked.releaseStatus, 'Reconciliation Required');
    assert.equal(gateBlocked.totalControls, 22);

    // When all 22 controls pass and Partner signs -> Finalized!
    const gateFinal = evaluateFinalReportReleaseGate({
      companyDetailsComplete: true,
      engagementDetailsComplete: true,
      reportingPeriodValid: true,
      jurisdictionConfirmed: true,
      accountingFrameworkConfirmed: true,
      standardsVersionValidated: true,
      sourceDataComplete: true,
      trialBalanceBalanced: true,
      financialStatementsReconciled: true,
      ajeStatusesAccurate: true,
      postedEntriesValidated: true,
      remainingMisstatementsReconciled: true,
      materialityConsistent: true,
      auditOpinionLogicComplete: true,
      goingConcernAssessmentComplete: true,
      loanClassificationValidated: true,
      covenantCalculationsValidated: true,
      ratioCalculationsValidated: true,
      crossReportConsistencyVerified: true,
      evidenceComplete: true,
      reviewerApprovalsCompleted: true,
      pdfFormattingAndTableIntegrityVerified: true,
      partnerFinalApprovalSigned: true,
    });
    assert.equal(gateFinal.canExportFinal, true);
    assert.equal(gateFinal.releaseStatus, 'Finalized');
    assert.equal(gateFinal.passedCount, 22);
  });
});
