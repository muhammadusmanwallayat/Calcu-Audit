import React, { useState, useMemo } from 'react';
import {
  Download,
  Copy,
  BookmarkPlus,
  AlertTriangle,
  SlidersHorizontal,
  RotateCcw,
  TrendingUp,
  TrendingDown,
  Sparkles,
  CheckCircle2,
  ShieldAlert,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  analyzeFinancialDataset,
  runScenarioModel,
  runMultiScenarioComparison,
  generateExecutiveInsights,
  runDualColumnAuditAnalysis,
  SAMPLE_FINANCIAL_DATASET,
  BASE_SCENARIO_LEVERS,
  BULL_SCENARIO_LEVERS,
  BEAR_SCENARIO_LEVERS,
  type FinancialDatasetInput,
  type ScenarioLevers,
  type ComputedRatio,
  type StructuredAjeItem,
  type DualColumnAuditAnalysis,
} from '../engines/financialAnalysis';
import { calculateISA320Materiality, isFindingAdjusted } from '../engines/audit';
import { formatMoney, formatNumber, ISO_CURRENCIES } from '../engines/currency';
import {
  exportReportToPDF,
  exportReportToExcel,
  exportTableToCSV,
  copyTextToClipboard,
  type UnifiedReportPayload,
} from '../engines/exportEngine';
import { validateBeforeExport } from '../engines/exportSanityGate';
import { mapParsedFileToFinancialDataset, type ParsedWorkspaceFile } from '../engines/fileParser';
import { FileDropzone } from '../components/FileDropzone';
import { useWorkspace } from '../context/WorkspaceContext';

type AnalysisTab = 'overview' | 'recommendations' | 'scenarios' | 'inputs';
type RatioFilter = 'All' | ComputedRatio['category'];
type BasisMode = 'unadjusted' | 'adjustedDraft' | 'unadjustedPlusSud' | 'fullyAdjusted';

const BALANCED_GROWTH_LEVERS: ScenarioLevers = {
  revenueChangePct: 8,
  priceChangePct: 2,
  cogsChangePct: -3,
  opexChangePct: -2,
  debtReductionAmount: 250000,
  dsoImprovementDays: 15,
};

