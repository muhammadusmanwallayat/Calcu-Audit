import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Globe,
  Plus,
  Scale,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  RefreshCw,
} from 'lucide-react';
import type { AuditFinding, TrialBalanceRow } from '../engines/audit';
import {
  ingestAndValidateTrialBalance,
  mapSingleAccount,
  STATEMENT_LINE_CATALOG,
  type RawTrialBalanceRecord,
  type ScaleUnit,
  type SignConvention,
  type StatementLineId,
} from '../engines/universalMapping';
import {
  parseUploadedFile,
  PdfMultimodalExtractionError,
} from '../engines/fileParser';
import {
  INDUSTRY_BENCHMARK_PROFILES,
  runUniversalEngine,
  UNIVERSAL_STANDING_DISCLAIMER,
  type AuditTrailEntry,
  type CovenantMetricType,
  type IndustryProfileId,
  type MaterialityBenchmarkType,
  type SpecializedSectorType,
  type UniversalAje,
  type UniversalCovenantDef,
} from '../engines/universalEngine';
import { UNIVERSAL_FRAMEWORKS, type UniversalFrameworkId } from '../standards/registry';
import { getDictionary, SUPPORTED_LOCALES, type SupportedLocale } from '../i18n/translations';
import { clearAllLocalData, saveProjectLocally } from '../lib/localVault';
import {
  exportAuditTrailJSON,
  exportReportToExcel,
  exportReportToPDF,
  type UnifiedReportPayload,
} from '../engines/exportEngine';
import { formatMoney, ISO_CURRENCIES } from '../engines/currency';

interface UnifiedPrecisionWorkbenchProps {
  entityName?: string;
  engagementRef?: string;
  reportingPeriodEnd?: string;
  currency?: string;
  trialBalance?: TrialBalanceRow[];
  findings?: AuditFinding[];
}

interface SyntheticPreset {
  id: string;
  label: string;
  entityName: string;
  currency: string;
  scale: ScaleUnit;
  signConvention: SignConvention;
  framework: UniversalFrameworkId;
  industryProfile: IndustryProfileId;
  fiscalPeriodEnd: string;
  records: RawTrialBalanceRecord[];
  ajes: UniversalAje[];
  covenants: UniversalCovenantDef[];
}

