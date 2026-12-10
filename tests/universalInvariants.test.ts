import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  runAllSelfTests,
  runSingleFixtureCheck,
} from './fixtures/invariantsRunner';
import {
  executeFixture,
  UNIVERSAL_TEST_FIXTURES,
} from './fixtures/index';
import {
  runIsa240JournalEntryTests,
  runUniversalAnomalyScanner,
} from '../src/engines/universalEngine';

describe('CalcuAudit Universal Zero-Dataset-Dependence Suite (Fixtures F1–F10 & 11 Property-Based Invariants)', () => {
  for (const fixture of UNIVERSAL_TEST_FIXTURES) {
    it(`Fixture ${fixture.id}: ${fixture.title}`, () => {
      const { check } = runSingleFixtureCheck(fixture);
      assert.equal(check.passed, true, check.detail);
    });
  }

  it('Executes all 11 Property-Based Invariants & Safety Guards across F1–F10 with 100% PASS', () => {
    const summary = runAllSelfTests();
    for (const c of summary.checks) {
      assert.equal(c.passed, true, `[${c.id}] ${c.title} failed: ${c.detail}`);
    }
    assert.equal(summary.passed, true);
    assert.equal(summary.totalChecks, 22); // 10 fixtures + 11 invariants + 1 guard bundle
  });

  it('Part 4.4 & 4.5: ISA 240 JE Tester & Scaled Non-Saturating Anomaly Scanner (Benford + IQR + Duplicates)', () => {
    const f1 = UNIVERSAL_TEST_FIXTURES[0];
    const { output } = executeFixture(f1);

    const jeList = [
      { id: 'JE-1', date: '2025-12-31', user: 'CFO_Admin', isSeniorManagement: true, isManual: true, accountCode: '4001', accountName: 'Revenue', statementLine: 'revenue' as const, debit: 0, credit: 50000 },
      { id: 'JE-2', date: '2025-12-28', user: 'Controller', isManual: true, accountCode: '6001', accountName: 'Opex', statementLine: 'opex' as const, debit: 20000, credit: 0 }, // Sunday weekend
      { id: 'JE-3', date: '2025-12-28', user: 'Controller', isManual: true, accountCode: '6001', accountName: 'Opex', statementLine: 'opex' as const, debit: 20000, credit: 0 }, // Duplicate
      { id: 'JE-4', date: '2025-12-31', user: 'PayrollBot', isManual: false, isRecurringCleared: true, accountCode: '6001', accountName: 'Payroll', statementLine: 'opex' as const, debit: 10000, credit: 0 },
    ];

    const isa = runIsa240JournalEntryTests(jeList, { periodEndDate: '2025-12-31', roundAmountDivisor: 1000 }, 'IFRS_ISA');
    assert.equal(isa.totalEntriesTested, 4);
    assert.equal(isa.clearedRecurringCount, 1);
    assert.equal(isa.flaggedCount, 3);
    assert.ok(isa.flags[0].riskTags.includes('Senior Management Poster'));
    assert.ok(isa.flags[0].riskTags.includes('Manual Revenue Entry'));

    const anom = runUniversalAnomalyScanner({
      accounts: output.bases.asSubmitted.accounts,
      journalEntries: jeList,
      overallMateriality: output.materiality.overallMateriality,
      fiscalPeriod: output.fiscalPeriodSlug,
      tbDifference: 0,
    });
    assert.equal(anom.fiscalPeriod, 'FY2025');
    assert.ok(anom.riskScore > 0 && anom.riskScore < 100, `Score must be scaled < 100, got ${anom.riskScore}`);
    assert.ok(anom.findings.some((f) => f.category === 'Duplicate Entry'));
  });
});