export function FinancialAnalysisView() {
  const {
    financialDataset,
    setFinancialDataset,
    uploadedDatasets,
    registerParsedFile,
    activeParsedAuditPack,
    bindAuditPackToEngagement,
    loadDemoAuditData,
    findings,
    covenantBreaches,
    materiality,
    trialBalance,
    saveReport,
    notify,
  } = useWorkspace();

  const [activeTab, setActiveTab] = useState<AnalysisTab>('overview');
  const [ratioCategory, setRatioCategory] = useState<RatioFilter>('All');
  const [showUploader, setShowUploader] = useState(false);
  const [basisMode, setBasisMode] = useState<BasisMode>('fullyAdjusted');
  const [activePreset, setActivePreset] = useState<'custom' | 'base' | 'bull' | 'bear'>('custom');
  const [trajectoryMetric, setTrajectoryMetric] = useState<'netProfit' | 'revenue'>('netProfit');
  const [levers, setLevers] = useState<ScenarioLevers>(BALANCED_GROWTH_LEVERS);

  // Build authoritative multi-basis analysis: prefer activeParsedAuditPack, otherwise synthesize live from workspace findings & covenants
  // so Financial Health NEVER falsely claims "No Covenant Breaches" or "Unmodified" when open workspace findings/breaches exist.
  const dualCol: DualColumnAuditAnalysis | null = useMemo(() => {
    if (activeParsedAuditPack?.dualColumnAnalysis) {
      return activeParsedAuditPack.dualColumnAnalysis;
    }
    if (findings.length === 0 && covenantBreaches.length === 0) return null;

    const mat = calculateISA320Materiality(materiality);
    const synthesizedAjes: StructuredAjeItem[] = findings
      .filter((f) => f.financialImpact > 0 && f.fixCategory !== 'Disclosure & Covenant' && f.fixCategory !== 'Reclassification')
      .map((f, idx) => {
        const isRev = /revenue|ifrs 15|deferred|cutoff/i.test(`${f.title} ${f.standardRef || ''}`);
        const isCogs = !isRev && /inventory|ias 2|cogs|nrv|shrinkage/i.test(`${f.title} ${f.standardRef || ''}`);
        const amt = Math.abs(f.financialImpact);
        return {
          id: f.id || `AJE-${String(idx + 1).padStart(2, '0')}`,
          title: f.title,
          standardRef: f.standardRef || 'IFRS / ISA',
          status: isFindingAdjusted(f) ? 'Booked' : 'Unbooked',
          revenueImpact: isRev ? -amt : 0,
          cogsImpact: isCogs ? amt : 0,
          opexImpact: !isRev && !isCogs ? amt : 0,
          pbtImpact: -amt,
          cashImpact: /window-?dress|bank\s*charge/i.test(f.title) ? -amt : 0,
          unrecordedPayablesCashImpact: /unrecorded\s*liabilit|payables?\s*cutoff/i.test(f.title) ? amt : 0,
          glAccounts: f.affectedAccounts ?? [],
          rationale: f.rootCause,
          adjustmentLines: f.adjustmentLines,
        };
      });

    const hasRptBreach = covenantBreaches.some((c) => /related[- ]?party|ceo|officer/i.test(c.covenant));
    const hasCashBreach = covenantBreaches.some((c) => /cash/i.test(c.covenant));
    const hasIcBreach = covenantBreaches.some((c) => /interest\s*coverage|dscr/i.test(c.covenant));

    return runDualColumnAuditAnalysis({
      unadjustedDataset: financialDataset,
      ajes: synthesizedAjes,
      covenants:
        covenantBreaches.length > 0
          ? {
              relatedPartyProhibition: hasRptBreach || undefined,
              unauthorizedRelatedPartyDescription: hasRptBreach
                ? covenantBreaches.find((c) => /related[- ]?party|ceo|officer/i.test(c.covenant))?.covenant
                : undefined,
              minUnrestrictedCash: hasCashBreach ? Math.max(financialDataset.cashAndEquivalents + 1, 1) : undefined,
              minInterestCoverage: hasIcBreach ? 5.0 : undefined,
              longTermDebtSubjectToCovenant: financialDataset.longTermDebt || undefined,
            }
          : undefined,
      overallMateriality: mat.overallMateriality,
      performanceMateriality: mat.performanceMateriality,
    });
  }, [activeParsedAuditPack, findings, covenantBreaches, materiality, financialDataset]);

  const hasAjeBridge = Boolean(
    dualCol &&
      (dualCol.bookedAjes.length > 0 ||
        dualCol.unbookedAjes.length > 0 ||
        dualCol.covenantEvaluation.tests.length > 0)
  );

  // Active dataset respects Multi-Basis Switcher (Unadjusted | Adjusted Post-AJE | Unadjusted + SUD | Fully Adjusted)
  const effectiveDataset: FinancialDatasetInput = useMemo(() => {
    if (!hasAjeBridge || !dualCol) return financialDataset;
    if (basisMode === 'unadjusted') return dualCol.unadjusted;
    if (basisMode === 'adjustedDraft') return dualCol.bookedDraft;
    if (basisMode === 'unadjustedPlusSud') return dualCol.unadjustedPlusSud;
    return dualCol.fullyAdjusted;
  }, [hasAjeBridge, dualCol, basisMode, financialDataset]);

  const analysis = useMemo(() => analyzeFinancialDataset(effectiveDataset), [effectiveDataset]);
  const scenarioRows = useMemo(
    () => runScenarioModel(effectiveDataset, levers),
    [effectiveDataset, levers]
  );
  const multiScenario = useMemo(
    () => runMultiScenarioComparison(effectiveDataset, levers),
    [effectiveDataset, levers]
  );
  const executiveInsights = useMemo(
    () => generateExecutiveInsights(effectiveDataset, analysis, multiScenario, dualCol?.covenantEvaluation),
    [effectiveDataset, analysis, multiScenario, dualCol]
  );
  const statutoryInsights = useMemo(
    () => executiveInsights.filter((ins) => ins.scope === 'statutory-audit'),
    [executiveInsights]
  );
  const operationalInsights = useMemo(
    () => executiveInsights.filter((ins) => ins.scope !== 'statutory-audit'),
    [executiveInsights]
  );

  const cur = effectiveDataset.currency;

  const updateNum = (field: keyof FinancialDatasetInput, val: string) => {
    const parsed = val === '' ? 0 : Number(val);
    if (!isNaN(parsed)) {
      setFinancialDataset((prev) => ({
        ...prev,
        [field]: parsed,
        ...(field === 'topCustomerRevenueSharePct' ? { hasCustomerConcentrationData: parsed > 0 } : {}),
      }));
    }
  };

  const applyParsedFinancialFile = (parsed: ParsedWorkspaceFile, register = true) => {
    if (register) registerParsedFile(parsed);
    const bound = bindAuditPackToEngagement(parsed);
    if (bound.trialBalance.length >= 4) {
      setBasisMode('fullyAdjusted');
      setShowUploader(false);
      notify(
        'success',
        `Loaded "${parsed.fileName}" -> ${bound.client.name}: ${bound.trialBalance.length} GL accounts, ${bound.structuredAjes.length} AJE(s), Multi-Basis & Covenant engine active.`
      );
      return;
    }

    const { updated, mappedKeys } = mapParsedFileToFinancialDataset(parsed);
    setFinancialDataset(updated);
    setShowUploader(false);
    notify(
      mappedKeys.length > 0 ? 'success' : 'info',
      mappedKeys.length > 0
        ? `Loaded "${parsed.fileName}" - mapped ${mappedKeys.length} financial statement line(s) cleanly with zero demo leakage.`
        : `Attached "${parsed.fileName}" (${parsed.rows.length} rows). No standard P&L/BS labels matched automatically; refine figures in Edit Statement Data.`
    );
  };

  const applyPreset = (preset: 'base' | 'bull' | 'bear' | 'custom') => {
    setActivePreset(preset);
    if (preset === 'base') setLevers(BASE_SCENARIO_LEVERS);
    else if (preset === 'bull') setLevers(BULL_SCENARIO_LEVERS);
    else if (preset === 'bear') setLevers(BEAR_SCENARIO_LEVERS);
    else setLevers(BALANCED_GROWTH_LEVERS);
  };

  const basisLabel =
    hasAjeBridge && dualCol
      ? basisMode === 'fullyAdjusted'
        ? 'Fully Adjusted (All AJEs & IAS 1.74)'
        : basisMode === 'unadjustedPlusSud'
        ? 'Unadjusted + SUD (Audit Risk Basis)'
        : basisMode === 'adjustedDraft'
        ? 'Adjusted (Post-AJE / Booked)'
        : 'Unadjusted (As-Reported)'
      : 'Reported Figures';

  // Side-by-side Multi-Basis Comparison Rows (Unadjusted | Adjusted Post-AJE | Unadjusted + SUD | Fully Adjusted)
  const multiBasisComparisonRows = useMemo(() => {
    if (!dualCol) return [];
    const u = dualCol.unadjustedAnalysis;
    const b = dualCol.bookedDraftAnalysis;
    const s = dualCol.unadjustedPlusSudAnalysis;
    const f = dualCol.fullyAdjustedAnalysis;
    const pick = (a: typeof u, id: string) => a.ratios.find((r) => r.id === id)?.value ?? null;
    const fmtVal = (v: number | null, kind: 'money' | 'percent' | 'multiple' | 'days') =>
      v === null
        ? 'N/A'
        : kind === 'percent'
        ? `${formatNumber(v, 2)}%`
        : kind === 'multiple'
        ? `${formatNumber(v, 2)}x`
        : kind === 'days'
        ? `${formatNumber(v, 1)}d`
        : formatMoney(v, cur);

    const rows: {
      metric: string;
      glRange: string;
      kind: 'money' | 'percent' | 'multiple' | 'days';
      unadjusted: number | null;
      booked: number | null;
      sudRisk: number | null;
      fullyAdjusted: number | null;
    }[] = [
      { metric: 'Revenue', glRange: '4000-4999', kind: 'money', unadjusted: u.summary.revenue, booked: b.summary.revenue, sudRisk: s.summary.revenue, fullyAdjusted: f.summary.revenue },
      { metric: 'Gross Profit', glRange: 'Rev - COGS', kind: 'money', unadjusted: u.summary.grossProfit, booked: b.summary.grossProfit, sudRisk: s.summary.grossProfit, fullyAdjusted: f.summary.grossProfit },
      { metric: 'Gross Margin %', glRange: 'GP / Rev', kind: 'percent', unadjusted: pick(u, 'gross-margin'), booked: pick(b, 'gross-margin'), sudRisk: pick(s, 'gross-margin'), fullyAdjusted: pick(f, 'gross-margin') },
      { metric: 'Operating Profit (EBIT)', glRange: 'GP - OpEx', kind: 'money', unadjusted: u.summary.operatingProfit, booked: b.summary.operatingProfit, sudRisk: s.summary.operatingProfit, fullyAdjusted: f.summary.operatingProfit },
      { metric: 'Profit Before Tax (PBT)', glRange: 'EBIT - Fin', kind: 'money', unadjusted: u.summary.profitBeforeTax, booked: b.summary.profitBeforeTax, sudRisk: s.summary.profitBeforeTax, fullyAdjusted: f.summary.profitBeforeTax },
      { metric: 'Net Profit', glRange: 'PBT - Tax', kind: 'money', unadjusted: u.summary.netProfit, booked: b.summary.netProfit, sudRisk: s.summary.netProfit, fullyAdjusted: f.summary.netProfit },
      { metric: 'Unrestricted Cash', glRange: '1010-1029', kind: 'money', unadjusted: u.summary.unrestrictedCash, booked: b.summary.unrestrictedCash, sudRisk: s.summary.unrestrictedCash, fullyAdjusted: f.summary.unrestrictedCash },
      { metric: 'Current Liabilities (Incl. IAS 1.74)', glRange: '2010-2499', kind: 'money', unadjusted: u.summary.totalCurrentLiabilities, booked: b.summary.totalCurrentLiabilities, sudRisk: s.summary.totalCurrentLiabilities, fullyAdjusted: f.summary.totalCurrentLiabilities },
      { metric: 'Working Capital', glRange: 'CA - CL', kind: 'money', unadjusted: u.summary.workingCapital, booked: b.summary.workingCapital, sudRisk: s.summary.workingCapital, fullyAdjusted: f.summary.workingCapital },
      { metric: 'Current Ratio', glRange: 'CA / CL', kind: 'multiple', unadjusted: pick(u, 'current-ratio'), booked: pick(b, 'current-ratio'), sudRisk: pick(s, 'current-ratio'), fullyAdjusted: pick(f, 'current-ratio') },
      { metric: 'Interest Coverage', glRange: 'EBIT / 7010', kind: 'multiple', unadjusted: pick(u, 'interest-coverage'), booked: pick(b, 'interest-coverage'), sudRisk: pick(s, 'interest-coverage'), fullyAdjusted: pick(f, 'interest-coverage') },
      { metric: 'DSO (Days Sales Outstanding)', glRange: '(AR/Rev)*365', kind: 'days', unadjusted: pick(u, 'dso'), booked: pick(b, 'dso'), sudRisk: pick(s, 'dso'), fullyAdjusted: pick(f, 'dso') },
    ];

    return rows.map((r) => ({
      ...r,
      unadjustedFmt: fmtVal(r.unadjusted, r.kind),
      bookedFmt: fmtVal(r.booked, r.kind),
      sudRiskFmt: fmtVal(r.sudRisk, r.kind),
      fullyAdjustedFmt: fmtVal(r.fullyAdjusted, r.kind),
    }));
  }, [dualCol, cur]);

  const buildReport = (): UnifiedReportPayload => {
    const covEval = dualCol?.covenantEvaluation;
    return {
      reportType: 'Financial Health Analysis',
      title: `${effectiveDataset.entityName} - Multi-Basis Financial Health & Covenant Report`,
      organization: effectiveDataset.entityName,
      reportingPeriod: `${effectiveDataset.periodLabel} (${basisLabel})`,
      currency: cur,
      generatedDate: new Date().toISOString().slice(0, 10),
      reviewStatus: 'Prepared',
      executiveSummary: [
        `Active Evaluation Basis: ${basisLabel}. Revenue of ${formatMoney(analysis.summary.revenue, cur)} produced Gross Profit of ${formatMoney(analysis.summary.grossProfit, cur)}, EBIT of ${formatMoney(analysis.summary.operatingProfit, cur)}, PBT of ${formatMoney(analysis.summary.profitBeforeTax, cur)}, and Net Profit of ${formatMoney(analysis.summary.netProfit, cur)}.`,
        covEval
          ? `Statutory Audit & Materiality (ISA 320 / 450): Unadjusted SUD of ${formatMoney(covEval.unadjustedMisstatementsTotal, cur)} (${covEval.sudToOverallMaterialityMultiple}x OM) vs. Performance Materiality ${formatMoney(covEval.performanceMateriality, cur)} and Overall Materiality ${formatMoney(covEval.overallMateriality, cur)}. Opinion Assessment: ${covEval.opinionTrigger}. ${covEval.summaryBanner}`
          : '',
        `Operational Scenario Resilience: Bull case projects Net Profit of ${formatMoney(multiScenario.scenarios.bull.netProfit, cur)} vs Bear stress of ${formatMoney(multiScenario.scenarios.bear.netProfit, cur)}.`,
      ]
        .filter(Boolean)
        .join(' '),
      purpose: 'Evaluate profitability, liquidity, leverage, working-capital efficiency, multi-basis AJE/SUD impacts, loan covenants (IAS 1.74 / ISA 570), and scenario resilience from actual financial statements.',
      methodology: 'Deterministic Decimal.js GL range roll-up across Unadjusted, Adjusted (Post-AJE), Unadjusted + SUD (Audit Risk), and Fully Adjusted bases, separating statutory audit exceptions from operational metrics.',
      keyMetrics: [
        { label: 'Active Reporting Basis', value: basisLabel },
        { label: 'Revenue (GL 4000-4999)', value: formatMoney(analysis.summary.revenue, cur) },
        { label: 'Gross Profit (Rev - COGS)', value: formatMoney(analysis.summary.grossProfit, cur) },
        { label: 'Operating Profit (EBIT)', value: formatMoney(analysis.summary.operatingProfit, cur) },
        { label: 'Profit Before Tax (PBT)', value: formatMoney(analysis.summary.profitBeforeTax, cur) },
        { label: 'Net Profit', value: formatMoney(analysis.summary.netProfit, cur) },
        { label: 'Unrestricted Cash (GL 1010-1029)', value: formatMoney(analysis.summary.unrestrictedCash, cur) },
        { label: 'Working Capital (CA - CL)', value: formatMoney(analysis.summary.workingCapital, cur) },
        ...(covEval
          ? [
              { label: 'Unadjusted SUD vs PM / OM', value: `${formatMoney(covEval.unadjustedMisstatementsTotal, cur)} (${covEval.sudToOverallMaterialityMultiple}x OM; PM ${formatMoney(covEval.performanceMateriality, cur)})` },
              { label: 'Statutory Opinion / Covenant Status', value: covEval.opinionTrigger },
            ]
          : []),
      ],
      tables: [
        ...(hasAjeBridge && multiBasisComparisonRows.length > 0
          ? [
              {
                title: 'Multi-Basis Side-by-Side Comparison (Unadjusted | Adjusted Post-AJE | Unadjusted + SUD | Fully Adjusted)',
                headers: ['Metric', 'GL Range', 'Unadjusted', 'Adjusted (Booked)', 'Unadj. + SUD', 'Fully Adjusted'],
                rows: multiBasisComparisonRows.map((r) => [
                  r.metric,
                  r.glRange,
                  r.unadjustedFmt,
                  r.bookedFmt,
                  r.sudRiskFmt,
                  r.fullyAdjustedFmt,
                ]),
              },
            ]
          : []),
        ...(covEval && covEval.tests.length > 0
          ? [
              {
                title: 'Statutory Loan Covenant & Going-Concern Evaluator (IAS 1.74 / ISA 570 / ISA 705)',
                headers: ['Covenant Test', 'Threshold', 'Unadjusted', 'Adjusted', 'Status'],
                rows: covEval.tests.map((t) => [t.name, t.thresholdLabel, t.unadjustedValue, t.adjustedValue, t.status]),
              },
            ]
          : []),
        {
          title: `Computed Financial Ratios (${basisLabel})`,
          headers: ['Category', 'Ratio', 'Value', 'Benchmark', 'Status'],
          rows: analysis.ratios.map((r) => [r.category, r.name, r.formatted, r.benchmark, r.status]),
        },
        {
          title: 'Operational Multi-Scenario Comparison (Base / Bull / Bear / Custom)',
          headers: ['Scenario', 'Revenue', 'Gross Profit', 'EBITDA', 'Net Profit', 'Net Margin', 'Operating Cash Flow'],
          rows: [
            multiScenario.scenarios.base,
            multiScenario.scenarios.bull,
            multiScenario.scenarios.bear,
            multiScenario.scenarios.custom,
          ].map((s) => [
            s.label,
            formatMoney(s.revenue, cur),
            formatMoney(s.grossProfit, cur),
            formatMoney(s.ebitda, cur),
            formatMoney(s.netProfit, cur),
            `${formatNumber(s.netMarginPct, 2)}%`,
            formatMoney(s.operatingCashFlow, cur),
          ]),
        },
      ],
      findings: [
        ...statutoryInsights.map((i) => `[STATUTORY AUDIT | ${i.metricBadge}] ${i.title}: ${i.detail}`),
        ...analysis.recommendations.map((r) => `[OPERATIONAL | ${r.priority}] ${r.problemIdentified}: ${r.financialImpact}`),
      ],
      recommendations: [
        ...(covEval && (covEval.hasCovenantBreach || covEval.hasEventOfDefault || covEval.exceedsOverallMateriality)
          ? [`[STATUTORY AUDIT] Resolve ${covEval.opinionTrigger} blockers: ${covEval.summaryBanner}`]
          : []),
        ...analysis.recommendations.map((r) => `[OPERATIONAL] ${r.recommendedAction} (Expected: ${r.expectedBenefit})`),
      ],
      limitations:
        analysis.missingDataNotes.length > 0
          ? analysis.missingDataNotes
          : ['Analysis reflects figures supplied in the active workspace dataset across selected accounting basis.'],
      sourceReferences: [`${effectiveDataset.entityName} - ${effectiveDataset.periodLabel} (${basisLabel})`],
    };
  };

  const handleCopySummary = async () => {
    const rep = buildReport();
    const ok = await copyTextToClipboard(
      `${rep.title}\n${rep.executiveSummary}\n\nExecutive Insights:\n${executiveInsights
        .map((i) => `- [${i.category}] ${i.title}: ${i.detail}`)
        .join('\n')}`
    );
    notify(ok ? 'success' : 'error', ok ? 'Financial analysis summary copied.' : 'Clipboard access denied.');
  };

  const pnlChartData = [
    { name: 'Revenue', Amount: analysis.summary.revenue },
    { name: 'Gross Profit', Amount: analysis.summary.grossProfit },
    { name: 'EBITDA', Amount: analysis.summary.ebitda },
    { name: 'EBIT', Amount: analysis.summary.operatingProfit },
    { name: 'Net Profit', Amount: analysis.summary.netProfit },
    { name: 'Free Cash Flow', Amount: analysis.summary.freeCashFlow },
  ];

  const yoyChartData = multiScenario.yoyVariance.map((r) => ({
    name: r.metric === 'Operating Expenses' ? 'OpEx' : r.metric,
    [financialDataset.priorPeriodLabel || 'Prior']: r.prior,
    [financialDataset.periodLabel || 'Current']: r.current,
  }));

  const multiScenarioBarData = [
    {
      metric: 'Revenue',
      Base: multiScenario.scenarios.base.revenue,
      Bull: multiScenario.scenarios.bull.revenue,
      Bear: multiScenario.scenarios.bear.revenue,
      Custom: multiScenario.scenarios.custom.revenue,
    },
    {
      metric: 'Gross Profit',
      Base: multiScenario.scenarios.base.grossProfit,
      Bull: multiScenario.scenarios.bull.grossProfit,
      Bear: multiScenario.scenarios.bear.grossProfit,
      Custom: multiScenario.scenarios.custom.grossProfit,
    },
    {
      metric: 'EBIT',
      Base: multiScenario.scenarios.base.operatingProfit,
      Bull: multiScenario.scenarios.bull.operatingProfit,
      Bear: multiScenario.scenarios.bear.operatingProfit,
      Custom: multiScenario.scenarios.custom.operatingProfit,
    },
    {
      metric: 'Net Profit',
      Base: multiScenario.scenarios.base.netProfit,
      Bull: multiScenario.scenarios.bull.netProfit,
      Bear: multiScenario.scenarios.bear.netProfit,
      Custom: multiScenario.scenarios.custom.netProfit,
    },
    {
      metric: 'Op. Cash Flow',
      Base: multiScenario.scenarios.base.operatingCashFlow,
      Bull: multiScenario.scenarios.bull.operatingCashFlow,
      Bear: multiScenario.scenarios.bear.operatingCashFlow,
      Custom: multiScenario.scenarios.custom.operatingCashFlow,
    },
  ];

  const filteredRatios =
    ratioCategory === 'All'
      ? analysis.ratios
      : analysis.ratios.filter((r) => r.category === ratioCategory);

  const healthyCount = analysis.ratios.filter((r) => r.status === 'Healthy').length;
  const watchCount = analysis.ratios.filter((r) => r.status === 'Watch').length;
  const riskCount = analysis.ratios.filter((r) => r.status === 'Risk').length;

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Financial Intelligence Workspace · {effectiveDataset.periodLabel} · {cur} · Basis: <strong className="text-slate-700 dark:text-slate-200">{basisLabel}</strong>
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {effectiveDataset.entityName}
          </h1>
        </div>

        <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowUploader((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              showUploader
                ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-400 dark:border-blue-700 text-blue-900 dark:text-blue-300'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{showUploader ? 'Hide File Import' : 'Import Statement File'}</span>
          </button>
          <button
            type="button"
            onClick={() => void saveReport(buildReport())}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>Save Report</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const report = buildReport();
              const sanityGate = validateBeforeExport({
                trialBalanceRows: trialBalance,
                currency: cur,
                payload: report,
              });
              if (sanityGate.blocked) {
                notify('error', `Export blocked by Pre-Export Accounting Sanity Gate: ${sanityGate.summary}`);
                return;
              }
              exportReportToPDF({ ...report, sanityGate });
              notify('success', 'Financial Analysis PDF downloaded.');
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const report = buildReport();
              const sanityGate = validateBeforeExport({
                trialBalanceRows: trialBalance,
                currency: cur,
                payload: report,
              });
              if (sanityGate.blocked) {
                notify('error', `Export blocked by Pre-Export Accounting Sanity Gate: ${sanityGate.summary}`);
                return;
              }
              exportReportToExcel({ ...report, sanityGate });
              notify('success', 'Financial Analysis Excel workbook downloaded.');
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const csvRows = analysis.ratios.map((r) => [r.category, r.name, r.formatted, r.benchmark, r.status]);
              const sanityGate = validateBeforeExport({
                trialBalanceRows: trialBalance,
                currency: cur,
                csvRows,
              });
              if (sanityGate.blocked) {
                notify('error', `Export blocked by Pre-Export Accounting Sanity Gate: ${sanityGate.summary}`);
                return;
              }
              exportTableToCSV(
                'Financial_Ratios',
                ['Category', 'Ratio', 'Value', 'Benchmark', 'Status'],
                csvRows,
                sanityGate
              );
              notify('success', 'Ratios CSV downloaded.');
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy</span>
          </button>
        </div>
      </div>

      {/* Collapsible Direct File Import Panel */}
      {showUploader && (
        <div className="p-5 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900/60 rounded-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                <span>Import Financial Statement (PDF, Word, Excel, or CSV)</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Upload a P&amp;L, Balance Sheet, or Trial Balance to populate ratios, YoY variance, and Base/Bull/Bear scenario models automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                loadDemoAuditData();
                setFinancialDataset(SAMPLE_FINANCIAL_DATASET);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Use Sample Dataset</span>
            </button>
          </div>

          <FileDropzone
            compact
            documentType="Trial Balance"
            title="Drop P&L, Balance Sheet, or Trial Balance here"
            subtitle="Supports .pdf, .docx, .doc, .xlsx, .xls, and .csv up to 15 MB"
            onParsed={(parsed) => applyParsedFinancialFile(parsed, true)}
          />

          {uploadedDatasets.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                Or load an already-uploaded workspace file:
              </p>
              <div className="flex flex-wrap gap-2">
                {uploadedDatasets.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => applyParsedFinancialFile(u, false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 text-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                    <span>{u.fileName}</span>
                    <span className="text-[10px] font-mono text-slate-500">({u.rows.length} rows)</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Statutory Audit, Loan Covenant (IAS 1.74) & ISA 320/450 SUD Materiality Banner + 4-Basis Switcher */}
      {hasAjeBridge && dualCol && (
        <div
          className={`p-4 rounded-xl border space-y-3 ${
            dualCol.covenantEvaluation.hasCovenantBreach ||
            dualCol.covenantEvaluation.hasEventOfDefault ||
            dualCol.covenantEvaluation.exceedsOverallMateriality
              ? 'bg-red-50/90 dark:bg-red-950/30 border-red-300 dark:border-red-900'
              : dualCol.covenantEvaluation.exceedsPerformanceMateriality
              ? 'bg-amber-50/80 dark:bg-amber-950/25 border-amber-300 dark:border-amber-900'
              : 'bg-blue-50/70 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900'
          }`}
        >
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  dualCol.covenantEvaluation.hasCovenantBreach ||
                  dualCol.covenantEvaluation.hasEventOfDefault ||
                  dualCol.covenantEvaluation.exceedsOverallMateriality
                    ? 'text-red-700 dark:text-red-400'
                    : dualCol.covenantEvaluation.exceedsPerformanceMateriality
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-blue-800 dark:text-blue-400'
                }`}
              />
              <div>
                <p
                  className={`text-xs font-bold uppercase tracking-wider ${
                    dualCol.covenantEvaluation.hasCovenantBreach ||
                    dualCol.covenantEvaluation.hasEventOfDefault ||
                    dualCol.covenantEvaluation.exceedsOverallMateriality
                      ? 'text-red-800 dark:text-red-300'
                      : dualCol.covenantEvaluation.exceedsPerformanceMateriality
                      ? 'text-amber-900 dark:text-amber-300'
                      : 'text-blue-900 dark:text-blue-300'
                  }`}
                >
                  Statutory Audit &amp; Covenant Health · {dualCol.covenantEvaluation.opinionTrigger}
                </p>
                <p className="text-xs text-slate-800 dark:text-slate-200 mt-0.5 leading-relaxed">
                  {dualCol.covenantEvaluation.summaryBanner}
                </p>
              </div>
            </div>

            {/* 4-Basis Reporting Switcher */}
            <div className="flex flex-wrap items-center gap-1.5 shrink-0" role="group" aria-label="Accounting Basis Switcher">
              {(
                [
                  { id: 'unadjusted', label: 'Unadjusted' },
                  { id: 'adjustedDraft', label: 'Adjusted (Post-AJE)' },
                  { id: 'unadjustedPlusSud', label: 'Unadjusted + SUD' },
                  { id: 'fullyAdjusted', label: 'Fully Adjusted' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setBasisMode(m.id)}
                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md border cursor-pointer transition-colors whitespace-nowrap ${
                    basisMode === m.id
                      ? dualCol.covenantEvaluation.hasCovenantBreach ||
                        dualCol.covenantEvaluation.hasEventOfDefault ||
                        dualCol.covenantEvaluation.exceedsOverallMateriality
                        ? 'bg-red-800 border-red-800 text-white'
                        : 'bg-blue-900 border-blue-900 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* ISA 320 / 450 SUD vs Performance Materiality & Overall Materiality Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-800 text-xs">
            <div className="p-2.5 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Unadjusted SUD Total</p>
              <p className={`font-mono font-bold mt-0.5 ${dualCol.covenantEvaluation.exceedsPerformanceMateriality ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}>
                {formatMoney(dualCol.covenantEvaluation.unadjustedMisstatementsTotal, cur)}
              </p>
              <p className="text-[10px] font-mono text-slate-500">
                {dualCol.unbookedAjes.length} unbooked item(s) · {dualCol.covenantEvaluation.sudToOverallMaterialityMultiple}x OM
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Performance Materiality (ISA 320)</p>
              <p className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                {formatMoney(dualCol.covenantEvaluation.performanceMateriality, cur)}
              </p>
              <p className={`text-[10px] font-semibold ${dualCol.covenantEvaluation.exceedsPerformanceMateriality ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                {dualCol.covenantEvaluation.exceedsPerformanceMateriality ? 'SUD Exceeds PM' : 'Within PM'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Overall Materiality (ISA 320)</p>
              <p className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                {formatMoney(dualCol.covenantEvaluation.overallMateriality, cur)}
              </p>
              <p className={`text-[10px] font-semibold ${dualCol.covenantEvaluation.exceedsOverallMateriality ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                {dualCol.covenantEvaluation.exceedsOverallMateriality ? 'SUD Exceeds OM' : 'Within OM'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Booked AJEs / IAS 1.74 Reclass</p>
              <p className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                {formatMoney(dualCol.bookedPbtImpact, cur)}
              </p>
              <p className="text-[10px] font-mono text-slate-500">
                {dualCol.bookedAjes.length} booked · IAS 1.74: {formatMoney(dualCol.covenantEvaluation.ias174DebtReclassifiedAmount, cur)}
              </p>
            </div>
          </div>

          {dualCol.covenantEvaluation.tests.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-red-200/80 dark:border-red-900/60">
              {dualCol.covenantEvaluation.tests.map((t) => (
                <div key={t.id} className="p-3 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-red-200/80 dark:border-red-900/50 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{t.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase whitespace-nowrap ${
                        t.status === 'Event of Default' || t.status === 'Breach'
                          ? 'bg-red-700 text-white'
                          : t.status === 'Borderline'
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300'
                          : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                      }`}
                    >
                      {t.status}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    Threshold: {t.thresholdLabel} · Unadj: {t.unadjustedValue} -&gt; Adj: <strong className="text-slate-900 dark:text-white">{t.adjustedValue}</strong>
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{t.detail}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Missing data / balance sheet warnings */}
      {analysis.missingDataNotes.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-300 space-y-1">
          {analysis.missingDataNotes.map((note) => (
            <p key={note} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{note}</span>
            </p>
          ))}
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          {(
            [
              { id: 'overview', label: 'Ratios, YoY & Insights' },
              { id: 'scenarios', label: 'Multi-Scenario (Base / Bull / Bear)' },
              { id: 'recommendations', label: `Diagnostics (${analysis.recommendations.length})` },
              { id: 'inputs', label: 'Edit Statement Data' },
            ] as { id: AnalysisTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs font-mono">
          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{healthyCount} Healthy</span>
          <span className="text-amber-700 dark:text-amber-400 font-semibold">{watchCount} Watch</span>
          <span className="text-red-700 dark:text-red-400 font-semibold">{riskCount} Risk</span>
        </div>
      </div>

      {/* TAB 1: Ratios, YoY Trend & Executive Insights */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Top 6 KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            {[
              {
                label: 'Revenue',
                val: formatMoney(analysis.summary.revenue, cur),
                yoy: effectiveDataset.priorRevenue > 0 ? multiScenario.yoyVariance[0]?.deltaPct : null,
              },
              {
                label: 'Gross Profit',
                val: formatMoney(analysis.summary.grossProfit, cur),
                yoy: effectiveDataset.priorRevenue > 0 ? multiScenario.yoyVariance[2]?.deltaPct : null,
              },
              {
                label: 'EBIT',
                val: formatMoney(analysis.summary.operatingProfit, cur),
                yoy: null,
              },
              {
                label: 'Profit Before Tax',
                val: formatMoney(analysis.summary.profitBeforeTax, cur),
                yoy: null,
              },
              {
                label: 'Net Profit',
                val: formatMoney(analysis.summary.netProfit, cur),
                yoy: effectiveDataset.priorRevenue > 0 ? multiScenario.yoyVariance[4]?.deltaPct : null,
              },
              {
                label: 'Working Capital',
                val: formatMoney(analysis.summary.workingCapital, cur),
                yoy: null,
              },
            ].map((k) => (
              <div
                key={k.label}
                className="ca-card p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl"
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400">{k.label}</p>
                  {k.yoy !== null && k.yoy !== undefined && (
                    <span
                      className={`text-[10px] font-mono font-semibold ${
                        k.yoy >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {k.yoy >= 0 ? '+' : ''}
                      {k.yoy}%
                    </span>
                  )}
                </div>
                <p className="mt-1.5 font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                  {k.val}
                </p>
              </div>
            ))}
          </div>

          {/* Multi-Basis Side-by-Side Comparison Table (Unadjusted | Adjusted Post-AJE | Unadjusted + SUD | Fully Adjusted) */}
          {hasAjeBridge && dualCol && multiBasisComparisonRows.length > 0 && (
            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Multi-Basis Financial Comparison (Unadjusted | Adjusted Post-AJE | Unadjusted + SUD | Fully Adjusted)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Booked AJEs ({dualCol.bookedAjes.length}): {formatMoney(dualCol.bookedPbtImpact, cur)} PBT · Unbooked SUD ({dualCol.unbookedAjes.length}): {formatMoney(dualCol.unbookedSudPbtImpact, cur)} PBT · Total AJE Impact: {formatMoney(dualCol.totalPbtImpact, cur)}
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                  Unrestricted Cash post-Payables: {formatMoney(dualCol.unrestrictedCashAfterUnrecordedPayables, cur)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-semibold">Line Item / Ratio</th>
                      <th className="py-2 pr-3 font-semibold">GL Range</th>
                      <th className={`py-2 pr-3 font-semibold text-right ${basisMode === 'unadjusted' ? 'text-blue-900 dark:text-blue-400 underline' : ''}`}>Unadjusted (As-Reported)</th>
                      <th className={`py-2 pr-3 font-semibold text-right ${basisMode === 'adjustedDraft' ? 'text-blue-900 dark:text-blue-400 underline' : ''}`}>Adjusted (Post-AJE)</th>
                      <th className={`py-2 pr-3 font-semibold text-right ${basisMode === 'unadjustedPlusSud' ? 'text-red-700 dark:text-red-400 underline' : ''}`}>Unadjusted + SUD</th>
                      <th className={`py-2 font-semibold text-right ${basisMode === 'fullyAdjusted' ? 'text-blue-900 dark:text-blue-400 underline' : ''}`}>Fully Adjusted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {multiBasisComparisonRows.map((r) => (
                      <tr key={r.metric}>
                        <td className="py-2.5 pr-3 font-sans font-medium text-slate-900 dark:text-white">{r.metric}</td>
                        <td className="py-2.5 pr-3 text-slate-500">{r.glRange}</td>
                        <td className={`py-2.5 pr-3 text-right ${basisMode === 'unadjusted' ? 'font-bold text-slate-950 dark:text-white' : 'text-slate-700 dark:text-slate-300'}`}>{r.unadjustedFmt}</td>
                        <td className={`py-2.5 pr-3 text-right ${basisMode === 'adjustedDraft' ? 'font-bold text-blue-900 dark:text-blue-300' : 'text-slate-700 dark:text-slate-300'}`}>{r.bookedFmt}</td>
                        <td className={`py-2.5 pr-3 text-right ${basisMode === 'unadjustedPlusSud' ? 'font-bold text-red-700 dark:text-red-400' : 'text-red-700/90 dark:text-red-400/90'}`}>{r.sudRiskFmt}</td>
                        <td className={`py-2.5 text-right ${basisMode === 'fullyAdjusted' ? 'font-bold text-slate-950 dark:text-white' : 'font-semibold text-slate-800 dark:text-slate-200'}`}>{r.fullyAdjustedFmt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Automated Executive Insights — Visually Split: Statutory Audit vs. Operational & Working-Capital */}
          <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                <span>Automated Executive Insights</span>
              </h2>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Basis: {basisLabel}
              </span>
            </div>

            {statutoryInsights.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-red-800 dark:text-red-400">
                  Statutory Audit Exceptions, Covenant Breaches &amp; Opinion Impact (ISA 320 / 450 / 705 / IAS 1.74)
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {statutoryInsights.map((ins) => (
                    <div
                      key={ins.id}
                      className={`p-4 rounded-xl border ${
                        ins.tone === 'risk'
                          ? 'bg-red-50/60 dark:bg-red-950/25 border-red-300 dark:border-red-900/70'
                          : 'bg-amber-50/60 dark:bg-amber-950/25 border-amber-300 dark:border-amber-900/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-red-800 dark:text-red-300 flex items-center gap-1.5">
                          <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
                          {ins.category}
                        </span>
                        <span className="text-[11px] font-mono font-bold text-red-900 dark:text-red-200">
                          {ins.metricBadge}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{ins.title}</p>
                      <p className="mt-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{ins.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Operational &amp; Working-Capital Observations (DSO / DIO / DPO · OCF · Capital Leverage · Scenarios)
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {operationalInsights.map((ins) => (
                  <div
                    key={ins.id}
                    className={`p-4 rounded-xl border ${
                      ins.tone === 'strength'
                        ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50'
                        : ins.tone === 'risk'
                        ? 'bg-red-50/50 dark:bg-red-950/20 border-red-200 dark:border-red-900/50'
                        : ins.tone === 'opportunity'
                        ? 'bg-blue-50/50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900/50'
                        : 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                        {ins.tone === 'strength' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        ) : ins.tone === 'risk' ? (
                          <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
                        ) : ins.tone === 'opportunity' ? (
                          <TrendingUp className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5 text-amber-600" />
                        )}
                        {ins.category}
                      </span>
                      <span className="text-[11px] font-mono font-bold text-slate-900 dark:text-white">
                        {ins.metricBadge}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{ins.title}</p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{ins.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Dual Charts: Earnings Waterfall + YoY Trend & Variance */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-1">
                Earnings &amp; Cash Flow Waterfall ({cur})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Conversion from Top-Line Revenue down to Net Profit and Free Cash Flow
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={pnlChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: unknown) => formatMoney(Number(val) || 0, cur)}
                    />
                    <ReferenceLine y={0} stroke="#64748b" />
                    <Bar dataKey="Amount" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-1">
                Year-over-Year Trend &amp; Variance ({cur})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                {financialDataset.priorPeriodLabel || 'Prior Period'} vs. {financialDataset.periodLabel || 'Current Period'} P&amp;L comparison
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={yoyChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: unknown) => formatMoney(Number(val) || 0, cur)}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey={financialDataset.priorPeriodLabel || 'Prior'} fill="#94A3B8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey={financialDataset.periodLabel || 'Current'} fill="#0D9488" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* YoY Variance Compact Table */}
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
              Period-over-Period Variance Schedule
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-4 font-semibold">P&amp;L Line Item</th>
                    <th className="py-2 pr-4 font-semibold text-right">{financialDataset.priorPeriodLabel || 'Prior'}</th>
                    <th className="py-2 pr-4 font-semibold text-right">{financialDataset.periodLabel || 'Current'}</th>
                    <th className="py-2 pr-4 font-semibold text-right">Variance ({cur})</th>
                    <th className="py-2 font-semibold text-right">YoY %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {multiScenario.yoyVariance.map((r) => {
                    const isCost = r.metric === 'COGS' || r.metric === 'Operating Expenses';
                    const favorable = isCost ? r.delta <= 0 : r.delta >= 0;
                    return (
                      <tr key={r.metric}>
                        <td className="py-2.5 pr-4 font-sans font-medium text-slate-900 dark:text-white">{r.metric}</td>
                        <td className="py-2.5 pr-4 text-right text-slate-600 dark:text-slate-400">{formatMoney(r.prior, cur)}</td>
                        <td className="py-2.5 pr-4 text-right font-semibold text-slate-900 dark:text-white">{formatMoney(r.current, cur)}</td>
                        <td className={`py-2.5 pr-4 text-right font-semibold ${favorable ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                          {r.delta >= 0 ? '+' : ''}
                          {formatMoney(r.delta, cur)}
                        </td>
                        <td className={`py-2.5 text-right font-semibold ${favorable ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                          {r.deltaPct !== null ? `${r.deltaPct >= 0 ? '+' : ''}${formatNumber(r.deltaPct, 1)}%` : 'N/A'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Computed Financial Ratios with Category Filter */}
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Computed Financial Ratios ({filteredRatios.length})
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {(['All', 'Profitability', 'Liquidity', 'Leverage', 'Efficiency', 'Cash Flow'] as RatioFilter[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setRatioCategory(cat)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                      ratioCategory === cat
                        ? 'bg-blue-900 border-blue-900 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-semibold">Category</th>
                    <th className="py-2.5 pr-4 font-semibold">Ratio</th>
                    <th className="py-2.5 pr-4 font-semibold text-right">Computed</th>
                    <th className="py-2.5 pr-4 font-semibold">Benchmark</th>
                    <th className="py-2.5 pr-4 font-semibold">Assessment</th>
                    <th className="py-2.5 font-semibold">Explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRatios.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 pr-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">{r.category}</td>
                      <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white whitespace-nowrap">{r.name}</td>
                      <td className="py-3 pr-4 font-mono tabular-nums font-semibold text-right text-slate-900 dark:text-white whitespace-nowrap">
                        {r.formatted}
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">{r.benchmark}</td>
                      <td
                        className={`py-3 pr-4 font-semibold whitespace-nowrap ${
                          r.status === 'Healthy'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : r.status === 'Watch'
                            ? 'text-amber-700 dark:text-amber-400'
                            : r.status === 'Risk'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {r.status}
                      </td>
                      <td className="py-3 text-slate-600 dark:text-slate-400">{r.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Multi-Scenario Modeling (Base, Bull, Bear & Custom) */}
      {activeTab === 'scenarios' && (
        <div className="space-y-6">
          {/* Scenario Summary Strip (4 Scenarios side-by-side) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { snap: multiScenario.scenarios.base, accent: 'border-slate-300 dark:border-slate-700', tag: 'Current Baseline' },
              { snap: multiScenario.scenarios.bull, accent: 'border-emerald-300 dark:border-emerald-800', tag: '+16% Vol · +4% Price · -4% COGS' },
              { snap: multiScenario.scenarios.bear, accent: 'border-red-300 dark:border-red-800', tag: '-15% Vol · -3% Price · +5% COGS' },
              { snap: multiScenario.scenarios.custom, accent: 'border-blue-400 dark:border-blue-700', tag: 'Live Interactive Sliders' },
            ].map(({ snap, accent, tag }) => {
              const netDelta = snap.netProfit - multiScenario.scenarios.base.netProfit;
              return (
                <div
                  key={snap.key}
                  className={`ca-card p-4 bg-white dark:bg-slate-900 border-2 ${accent} rounded-xl space-y-2`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{snap.label}</p>
                    {snap.key !== 'base' && (
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          netDelta >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {netDelta >= 0 ? '+' : ''}
                        {formatMoney(netDelta, cur)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{tag}</p>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs font-mono tabular-nums">
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Revenue</span>
                      <span className="font-semibold text-slate-900 dark:text-white">{formatMoney(snap.revenue, cur)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Net Profit</span>
                      <span className="font-bold text-slate-900 dark:text-white">{formatMoney(snap.netProfit, cur)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Net Margin</span>
                      <span className="text-slate-700 dark:text-slate-300">{formatNumber(snap.netMarginPct, 2)}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Op. Cash Flow</span>
                      <span className="text-slate-700 dark:text-slate-300">{formatMoney(snap.operatingCashFlow, cur)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Interactive Driver Sliders + Multi-Scenario Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                  <span>Custom Scenario Drivers</span>
                </h2>
                <button
                  type="button"
                  onClick={() => applyPreset('base')}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Reset to 0%
                </button>
              </div>

              {/* Quick Scenario Preset Buttons */}
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'bull', label: 'Load Bull Preset' },
                    { id: 'bear', label: 'Load Bear Stress' },
                    { id: 'custom', label: 'Balanced Growth' },
                    { id: 'base', label: 'Baseline (0%)' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      activePreset === p.id
                        ? 'bg-blue-900 border-blue-900 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {[
                { key: 'revenueChangePct', label: 'Sales Volume Change (%)', min: -40, max: 60, step: 1, unit: '%' },
                { key: 'priceChangePct', label: 'Selling Price Change (%)', min: -20, max: 30, step: 0.5, unit: '%' },
                { key: 'cogsChangePct', label: 'Unit COGS Change (%)', min: -30, max: 30, step: 1, unit: '%' },
                { key: 'opexChangePct', label: 'Operating Expense Change (%)', min: -30, max: 40, step: 1, unit: '%' },
                { key: 'dsoImprovementDays', label: 'DSO Collection Speedup (Days)', min: -20, max: 45, step: 1, unit: ' days' },
              ].map((s) => {
                const val = levers[s.key as keyof ScenarioLevers];
                return (
                  <div key={s.key}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <label htmlFor={`scen-${s.key}`} className="font-medium text-slate-700 dark:text-slate-300">
                        {s.label}
                      </label>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {val > 0 ? `+${val}` : val}
                        {s.unit}
                      </span>
                    </div>
                    <input
                      id={`scen-${s.key}`}
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={val}
                      onChange={(e) => {
                        setActivePreset('custom');
                        setLevers((prev) => ({ ...prev, [s.key]: Number(e.target.value) }));
                      }}
                      className="w-full accent-blue-900 cursor-pointer"
                    />
                  </div>
                );
              })}

              <div>
                <label htmlFor="scen-debt" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Debt Principal Paydown ({cur})
                </label>
                <input
                  id="scen-debt"
                  type="number"
                  min={0}
                  step={25000}
                  value={levers.debtReductionAmount}
                  onChange={(e) => {
                    setActivePreset('custom');
                    setLevers((prev) => ({ ...prev, debtReductionAmount: Number(e.target.value) || 0 }));
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div className="lg:col-span-7 space-y-6">
              {/* Grouped Multi-Scenario Bar Chart */}
              <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-1">
                  Base vs. Bull vs. Bear vs. Custom ({cur})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                  Direct side-by-side P&amp;L and Operating Cash Flow impact across all four modeled scenarios
                </p>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={multiScenarioBarData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: unknown) => formatMoney(Number(val) || 0, cur)} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <ReferenceLine y={0} stroke="#64748b" />
                      <Bar dataKey="Base" fill="#64748B" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="Bull" fill="#059669" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="Bear" fill="#DC2626" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="Custom" fill="#1E3A8A" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* 3-Year Trajectory Area Chart */}
              <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      3-Year Multi-Scenario Trajectory ({cur})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Compounded forecast comparing upside, stress, baseline, and your live custom levers
                    </p>
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                    <button
                      type="button"
                      onClick={() => setTrajectoryMetric('netProfit')}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        trajectoryMetric === 'netProfit'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Net Profit
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrajectoryMetric('revenue')}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        trajectoryMetric === 'revenue'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Revenue
                    </button>
                  </div>
                </div>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={
                        trajectoryMetric === 'netProfit'
                          ? multiScenario.netProfitTrajectory
                          : multiScenario.revenueTrajectory
                      }
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: unknown) => formatMoney(Number(val) || 0, cur)} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <ReferenceLine y={0} stroke="#64748b" />
                      <Area type="monotone" dataKey="Bull" stroke="#059669" fill="#059669" fillOpacity={0.12} strokeWidth={2} />
                      <Area type="monotone" dataKey="Custom" stroke="#1E3A8A" fill="#1E3A8A" fillOpacity={0.16} strokeWidth={2.5} />
                      <Area type="monotone" dataKey="Base" stroke="#64748B" fill="#64748B" fillOpacity={0.08} strokeWidth={2} strokeDasharray="4 4" />
                      <Area type="monotone" dataKey="Bear" stroke="#DC2626" fill="#DC2626" fillOpacity={0.1} strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Detailed Baseline vs Custom Variance Table */}
              <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
                  Baseline vs. Custom Scenario Impact ({cur})
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 pr-4 font-semibold">Metric</th>
                        <th className="py-2.5 pr-4 font-semibold text-right">Baseline</th>
                        <th className="py-2.5 pr-4 font-semibold text-right">Custom Scenario</th>
                        <th className="py-2.5 font-semibold text-right">Variance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                      {scenarioRows.map((row) => (
                        <tr key={row.metric}>
                          <td className="py-3 pr-4 font-sans font-medium text-slate-900 dark:text-white">
                            {row.metric}
                          </td>
                          <td className="py-3 pr-4 text-right text-slate-600 dark:text-slate-400">
                            {row.isPercent ? `${formatNumber(row.baseline, 2)}%` : formatMoney(row.baseline, cur)}
                          </td>
                          <td className="py-3 pr-4 text-right font-semibold text-slate-900 dark:text-white">
                            {row.isPercent ? `${formatNumber(row.scenario, 2)}%` : formatMoney(row.scenario, cur)}
                          </td>
                          <td
                            className={`py-3 text-right font-semibold ${
                              row.delta >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {row.isPercent
                              ? `${row.delta >= 0 ? '+' : ''}${formatNumber(row.delta, 2)}pp`
                              : `${row.delta >= 0 ? '+' : ''}${formatMoney(row.delta, cur)}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Structured Problem Detection & Recommendations */}
      {activeTab === 'recommendations' && (
        <div className="space-y-6">
          {analysis.recommendations.length === 0 ? (
            <div className="p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-center">
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                No threshold-based financial problems triggered on the current dataset.
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                CalcuAudit only flags issues backed by measurable variance, liquidity, leverage, or collection thresholds.
              </p>
            </div>
          ) : (
            analysis.recommendations.map((rec, idx) => (
              <article
                key={rec.id}
                className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Diagnostic Finding {String(idx + 1).padStart(2, '0')} · Priority: {rec.priority}
                    </p>
                    <h2 className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-white">
                      {rec.problemIdentified}
                    </h2>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      rec.priority === 'High'
                        ? 'text-red-700 dark:text-red-400'
                        : rec.priority === 'Medium'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {rec.priority} Priority
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 text-xs">
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300">Relevant Figures</p>
                    <p className="mt-1 font-mono text-slate-600 dark:text-slate-400">{rec.relevantFigures}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300">Why It Matters</p>
                    <p className="mt-1 text-slate-600 dark:text-slate-400 leading-relaxed">{rec.whyItMatters}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300">Possible Causes</p>
                    <ul className="mt-1 list-disc pl-4 text-slate-600 dark:text-slate-400 space-y-0.5">
                      {rec.possibleCauses.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300">Estimated Financial Impact</p>
                    <p className="mt-1 text-slate-600 dark:text-slate-400 leading-relaxed">{rec.financialImpact}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300">Recommended Action</p>
                    <p className="mt-1 text-slate-800 dark:text-slate-200 leading-relaxed">{rec.recommendedAction}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300">Expected Benefit</p>
                    <p className="mt-1 text-emerald-800 dark:text-emerald-400 leading-relaxed">{rec.expectedBenefit}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300">Confidence &amp; Limitations</p>
                    <p className="mt-1 text-slate-500 dark:text-slate-400 leading-relaxed">{rec.confidenceAndLimitations}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300">Follow-Up Metric</p>
                    <p className="mt-1 font-mono text-slate-700 dark:text-slate-300">{rec.followUpMetric}</p>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* TAB 4: Edit Financial Dataset */}
      {activeTab === 'inputs' && (
        <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Financial Statement Input Figures
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All ratios, YoY variances, diagnostic findings, and Base/Bull/Bear scenario models recalculate deterministically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFinancialDataset(SAMPLE_FINANCIAL_DATASET);
                notify('info', 'Sample financial dataset restored.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Sample Dataset</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="fin-entity" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Entity / Business Name
              </label>
              <input
                id="fin-entity"
                type="text"
                value={financialDataset.entityName}
                onChange={(e) => setFinancialDataset((p) => ({ ...p, entityName: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="fin-period" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Reporting Period
              </label>
              <input
                id="fin-period"
                type="text"
                value={financialDataset.periodLabel}
                onChange={(e) => setFinancialDataset((p) => ({ ...p, periodLabel: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="fin-curr" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Functional Currency (ISO 4217)
              </label>
              <select
                id="fin-curr"
                value={financialDataset.currency}
                onChange={(e) => setFinancialDataset((p) => ({ ...p, currency: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {ISO_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            {(
              [
                ['revenue', 'Current Revenue (GL 4010-4099)'],
                ['cogs', 'Cost of Sales / COGS (GL 5010-5099)'],
                ['operatingExpenses', 'Operating Expenses (GL 6010-6399)'],
                ['depreciationAmortization', 'Depreciation & Amortization'],
                ['interestExpense', 'Gross Interest Expense (GL 7010)'],
                ['fxAndOtherFinanceNet', 'Net FX Loss/(Gain) & Finance (GL 7050)'],
                ['taxExpense', 'Income Tax Expense (GL 8010-8099)'],
                ['priorRevenue', 'Prior Period Revenue'],
                ['priorCogs', 'Prior Period COGS'],
                ['priorOperatingExpenses', 'Prior Period OpEx'],
                ['priorNetProfit', 'Prior Period Net Profit'],
                ['cashAndEquivalents', 'Unrestricted Cash (GL 1010-1020)'],
                ['restrictedCashNonCurrent', 'Restricted Cash Non-Current (GL 1030)'],
                ['accountsReceivable', 'Net Trade Receivables (GL 1110-1120)'],
                ['inventory', 'Net Inventory (GL 1210-1240)'],
                ['otherCurrentAssets', 'Other Current Assets (GL 1150/1310)'],
                ['fixedAssets', 'Fixed / Non-Current Assets'],
                ['accountsPayable', 'Trade Payables (GL 2010)'],
                ['shortTermDebt', 'Short-Term Debt'],
                ['otherCurrentLiabilities', 'Other Current Liabilities'],
                ['longTermDebt', 'Long-Term Debt (GL 2510)'],
                ['totalEquity', 'Total Shareholders Equity'],
                ['operatingCashFlow', 'Operating Cash Flow'],
                ['capitalExpenditures', 'Capital Expenditures (CapEx)'],
                ['topCustomerRevenueSharePct', 'Top Customer Share (%)'],
              ] as [keyof FinancialDatasetInput, string][]
            ).map(([key, label]) => (
              <div key={key}>
                <label htmlFor={`fin-${key}`} className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {label}
                </label>
                <input
                  id={`fin-${key}`}
                  type="number"
                  value={Number(financialDataset[key] ?? 0)}
                  onChange={(e) => updateNum(key, e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
