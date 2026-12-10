import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { runHundredDatasetAccuracySuite } from './fixtures/hundredDatasets';
import { executeLocalIntakeLayers } from '../src/intake/intakeWorker';
import { sanitizeZipEntryName, unpackFinancialZipArchive } from '../src/intake/layerZip';
import { parseBytesThroughIntakePipeline } from '../src/intake/pipeline';

describe('CalcuAudit — 100-Dataset Audit Accuracy Validation & Universal Intake Hardening (Section 17)', () => {
  it('achieves 100/100 (100%) accuracy across exact Section 17 format matrix (25 PDF, 25 CSV, 25 XLSX, 15 XLS BIFF8, 10 Mixed ZIP) and all 8 acceptance targets', async () => {
    const summary = await runHundredDatasetAccuracySuite();
    assert.equal(summary.totalDatasets, 100);

    // Exact Section 17 format distribution assertions
    assert.equal(summary.formatBreakdown.pdf_tables.total, 25);
    assert.equal(summary.formatBreakdown.csv_standard.total, 25);
    assert.equal(summary.formatBreakdown.xlsx_workbook.total, 25);
    assert.equal(summary.formatBreakdown.xls_biff8.total, 15);
    assert.equal(summary.formatBreakdown.mixed_zip_bundle.total, 10);

    // All 13 Section 17 industries represented
    assert.equal(Object.keys(summary.industryBreakdown).length, 13);
    for (const [ind, stat] of Object.entries(summary.industryBreakdown)) {
      assert.ok(stat.total >= 7, `Industry ${ind} has at least 7 datasets`);
      assert.equal(stat.passed, stat.total, `Industry ${ind} achieved 100% pass rate`);
    }

    const failed = summary.results.filter((r) => !r.passed);
    if (failed.length > 0) {
      const sample = failed
        .slice(0, 5)
        .map((f) => `${f.id} (${f.sourceFormat}/${f.sourceSubVariant}/${f.scenario}/${f.framework}): ${f.failures.join(' | ')}`)
        .join('\n');
      assert.fail(`${failed.length}/100 datasets failed:\n${sample}`);
    }

    assert.equal(summary.passedDatasets, 100);
    assert.equal(summary.overallAccuracyPct, 100);

    // All 8 Section 17 acceptance targets
    assert.ok(summary.section17Metrics.validFileProcessingPct >= 98);
    assert.ok(summary.section17Metrics.criticalFieldExtractionPct >= 95);
    assert.equal(summary.section17Metrics.deterministicCalculationPct, 100);
    assert.equal(summary.section17Metrics.trialBalanceLogicPct, 100);
    assert.equal(summary.section17Metrics.doubleEntryValidationPct, 100);
    assert.equal(summary.section17Metrics.crossReportConsistencyPct, 100);
    assert.equal(summary.section17Metrics.ajeLifecycleLogicPct, 100);
    assert.equal(summary.section17Metrics.deterministicOpinionPct, 100);

    // All 7 dimension accuracies
    assert.equal(summary.categoryAccuracy.ingestionPct, 100);
    assert.equal(summary.categoryAccuracy.accountingPct, 100);
    assert.equal(summary.categoryAccuracy.ratiosPct, 100);
    assert.equal(summary.categoryAccuracy.materialityPct, 100);
    assert.equal(summary.categoryAccuracy.covenantsPct, 100);
    assert.equal(summary.categoryAccuracy.auditOpinionPct, 100);
    assert.equal(summary.categoryAccuracy.reportConsistencyPct, 100);
  });

  it('blocks Zip-Slip traversal and macOS resource forks while safely unpacking financial ZIP archives', async () => {
    assert.equal(sanitizeZipEntryName('../etc/passwd'), null);
    assert.equal(sanitizeZipEntryName('__MACOSX/._tb.csv'), null);
    assert.equal(sanitizeZipEntryName('.DS_Store'), null);
    assert.equal(sanitizeZipEntryName('statements/2025_tb.csv'), 'statements/2025_tb.csv');

    const zip = new JSZip();
    zip.file('__MACOSX/._tb.csv', 'junk');
    zip.file('.DS_Store', 'junk');
    zip.file('readme.exe', 'unsupported');
    zip.file(
      'clean_tb.csv',
      [
        'Entity Name: ZipCo Ltd',
        'Currency: USD',
        'Account Code,Account Name,Debit,Credit',
        '1010,Cash,50000,0',
        '3010,Share Capital,0,50000',
      ].join('\n')
    );
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const unpacked = await unpackFinancialZipArchive('bundle.zip', bytes);
    assert.equal(unpacked.entries.length, 1);
    assert.equal(unpacked.entries[0].originalPath, 'clean_tb.csv');
    assert.equal(unpacked.skippedUnsupported.length, 1);

    const parsed = await executeLocalIntakeLayers('bundle.zip', bytes);
    assert.equal(parsed.document.sheets.length, 1);
    assert.equal(parsed.document.validationReport?.trialBalance.isBalanced, true);
    assert.equal(parsed.document.validationReport?.financialStatements.accountingEquationBalanced, true);
  });

  it('honestly reports configurable processing limits instead of silently truncating rows', async () => {
    const rows = ['Account Code,Account Name,Debit,Credit'];
    for (let i = 1; i <= 30; i++) {
      rows.push(`${1000 + i},Account ${i},100,0`);
    }
    const bytes = new TextEncoder().encode(rows.join('\n'));
    const doc = await parseBytesThroughIntakePipeline('large_tb.csv', bytes, {
      limits: { maxRowsPerSheet: 15 },
    });

    assert.ok(doc.processingLimits && doc.processingLimits.length === 1);
    assert.equal(doc.processingLimits![0].dimension, 'rows');
    assert.equal(doc.processingLimits![0].processedCount, 15);
    assert.equal(doc.processingLimits![0].totalCount, 31);
    assert.equal(doc.processingLimits![0].remainingCount, 16);
    assert.equal(doc.requiresMandatoryReview, true);
  });

  it('Financial Data Validation Engine catches unbalanced TB, duplicates, missing codes, mixed currencies, and period mismatches without auto-balancing', async () => {
    const csv = [
      'Entity Name: Validation Check Corp',
      'Currency: USD',
      'Period End: 2025-12-31',
      'Account Code,Account Name,Date,Debit,Credit',
      '1010,Cash,2025-12-31,$100000,0',
      '1010,Cash,2025-12-31,$100000,0',
      ',Missing Code Expense,2021-01-15,€25000,0',
      '3010,Share Capital,2025-12-31,0,90000',
    ].join('\n');
    const doc = await parseBytesThroughIntakePipeline('validation_issues.csv', new TextEncoder().encode(csv));
    const vr = doc.validationReport!;
    assert.ok(vr);
    assert.equal(vr.status, 'Errors Found');
    assert.equal(vr.trialBalance.isBalanced, false);
    assert.notEqual(vr.trialBalance.difference, 0);
    assert.ok(vr.trialBalance.duplicateAccountCount >= 1);
    assert.ok(vr.trialBalance.missingAccountCodeCount >= 1);
    assert.equal(vr.trialBalance.hasInconsistentCurrencies, true);
    assert.ok(vr.trialBalance.periodMismatchCount >= 1);
  });
});
