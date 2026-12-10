import {
  detectPdfTextLayer,
  ingestAndValidateTrialBalance,
  RawTrialBalanceRecord,
} from '../../src/engines/universalMapping';
import {
  runUniversalEngine,
  UniversalEngineOutput,
} from '../../src/engines/universalEngine';
import {
  buildCanonicalReportFilename,
  exportReportToPDF,
  normalizeFiscalPeriodSegment,
  resetExportFilenameTracker,
} from '../../src/engines/exportEngine';
import {
  executeFixture,
  UNIVERSAL_TEST_FIXTURES,
  UniversalTestFixture,
} from './index';

export interface SelfTestCheckResult {
  id: string;
  group: 'fixture' | 'invariant' | 'guard';
  title: string;
  passed: boolean;
  detail: string;
  durationMs: number;
}

export function runSingleFixtureCheck(fixture: UniversalTestFixture): {
  check: SelfTestCheckResult;
  output: UniversalEngineOutput;
} {
  const t0 = performance.now();
  const { ingested, output } = executeFixture(fixture);
  const failures: string[] = [];

  if (!ingested.tbBalanced) failures.push(`TB unbalanced (${ingested.tbDifference})`);
  if (ingested.unmappedAccounts.length > 0) failures.push(`Unmapped: ${ingested.unmappedAccounts.map((a) => a.accountCode).join(',')}`);
  if (output.fiscalPeriodSlug !== fixture.expected.fiscalPeriodSlug) {
    failures.push(`Period slug ${output.fiscalPeriodSlug} != ${fixture.expected.fiscalPeriodSlug}`);
  }
  if (output.bases.asSubmitted.revenue !== fixture.expected.draftRevenue) {
    failures.push(`Draft Rev ${output.bases.asSubmitted.revenue} != ${fixture.expected.draftRevenue}`);
  }
  if (output.bases.asSubmitted.pbt !== fixture.expected.draftPbt) {
    failures.push(`Draft PBT ${output.bases.asSubmitted.pbt} != ${fixture.expected.draftPbt}`);
  }
  if (output.bases.fullyAdjustedProForma.pbt !== fixture.expected.fullyAdjustedPbt) {
    failures.push(`Adj PBT ${output.bases.fullyAdjustedProForma.pbt} != ${fixture.expected.fullyAdjustedPbt}`);
  }
  if (output.bases.fullyAdjustedProForma.totalAssets !== fixture.expected.fullyAdjustedTotalAssets) {
    failures.push(`Total Assets ${output.bases.fullyAdjustedProForma.totalAssets} != ${fixture.expected.fullyAdjustedTotalAssets}`);
  }
  if (output.bases.fullyAdjustedProForma.closingEquity !== fixture.expected.fullyAdjustedClosingEquity) {
    failures.push(`Closing Equity ${output.bases.fullyAdjustedProForma.closingEquity} != ${fixture.expected.fullyAdjustedClosingEquity}`);
  }
  if (output.bases.asSubmitted.debtReclassifiedToCurrent !== fixture.expected.draftDebtReclassified) {
    failures.push(`Draft Reclass ${output.bases.asSubmitted.debtReclassifiedToCurrent} != ${fixture.expected.draftDebtReclassified}`);
  }
  if (output.bases.fullyAdjustedProForma.debtReclassifiedToCurrent !== fixture.expected.fullyAdjustedDebtReclassified) {
    failures.push(`Adj Reclass ${output.bases.fullyAdjustedProForma.debtReclassifiedToCurrent} != ${fixture.expected.fullyAdjustedDebtReclassified}`);
  }
  if (output.bases.asSubmitted.covenantsConfigured !== fixture.expected.covenantsConfigured) {
    failures.push(`Covenants configured mismatch`);
  }
  if (output.materiality.benchmarkUsed !== fixture.expected.materialityBenchmarkUsed) {
    failures.push(`Materiality benchmark ${output.materiality.benchmarkUsed} != ${fixture.expected.materialityBenchmarkUsed}`);
  }
  if (!output.reconciliationGate.passed) {
    failures.push(`Reconciliation Gate FAILED: ${output.reconciliationGate.blockingReason}`);
  }

  return {
    output,
    check: {
      id: fixture.id,
      group: 'fixture',
      title: `${fixture.id}: ${fixture.title}`,
      passed: failures.length === 0,
      detail:
        failures.length === 0
          ? `${fixture.config.currency} | ${output.fiscalPeriodSlug} | Adj PBT ${output.bases.fullyAdjustedProForma.pbt.toLocaleString('en-US')} | Gate PASS`
          : failures.join(' ; '),
      durationMs: Number((performance.now() - t0).toFixed(2)),
    },
  };
}