const SYNTHETIC_PRESETS: SyntheticPreset[] = [
  {
    id: 'meridian-freight',
    label: 'Meridian Freight & Ports (USD · 2 Loans · 3 Covenants)',
    entityName: 'Meridian Freight & Ports Corp.',
    currency: 'USD',
    scale: 'units',
    signConvention: 'separate_dr_cr',
    framework: 'IFRS_ISA',
    industryProfile: 'logistics',
    fiscalPeriodEnd: '2025-12-31',
    records: [
      { accountCode: '1010', accountName: 'Cash & Cash Equivalents', debit: 2100000, credit: 0 },
      { accountCode: '1110', accountName: 'Trade Receivables', debit: 2600000, credit: 0 },
      { accountCode: '1510', accountName: 'Port Cranes & Vessels (PPE)', debit: 9500000, credit: 0 },
      { accountCode: '1590', accountName: 'Accumulated Depreciation', debit: 0, credit: 2500000 },
      { accountCode: '2010', accountName: 'Trade Payables', debit: 0, credit: 1500000 },
      { accountCode: '2510-A', accountName: 'Term Loan Facility A (Non-Current)', debit: 0, credit: 3000000 },
      { accountCode: '2520-B', accountName: 'Equipment Term Loan B (Non-Current)', debit: 0, credit: 2000000 },
      { accountCode: '3010', accountName: 'Share Capital', debit: 0, credit: 2000000 },
      { accountCode: '3110', accountName: 'Retained Earnings', debit: 0, credit: 1760000 },
      { accountCode: '4010', accountName: 'Freight & Port Revenue', debit: 0, credit: 12000000 },
      { accountCode: '5010', accountName: 'Cost of Sales — Maritime Fuel', debit: 7200000, credit: 0 },
      { accountCode: '6010', accountName: 'Operating Expenses', debit: 2100000, credit: 0 },
      { accountCode: '6250', accountName: 'Depreciation Expense', debit: 500000, credit: 0 },
      { accountCode: '7010', accountName: 'Interest Expense', debit: 400000, credit: 0 },
      { accountCode: '8010', accountName: 'Income Tax Expense', debit: 360000, credit: 0 },
    ],
    ajes: [
      {
        id: 'MFP-01',
        title: 'Reclassify Port Authority Restricted Cash Deposit',
        status: 'unadjusted_sud',
        isClassificationOnly: true,
        standardTopic: 'restricted_cash_classification',
        lines: [
          { accountCode: '1790', accountName: 'Non-Current Restricted Cash', statementLine: 'restricted_cash_non_current', debit: 400000, credit: 0 },
          { accountCode: '1010', accountName: 'Cash & Cash Equivalents', statementLine: 'cash_equivalents', debit: 0, credit: 400000 },
        ],
      },
    ],
    covenants: [
      {
        id: 'cov-a-cash',
        name: 'Facility A Min Unrestricted Cash',
        lender: 'Nordic Maritime Bank',
        metric: 'min_unrestricted_cash',
        operator: '>=',
        threshold: 1800000,
        linkedLoanAccountCode: '2510-A',
        waiverTiming: 'none',
      },
      {
        id: 'cov-a-ic',
        name: 'Facility A Interest Coverage',
        lender: 'Nordic Maritime Bank',
        metric: 'interest_cover',
        operator: '>=',
        threshold: 3.5,
        linkedLoanAccountCode: '2510-A',
        waiverTiming: 'none',
      },
      {
        id: 'cov-b-lev',
        name: 'Facility B Max Debt/Equity',
        lender: 'Atlantic Equipment Finance',
        metric: 'leverage',
        operator: '<=',
        threshold: 1.5,
        linkedLoanAccountCode: '2520-B',
        waiverTiming: 'none',
      },
    ],
  },
  {
    id: 'kestrel-eur',
    label: 'Kestrel Precision Manufacturing (EUR · IAS 2 NRV)',
    entityName: 'Kestrel Precision Manufacturing GmbH',
    currency: 'EUR',
    scale: 'units',
    signConvention: 'separate_dr_cr',
    framework: 'IFRS_ISA',
    industryProfile: 'manufacturing',
    fiscalPeriodEnd: '2025-12-31',
    records: [
      { accountCode: '1200', accountName: 'Kasse und Bank (Cash)', debit: 800000, credit: 0 },
      { accountCode: '1400', accountName: 'Forderungen aus Lieferungen (Trade Receivables)', debit: 1400000, credit: 0 },
      { accountCode: '1600', accountName: 'Vorräte (Inventory)', debit: 3200000, credit: 0 },
      { accountCode: '0200', accountName: 'Sachanlagen (PPE)', debit: 5500000, credit: 0 },
      { accountCode: '0290', accountName: 'Kumulierte Abschreibungen (Accumulated Depreciation)', debit: 0, credit: 1500000 },
      { accountCode: '3300', accountName: 'Verbindlichkeiten aus Lieferungen (Trade Payables)', debit: 0, credit: 1300000 },
      { accountCode: '3500', accountName: 'Accrued Liabilities', debit: 0, credit: 440000 },
      { accountCode: '3150', accountName: 'Langfristige Darlehen (Long-Term Debt)', debit: 0, credit: 2400000 },
      { accountCode: '2900', accountName: 'Gezeichnetes Kapital (Share Capital)', debit: 0, credit: 2000000 },
      { accountCode: '2970', accountName: 'Gewinnvortrag (Retained Earnings)', debit: 0, credit: 2600000 },
      { accountCode: '4000', accountName: 'Umsatzerlöse (Revenue)', debit: 0, credit: 9000000 },
      { accountCode: '5000', accountName: 'Materialaufwand (COGS)', debit: 6000000, credit: 0 },
      { accountCode: '6000', accountName: 'Betriebsaufwand (Operating Expenses)', debit: 1600000, credit: 0 },
      { accountCode: '6220', accountName: 'Abschreibungen (Depreciation Expense)', debit: 400000, credit: 0 },
      { accountCode: '7300', accountName: 'Zinsaufwand (Interest Expense)', debit: 120000, credit: 0 },
      { accountCode: '7600', accountName: 'Ertragsteuern (Income Tax Expense)', debit: 220000, credit: 0 },
    ],
    ajes: [
      {
        id: 'KPM-01',
        title: 'IAS 2 Inventory NRV Write-Down',
        status: 'unadjusted_sud',
        standardTopic: 'inventory_nrv',
        lines: [
          { accountCode: '5000', accountName: 'Materialaufwand (COGS)', statementLine: 'cogs', debit: 350000, credit: 0 },
          { accountCode: '1600', accountName: 'Vorräte (Inventory)', statementLine: 'inventory', debit: 0, credit: 350000 },
        ],
      },
    ],
    covenants: [],
  },
  {
    id: 'alpine-clean',
    label: 'Alpine Advisory Ltd (USD · Debt-Free · No Covenants)',
    entityName: 'Alpine Advisory Ltd',
    currency: 'USD',
    scale: 'units',
    signConvention: 'separate_dr_cr',
    framework: 'IFRS_ISA',
    industryProfile: 'professional_services',
    fiscalPeriodEnd: '2025-12-31',
    records: [
      { accountCode: '1001', accountName: 'Cash & Bank Operating', debit: 450000, credit: 0 },
      { accountCode: '1101', accountName: 'Trade Receivables', debit: 220000, credit: 0 },
      { accountCode: '1501', accountName: 'Property Plant & Equipment', debit: 180000, credit: 0 },
      { accountCode: '1509', accountName: 'Accumulated Depreciation', debit: 0, credit: 60000 },
      { accountCode: '2001', accountName: 'Trade Payables', debit: 0, credit: 95000 },
      { accountCode: '2101', accountName: 'Accrued Liabilities', debit: 0, credit: 45000 },
      { accountCode: '3001', accountName: 'Share Capital', debit: 0, credit: 200000 },
      { accountCode: '3101', accountName: 'Retained Earnings', debit: 0, credit: 162000 },
      { accountCode: '4001', accountName: 'Advisory Service Revenue', debit: 0, credit: 1000000 },
      { accountCode: '5001', accountName: 'Cost of Services', debit: 310000, credit: 0 },
      { accountCode: '6001', accountName: 'Operating Expenses — Salaries', debit: 290000, credit: 0 },
      { accountCode: '6201', accountName: 'Depreciation Expense', debit: 40000, credit: 0 },
      { accountCode: '8001', accountName: 'Income Tax Expense', debit: 72000, credit: 0 },
    ],
    ajes: [],
    covenants: [],
  },
];

