import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runUnifiedAuditEngine } from '../src/engines/unifiedAuditEngine';
import { buildVanguardDemoInput } from './fixtures/f10Vanguard';
import {
  buildCanonicalReportFilename,
  resetExportFilenameTracker,
} from '../src/engines/exportEngine';
import { SEO_GUIDES } from '../src/data/seoGuidesData';

describe('Vanguard ColdChain Logistics Inc. (AUD-2026-VCL-09) — Comprehensive Acceptance Suite (D1–D10 & Parts 2–4)', () => {
  it('verifies Draft basis, Materiality (ISA 320), Booked AJEs (01–03), and SUD (04–07)', () => {
    const out = runUnifiedAuditEngine(buildVanguardDemoInput());
    const draft = out.bases.clientDraft;

    // Draft P&L & Materiality
    assert.equal(draft.tbBalanced, true);
    assert.equal(draft.profitBeforeTax, 3000000);
    assert.equal(draft.netProfitPreTaxEffect, 2400000);
    assert.equal(out.materiality.overallMateriality, 150000);
    assert.equal(out.materiality.performanceMateriality, 105000);
    assert.equal(out.materiality.clearlyTrivialThreshold, 7500);

    // D10: Optional materiality revisit on adjusted PBT (5% of 1,960,000 = 98,000)
    assert.equal(out.materiality.revisitedOnAdjustedPbt.overallMateriality, 98000);
    assert.equal(out.materiality.revisitedOnAdjustedPbt.isOptionalPartnerJudgment, true);

    // Booked AJEs (01-03) PBT impact = -600,000
    assert.equal(out.sudSchedule.bookedAjesCount, 3);
    assert.equal(out.sudSchedule.bookedAjesPbtImpact, -600000);
    assert.equal(out.bases.postBooked.profitBeforeTax, 2400000);

    // SUD (04-07): Quantitative SUD = 440,000 = 2.93x OM; Classification AJE-07 = 500,000 tracked separately
    assert.equal(out.sudSchedule.quantitativeSudTotal, 440000);
    assert.equal(out.sudSchedule.sudMultipleOfOm, 2.93);
    assert.equal(out.sudSchedule.classificationSudTotal, 500000);
    assert.equal(out.sudSchedule.combinedTotalWithClassification, 940000);
    assert.equal(out.sudSchedule.classificationItems[0].ajeId, 'AJE-07');
  });

  it('verifies EVERY Fully Adjusted Pro-Forma metric, ratios, DSO, AJE-06 split, and Fixed TB Dr = Cr = 51,140,000', () => {
    const out = runUnifiedAuditEngine(buildVanguardDemoInput());
    const full = out.bases.fullyAdjustedProForma;

    // Income Statement
    assert.equal(full.revenue, 24650000);
    assert.equal(full.grossProfit, 7430000);
    assert.equal(full.ebit, 2660000);
    assert.equal(full.profitBeforeTax, 1960000);
    assert.equal(full.interestExpense, 500000);
    assert.equal(full.fxAndOtherFinance, 200000);

    // Covenants on Fully Adjusted
    assert.equal(full.unrestrictedCash, 2400000);
    assert.equal(full.hasCovenantBreach, true);
    const cashCov = full.covenantTests.find((c) => c.id === 'cov-unrestricted-cash');
    const icCov = full.covenantTests.find((c) => c.id === 'cov-interest-coverage');
    assert.equal(cashCov?.status, 'BREACH');
    assert.equal(icCov?.status, 'PASS');
    assert.equal(full.interestCoverage, 5.32);

    // Balance Sheet & Working Capital
    assert.equal(full.grossTradeReceivables, 5550000); // Adjusted gross AR after AJE-01 (-350K) & AJE-03 (+400K)
    assert.equal(full.netTradeReceivables, 5230000);
    assert.equal(full.inventory, 2080000);
    assert.equal(full.tradePayables, 2700000);
    assert.equal(full.currentAssets, 10110000);
    assert.equal(full.ias174DebtReclassifiedAmount, 6000000);
    assert.equal(full.currentLiabilities, 10300000);
    assert.equal(full.workingCapital, -190000);
    assert.equal(full.currentRatio, 0.98);
    assert.equal(full.quickRatio, 0.74);
    assert.equal(full.totalAssets, 21860000);
    assert.equal(full.totalLiabilities, 10700000);
    assert.equal(full.totalEquityPreTaxEffect, 11160000);
    assert.equal(full.totalLiabilitiesToEquity, 0.96);
    assert.equal(full.debtToEquity, 0.54);
    assert.equal(full.balanceSheetBalanced, true);

    // D1 Zero-Plug Assertions
    assert.equal(full.currentPlusNonCurrentEqualsTotalLiab, true);
    assert.equal(full.currentLiabLeqTotalLiab, true);

    // D3 DSO (Net AR, Year-End) = 77.4 days
    const dsoMetric = full.ratios.find((r) => r.id === 'dso');
    assert.equal(dsoMetric?.value, 77.4);
    assert.match(dsoMetric?.formula || '', /Year-End Net AR/);

    // D5 & D10 Line-Level Accuracy: AJE-06 split (5010 +65K, 5020 +35K), AJE-05 (+120K on 5010), 1710 label
    const row5010 = full.trialBalance.find((r) => r.accountCode === '5010');
    const row5020 = full.trialBalance.find((r) => r.accountCode === '5020');
    const row1710 = full.trialBalance.find((r) => r.accountCode === '1710');
    assert.equal(row5010?.debit, 12185000); // 12,000,000 + 120,000 (AJE-05) + 65,000 (AJE-06)
    assert.equal(row5020?.debit, 5035000); // 5,000,000 + 35,000 (AJE-06)
    assert.equal(row1710?.accountName, 'Non-Current Restricted Cash');
    assert.equal(row1710?.debit, 500000);

    // Fixed TB Dr = Cr = 51,140,000
    assert.equal(full.tbTotalDebits, 51140000);
    assert.equal(full.tbTotalCredits, 51140000);
    assert.equal(full.tbBalanced, true);

    // D10 Amortization visibility & D9 OCF honest input-required
    assert.equal(full.amortizationExpense, null);
    assert.equal(full.amortizationStatus, 'Not visible in TB');
    assert.equal(full.operatingCashFlow, null);
    assert.equal(full.ratios.find((r) => r.id === 'cash-conversion')?.formatted, 'Input required');
  });

  it('D2: runs covenants independently per basis — Draft and Post-Booked PASS with NO IAS 1.74 reclassification', () => {
    const out = runUnifiedAuditEngine(buildVanguardDemoInput());

    // Client Draft: Cash 3,300,000 >= 2,500,000 -> PASS -> NO debt reclass
    assert.equal(out.bases.clientDraft.unrestrictedCash, 3300000);
    assert.equal(out.bases.clientDraft.hasCovenantBreach, false);
    assert.equal(out.bases.clientDraft.ias174DebtReclassifiedAmount, 0);
    assert.equal(out.bases.clientDraft.currentLiabilities, 4200000);

    // Post-Booked: Cash 2,900,000 >= 2,500,000 -> PASS -> NO debt reclass
    assert.equal(out.bases.postBooked.unrestrictedCash, 2900000);
    assert.equal(out.bases.postBooked.hasCovenantBreach, false);
    assert.equal(out.bases.postBooked.ias174DebtReclassifiedAmount, 0);
    assert.equal(out.bases.postBooked.currentLiabilities, 4200000);

    // Fully Adjusted & Audit-Risk Pro-Forma: BOTH marked isProForma=true & reclassify 6,000,000
    assert.equal(out.bases.fullyAdjustedProForma.isProForma, true);
    assert.equal(out.bases.auditRiskProForma.isProForma, true);
    assert.equal(out.bases.fullyAdjustedProForma.ias174DebtReclassifiedAmount, 6000000);
    assert.equal(out.bases.auditRiskProForma.ias174DebtReclassifiedAmount, 6000000);
  });

  it('D4: computes both Pre-Tax-Effect and Tax-Effected Net Profit with ETR shift warning & deferred-tax flag', () => {
    const out = runUnifiedAuditEngine(buildVanguardDemoInput());
    const full = out.bases.fullyAdjustedProForma;

    // Draft ETR = 600,000 / 3,000,000 = 20.0%
    assert.equal(out.bases.clientDraft.effectiveTaxRatePreTaxEffectPct, 20);
    // Pre-tax-effect Net Profit = 1,960,000 - 600,000 = 1,360,000 (ETR shifted to 30.61%)
    assert.equal(full.netProfitPreTaxEffect, 1360000);
    assert.equal(full.effectiveTaxRatePreTaxEffectPct, 30.61);
    assert.ok(full.taxRateMovedWarning && full.taxRateMovedWarning.includes('30.6%'));

    // Tax-effected at 20%: Tax = 600,000 + (-1,040,000 * 0.20) = 392,000; Net Profit = 1,568,000 (20% ETR)
    assert.equal(full.taxExpenseTaxEffected, 392000);
    assert.equal(full.netProfitTaxEffected, 1568000);
    assert.equal(full.effectiveTaxRateTaxEffectedPct, 20);
    assert.ok(full.deferredTaxDeductibilityFlag && full.deferredTaxDeductibilityFlag.includes('IAS 12'));
  });

  it('D6: validates IFRS 9 ECL aging matrix against Adjusted Gross Receivables ($5,550,000) and flags mismatches', () => {
    const cleanOut = runUnifiedAuditEngine(buildVanguardDemoInput());
    assert.equal(cleanOut.eclAssessment.adjustedGrossReceivables, 5550000);
    assert.equal(cleanOut.eclAssessment.agingMatrixTotalGross, 5550000);
    assert.equal(cleanOut.eclAssessment.agingMatrixComputedEcl, 320000);
    assert.equal(cleanOut.eclAssessment.agingMatrixShortfallVsBooked, 220000);
    assert.equal(cleanOut.eclAssessment.baseMatchesAdjustedLedger, true);
    assert.equal(cleanOut.eclAssessment.mismatchWarning, null);

    // Deliberate mismatch check
    const mismatchedOut = runUnifiedAuditEngine(
      buildVanguardDemoInput({
        settings: {
          eclAgingMatrix: [{ id: 'all', label: 'Unadjusted AR', grossAmount: 5500000, lossRatePct: 5 }],
        },
      })
    );
    assert.equal(mismatchedOut.eclAssessment.baseMatchesAdjustedLedger, false);
    assert.ok(mismatchedOut.eclAssessment.mismatchWarning);
  });

  it('D7: produces consistent indicative ISA 705 / ISA 570 opinion with separate Going Concern & Pro-Forma status banner', () => {
    const out = runUnifiedAuditEngine(buildVanguardDemoInput());
    assert.equal(out.opinion.indicativeLabel, 'Indicative opinion — subject to engagement partner judgment');
    assert.equal(out.opinion.goingConcernMaterialUncertainty, true);
    assert.ok(out.opinion.goingConcernParagraph.includes('ISA 570'));
    assert.match(
      out.opinion.fixedPackageStatusBanner,
      /Applied in pro-forma: 7 of 7 \| Booked by client: 3 of 7 \| Remaining unbooked: 4/
    );
  });

  it('D8: IAS 1.69–76 waiver obtained AFTER reporting date keeps debt CURRENT; waiver BEFORE with >=12m grace keeps NON-CURRENT', () => {
    const afterWaiver = runUnifiedAuditEngine(
      buildVanguardDemoInput({
        covenants: { waiverTiming: 'after-reporting-date', waiverGraceMonths: 18 },
      })
    );
    assert.equal(afterWaiver.bases.fullyAdjustedProForma.ias174DebtReclassifiedAmount, 6000000);
    assert.equal(afterWaiver.bases.fullyAdjustedProForma.currentLiabilities, 10300000);
    assert.ok(afterWaiver.bases.fullyAdjustedProForma.waiverDisclosureNote?.includes('IAS 1.76'));

    const beforeWaiver = runUnifiedAuditEngine(
      buildVanguardDemoInput({
        covenants: { waiverTiming: 'before-reporting-date', waiverGraceMonths: 12 },
      })
    );
    assert.equal(beforeWaiver.bases.fullyAdjustedProForma.ias174DebtReclassifiedAmount, 0);
    assert.equal(beforeWaiver.bases.fullyAdjustedProForma.currentLiabilities, 4300000);
    assert.equal(beforeWaiver.bases.fullyAdjustedProForma.longTermDebtRemaining, 6000000);
  });

  it('D9: Scenario analysis exposes assumptions and flags Bear case covenant BREACH visibly', () => {
    const out = runUnifiedAuditEngine(buildVanguardDemoInput());
    const bear = out.scenarios.find((s) => s.scenarioKey === 'bear');
    const bull = out.scenarios.find((s) => s.scenarioKey === 'bull');
    assert.ok(bear);
    assert.ok(bull);
    assert.equal(bear.overallCovenantStatus, 'BREACH');
    assert.equal(bear.interestCoverageStatus, 'BREACH');
    assert.equal(bear.unrestrictedCashStatus, 'BREACH');
    assert.equal(bull.overallCovenantStatus, 'PASS');
  });

  it('Part 2: Framework switcher dynamically updates citations across IFRS+ISA, US GAAP+PCAOB, and UK FRS 102', () => {
    const ifrs = runUnifiedAuditEngine(buildVanguardDemoInput({ frameworkBundle: 'IFRS_ISA' }));
    const usGaap = runUnifiedAuditEngine(buildVanguardDemoInput({ frameworkBundle: 'US_GAAP_PCAOB' }));
    const ukGaap = runUnifiedAuditEngine(buildVanguardDemoInput({ frameworkBundle: 'UK_FRS102_ISA_UK' }));

    assert.equal(ifrs.citations.debt_covenant_reclassification.primaryRef, 'IAS 1.74');
    assert.equal(ifrs.citations.restricted_cash_classification.primaryRef, 'IAS 1.66 / IAS 1.69');
    assert.equal(ifrs.citations.restricted_cash_disclosure.primaryRef, 'IAS 7.48');

    assert.equal(usGaap.citations.debt_covenant_reclassification.primaryRef, 'ASC 470-10-45');
    assert.equal(usGaap.citations.expected_credit_loss.primaryRef, 'ASC 326 (CECL)');
    assert.equal(usGaap.citations.audit_opinion.primaryRef, 'AU-C 705 / PCAOB AS 3105');

    assert.equal(ukGaap.citations.debt_covenant_reclassification.primaryRef, 'FRS 102 §4.7 / §11');
    assert.equal(ukGaap.citations.audit_opinion.primaryRef, 'ISA (UK) 705');
  });

  it('Part 3: Canonical Export File Naming enforces company priority, sanitization, 60-char cap, and -v2 deduplication', () => {
    resetExportFilenameTracker();
    const first = buildCanonicalReportFilename({
      companyName: 'Vanguard ColdChain Logistics Inc.',
      reportType: 'Fixed Audit Package',
      reportingPeriod: 'FY2025',
      date: '2026-03-15',
      ext: 'pdf',
    });
    const second = buildCanonicalReportFilename({
      companyName: 'Vanguard ColdChain Logistics Inc.',
      reportType: 'Fixed Audit Package',
      reportingPeriod: 'FY2025',
      date: '2026-03-15',
      ext: 'pdf',
    });
    const fallbackUpload = buildCanonicalReportFilename({
      uploadedFileName: 'Acme_Corp_TB_2025.xlsx',
      reportType: 'Financial Health',
      reportingPeriod: 'FY2025',
      date: '2026-03-15',
      ext: 'xlsx',
    });
    const fallbackUnnamed = buildCanonicalReportFilename({
      reportType: 'Audit Summary',
      reportingPeriod: 'FY2025',
      date: '2026-03-15',
      ext: 'pdf',
    });

    assert.equal(first, 'CalcuAudit_Vanguard-ColdChain-Logistics-Inc_Fixed-Audit-Package_FY2025_2026-03-15.pdf');
    assert.equal(second, 'CalcuAudit_Vanguard-ColdChain-Logistics-Inc_Fixed-Audit-Package_FY2025_2026-03-15-v2.pdf');
    assert.equal(fallbackUpload, 'CalcuAudit_Acme_Corp_TB_2025_Financial-Health_FY2025_2026-03-15.xlsx');
    assert.equal(fallbackUnnamed, 'CalcuAudit_Unnamed-Entity_Audit-Summary_FY2025_2026-03-15.pdf');
  });

  it('Part 4: SEO content library contains 9+ technical guides with <=65 char titles, <=165 char descriptions, and FAQs', () => {
    assert.ok(SEO_GUIDES.length >= 9, `Expected >= 9 guides, got ${SEO_GUIDES.length}`);
    for (const g of SEO_GUIDES) {
      assert.ok(g.metaTitle.length <= 65, `Meta title too long on ${g.slug}: ${g.metaTitle.length}`);
      assert.ok(g.metaDescription.length <= 165, `Meta desc too long on ${g.slug}: ${g.metaDescription.length}`);
      assert.ok(g.faqs.length >= 2, `Missing FAQs on ${g.slug}`);
    }
    assert.ok(SEO_GUIDES.some((g) => g.isLiveSampleReport));
  });
});
