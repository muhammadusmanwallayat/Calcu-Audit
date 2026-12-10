import React from 'react';
import {
  FileSpreadsheet,
  FileText,
  Download,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { formatMoney } from '../engines/currency';
import {
  exportPayloadToJSON,
  exportReportToExcel,
  exportReportToPDF,
  type UnifiedReportPayload,
} from '../engines/exportEngine';
import { validateBeforeExport } from '../engines/exportSanityGate';
import {
  isFindingAdjusted,
  resolveAuthoritativeEclSummary,
  type AuditEngagement,
  type AuditFinding,
  type CompiledFinancialStatements,
  type CompletionCheckResult,
  type CovenantBreachNote,
  type MaterialityResult,
  type TrialBalanceValidation,
  type WorkingPaper,
} from '../engines/audit';
import type { FinalFixingStudioResult } from '../engines/auditFixing';
import { useWorkspace } from '../context/WorkspaceContext';

interface AuditWorkReportPanelProps {
  engagement: AuditEngagement;
  currency: string;
  sourceLabel: string;
  matResult: MaterialityResult;
  tbVal: TrialBalanceValidation;
  fsCompiled: CompiledFinancialStatements;
  workingPapers: WorkingPaper[];
  findings: AuditFinding[];
  covenantBreaches: CovenantBreachNote[];
  completionResult: CompletionCheckResult;
  fixingResult: FinalFixingStudioResult;
  onSaveReport: (payload: UnifiedReportPayload) => void;
  onNotify: (tone: 'success' | 'error' | 'info', msg: string) => void;
  onJumpToFixingStudio: () => void;
}

export function AuditWorkReportPanel({
  engagement,
  currency,
  sourceLabel,
  matResult,
  tbVal,
  fsCompiled,
  workingPapers,
  findings,
  covenantBreaches,
  completionResult,
  fixingResult,
  onSaveReport,
  onNotify,
  onJumpToFixingStudio,
}: AuditWorkReportPanelProps) {
  const { activeParsedAuditPack, eclAgingMatrix, trialBalance } = useWorkspace();
  const dualCol = activeParsedAuditPack?.dualColumnAnalysis ?? null;
  const covEval = dualCol?.covenantEvaluation ?? null;
  const authoritativeEcl =
    eclAgingMatrix.length > 0
      ? resolveAuthoritativeEclSummary(eclAgingMatrix, {
          totalGross: 0,
          totalECL: 0,
          bookedAllowance: 0,
          eclShortfall: 0,
          netCarryingAmount: 0,
        })
      : null;

  const bookedFindings = findings.filter((f) => isFindingAdjusted(f));
  const unadjustedFindings = findings.filter((f) => !isFindingAdjusted(f));
  const approvedWpCount = workingPapers.filter((w) => w.status === 'Reviewed & Approved').length;

  const buildUnifiedWorkReport = (): UnifiedReportPayload => ({
    reportType: 'Audit Work & Findings Summary Report',
    title: `${engagement.clientName} - Audit Work & Findings Report (${engagement.reference})`,
    organization: engagement.clientName,
    reportingPeriod: `FYE ${engagement.reportingPeriodEnd}`,
    currency,
    generatedDate: new Date().toISOString().slice(0, 10),
    reviewStatus: completionResult.canComplete ? 'Reviewed & Approved' : 'Prepared',
    executiveSummary: [
      `Engagement ${engagement.reference} (${engagement.accountingFramework} / ${engagement.auditingStandards}) bound to ${sourceLabel}.`,
      `Trial Balance: ${tbVal.isBalanced ? `Balanced (${formatMoney(tbVal.totalDebits, currency)} Dr = Cr, variance 0.00)` : `Out of balance by ${formatMoney(tbVal.difference, currency)}`}.`,
      `ISA 320 Materiality: Overall ${formatMoney(matResult.overallMateriality, currency)}, Performance ${formatMoney(matResult.performanceMateriality, currency)}, Clearly Trivial ${formatMoney(matResult.clearlyTrivialThreshold, currency)}.`,
      dualCol
        ? `Dual-Column Audit Impact: Unadjusted PBT ${formatMoney(dualCol.unadjustedAnalysis.summary.profitBeforeTax, currency)} -> Adjusted Draft PBT ${formatMoney(dualCol.bookedDraftAnalysis.summary.profitBeforeTax, currency)} (Booked AJEs ${formatMoney(dualCol.bookedPbtImpact, currency)}) -> Fully Adjusted PBT ${formatMoney(dualCol.fullyAdjustedAnalysis.summary.profitBeforeTax, currency)} (Total AJE Impact ${formatMoney(dualCol.totalPbtImpact, currency)}).`
        : '',
      covEval ? covEval.summaryBanner : '',
      `Findings: ${findings.length} detected (${bookedFindings.length} adjusted / ${unadjustedFindings.length} unadjusted totaling ${formatMoney(completionResult.unadjustedMisstatementsTotal, currency)}).`,
      `Completion & Opinion Assessment: ${covEval && covEval.opinionTrigger !== 'Unmodified Opinion' ? covEval.opinionTrigger : completionResult.opinionStatus} - ${completionResult.opinionRationale}`,
    ]
      .filter(Boolean)
      .join(' '),
    purpose: 'Present an authoritative engagement summary linking parsed financial statements, ISA 320 materiality, dual-column AJE/SUD impacts, loan covenant evaluation, detected exceptions, working paper review statuses, and ISA 705 opinion readiness.',
    methodology: 'Deterministic double-entry Trial Balance reconciliation, strict GL account-range roll-ups, ISA 240/500/505/530/540/450 substantive engines, IFRS 9 ECL, IAS 2 NRV, IAS 16/38 recalculation, and IAS 1.74 / ISA 570 covenant & going-concern testing.',
    keyMetrics: [
      { label: 'Entity & Engagement Ref', value: `${engagement.clientName} (${engagement.reference})` },
      { label: 'Reporting Period End', value: engagement.reportingPeriodEnd },
      { label: 'Source of Truth', value: sourceLabel },
      { label: 'Trial Balance Status', value: tbVal.isBalanced ? 'Balanced (0.00 variance)' : `Imbalanced (${formatMoney(tbVal.difference, currency)})` },
      { label: 'Total Revenue (Unadjusted -> Adjusted)', value: `${formatMoney(dualCol ? dualCol.unadjustedAnalysis.summary.revenue : fsCompiled.totalRevenue, currency)} -> ${formatMoney(dualCol ? dualCol.fullyAdjustedAnalysis.summary.revenue : fixingResult.afterMetrics.totalRevenue, currency)}` },
      { label: 'Profit Before Tax (Unadjusted -> Draft -> Fully Adjusted)', value: dualCol ? `${formatMoney(dualCol.unadjustedAnalysis.summary.profitBeforeTax, currency)} -> ${formatMoney(dualCol.bookedDraftAnalysis.summary.profitBeforeTax, currency)} -> ${formatMoney(dualCol.fullyAdjustedAnalysis.summary.profitBeforeTax, currency)}` : formatMoney(fsCompiled.profitBeforeTax, currency) },
      { label: 'Overall Materiality (ISA 320)', value: formatMoney(matResult.overallMateriality, currency) },
      { label: 'Performance Materiality', value: formatMoney(matResult.performanceMateriality, currency) },
      { label: 'Clearly Trivial Threshold', value: formatMoney(matResult.clearlyTrivialThreshold, currency) },
      ...(matResult.specificMateriality > 0
        ? [{ label: 'Specific Materiality (RPT / Officers / Covenants)', value: formatMoney(matResult.specificMateriality, currency) }]
        : []),
      { label: 'Booked Adjustments Total', value: formatMoney(dualCol ? Math.abs(dualCol.bookedPbtImpact) : completionResult.bookedAdjustmentsTotal, currency) },
      { label: 'Unadjusted Differences (SUD) Total', value: formatMoney(dualCol ? Math.abs(dualCol.unbookedSudPbtImpact) : completionResult.unadjustedMisstatementsTotal, currency) },
      ...(authoritativeEcl
        ? [
            {
              label: 'IFRS 9 Receivables ECL',
              value:
                authoritativeEcl.shortfall > 0
                  ? `${formatMoney(authoritativeEcl.auditorEcl, currency)} (Shortfall: ${formatMoney(authoritativeEcl.shortfall, currency)})`
                  : formatMoney(authoritativeEcl.auditorEcl, currency),
            },
          ]
        : []),
      { label: 'Working Papers Approved', value: `${approvedWpCount} of ${workingPapers.length}` },
      { label: 'Opinion / Gate Status', value: covEval && covEval.opinionTrigger !== 'Unmodified Opinion' ? covEval.opinionTrigger : completionResult.opinionStatus },
    ],
    tables: [
      ...(dualCol
        ? [
            {
              title: 'Dual-Column Audit Impact (Unadjusted vs. Booked AJEs vs. SUD vs. Fully Adjusted)',
              headers: ['Line Item / Ratio', 'GL Range', 'Unadjusted', 'Booked AJEs', 'Adjusted Draft', 'Unbooked (SUD)', 'Fully Adjusted'],
              rows: dualCol.comparisonTable.map((r) => {
                const fmt = (v: number | null) =>
                  v === null
                    ? 'N/A'
                    : r.format === 'percent'
                    ? `${v.toFixed(2)}%`
                    : r.format === 'multiple'
                    ? `${v.toFixed(2)}x`
                    : r.format === 'days'
                    ? `${v.toFixed(1)}d`
                    : formatMoney(v, currency);
                return [r.metric, r.glRange, fmt(r.unadjusted), fmt(r.bookedDelta), fmt(r.adjustedDraft), fmt(r.unbookedSudDelta), fmt(r.fullyAdjusted)];
              }),
            },
          ]
        : []),
      ...(covEval && covEval.tests.length > 0
        ? [
            {
              title: 'Loan Covenant & Going-Concern Evaluation (IAS 1.74 / ISA 570)',
              headers: ['Covenant / Negative Clause', 'Threshold', 'Unadjusted', 'Adjusted', 'Status'],
              rows: covEval.tests.map((t) => [t.name, t.thresholdLabel, t.unadjustedValue, t.adjustedValue, t.status]),
            },
          ]
        : []),
      {
        title: 'Detected Audit Findings & Adjustments',
        headers: ['ID', 'Standard', 'Risk', 'Finding Title', 'Impact', 'Status', 'Proposed Adjustment'],
        rows: findings.map((f) => [
          f.id,
          f.standardRef || 'ISA / IFRS',
          f.riskClassification,
          f.title,
          formatMoney(f.financialImpact, currency),
          f.status,
          f.proposedAdjustment,
        ]),
      },
      {
        title: 'Working Paper Sign-Off Schedule',
        headers: ['Ref', 'Working Paper', 'ISA Ref', 'Preparer', 'Reviewer', 'Status', 'Conclusion'],
        rows: workingPapers.map((w) => [
          w.refCode,
          w.title,
          w.isaRef,
          w.preparerName,
          w.reviewerName || 'Pending',
          w.status,
          w.conclusion,
        ]),
      },
      {
        title: 'Completion Gate Controls',
        headers: ['Control Check', 'Result', 'Detail'],
        rows: completionResult.checks.map((c) => [c.label, c.passed ? 'PASS' : 'BLOCKED', c.detail]),
      },
    ],
    findings: findings.map(
      (f) => `[${f.id} | ${f.standardRef || 'ISA'} | ${f.riskClassification}] ${f.title} (${formatMoney(f.financialImpact, currency)}) - ${f.status}`
    ),
    recommendations: [
      ...(covEval && (covEval.hasCovenantBreach || covEval.hasEventOfDefault) ? [covEval.summaryBanner] : []),
      ...unadjustedFindings.map((f) => `Resolve ${f.id}: ${f.proposedFixSummary || f.proposedAdjustment}`),
      ...covenantBreaches.map((c) => `Covenant (${c.covenant}): ${c.remediationNote}`),
    ],
    sourceReferences: [sourceLabel, engagement.reference],
  });

  const handleExportPdf = () => {
    const payload = buildUnifiedWorkReport();
    const sanityGate = validateBeforeExport({
      trialBalanceRows: trialBalance,
      currency,
      payload,
    });
    if (sanityGate.blocked) {
      onNotify('error', `Export blocked by Pre-Export Accounting Sanity Gate: ${sanityGate.summary}`);
      return;
    }
    const gatedPayload: UnifiedReportPayload = { ...payload, sanityGate };
    exportReportToPDF(gatedPayload);
    onSaveReport(gatedPayload);
    onNotify('success', 'Audit Work & Findings Report PDF downloaded and saved.');
  };

  const handleExportExcel = () => {
    const payload = buildUnifiedWorkReport();
    const sanityGate = validateBeforeExport({
      trialBalanceRows: trialBalance,
      currency,
      payload,
    });
    if (sanityGate.blocked) {
      onNotify('error', `Export blocked by Pre-Export Accounting Sanity Gate: ${sanityGate.summary}`);
      return;
    }
    const gatedPayload: UnifiedReportPayload = { ...payload, sanityGate };
    exportReportToExcel(gatedPayload);
    onSaveReport(gatedPayload);
    onNotify('success', 'Audit Work & Findings Report Excel workbook downloaded.');
  };

  const handleExportJson = () => {
    exportPayloadToJSON(`Audit_Work_Report_${engagement.reference}`, {
      engagement,
      sourceLabel,
      materiality: matResult,
      trialBalanceValidation: tbVal,
      financialStatements: fsCompiled,
      findings,
      covenantBreaches,
      workingPapers,
      completionGate: completionResult,
    });
    onNotify('success', 'Audit Work Report JSON downloaded.');
  };

  return (
    <div className="space-y-6">
      {/* Executive Header & Export Bar */}
      <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
              P. Engagement Summary · {engagement.reference} · FYE {engagement.reportingPeriodEnd} · {currency}
            </p>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              {engagement.clientName} — Audit Work &amp; Findings Report
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Source of truth: <span className="font-mono text-slate-700 dark:text-slate-300">{sourceLabel}</span> · Partner: {engagement.partnerName} · Reviewer: {engagement.managerName}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportPdf}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-700 text-white hover:bg-slate-800 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" /> Export PDF
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Export Excel
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export JSON
            </button>
            <button
              type="button"
              onClick={onJumpToFixingStudio}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" /> Open Final Fixing Studio
            </button>
          </div>
        </div>

        {/* Key KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 pt-5">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Trial Balance</p>
            <p className={`text-sm font-bold font-mono tabular-nums mt-1 ${tbVal.isBalanced ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
              {tbVal.isBalanced ? 'Balanced (0.00)' : `Variance ${formatMoney(tbVal.difference, currency)}`}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              Dr {formatMoney(tbVal.totalDebits, currency)}
            </p>
          </div>

          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Overall Materiality</p>
            <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {formatMoney(matResult.overallMateriality, currency)}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              PM {formatMoney(matResult.performanceMateriality, currency)} · Trivial {formatMoney(matResult.clearlyTrivialThreshold, currency)}
              {matResult.specificMateriality > 0 ? ` · Specific ${formatMoney(matResult.specificMateriality, currency)}` : ''}
            </p>
          </div>

          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Booked Adjustments</p>
            <p className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
              {formatMoney(dualCol ? Math.abs(dualCol.bookedPbtImpact) : completionResult.bookedAdjustmentsTotal, currency)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {dualCol ? `${dualCol.bookedAjes.length} booked AJE(s)` : `${bookedFindings.length} of ${findings.length} finding(s) booked`}
            </p>
          </div>

          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Unadjusted Differences (SUD)</p>
            <p
              className={`text-sm font-bold font-mono tabular-nums mt-1 ${
                (dualCol ? Math.abs(dualCol.unbookedSudPbtImpact) : completionResult.unadjustedMisstatementsTotal) >= matResult.performanceMateriality && matResult.performanceMateriality > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {formatMoney(dualCol ? Math.abs(dualCol.unbookedSudPbtImpact) : completionResult.unadjustedMisstatementsTotal, currency)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {dualCol
                ? `${dualCol.unbookedAjes.length} unbooked SUD item(s)${covEval && covEval.ias174DebtReclassifiedAmount > 0 ? ` · +${formatMoney(covEval.ias174DebtReclassifiedAmount, currency)} IAS 1.74 BS reclass` : ''}`
                : `${unadjustedFindings.length} open/unadjusted item(s)`}
            </p>
          </div>

          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Opinion Assessment</p>
            <p
              className={`text-sm font-bold mt-1 ${
                covEval && covEval.opinionTrigger !== 'Unmodified Opinion'
                  ? 'text-red-700 dark:text-red-400'
                  : completionResult.canComplete
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {covEval && covEval.opinionTrigger !== 'Unmodified Opinion' ? covEval.opinionTrigger : completionResult.opinionStatus}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              WPs approved: {approvedWpCount}/{workingPapers.length}
            </p>
          </div>
        </div>
      </div>

      {/* Completion & Opinion Conclusion Banner */}
      <div
        className={`p-5 rounded-xl border ${
          covEval && (covEval.hasEventOfDefault || covEval.hasCovenantBreach)
            ? 'bg-red-50/80 dark:bg-red-950/30 border-red-300 dark:border-red-900'
            : completionResult.canComplete
            ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900'
            : 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900'
        }`}
      >
        <div className="flex items-start gap-3">
          {completionResult.canComplete && !(covEval && (covEval.hasEventOfDefault || covEval.hasCovenantBreach)) ? (
            <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${covEval && (covEval.hasEventOfDefault || covEval.hasCovenantBreach) ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`} />
          )}
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Audit Conclusion &amp; Completion Gate: {covEval && covEval.opinionTrigger !== 'Unmodified Opinion' ? covEval.opinionTrigger : completionResult.opinionStatus}
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              {covEval && (covEval.hasEventOfDefault || covEval.hasCovenantBreach || covEval.exceedsOverallMateriality)
                ? covEval.summaryBanner
                : completionResult.opinionRationale}
            </p>
          </div>
        </div>
      </div>

      {/* Dual-Column PBT & Covenant Summary (when uploaded pack has AJEs or Covenants) */}
      {dualCol && (dualCol.bookedAjes.length > 0 || dualCol.unbookedAjes.length > 0 || (covEval && covEval.tests.length > 0)) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Dual-Column Audit Reconciliation (Unadjusted -&gt; Adjusted Draft -&gt; Fully Adjusted)
            </h3>
            <span className="text-xs font-mono text-slate-500">
              Booked: {dualCol.bookedAjes.length} ({formatMoney(dualCol.bookedPbtImpact, currency)}) | Unbooked SUD: {dualCol.unbookedAjes.length} ({formatMoney(dualCol.unbookedSudPbtImpact, currency)})
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-2.5 px-4">Metric</th>
                  <th className="py-2.5 px-4">GL Range</th>
                  <th className="py-2.5 px-4 text-right">Unadjusted</th>
                  <th className="py-2.5 px-4 text-right">Booked AJEs</th>
                  <th className="py-2.5 px-4 text-right">Adjusted Draft</th>
                  <th className="py-2.5 px-4 text-right">Unbooked (SUD)</th>
                  <th className="py-2.5 px-4 text-right">Fully Adjusted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {dualCol.comparisonTable.map((row) => {
                  const fmt = (v: number | null) =>
                    v === null
                      ? 'N/A'
                      : row.format === 'percent'
                      ? `${v.toFixed(2)}%`
                      : row.format === 'multiple'
                      ? `${v.toFixed(2)}x`
                      : row.format === 'days'
                      ? `${v.toFixed(1)}d`
                      : formatMoney(v, currency);
                  return (
                    <tr key={row.metric}>
                      <td className="py-2.5 px-4 font-sans font-semibold text-slate-900 dark:text-white">{row.metric}</td>
                      <td className="py-2.5 px-4 text-slate-500">{row.glRange}</td>
                      <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300">{fmt(row.unadjusted)}</td>
                      <td className="py-2.5 px-4 text-right text-blue-800 dark:text-blue-400">{fmt(row.bookedDelta)}</td>
                      <td className="py-2.5 px-4 text-right font-semibold text-slate-800 dark:text-slate-200">{fmt(row.adjustedDraft)}</td>
                      <td className="py-2.5 px-4 text-right text-red-700 dark:text-red-400">{fmt(row.unbookedSudDelta)}</td>
                      <td className="py-2.5 px-4 text-right font-bold text-slate-900 dark:text-white">{fmt(row.fullyAdjusted)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Findings & Exceptions Register Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Summary of Audit Findings &amp; Proposed Adjustments ({findings.length})
          </h3>
          <span className="text-xs font-mono text-slate-500">
            ISA 450 · Materiality {formatMoney(matResult.overallMateriality, currency)}
          </span>
        </div>
        {findings.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No audit exceptions detected for this engagement.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-2.5 px-4">ID · Standard</th>
                  <th className="py-2.5 px-4">Exception &amp; Root Cause</th>
                  <th className="py-2.5 px-4">Risk</th>
                  <th className="py-2.5 px-4 text-right">Impact</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {findings.map((f) => (
                  <tr key={f.id}>
                    <td className="py-3 px-4 font-mono whitespace-nowrap">
                      <span className="font-semibold text-slate-900 dark:text-white">{f.id}</span>
                      <span className="block text-[11px] text-slate-500">{f.standardRef || 'ISA / IFRS'}</span>
                    </td>
                    <td className="py-3 px-4 max-w-md">
                      <p className="font-semibold text-slate-900 dark:text-white">{f.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{f.rootCause}</p>
                      <p className="text-[11px] font-mono text-blue-900 dark:text-blue-400 mt-1">
                        {f.proposedAdjustment}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-semibold whitespace-nowrap">
                      <span
                        className={
                          f.riskClassification === 'High'
                            ? 'text-red-700 dark:text-red-400'
                            : f.riskClassification === 'Medium'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-400'
                        }
                      >
                        {f.riskClassification}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {formatMoney(f.financialImpact, currency)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-semibold">
                      <span
                        className={
                          isFindingAdjusted(f)
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {f.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Working Papers & Gate Checklist Side by Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Working Paper Status ({approvedWpCount}/{workingPapers.length} Approved)
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {workingPapers.map((wp) => (
              <div key={wp.id} className="px-5 py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    <span className="font-mono text-blue-900 dark:text-blue-400 mr-1.5">{wp.refCode}</span>
                    {wp.title}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{wp.conclusion}</p>
                </div>
                <span
                  className={`text-[11px] font-semibold whitespace-nowrap ${
                    wp.status === 'Reviewed & Approved'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : wp.status === 'Ready for Review'
                      ? 'text-blue-800 dark:text-blue-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {wp.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Completion Gate Control Evaluation
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {completionResult.checks.map((chk) => (
              <div key={chk.label} className="px-5 py-3 flex items-start gap-2.5">
                {chk.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">{chk.label}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{chk.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
