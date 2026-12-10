import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Loader2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { runAllSelfTests } from '../../tests/fixtures/invariantsRunner';
import {
  runHundredDatasetAccuracySuite,
  type DatasetScenarioType,
  type DatasetSourceFormat,
  type HundredDatasetSuiteSummary,
} from '../../tests/fixtures/hundredDatasets';
import { UNIVERSAL_STANDING_DISCLAIMER } from '../engines/universalEngine';

const FORMAT_LABELS: Record<DatasetSourceFormat, string> = {
  pdf_tables: 'PDF Tables (25)',
  csv_standard: 'CSV / EU / TSV (25)',
  xlsx_workbook: 'Excel .xlsx (25)',
  xls_biff8: 'Legacy .xls BIFF8 (15)',
  mixed_zip_bundle: 'Mixed ZIP Bundle (10)',
};

const SCENARIO_LABELS: Record<DatasetScenarioType, string> = {
  clean_profitable: 'Clean Profitable',
  booked_aje_profitable: 'Booked AJE',
  unadjusted_sud_material: 'Material SUD',
  loss_making_fallback: 'Loss-Making ISA 320',
  ifrs_covenant_breach_reclass: 'IFRS IAS 1.74/1.76 Breach',
  usgaap_waiver_preserved: 'US GAAP ASC 470 Waiver',
  unbalanced_tb_guard: 'Unbalanced TB Guard',
};