function convertWorkspaceFindingsToUniversalAjes(findings: AuditFinding[]): UniversalAje[] {
  return findings
    .filter((f) => f.adjustmentLines && f.adjustmentLines.length >= 2)
    .map((f, idx) => ({
      id: f.id || `ADJ-${String(idx + 1).padStart(2, '0')}`,
      title: f.title,
      status: f.status === 'Adjusted' || f.status === 'Adjusted / Resolved' ? 'booked' : 'unadjusted_sud',
      isClassificationOnly: f.fixCategory === 'Reclassification',
      rationale: f.proposedAdjustment || f.rootCause || f.title,
      lines: (f.adjustmentLines || []).map((l) => ({
        accountCode: l.accountCode,
        accountName: l.accountName,
        statementLine: mapSingleAccount(l.accountCode, l.accountName).statementLine,
        debit: l.debit,
        credit: l.credit,
      })),
    }));
}

export const UnifiedPrecisionWorkbench: React.FC<UnifiedPrecisionWorkbenchProps> = ({
  entityName: propEntityName,
  reportingPeriodEnd: propPeriodEnd,
  currency: propCurrency = 'USD',
  trialBalance = [],
  findings = [],
}) => {
  const hasWorkspaceTb = trialBalance.length > 0;
  const [selectedPresetId, setSelectedPresetId] = useState<string>(SYNTHETIC_PRESETS[0].id);
  const activePreset = SYNTHETIC_PRESETS.find((p) => p.id === selectedPresetId) ?? SYNTHETIC_PRESETS[0];

  const [uploadedRecords, setUploadedRecords] = useState<RawTrialBalanceRecord[] | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | undefined>(undefined);
  const [entityName, setEntityName] = useState<string>(propEntityName || activePreset.entityName);
  const [fiscalPeriodEnd, setFiscalPeriodEnd] = useState<string>(propPeriodEnd || activePreset.fiscalPeriodEnd);
  const [currency, setCurrency] = useState<string>(hasWorkspaceTb ? propCurrency : activePreset.currency);
  const [scale, setScale] = useState<ScaleUnit>('units');
  const [signConvention, setSignConvention] = useState<SignConvention>('separate_dr_cr');
  const [framework, setFramework] = useState<UniversalFrameworkId>('IFRS_ISA');
  const [industryProfile, setIndustryProfile] = useState<IndustryProfileId>(activePreset.industryProfile);
  const [specializedSector, setSpecializedSector] = useState<SpecializedSectorType>('standard');
  const [materialityBenchmark, setMaterialityBenchmark] = useState<MaterialityBenchmarkType>('pbt');
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const [manualOverrides, setManualOverrides] = useState<Record<string, StatementLineId>>({});
  const [covenants, setCovenants] = useState<UniversalCovenantDef[]>(hasWorkspaceTb ? [] : activePreset.covenants);
  const [auditTrail, setAuditTrail] = useState<AuditTrailEntry[]>([
    { timestamp: new Date().toISOString(), actor: 'Analyst', action: 'INIT', detail: 'Universal Decimal.js workbench initialized.' },
  ]);
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const dict = getDictionary(locale);

  const logEvent = (action: string, detail: string) => {
    setAuditTrail((prev) => [{ timestamp: new Date().toISOString(), actor: 'Analyst', action, detail }, ...prev].slice(0, 50));
  };

  const applyPreset = (presetId: string) => {
    const p = SYNTHETIC_PRESETS.find((item) => item.id === presetId);
    if (!p) return;
    setSelectedPresetId(p.id);
    setUploadedRecords(null);
    setUploadedFileName(undefined);
    setEntityName(p.entityName);
    setFiscalPeriodEnd(p.fiscalPeriodEnd);
    setCurrency(p.currency);
    setScale(p.scale);
    setSignConvention(p.signConvention);
    setFramework(p.framework);
    setIndustryProfile(p.industryProfile);
    setCovenants(p.covenants);
    setManualOverrides({});
    logEvent('LOAD_PRESET', `Loaded synthetic dataset: ${p.entityName}`);
  };

  const [failedPdfFile, setFailedPdfFile] = useState<File | null>(null);
  const [retryingPdf, setRetryingPdf] = useState(false);

  const ingestFile = async (file: File) => {
    setExportError(null);
    setFailedPdfFile(null);
    try {
      const wsFile = await parseUploadedFile(file, 'Trial Balance');
      const parsed: RawTrialBalanceRecord[] = wsFile.rows.map((r, i) => ({
        rowNumber: i + 2,
        accountCode: String(r['Account Code'] ?? r[wsFile.headers[0]] ?? `ROW-${i + 1}`),
        accountName: String(r['Account Name'] ?? r[wsFile.headers[1]] ?? r[wsFile.headers[0]] ?? ''),
        debit: r['Debit'] !== undefined && r['Debit'] !== null ? Number(r['Debit']) : undefined,
        credit: r['Credit'] !== undefined && r['Credit'] !== null ? Number(r['Credit']) : undefined,
        priorBalance:
          r['Prior Balance'] !== undefined && r['Prior Balance'] !== null
            ? Number(r['Prior Balance'])
            : undefined,
      }));
      setUploadedRecords(parsed);
      setUploadedFileName(file.name);
      const extractedEntity = wsFile.structuredPdfData?.engagement_metadata?.client_name;
      setEntityName(extractedEntity || file.name.replace(/\.[^.]+$/, ''));
      if (wsFile.structuredPdfData?.engagement_metadata?.currency) {
        setCurrency(wsFile.structuredPdfData.engagement_metadata.currency);
      }
      if (wsFile.structuredPdfData?.engagement_metadata?.period_end) {
        setFiscalPeriodEnd(wsFile.structuredPdfData.engagement_metadata.period_end);
      }
      setScale('units');
      setSignConvention('separate_dr_cr');
      setCovenants([]); // Never carry over another company's covenants!
      logEvent(
        'UPLOAD_TB',
        `Ingested ${parsed.length} rows from ${file.name} (${wsFile.extractionEngine || wsFile.sheetOrSourceLabel})`
      );
    } catch (err) {
      if (err instanceof PdfMultimodalExtractionError) {
        setFailedPdfFile(file);
      }
      setExportError(err instanceof Error ? err.message : 'Unable to parse uploaded file.');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await ingestFile(file);
    } finally {
      e.target.value = '';
    }
  };

  const handleRetryPdf = async () => {
    if (!failedPdfFile || retryingPdf) return;
    setRetryingPdf(true);
    try {
      await ingestFile(failedPdfFile);
    } finally {
      setRetryingPdf(false);
    }
  };

  const rawRecords: RawTrialBalanceRecord[] = useMemo(() => {
    if (uploadedRecords) return uploadedRecords;
    if (hasWorkspaceTb) {
      return trialBalance.map((r) => ({
        accountCode: r.accountCode,
        accountName: r.accountName,
        debit: r.debit,
        credit: r.credit,
        priorBalance: r.priorYearNet || undefined,
      }));
    }
    return activePreset.records;
  }, [uploadedRecords, hasWorkspaceTb, trialBalance, activePreset]);

  const activeAjes: UniversalAje[] = useMemo(() => {
    if (uploadedRecords) return [];
    if (hasWorkspaceTb) return convertWorkspaceFindingsToUniversalAjes(findings);
    return activePreset.ajes;
  }, [uploadedRecords, hasWorkspaceTb, findings, activePreset]);

  const ingested = useMemo(
    () =>
      ingestAndValidateTrialBalance({
        records: rawRecords,
        signConvention,
        scale,
        baseCurrency: currency,
        manualOverrides,
      }),
    [rawRecords, signConvention, scale, currency, manualOverrides]
  );

  const output = useMemo(
    () =>
      runUniversalEngine({
        mappedTB: ingested.accounts,
        ajes: activeAjes,
        config: {
          entityName,
          uploadedFileName,
          fiscalPeriodEnd,
          fiscalPeriodType: fiscalPeriodEnd.endsWith('-12-31') ? 'annual_calendar' : 'annual_non_calendar',
          currency,
          scale,
          framework,
          industryProfile,
          specializedSector,
          materialityConfig: { benchmark: materialityBenchmark },
          covenants,
          hasUnmappedBlockers: !ingested.canProceedToFinalRatios,
          auditTrail,
        },
      }),
    [
      ingested,
      activeAjes,
      entityName,
      uploadedFileName,
      fiscalPeriodEnd,
      currency,
      scale,
      framework,
      industryProfile,
      specializedSector,
      materialityBenchmark,
      covenants,
      auditTrail,
    ]
  );

  const addBlankCovenant = () => {
    const ncLoans = ingested.accounts.filter((a) => a.statementLine === 'non_current_borrowings');
    const newCov: UniversalCovenantDef = {
      id: `cov-${Date.now()}`,
      name: 'New Financial Covenant',
      metric: 'interest_cover',
      operator: '>=',
      threshold: 3.0,
      linkedLoanAccountCode: ncLoans[0]?.accountCode,
      waiverTiming: 'none',
    };
    setCovenants((prev) => [...prev, newCov]);
    logEvent('ADD_COVENANT', 'Added user-defined covenant.');
  };

  const buildReportPayload = (): UnifiedReportPayload => {
    const full = output.bases.fullyAdjustedProForma;
    return {
      reportType: 'Universal Audit & Financial Health',
      title: `${output.entityName} — Universal Multi-Basis Report (${output.fiscalPeriodSlug})`,
      organization: output.entityName,
      uploadedFileName,
      reportingPeriod: output.fiscalPeriodSlug,
      reportingBasis: '4 Independent Bases (As Submitted, Post-Booked, Fully Adjusted, Audit-Risk)',
      frameworkApplied: output.frameworkLabel,
      currency: output.currency,
      generatedDate: new Date().toISOString().slice(0, 10),
      reviewStatus: 'Draft — Unreviewed',
      executiveSummary: `${output.entityName} (${output.fiscalPeriodDisplay}) evaluated under ${output.frameworkLabel}. Indicative opinion: ${output.opinion.opinionType}. ${output.standingDisclaimer}`,
      purpose: 'Deterministic single-engine financial health, covenant, and statutory audit report.',
      methodology: '100% Decimal.js browser-local calculation with zero hardcoded client assumptions.',
      keyMetrics: [
        { label: 'Framework Applied', value: output.frameworkLabel },
        { label: 'Draft PBT', value: formatMoney(output.bases.asSubmitted.pbt, output.currency) },
        { label: 'Fully Adjusted PBT', value: formatMoney(full.pbt, output.currency) },
        { label: `Overall Materiality (${output.materiality.citation})`, value: formatMoney(output.materiality.overallMateriality, output.currency) },
        { label: 'Reconciliation Gate', value: output.reconciliationGate.passed ? 'PASS' : 'FAIL (BLOCKED)' },
      ],
      tables: [
        {
          title: 'Four-Basis Financial Summary',
          headers: ['Metric', 'As Submitted', 'Post-Booked', 'Fully Adjusted', 'Audit-Risk'],
          rows: [
            ['Revenue', output.bases.asSubmitted.revenue, output.bases.postBooked.revenue, full.revenue, output.bases.auditRiskProForma.revenue],
            ['Profit Before Tax', output.bases.asSubmitted.pbt, output.bases.postBooked.pbt, full.pbt, output.bases.auditRiskProForma.pbt],
            ['Total Assets', output.bases.asSubmitted.totalAssets, output.bases.postBooked.totalAssets, full.totalAssets, output.bases.auditRiskProForma.totalAssets],
            ['Current Liabilities', output.bases.asSubmitted.currentLiabilities, output.bases.postBooked.currentLiabilities, full.currentLiabilities, output.bases.auditRiskProForma.currentLiabilities],
            ['Closing Equity', output.bases.asSubmitted.closingEquity, output.bases.postBooked.closingEquity, full.closingEquity, output.bases.auditRiskProForma.closingEquity],
          ],
        },
      ],
      assumptions: [
        `Accounting & Auditing Standards: ${output.frameworkLabel}`,
        `Currency & Scale: ${output.currency} (${output.scale})`,
        `Industry Profile: ${output.industryProfile.label} (Sector: ${output.specializedSector})`,
        output.standingDisclaimer,
      ],
      sourceReferences: [output.materiality.citation, output.sud.citation, output.opinion.citations.opinion, output.opinion.citations.goingConcern],
      reconciliationGate: output.reconciliationGate,
      auditTrail,
    };
  };

  const handleExport = (type: 'pdf' | 'xlsx' | 'audit-trail') => {
    setExportError(null);
    try {
      if (type === 'audit-trail') {
        exportAuditTrailJSON({
          companyName: output.entityName,
          reportingPeriod: output.fiscalPeriodSlug,
          framework: output.frameworkLabel,
          auditTrail,
        });
        return;
      }
      const payload = buildReportPayload();
      if (type === 'pdf') exportReportToPDF(payload);
      else exportReportToExcel(payload);
      logEvent('EXPORT', `Exported ${type.toUpperCase()} for ${output.entityName}`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveLocal = async () => {
    await saveProjectLocally({
      id: `proj-${output.entityName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      entityName: output.entityName,
      fiscalPeriod: output.fiscalPeriodSlug,
      updatedAt: new Date().toISOString(),
      payloadJson: JSON.stringify({ entityName, fiscalPeriodEnd, currency, scale, framework, covenants, rawRecords }),
    });
    setVaultNotice('Saved locally inside browser IndexedDB (never leaves this device).');
    logEvent('SAVE_LOCAL', `Saved ${output.entityName} to IndexedDB.`);
  };

  const handleClearLocal = async () => {
    await clearAllLocalData();
    setVaultNotice('All browser-local IndexedDB & mapping data cleared.');
    logEvent('CLEAR_LOCAL', 'Cleared all browser-local storage.');
  };

  const basesList = [
    output.bases.asSubmitted,
    output.bases.postBooked,
    output.bases.fullyAdjustedProForma,
    output.bases.auditRiskProForma,
  ];
  const full = output.bases.fullyAdjustedProForma;

  const activeDir = SUPPORTED_LOCALES.find((l) => l.code === locale)?.dir ?? 'ltr';

  return (
    <div dir={activeDir} className="space-y-6">
      {/* Top Control Deck */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <Scale className="h-4 w-4" /> Universal Multi-Framework Audit &amp; Financial Engine
              <span
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold ${
                  output.reconciliationGate.passed
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                }`}
              >
                {output.reconciliationGate.passed ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                {dict.reconciliationGate}: {output.reconciliationGate.passed ? 'PASS' : 'FAIL'}
              </span>
            </div>
            <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
              {output.entityName} &middot; {output.fiscalPeriodSlug} ({output.currency})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{dict.disclaimer}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100">
              <Upload className="h-3.5 w-3.5" /> Upload Trial Balance (PDF/Excel/CSV)
              <input type="file" accept=".pdf,.xls,.xlsx,.xlsm,.xlsb,.ods,.csv,.tsv,.txt,.docx,.doc,.png,.jpg,.jpeg" onChange={handleFileUpload} className="sr-only" />
            </label>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-800 px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" /> Export PDF
            </button>
            <button
              type="button"
              onClick={() => handleExport('xlsx')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
            </button>
            <button
              type="button"
              onClick={() => handleExport('audit-trail')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Audit Trail JSON
            </button>
          </div>
        </div>

        {exportError && (
          <div
            role="alert"
            data-testid="pdf-extraction-error-banner"
            className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <span>{exportError}</span>
            {failedPdfFile && (
              <button
                type="button"
                data-testid="retry-pdf-extraction-btn"
                disabled={retryingPdf}
                onClick={() => void handleRetryPdf()}
                className="h-7 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md bg-rose-700 hover:bg-rose-800 text-white shrink-0 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${retryingPdf ? 'animate-spin' : ''}`} />
                <span>{retryingPdf ? 'Retrying...' : 'Retry Extraction'}</span>
              </button>
            )}
          </div>
        )}

        {output.specializedSectorBanner && (
          <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
            {output.specializedSectorBanner}
          </div>
        )}

        {/* Universal Configuration Controls */}
        <div className="mt-4 grid gap-3 border-t border-slate-200 dark:border-slate-800 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          {!hasWorkspaceTb && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Synthetic Demo Dataset
              </label>
              <select
                value={selectedPresetId}
                onChange={(e) => applyPreset(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
              >
                {SYNTHETIC_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Accounting &amp; Auditing Framework
            </label>
            <select
              value={framework}
              onChange={(e) => {
                setFramework(e.target.value as UniversalFrameworkId);
                logEvent('CHANGE_FRAMEWORK', `Switched framework to ${e.target.value}`);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
            >
              {UNIVERSAL_FRAMEWORKS.map((fw) => (
                <option key={fw.id} value={fw.id}>
                  {fw.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Industry Benchmark &amp; Sector
            </label>
            <div className="mt-1 flex gap-1.5">
              <select
                aria-label="Industry Profile"
                value={industryProfile}
                onChange={(e) => setIndustryProfile(e.target.value as IndustryProfileId)}
                className="w-2/3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs"
              >
                {Object.values(INDUSTRY_BENCHMARK_PROFILES).map((ind) => (
                  <option key={ind.id} value={ind.id}>
                    {ind.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Sector Scope"
                value={specializedSector}
                onChange={(e) => setSpecializedSector(e.target.value as SpecializedSectorType)}
                className="w-1/3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 py-1.5 text-xs"
              >
                <option value="standard">Standard</option>
                <option value="bank">Bank</option>
                <option value="insurer">Insurer</option>
                <option value="investment_fund">Fund</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Currency / Scale / Sign Convention
            </label>
            <div className="mt-1 flex gap-1.5">
              <select
                aria-label="Reporting Currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-1/3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 py-1.5 text-xs"
              >
                {ISO_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
              <select
                aria-label="Numeric Scale"
                value={scale}
                onChange={(e) => setScale(e.target.value as ScaleUnit)}
                className="w-1/3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 py-1.5 text-xs"
              >
                <option value="units">Units</option>
                <option value="thousands">000s</option>
                <option value="millions">Millions</option>
              </select>
              <select
                aria-label="Sign Convention"
                value={signConvention}
                onChange={(e) => setSignConvention(e.target.value as SignConvention)}
                className="w-1/3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 py-1.5 text-xs"
              >
                <option value="separate_dr_cr">Dr/Cr</option>
                <option value="debit_positive">Dr+</option>
                <option value="credit_positive">Cr+</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              <Globe className="mr-1 inline h-3 w-3" /> Language &amp; Layout (RTL)
            </label>
            <select
              aria-label="Language"
              value={locale}
              onChange={(e) => setLocale(e.target.value as SupportedLocale)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
            >
              {SUPPORTED_LOCALES.map((loc) => (
                <option key={loc.code} value={loc.code}>
                  {loc.label} ({loc.dir.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Materiality Benchmark ({output.materiality.citation})
            </label>
            <select
              value={materialityBenchmark}
              onChange={(e) => setMaterialityBenchmark(e.target.value as MaterialityBenchmarkType)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
            >
              <option value="pbt">Profit Before Tax (5%)</option>
              <option value="revenue">Revenue (1%)</option>
              <option value="total_assets">Total Assets (1%)</option>
              <option value="equity">Total Equity (2%)</option>
              <option value="gross_profit">Gross Profit (2%)</option>
              <option value="expenses">Total Expenses (1%)</option>
            </select>
          </div>

          <div className="flex items-end gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={handleSaveLocal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100"
            >
              <Database className="h-3.5 w-3.5" /> Save to Browser Vault
            </button>
            <button
              type="button"
              onClick={handleClearLocal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" /> {dict.clearLocalData}
            </button>
            {vaultNotice && <span className="text-[11px] text-emerald-700 dark:text-emerald-400">{vaultNotice}</span>}
          </div>
        </div>
      </div>

      {/* Unmapped Accounts Queue (Part 1.4) */}
      {ingested.unmappedAccounts.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <div className="text-xs font-bold text-amber-900">
            Unmapped Accounts Queue ({ingested.unmappedAccounts.length}) — Assign statement lines to unlock final export:
          </div>
          <div className="mt-3 space-y-2">
            {ingested.unmappedAccounts.map((acc) => (
              <div key={acc.accountCode} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2 text-xs">
                <span className="font-mono font-semibold text-slate-800">
                  {acc.accountCode} — {acc.accountName}
                </span>
                <select
                  value={manualOverrides[acc.accountCode] || 'unmapped'}
                  onChange={(e) =>
                    setManualOverrides((prev) => ({ ...prev, [acc.accountCode]: e.target.value as StatementLineId }))
                  }
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  {STATEMENT_LINE_CATALOG.map((sl) => (
                    <option key={sl.id} value={sl.id}>
                      {sl.section}: {sl.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4-Basis Side-by-Side Matrix */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs overflow-x-auto">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Four Independent Reporting Bases (Zero Cross-Basis Leakage)
          </h3>
          <span className="text-xs text-slate-500">
            Materiality: OM {formatMoney(output.materiality.overallMateriality, output.currency)} &middot; PM{' '}
            {formatMoney(output.materiality.performanceMateriality, output.currency)}
          </span>
        </div>
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              <th className="px-3 py-2 font-semibold">Line Item</th>
              {basesList.map((b) => (
                <th key={b.basisId} className="px-3 py-2 text-right font-semibold">
                  {b.basisLabel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {[
              { label: 'Revenue', fn: (b: typeof full) => formatMoney(b.revenue, output.currency) },
              { label: 'Gross Profit', fn: (b: typeof full) => formatMoney(b.grossProfit, output.currency) },
              { label: 'Operating Profit (EBIT)', fn: (b: typeof full) => formatMoney(b.operatingProfit, output.currency) },
              { label: 'Profit Before Tax (PBT)', fn: (b: typeof full) => formatMoney(b.pbt, output.currency) },
              { label: 'Net Profit (Pre-Tax-Effect)', fn: (b: typeof full) => formatMoney(b.netProfit, output.currency) },
              { label: 'Effective Tax Rate', fn: (b: typeof full) => b.dualTax.effectiveTaxRateFormatted },
              { label: 'Unrestricted Cash', fn: (b: typeof full) => formatMoney(b.unrestrictedCash, output.currency) },
              { label: 'Current Assets', fn: (b: typeof full) => formatMoney(b.currentAssets, output.currency) },
              { label: 'Current Liabilities', fn: (b: typeof full) => formatMoney(b.currentLiabilities, output.currency) },
              { label: 'Debt Reclassified to Current', fn: (b: typeof full) => formatMoney(b.debtReclassifiedToCurrent, output.currency) },
              { label: 'Working Capital', fn: (b: typeof full) => formatMoney(b.workingCapital, output.currency) },
              { label: 'Total Assets', fn: (b: typeof full) => formatMoney(b.totalAssets, output.currency) },
              { label: 'Closing Equity', fn: (b: typeof full) => formatMoney(b.closingEquity, output.currency) },
            ].map((row) => (
              <tr key={row.label} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">{row.label}</td>
                {basesList.map((b) => (
                  <td key={b.basisId} className="px-3 py-2 text-right font-mono text-slate-900 dark:text-slate-100">
                    {row.fn(b)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 0..N Universal Covenants Builder & Per-Basis Status (Part 3) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Sliders className="h-4 w-4 text-emerald-600" /> Loan Covenants ({covenants.length})
            </h3>
            <p className="text-xs text-slate-500">
              {covenants.length === 0 ? dict.noCovenants : full.covenantNotice}
            </p>
          </div>
          <button
            type="button"
            onClick={addBlankCovenant}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" /> Add Covenant
          </button>
        </div>

        {covenants.length > 0 && (
          <div className="mt-4 space-y-2.5">
            {covenants.map((cov, idx) => {
              const evalFull = full.covenants.find((c) => c.id === cov.id);
              return (
                <div
                  key={cov.id}
                  className="grid gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 text-xs sm:grid-cols-6 items-center"
                >
                  <input
                    value={cov.name}
                    onChange={(e) =>
                      setCovenants((prev) => prev.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c)))
                    }
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                  />
                  <select
                    value={cov.metric}
                    onChange={(e) =>
                      setCovenants((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, metric: e.target.value as CovenantMetricType } : c))
                      )
                    }
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value="interest_cover">Interest Cover</option>
                    <option value="min_unrestricted_cash">Min Cash</option>
                    <option value="leverage">Debt / Equity</option>
                    <option value="current_ratio">Current Ratio</option>
                    <option value="net_debt_ebitda">Net Debt / EBITDA</option>
                    <option value="dscr">DSCR</option>
                    <option value="gearing">Gearing %</option>
                    <option value="min_equity">Min Equity</option>
                  </select>
                  <div className="flex gap-1">
                    <select
                      value={cov.operator}
                      onChange={(e) =>
                        setCovenants((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, operator: e.target.value as '>=' | '<=' } : c))
                        )
                      }
                      className="w-14 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 py-1 text-xs"
                    >
                      <option value=">=">&gt;=</option>
                      <option value="<=">&lt;=</option>
                    </select>
                    <input
                      type="number"
                      step="any"
                      value={cov.threshold}
                      onChange={(e) =>
                        setCovenants((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, threshold: Number(e.target.value) || 0 } : c))
                        )
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-mono"
                    />
                  </div>
                  <select
                    value={cov.waiverTiming || 'none'}
                    onChange={(e) =>
                      setCovenants((prev) =>
                        prev.map((c, i) =>
                          i === idx ? { ...c, waiverTiming: e.target.value as UniversalCovenantDef['waiverTiming'] } : c
                        )
                      )
                    }
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value="none">No Waiver</option>
                    <option value="before_period_end">Waiver Before YE</option>
                    <option value="after_period_end_before_issuance">Post-YE Waiver</option>
                  </select>
                  <div className="font-mono text-right">
                    <span className="mr-2">{evalFull?.actualFormatted ?? 'n/m'}</span>
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        evalFull?.status === 'BREACH'
                          ? 'bg-rose-100 text-rose-800'
                          : evalFull?.status === 'PASS'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {evalFull?.status ?? 'N/A'}
                    </span>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      aria-label={`Remove covenant ${cov.name}`}
                      onClick={() => setCovenants((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded p-1 text-rose-600 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Ratios & Indicative Opinion Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Guarded Ratios ({output.industryProfile.label})
          </h3>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {full.ratios.map((r) => (
              <div key={r.id} className="flex items-center justify-between py-2">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">{r.name}</div>
                  <div className="text-[11px] text-slate-500">{r.formulaNote}</div>
                </div>
                <div className="text-right font-mono font-bold text-slate-900 dark:text-white">
                  {r.formatted}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
              {output.opinion.indicativeLabel}
            </div>
            <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
              {output.opinion.opinionType} ({output.opinion.citations.opinion})
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{output.opinion.basisSummary}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 text-xs">
            <div className="font-bold text-slate-900 dark:text-white">
              Going Concern ({output.opinion.citations.goingConcern}) — Look-Forward: {output.opinion.goingConcernLookForward}
            </div>
            {output.opinion.goingConcernIndicators.length === 0 ? (
              <p className="mt-1 text-emerald-700 dark:text-emerald-400">
                No quantitative going-concern triggers detected on Audit-Risk basis.
              </p>
            ) : (
              <ul className="mt-1 list-disc pl-4 space-y-1 text-amber-800 dark:text-amber-300">
                {output.opinion.goingConcernIndicators.map((ind, i) => (
                  <li key={i}>{ind}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-xs">
            <div className="font-bold text-slate-900 dark:text-white">
              Runtime Reconciliation Gate ({output.reconciliationGate.checks.filter((c) => c.passed).length}/
              {output.reconciliationGate.checks.length} PASS)
            </div>
            <ul className="mt-2 space-y-1">
              {output.reconciliationGate.checks.map((chk) => (
                <li key={chk.id} className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-700 dark:text-slate-300">{chk.label}</span>
                  <span className={chk.passed ? 'font-bold text-emerald-700' : 'font-bold text-rose-700'}>
                    {chk.passed ? 'PASS' : 'FAIL'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
