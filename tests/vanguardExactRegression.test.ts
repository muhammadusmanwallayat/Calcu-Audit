import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildAuthoritativeSnapshot } from '../src/engines/authoritativeSnapshot';
import {
  buildVanguardExact35SnapshotInput,
  buildVanguardExact35CsvText,
  VANGUARD_EXACT_35_TB,
} from './fixtures/vanguardExact35';
import { executeLocalIntakeLayers } from '../src/intake/intakeWorker';

describe('Vanguard ColdChain Logistics Inc. — Exact 35-Account Source Regression Suite (Section 8.1 – 8.9)', () => {
  it('8.1: preserves all 35 original GL accounts with exact $51,050,000 Debits = $51,050,000 Credits ($0 variance) and zero EXT codes', async () => {
    const csvText = buildVanguardExact35CsvText();
    const bytes = new TextEncoder().encode(csvText);
    const { document: intake } = await executeLocalIntakeLayers('Vanguard_ColdChain_FY2025_Audit_Data_Pack.csv', bytes, {});

    assert.equal(intake.validationReport?.trialBalance.isBalanced, true);
    assert.equal(intake.validationReport?.trialBalance.totalDebits, 51050000);
    assert.equal(intake.validationReport?.trialBalance.totalCredits, 51050000);
    assert.equal(intake.validationReport?.trialBalance.difference, 0);

    const parsedAccountRows = intake.sheets[0].rows.filter((r) => !r.isSubtotal);
    assert.equal(parsedAccountRows.length, 35);
    assert.equal(VANGUARD_EXACT_35_TB.length, 35);

    const snap = buildAuthoritativeSnapshot(buildVanguardExact35SnapshotInput());
    const orig = snap.bases.ORIGINAL_UNADJUSTED;
    assert.equal(orig.accountCount, 35);
    assert.equal(orig.tbTotalDebits, 51050000);
    assert.equal(orig.tbTotalCredits, 51050000);
    assert.equal(orig.tbVariance, 0);
    assert.equal(orig.tbBalanced, true);
    assert.equal(orig.accountingEquationBalanced, true);
    assert.equal(
      orig.accounts.some((a) => /^EXT-/.test(a.accountCode)),
      false,
      'Must never convert original GL accounts into artificial EXT codes'
    );
  });

  it('8.2 & 8.8: reproduces exact unadjusted financial baseline and ISA 320 materiality ($150k / $105k / $7.5k)', () => {
    const snap = buildAuthoritativeSnapshot(buildVanguardExact35SnapshotInput());
    const orig = snap.bases.ORIGINAL_UNADJUSTED;

    assert.equal(orig.revenue, 25000000);
    assert.equal(orig.cogs, 17000000);
    assert.equal(orig.grossProfit, 8000000);
    assert.equal(orig.operatingExpenses, 4300000);
    assert.equal(orig.ebit, 3700000);
    assert.equal(orig.totalFinanceCosts, 700000);
    assert.equal(orig.profitBeforeTax, 3000000);
    assert.equal(orig.incomeTaxExpense, 600000);
    assert.equal(orig.netProfit, 2400000);

    assert.equal(snap.materiality.overallMateriality, 150000);
    assert.equal(snap.materiality.performanceMateriality, 105000);
    assert.equal(snap.materiality.clearlyTrivialThreshold, 7500);
  });

  it('8.3 & 8.4: faithfully executes all 7 source AJEs (AJE-05 $120k, AJE-06 $65k/$35k split, AJE-07 $300k non-expense) and exact fully adjusted figures', () => {
    const snap = buildAuthoritativeSnapshot(buildVanguardExact35SnapshotInput());
    const full = snap.bases.FULLY_ADJUSTED_PRO_FORMA;
    const posted = snap.bases.CLIENT_POSTED;

    // Posted vs Proposed strictly separated
    assert.deepEqual(posted.appliedAjeReferences, ['AJE-01', 'AJE-02']);
    assert.equal(posted.profitBeforeTax, 2400000); // 3,000,000 - 350,000 - 250,000

    // Verify individual AJE impacts
    const aje05 = snap.ajeImpacts.find((a) => a.reference === 'AJE-05');
    assert.equal(aje05?.amount, 120000); // Not $50,000 existing provision
    assert.equal(aje05?.pbtImpact, -120000);

    const aje06 = snap.ajeImpacts.find((a) => a.reference === 'AJE-06');
    assert.equal(aje06?.amount, 100000);
    assert.equal(aje06?.debitAccounts.length, 2); // Split into Shell Fleet Fuel ($65k) & GridPower Electricity ($35k)

    const aje07 = snap.ajeImpacts.find((a) => a.reference === 'AJE-07');
    assert.equal(aje07?.amount, 300000);
    assert.equal(aje07?.isClassificationOnly, true);
    assert.equal(aje07?.pbtImpact, 0); // Classification only, NOT an expense!

    // Check split lines in adjusted accounts
    const fuel = full.accounts.find((a) => a.accountCode === '5010');
    const elec = full.accounts.find((a) => a.accountCode === '5020');
    const restr = full.accounts.find((a) => a.accountCode === '1710');
    assert.equal(fuel?.closingDebit, 7565000); // 7,500,000 + 65,000
    assert.equal(elec?.closingDebit, 4535000); // 4,500,000 + 35,000
    assert.equal(restr?.closingDebit, 300000);

    // Exact Section 8.4 Fully Adjusted results (tax unchanged at $600,000)
    assert.equal(full.revenue, 24650000);
    assert.equal(full.grossProfit, 7430000);
    assert.equal(full.ebit, 2660000);
    assert.equal(full.profitBeforeTax, 1960000);
    assert.equal(full.netProfit, 1360000);
    assert.equal(full.tbBalanced, true);
    assert.equal(full.accountingEquationBalanced, true);
  });

  it('8.5 & 8.6: flags Receivables-to-ECL contradiction ($5,550k vs $5,150k) and AJE-03 Booked vs Unreversed status contradiction', () => {
    const snap = buildAuthoritativeSnapshot(buildVanguardExact35SnapshotInput());
    const orig = snap.bases.ORIGINAL_UNADJUSTED;
    const full = snap.bases.FULLY_ADJUSTED_PRO_FORMA;

    // Original gross AR = $4,100,000 domestic + $1,400,000 cross-border = $5,500,000
    assert.equal(orig.grossReceivables, 5500000);
    // Adjusted gross AR = $5,500,000 - $350,000 (AJE-01) + $400,000 (AJE-03) = $5,550,000
    assert.equal(full.grossReceivables, 5550000);

    const arExc = snap.reconciliationExceptions.find((e) => e.id === 'EXC-AR-ECL-BASE');
    assert.ok(arExc, 'Must raise formal reconciliation exception for $5,550k vs $5,150k ECL contradiction');
    assert.equal(arExc.expectedOrLedgerValue, 5550000);
    assert.equal(arExc.conflictingSourceValue, 5150000);
    assert.equal(arExc.difference, 400000);

    const aje03Exc = snap.reconciliationExceptions.find((e) => e.id === 'EXC-AJE-STATUS-AJE-03');
    assert.ok(aje03Exc, 'Must flag AJE-03 Booked schedule label vs unposted correcting entry contradiction');
  });

  it('8.7: computes exact HSBC cash covenant shortfall of $100,000 ($2,800k -> $2,400k vs $2,500k min) without deducting unpaid payables', () => {
    const snap = buildAuthoritativeSnapshot(buildVanguardExact35SnapshotInput());
    const orig = snap.bases.ORIGINAL_UNADJUSTED;
    const full = snap.bases.FULLY_ADJUSTED_PRO_FORMA;

    assert.equal(orig.unrestrictedCash, 2800000);
    assert.equal(orig.hasCovenantBreach, false);
    assert.equal(orig.covenantResults[0].headroomOrShortfall, 300000); // $2.8M - $2.5M = +$300k headroom

    assert.equal(full.unrestrictedCash, 2400000); // $2.8M - $400k (AJE-03); AJE-06 $100k payable NOT deducted!
    assert.equal(full.hasCovenantBreach, true);
    assert.equal(full.covenantResults[0].status, 'BREACH');
    assert.equal(full.covenantResults[0].headroomOrShortfall, -100000); // Exact $100,000 shortfall!
    assert.equal(full.reclassifiedDebtCurrent, 6000000); // HSBC $6M loan reclassified to current under IAS 1.74
  });

  it('8.9 & Section 16: applies ISA 705 materiality + pervasiveness logic (Qualified, NOT automatic Adverse) and verifies cross-report consistency', () => {
    const snap = buildAuthoritativeSnapshot(buildVanguardExact35SnapshotInput());

    // Quantitative unadjusted SUD = 220k (AJE-04) + 120k (AJE-05) + 100k (AJE-06) = $440,000 (2.93x OM)
    // Confined to specific elements & < 50% PBT -> Qualified, NOT automatic Adverse!
    assert.equal(snap.opinionSupport.materialityAssessment.unadjustedQuantitativeTotal, 440000);
    assert.equal(snap.opinionSupport.materialityAssessment.multipleOfOverallMateriality, 2.93);
    assert.equal(snap.opinionSupport.suggestedOpinion, 'Qualified');
    assert.equal(snap.opinionSupport.pervasivenessAssessment.isPervasive, false);
    assert.equal(snap.opinionSupport.isIllustrativeSupportOnly, true);

    // Cross-report consistency passes across all 16 metrics when consuming the single snapshot
    assert.equal(snap.crossReportConsistency.allConsistent, true);
    assert.equal(snap.crossReportConsistency.checkedMetricsCount, 16);

    // Injecting an inconsistent figure in one report MUST block final approval!
    const inconsistentSnap = buildAuthoritativeSnapshot({
      ...buildVanguardExact35SnapshotInput(),
      reportFiguresToVerify: [
        { reportId: 'trial-balance', reportName: 'Trial Balance', basisId: 'ORIGINAL_UNADJUSTED', figures: { revenue: 25000000 } },
        { reportId: 'financial-health', reportName: 'Financial Health Report', basisId: 'ORIGINAL_UNADJUSTED', figures: { revenue: 0 } },
      ],
    });
    assert.equal(inconsistentSnap.crossReportConsistency.allConsistent, false);
    assert.equal(inconsistentSnap.crossReportConsistency.approvalBlocked, true);
    assert.equal(inconsistentSnap.crossReportConsistency.discrepancies.length, 1);
  });
});