export const SelfTestView: React.FC = () => {
  const [runCounter, setRunCounter] = useState(0);
  const [benchmarkRunCounter, setBenchmarkRunCounter] = useState(0);
  const [benchmarkLoading, setBenchmarkLoading] = useState(true);
  const [benchmarkSummary, setBenchmarkSummary] = useState<HundredDatasetSuiteSummary | null>(null);
  const [formatFilter, setFormatFilter] = useState<string>('all');
  const [scenarioFilter, setScenarioFilter] = useState<string>('all');
  const [showAllDatasets, setShowAllDatasets] = useState(false);

  const report = useMemo(() => {
    void runCounter;
    return runAllSelfTests();
  }, [runCounter]);

  useEffect(() => {
    let active = true;
    setBenchmarkLoading(true);
    void runHundredDatasetAccuracySuite().then((summary) => {
      if (!active) return;
      setBenchmarkSummary(summary);
      setBenchmarkLoading(false);
    });
    return () => {
      active = false;
    };
  }, [benchmarkRunCounter]);

  const fixtureChecks = report.checks.filter((c) => c.group === 'fixture');
  const invariantChecks = report.checks.filter((c) => c.group !== 'fixture');

  const filteredDatasets = useMemo(() => {
    if (!benchmarkSummary) return [];
    return benchmarkSummary.results.filter((r) => {
      if (formatFilter !== 'all' && r.sourceFormat !== formatFilter) return false;
      if (scenarioFilter !== 'all' && r.scenario !== scenarioFilter) return false;
      return true;
    });
  }, [benchmarkSummary, formatFilter, scenarioFilter]);

  const displayedDatasets = showAllDatasets ? filteredDatasets : filteredDatasets.slice(0, 20);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="h-4 w-4" /> Live Browser Calculation, Ingestion &amp; Audit Accuracy Verification
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            CalcuAudit Verification Suite (F1–F10, 11 Invariants &amp; 100-Dataset Benchmark)
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Runs all 10 global fixtures, 11 mathematical invariants, and 100 independent financial datasets across 25 PDF, 25 CSV, 25 XLSX, 15 legacy XLS (BIFF8), and 10 Mixed ZIP bundles live against an independent Decimal.js oracle.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div
            data-testid="self-test-summary-badge"
            className={`rounded-xl px-4 py-2 text-sm font-extrabold ${
              report.passed
                ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300'
            }`}
          >
            {report.passed ? 'ALL PASS' : 'FAILED'} ({report.totalPassed}/{report.totalChecks})
          </div>
          <button
            type="button"
            onClick={() => {
              setRunCounter((c) => c + 1);
              setBenchmarkRunCounter((c) => c + 1);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-blue-800 px-4 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Re-Run Live
          </button>
        </div>
      </header>

      {/* Section 1: 100-Dataset Audit Accuracy Benchmark */}
      <section
        data-testid="hundred-dataset-scorecard"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              1. 100-Dataset Automated Audit Accuracy Benchmark (DS-001 – DS-100)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              13 industries (incl. Bank &amp; Insurance) · 6 global standards frameworks · 10 currencies · 25 PDF / 25 CSV / 25 XLSX / 15 XLS BIFF8 / 10 Mixed ZIP.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {benchmarkLoading ? (
              <span className="inline-flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Running 100 datasets...
              </span>
            ) : benchmarkSummary ? (
              <div
                data-testid="hundred-dataset-badge"
                className={`rounded-xl px-4 py-2 text-sm font-extrabold font-mono ${
                  benchmarkSummary.failedDatasets === 0
                    ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300'
                }`}
              >
                {benchmarkSummary.passedDatasets}/{benchmarkSummary.totalDatasets} ({benchmarkSummary.overallAccuracyPct.toFixed(1)}%) · {benchmarkSummary.durationMs}ms
              </div>
            ) : null}
          </div>
        </div>

        {benchmarkSummary && (
          <>
            {/* 8 Acceptance Target Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                ['Valid File Processing', benchmarkSummary.section17Metrics.validFileProcessingPct, '>= 98%'],
                ['Critical Field Extraction', benchmarkSummary.section17Metrics.criticalFieldExtractionPct, '>= 95%'],
                ['Deterministic Calcs', benchmarkSummary.section17Metrics.deterministicCalculationPct, '100%'],
                ['Trial Balance Logic', benchmarkSummary.section17Metrics.trialBalanceLogicPct, '100%'],
                ['Double-Entry Validation', benchmarkSummary.section17Metrics.doubleEntryValidationPct, '100%'],
                ['Cross-Report Consistency', benchmarkSummary.section17Metrics.crossReportConsistencyPct, '100%'],
                ['AJE Lifecycle Logic', benchmarkSummary.section17Metrics.ajeLifecycleLogicPct, '100%'],
                ['Deterministic Opinion', benchmarkSummary.section17Metrics.deterministicOpinionPct, '100%'],
              ].map(([label, pct, target]) => (
                <div
                  key={String(label)}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3"
                >
                  <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <span className="truncate">{label}</span>
                    <span className="font-mono text-[10px] text-slate-400">Target {target}</span>
                  </div>
                  <div
                    className={`mt-1 text-lg font-extrabold font-mono tabular-nums ${
                      Number(pct) === 100
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {Number(pct).toFixed(1)}%
                  </div>
                </div>
              ))}
            </div>

            {/* Format & Filter Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                {(Object.keys(FORMAT_LABELS) as DatasetSourceFormat[]).map((fmt) => {
                  const stat = benchmarkSummary.formatBreakdown[fmt];
                  return (
                    <span
                      key={fmt}
                      className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300"
                    >
                      {FORMAT_LABELS[fmt]}: <strong>{stat.passed}/{stat.total}</strong>
                    </span>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  aria-label="Filter datasets by source format"
                  value={formatFilter}
                  onChange={(e) => setFormatFilter(e.target.value)}
                  className="h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs text-slate-800 dark:text-slate-200"
                >
                  <option value="all">All Formats (5)</option>
                  {(Object.keys(FORMAT_LABELS) as DatasetSourceFormat[]).map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {FORMAT_LABELS[fmt]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter datasets by audit scenario"
                  value={scenarioFilter}
                  onChange={(e) => setScenarioFilter(e.target.value)}
                  className="h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs text-slate-800 dark:text-slate-200"
                >
                  <option value="all">All Audit Scenarios (7)</option>
                  {(Object.keys(SCENARIO_LABELS) as DatasetScenarioType[]).map((sc) => (
                    <option key={sc} value={sc}>
                      {SCENARIO_LABELS[sc]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 100-Dataset Results Table */}
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    <th className="px-3 py-2 font-semibold">ID</th>
                    <th className="px-3 py-2 font-semibold">Entity &amp; Industry</th>
                    <th className="px-3 py-2 font-semibold">Framework / CCY</th>
                    <th className="px-3 py-2 font-semibold">Format</th>
                    <th className="px-3 py-2 font-semibold">Scenario</th>
                    <th className="px-3 py-2 text-right font-semibold">Adj PBT (Actual vs Oracle)</th>
                    <th className="px-3 py-2 font-semibold">Opinion</th>
                    <th className="px-3 py-2 text-center font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {displayedDatasets.map((ds) => (
                    <tr key={ds.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2 font-mono font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {ds.id}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-semibold text-slate-900 dark:text-white">{ds.companyName}</div>
                        <div className="text-[11px] text-slate-500">
                          {ds.industryLabel}
                          {ds.specializedSector !== 'standard' ? ` (${ds.specializedSector})` : ''} · {ds.scale} · {ds.signConvention}
                        </div>
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {ds.framework} · {ds.currency}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-700 dark:text-slate-300">
                        <div>{ds.sourceSubVariant}</div>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {SCENARIO_LABELS[ds.scenario]}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {ds.actual.fullyAdjustedPbt.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                        <span className="text-slate-400"> / </span>
                        {ds.expected.fullyAdjustedPbt.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                        {ds.actual.indicativeOpinion}
                      </td>
                      <td className="px-3 py-2 text-center whitespace-nowrap">
                        {ds.passed ? (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" /> PASS
                          </span>
                        ) : (
                          <span
                            title={ds.failures.join(' | ')}
                            className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800"
                          >
                            <XCircle className="h-3 w-3" /> FAIL
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredDatasets.length > 20 && (
                <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>
                    Showing {displayedDatasets.length} of {filteredDatasets.length} matching datasets
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllDatasets((v) => !v)}
                    className="font-semibold text-blue-800 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {showAllDatasets ? 'Show first 20 datasets' : `Show all ${filteredDatasets.length} datasets`}
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* Synthetic Fixtures F1..F10 */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          2. Synthetic Company Fixtures (F1–F10)
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                <th className="px-3 py-2 font-semibold">Fixture</th>
                <th className="px-3 py-2 font-semibold">Verification Detail</th>
                <th className="px-3 py-2 text-right font-semibold">Time</th>
                <th className="px-3 py-2 text-center font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {fixtureChecks.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white">{c.title}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-600 dark:text-slate-300">{c.detail}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-500">{c.durationMs.toFixed(1)}ms</td>
                  <td className="px-3 py-2.5 text-center">
                    {c.passed ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" /> PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                        <XCircle className="h-3 w-3" /> FAIL
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Property-Based Invariants & Guards */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          3. Property-Based Mathematical Invariants &amp; Safety Guards
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                <th className="px-3 py-2 font-semibold">ID</th>
                <th className="px-3 py-2 font-semibold">Invariant / Guard</th>
                <th className="px-3 py-2 font-semibold">Result Detail</th>
                <th className="px-3 py-2 text-center font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {invariantChecks.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-3 py-2.5 font-mono font-bold text-slate-700 dark:text-slate-300">{c.id}</td>
                  <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white">{c.title}</td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{c.detail}</td>
                  <td className="px-3 py-2.5 text-center">
                    {c.passed ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" /> PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                        <XCircle className="h-3 w-3" /> FAIL
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-center text-xs text-slate-500">{UNIVERSAL_STANDING_DISCLAIMER}</p>
    </div>
  );
};
