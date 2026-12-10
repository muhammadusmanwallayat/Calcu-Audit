import React, { useState, useMemo } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Upload,
  Download,
  Lock,
  Search,
  Wrench,
  FileText,
  RefreshCw,
} from 'lucide-react';
import {
  calculateISA320Materiality,
  validateTrialBalance,
  compileFinancialStatements,
  applyAuditAdjustmentsToTrialBalance,
  computeEngagementRatios,
  runISA240JournalTests,
  runISA530Sampling,
  projectSamplingMisstatement,
  reconcileBankAndLedger,
  calculateIFRS9ReceivablesECL,
  resolveAuthoritativeEclSummary,
  analyzePayables,
  analyzeIAS2Inventory,
  analyzeIAS16FixedAssets,
  evaluateCompletionGate,
  isFindingAdjusted,
  type AuditFindingStatus,
  type AuditOpinionStatus,
  type FsCategory,
  type SamplingMethod,
} from '../engines/audit';
import { buildFinalFixingStudio } from '../engines/auditFixing';
import {
  mapParsedFileToTrialBalance,
  parseUploadedFile,
  PdfMultimodalExtractionError,
} from '../engines/fileParser';
import { formatMoney } from '../engines/currency';
import { exportReportToPDF, exportReportToExcel, type UnifiedReportPayload } from '../engines/exportEngine';
import { validateBeforeExport } from '../engines/exportSanityGate';
import { useWorkspace } from '../context/WorkspaceContext';
import { AutomatedAuditWorkbench } from '../components/AutomatedAuditWorkbench';
import { AuditWorkReportPanel } from '../components/AuditWorkReportPanel';
import { FinalFixingStudio } from '../components/FinalFixingStudio';
import { UniversalComplianceHub } from '../components/UniversalComplianceHub';

type AuditSubModule =
  | 'scanner'
  | 'standards-hub'
  | 'engagements'
  | 'planning'
  | 'trial-balance'
  | 'statements'
  | 'journals'
  | 'sampling'
  | 'bank-recon'
  | 'ar-ap'
  | 'inv-fa'
  | 'working-papers'
  | 'findings'
  | 'completion'
  | 'work-report'
  | 'fixing-studio';

const FS_CATEGORIES: FsCategory[] = [
  'Cash & Equivalents',
  'Restricted Cash (Non-Current)',
  'Trade Receivables',
  'Inventory',
  'Other Current Assets',
  'Property, Plant & Equipment',
  'Intangible & R&D Assets',
  'Trade Payables',
  'Short-Term Borrowings',
  'Other Current Liabilities',
  'Long-Term Debt',
  'Other Non-Current Liabilities',
  'Share Capital & Reserves',
  'Revenue',
  'Cost of Sales',
  'Operating Expenses',
  'Finance Costs',
  'Income Tax',
  'Unmapped',
];

