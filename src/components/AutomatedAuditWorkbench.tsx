import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShieldAlert,
  Search,
  Download,
  Eye,
  X,
  PlusCircle,
  Database,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  runAutomatedAuditScan,
  type AuditIssueCategory,
  type AuditIssueSeverity,
  type AutomatedAuditIssue,
} from '../engines/audit';
import { formatMoney } from '../engines/currency';
import {
  exportReportToPDF,
  exportReportToExcel,
  exportTableToCSV,
  type UnifiedReportPayload,
} from '../engines/exportEngine';
import { type ParsedWorkspaceFile } from '../engines/fileParser';
import { FileDropzone } from './FileDropzone';
import { useWorkspace } from '../context/WorkspaceContext';

interface AutomatedAuditWorkbenchProps {
  currency: string;
  performanceMateriality: number;
  engagementRef: string;
  clientName: string;
  onJumpToWorkReport?: () => void;
  onJumpToFixingStudio?: () => void;
}

function severityBadge(sev: AuditIssueSeverity): string {
  switch (sev) {
    case 'Critical':
      return 'bg-red-700 text-white border-red-800';
    case 'High':
      return 'bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300 border-red-200 dark:border-red-900';
    case 'Medium':
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900';
    case 'Low':
      return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}

export function AutomatedAuditWorkbench({
  currency,
  performanceMateriality,
  engagementRef,
  clientName,
  onJumpToWorkReport,
  onJumpToFixingStudio,
}: AutomatedAuditWorkbenchProps) {
  const {
    uploadedDatasets,
    activeUploadedFileId,
    setActiveUploadedFileId,
    registerParsedFile,
    engagementDataSource,
    activeAuditPackMeta,
    bindAuditPackToEngagement,
    trialBalance,
    journals,
    payables,
    inventory,
    fixedAssets,
    findings,
    setFindings,
    notify,
    logAuditEvent,
  } = useWorkspace();

  const [sourceMode, setSourceMode] = useState<'engagement' | 'uploaded'>('engagement');
  const [severityFilter, setSeverityFilter] = useState<'All' | AuditIssueSeverity>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | AuditIssueCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIssue, setSelectedIssue] = useState<AutomatedAuditIssue | null>(null);

  const selectedUploadedFile: ParsedWorkspaceFile | null = useMemo(() => {
    if (uploadedDatasets.length === 0) return null;
    return uploadedDatasets.find((u) => u.id === activeUploadedFileId) ?? uploadedDatasets[0];
  }, [uploadedDatasets, activeUploadedFileId]);

  const scanResult = useMemo(() => {
    if (sourceMode === 'uploaded' && selectedUploadedFile && selectedUploadedFile.rows.length > 0) {
      return runAutomatedAuditScan({
        sourceLabel: `${selectedUploadedFile.fileName} (${selectedUploadedFile.ext.toUpperCase()})`,
        headers: selectedUploadedFile.headers,
        rows: selectedUploadedFile.rows,
        performanceMateriality,
      });
    }
    return runAutomatedAuditScan({
      sourceLabel: `${clientName} (${engagementRef}) — Active Engagement Dataset`,
      trialBalance,
      journals,
      payables,
      inventory,
      fixedAssets,
      findings,
      performanceMateriality,
    });
  }, [
    sourceMode,
    selectedUploadedFile,
    clientName,
    engagementRef,
    trialBalance,
    journals,
    payables,
    inventory,
    fixedAssets,
    findings,
    performanceMateriality,
  ]);

  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scanResult.issues.filter((i) => {
      const sevOk = severityFilter === 'All' || i.severity === severityFilter;
      const catOk = categoryFilter === 'All' || i.category === categoryFilter;
      const qOk =
        !q ||
        `${i.id} ${i.title} ${i.rowRef} ${i.ruleTriggered} ${i.evidenceDetail} ${i.sourceName}`
          .toLowerCase()
          .includes(q);
      return sevOk && catOk && qOk;
    });
  }, [scanResult.issues, severityFilter, categoryFilter, searchQuery]);

  const handleAuditFileUpload = (parsed: ParsedWorkspaceFile) => {
    registerParsedFile(parsed);
    setActiveUploadedFileId(parsed.id);
    const bound = bindAuditPackToEngagement(parsed);
    setSourceMode('engagement');
    notify(
      'success',
      `Bound "${parsed.fileName}" → ${bound.client.name} (${bound.engagement.reference}): ${bound.extractedCounts.trialBalanceRows} TB accounts, ${bound.extractedCounts.findings} finding(s) detected.`
    );
  };

  const promoteToFinding = (issue: AutomatedAuditIssue) => {
    const mappedRisk = issue.severity === 'Critical' || issue.severity === 'High' ? 'High' : issue.severity;
    const newId = `FND-${Date.now().toString().slice(-4)}`;
    setFindings((prev) => [
      {
        id: newId,
        title: issue.title,
        riskClassification: mappedRisk,
        rootCause: `${issue.ruleTriggered} — ${issue.evidenceDetail}`,
        financialImpact: Math.round(issue.amountImpact),
        proposedAdjustment: issue.recommendedProcedure,
        managementResponse: 'Pending management response',
        status: 'Open',
        evidenceRef: `${issue.sourceName} (${issue.rowRef})`,
      },
      ...prev,
    ]);
    logAuditEvent('SCAN_PROMOTED_TO_FINDING', `${issue.id} → ${newId}: ${issue.title}`);
    notify('success', `Promoted ${issue.id} to formal Audit Finding ${newId}.`);
  };

  const buildScannerReport = (): UnifiedReportPayload => ({
    reportType: 'Automated Audit Anomaly & Risk Scan',
    title: `${scanResult.sourceLabel} — Automated Audit Scan Report`,
    organization: clientName,
    reportingPeriod: engagementRef,
    currency,
    generatedDate: new Date().toISOString().slice(0, 10),
    reviewStatus: 'Prepared',
    executiveSummary: `Automated audit scan analyzed ${scanResult.scannedRowCount} records and identified ${scanResult.issues.length} exception(s) (Composite Risk Score: ${scanResult.riskScore}/100 — ${scanResult.riskBand}). Critical: ${scanResult.countsBySeverity.Critical}, High: ${scanResult.countsBySeverity.High}, Medium: ${scanResult.countsBySeverity.Medium}, Low: ${scanResult.countsBySeverity.Low}.`,
    purpose: 'Surface duplicates, missing values, statistical outliers (IQR/Z-score), variance threshold breaches, and reconciliation mismatches.',
    methodology: 'Deterministic rule-based & statistical anomaly detection calibrated to Engagement Performance Materiality.',
    keyMetrics: [
      { label: 'Composite Risk Score', value: `${scanResult.riskScore}/100 (${scanResult.riskBand})` },
      { label: 'Records Scanned', value: String(scanResult.scannedRowCount) },
      { label: 'Critical / High Exceptions', value: `${scanResult.countsBySeverity.Critical} Critical · ${scanResult.countsBySeverity.High} High` },
      { label: 'Total Flagged Items', value: String(scanResult.issues.length) },
    ],
    tables: [
      {
        title: 'Automated Audit Scanner Exception Log',
        headers: ['ID', 'Source', 'Ref', 'Category', 'Severity', 'Impact', 'Rule Triggered'],
        rows: filteredIssues.map((i) => [
          i.id,
          i.sourceName,
          i.rowRef,
          i.category,
          i.severity,
          i.amountImpact > 0 ? formatMoney(i.amountImpact, currency) : '—',
          i.ruleTriggered,
        ]),
      },
    ],
    sourceReferences: [scanResult.sourceLabel],
  });

  const riskBarColor =
    scanResult.riskScore >= 70
      ? 'bg-red-600'
      : scanResult.riskScore >= 45
      ? 'bg-amber-500'
      : scanResult.riskScore >= 20
      ? 'bg-blue-700'
      : 'bg-emerald-600';

  return (
    <div className="space-y-6">
      {/* Direct File Upload inside Audit Suite */}
      <FileDropzone
        compact
        documentType="Trial Balance"
        title="Upload Audit Pack or Subledger (PDF, Word, Excel, CSV, TXT)"
        subtitle="Parses the uploaded document as the single source of truth for the entire engagement (A through Q) — replacing all prior/demo records automatically."
        onParsed={handleAuditFileUpload}
      />

      {/* Active Audit Pack Binding & Parsing Confidence Strip */}
      {activeAuditPackMeta && engagementDataSource === 'uploaded' && (
        <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Single Source of Truth Active: {activeAuditPackMeta.sourceFileName}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-emerald-800 dark:text-emerald-300">
              <span>Parse Confidence: <strong>{activeAuditPackMeta.parseConfidencePct}%</strong></span>
              <span>·</span>
              <span>TB Rows: <strong>{activeAuditPackMeta.extractedCounts.trialBalanceRows}</strong></span>
              <span>·</span>
              <span>Journals: <strong>{activeAuditPackMeta.extractedCounts.journals}</strong></span>
              <span>·</span>
              <span>Findings: <strong>{activeAuditPackMeta.extractedCounts.findings}</strong></span>
            </div>
          </div>
          {activeAuditPackMeta.parsingNotes.length > 0 && (
            <p className="text-xs text-emerald-800 dark:text-emerald-300/90">
              {activeAuditPackMeta.parsingNotes.join(' ')}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {onJumpToWorkReport && (
              <button
                type="button"
                onClick={onJumpToWorkReport}
                className="h-8 px-3 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-700 text-white hover:bg-slate-800 cursor-pointer"
              >
                Open Work Report (P)
              </button>
            )}
            {onJumpToFixingStudio && (
              <button
                type="button"
                onClick={onJumpToFixingStudio}
                className="h-8 px-3 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
              >
                Open Final Fixing Studio (Q)
              </button>
            )}
          </div>

          {/* Ingestion Health & Coverage Report */}
          {activeAuditPackMeta.ingestionHealth && (
            <div className="mt-3 pt-3 border-t border-emerald-200/80 dark:border-emerald-900/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  Ingestion Health &amp; Coverage Report
                </p>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums">
                  <span className={activeAuditPackMeta.ingestionHealth.isBalanced ? 'text-emerald-800 dark:text-emerald-300 font-semibold' : 'text-red-700 dark:text-red-400 font-bold'}>
                    Dr {formatMoney(activeAuditPackMeta.ingestionHealth.totalDebits, currency)} vs Cr {formatMoney(activeAuditPackMeta.ingestionHealth.totalCredits, currency)} (Diff: {formatMoney(activeAuditPackMeta.ingestionHealth.debitCreditVariance, currency)})
                  </span>
                  <span className="text-slate-600 dark:text-slate-400">
                    Mapped GL: <strong>{activeAuditPackMeta.ingestionHealth.mappedAccountsCount}/{activeAuditPackMeta.ingestionHealth.trialBalanceRows}</strong>
                  </span>
                  <span className={activeAuditPackMeta.ingestionHealth.bridgeIntegrity.netProfitReconcilesToEquity ? 'text-emerald-800 dark:text-emerald-300 font-semibold' : 'text-amber-800 dark:text-amber-300 font-semibold'}>
                    BS Bridge: {activeAuditPackMeta.ingestionHealth.bridgeIntegrity.netProfitReconcilesToEquity ? 'Reconciled' : `Variance ${formatMoney(activeAuditPackMeta.ingestionHealth.bridgeIntegrity.equityBridgeVariance, currency)}`}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {activeAuditPackMeta.ingestionHealth.domainCoverage.map((d) => (
                  <div
                    key={d.domain}
                    className="px-3 py-2 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-[11px] flex items-center justify-between gap-2"
                  >
                    <span className="text-slate-700 dark:text-slate-300 font-medium">{d.domain}</span>
                    <span className={`font-mono font-bold whitespace-nowrap ${d.status === 'Parsed' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
                      {d.rowsParsed}
                    </span>
                  </div>
                ))}
              </div>

              {activeAuditPackMeta.ingestionHealth.missingOrAmbiguousFields.length > 0 && (
                <div className="text-[11px] text-amber-900 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 rounded-lg px-3 py-2 space-y-0.5">
                  <p className="font-semibold">Missing / Ambiguous Fields Noted:</p>
                  {activeAuditPackMeta.ingestionHealth.missingOrAmbiguousFields.map((note) => (
                    <p key={note}>- {note}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Data Source Switcher + Export Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSourceMode('engagement')}
            className={`h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
              sourceMode === 'engagement'
                ? 'bg-blue-900 text-white border-blue-900'
                : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>Active Engagement ({engagementRef})</span>
          </button>

          <button
            type="button"
            disabled={uploadedDatasets.length === 0}
            onClick={() => setSourceMode('uploaded')}
            className={`h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-45 ${
              sourceMode === 'uploaded'
                ? 'bg-blue-900 text-white border-blue-900'
                : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Raw File Table ({uploadedDatasets.length})</span>
          </button>

          {sourceMode === 'uploaded' && uploadedDatasets.length > 1 && (
            <select
              aria-label="Select uploaded audit dataset"
              value={selectedUploadedFile?.id ?? ''}
              onChange={(e) => {
                const nextId = e.target.value;
                setActiveUploadedFileId(nextId);
                const match = uploadedDatasets.find((u) => u.id === nextId);
                if (match) bindAuditPackToEngagement(match);
              }}
              className="h-9 px-2.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              {uploadedDatasets.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fileName} ({u.rows.length} rows)
                </option>
              ))}
            </select>
          )}

        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              exportReportToPDF(buildScannerReport());
              notify('success', 'Automated Audit Scan PDF downloaded.');
            }}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={() => {
              exportReportToExcel(buildScannerReport());
              notify('success', 'Automated Audit Scan Excel workbook downloaded.');
            }}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() => {
              exportTableToCSV(
                'Automated_Audit_Exceptions',
                ['ID', 'Source', 'Ref', 'Title', 'Category', 'Severity', 'Impact', 'Rule'],
                filteredIssues.map((i) => [
                  i.id,
                  i.sourceName,
                  i.rowRef,
                  i.title,
                  i.category,
                  i.severity,
                  i.amountImpact,
                  i.ruleTriggered,
                ])
              );
              notify('success', 'Audit exceptions CSV downloaded.');
            }}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </div>
      </div>

      {/* Composite Risk Score & Severity KPI Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Composite Audit Risk Score
            </span>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded border ${
                scanResult.riskBand === 'Critical'
                  ? 'bg-red-700 text-white border-red-800'
                  : scanResult.riskBand === 'Elevated'
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              }`}
            >
              {scanResult.riskBand} Risk
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-4xl font-extrabold text-slate-900 dark:text-white">
              {scanResult.riskScore}
            </span>
            <span className="text-xs text-slate-500 font-mono">/ 100 · {scanResult.scannedRowCount} rows scanned</span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${Math.max(4, scanResult.riskScore)}%` }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className={`h-full rounded-full ${riskBarColor}`}
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            Source: <span className="font-medium text-slate-700 dark:text-slate-300">{scanResult.sourceLabel}</span>
          </p>
        </div>

        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(['Critical', 'High', 'Medium', 'Low'] as AuditIssueSeverity[]).map((sev) => (
            <button
              key={sev}
              type="button"
              onClick={() => setSeverityFilter((prev) => (prev === sev ? 'All' : sev))}
              className={`ca-card p-4 text-left bg-white dark:bg-slate-900 border rounded-xl transition-all cursor-pointer ${
                severityFilter === sev
                  ? 'border-blue-900 dark:border-blue-500 ring-1 ring-blue-900/20'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
              }`}
            >
              <span className={`inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${severityBadge(sev)}`}>
                {sev}
              </span>
              <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
                {scanResult.countsBySeverity[sev]}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Click to filter</p>
            </button>
          ))}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search audit anomalies"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search ID, rule, account, row ref..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by check category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'All' | AuditIssueCategory)}
            className="h-9 px-3 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
          >
            <option value="All">All Check Categories ({scanResult.issues.length})</option>
            <option value="Duplicate">Duplicate Detection ({scanResult.countsByCategory.Duplicate})</option>
            <option value="Missing Data">Missing / Null Values ({scanResult.countsByCategory['Missing Data']})</option>
            <option value="Statistical Outlier">Statistical Outliers ({scanResult.countsByCategory['Statistical Outlier']})</option>
            <option value="Variance Breach">Variance Breaches ({scanResult.countsByCategory['Variance Breach']})</option>
            <option value="Reconciliation">Reconciliation / Rounding ({scanResult.countsByCategory.Reconciliation})</option>
          </select>

          {(severityFilter !== 'All' || categoryFilter !== 'All' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setSeverityFilter('All');
                setCategoryFilter('All');
                setSearchQuery('');
              }}
              className="h-9 px-3 text-xs font-medium text-blue-900 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Main Exceptions Table + Drill-Down Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className={`${selectedIssue ? 'xl:col-span-7' : 'xl:col-span-12'} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden`}>
          {filteredIssues.length === 0 ? (
            <div className="p-10 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                No audit exceptions match your current filter
              </p>
              <p className="text-xs text-slate-500 mt-1">
                All automated checks passed for this filter scope.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Severity</th>
                    <th className="py-2.5 px-3 font-semibold">Finding &amp; Rule</th>
                    <th className="py-2.5 px-3 font-semibold">Category</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Impact</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredIssues.map((issue) => {
                    const active = selectedIssue?.id === issue.id;
                    return (
                      <tr
                        key={issue.id}
                        className={`transition-colors ${
                          active
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={`inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${severityBadge(issue.severity)}`}>
                            {issue.severity}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-semibold text-slate-900 dark:text-white">{issue.title}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            <span className="font-mono">{issue.rowRef}</span> · {issue.ruleTriggered}
                          </p>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {issue.category}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap font-semibold text-slate-900 dark:text-white">
                          {issue.amountImpact > 0 ? formatMoney(issue.amountImpact, currency) : '—'}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedIssue(issue)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Inspect</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Drill-Down Inspector Panel */}
        <AnimatePresence>
          {selectedIssue && (
            <motion.aside
              key={selectedIssue.id}
              initial={{ opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 14 }}
              transition={{ duration: 0.2 }}
              className="xl:col-span-5 p-5 bg-white dark:bg-slate-900 border border-blue-900/40 dark:border-blue-500/50 rounded-xl space-y-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${severityBadge(selectedIssue.severity)}`}>
                      {selectedIssue.severity}
                    </span>
                    <span className="font-mono text-xs text-slate-500">{selectedIssue.id}</span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                    {selectedIssue.title}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {selectedIssue.sourceName} · {selectedIssue.rowRef}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedIssue(null)}
                  aria-label="Close drill-down inspector"
                  className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                  <p className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Rule Triggered: {selectedIssue.ruleTriggered}</span>
                  </p>
                  <p className="mt-1 text-amber-900/90 dark:text-amber-300 leading-relaxed">
                    {selectedIssue.evidenceDetail}
                  </p>
                </div>

                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                    Recommended Substantive Audit Procedure
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    {selectedIssue.recommendedProcedure}
                  </p>
                </div>

                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                    Raw Record Drill-Down Snapshot
                  </p>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 divide-y divide-slate-200/70 dark:divide-slate-800 text-[11px]">
                    {Object.entries(selectedIssue.rowSnapshot).map(([k, v]) => (
                      <div key={k} className="px-3 py-1.5 flex items-center justify-between gap-3">
                        <span className="text-slate-500 font-medium">{k}</span>
                        <span className="font-mono text-slate-900 dark:text-slate-100 text-right break-all">
                          {v === null || v === undefined ? 'NULL / BLANK' : String(v)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => promoteToFinding(selectedIssue)}
                  className="flex-1 h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Promote to Audit Finding</span>
                </button>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* Professional Safeguard Footer */}
      <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
        <ShieldAlert className="w-4 h-4 text-blue-900 dark:text-blue-400 shrink-0 mt-0.5" />
        <p>
          Automated anomaly flags highlight statistical or structural audit risks for human investigation under ISA 240 &amp; ISA 520. Every exception requires corroboration against primary evidence before proposing adjustments.
        </p>
      </div>
    </div>
  );
}
