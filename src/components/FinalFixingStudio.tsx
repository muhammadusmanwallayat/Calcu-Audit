import React, { useState } from 'react';
import {
  CheckCircle2,
  RotateCcw,
  Wrench,
  Download,
  FileSpreadsheet,
  FileText,
  FileJson,
  ArrowRight,
  Copy,
  AlertTriangle,
} from 'lucide-react';
import { formatMoney } from '../engines/currency';
import {
  copyTextToClipboard,
  exportPayloadToJSON,
  exportReportToExcel,
  exportReportToPDF,
  exportTableToCSV,
  type UnifiedReportPayload,
} from '../engines/exportEngine';
import type { AuditEngagement, MaterialityResult } from '../engines/audit';
import {
  buildFixedAuditPackagePayload,
  type FinalFixingStudioResult,
} from '../engines/auditFixing';

interface FinalFixingStudioProps {
  engagement: AuditEngagement;
  currency: string;
  sourceLabel: string;
  matResult: MaterialityResult;
  fixingResult: FinalFixingStudioResult;
  onToggleFix: (findingId: string) => void;
  onApplyAll: () => void;
  onResetAll: () => void;
  onSaveReport: (payload: UnifiedReportPayload) => void;
  onNotify: (tone: 'success' | 'error' | 'info', msg: string) => void;
}