export function AuditSuiteView() {
  const {
    user,
    clients,
    addClient,
    engagements,
    activeEngagementId,
    setActiveEngagementId,
    addEngagement,
    updateEngagement,
    updateEngagementStatus,
    engagementDataSource,
    activeParsedAuditPack,
    activeAuditPackMeta,
    loadDemoAuditData,
    appliedFixIds,
    toggleApplyFix,
    applyAllRecommendedFixes,
    resetAllFixes,
    materiality,
    setMateriality,
    trialBalance,
    setTrialBalance,
    journals,
    samplingPop,
    bankEndingBalance,
    ledgerEndingBalance,
    bankConfirmationRef,
    restrictedCashAmount,
    restrictedCashNote,
    bankTxs,
    ledgerTxs,
    receivables,
    bookedArAllowance,
    setBookedArAllowance,
    eclAgingMatrix,
    payables,
    inventory,
    inventoryShrinkageAmount,
    inventoryIdleWipAmount,
    inventoryNotes,
    fixedAssets,
    inventoryFixedAssets,
    prematureRdCapitalizationAmount,
    fixedAssetNotes,
    covenantBreaches,
    engagementRiskMeta,
    workingPapers,
    setWorkingPapers,
    findings,
    setFindings,
    bindAuditPackToEngagement,
    saveReport,
    logAuditEvent,
    notify,
  } = useWorkspace();

  const [sub, setSub] = useState<AuditSubModule>('scanner');
  const activeEng = engagements.find((e) => e.id === activeEngagementId) ?? engagements[0];
  const activeClient = clients.find((c) => c.id === activeEng?.clientId) ?? clients[0];
  const cur = activeEng?.reportingCurrency || 'USD';
  const sourceLabel =
    engagementDataSource === 'uploaded' && activeAuditPackMeta
      ? `${activeAuditPackMeta.sourceFileName} (Uploaded Audit Pack)`
      : 'Helvetia Demo Dataset (Sample)';

  // Form state for new client & engagement
  const [newClientName, setNewClientName] = useState('');
  const [newClientIndustry, setNewClientIndustry] = useState('Technology & SaaS');
  const [newClientCountry, setNewClientCountry] = useState('United Kingdom');
  const [newEngRef, setNewEngRef] = useState('');
  const [newEngPeriod, setNewEngPeriod] = useState('2026-12-31');

  // Sampling & MUS projection state
  const [samplingMethod, setSamplingMethod] = useState<SamplingMethod>('Monetary-Unit (MUS)');
  const [sampleSize, setSampleSize] = useState<number>(5);
  const [sampleSeed, setSampleSeed] = useState<number>(20261208);
  const [observedSampleError, setObservedSampleError] = useState<number>(0);

  // Journal filter state
  const [journalSearch, setJournalSearch] = useState('');
  const [journalRiskFilter, setJournalRiskFilter] = useState<'All' | 'High' | 'Medium' | 'Low'>('All');

  // Bank recon verified suggested matches state
  const [confirmedBankSuggestions, setConfirmedBankSuggestions] = useState<Record<string, boolean>>({});

  // IFRS 9 ECL rates
  const [eclRates, setEclRates] = useState({ current: 0.5, d30: 2.0, d60: 7.5, d90: 20.0, d90Plus: 50.0 });

  // New finding form
  const [findingTitle, setFindingTitle] = useState('');
  const [findingRisk, setFindingRisk] = useState<'High' | 'Medium' | 'Low'>('Medium');
  const [findingImpact, setFindingImpact] = useState('15000');
  const [findingCause, setFindingCause] = useState('');

  // Server completion verification state
  const [completionResult, setCompletionResult] = useState<{
    verifiedByServer: boolean;
    verifiedAt: string;
    canComplete: boolean;
    checks: { label: string; passed: boolean; detail: string }[];
    opinionStatus?: AuditOpinionStatus;
    opinionRationale?: string;
    auditTrailEvent: string;
  } | null>(null);
  const [verifyingCompletion, setVerifyingCompletion] = useState(false);
  const [tbUploadError, setTbUploadError] = useState<string | null>(null);
  const [failedTbPdfFile, setFailedTbPdfFile] = useState<File | null>(null);
  const [retryingTbPdf, setRetryingTbPdf] = useState(false);

  // Deterministic computations bound strictly to active engagement state
  const matResult = useMemo(() => calculateISA320Materiality(materiality), [materiality]);
  const tbCheck = useMemo(() => validateTrialBalance(trialBalance), [trialBalance]);
  const fsCompiled = useMemo(() => compileFinancialStatements(trialBalance), [trialBalance]);
  const bookedDraftFs = useMemo(() => {
    if (activeParsedAuditPack?.bookedDraftFs) return activeParsedAuditPack.bookedDraftFs;
    const bookedLines = findings
      .filter((f) => isFindingAdjusted(f))
      .flatMap((f) => f.adjustmentLines ?? []);
    if (bookedLines.length === 0) return fsCompiled;
    return compileFinancialStatements(applyAuditAdjustmentsToTrialBalance(trialBalance, bookedLines));
  }, [activeParsedAuditPack, findings, trialBalance, fsCompiled]);

  const fullyAdjustedFs = useMemo(() => {
    if (activeParsedAuditPack?.fullyAdjustedFs) return activeParsedAuditPack.fullyAdjustedFs;
    const allLines = findings.flatMap((f) => f.adjustmentLines ?? []);
    if (allLines.length === 0) return fsCompiled;
    return compileFinancialStatements(applyAuditAdjustmentsToTrialBalance(trialBalance, allLines));
  }, [activeParsedAuditPack, findings, trialBalance, fsCompiled]);

  const dualCol = activeParsedAuditPack?.dualColumnAnalysis ?? null;
  const covEval = dualCol?.covenantEvaluation ?? null;
  const engagementRatios = useMemo(() => computeEngagementRatios(fsCompiled), [fsCompiled]);
  const adjustedRatios = useMemo(() => computeEngagementRatios(fullyAdjustedFs), [fullyAdjustedFs]);
  const flaggedJournals = useMemo(
    () => runISA240JournalTests(journals, matResult.performanceMateriality, activeEng?.reportingPeriodEnd),
    [journals, matResult.performanceMateriality, activeEng?.reportingPeriodEnd]
  );
  const samplingResult = useMemo(
    () => runISA530Sampling(samplingPop, samplingMethod, sampleSize, sampleSeed),
    [samplingPop, samplingMethod, sampleSize, sampleSeed]
  );
  const samplingProjection = useMemo(
    () => projectSamplingMisstatement(samplingResult, observedSampleError, matResult.performanceMateriality),
    [samplingResult, observedSampleError, matResult.performanceMateriality]
  );
  const bankRecon = useMemo(
    () =>
      reconcileBankAndLedger(bankTxs, ledgerTxs, bankEndingBalance, ledgerEndingBalance, 5, {
        periodEndDate: activeEng?.reportingPeriodEnd,
        restrictedCashAmount,
        restrictedCashNote,
      }),
    [bankTxs, ledgerTxs, bankEndingBalance, ledgerEndingBalance, activeEng?.reportingPeriodEnd, restrictedCashAmount, restrictedCashNote]
  );
  const arEcl = useMemo(
    () => calculateIFRS9ReceivablesECL(receivables, eclRates, bookedArAllowance),
    [receivables, eclRates, bookedArAllowance]
  );
  const authoritativeEcl = useMemo(
    () => resolveAuthoritativeEclSummary(eclAgingMatrix, arEcl),
    [eclAgingMatrix, arEcl]
  );
  const apReview = useMemo(() => analyzePayables(payables), [payables]);
  const invAnalysis = useMemo(
    () =>
      analyzeIAS2Inventory(inventory, 180, {
        shrinkageAmount: inventoryShrinkageAmount,
        idleWipOverheadAmount: inventoryIdleWipAmount,
      }),
    [inventory, inventoryShrinkageAmount, inventoryIdleWipAmount]
  );
  const faAnalysis = useMemo(
    () =>
      analyzeIAS16FixedAssets(fixedAssets, {
        prematureRdCapitalizationAmount,
      }),
    [fixedAssets, prematureRdCapitalizationAmount]
  );

  const liveCompletionEval = useMemo(
    () =>
      evaluateCompletionGate({
        trialBalanceBalanced: tbCheck.isBalanced,
        materialityDocumented: matResult.overallMateriality > 0 && materiality.rationale.trim().length > 5,
        workingPapers,
        findings,
        requireIndependentReview: true,
        overallMateriality: matResult.overallMateriality,
        performanceMateriality: matResult.performanceMateriality,
        covenantBreachesCount: covenantBreaches.length,
      }),
    [tbCheck.isBalanced, matResult, materiality.rationale, workingPapers, findings, covenantBreaches.length]
  );

  const fixingResult = useMemo(
    () =>
      buildFinalFixingStudio({
        client: activeClient,
        engagement: activeEng,
        sourceFileName: activeAuditPackMeta?.sourceFileName,
        originalTrialBalance: trialBalance,
        findings,
        workingPapers,
        appliedFixIds,
        materialityResult: matResult,
        covenantBreaches,
      }),
    [activeClient, activeEng, activeAuditPackMeta, trialBalance, findings, workingPapers, appliedFixIds, matResult, covenantBreaches]
  );

  const ingestUploadedTrialBalanceFile = async (file: File) => {
    setTbUploadError(null);
    setFailedTbPdfFile(null);
    try {
      const parsedFile = await parseUploadedFile(file, 'Trial Balance');
      // Route PDF, CSV, and XLSX into the exact same canonical store (clearing previous engagement state)
      if (parsedFile.structuredPdfData || parsedFile.rows.length > 0 || parsedFile.rawText.trim().length > 0) {
        const boundPack = bindAuditPackToEngagement(parsedFile);
        if (boundPack.trialBalance.length > 0) {
          logAuditEvent('TB_IMPORTED', `Bound ${boundPack.trialBalance.length} GL rows from ${file.name} into canonical engagement store`);
          return;
        }
      }
      const parsedRows = mapParsedFileToTrialBalance(parsedFile);
      if (parsedRows.length === 0) {
        const msg = `No valid Trial Balance rows were found in "${file.name}".`;
        setTbUploadError(msg);
        notify('error', msg);
        return;
      }
      setTrialBalance(parsedRows);
      logAuditEvent('TB_IMPORTED', `Imported ${parsedRows.length} rows from ${file.name}`);
      notify('success', `Imported ${parsedRows.length} trial balance accounts from ${file.name}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid format';
      if (err instanceof PdfMultimodalExtractionError) {
        setFailedTbPdfFile(file);
        setTbUploadError(msg);
        notify('error', msg);
      } else {
        setTbUploadError(`Failed to parse "${file.name}": ${msg}`);
        notify('error', `Failed to parse file: ${msg}`);
      }
    }
  };

  const handleTbFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await ingestUploadedTrialBalanceFile(file);
    e.target.value = '';
  };

  const handleRetryTbPdf = async () => {
    if (!failedTbPdfFile || retryingTbPdf) return;
    setRetryingTbPdf(true);
    try {
      await ingestUploadedTrialBalanceFile(failedTbPdfFile);
    } finally {
      setRetryingTbPdf(false);
    }
  };

  const handleApproveWorkingPaper = (wpId: string) => {
    const currentActorUid = user?.uid || 'sandbox-reviewer';
    const currentActorName = user?.displayName || user?.email || 'Independent Reviewer (Sandbox)';
    const target = workingPapers.find((w) => w.id === wpId);
    if (!target) return;

    // Mandatory control: Preparer cannot approve their own work
    if (target.preparerUid === currentActorUid) {
      notify('error', 'Independent review violation: Preparer cannot approve their own working paper.');
      logAuditEvent('SELF_REVIEW_BLOCKED', `Blocked self-approval on ${target.refCode}`);
      return;
    }

    setWorkingPapers((prev) =>
      prev.map((w) =>
        w.id === wpId
          ? {
              ...w,
              status: 'Reviewed & Approved',
              reviewerUid: currentActorUid,
              reviewerName: currentActorName,
              updatedAt: new Date().toISOString().slice(0, 10),
            }
          : w
      )
    );
    logAuditEvent('WP_APPROVED', `${target.refCode} approved by ${currentActorName}`);
    notify('success', `Working Paper ${target.refCode} approved by ${currentActorName}.`);
  };

  const handleServerCompletionCheck = async () => {
    setVerifyingCompletion(true);
    try {
      const res = await fetch('/api/audit/verify-completion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engagementRef: activeEng.reference,
          trialBalanceBalanced: tbCheck.isBalanced,
          materialityDocumented: matResult.overallMateriality > 0 && materiality.rationale.trim().length > 5,
          requireIndependentReview: true,
          overallMateriality: matResult.overallMateriality,
          performanceMateriality: matResult.performanceMateriality,
          covenantBreachesCount: covenantBreaches.length,
          workingPapers,
          findings: findings.map((f) => ({
            id: f.id,
            title: f.title,
            riskClassification: f.riskClassification,
            rootCause: f.rootCause,
            financialImpact: f.financialImpact,
            proposedAdjustment: f.proposedAdjustment,
            managementResponse: f.managementResponse,
            status: f.status,
            evidenceRef: f.evidenceRef,
            isBooked: f.isBooked,
            fixCategory: f.fixCategory,
          })),
        }),
      });
      const data = (await res.json()) as { error?: string; verifiedByServer: boolean; verifiedAt: string; canComplete: boolean; checks: { label: string; passed: boolean; detail: string }[]; opinionStatus?: AuditOpinionStatus; opinionRationale?: string; auditTrailEvent: string };
      if (!res.ok) throw new Error(data.error || 'Server verification failed');
      setCompletionResult(data);
      if (data.canComplete) {
        updateEngagementStatus(activeEng.id, 'Completed');
        notify('success', `Server verified all completion prerequisites. Engagement ${activeEng.reference} marked Completed.`);
      } else {
        notify('error', `Completion blocked (${data.opinionStatus || 'Controls Failed'}) â€” resolve failing prerequisites first.`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Completion check failed.');
    } finally {
      setVerifyingCompletion(false);
    }
  };

  const exportAuditPack = (format: 'pdf' | 'xlsx') => {
    const payload: UnifiedReportPayload = {
      reportType: 'Audit Engagement Summary',
      title: `${activeEng.clientName} (${activeEng.reference}) â€” Audit Summary`,
      organization: activeEng.clientName,
      reportingPeriod: `FYE ${activeEng.reportingPeriodEnd}`,
      currency: cur,
      generatedDate: new Date().toISOString().slice(0, 10),
      reviewStatus: activeEng.status === 'Completed' ? 'Reviewed & Approved' : 'Draft — Unreviewed',
      executiveSummary: `${activeEng.engagementType} under ${activeEng.auditingStandards} / ${activeEng.accountingFramework}. Overall Materiality: ${formatMoney(matResult.overallMateriality, cur)}. Trial Balance: ${tbCheck.isBalanced ? 'Balanced' : `Unbalanced (${formatMoney(tbCheck.difference, cur)})`}. Flagged ISA 240 journals: ${flaggedJournals.length}. Open findings: ${findings.filter((f) => f.status !== 'Adjusted / Resolved').length}.`,
      purpose: 'Consolidated audit summary spanning materiality, trial balance, ISA 240 testing, working papers, and audit findings.',
      methodology: `Executed in accordance with ${activeEng.auditingStandards} using deterministic CalcuAudit audit procedures.`,
      keyMetrics: [
        { label: 'Overall Materiality (ISA 320)', value: formatMoney(matResult.overallMateriality, cur) },
        { label: 'Performance Materiality', value: formatMoney(matResult.performanceMateriality, cur) },
        { label: 'Trial Balance Status', value: tbCheck.isBalanced ? 'Balanced' : `Out of balance by ${formatMoney(tbCheck.difference, cur)}` },
        { label: 'ISA 240 Flagged Journals', value: `${flaggedJournals.length}` },
        {
          label: 'IFRS 9 Receivables ECL',
          value:
            authoritativeEcl.shortfall > 0
              ? `${formatMoney(authoritativeEcl.auditorEcl, cur)} (Shortfall: ${formatMoney(authoritativeEcl.shortfall, cur)})`
              : formatMoney(authoritativeEcl.auditorEcl, cur),
        },
        { label: 'IAS 2 Inventory NRV Write-Down', value: formatMoney(invAnalysis.totalNrvWriteDown, cur) },
      ],
      tables: [
        {
          title: 'Audit Findings & Proposed Adjustments',
          headers: ['ID', 'Finding', 'Risk', 'Impact', 'Status'],
          rows: findings.map((f) => [f.id, f.title, f.riskClassification, formatMoney(f.financialImpact, cur), f.status]),
        },
        {
          title: 'Working Papers Register',
          headers: ['Ref', 'Title', 'Standard', 'Preparer', 'Reviewer', 'Status'],
          rows: workingPapers.map((w) => [w.refCode, w.title, w.isaRef, w.preparerName, w.reviewerName || 'Pending', w.status]),
        },
      ],
      sourceReferences: [`Engagement ${activeEng.reference}`, `Partner: ${activeEng.partnerName}`],
    };
    const sanityGate = validateBeforeExport({
      trialBalanceRows: trialBalance,
      currency: cur,
      payload,
    });
    if (sanityGate.blocked) {
      notify('error', `Export blocked by Pre-Export Accounting Sanity Gate: ${sanityGate.summary}`);
      return;
    }
    const gatedPayload: UnifiedReportPayload = { ...payload, sanityGate };
    if (format === 'pdf') {
      exportReportToPDF(gatedPayload);
      notify('success', 'Audit Summary PDF downloaded.');
    } else {
      exportReportToExcel(gatedPayload);
      notify('success', 'Audit Summary Excel workbook downloaded.');
    }
  };

  const navItems: { id: AuditSubModule; label: string }[] = [
    { id: 'scanner', label: '0. Automated Scanner' },
    { id: 'standards-hub', label: '0B. Standards & Governance' },
    { id: 'engagements', label: 'A. Clients & Engagements' },
    { id: 'planning', label: 'B. Planning & Materiality' },
    { id: 'trial-balance', label: 'C. Trial Balance & GL' },
    { id: 'statements', label: 'D. Financial Statements' },
    { id: 'journals', label: 'E. ISA 240 Journals' },
    { id: 'sampling', label: 'Fâ€“G. Analytical & Sampling' },
    { id: 'bank-recon', label: 'H. Bank Reconciliation' },
    { id: 'ar-ap', label: 'Iâ€“J. AR (IFRS 9) & Payables' },
    { id: 'inv-fa', label: 'Kâ€“L. Inventory & Fixed Assets' },
    { id: 'working-papers', label: 'M. Working Papers' },
    { id: 'findings', label: 'N. Findings & Adjustments' },
    { id: 'completion', label: 'O. Completion Gate' },
    { id: 'work-report', label: 'P. Work Report' },
    { id: 'fixing-studio', label: 'Q. Final Fixing Studio' },
  ];

  return (
    <div className="space-y-6">
      {/* Engagement Context Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Professional Audit Suite Â· {activeEng.auditingStandards} Â· {activeEng.accountingFramework} Â· FYE {activeEng.reportingPeriodEnd} Â· {cur} Â·{' '}
            <span className={engagementDataSource === 'uploaded' ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}>
              {sourceLabel}
            </span>
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {activeEng.clientName} <span className="font-mono text-base font-medium text-slate-500">({activeEng.reference})</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select active audit engagement"
            value={activeEngagementId}
            onChange={(e) => setActiveEngagementId(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
          >
            {engagements.map((e) => (
              <option key={e.id} value={e.id}>
                {e.reference} â€” {e.clientName}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSub('work-report')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Work Report</span>
          </button>
          <button
            type="button"
            onClick={() => setSub('fixing-studio')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Final Fixing ({appliedFixIds.length}/{findings.length})</span>
          </button>
          <button
            type="button"
            onClick={() => exportAuditPack('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Audit PDF</span>
          </button>
          <button
            type="button"
            onClick={() => exportAuditPack('xlsx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Audit Excel</span>
          </button>
          {engagementDataSource === 'uploaded' && (
            <button
              type="button"
              onClick={loadDemoAuditData}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              Load Demo Data
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation bar */}
      <div className="flex flex-wrap gap-1.5 pb-2 border-b border-slate-200 dark:border-slate-800">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSub(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sub === item.id
                ? 'bg-blue-900 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* 0. AUTOMATED AUDIT SCANNER & FILE UPLOAD WORKBENCH */}
      {sub === 'scanner' && (
        <AutomatedAuditWorkbench
          currency={cur}
          performanceMateriality={matResult.performanceMateriality}
          engagementRef={activeEng.reference}
          clientName={activeEng.clientName}
          onJumpToWorkReport={() => setSub('work-report')}
          onJumpToFixingStudio={() => setSub('fixing-studio')}
        />
      )}

      {/* 0B. UNIVERSAL STANDARDS, JURISDICTION, ETHICS, METHODOLOGY & OPINION HUB */}
      {sub === 'standards-hub' && <UniversalComplianceHub />}

      {/* A. CLIENTS & ENGAGEMENTS */}
      {sub === 'engagements' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            {/* Inline Edit Active Engagement Metadata */}
            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Active Engagement Profile (Editable)
                </h2>
                <span className="text-xs font-mono text-slate-500">{sourceLabel}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label htmlFor="edit-ent-name" className="block text-slate-500 mb-1">Entity Name</label>
                  <input
                    id="edit-ent-name"
                    type="text"
                    value={activeEng.clientName}
                    onChange={(e) => updateEngagement(activeEng.id, { clientName: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="edit-eng-ref" className="block text-slate-500 mb-1">Engagement Code</label>
                  <input
                    id="edit-eng-ref"
                    type="text"
                    value={activeEng.reference}
                    onChange={(e) => updateEngagement(activeEng.id, { reference: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="edit-eng-fye" className="block text-slate-500 mb-1">Period End (FYE)</label>
                  <input
                    id="edit-eng-fye"
                    type="date"
                    value={activeEng.reportingPeriodEnd}
                    onChange={(e) => updateEngagement(activeEng.id, { reportingPeriodEnd: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="edit-eng-cur" className="block text-slate-500 mb-1">Reporting Currency</label>
                  <select
                    id="edit-eng-cur"
                    value={activeEng.reportingCurrency}
                    onChange={(e) => updateEngagement(activeEng.id, { reportingCurrency: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {['USD', 'EUR', 'GBP', 'CHF', 'CAD', 'AUD'].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-eng-partner" className="block text-slate-500 mb-1">Engagement Partner</label>
                  <input
                    id="edit-eng-partner"
                    type="text"
                    value={activeEng.partnerName}
                    onChange={(e) => updateEngagement(activeEng.id, { partnerName: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="edit-eng-manager" className="block text-slate-500 mb-1">Manager / Reviewer</label>
                  <input
                    id="edit-eng-manager"
                    type="text"
                    value={activeEng.managerName}
                    onChange={(e) => updateEngagement(activeEng.id, { managerName: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
                Active Engagements ({engagements.length})
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {engagements.map((eng) => (
                  <div key={eng.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {eng.clientName} Â· <span className="font-mono text-xs text-blue-900 dark:text-blue-400">{eng.reference}</span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {eng.engagementType} Â· FYE {eng.reportingPeriodEnd} Â· Partner: {eng.partnerName} Â· Manager: {eng.managerName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveEngagementId(eng.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap shrink-0 ${
                        eng.id === activeEngagementId
                          ? 'bg-slate-900 dark:bg-blue-700 text-white border-transparent'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {eng.id === activeEngagementId ? 'Active Workspace' : 'Switch To'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-3">
                Assigned Team & Role Segregation ({activeEng.reference})
              </h2>
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-4">Member</th>
                    <th className="py-2 pr-4">Email</th>
                    <th className="py-2">Audit Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activeEng.teamMembers.map((m) => (
                    <tr key={m.email}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-white">{m.name}</td>
                      <td className="py-2.5 pr-4 font-mono text-slate-500">{m.email}</td>
                      <td className="py-2.5 font-semibold text-blue-900 dark:text-blue-400">{m.role}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newClientName.trim()) {
                  notify('error', 'Client legal name is required.');
                  return;
                }
                addClient({
                  name: newClientName.trim(),
                  registrationNumber: `REG-${Math.floor(100000 + Math.random() * 899999)}`,
                  industry: newClientIndustry,
                  country: newClientCountry,
                  defaultCurrency: cur,
                  accountingFramework: 'IFRS',
                });
                setNewClientName('');
              }}
              className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Create Audit Client</h2>
              <div>
                <label htmlFor="cli-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Legal Entity Name *
                </label>
                <input
                  id="cli-name"
                  type="text"
                  value={newClientName}
                  onChange={(e) => setNewClientName(e.target.value)}
                  placeholder="e.g. Meridian Logistics Ltd"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cli-ind" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Industry
                  </label>
                  <input
                    id="cli-ind"
                    type="text"
                    value={newClientIndustry}
                    onChange={(e) => setNewClientIndustry(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="cli-country" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Country
                  </label>
                  <input
                    id="cli-country"
                    type="text"
                    value={newClientCountry}
                    onChange={(e) => setNewClientCountry(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Client</span>
              </button>
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newEngRef.trim()) {
                  notify('error', 'Engagement reference code is required.');
                  return;
                }
                const targetClient = clients[0];
                void addEngagement({
                  clientId: targetClient.id,
                  clientName: targetClient.name,
                  reference: newEngRef.trim().toUpperCase(),
                  reportingPeriodEnd: newEngPeriod,
                  engagementType: 'Statutory Audit',
                  reportingCurrency: targetClient.defaultCurrency,
                  accountingFramework: targetClient.accountingFramework,
                  auditingStandards: 'ISA (IAASB)',
                  partnerName: user?.displayName || 'Engagement Partner',
                  managerName: 'Audit Manager',
                  teamMembers: [{ name: user?.displayName || 'Lead Auditor', email: user?.email || 'auditor@calcuaudit.local', role: 'Owner' }],
                  status: 'Planning',
                });
                setNewEngRef('');
              }}
              className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Create New Engagement</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="eng-ref" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Engagement Reference *
                  </label>
                  <input
                    id="eng-ref"
                    type="text"
                    value={newEngRef}
                    onChange={(e) => setNewEngRef(e.target.value)}
                    placeholder="AUD-2026-009"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="eng-fye" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Reporting Period End
                  </label>
                  <input
                    id="eng-fye"
                    type="date"
                    value={newEngPeriod}
                    onChange={(e) => setNewEngPeriod(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Open Engagement</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* B. PLANNING & ISA 320 MATERIALITY */}
      {sub === 'planning' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              ISA 320 Materiality Benchmark & Judgment
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="mat-bench" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Benchmark
                </label>
                <select
                  id="mat-bench"
                  value={materiality.benchmark}
                  onChange={(e) =>
                    setMateriality((p) => ({ ...p, benchmark: e.target.value as typeof materiality.benchmark }))
                  }
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="Profit Before Tax">Profit Before Tax</option>
                  <option value="Total Revenue">Total Revenue</option>
                  <option value="Gross Profit">Gross Profit</option>
                  <option value="Total Assets">Total Assets</option>
                  <option value="Total Equity">Total Equity</option>
                  <option value="Total Expenses">Total Expenses</option>
                </select>
              </div>
              <div>
                <label htmlFor="mat-amt" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Benchmark Amount ({cur})
                </label>
                <input
                  id="mat-amt"
                  type="number"
                  value={materiality.benchmarkAmount}
                  onChange={(e) => setMateriality((p) => ({ ...p, benchmarkAmount: Number(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="mat-pct" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Overall Materiality %
                </label>
                <input
                  id="mat-pct"
                  type="number"
                  step="0.25"
                  value={materiality.overallPct}
                  onChange={(e) => setMateriality((p) => ({ ...p, overallPct: Number(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="mat-perf" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Performance Materiality (% of Overall)
                </label>
                <input
                  id="mat-perf"
                  type="number"
                  value={materiality.performancePctOfOverall}
                  onChange={(e) =>
                    setMateriality((p) => ({ ...p, performancePctOfOverall: Number(e.target.value) || 0 }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="mat-triv" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Clearly Trivial Threshold (% of Overall)
                </label>
                <input
                  id="mat-triv"
                  type="number"
                  step="0.5"
                  value={materiality.trivialPctOfOverall}
                  onChange={(e) =>
                    setMateriality((p) => ({ ...p, trivialPctOfOverall: Number(e.target.value) || 0 }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="mat-spec" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Specific Materiality â€” RPT / Covenants ({cur})
                </label>
                <input
                  id="mat-spec"
                  type="number"
                  value={materiality.specificMateriality ?? 0}
                  onChange={(e) =>
                    setMateriality((p) => ({ ...p, specificMateriality: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label htmlFor="mat-rationale" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Documented Auditor Rationale (ISA 320.14)
              </label>
              <textarea
                id="mat-rationale"
                rows={3}
                value={materiality.rationale}
                onChange={(e) => setMateriality((p) => ({ ...p, rationale: e.target.value }))}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            {matResult.warnings.length > 0 && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                {matResult.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 space-y-6">
            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <p className="text-xs text-slate-500">Overall Materiality</p>
                <p className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
                  {formatMoney(matResult.overallMateriality, cur)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Performance Materiality</p>
                <p className="mt-1 font-mono tabular-nums text-lg font-bold text-blue-900 dark:text-blue-400">
                  {formatMoney(matResult.performanceMateriality, cur)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Clearly Trivial (AMPT)</p>
                <p className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-700 dark:text-slate-300">
                  {formatMoney(matResult.clearlyTrivialThreshold, cur)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Specific Materiality</p>
                <p className="mt-1 font-mono tabular-nums text-lg font-bold text-amber-700 dark:text-amber-400">
                  {formatMoney(matResult.specificMateriality, cur)}
                </p>
              </div>
            </div>

            {engagementRiskMeta && (
              <div className="p-5 bg-red-50/70 dark:bg-red-950/25 border border-red-200 dark:border-red-900 rounded-xl space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-red-900 dark:text-red-300">
                    Engagement Risk &amp; Governance Profile
                  </p>
                  <span className="font-mono font-bold text-red-700 dark:text-red-400">
                    Overall Risk: {engagementRiskMeta.overallRisk}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300">
                  <strong>Governance &amp; Lender:</strong> Partner: {activeEng.partnerName} Â· Reviewer: {activeEng.managerName}
                  {engagementRiskMeta.lenderName ? ` Â· Primary Lender: ${engagementRiskMeta.lenderName}` : ''}
                </p>
                {engagementRiskMeta.managementBonusTriggers && (
                  <p className="text-red-800 dark:text-red-300">
                    <strong>ISA 240 Fraud Incentive / Bonus Triggers:</strong> {engagementRiskMeta.managementBonusTriggers}
                  </p>
                )}
              </div>
            )}

            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                ISA 315 Significant Risk Assessment Matrix
              </h3>
              <ul className="space-y-3 text-xs text-slate-600 dark:text-slate-400">
                <li className="pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    1. Management Override of Controls (Presumed ISA 240 Risk)
                  </p>
                  <p className="mt-0.5">Response: Mandatory ISA 240 journal testing on post-close, weekend, and manual top-side adjustments above Performance Materiality.</p>
                </li>
                <li className="pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    2. Revenue Recognition Cut-Off (Presumed ISA 240 / IFRS 15 Risk)
                  </p>
                  <p className="mt-0.5">Response: Substantive shipping cut-off testing and MUS sample verification of December invoices.</p>
                </li>
                <li>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    3. Inventory Valuation & Obsolescence (IAS 2)
                  </p>
                  <p className="mt-0.5">Response: Slow-moving stock ageing review and lower-of-cost-or-NRV recomputation.</p>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* C. TRIAL BALANCE & GL */}
      {sub === 'trial-balance' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <p className="text-xs text-slate-500">Total Debits</p>
                <p className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                  {formatMoney(tbCheck.totalDebits, cur)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total Credits</p>
                <p className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                  {formatMoney(tbCheck.totalCredits, cur)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Difference (Dr âˆ’ Cr)</p>
                <p
                  className={`font-mono tabular-nums text-base font-bold ${
                    tbCheck.isBalanced ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {formatMoney(tbCheck.difference, cur)} ({tbCheck.isBalanced ? 'Balanced (0.00 variance)' : 'UNBALANCED'})
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">GL Mapping</p>
                <p className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                  {trialBalance.length - tbCheck.unmappedAccounts.length}/{trialBalance.length} Mapped
                </p>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white cursor-pointer whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>Import TB (CSV / XLSX / PDF)</span>
              <input type="file" accept=".pdf,.xls,.xlsx,.xlsm,.xlsb,.ods,.csv,.tsv,.txt,.docx,.doc,.png,.jpg,.jpeg" onChange={handleTbFileUpload} className="hidden" />
            </label>
          </div>

          {tbUploadError && (
            <div
              role="alert"
              data-testid="pdf-extraction-error-banner"
              className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-300 dark:border-red-900 text-xs text-red-800 dark:text-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                <span>{tbUploadError}</span>
              </div>
              {failedTbPdfFile && (
                <button
                  type="button"
                  data-testid="retry-pdf-extraction-btn"
                  disabled={retryingTbPdf}
                  onClick={() => void handleRetryTbPdf()}
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md bg-red-700 hover:bg-red-800 text-white shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${retryingTbPdf ? 'animate-spin' : ''}`} />
                  <span>{retryingTbPdf ? 'Retrying...' : 'Retry Extraction'}</span>
                </button>
              )}
            </div>
          )}

          {(!tbCheck.isBalanced || tbCheck.unusualBalances.length > 0 || tbCheck.unmappedAccounts.length > 0) && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-300 space-y-2">
              {!tbCheck.isBalanced && (
                <div className="space-y-1">
                  <p className="font-semibold text-red-700 dark:text-red-400">
                    Trial Balance is out of balance by {formatMoney(tbCheck.difference, cur)}. CalcuAudit never silently forces an unbalanced trial balance to balance.
                  </p>
                  {tbCheck.varianceContributors.length > 0 && (
                    <ul className="list-disc pl-5 text-red-800 dark:text-red-300 space-y-0.5">
                      {tbCheck.varianceContributors.map((vc) => (
                        <li key={vc.accountCode}>
                          <span className="font-mono font-semibold">{vc.accountCode}</span> {vc.accountName} (Dr {formatMoney(vc.debit, cur)} / Cr {formatMoney(vc.credit, cur)}) â€” {vc.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {tbCheck.unmappedAccounts.length > 0 && (
                <p>{tbCheck.unmappedAccounts.length} account(s) are Unmapped and excluded from compiled statements.</p>
              )}
              {tbCheck.unusualBalances.map((u) => (
                <p key={u.accountCode}>
                  Unusual balance on {u.accountCode} ({u.accountName}): {u.reason}
                </p>
              ))}
            </div>
          )}

          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Account Name</th>
                  <th className="py-2 pr-3">FS Mapping</th>
                  <th className="py-2 pr-3 text-right">Debit ({cur})</th>
                  <th className="py-2 pr-3 text-right">Credit ({cur})</th>
                  <th className="py-2 text-right">Prior Year Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {trialBalance.map((row, idx) => (
                  <tr key={`${row.accountCode}-${idx}`}>
                    <td className="py-2.5 pr-3 font-mono font-medium text-slate-700 dark:text-slate-300">{row.accountCode}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">{row.accountName}</td>
                    <td className="py-2.5 pr-3">
                      <select
                        aria-label={`FS Category for ${row.accountName}`}
                        value={row.fsCategory}
                        onChange={(e) => {
                          const cat = e.target.value as FsCategory;
                          setTrialBalance((prev) => prev.map((r, i) => (i === idx ? { ...r, fsCategory: cat } : r)));
                        }}
                        className="px-2 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                      >
                        {FS_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {row.debit ? formatMoney(row.debit, cur) : 'â€”'}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {row.credit ? formatMoney(row.credit, cur) : 'â€”'}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-500">
                      {formatMoney(row.priorYearNet, cur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* D. FINANCIAL STATEMENTS (3-COLUMN: UNADJUSTED | AFTER BOOKED AJEs | FULLY ADJUSTED) */}
      {sub === 'statements' && (
        <div className="space-y-6">
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Statement of Profit or Loss ({cur})
              </h2>
              <span className="text-xs font-mono text-slate-500">
                Unadjusted (Draft) Â· After Booked AJEs Â· Fully Adjusted (Incl. SUD)
              </span>
            </div>
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">Line Item</th>
                  <th className="py-2 pr-3 text-right">Unadjusted (Draft)</th>
                  <th className="py-2 pr-3 text-right">After Booked AJEs</th>
                  <th className="py-2 pr-3 text-right">Fully Adjusted</th>
                  <th className="py-2 text-right">Prior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {fsCompiled.statementOfProfitOrLoss.map((l, idx) => {
                  const bookedLine = bookedDraftFs.statementOfProfitOrLoss[idx];
                  const fullLine = fullyAdjustedFs.statementOfProfitOrLoss[idx];
                  return (
                    <tr key={l.lineItem}>
                      <td className="py-2.5 pr-3 font-sans">
                        <p className="font-medium text-slate-900 dark:text-white">{l.lineItem}</p>
                        <p className="text-[11px] text-slate-500">{l.sourceAccounts.join(', ') || 'No mapped accounts'}</p>
                      </td>
                      <td className="py-2.5 pr-3 text-right">{formatMoney(l.currentAmount, cur)}</td>
                      <td className="py-2.5 pr-3 text-right text-blue-900 dark:text-blue-400">
                        {formatMoney(bookedLine?.currentAmount ?? l.currentAmount, cur)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-semibold text-slate-900 dark:text-white">
                        {formatMoney(fullLine?.currentAmount ?? l.currentAmount, cur)}
                      </td>
                      <td className="py-2.5 text-right text-slate-500">{formatMoney(l.priorAmount, cur)}</td>
                    </tr>
                  );
                })}
                <tr className="bg-slate-50/70 dark:bg-slate-800/40 font-semibold">
                  <td className="py-2.5 pr-3 font-sans text-slate-900 dark:text-white">Gross Profit</td>
                  <td className="py-2.5 pr-3 text-right">{formatMoney(fsCompiled.grossProfit, cur)}</td>
                  <td className="py-2.5 pr-3 text-right text-blue-900 dark:text-blue-400">{formatMoney(bookedDraftFs.grossProfit, cur)}</td>
                  <td className="py-2.5 pr-3 text-right text-slate-900 dark:text-white">{formatMoney(fullyAdjustedFs.grossProfit, cur)}</td>
                  <td className="py-2.5 text-right text-slate-500">â€”</td>
                </tr>
                <tr className="bg-slate-50/70 dark:bg-slate-800/40 font-semibold">
                  <td className="py-2.5 pr-3 font-sans text-slate-900 dark:text-white">Operating Profit (EBIT)</td>
                  <td className="py-2.5 pr-3 text-right">{formatMoney(fsCompiled.operatingProfit, cur)}</td>
                  <td className="py-2.5 pr-3 text-right text-blue-900 dark:text-blue-400">{formatMoney(bookedDraftFs.operatingProfit, cur)}</td>
                  <td className="py-2.5 pr-3 text-right text-slate-900 dark:text-white">{formatMoney(fullyAdjustedFs.operatingProfit, cur)}</td>
                  <td className="py-2.5 text-right text-slate-500">â€”</td>
                </tr>
                <tr className="bg-slate-50/70 dark:bg-slate-800/40 font-semibold">
                  <td className="py-2.5 pr-3 font-sans text-slate-900 dark:text-white">Profit Before Tax (PBT)</td>
                  <td className="py-2.5 pr-3 text-right">{formatMoney(fsCompiled.profitBeforeTax, cur)}</td>
                  <td className="py-2.5 pr-3 text-right text-blue-900 dark:text-blue-400">{formatMoney(bookedDraftFs.profitBeforeTax, cur)}</td>
                  <td className="py-2.5 pr-3 text-right text-slate-900 dark:text-white">{formatMoney(fullyAdjustedFs.profitBeforeTax, cur)}</td>
                  <td className="py-2.5 text-right text-slate-500">â€”</td>
                </tr>
                <tr className="font-bold border-t-2 border-slate-300 dark:border-slate-700">
                  <td className="py-3 pr-3 font-sans text-slate-900 dark:text-white">Net Profit / (Loss)</td>
                  <td className="py-3 pr-3 text-right text-slate-900 dark:text-white">{formatMoney(fsCompiled.netProfit, cur)}</td>
                  <td className="py-3 pr-3 text-right text-blue-900 dark:text-blue-400">{formatMoney(bookedDraftFs.netProfit, cur)}</td>
                  <td className="py-3 pr-3 text-right text-slate-900 dark:text-white">{formatMoney(fullyAdjustedFs.netProfit, cur)}</td>
                  <td className="py-3 text-right text-slate-500">â€”</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Statement of Financial Position ({cur})
              </h2>
              <span className="text-xs font-mono text-slate-500">
                Includes Restricted Cash (Non-Current) &amp; IAS 1.74 Debt Reclassification
              </span>
            </div>
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">Line Item</th>
                  <th className="py-2 pr-3 text-right">Unadjusted (Draft)</th>
                  <th className="py-2 pr-3 text-right">After Booked AJEs</th>
                  <th className="py-2 pr-3 text-right">Fully Adjusted</th>
                  <th className="py-2 text-right">Prior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {fsCompiled.statementOfFinancialPosition.map((l, idx) => {
                  const bookedLine = bookedDraftFs.statementOfFinancialPosition[idx];
                  const fullLine = fullyAdjustedFs.statementOfFinancialPosition[idx];
                  return (
                    <tr key={l.lineItem}>
                      <td className="py-2.5 pr-3 font-sans">
                        <span className="text-slate-500 text-[11px]">{l.section} Â· </span>
                        <span className="font-medium text-slate-900 dark:text-white">{l.lineItem}</span>
                      </td>
                      <td className="py-2.5 pr-3 text-right">{formatMoney(l.currentAmount, cur)}</td>
                      <td className="py-2.5 pr-3 text-right text-blue-900 dark:text-blue-400">
                        {formatMoney(bookedLine?.currentAmount ?? l.currentAmount, cur)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-semibold text-slate-900 dark:text-white">
                        {formatMoney(fullLine?.currentAmount ?? l.currentAmount, cur)}
                      </td>
                      <td className="py-2.5 text-right text-slate-500">{formatMoney(l.priorAmount, cur)}</td>
                    </tr>
                  );
                })}
                <tr className="font-bold border-t-2 border-slate-300 dark:border-slate-700">
                  <td className="py-2.5 pr-3 font-sans text-slate-900 dark:text-white">Total Assets</td>
                  <td className="py-2.5 pr-3 text-right">{formatMoney(fsCompiled.totalAssets, cur)}</td>
                  <td className="py-2.5 pr-3 text-right text-blue-900 dark:text-blue-400">{formatMoney(bookedDraftFs.totalAssets, cur)}</td>
                  <td className="py-2.5 pr-3 text-right">{formatMoney(fullyAdjustedFs.totalAssets, cur)}</td>
                  <td className="py-2.5 text-right text-slate-500">â€”</td>
                </tr>
                <tr className="font-bold bg-slate-50/70 dark:bg-slate-800/40">
                  <td className="py-2.5 pr-3 font-sans text-slate-900 dark:text-white">Total Liabilities &amp; Equity</td>
                  <td className="py-2.5 pr-3 text-right">{formatMoney(fsCompiled.totalLiabilitiesAndEquity, cur)}</td>
                  <td className="py-2.5 pr-3 text-right text-blue-900 dark:text-blue-400">{formatMoney(bookedDraftFs.totalLiabilitiesAndEquity, cur)}</td>
                  <td className="py-2.5 pr-3 text-right">{formatMoney(fullyAdjustedFs.totalLiabilitiesAndEquity, cur)}</td>
                  <td className="py-2.5 text-right text-slate-500">â€”</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* E. ISA 240 JOURNAL ENTRY TESTING */}
      {sub === 'journals' && (
        <div className="space-y-5">
          <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
            <strong>ISA 240 Professional Safeguard:</strong> Flagged journal entries indicate elevated audit risk characteristics (post-close timing, weekend posting, round amounts, duplicate combinations, or exceeding Performance Materiality of {formatMoney(matResult.performanceMateriality, cur)}). Anomaly indicators are leads for substantive inspectionâ€”never proof of fraud.
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Filter flagged journals"
                value={journalSearch}
                onChange={(e) => setJournalSearch(e.target.value)}
                placeholder="Search ID, account, user..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
              {(['All', 'High', 'Medium', 'Low'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setJournalRiskFilter(lvl)}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    journalRiskFilter === lvl
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {flaggedJournals
              .filter((f) => journalRiskFilter === 'All' || f.severity === journalRiskFilter)
              .filter(
                (f) =>
                  !journalSearch.trim() ||
                  `${f.entry.id} ${f.entry.accountName} ${f.entry.postedBy} ${f.entry.description}`
                    .toLowerCase()
                    .includes(journalSearch.toLowerCase())
              )
              .map((item) => (
                <div
                  key={item.entry.id}
                  className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        <span className="font-mono">{item.entry.id}</span> Â· {item.entry.accountCode} {item.entry.accountName}
                        {item.entry.linkedAje && (
                          <span className="ml-2 font-mono text-xs text-blue-900 dark:text-blue-400">
                            [Linked: {item.entry.linkedAje}]
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Date: {item.entry.postingDate}
                        {item.entry.postingTime ? ` at ${item.entry.postingTime}` : ''} Â· Posted by: {item.entry.postedBy} Â· Counter: {item.entry.counterAccount} Â· {item.entry.isManual ? 'Manual' : 'Automated'}
                        {item.entry.isRelatedParty ? ' Â· Related Party' : ''}
                        {item.entry.isWireTransfer ? ' Â· Wire Transfer' : ''}
                      </p>
                      {item.entry.findingNote && (
                        <p className="text-xs text-slate-700 dark:text-slate-300 mt-1">
                          <strong>Substantive Finding:</strong> {item.entry.findingNote}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                        {formatMoney(item.entry.amount, cur)} ({item.entry.direction})
                      </p>
                      <p
                        className={`text-xs font-semibold ${
                          item.severity === 'High'
                            ? 'text-red-700 dark:text-red-400'
                            : item.severity === 'Medium'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.severity} Risk Indicator
                      </p>
                    </div>
                  </div>
                  <ul className="mt-3 list-disc pl-5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                    {item.riskIndicators.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Fâ€“G. ANALYTICAL REVIEW & ISA 530 SAMPLING */}
      {sub === 'sampling' && (
        <div className="space-y-6">
          {/* F. Live Analytical Review Ratios from Active Compiled Statements */}
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                F. ISA 520 Analytical Review Ratios ({activeEng.clientName})
              </h2>
              <span className="text-xs font-mono text-slate-500">Computed from active Trial Balance &amp; Financial Statements</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 font-mono tabular-nums">
              {(() => {
                const unadjInterestCov =
                  dualCol?.unadjustedAnalysis.ratios.find((r) => r.id === 'interest-coverage')?.value ??
                  engagementRatios.interestCoverage;
                const adjInterestCov =
                  dualCol?.fullyAdjustedAnalysis.ratios.find((r) => r.id === 'interest-coverage')?.value ??
                  adjustedRatios.interestCoverage;
                const unadjDso =
                  dualCol?.unadjustedAnalysis.ratios.find((r) => r.id === 'dso')?.value ??
                  engagementRatios.dsoDays;
                const adjDso =
                  dualCol?.fullyAdjustedAnalysis.ratios.find((r) => r.id === 'dso')?.value ??
                  adjustedRatios.dsoDays;
                const unadjDio =
                  dualCol?.unadjustedAnalysis.ratios.find((r) => r.id === 'dio')?.value ??
                  engagementRatios.dioDays;
                const adjDio =
                  dualCol?.fullyAdjustedAnalysis.ratios.find((r) => r.id === 'dio')?.value ??
                  adjustedRatios.dioDays;
                const unadjDpo =
                  dualCol?.unadjustedAnalysis.ratios.find((r) => r.id === 'dpo')?.value ??
                  engagementRatios.dpoDays;
                const adjDpo =
                  dualCol?.fullyAdjustedAnalysis.ratios.find((r) => r.id === 'dpo')?.value ??
                  adjustedRatios.dpoDays;

                const fmtRatio = (v: number | null, suffix: string, digits = 2) =>
                  v !== null && Number.isFinite(v) ? `${v.toFixed(digits)}${suffix}` : '0.00' + suffix;

                return [
                  { label: 'Current Ratio', val: fmtRatio(engagementRatios.currentRatio, 'x'), adj: fmtRatio(adjustedRatios.currentRatio, 'x') },
                  { label: 'Quick Ratio', val: fmtRatio(engagementRatios.quickRatio, 'x'), adj: fmtRatio(adjustedRatios.quickRatio, 'x') },
                  { label: 'Gross Margin', val: fmtRatio(engagementRatios.grossMarginPct, '%', 2), adj: fmtRatio(adjustedRatios.grossMarginPct, '%', 2) },
                  { label: 'Operating Margin (EBIT)', val: fmtRatio(engagementRatios.operatingMarginPct, '%', 2), adj: fmtRatio(adjustedRatios.operatingMarginPct, '%', 2) },
                  { label: 'Net Margin', val: fmtRatio(engagementRatios.netMarginPct, '%', 2), adj: fmtRatio(adjustedRatios.netMarginPct, '%', 2) },
                  { label: 'Interest Coverage (EBIT / 7010)', val: fmtRatio(unadjInterestCov, 'x'), adj: fmtRatio(adjInterestCov, 'x') },
                  { label: 'Days Sales Outstanding (DSO)', val: fmtRatio(unadjDso, 'd', 1), adj: fmtRatio(adjDso, 'd', 1) },
                  { label: 'Days Inventory (DIO)', val: fmtRatio(unadjDio, 'd', 1), adj: fmtRatio(adjDio, 'd', 1) },
                  { label: 'Days Payable (DPO)', val: fmtRatio(unadjDpo, 'd', 1), adj: fmtRatio(adjDpo, 'd', 1) },
                  { label: 'Debt-to-Equity', val: fmtRatio(engagementRatios.debtToEquity, 'x'), adj: fmtRatio(adjustedRatios.debtToEquity, 'x') },
                  { label: 'Return on Assets (ROA)', val: fmtRatio(engagementRatios.returnOnAssetsPct, '%', 2), adj: fmtRatio(adjustedRatios.returnOnAssetsPct, '%', 2) },
                  { label: 'Asset Turnover', val: fmtRatio(engagementRatios.assetTurnover, 'x'), adj: fmtRatio(adjustedRatios.assetTurnover, 'x') },
                ].map((m) => (
                  <div key={m.label} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                    <p className="text-[11px] font-sans text-slate-500">{m.label}</p>
                    <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{m.val}</p>
                    {m.adj !== m.val && (
                      <p className="text-[11px] text-blue-900 dark:text-blue-400 mt-0.5">
                        Adjusted: {m.adj}
                      </p>
                    )}
                  </div>
                ));
              })()}
            </div>
          </div>

          {/* G. ISA 530 MUS & Misstatement Projection */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                G. ISA 530 Reproducible Audit Sampler &amp; Projection
              </h2>
              <div>
                <label htmlFor="samp-method" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Selection Methodology
                </label>
                <select
                  id="samp-method"
                  value={samplingMethod}
                  onChange={(e) => setSamplingMethod(e.target.value as SamplingMethod)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="Monetary-Unit (MUS)">Monetary-Unit Sampling (MUS)</option>
                  <option value="Random">Random Sampling</option>
                  <option value="Systematic">Systematic Sampling</option>
                  <option value="Stratified">Stratified Sampling</option>
                  <option value="Judgmental">Judgmental Selection (Top Value)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="samp-size" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Sample Size (Pop: {samplingPop.length})
                  </label>
                  <input
                    id="samp-size"
                    type="number"
                    min={1}
                    max={Math.max(1, samplingPop.length)}
                    value={sampleSize}
                    onChange={(e) => setSampleSize(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="samp-seed" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Reproducible Seed
                  </label>
                  <input
                    id="samp-seed"
                    type="number"
                    value={sampleSeed}
                    onChange={(e) => setSampleSeed(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="samp-obs-err" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Observed Sample Misstatement ({cur}) â€” for ISA 530 Projection
                </label>
                <input
                  id="samp-obs-err"
                  type="number"
                  min={0}
                  value={observedSampleError}
                  onChange={(e) => setObservedSampleError(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                <p className="font-mono text-slate-700 dark:text-slate-300">
                  Population: {formatMoney(samplingResult.populationValue, cur)} Â· Selected: {formatMoney(samplingResult.selectedValue, cur)} ({samplingResult.coveragePct}%)
                </p>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono tabular-nums space-y-1">
                  <p>Tainting Rate: <strong>{samplingProjection.taintingRatePct}%</strong></p>
                  <p>
                    Projected Misstatement:{' '}
                    <strong className={samplingProjection.exceedsPerformanceMateriality ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'}>
                      {formatMoney(samplingProjection.projectedMisstatement, cur)}
                    </strong>
                  </p>
                  <p className="text-slate-500">Upper Error Limit Est.: {formatMoney(samplingProjection.upperErrorLimitEstimate, cur)}</p>
                </div>
                {samplingResult.assumptionsAndLimitations.map((n) => (
                  <p key={n} className="text-slate-500 dark:text-slate-400 leading-relaxed">
                    â€¢ {n}
                  </p>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
                Selected Audit Sample ({samplingResult.selectedItems.length} items)
              </h3>
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3">Reference</th>
                    <th className="py-2 pr-3">Description</th>
                    <th className="py-2 text-right">Amount ({cur})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {samplingResult.selectedItems.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2.5 pr-3 font-medium text-blue-900 dark:text-blue-400">{it.reference}</td>
                      <td className="py-2.5 pr-3 font-sans text-slate-800 dark:text-slate-200">{it.description}</td>
                      <td className="py-2.5 text-right font-semibold">{formatMoney(it.amount, cur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* H. BANK RECONCILIATION */}
      {sub === 'bank-recon' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <p className="text-xs text-slate-500">
                Bank Statement Balance {bankConfirmationRef ? <span className="font-mono text-blue-900 dark:text-blue-400">({bankConfirmationRef})</span> : null}
              </p>
              <p className="mt-1 font-mono tabular-nums text-lg font-bold">{formatMoney(bankRecon.bankEndingBalance, cur)}</p>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <p className="text-xs text-slate-500">Ledger (Book) Balance</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-bold">{formatMoney(bankRecon.ledgerEndingBalance, cur)}</p>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <p className="text-xs text-slate-500">Adjusted Bank Balance</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-bold">{formatMoney(bankRecon.adjustedBankBalance, cur)}</p>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <p className="text-xs text-slate-500">Adjusted Ledger Balance</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-bold">{formatMoney(bankRecon.adjustedLedgerBalance, cur)}</p>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <p className="text-xs text-slate-500">Unreconciled Variance</p>
              <p
                className={`mt-1 font-mono tabular-nums text-lg font-bold ${
                  bankRecon.isReconciled ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                }`}
              >
                {formatMoney(bankRecon.unreconciledDifference, cur)}
              </p>
            </div>
          </div>

          {(bankRecon.windowDressingDeposits.length > 0 || bankRecon.staleChecks.length > 0 || bankRecon.restrictedCashAmount > 0) && (
            <div className="p-4 rounded-xl bg-red-50/70 dark:bg-red-950/25 border border-red-200 dark:border-red-900 text-xs space-y-1.5">
              <p className="font-bold text-red-900 dark:text-red-300">Cash &amp; Bank Cutoff / IAS 7 Exceptions Detected</p>
              {bankRecon.windowDressingDeposits.map((d) => (
                <p key={d.id} className="text-red-800 dark:text-red-300">
                  <strong>Window-Dressing Risk (Post-FYE Deposit in Transit):</strong> {d.date} Â· {d.reference} Â· {formatMoney(d.amount, cur)} â€” {d.description}
                </p>
              ))}
              {bankRecon.staleChecks.map((c) => (
                <p key={c.id} className="text-amber-900 dark:text-amber-300">
                  <strong>Stale Outstanding Check (&gt;180d):</strong> {c.date} Â· {c.reference} Â· {formatMoney(c.amount, cur)} â€” {c.description}
                </p>
              ))}
              {bankRecon.restrictedCashAmount > 0 && (
                <p className="text-amber-900 dark:text-amber-300">
                  <strong>IAS 7.48 Restricted / Escrow Cash:</strong> {formatMoney(bankRecon.restrictedCashAmount, cur)} â€” {bankRecon.restrictedCashNote}
                </p>
              )}
            </div>
          )}

          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
            {bankRecon.suggestedMatches.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Tolerance-Based Suggested Matches (Requires Auditor Verification)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Uncertain timing matches are never marked verified automatically. Confirm each match explicitly after inspecting remittance advice.
                </p>
                <div className="mt-3 space-y-2.5">
                  {bankRecon.suggestedMatches.map((m) => {
                    const key = `${m.bank.id}-${m.ledger.id}`;
                    const confirmed = Boolean(confirmedBankSuggestions[key]);
                    return (
                      <div
                        key={key}
                        className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            Bank: {m.bank.description} ({m.bank.date}) â†” Ledger: {m.ledger.description} ({m.ledger.date}) Â·{' '}
                            <span className="font-mono">{formatMoney(m.bank.amount, cur)}</span>
                          </p>
                          <p className="text-slate-500 mt-0.5">{m.reason}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmedBankSuggestions((prev) => ({ ...prev, [key]: !confirmed }));
                            logAuditEvent('BANK_MATCH_VERIFIED', `${m.bank.reference} â†” ${m.ledger.reference}`);
                          }}
                          className={`px-3 py-1.5 rounded-md font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                            confirmed
                              ? 'bg-emerald-700 text-white'
                              : 'border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {confirmed ? 'Verified by Auditor' : 'Confirm Match'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 text-xs">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white mb-2">
                  Deposits in Transit ({bankRecon.depositsInTransit.length})
                </p>
                {bankRecon.depositsInTransit.length === 0 ? (
                  <p className="text-slate-500">None recorded.</p>
                ) : (
                  bankRecon.depositsInTransit.map((t) => (
                    <p key={t.id} className={`font-mono ${t.isWindowDressing ? 'text-red-700 dark:text-red-400 font-semibold' : 'text-slate-600 dark:text-slate-400'}`}>
                      {t.date} Â· {t.reference} Â· {formatMoney(t.amount, cur)}
                    </p>
                  ))
                )}
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white mb-2">
                  Outstanding Payments ({bankRecon.outstandingPayments.length})
                </p>
                {bankRecon.outstandingPayments.length === 0 ? (
                  <p className="text-slate-500">None recorded.</p>
                ) : (
                  bankRecon.outstandingPayments.map((t) => (
                    <p key={t.id} className={`font-mono ${t.isStaleCheck ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-slate-600 dark:text-slate-400'}`}>
                      {t.date} Â· {t.reference} Â· {formatMoney(t.amount, cur)}
                    </p>
                  ))
                )}
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white mb-2">
                  Unrecorded Bank Items ({bankRecon.unmatchedBank.length})
                </p>
                {bankRecon.unmatchedBank.length === 0 ? (
                  <p className="text-slate-500">None recorded.</p>
                ) : (
                  bankRecon.unmatchedBank.map((t) => (
                    <p key={t.id} className="font-mono text-amber-700 dark:text-amber-400">
                      {t.date} Â· {t.description} Â· {formatMoney(t.amount, cur)}
                    </p>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Iâ€“J. RECEIVABLES (IFRS 9 ECL) & PAYABLES */}
      {sub === 'ar-ap' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                I. Receivables Ageing &amp; IFRS 9 ECL
              </h2>
              {eclAgingMatrix.length === 0 && (
                <label className="text-xs text-slate-500 flex items-center gap-1.5">
                  <span>Booked Allowance ({cur}):</span>
                  <input
                    type="number"
                    aria-label="Booked AR Allowance"
                    value={bookedArAllowance}
                    onChange={(e) => setBookedArAllowance(Math.max(0, Number(e.target.value) || 0))}
                    className="w-24 text-right px-2 py-1 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                  />
                </label>
              )}
            </div>

            {eclAgingMatrix.length > 0 ? (
              (() => {
                const totalGross = eclAgingMatrix.reduce((s, b) => s + b.gross_ar, 0);
                const totalClientEcl = eclAgingMatrix.reduce((s, b) => s + b.client_ecl, 0);
                const totalAuditorEcl = eclAgingMatrix.reduce((s, b) => s + b.auditor_ecl, 0);
                const totalShortfall = Math.max(0, totalAuditorEcl - totalClientEcl);
                return (
                  <>
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2 pr-2">Ageing Bucket</th>
                          <th className="py-2 pr-2 text-right">Gross AR</th>
                          <th className="py-2 pr-2 text-right">Client %</th>
                          <th className="py-2 pr-2 text-right">Client ECL</th>
                          <th className="py-2 pr-2 text-right">Auditor %</th>
                          <th className="py-2 pr-2 text-right">Auditor ECL</th>
                          <th className="py-2 text-right">Shortfall</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                        {eclAgingMatrix.map((b) => (
                          <tr key={b.bucket_label}>
                            <td className="py-2 pr-2 font-sans text-slate-800 dark:text-slate-200">{b.bucket_label}</td>
                            <td className="py-2 pr-2 text-right">{formatMoney(b.gross_ar, cur)}</td>
                            <td className="py-2 pr-2 text-right text-slate-500">{b.client_ecl_pct.toFixed(1)}%</td>
                            <td className="py-2 pr-2 text-right text-slate-600 dark:text-slate-400">{formatMoney(b.client_ecl, cur)}</td>
                            <td className="py-2 pr-2 text-right text-blue-900 dark:text-blue-400">{b.auditor_ecl_pct.toFixed(1)}%</td>
                            <td className="py-2 pr-2 text-right font-semibold text-amber-700 dark:text-amber-400">{formatMoney(b.auditor_ecl, cur)}</td>
                            <td className="py-2 text-right font-semibold text-red-700 dark:text-red-400">{formatMoney(b.shortfall > 0 ? b.shortfall : Math.max(0, b.auditor_ecl - b.client_ecl), cur)}</td>
                          </tr>
                        ))}
                        <tr className="font-bold border-t-2 border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
                          <td className="py-2.5 pr-2 font-sans text-slate-900 dark:text-white">Total IFRS 9 Matrix</td>
                          <td className="py-2.5 pr-2 text-right">{formatMoney(totalGross, cur)}</td>
                          <td className="py-2.5 pr-2 text-right text-slate-500">â€”</td>
                          <td className="py-2.5 pr-2 text-right">{formatMoney(totalClientEcl, cur)}</td>
                          <td className="py-2.5 pr-2 text-right text-slate-500">â€”</td>
                          <td className="py-2.5 pr-2 text-right text-amber-700 dark:text-amber-400">{formatMoney(totalAuditorEcl, cur)}</td>
                          <td className="py-2.5 text-right text-red-700 dark:text-red-400">{formatMoney(totalShortfall, cur)}</td>
                        </tr>
                      </tbody>
                    </table>
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs font-mono">
                      <p className="font-semibold text-red-700 dark:text-red-400">
                        IFRS 9 ECL Allowance Shortfall: {formatMoney(totalShortfall, cur)} (Auditor ECL {formatMoney(totalAuditorEcl, cur)} vs. Client Booked {formatMoney(totalClientEcl, cur)})
                      </p>
                    </div>
                  </>
                );
              })()
            ) : (
              <>
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3">Ageing Bucket</th>
                      <th className="py-2 pr-3 text-right">Gross ({cur})</th>
                      <th className="py-2 pr-3 text-right">Loss Rate %</th>
                      <th className="py-2 text-right">ECL ({cur})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {arEcl.buckets.map((b, i) => {
                      const rateKeys = ['current', 'd30', 'd60', 'd90', 'd90Plus'] as const;
                      const rk = rateKeys[i];
                      return (
                        <tr key={b.bucket}>
                          <td className="py-2 pr-3 font-sans text-slate-800 dark:text-slate-200">{b.bucket}</td>
                          <td className="py-2 pr-3 text-right">{formatMoney(b.grossAmount, cur)}</td>
                          <td className="py-2 pr-3 text-right">
                            <input
                              type="number"
                              step="0.5"
                              aria-label={`ECL rate for ${b.bucket}`}
                              value={eclRates[rk]}
                              onChange={(e) => setEclRates((p) => ({ ...p, [rk]: Number(e.target.value) || 0 }))}
                              className="w-16 text-right px-1.5 py-0.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                            />
                          </td>
                          <td className="py-2 text-right font-semibold text-amber-700 dark:text-amber-400">
                            {formatMoney(b.expectedCreditLoss, cur)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs font-mono">
                  <p className="text-slate-700 dark:text-slate-300">
                    Gross AR: {formatMoney(arEcl.totalGross, cur)} Â· Computed ECL: {formatMoney(arEcl.totalECL, cur)} Â· Booked: {formatMoney(arEcl.bookedAllowance, cur)}
                  </p>
                  {arEcl.hasShortfall ? (
                    <p className="font-semibold text-red-700 dark:text-red-400">
                      IFRS 9 ECL Allowance Shortfall: {formatMoney(arEcl.eclShortfall, cur)} (Under-provisioned â€” adjustment required)
                    </p>
                  ) : (
                    <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Booked Allowance covers computed IFRS 9 ECL (Surplus: {formatMoney(arEcl.eclExcess, cur)})
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              J. Payables, Duplicate Invoices &amp; Unrecorded Liabilities
            </h2>
            {(() => {
              const unrecTotal = apReview.unrecordedLiabilityCandidates.reduce((s, u) => s + u.amount, 0);
              return (
                <>
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-400">
                    Total Payables Reviewed: {formatMoney(apReview.totalPayables, cur)} Â· Duplicate Alerts: {apReview.duplicateAlerts.length} Â· Unrecorded Liabilities: {apReview.unrecordedLiabilityCandidates.length} ({formatMoney(unrecTotal, cur)})
                  </p>
                  <div className="space-y-3 text-xs">
                    {apReview.duplicateAlerts.length > 0 && (
                      <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                        <p className="font-semibold text-amber-900 dark:text-amber-300">Potential Duplicate Supplier Invoices</p>
                        {apReview.duplicateAlerts.map((d) => (
                          <p key={d.id} className="mt-1 font-mono text-amber-800 dark:text-amber-400">
                            {d.supplier} Â· #{d.invoiceNumber} Â· {d.invoiceDate} Â· {formatMoney(d.amount, cur)}
                          </p>
                        ))}
                      </div>
                    )}
                    {apReview.unrecordedLiabilityCandidates.length > 0 && (
                      <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-red-900 dark:text-red-300">Subsequent Payment Cutoff Review (Unrecorded Liabilities)</p>
                          <span className="font-mono font-bold text-red-700 dark:text-red-400">
                            Total: {formatMoney(unrecTotal, cur)}
                          </span>
                        </div>
                        {apReview.unrecordedLiabilityCandidates.map((u) => (
                          <p key={u.id} className="font-mono text-red-800 dark:text-red-400">
                            {u.supplier} Â· #{u.invoiceNumber} Â· Paid post-cutoff ({u.invoiceDate}) for prior period service Â· {formatMoney(u.amount, cur)}
                          </p>
                        ))}
                      </div>
                    )}
                    {apReview.duplicateAlerts.length === 0 && apReview.unrecordedLiabilityCandidates.length === 0 && (
                      <p className="text-slate-500">No duplicate invoices or unrecorded cutoff liabilities detected in active AP schedule.</p>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Kâ€“L. INVENTORY (IAS 2) & FIXED ASSETS (IAS 16 / IAS 38) */}
      {sub === 'inv-fa' && (
        <div className="space-y-6">
          {inventoryFixedAssets.length > 0 && (
            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Book Value vs. Audit Misstatement Schedule (IAS 2 / IAS 16 / IAS 38)
                </h2>
                <span className="text-xs font-mono text-slate-500">
                  Strict Separation: Book Value vs. Misstatement Amount
                </span>
              </div>
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3">Account</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3 text-right">Book Value ({cur})</th>
                    <th className="py-2 pr-3 text-right">Misstatement ({cur})</th>
                    <th className="py-2 pr-3">Substantive Finding</th>
                    <th className="py-2">Linked AJE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {inventoryFixedAssets.map((item, idx) => (
                    <tr key={`${item.account_code}-${idx}`}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white">{item.account_code}</td>
                      <td className="py-2.5 pr-3 font-sans text-slate-800 dark:text-slate-200">{item.category}</td>
                      <td className="py-2.5 pr-3 text-right">{formatMoney(item.book_value, cur)}</td>
                      <td className="py-2.5 pr-3 text-right font-semibold text-red-700 dark:text-red-400">
                        {formatMoney(item.misstatement_amount, cur)}
                      </td>
                      <td className="py-2.5 pr-3 font-sans text-slate-600 dark:text-slate-300">{item.finding}</td>
                      <td className="py-2.5 font-semibold text-blue-900 dark:text-blue-400">{item.linked_aje || 'â€”'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                K. IAS 2 Inventory Valuation, Shrinkage &amp; WIP Overhead
              </h2>
              {(() => {
                const tbInventoryVal =
                  fsCompiled.statementOfFinancialPosition.find((l) => l.lineItem === 'Inventory')?.currentAmount ?? 0;
                const displayInvCost = invAnalysis.totalCost > 0 ? invAnalysis.totalCost : tbInventoryVal;
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                    <div>
                      <p className="text-slate-500 font-sans">Book / Cost Value</p>
                      <p className="font-bold text-slate-900 dark:text-white mt-0.5">{formatMoney(displayInvCost, cur)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 font-sans">NRV Write-Down</p>
                      <p className="font-bold text-red-700 dark:text-red-400 mt-0.5">{formatMoney(invAnalysis.totalNrvWriteDown, cur)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 font-sans">Shrinkage</p>
                      <p className="font-bold text-amber-700 dark:text-amber-400 mt-0.5">{formatMoney(invAnalysis.shrinkageAmount, cur)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 font-sans">Idle WIP Overhead</p>
                      <p className="font-bold text-amber-700 dark:text-amber-400 mt-0.5">{formatMoney(invAnalysis.idleWipOverheadAmount, cur)}</p>
                    </div>
                  </div>
                );
              })()}
              <div className="space-y-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                {invAnalysis.negativeStock.map((n) => (
                  <p key={n.sku} className="text-red-700 dark:text-red-400">
                    Negative Stock Exception: {n.sku} ({n.description}) â€” Qty: {n.quantity}
                  </p>
                ))}
                {invAnalysis.nrvExceptions.map((e) => (
                  <p key={e.sku} className="text-amber-700 dark:text-amber-400">
                    NRV Write-Down Required: {e.sku} ({e.description}) â€” Write-down of {formatMoney(e.writeDown, cur)}
                  </p>
                ))}
                {invAnalysis.shrinkageAmount > 0 && (
                  <p className="text-red-700 dark:text-red-400">
                    Physical Count Shrinkage Exception: {formatMoney(invAnalysis.shrinkageAmount, cur)} must be expensed under IAS 2.34.
                  </p>
                )}
                {invAnalysis.idleWipOverheadAmount > 0 && (
                  <p className="text-red-700 dark:text-red-400">
                    Unallocated Idle Capacity / WIP Overhead: {formatMoney(invAnalysis.idleWipOverheadAmount, cur)} excluded from inventory cost under IAS 2.13.
                  </p>
                )}
                {inventoryNotes.slice(0, 3).map((note, idx) => (
                  <p key={idx} className="text-slate-500">Note: {note}</p>
                ))}
              </div>
            </div>

            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                L. IAS 16 Fixed Assets &amp; IAS 38 Capitalized R&amp;D Review
              </h2>
              {faAnalysis.prematureRdCapitalizationAmount > 0 && (
                <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300">
                  <strong>IAS 38 Premature R&amp;D Capitalization Flagged:</strong>{' '}
                  <span className="font-mono font-bold">{formatMoney(faAnalysis.prematureRdCapitalizationAmount, cur)}</span>{' '}
                  of early-stage / research-phase expenditure capitalized without satisfying IAS 38.57 technical feasibility criteria â€” must be expensed.
                </div>
              )}
              {faAnalysis.schedule.length > 0 ? (
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-2">Asset</th>
                      <th className="py-2 pr-2 text-right">Expected Dep.</th>
                      <th className="py-2 pr-2 text-right">Client Dep.</th>
                      <th className="py-2 text-right">Variance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {faAnalysis.schedule.map((a) => (
                      <tr key={a.assetId}>
                        <td className="py-2 pr-2 font-sans text-slate-900 dark:text-white">{a.name}</td>
                        <td className="py-2 pr-2 text-right">{formatMoney(a.expectedDepreciation, cur)}</td>
                        <td className="py-2 pr-2 text-right">{formatMoney(a.clientDepRecorded, cur)}</td>
                        <td className={`py-2 text-right font-semibold ${a.hasException ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {formatMoney(a.variance, cur)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-xs text-slate-500">Itemized carrying values and adjustments reconciled above against Trial Balance PPE &amp; Intangibles.</p>
              )}
              {fixedAssetNotes.slice(0, 3).map((note, idx) => (
                <p key={idx} className="text-xs text-slate-500">Note: {note}</p>
              ))}
              {(() => {
                const tbPpeVal =
                  fsCompiled.statementOfFinancialPosition.find((l) => l.lineItem === 'Property, Plant & Equipment')?.currentAmount ?? 0;
                const displayCarrying = faAnalysis.totalCarryingAmount > 0 ? faAnalysis.totalCarryingAmount : tbPpeVal;
                return (
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-400">
                    Closing PPE Carrying Amount: {formatMoney(displayCarrying, cur)} Â· Total Dep. Variance: {formatMoney(faAnalysis.totalVariance, cur)}
                  </p>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* M. WORKING PAPERS & INDEPENDENT REVIEW */}
      {sub === 'working-papers' && (
        <div className="space-y-4">
          {workingPapers.map((wp) => (
            <div
              key={wp.id}
              className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div>
                <p className="text-xs text-slate-500">
                  <span className="font-mono font-semibold text-blue-900 dark:text-blue-400">{wp.refCode}</span> Â· {wp.isaRef} Â· Preparer: {wp.preparerName} Â· Reviewer: {wp.reviewerName || 'Awaiting independent review'}
                </p>
                <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">{wp.title}</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{wp.conclusion}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span
                  className={`text-xs font-semibold ${
                    wp.status === 'Reviewed & Approved'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : wp.status === 'Ready for Review'
                      ? 'text-blue-800 dark:text-blue-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {wp.status}
                </span>
                {wp.status !== 'Reviewed & Approved' && (
                  <button
                    type="button"
                    onClick={() => handleApproveWorkingPaper(wp.id)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Sign Off Review
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* N. AUDIT FINDINGS & PROPOSED ADJUSTMENTS */}
      {sub === 'findings' && (
        <div className="space-y-6">
          {/* Booked vs Unadjusted Differences vs Materiality Summary Strip */}
          {(() => {
            const bookedCount = dualCol ? dualCol.bookedAjes.length : findings.filter((f) => isFindingAdjusted(f)).length;
            const unbookedCount = dualCol ? dualCol.unbookedAjes.length : findings.filter((f) => !isFindingAdjusted(f)).length;
            const bookedAmt = dualCol ? Math.abs(dualCol.bookedPbtImpact) : liveCompletionEval.bookedAdjustmentsTotal;
            const sudAmt = dualCol ? Math.abs(dualCol.unbookedSudPbtImpact) : liveCompletionEval.unadjustedMisstatementsTotal;
            const sudMultiple = matResult.overallMateriality > 0 ? sudAmt / matResult.overallMateriality : 0;
            return (
              <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 font-mono tabular-nums">
                  <div>
                    <p className="text-[11px] font-sans uppercase text-slate-500">Booked Adjustments ({bookedCount})</p>
                    <p className="text-base font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {formatMoney(bookedAmt, cur)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans uppercase text-slate-500">
                      Unadjusted SUD ({unbookedCount}) {sudMultiple > 0 ? `Â· ${sudMultiple.toFixed(1)}x OM` : ''}
                    </p>
                    <p
                      className={`text-base font-bold mt-0.5 ${
                        sudAmt >= matResult.performanceMateriality && matResult.performanceMateriality > 0
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {formatMoney(sudAmt, cur)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans uppercase text-slate-500">Performance Materiality</p>
                    <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                      {formatMoney(matResult.performanceMateriality, cur)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans uppercase text-slate-500">Overall Materiality</p>
                    <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                      {formatMoney(matResult.overallMateriality, cur)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSub('fixing-studio')}
                  className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer shrink-0"
                >
                  <Wrench className="w-3.5 h-3.5" /> Remediate in Final Fixing Studio
                </button>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-4">
              {findings.map((f) => (
                <div key={f.id} className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono font-semibold text-blue-900 dark:text-blue-400">{f.id}</span> Â·{' '}
                        <span className="font-mono">{f.standardRef || 'ISA / IFRS'}</span> Â· {f.riskClassification} Risk Â· Impact:{' '}
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">{formatMoney(f.financialImpact, cur)}</span> Â· {f.evidenceRef}
                      </p>
                      <h3 className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">{f.title}</h3>
                    </div>
                    <select
                      aria-label={`Resolution status for ${f.id}`}
                      value={f.status}
                      onChange={(e) => {
                        const st = e.target.value as AuditFindingStatus;
                        const booked = st === 'Adjusted' || st === 'Adjusted / Resolved';
                        setFindings((prev) => prev.map((x) => (x.id === f.id ? { ...x, status: st, isBooked: booked } : x)));
                        logAuditEvent('FINDING_STATUS_UPDATED', `${f.id} â†’ ${st}`);
                      }}
                      className="px-2.5 py-1 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                    >
                      <option value="Open">Open</option>
                      <option value="Management Responded">Management Responded</option>
                      <option value="Adjusted">Adjusted</option>
                      <option value="Waived">Waived (Unadjusted)</option>
                      <option value="Adjusted / Resolved">Adjusted / Resolved</option>
                    </select>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    <strong>Root Cause:</strong> {f.rootCause}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    <strong>Proposed Adjustment:</strong> <span className="font-mono">{f.proposedAdjustment}</span>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    <strong>Management Response:</strong> {f.managementResponse}
                  </p>
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!findingTitle.trim() || !findingCause.trim()) {
                  notify('error', 'Finding title and root cause are required.');
                  return;
                }
                const nextId = `FND-${String(findings.length + 1).padStart(2, '0')}`;
                setFindings((prev) => [
                  {
                    id: nextId,
                    title: findingTitle.trim(),
                    standardRef: 'ISA 450',
                    riskClassification: findingRisk,
                    rootCause: findingCause.trim(),
                    financialImpact: Number(findingImpact) || 0,
                    proposedAdjustment: 'To be finalized with engagement partner.',
                    managementResponse: 'Pending management response.',
                    status: 'Open',
                    evidenceRef: activeEng.reference,
                  },
                  ...prev,
                ]);
                setFindingTitle('');
                setFindingCause('');
                notify('success', `Audit finding ${nextId} logged.`);
              }}
              className="lg:col-span-4 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3 h-fit"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Log New Audit Finding</h3>
              <div>
                <label htmlFor="fnd-title" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Finding Title *
                </label>
                <input
                  id="fnd-title"
                  type="text"
                  value={findingTitle}
                  onChange={(e) => setFindingTitle(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="fnd-risk" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Risk Level
                  </label>
                  <select
                    id="fnd-risk"
                    value={findingRisk}
                    onChange={(e) => setFindingRisk(e.target.value as 'High' | 'Medium' | 'Low')}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="fnd-imp" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Impact ({cur})
                  </label>
                  <input
                    id="fnd-imp"
                    type="number"
                    value={findingImpact}
                    onChange={(e) => setFindingImpact(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="fnd-cause" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Root Cause &amp; Evidence *
                </label>
                <textarea
                  id="fnd-cause"
                  rows={3}
                  value={findingCause}
                  onChange={(e) => setFindingCause(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white cursor-pointer"
              >
                Record Audit Finding
              </button>
            </form>
          </div>
        </div>
      )}

      {/* O. SERVER-ENFORCED COMPLETION GATE */}
      {sub === 'completion' && (
        <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5 max-w-4xl">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-blue-900 dark:text-blue-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Trusted Server-Side Engagement Completion Gate
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Dynamically evaluates Trial Balance reconciliation, ISA 320 materiality, working paper approvals (Preparer â‰  Reviewer), unresolved High-risk findings, ISA 450 unadjusted misstatements vs. materiality, and IAS 1 debt covenant compliance.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSub('fixing-studio')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" /> Fix Blockers
              </button>
              <button
                type="button"
                onClick={() => void handleServerCompletionCheck()}
                disabled={verifyingCompletion}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{verifyingCompletion ? 'Verifying via Server...' : 'Verify & Sign Off on Server'}</span>
              </button>
            </div>
          </div>

          {/* Live Dynamic Opinion & Readiness Preview */}
          {(() => {
            const effectiveOpinion =
              covEval && covEval.opinionTrigger !== 'Unmodified Opinion'
                ? covEval.opinionTrigger
                : liveCompletionEval.opinionStatus;
            const isAdverseOrBreach =
              effectiveOpinion.includes('Adverse') ||
              Boolean(covEval?.hasEventOfDefault) ||
              Boolean(covEval?.hasCovenantBreach);
            return (
              <div
                className={`p-4 rounded-lg border ${
                  isAdverseOrBreach
                    ? 'bg-red-50/80 dark:bg-red-950/30 border-red-300 dark:border-red-900'
                    : liveCompletionEval.canComplete
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900'
                    : 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900'
                }`}
              >
                <p className={`text-sm font-bold ${isAdverseOrBreach ? 'text-red-900 dark:text-red-300' : 'text-slate-900 dark:text-white'}`}>
                  Live Readiness &amp; Opinion Conclusion: {effectiveOpinion}
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-300 mt-1">
                  {covEval && (covEval.hasEventOfDefault || covEval.hasCovenantBreach || covEval.exceedsOverallMateriality)
                    ? covEval.summaryBanner
                    : liveCompletionEval.opinionRationale}
                </p>
              </div>
            );
          })()}

          {covEval && covEval.tests.length > 0 && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/70 overflow-x-auto">
              <div className="px-4 py-2.5 bg-red-50/70 dark:bg-red-950/30 border-b border-red-200 dark:border-red-900/70 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-red-900 dark:text-red-300">
                  Loan Covenant &amp; Event of Default Evaluation (IAS 1.74 / ISA 570)
                </p>
                {covEval.ias174DebtReclassifiedAmount > 0 && (
                  <span className="text-xs font-mono font-bold text-red-700 dark:text-red-400">
                    IAS 1.74 Reclass to Current: {formatMoney(covEval.ias174DebtReclassifiedAmount, cur)}
                  </span>
                )}
              </div>
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 px-3">Covenant / Clause</th>
                    <th className="py-2 px-3">Threshold</th>
                    <th className="py-2 px-3 text-right">Unadjusted</th>
                    <th className="py-2 px-3 text-right">Adjusted</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {covEval.tests.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2 px-3 font-sans font-semibold text-slate-900 dark:text-white">{t.name}</td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{t.thresholdLabel}</td>
                      <td className="py-2 px-3 text-right">{t.unadjustedValue}</td>
                      <td className="py-2 px-3 text-right font-semibold">{t.adjustedValue}</td>
                      <td
                        className={`py-2 px-3 font-sans font-bold ${
                          t.status.toLowerCase() === 'compliant'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {t.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(completionResult?.checks ?? liveCompletionEval.checks).map((c) => (
              <div key={c.label} className="py-3 flex items-start gap-2.5 text-xs">
                {c.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{c.label}</p>
                  <p className="text-slate-600 dark:text-slate-400">{c.detail}</p>
                </div>
              </div>
            ))}
          </div>

          {completionResult && (
            <p className="text-[11px] font-mono text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
              Server Audit Event: {completionResult.auditTrailEvent} Â· Verified {completionResult.verifiedAt}
            </p>
          )}
        </div>
      )}

      {/* P. AUDIT WORK & FINDINGS REPORT */}
      {sub === 'work-report' && (
        <AuditWorkReportPanel
          engagement={activeEng}
          currency={cur}
          sourceLabel={sourceLabel}
          matResult={matResult}
          tbVal={tbCheck}
          fsCompiled={fsCompiled}
          workingPapers={workingPapers}
          findings={findings}
          covenantBreaches={covenantBreaches}
          completionResult={liveCompletionEval}
          fixingResult={fixingResult}
          onSaveReport={(payload) => void saveReport(payload)}
          onNotify={notify}
          onJumpToFixingStudio={() => setSub('fixing-studio')}
        />
      )}

      {/* Q. FINAL FIXING & FIXED FILE STUDIO */}
      {sub === 'fixing-studio' && (
        <FinalFixingStudio
          engagement={activeEng}
          currency={cur}
          sourceLabel={sourceLabel}
          matResult={matResult}
          fixingResult={fixingResult}
          onToggleFix={toggleApplyFix}
          onApplyAll={applyAllRecommendedFixes}
          onResetAll={resetAllFixes}
          onSaveReport={(payload) => void saveReport(payload)}
          onNotify={notify}
        />
      )}
    </div>
  );
}