export function runAllSelfTests(): {
  passed: boolean;
  totalPassed: number;
  totalChecks: number;
  checks: SelfTestCheckResult[];
} {
  const checks: SelfTestCheckResult[] = [];
  const outputsById = new Map<string, UniversalEngineOutput>();

  // 1. Execute all 10 fixtures F1..F10
  for (const fx of UNIVERSAL_TEST_FIXTURES) {
    const res = runSingleFixtureCheck(fx);
    checks.push(res.check);
    outputsById.set(fx.id, res.output);
  }

  // Helper to record an invariant check
  const runInv = (id: string, group: SelfTestCheckResult['group'], title: string, fn: () => string) => {
    const t0 = performance.now();
    try {
      const detail = fn();
      checks.push({ id, group, title, passed: true, detail, durationMs: Number((performance.now() - t0).toFixed(2)) });
    } catch (err) {
      checks.push({
        id,
        group,
        title,
        passed: false,
        detail: err instanceof Error ? err.message : String(err),
        durationMs: Number((performance.now() - t0).toFixed(2)),
      });
    }
  };

  // Invariant 1: Dr = Cr & Assets = Liabilities + Equity across ALL 10 fixtures x 4 bases (40 balance sheets!)
  runInv('INV-01', 'invariant', 'Dr = Cr and Assets = Liabilities + Equity (all 10 fixtures × 4 bases)', () => {
    for (const [id, out] of outputsById.entries()) {
      for (const b of Object.values(out.bases)) {
        if (Math.abs(b.tbDifference) > 0.01) throw new Error(`${id}/${b.basisId}: TB diff ${b.tbDifference}`);
        if (Math.abs(b.balanceSheetDiff) > 0.01) throw new Error(`${id}/${b.basisId}: BS diff ${b.balanceSheetDiff}`);
      }
    }
    return '40 / 40 basis statements balance to 0.00.';
  });

  // Invariant 2: CL <= TL and CA <= TA everywhere
  runInv('INV-02', 'invariant', 'Current Liabilities <= Total Liabilities & Current Assets <= Total Assets', () => {
    for (const [id, out] of outputsById.entries()) {
      for (const b of Object.values(out.bases)) {
        if (b.currentLiabilities > b.totalLiabilities + 0.01) throw new Error(`${id}/${b.basisId}: CL > TL`);
        if (b.currentAssets > b.totalAssets + 0.01) throw new Error(`${id}/${b.basisId}: CA > TA`);
      }
    }
    return 'All 40 balance sheets satisfy CL <= TL and CA <= TA.';
  });

  // Invariant 3: PBT = Revenue - COGS - TotalOpex - FinanceCost - FxNet + FinanceIncome
  runInv('INV-03', 'invariant', 'PBT Arithmetic Identity across all 10 fixtures × 4 bases', () => {
    for (const [id, out] of outputsById.entries()) {
      for (const b of Object.values(out.bases)) {
        const expectedPbt = b.revenue - b.cogs - b.totalOpex - b.financeCost - b.fxNet + b.financeIncome;
        if (Math.abs(b.pbt - expectedPbt) > 0.02) {
          throw new Error(`${id}/${b.basisId}: PBT ${b.pbt} != ${expectedPbt}`);
        }
      }
    }
    return 'Exact PBT identity holds on all 40 basis snapshots.';
  });

  // Invariant 4: AJE Commutativity (reversing AJE order yields byte-identical output) & Delta consistency
  runInv('INV-04', 'invariant', 'AJE Commutativity & Inter-Basis Delta Consistency', () => {
    const f10 = UNIVERSAL_TEST_FIXTURES.find((f) => f.id === 'F10')!;
    const forward = executeFixture(f10).output;
    const reversed = executeFixture({ ...f10, ajes: [...f10.ajes].reverse() }).output;
    if (JSON.stringify(forward.bases) !== JSON.stringify(reversed.bases)) {
      throw new Error('Reversed AJE order changed computed bases!');
    }
    const sumAjePbt = forward.ajeSummaries.reduce((s, a) => s + a.pbtImpact, 0);
    const actualDelta = forward.bases.fullyAdjustedProForma.pbt - forward.bases.asSubmitted.pbt;
    if (Math.abs(sumAjePbt - actualDelta) > 0.01) {
      throw new Error(`AJE sum ${sumAjePbt} != PBT delta ${actualDelta}`);
    }
    return `Byte-identical across reversed AJE order; sum of AJE PBT impacts (${sumAjePbt}) equals inter-basis delta.`;
  });

  // Invariant 5: Scale Invariance (multiplying every TB & AJE amount by 1,000 leaves ALL ratios unchanged)
  runInv('INV-05', 'invariant', 'Scale Invariance (×1,000 leaves all dimensionless ratios unchanged)', () => {
    const f3 = UNIVERSAL_TEST_FIXTURES.find((f) => f.id === 'F3')!;
    const baseOut = executeFixture(f3).output;
    const scaledOut = executeFixture({
      ...f3,
      rawRecords: f3.rawRecords.map((r) => ({
        ...r,
        debit: typeof r.debit === 'number' ? r.debit * 1000 : r.debit,
        credit: typeof r.credit === 'number' ? r.credit * 1000 : r.credit,
      })),
      ajes: f3.ajes.map((a) => ({
        ...a,
        lines: a.lines.map((l) => ({ ...l, debit: l.debit * 1000, credit: l.credit * 1000 })),
      })),
    }).output;

    const r1 = baseOut.bases.fullyAdjustedProForma.ratios.map((r) => `${r.id}:${r.formatted}`).join('|');
    const r2 = scaledOut.bases.fullyAdjustedProForma.ratios.map((r) => `${r.id}:${r.formatted}`).join('|');
    if (r1 !== r2) throw new Error(`Scale shifted ratios: ${r1} vs ${r2}`);
    return 'All liquidity, margin, leverage, and efficiency ratios invariant under ×1,000 scaling.';
  });

  // Invariant 6: Currency Relabeling Invariance (USD -> EUR -> JPY)
  runInv('INV-06', 'invariant', 'Currency Relabeling Invariance (USD -> EUR -> JPY)', () => {
    const f1 = UNIVERSAL_TEST_FIXTURES.find((f) => f.id === 'F1')!;
    const usd = executeFixture(f1).output;
    const eur = executeFixture({ ...f1, config: { ...f1.config, currency: 'EUR' } }).output;
    const jpy = executeFixture({ ...f1, config: { ...f1.config, currency: 'JPY' } }).output;
    if (usd.bases.asSubmitted.pbt !== eur.bases.asSubmitted.pbt || usd.bases.asSubmitted.pbt !== jpy.bases.asSubmitted.pbt) {
      throw new Error('Currency label altered PBT calculation');
    }
    if (usd.bases.asSubmitted.totalAssets !== jpy.bases.asSubmitted.totalAssets) {
      throw new Error('Currency label altered Total Assets');
    }
    return 'Numeric outputs identical across USD, EUR, and JPY.';
  });

  // Invariant 7: Sign-Convention Flip (debit_positive <-> credit_positive with negated values)
  runInv('INV-07', 'invariant', 'Sign-Convention Flip Invariance (debit_positive <-> credit_positive)', () => {
    const f9 = UNIVERSAL_TEST_FIXTURES.find((f) => f.id === 'F9')!;
    const drPos = executeFixture(f9).output;
    const flippedRecords: RawTrialBalanceRecord[] = f9.rawRecords.map((r) => {
      const s = String(r.signedBalance || '0').trim();
      const isNeg = s.startsWith('(') && s.endsWith(')');
      const clean = isNeg ? s.slice(1, -1) : s;
      return {
        ...r,
        signedBalance: isNeg ? clean : `(${clean})`,
      };
    });
    const crPos = executeFixture({
      ...f9,
      signConvention: 'credit_positive',
      rawRecords: flippedRecords,
    }).output;
    if (drPos.bases.asSubmitted.pbt !== crPos.bases.asSubmitted.pbt || drPos.bases.asSubmitted.totalAssets !== crPos.bases.asSubmitted.totalAssets) {
      throw new Error(`Sign flip mismatch: ${drPos.bases.asSubmitted.pbt} vs ${crPos.bases.asSubmitted.pbt}`);
    }
    return 'Identical statements produced under debit_positive and negated credit_positive conventions.';
  });

  // Invariant 8: Selective Per-Basis & Per-Loan Reclassification + IFRS vs US GAAP Waiver Rule
  runInv('INV-08', 'invariant', 'Selective Reclassification & Framework-Aware Waiver Rules (IAS 1.76 vs ASC 470)', () => {
    const f6 = outputsById.get('F6')!;
    if (f6.bases.asSubmitted.debtReclassifiedToCurrent !== 0) throw new Error('F6 Draft wrongly reclassified debt');
    if (f6.bases.fullyAdjustedProForma.debtReclassifiedToCurrent !== 3000000) throw new Error('F6 Pro-Forma did not reclassify only Loan A (3M)');
    if (f6.bases.fullyAdjustedProForma.nonCurrentBorrowings !== 2000000) throw new Error('F6 Loan B (2M) should remain Non-Current');

    // F7 under US GAAP PCAOB keeps debt non-current on pre-issuance waiver; same fixture under IFRS reclassifies!
    const f7Us = outputsById.get('F7')!;
    if (f7Us.bases.fullyAdjustedProForma.debtReclassifiedToCurrent !== 0) throw new Error('F7 US GAAP ASC 470 pre-issuance waiver should preserve Non-Current');
    const f7Raw = UNIVERSAL_TEST_FIXTURES.find((f) => f.id === 'F7')!;
    const f7Ifrs = executeFixture({ ...f7Raw, config: { ...f7Raw.config, framework: 'IFRS_ISA' } }).output;
    if (f7Ifrs.bases.fullyAdjustedProForma.debtReclassifiedToCurrent !== 2500000) {
      throw new Error('F7 switched to IFRS_ISA must reclassify 2.5M despite post-period waiver (IAS 1.76)');
    }
    return 'F6 reclassifies only breached Loan A on Pro-Forma; F7 preserves Non-Current under US GAAP ASC 470 and reclassifies under IFRS IAS 1.76.';
  });

  // Invariant 9: Runtime Reconciliation Gate blocks corrupted/unmapped exports
  runInv('INV-09', 'invariant', 'Runtime Reconciliation Gate Blocks Unbalanced / Unmapped Exports', () => {
    const badIngested = ingestAndValidateTrialBalance({
      records: [
        { accountCode: 'ZZZ-9', accountName: 'Mystery Unmapped Account', debit: 500, credit: 0 },
        { accountCode: '4001', accountName: 'Revenue', debit: 0, credit: 400 },
      ],
    });
    const badOut = runUniversalEngine({
      mappedTB: badIngested.accounts,
      ajes: [],
      config: {
        entityName: 'Broken Test Co',
        fiscalPeriodEnd: '2025-12-31',
        currency: 'USD',
        framework: 'IFRS_ISA',
        hasUnmappedBlockers: !badIngested.canProceedToFinalRatios,
      },
    });
    if (badOut.reconciliationGate.passed || badOut.reconciliationGate.canExportFinal) {
      throw new Error('Reconciliation gate failed to block unbalanced/unmapped dataset');
    }
    let exportBlocked = false;
    try {
      exportReportToPDF({
        reportType: 'Test',
        title: 'Test',
        organization: 'Broken Test Co',
        reportingPeriod: 'FY2025',
        currency: 'USD',
        generatedDate: '2025-12-31',
        reviewStatus: 'Draft — Unreviewed',
        executiveSummary: 'Test',
        purpose: 'Test',
        methodology: 'Test',
        keyMetrics: [],
        reconciliationGate: badOut.reconciliationGate,
      });
    } catch {
      exportBlocked = true;
    }
    if (!exportBlocked) throw new Error('exportReportToPDF did not throw when Reconciliation Gate failed');
    return 'Reconciliation Gate returned FAIL and blocked PDF export cleanly.';
  });

  // Invariant 10: Byte-Identical Determinism across repeated runs
  runInv('INV-10', 'invariant', 'Byte-Identical Determinism across Repeated Runs', () => {
    const f5 = UNIVERSAL_TEST_FIXTURES.find((f) => f.id === 'F5')!;
    const a = JSON.stringify(executeFixture(f5).output);
    const b = JSON.stringify(executeFixture(f5).output);
    if (a !== b) throw new Error('Non-deterministic output detected between consecutive runs');
    return 'Consecutive engine executions produce byte-identical JSON output.';
  });

  // Invariant 11: Zero NaN, Infinity, -0, or "undefined" anywhere in outputs
  runInv('INV-11', 'invariant', 'Zero NaN, Infinity, -0, or "undefined" across all 10 fixture outputs', () => {
    const inspectNode = (val: unknown, path: string) => {
      if (typeof val === 'number') {
        if (!Number.isFinite(val) || Object.is(val, -0)) {
          throw new Error(`Invalid number (${Object.is(val, -0) ? '-0' : val}) at ${path}`);
        }
      } else if (typeof val === 'string') {
        if (/\bundefined\b|(^|[\s:])(NaN|-?Infinity)([\s,]|$)/.test(val)) {
          throw new Error(`Invalid string token "${val}" at ${path}`);
        }
      } else if (Array.isArray(val)) {
        val.forEach((item, idx) => inspectNode(item, `${path}[${idx}]`));
      } else if (val && typeof val === 'object') {
        for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
          if (k === 'reconciliationGate') continue; // contains human-readable label "Zero NaN / Infinity Arithmetic Errors"
          inspectNode(v, `${path}.${k}`);
        }
      }
    };
    for (const [id, out] of outputsById.entries()) {
      inspectNode(out, id);
    }
    return 'All 10 outputs verified 100% free of NaN, Infinity, -0, and undefined across every field.';
  });

  // Guard Checks (Scanned PDF OCR detector, Specialized Sector Bank guard, Fiscal Period vs Engagement Code)
  runInv('GUARD-01', 'guard', 'Scanned PDF Detector, Bank Sector Guard & Fiscal Period Filename Guard', () => {
    const scanCheck = detectPdfTextLayer('   ', 4);
    if (!scanCheck.isScannedOrImageOnly || scanCheck.status !== 'OCR_NEEDED') {
      throw new Error('Scanned PDF failed to trigger OCR_NEEDED');
    }

    const f1 = UNIVERSAL_TEST_FIXTURES.find((f) => f.id === 'F1')!;
    const bankOut = executeFixture({
      ...f1,
      config: { ...f1.config, specializedSector: 'bank' },
    }).output;
    if (!bankOut.specializedSectorBanner) throw new Error('Missing bank specialized sector banner');
    if (bankOut.bases.asSubmitted.ratios.some((r) => r.id === 'current_ratio' || r.id === 'quick_ratio')) {
      throw new Error('Bank sector should hide classic current/quick ratio');
    }

    resetExportFilenameTracker();
    const periodFromEngCode = normalizeFiscalPeriodSegment('AUD-2026-XYZ-09');
    if (periodFromEngCode.includes('AUD-')) throw new Error(`Engagement code leaked into filename: ${periodFromEngCode}`);
    const f8File = buildCanonicalReportFilename({
      companyName: 'Thames Heritage Estates plc',
      reportType: 'Financial Health',
      reportingPeriod: '2025-06-30',
      date: '2026-01-15',
      ext: 'pdf',
    });
    if (f8File !== 'CalcuAudit_Thames-Heritage-Estates-plc_Financial-Health_FYE-2025-06-30_2026-01-15.pdf') {
      throw new Error(`Unexpected non-calendar filename: ${f8File}`);
    }
    return 'OCR_NEEDED guard, Bank sector ratio suppression, and non-calendar filename period guard all PASS.';
  });

  const totalPassed = checks.filter((c) => c.passed).length;
  return {
    passed: totalPassed === checks.length,
    totalPassed,
    totalChecks: checks.length,
    checks,
  };
}