export function FinalFixingStudio({
  engagement,
  currency,
  sourceLabel,
  matResult,
  fixingResult,
  onToggleFix,
  onApplyAll,
  onResetAll,
  onSaveReport,
  onNotify,
}: FinalFixingStudioProps) {
  const [inspectorTab, setInspectorTab] = useState<'fixed-tb' | 'ajes' | 'json'>('fixed-tb');

  const {
    beforeMetrics,
    afterMetrics,
    fixQueue,
    appliedAJEs,
    fixedTrialBalance,
    appliedDisclosureNotes,
    sanityGate,
  } = fixingResult;

  const buildFixedReportPayload = (): UnifiedReportPayload =>
    buildFixedAuditPackagePayload({
      engagement,
      currency,
      sourceLabel,
      fixingResult,
    });

  const guardSanityGate = (targetLabel: string, gate = sanityGate): boolean => {
    if (!gate.blocked) return true;
    const reason = gate.blockingIssues[0]?.message || gate.summary;
    onNotify('error', `${targetLabel} export blocked by Pre-Export Sanity Gate: ${reason}`);
    return false;
  };

  const handleDownloadCsv = () => {
    if (!guardSanityGate('CSV')) return;
    try {
      exportTableToCSV(
        `Fixed_Trial_Balance_${engagement.reference}`,
        fixingResult.fixedCsvHeaders,
        fixingResult.fixedCsvRows,
        sanityGate
      );
      onNotify('success', 'Fixed Trial Balance CSV downloaded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'CSV export blocked.');
    }
  };

  const handleDownloadJson = () => {
    if (!guardSanityGate('JSON')) return;
    exportPayloadToJSON(`Fixed_Audit_Output_${engagement.reference}`, fixingResult.fixedJsonOutput);
    onNotify('success', 'Finalized Fixed Audit JSON downloaded.');
  };

  const handleDownloadPdf = () => {
    const payload = buildFixedReportPayload();
    if (payload.sanityGate?.blocked) {
      guardSanityGate('PDF', sanityGate);
      return;
    }
    try {
      exportReportToPDF(payload);
      onSaveReport(payload);
      onNotify('success', 'Fixed Audit Report PDF downloaded and saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'PDF export blocked.');
    }
  };

  const handleDownloadExcel = () => {
    const payload = buildFixedReportPayload();
    if (payload.sanityGate?.blocked) {
      guardSanityGate('Excel', sanityGate);
      return;
    }
    try {
      exportReportToExcel(payload);
      onSaveReport(payload);
      onNotify('success', 'Fixed Audit Workbook Excel downloaded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Excel export blocked.');
    }
  };

  const handleCopyJson = async () => {
    const ok = await copyTextToClipboard(JSON.stringify(fixingResult.fixedJsonOutput, null, 2));
    onNotify(ok ? 'success' : 'error', ok ? 'Copied Fixed Audit JSON to clipboard.' : 'Clipboard copy blocked.');
  };

  const jsonPreviewText = JSON.stringify(fixingResult.fixedJsonOutput, null, 2);

  return (
    <div className="space-y-6">
      {/* Studio Header & Bulk Actions */}
      <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
              Q. Final Fixing &amp; Fixed File Studio · {engagement.reference} · {currency}
            </p>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              Remediation Queue &amp; Fixed File Inspector
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Review each detected finding, apply balanced double-entry fixes individually or in bulk, inspect the resulting Fixed Trial Balance &amp; AJEs, and export the finalized package.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onApplyAll}
              disabled={fixQueue.length === 0 || afterMetrics.remainingUnadjustedCount === 0}
              className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer disabled:opacity-45"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Apply All Recommended Fixes ({fixQueue.length})
            </button>
            <button
              type="button"
              onClick={onResetAll}
              disabled={afterMetrics.bookedAdjustmentsCount === 0}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-45"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset All
            </button>
          </div>
        </div>

        {/* Mandatory Pre-Export Accounting Sanity Gate Status */}
        <div
          data-testid="sanity-gate-banner"
          className={`mt-4 p-3.5 rounded-lg border text-xs ${
            sanityGate.blocked
              ? 'bg-red-50 dark:bg-red-950/30 border-red-300 dark:border-red-900 text-red-900 dark:text-red-200'
              : 'bg-emerald-50/80 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-start gap-2">
            {sanityGate.blocked ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            )}
            <div className="space-y-1 flex-1">
              <p className="font-semibold">
                Pre-Export Accounting Sanity Gate:{' '}
                {sanityGate.blocked ? 'BLOCKED — Resolve Issues Before Export' : 'PASSED (4/4 Checks Verified)'}
              </p>
              {sanityGate.blocked ? (
                <ul className="list-disc pl-4 space-y-0.5">
                  {sanityGate.blockingIssues.map((issue, idx) => (
                    <li key={`${issue.code}-${idx}`}>{issue.message}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] opacity-90">{sanityGate.summary}</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {fixingResult.unbalancedAjeErrors.length > 0 && (
        <div className="p-4 rounded-xl border border-red-300 dark:border-red-900 bg-red-50/80 dark:bg-red-950/30 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-bold text-red-900 dark:text-red-300">
              Double-Entry Integrity Guard: {fixingResult.unbalancedAjeErrors.length} Entry Blocked
            </p>
            {fixingResult.unbalancedAjeErrors.map((err, idx) => (
              <p key={idx} className="text-red-800 dark:text-red-300 font-mono text-[11px]">
                {err}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Before vs. After Executive Impact Comparison */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Before vs. After Remediation Summary
          </h3>
          <span className="text-xs font-mono text-slate-500">
            Performance Materiality: {formatMoney(matResult.performanceMateriality, currency)} · Overall: {formatMoney(matResult.overallMateriality, currency)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800">
          <div className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-500">TB Variance (Dr − Cr)</p>
            <div className="flex items-center gap-1.5 mt-1.5 font-mono tabular-nums text-xs">
              <span className="text-slate-500">{formatMoney(beforeMetrics.tbDifference, currency)}</span>
              <ArrowRight className="w-3 h-3 text-slate-400" />
              <span className={`font-bold ${afterMetrics.tbBalanced ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                {formatMoney(afterMetrics.tbDifference, currency)}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              {afterMetrics.tbBalanced ? 'Fixed TB Balanced (0.00)' : 'Requires Balancing Entry'}
            </p>
          </div>

          <div className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Adjustments Applied</p>
            <p className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
              {formatMoney(afterMetrics.bookedAdjustmentsAmount, currency)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {afterMetrics.bookedAdjustmentsCount} of {fixQueue.length} fix(es) booked
            </p>
          </div>

          <div className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Profit Before Tax (PBT)</p>
            <div className="flex items-center gap-1.5 mt-1.5 font-mono tabular-nums text-xs flex-wrap">
              <span className="text-slate-500">{formatMoney(beforeMetrics.profitBeforeTax, currency)}</span>
              <ArrowRight className="w-3 h-3 text-slate-400" />
              <span className="font-bold text-slate-900 dark:text-white">{formatMoney(afterMetrics.profitBeforeTax, currency)}</span>
            </div>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
              PBT Delta: {formatMoney(afterMetrics.profitBeforeTax - beforeMetrics.profitBeforeTax, currency)} · Net: {formatMoney(afterMetrics.netProfit, currency)}
            </p>
          </div>

          <div className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Total Assets Impact</p>
            <div className="flex items-center gap-1.5 mt-1.5 font-mono tabular-nums text-xs flex-wrap">
              <span className="text-slate-500">{formatMoney(beforeMetrics.totalAssets, currency)}</span>
              <ArrowRight className="w-3 h-3 text-slate-400" />
              <span className="font-bold text-slate-900 dark:text-white">{formatMoney(afterMetrics.totalAssets, currency)}</span>
            </div>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
              Liab &amp; Eq: {formatMoney(afterMetrics.totalLiabilities + afterMetrics.totalEquity, currency)}
            </p>
          </div>

          <div className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Remaining Unadjusted</p>
            <p
              className={`text-base font-bold font-mono tabular-nums mt-1 ${
                afterMetrics.exceedsPerformanceMateriality
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {formatMoney(afterMetrics.remainingUnadjustedAmount, currency)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {afterMetrics.exceedsOverallMateriality
                ? 'Exceeds Overall Materiality'
                : afterMetrics.exceedsPerformanceMateriality
                ? 'Exceeds Performance Materiality'
                : 'Within ISA 450 Threshold'}
            </p>
          </div>
        </div>
      </div>

      {/* Section 1: Interactive Fix Queue / Remediation Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-blue-900 dark:text-blue-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Fix Queue &amp; Proposed Adjusting Entries ({fixQueue.length})
            </h3>
          </div>
          <span className="text-xs font-mono text-slate-500">
            {afterMetrics.bookedAdjustmentsCount} Applied · {afterMetrics.remainingUnadjustedCount} Pending
          </span>
        </div>

        {fixQueue.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No findings in the queue — Trial Balance and schedules require zero adjustments.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {fixQueue.map((item) => (
              <div
                key={item.findingId}
                className={`p-5 transition-colors ${
                  item.isApplied ? 'bg-emerald-50/40 dark:bg-emerald-950/15' : ''
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-blue-900 dark:text-blue-400">{item.ajeCode}</span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-mono text-slate-600 dark:text-slate-400">{item.findingId}</span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-mono text-slate-600 dark:text-slate-400">{item.standardRef}</span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span
                        className={`font-semibold ${
                          item.riskClassification === 'High'
                            ? 'text-red-700 dark:text-red-400'
                            : item.riskClassification === 'Medium'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {item.riskClassification} Risk
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-slate-500">{item.fixCategory}</span>
                      {item.adjustmentLines.length > 0 && (() => {
                        const dr = item.adjustmentLines.reduce((s, l) => s + l.debit, 0);
                        const cr = item.adjustmentLines.reduce((s, l) => s + l.credit, 0);
                        const bal = item.adjustmentLines.length >= 2 && dr > 0 && Math.abs(dr - cr) <= 0.01;
                        return (
                          <>
                            <span className="text-slate-300 dark:text-slate-700">·</span>
                            <span className={`font-mono font-semibold ${bal ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                              {bal ? 'Balanced DR = CR' : 'Unbalanced (Blocked)'}
                            </span>
                          </>
                        );
                      })()}
                    </div>

                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">{item.title}</h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{item.proposedFixSummary}</p>

                    {/* Double-Entry Lines Preview */}
                    {item.adjustmentLines.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] font-mono tabular-nums">
                        {item.adjustmentLines.map((line, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300">
                            <span className="truncate">
                              <strong className={line.debit > 0 ? 'text-blue-900 dark:text-blue-400' : 'text-emerald-700 dark:text-emerald-400'}>
                                {line.debit > 0 ? 'DR' : 'CR'}
                              </strong>{' '}
                              {line.accountCode} {line.accountName}
                            </span>
                            <span className="font-semibold whitespace-nowrap">
                              {formatMoney(line.debit > 0 ? line.debit : line.credit, currency)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex sm:flex-row lg:flex-col items-end justify-between gap-2 shrink-0">
                    <div className="text-right">
                      <p className="text-[11px] text-slate-500">Financial Impact</p>
                      <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(item.financialImpact, currency)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleFix(item.findingId)}
                      className={`h-8 px-3.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                        item.isApplied
                          ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                          : 'bg-slate-900 dark:bg-blue-700 text-white hover:bg-slate-800'
                      }`}
                    >
                      {item.isApplied ? 'Applied (Revert)' : 'Apply Fix'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 2: Fixed File Studio Inspector + Downloads */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setInspectorTab('fixed-tb')}
              className={`h-8 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                inspectorTab === 'fixed-tb'
                  ? 'bg-slate-900 dark:bg-blue-700 text-white border-slate-900 dark:border-blue-700'
                  : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
              }`}
            >
              Fixed Trial Balance ({fixedTrialBalance.length})
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('ajes')}
              className={`h-8 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                inspectorTab === 'ajes'
                  ? 'bg-slate-900 dark:bg-blue-700 text-white border-slate-900 dark:border-blue-700'
                  : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
              }`}
            >
              Applied AJEs ({appliedAJEs.length})
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('json')}
              className={`h-8 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                inspectorTab === 'json'
                  ? 'bg-slate-900 dark:bg-blue-700 text-white border-slate-900 dark:border-blue-700'
                  : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
              }`}
            >
              Finalized JSON Output
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Fixed CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5" /> Fixed JSON
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-red-600" /> Fixed PDF
            </button>
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Fixed Excel
            </button>
          </div>
        </div>

        {/* Tab 1: Fixed Trial Balance */}
        {inspectorTab === 'fixed-tb' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Account</th>
                  <th className="py-2.5 px-4">FS Category</th>
                  <th className="py-2.5 px-4 text-right">Orig Dr</th>
                  <th className="py-2.5 px-4 text-right">Orig Cr</th>
                  <th className="py-2.5 px-4 text-right">Adj Dr</th>
                  <th className="py-2.5 px-4 text-right">Adj Cr</th>
                  <th className="py-2.5 px-4 text-right">Fixed Dr</th>
                  <th className="py-2.5 px-4 text-right">Fixed Cr</th>
                  <th className="py-2.5 px-4">AJEs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {fixedTrialBalance.map((row) => {
                  const modified = row.adjDebit > 0 || row.adjCredit > 0;
                  return (
                    <tr
                      key={row.accountCode}
                      className={modified ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''}
                    >
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{row.accountCode}</td>
                      <td className="py-2.5 px-4 font-sans font-medium text-slate-900 dark:text-white">
                        {row.accountName}
                        {row.isAddedAccount && (
                          <span className="ml-1.5 text-[10px] font-mono text-blue-700 dark:text-blue-400">(New AJE Acct)</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-sans text-slate-500">{row.fsCategory}</td>
                      <td className="py-2.5 px-4 text-right text-slate-500">{row.origDebit > 0 ? formatMoney(row.origDebit, currency) : '—'}</td>
                      <td className="py-2.5 px-4 text-right text-slate-500">{row.origCredit > 0 ? formatMoney(row.origCredit, currency) : '—'}</td>
                      <td className="py-2.5 px-4 text-right text-blue-800 dark:text-blue-400 font-semibold">
                        {row.adjDebit > 0 ? formatMoney(row.adjDebit, currency) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                        {row.adjCredit > 0 ? formatMoney(row.adjCredit, currency) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-slate-900 dark:text-white">
                        {row.finalDebit > 0 ? formatMoney(row.finalDebit, currency) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-slate-900 dark:text-white">
                        {row.finalCredit > 0 ? formatMoney(row.finalCredit, currency) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-[11px] text-blue-900 dark:text-blue-400">
                        {row.appliedAjeCodes.join(', ') || '—'}
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-slate-100/80 dark:bg-slate-800 font-bold text-slate-900 dark:text-white">
                  <td colSpan={3} className="py-3 px-4 font-sans">
                    TOTAL FIXED TRIAL BALANCE
                  </td>
                  <td className="py-3 px-4 text-right">{formatMoney(beforeMetrics.tbTotalDebits, currency)}</td>
                  <td className="py-3 px-4 text-right">{formatMoney(beforeMetrics.tbTotalCredits, currency)}</td>
                  <td className="py-3 px-4 text-right">
                    {formatMoney(appliedAJEs.reduce((s, a) => s + a.totalDebit, 0), currency)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {formatMoney(appliedAJEs.reduce((s, a) => s + a.totalCredit, 0), currency)}
                  </td>
                  <td className="py-3 px-4 text-right">{formatMoney(afterMetrics.tbTotalDebits, currency)}</td>
                  <td className="py-3 px-4 text-right">{formatMoney(afterMetrics.tbTotalCredits, currency)}</td>
                  <td className="py-3 px-4 text-xs">
                    {afterMetrics.tbBalanced ? (
                      <span className="text-emerald-700 dark:text-emerald-400">Balanced (0.00)</span>
                    ) : (
                      <span className="text-red-700 dark:text-red-400">Diff {formatMoney(afterMetrics.tbDifference, currency)}</span>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Applied Adjusting Journal Entries */}
        {inspectorTab === 'ajes' && (
          <div className="p-5 space-y-4">
            {appliedAJEs.length === 0 && appliedDisclosureNotes.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No adjustments applied yet. Click <strong>Apply Fix</strong> on any finding above or click <strong>Apply All Recommended Fixes</strong>.
              </div>
            ) : (
              <>
                {appliedAJEs.map((aje) => (
                  <div
                    key={aje.ajeCode}
                    className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        <span className="font-mono text-blue-900 dark:text-blue-400 mr-2">{aje.ajeCode}</span>
                        {aje.title}
                      </p>
                      <span className="text-[11px] font-mono text-slate-500">
                        {aje.standardRef} · {aje.isBalanced ? 'Balanced DR = CR' : 'Unbalanced'}
                      </span>
                    </div>
                    <table className="w-full text-xs font-mono tabular-nums">
                      <thead>
                        <tr className="text-[10px] uppercase text-slate-500">
                          <th className="py-1 text-left">Code</th>
                          <th className="py-1 text-left">Account</th>
                          <th className="py-1 text-right">Debit</th>
                          <th className="py-1 text-right">Credit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {aje.lines.map((l, idx) => (
                          <tr key={idx}>
                            <td className="py-1 text-slate-500">{l.accountCode}</td>
                            <td className="py-1 font-sans text-slate-900 dark:text-white">{l.accountName}</td>
                            <td className="py-1 text-right">{l.debit > 0 ? formatMoney(l.debit, currency) : '—'}</td>
                            <td className="py-1 text-right">{l.credit > 0 ? formatMoney(l.credit, currency) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}

                {appliedDisclosureNotes.length > 0 && (
                  <div className="p-4 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20 space-y-2">
                    <p className="text-xs font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" /> Appended IAS 1 / Going-Concern Disclosure Notes
                    </p>
                    {appliedDisclosureNotes.map((d) => (
                      <p key={d.findingId} className="text-xs text-slate-700 dark:text-slate-300">
                        <strong className="font-mono">{d.findingId} ({d.standardRef}):</strong> {d.note}
                      </p>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Tab 3: Finalized JSON Output */}
        {inspectorTab === 'json' && (
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500">
                Complete machine-readable fixed audit package (schema <span className="font-mono">CalcuAudit-Fixed-Engagement-v2</span>).
              </p>
              <button
                type="button"
                onClick={handleCopyJson}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Copy JSON
              </button>
            </div>
            <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-96 leading-relaxed">
              {jsonPreviewText}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
