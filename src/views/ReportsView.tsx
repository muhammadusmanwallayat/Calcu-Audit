import React, { useState, useMemo } from 'react';
import {
  FileText,
  Download,
  Printer,
  Copy,
  BookmarkPlus,
  Search,
  FileSpreadsheet,
  FileJson,
  Table,
  ShieldCheck,
  AlertTriangle,
  GitBranch,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { analyzeFinancialDataset, runScenarioModel } from '../engines/financialAnalysis';
import {
  calculateISA320Materiality,
  validateTrialBalance,
  compileFinancialStatements,
  runISA240JournalTests,
  runISA530Sampling,
  reconcileBankAndLedger,
  calculateIFRS9ReceivablesECL,
  resolveAuthoritativeEclSummary,
  analyzePayables,
  analyzeIAS2Inventory,
  analyzeIAS16FixedAssets,
  evaluateCompletionGate,
  type TrialBalanceRow,
} from '../engines/audit';
import { buildAuthoritativeSnapshot, type AuthoritativeAjeRecord } from '../engines/authoritativeSnapshot';
import { CALCULATORS } from '../engines/calculators';
import { formatMoney, formatNumber } from '../engines/currency';
import {
  exportReportToPDF,
  exportReportToExcel,
  exportTableToCSV,
  exportPayloadToJSON,
  copyTextToClipboard,
  type UnifiedReportPayload,
} from '../engines/exportEngine';
import { validateBeforeExport } from '../engines/exportSanityGate';

type ReportCategory =
  | 'Calculator & Modelling'
  | 'Financial Intelligence'
  | 'Audit Planning & Statements'
  | 'Substantive Audit Schedules'
  | 'Completion & Governance';

interface ReportDescriptor {
  id: string;
  name: string;
  category: ReportCategory;
  standardRef: string;
}

const REPORT_CATALOG: ReportDescriptor[] = [
  // Calculator & Modelling (2)
  { id: 'calc-result', name: 'Calculator Result Summary', category: 'Calculator & Modelling', standardRef: 'Decimal-Safe Engine' },
  { id: 'loan-amortization', name: 'Loan & Amortization Schedule Report', category: 'Calculator & Modelling', standardRef: 'IFRS 9 / Amortised Cost' },
  // Financial Intelligence (5)
  { id: 'financial-ratios', name: 'Financial Ratio Analysis Report', category: 'Financial Intelligence', standardRef: 'Corporate Finance' },
  { id: 'cash-flow-liquidity', name: 'Cash Flow & Liquidity Diagnostic', category: 'Financial Intelligence', standardRef: 'IAS 7 / Treasury' },
  { id: 'financial-health', name: 'Financial Health Diagnostic Report', category: 'Financial Intelligence', standardRef: 'Threshold Engine' },
  { id: 'recommendations', name: 'Structured Recommendations Report', category: 'Financial Intelligence', standardRef: '10-Point Action Plan' },
  { id: 'scenario-comparison', name: 'Scenario Stress-Test Comparison', category: 'Financial Intelligence', standardRef: 'Baseline vs. Scenario' },
  // Audit Planning & Statements (5)
  { id: 'audit-planning', name: 'Audit Planning & Risk Assessment', category: 'Audit Planning & Statements', standardRef: 'ISA 300 / ISA 315' },
  { id: 'isa-320-materiality', name: 'ISA 320 Materiality Memorandum', category: 'Audit Planning & Statements', standardRef: 'ISA 320' },
  { id: 'trial-balance', name: 'Trial Balance Validation & Mapping', category: 'Audit Planning & Statements', standardRef: 'ISA 500' },
  { id: 'compiled-fs', name: 'Compiled Financial Statements (IS & BS)', category: 'Audit Planning & Statements', standardRef: 'IAS 1 / IFRS' },
  { id: 'gl-summary', name: 'General Ledger & Account Movement Summary', category: 'Audit Planning & Statements', standardRef: 'ISA 500' },
  // Substantive Audit Schedules (8)
  { id: 'bank-recon', name: 'Bank Reconciliation Schedule', category: 'Substantive Audit Schedules', standardRef: 'ISA 505' },
  { id: 'ar-ifrs9', name: 'Receivables Aging & IFRS 9 ECL Report', category: 'Substantive Audit Schedules', standardRef: 'IFRS 9' },
  { id: 'ap-cutoff', name: 'Accounts Payable & Cut-Off Analysis', category: 'Substantive Audit Schedules', standardRef: 'ISA 500 / Completeness' },
  { id: 'inventory-ias2', name: 'Inventory Valuation & IAS 2 NRV Report', category: 'Substantive Audit Schedules', standardRef: 'IAS 2' },
  { id: 'fixed-assets-ias16', name: 'Fixed Asset Register & IAS 16 Depreciation', category: 'Substantive Audit Schedules', standardRef: 'IAS 16' },
  { id: 'isa-240-journals', name: 'ISA 240 Journal Entry Testing Report', category: 'Substantive Audit Schedules', standardRef: 'ISA 240' },
  { id: 'isa-520-analytical', name: 'ISA 520 Analytical Review Variances', category: 'Substantive Audit Schedules', standardRef: 'ISA 520' },
  { id: 'isa-530-sampling', name: 'ISA 530 Reproducible Audit Sampling Report', category: 'Substantive Audit Schedules', standardRef: 'ISA 530' },
  // Completion & Governance (5)
  { id: 'audit-findings', name: 'Audit Findings & Management Letter', category: 'Completion & Governance', standardRef: 'ISA 260 / ISA 450' },
  { id: 'aje-schedule', name: 'Adjusting Journal Entry (AJE) Report', category: 'Completion & Governance', standardRef: 'ISA 450 / Double-Entry' },
  { id: 'covenant-compliance', name: 'Covenant Compliance Report', category: 'Completion & Governance', standardRef: 'IAS 1.74 / ASC 470' },
  { id: 'completion-signoff', name: 'Engagement Completion & Sign-Off Report', category: 'Completion & Governance', standardRef: 'ISA 220 / ISQM 1' },
  { id: 'final-audit-report', name: 'Final Audit Report (Illustrative ISA 700/705)', category: 'Completion & Governance', standardRef: 'ISA 700 / ISA 705 / ISA 570' },
];

export function ReportsView() {
  const {
    currency,
    savedCalculations,
    financialDataset,
    engagements,
    activeEngagementId,
    activeAuditPackMeta,
    activeParsedAuditPack,
    materiality,
    trialBalance,
    journals,
    samplingPop,
    bankEndingBalance,
    ledgerEndingBalance,
    bankTxs,
    ledgerTxs,
    receivables,
    bookedArAllowance,
    eclAgingMatrix,
    payables,
    inventory,
    fixedAssets,
    covenantBreaches,
    workingPapers,
    findings,
    saveReport,
    notify,
  } = useWorkspace();

  const [selectedReportId, setSelectedReportId] = useState<string>('financial-ratios');
  const [searchQuery, setSearchQuery] = useState('');
  const [includeMethodology, setIncludeMethodology] = useState(true);
  const [includeTables, setIncludeTables] = useState(true);
  const [includeFindings, setIncludeFindings] = useState(true);
  const [showLineageDrawer, setShowLineageDrawer] = useState(false);
  const [selectedLineageKey, setSelectedLineageKey] = useState<string>('revenue');

  const activeEngagement = engagements.find((e) => e.id === activeEngagementId) ?? engagements[0];
  const today = new Date().toISOString().slice(0, 10);

  const authoritativeSnapshot = useMemo(() => {
    const cur = activeEngagement?.reportingCurrency || currency;
    const org = activeEngagement?.clientName || financialDataset.entityName;
    const period = activeEngagement ? `FY Ended ${activeEngagement.reportingPeriodEnd}` : financialDataset.periodLabel;
    const structuredAjes: AuthoritativeAjeRecord[] = (activeParsedAuditPack?.structuredAjes || []).map((a) => {
      const amt = Math.abs(
        a.pbtImpact || a.cashImpact || a.nonCurrentAssetsImpact || a.arImpact || a.apImpact || 0
      );
      const debitGl = a.glAccounts[0] || '6010 Operating Expenses';
      const creditGl = a.glAccounts[1] || '2010 Trade Payables';
      const mappedLines =
        a.adjustmentLines && a.adjustmentLines.length >= 2
          ? a.adjustmentLines.map((ln) => ({
              accountCode: ln.accountCode,
              accountName: ln.accountName,
              fsCategory: (ln.fsCategory || 'Operating Expenses') as TrialBalanceRow['fsCategory'],
              debit: ln.debit,
              credit: ln.credit,
            }))
          : [
              {
                accountCode: debitGl.split(/\s+/)[0] || '6010',
                accountName: debitGl,
                fsCategory: (a.pbtImpact < 0 ? 'Operating Expenses' : 'Other Current Assets') as TrialBalanceRow['fsCategory'],
                debit: amt,
                credit: 0,
              },
              {
                accountCode: creditGl.split(/\s+/)[0] || '2010',
                accountName: creditGl,
                fsCategory: 'Other Current Liabilities' as TrialBalanceRow['fsCategory'],
                debit: 0,
                credit: amt,
              },
            ];
      return {
        id: a.id,
        reference: a.id,
        title: a.title,
        reason: a.rationale || a.title,
        applicableStandard: a.standardRef || 'IFRS / IAS',
        status: a.status === 'Booked' ? 'Posted' : 'Proposed',
        sourceScheduleLabel: a.status,
        isClassificationOnly: Math.abs(a.pbtImpact || 0) < 0.01,
        period,
        currency: cur,
        evidenceRef: a.id,
        lines: mappedLines,
      };
    });

    return buildAuthoritativeSnapshot({
      engagementRef: activeEngagement?.reference || 'ENG-ACTIVE',
      entityName: org,
      reportingPeriod: period,
      currency: cur,
      framework: 'IFRS_ISA',
      sourceFileName: activeAuditPackMeta?.sourceFileName || `${org} Trial Balance`,
      sourceSheetOrPage: 'Trial Balance',
      extractionMethod: activeAuditPackMeta ? 'Spreadsheet Cell Reader' : 'Deterministic Parser',
      trialBalance,
      ajes: structuredAjes,
      materiality,
      findings,
    });
  }, [activeEngagement, currency, financialDataset, activeParsedAuditPack, activeAuditPackMeta, trialBalance, materiality, findings]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return REPORT_CATALOG;
    return REPORT_CATALOG.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.standardRef.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const payload = useMemo<UnifiedReportPayload>(() => {
    const cur = activeEngagement?.reportingCurrency || currency;
    const org = activeEngagement?.clientName || financialDataset.entityName;
    const period = activeEngagement ? `FY Ended ${activeEngagement.reportingPeriodEnd}` : financialDataset.periodLabel;
    const finAnalysis = analyzeFinancialDataset(financialDataset);
    const matCalc = calculateISA320Materiality(materiality);
    const tbVal = validateTrialBalance(trialBalance);
    const compiledFS = compileFinancialStatements(trialBalance);
    const jFlags = runISA240JournalTests(journals, matCalc.performanceMateriality);
    const sampleRes = runISA530Sampling(samplingPop, 'Monetary-Unit (MUS)', 5, 2026);
    const bankRecon = reconcileBankAndLedger(bankTxs, ledgerTxs, bankEndingBalance, ledgerEndingBalance);
    const arEcl = calculateIFRS9ReceivablesECL(receivables, undefined, bookedArAllowance);
    const authoritativeEcl = resolveAuthoritativeEclSummary(eclAgingMatrix, arEcl);
    const apRes = analyzePayables(payables);
    const invRes = analyzeIAS2Inventory(inventory);
    const faRes = analyzeIAS16FixedAssets(fixedAssets);
    const gate = evaluateCompletionGate({
      trialBalanceBalanced: tbVal.isBalanced,
      materialityDocumented: matCalc.overallMateriality > 0 && materiality.rationale.trim().length > 10,
      workingPapers,
      findings,
      requireIndependentReview: true,
    });

    const riskCount = finAnalysis.ratios.filter((r) => r.status === 'Risk').length;
    const watchCount = finAnalysis.ratios.filter((r) => r.status === 'Watch').length;
    const highPriorityRecs = finAnalysis.recommendations.filter((r) => r.priority === 'High').length;

    switch (selectedReportId) {
      case 'calc-result': {
        const latest = savedCalculations[0];
        return {
          reportType: 'Calculator Result Summary',
          title: latest ? `${latest.calculatorName} — Calculation Output` : 'Saved Calculator Portfolio Summary',
          organization: org,
          reportingPeriod: period,
          currency: latest?.currency || cur,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: latest
            ? `${latest.calculatorName} computed ${latest.primaryLabel}: ${latest.primaryValue}. ${latest.summary}`
            : `No saved calculations recorded yet. Open any of the 24 decimal-safe calculators and click Save to archive structured results here.`,
          purpose: 'Document deterministic financial calculator outputs with full formula traceability.',
          methodology: 'Computed using Decimal.js arbitrary-precision arithmetic across 24 verified financial calculators.',
          keyMetrics: latest
            ? [
                { label: 'Calculator', value: latest.calculatorName },
                { label: latest.primaryLabel, value: latest.primaryValue },
                { label: 'Currency', value: latest.currency },
                { label: 'Total Saved Calculations', value: String(savedCalculations.length) },
              ]
            : [
                { label: 'Available Calculators', value: String(CALCULATORS.length) },
                { label: 'Saved Records', value: '0' },
              ],
          tables: savedCalculations.length
            ? [
                {
                  title: 'Saved Calculation History',
                  headers: ['Calculator', 'Primary Metric', 'Result', 'Currency', 'Saved At'],
                  rows: savedCalculations.map((c) => [
                    c.calculatorName,
                    c.primaryLabel,
                    c.primaryValue,
                    c.currency,
                    c.createdAt.slice(0, 10),
                  ]),
                },
              ]
            : undefined,
          sourceReferences: ['CalcuAudit Decimal Engine (decimal.js)'],
        };
      }

      case 'loan-amortization': {
        const loanDef = CALCULATORS.find((c) => c.id === 'loan-amortization')!;
        const out = loanDef.compute(loanDef.exampleInputs, cur);
        return {
          reportType: 'Loan & Amortization Schedule Report',
          title: 'Loan & Debt Service Amortization Schedule',
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: out.interpretation,
          purpose: 'Provide periodic principal, interest, and closing debt balances for treasury and IFRS 9 schedule reconciliation.',
          methodology: `${loanDef.formulaLabel}: ${loanDef.formulaText}`,
          keyMetrics: [
            ...(out.primaryMetric ? [{ label: out.primaryMetric.label, value: out.primaryMetric.value }] : []),
            ...out.metrics.map((s) => ({ label: s.label, value: s.value })),
          ],
          tables:
            out.tableHeaders && out.tableRows
              ? [{ title: 'Amortization Schedule', headers: out.tableHeaders, rows: out.tableRows }]
              : undefined,
          assumptions: out.steps,
          sourceReferences: ['CalcuAudit Loan & Amortization Calculator'],
        };
      }

      case 'financial-ratios':
        return {
          reportType: 'Financial Ratio Analysis Report',
          title: `${financialDataset.entityName} — Financial Ratio Analysis`,
          organization: financialDataset.entityName,
          reportingPeriod: financialDataset.periodLabel,
          currency: financialDataset.currency,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `Evaluated ${finAnalysis.ratios.length} financial ratios on Revenue of ${formatMoney(finAnalysis.summary.revenue, financialDataset.currency)} and Net Profit of ${formatMoney(finAnalysis.summary.netProfit, financialDataset.currency)}. Detected ${riskCount} Risk and ${watchCount} Watch indicators requiring executive follow-up.`,
          purpose: 'Evaluate liquidity, profitability, leverage, solvency, and working-capital efficiency using standardized formulas.',
          methodology: 'Deterministic ratio calculation across 13 liquidity, margin, efficiency, cash flow, and leverage indicators.',
          keyMetrics: finAnalysis.ratios.slice(0, 8).map((r) => ({ label: r.name, value: `${r.formatted} (${r.status})` })),
          tables: [
            {
              title: 'Complete Financial Ratio Matrix',
              headers: ['Ratio', 'Category', 'Computed Value', 'Benchmark', 'Status'],
              rows: finAnalysis.ratios.map((r) => [r.name, r.category, r.formatted, r.benchmark, r.status]),
            },
          ],
          findings: finAnalysis.recommendations.map((p) => `[${p.priority}] ${p.problemIdentified}: ${p.relevantFigures}`),
          recommendations: finAnalysis.recommendations.map((p) => `${p.problemIdentified} — ${p.recommendedAction}`),
          sourceReferences: [`Financial Dataset: ${financialDataset.entityName} (${financialDataset.periodLabel})`],
        };

      case 'cash-flow-liquidity':
        return {
          reportType: 'Cash Flow & Liquidity Diagnostic',
          title: `${financialDataset.entityName} — Cash Flow & Liquidity Analysis`,
          organization: financialDataset.entityName,
          reportingPeriod: financialDataset.periodLabel,
          currency: financialDataset.currency,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `Cash balance of ${formatMoney(financialDataset.cashAndEquivalents, financialDataset.currency)} against current liabilities of ${formatMoney(finAnalysis.summary.totalCurrentLiabilities, financialDataset.currency)} yields a Current Ratio of ${finAnalysis.ratios.find((r) => r.id === 'current-ratio')?.formatted ?? 'N/A'} and Free Cash Flow of ${formatMoney(finAnalysis.summary.freeCashFlow, financialDataset.currency)}.`,
          purpose: 'Assess short-term solvency, working capital lock-up (DSO/DIO/DPO), and operating cash conversion.',
          methodology: 'Computed from balance sheet working capital components and operating cash flow statement.',
          keyMetrics: [
            { label: 'Cash & Equivalents', value: formatMoney(financialDataset.cashAndEquivalents, financialDataset.currency) },
            { label: 'Operating Cash Flow', value: formatMoney(financialDataset.operatingCashFlow, financialDataset.currency) },
            { label: 'Free Cash Flow', value: formatMoney(finAnalysis.summary.freeCashFlow, financialDataset.currency) },
            { label: 'Working Capital', value: formatMoney(finAnalysis.summary.workingCapital, financialDataset.currency) },
            { label: 'Current Ratio', value: finAnalysis.ratios.find((r) => r.id === 'current-ratio')?.formatted ?? 'N/A' },
            { label: 'Quick Ratio', value: finAnalysis.ratios.find((r) => r.id === 'quick-ratio')?.formatted ?? 'N/A' },
          ],
          tables: [
            {
              title: 'Liquidity & Working Capital Indicators',
              headers: ['Indicator', 'Value', 'Benchmark', 'Explanation', 'Status'],
              rows: finAnalysis.ratios
                .filter((r) => r.category === 'Liquidity' || r.category === 'Efficiency' || r.category === 'Cash Flow')
                .map((r) => [r.name, r.formatted, r.benchmark, r.explanation, r.status]),
            },
          ],
          sourceReferences: ['CalcuAudit Financial Intelligence Workspace'],
        };

      case 'financial-health':
        return {
          reportType: 'Financial Health Diagnostic Report',
          title: `${financialDataset.entityName} — Financial Health Diagnostic`,
          organization: financialDataset.entityName,
          reportingPeriod: financialDataset.periodLabel,
          currency: financialDataset.currency,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `Diagnostic scan flagged ${finAnalysis.recommendations.length} threshold-triggered financial issues (${highPriorityRecs} High priority) across profitability, working capital, and solvency.`,
          purpose: 'Surface threshold-triggered financial health risks with transparent mathematical evidence.',
          methodology: 'Deterministic threshold evaluation across solvency, profitability, receivables aging, debt coverage, and cash conversion.',
          keyMetrics: [
            { label: 'Ratios in Risk Status', value: String(riskCount) },
            { label: 'Ratios in Watch Status', value: String(watchCount) },
            { label: 'High-Priority Findings', value: String(highPriorityRecs) },
            { label: 'EBITDA', value: formatMoney(finAnalysis.summary.ebitda, financialDataset.currency) },
          ],
          findings: finAnalysis.recommendations.map((p) => `[${p.priority}] ${p.problemIdentified}: ${p.relevantFigures}`),
          recommendations: finAnalysis.recommendations.map((p) => `${p.problemIdentified}: ${p.recommendedAction}`),
          sourceReferences: ['CalcuAudit Threshold Diagnostic Engine'],
        };

      case 'recommendations':
        return {
          reportType: 'Structured Recommendations Report',
          title: `${financialDataset.entityName} — Actionable Recommendations Plan`,
          organization: financialDataset.entityName,
          reportingPeriod: financialDataset.periodLabel,
          currency: financialDataset.currency,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `${finAnalysis.recommendations.length} evidence-backed improvement recommendations prioritized by financial risk severity.`,
          purpose: 'Translate quantitative diagnostic variances into sequenced executive actions with measurable KPIs.',
          methodology: '10-point structured recommendation framework linking problem, relevant figures, causes, impact, actions, and follow-up KPI.',
          keyMetrics: [
            { label: 'Active Action Plans', value: String(finAnalysis.recommendations.length) },
            { label: 'High-Priority Actions', value: String(highPriorityRecs) },
          ],
          tables: [
            {
              title: 'Prioritized Management Action Matrix',
              headers: ['Problem Identified', 'Priority', 'Financial Impact', 'Recommended Action', 'Follow-Up KPI'],
              rows: finAnalysis.recommendations.map((p) => [
                p.problemIdentified,
                p.priority,
                p.financialImpact,
                p.recommendedAction,
                p.followUpMetric,
              ]),
            },
          ],
          sourceReferences: ['CalcuAudit 10-Point Recommendation Engine'],
        };

      case 'scenario-comparison': {
        const scenarioRows = runScenarioModel(financialDataset, {
          revenueChangePct: 5,
          priceChangePct: 4,
          cogsChangePct: -2,
          opexChangePct: -3,
          debtReductionAmount: 150000,
          dsoImprovementDays: 12,
        });
        const netRow = scenarioRows.find((r) => r.metric === 'Net Profit');
        const ocfRow = scenarioRows.find((r) => r.metric.includes('Operating Cash Flow'));
        return {
          reportType: 'Scenario Stress-Test Comparison',
          title: `${financialDataset.entityName} — Turnaround Scenario Comparison`,
          organization: financialDataset.entityName,
          reportingPeriod: financialDataset.periodLabel,
          currency: financialDataset.currency,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `Applying +5% volume, +4% pricing, -2% COGS, -3% OpEx, 12-day DSO reduction, and ${formatMoney(150000, financialDataset.currency)} debt paydown changes Net Profit by ${formatMoney(netRow?.delta ?? 0, financialDataset.currency)} and Operating Cash Flow by ${formatMoney(ocfRow?.delta ?? 0, financialDataset.currency)}.`,
          purpose: 'Quantify P&L, margin, and cash flow sensitivity under disciplined operating and working capital adjustments.',
          methodology: 'Baseline vs. Scenario delta engine applying multiplicative volume/pricing and working capital release formulas.',
          keyMetrics: scenarioRows.slice(0, 6).map((r) => ({
            label: `${r.metric} Delta`,
            value: r.isPercent ? `${r.delta >= 0 ? '+' : ''}${r.delta.toFixed(2)} pp` : formatMoney(r.delta, financialDataset.currency),
          })),
          tables: [
            {
              title: 'Baseline vs. Scenario Financial Comparison',
              headers: ['Metric', 'Baseline', 'Scenario', 'Delta', 'Delta %'],
              rows: scenarioRows.map((r) => [
                r.metric,
                r.isPercent ? `${r.baseline.toFixed(2)}%` : formatNumber(r.baseline, 2),
                r.isPercent ? `${r.scenario.toFixed(2)}%` : formatNumber(r.scenario, 2),
                r.isPercent ? `${r.delta.toFixed(2)} pp` : formatNumber(r.delta, 2),
                r.deltaPct !== null ? `${r.deltaPct.toFixed(2)}%` : '—',
              ]),
            },
          ],
          sourceReferences: ['CalcuAudit Scenario Modelling Engine'],
        };
      }

      case 'audit-planning':
        return {
          reportType: 'Audit Planning & Risk Assessment',
          title: `${activeEngagement?.reference || 'Engagement'} — Audit Planning Memorandum`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `Statutory planning memorandum for ${org} (${activeEngagement?.accountingFramework || 'IFRS'} / ${activeEngagement?.auditingStandards || 'ISA (IAASB)'}). Engagement Partner: ${activeEngagement?.partnerName}. Overall materiality set at ${formatMoney(matCalc.overallMateriality, cur)}.`,
          purpose: 'Document engagement scope, team roles, independence, inherent risk areas, and materiality thresholds under ISA 300 & ISA 315.',
          methodology: 'ISA 300 planning and ISA 320 materiality calculation linked to engagement working paper register.',
          keyMetrics: [
            { label: 'Engagement Reference', value: activeEngagement?.reference || 'N/A' },
            { label: 'Engagement Partner', value: activeEngagement?.partnerName || 'N/A' },
            { label: 'Overall Materiality', value: formatMoney(matCalc.overallMateriality, cur) },
            { label: 'Performance Materiality', value: formatMoney(matCalc.performanceMateriality, cur) },
            { label: 'Active Working Papers', value: String(workingPapers.length) },
          ],
          tables: [
            {
              title: 'Engagement Team & Segregation of Duties',
              headers: ['Member Name', 'Email', 'Assigned Role'],
              rows: (activeEngagement?.teamMembers || []).map((m) => [m.name, m.email, m.role]),
            },
          ],
          sourceReferences: ['ISA 300', 'ISA 315', 'ISA 320'],
        };

      case 'isa-320-materiality':
        return {
          reportType: 'ISA 320 Materiality Memorandum',
          title: `${activeEngagement?.reference || 'Engagement'} — ISA 320 Materiality Determination`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Reviewed & Approved',
          executiveSummary: `Overall Materiality determined at ${formatMoney(matCalc.overallMateriality, cur)} (${materiality.overallPct}% of ${materiality.benchmark} = ${formatMoney(materiality.benchmarkAmount, cur)}). Performance Materiality set at ${formatMoney(matCalc.performanceMateriality, cur)} (${materiality.performancePctOfOverall}%) and Clearly Trivial Threshold at ${formatMoney(matCalc.clearlyTrivialThreshold, cur)} (${materiality.trivialPctOfOverall}%).`,
          purpose: 'Establish quantitative thresholds governing audit sampling, analytical variance thresholds, and uncorrected misstatement evaluation.',
          methodology: 'ISA 320 benchmark percentage computation using decimal-safe precision.',
          keyMetrics: [
            { label: 'Selected Benchmark', value: `${materiality.benchmark} (${formatMoney(materiality.benchmarkAmount, cur)})` },
            { label: 'Overall Materiality', value: formatMoney(matCalc.overallMateriality, cur) },
            { label: 'Performance Materiality', value: formatMoney(matCalc.performanceMateriality, cur) },
            { label: 'Clearly Trivial Threshold', value: formatMoney(matCalc.clearlyTrivialThreshold, cur) },
          ],
          assumptions: [materiality.rationale],
          sourceReferences: ['ISA 320 — Materiality in Planning and Performing an Audit', 'WP A-100'],
        };

      case 'trial-balance':
        return {
          reportType: 'Trial Balance Validation & Mapping',
          title: `${org} — Trial Balance Validation Schedule`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: tbVal.isBalanced ? 'Prepared' : 'Draft — Unreviewed',
          executiveSummary: `Trial balance comprises ${trialBalance.length} accounts with Total Debits of ${formatMoney(tbVal.totalDebits, cur)} and Total Credits of ${formatMoney(tbVal.totalCredits, cur)}. Variance: ${formatMoney(tbVal.difference, cur)} (${tbVal.isBalanced ? 'BALANCED' : 'OUT OF BALANCE — REQUIRES CLIENT CORRECTION'}).`,
          purpose: 'Verify mathematical equilibrium and financial statement line mapping without silent auto-balancing.',
          methodology: 'Exact Decimal.js debit/credit summation, duplicate account code verification, and FS category mapping check.',
          keyMetrics: [
            { label: 'Total Debits', value: formatMoney(tbVal.totalDebits, cur) },
            { label: 'Total Credits', value: formatMoney(tbVal.totalCredits, cur) },
            { label: 'Out-of-Balance Variance', value: formatMoney(tbVal.difference, cur) },
            { label: 'Duplicate Account Codes', value: String(tbVal.duplicateAccountCodes.length) },
            { label: 'Unmapped Accounts', value: String(tbVal.unmappedAccounts.length) },
          ],
          tables: [
            {
              title: 'Mapped Trial Balance Lead Schedule',
              headers: ['Code', 'Account Name', 'FS Category', 'Debit', 'Credit'],
              rows: trialBalance.map((r) => [
                r.accountCode,
                r.accountName,
                r.fsCategory,
                formatNumber(r.debit, 2),
                formatNumber(r.credit, 2),
              ]),
            },
          ],
          sourceReferences: ['Helvetia_Trial_Balance_FY2026.xlsx', 'ISA 500'],
        };

      case 'compiled-fs': {
        const bsDiff = Number((compiledFS.totalAssets - compiledFS.totalLiabilitiesAndEquity).toFixed(2));
        const revLine = compiledFS.statementOfProfitOrLoss.find((l) => l.lineItem === 'Revenue')?.currentAmount ?? 0;
        return {
          reportType: 'Compiled Financial Statements (IS & BS)',
          title: `${org} — Compiled Profit or Loss & Financial Position`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: Math.abs(bsDiff) <= 0.01 ? 'Prepared' : 'Draft — Unreviewed',
          executiveSummary: `Compiled Revenue of ${formatMoney(revLine, cur)} and Net Profit of ${formatMoney(compiledFS.netProfit, cur)}. Statement of Financial Position Total Assets (${formatMoney(compiledFS.totalAssets, cur)}) vs Liabilities & Equity (${formatMoney(compiledFS.totalLiabilitiesAndEquity, cur)}) difference: ${formatMoney(bsDiff, cur)}.`,
          purpose: 'Present trial-balance-compiled primary financial statements with transparent Net Profit roll-forward into equity.',
          methodology: 'Direct aggregation of mapped Trial Balance lines under IAS 1 structure.',
          keyMetrics: [
            { label: 'Total Revenue', value: formatMoney(revLine, cur) },
            { label: 'Net Profit', value: formatMoney(compiledFS.netProfit, cur) },
            { label: 'Total Assets', value: formatMoney(compiledFS.totalAssets, cur) },
            { label: 'Total Liabilities & Equity', value: formatMoney(compiledFS.totalLiabilitiesAndEquity, cur) },
          ],
          tables: [
            {
              title: 'Statement of Profit or Loss',
              headers: ['Line Item', `Current (${cur})`, `Prior (${cur})`, 'Variance'],
              rows: compiledFS.statementOfProfitOrLoss.map((l) => [
                l.lineItem,
                formatNumber(l.currentAmount, 2),
                formatNumber(l.priorAmount, 2),
                formatNumber(l.variance, 2),
              ]),
            },
            {
              title: 'Statement of Financial Position',
              headers: ['Line Item', 'Section', `Current (${cur})`, `Prior (${cur})`],
              rows: compiledFS.statementOfFinancialPosition.map((l) => [
                l.lineItem,
                l.section,
                formatNumber(l.currentAmount, 2),
                formatNumber(l.priorAmount, 2),
              ]),
            },
          ],
          sourceReferences: ['IAS 1 — Presentation of Financial Statements'],
        };
      }

      case 'gl-summary':
        return {
          reportType: 'General Ledger & Account Movement Summary',
          title: `${org} — General Ledger & YoY Account Movement`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `Year-over-year net balance comparison across ${trialBalance.length} general ledger accounts against prior-year audited closing balances.`,
          purpose: 'Support account movement reconciliation and identify material YoY balance shifts.',
          methodology: 'Current Year Net Balance (Debit - Credit) compared against Prior Year Net Balance.',
          keyMetrics: [
            { label: 'Active GL Accounts', value: String(trialBalance.length) },
            { label: 'Journal Entries Tested', value: String(journals.length) },
          ],
          tables: [
            {
              title: 'GL Account Movement Schedule',
              headers: ['Code', 'Account', 'CY Net', 'PY Net', 'Movement'],
              rows: trialBalance.map((r) => {
                const cy = r.debit - r.credit;
                const py = r.priorYearNet ?? 0;
                return [r.accountCode, r.accountName, formatNumber(cy, 2), formatNumber(py, 2), formatNumber(cy - py, 2)];
              }),
            },
          ],
          sourceReferences: ['General Ledger Extract FY2026'],
        };

      case 'bank-recon': {
        const unmatchedLedgerCount = bankRecon.outstandingPayments.length + bankRecon.depositsInTransit.length;
        return {
          reportType: 'Bank Reconciliation Schedule',
          title: `${org} — Cash & Bank Reconciliation Schedule`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: bankRecon.suggestedMatches.length > 0 ? 'Draft — Unreviewed' : 'Prepared',
          executiveSummary: `${bankRecon.exactMatches.length} exact matches confirmed, ${bankRecon.suggestedMatches.length} timing suggestion(s) requiring manual verification (never auto-verified), ${bankRecon.unmatchedBank.length} unmatched bank item(s), and ${unmatchedLedgerCount} outstanding ledger item(s).`,
          purpose: 'Reconcile bank statement activity to general ledger cash entries under ISA 500 & ISA 505.',
          methodology: 'Deterministic reference+date+amount exact matching; tolerance items flagged explicitly as unverified suggestions.',
          keyMetrics: [
            { label: 'Exact Matches', value: String(bankRecon.exactMatches.length) },
            { label: 'Suggestions Requiring Review', value: String(bankRecon.suggestedMatches.length) },
            { label: 'Unmatched Bank Items', value: String(bankRecon.unmatchedBank.length) },
            { label: 'Outstanding Ledger Items', value: String(unmatchedLedgerCount) },
            { label: 'Unreconciled Difference', value: formatMoney(bankRecon.unreconciledDifference, cur) },
          ],
          tables: [
            {
              title: 'Unmatched Bank & Outstanding Ledger Items',
              headers: ['Source', 'Date', 'Reference', 'Description', 'Amount'],
              rows: [
                ...bankRecon.unmatchedBank.map((b) => ['Bank Statement', b.date, b.reference, b.description, formatNumber(b.amount, 2)]),
                ...bankRecon.depositsInTransit.map((l) => ['Deposit in Transit', l.date, l.reference, l.description, formatNumber(l.amount, 2)]),
                ...bankRecon.outstandingPayments.map((l) => ['Outstanding Payment', l.date, l.reference, l.description, formatNumber(l.amount, 2)]),
              ],
            },
          ],
          sourceReferences: ['UBS_Operating_Statement_Dec2026.pdf', 'WP B-200'],
        };
      }

      case 'ar-ifrs9': {
        const effRate =
          authoritativeEcl.totalGross > 0
            ? (authoritativeEcl.auditorEcl / authoritativeEcl.totalGross) * 100
            : 0;
        return {
          reportType: 'Receivables Aging & IFRS 9 ECL Report',
          title: `${org} — Trade Receivables Aging & IFRS 9 Provision Matrix`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `Gross Trade Receivables of ${formatMoney(authoritativeEcl.totalGross, cur)} carry a simplified-approach IFRS 9 lifetime Expected Credit Loss (ECL) provision of ${formatMoney(authoritativeEcl.auditorEcl, cur)} (${effRate.toFixed(2)}% effective loss rate) versus client booked allowance of ${formatMoney(authoritativeEcl.clientEcl, cur)} (Shortfall: ${formatMoney(authoritativeEcl.shortfall, cur)}).`,
          purpose: 'Assess recoverability of trade receivables and compute transparent IFRS 9 simplified provision matrix allowance.',
          methodology: 'Aging buckets applied with transparent simplified lifetime loss rates via Decimal.js.',
          keyMetrics: [
            { label: 'Gross Trade Receivables', value: formatMoney(authoritativeEcl.totalGross, cur) },
            {
              label: 'IFRS 9 Receivables ECL',
              value:
                authoritativeEcl.shortfall > 0
                  ? `${formatMoney(authoritativeEcl.auditorEcl, cur)} (Shortfall: ${formatMoney(authoritativeEcl.shortfall, cur)})`
                  : formatMoney(authoritativeEcl.auditorEcl, cur),
            },
            { label: 'Client Booked Allowance', value: formatMoney(authoritativeEcl.clientEcl, cur) },
            { label: 'Net Carrying Receivables', value: formatMoney(authoritativeEcl.netCarryingAmount, cur) },
            { label: 'Effective Loss Rate', value: `${effRate.toFixed(2)}%` },
          ],
          tables: [
            eclAgingMatrix.length > 0
              ? {
                  title: 'IFRS 9 Simplified ECL Aging Matrix',
                  headers: ['Aging Bucket', 'Gross Balance', 'Client %', 'Client ECL', 'Auditor %', 'Auditor ECL', 'Shortfall'],
                  rows: eclAgingMatrix.map((b) => [
                    b.bucket_label,
                    formatMoney(b.gross_ar, cur),
                    `${b.client_ecl_pct.toFixed(1)}%`,
                    formatMoney(b.client_ecl, cur),
                    `${b.auditor_ecl_pct.toFixed(1)}%`,
                    formatMoney(b.auditor_ecl, cur),
                    formatMoney(b.shortfall > 0 ? b.shortfall : Math.max(0, b.auditor_ecl - b.client_ecl), cur),
                  ]),
                }
              : {
                  title: 'IFRS 9 Simplified ECL Aging Matrix',
                  headers: ['Aging Bucket', 'Invoices', 'Gross Balance', 'Loss Rate %', 'ECL Provision'],
                  rows: arEcl.buckets.map((b) => [
                    b.bucket,
                    b.count,
                    formatMoney(b.grossAmount, cur),
                    `${b.lossRatePct}%`,
                    formatMoney(b.expectedCreditLoss, cur),
                  ]),
                },
          ],
          sourceReferences: ['IFRS 9 — Financial Instruments (Simplified ECL Matrix)'],
        };
      }

      case 'ap-cutoff': {
        const unrecTotal = apRes.unrecordedLiabilityCandidates.reduce((sum, i) => sum + i.amount, 0);
        return {
          reportType: 'Accounts Payable & Cut-Off Analysis',
          title: `${org} — Payables Completeness, Duplicate & Cut-Off Testing`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `Total Payables of ${formatMoney(apRes.totalPayables, cur)} reviewed across ${payables.length} supplier invoices. Flagged ${apRes.duplicateAlerts.length} potential duplicate invoice record(s) and ${apRes.unrecordedLiabilityCandidates.length} post-period disbursement(s) relating to prior-period services.`,
          purpose: 'Test completeness of liabilities and detect duplicate supplier billings or unrecorded cutoff obligations.',
          methodology: 'Deterministic supplier+amount duplicate matching and post-cutoff service period disbursement inspection.',
          keyMetrics: [
            { label: 'Total Trade Payables', value: formatMoney(apRes.totalPayables, cur) },
            { label: 'Potential Duplicate Alerts', value: String(apRes.duplicateAlerts.length) },
            { label: 'Unrecorded Liability Candidates', value: String(apRes.unrecordedLiabilityCandidates.length) },
            { label: 'Unrecorded Cutoff Exposure', value: formatMoney(unrecTotal, cur) },
          ],
          tables: [
            {
              title: 'Supplier Payables Register',
              headers: ['Supplier', 'Invoice #', 'Date', 'Amount', 'Cut-Off Flag'],
              rows: payables.map((p) => [
                p.supplier,
                p.invoiceNumber,
                p.invoiceDate,
                formatNumber(p.amount, 2),
                p.paidAfterPeriodEnd && p.servicePeriodPriorToCutoff ? 'Potential Unrecorded Liability' : 'Normal',
              ]),
            },
          ],
          sourceReferences: ['ISA 500 — Subsequent Disbursements Testing'],
        };
      }

      case 'inventory-ias2':
        return {
          reportType: 'Inventory Valuation & IAS 2 NRV Report',
          title: `${org} — Inventory Valuation, Negative Stock & IAS 2 NRV Testing`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `Total Cost carrying amount of ${formatMoney(invRes.totalCost, cur)} requires an IAS 2 lower-of-cost-or-NRV write-down of ${formatMoney(invRes.totalNrvWriteDown, cur)}. Detected ${invRes.negativeStock.length} negative stock SKU(s) and ${invRes.slowMoving.length} slow-moving SKU(s) (>180 days).`,
          purpose: 'Verify inventory valuation at the lower of cost and net realisable value under IAS 2.',
          methodology: 'SKU-level comparison of unit cost vs. NRV, negative quantity screening, and aging velocity filter.',
          keyMetrics: [
            { label: 'Gross Cost Value', value: formatMoney(invRes.totalCost, cur) },
            { label: 'IAS 2 NRV Write-Down', value: formatMoney(invRes.totalNrvWriteDown, cur) },
            { label: 'Adjusted Carrying Value', value: formatMoney(invRes.totalCarryingValue, cur) },
            { label: 'Negative Stock SKUs', value: String(invRes.negativeStock.length) },
          ],
          tables: [
            {
              title: 'Inventory Valuation & Exception Schedule',
              headers: ['SKU', 'Description', 'Qty', 'Unit Cost', 'NRV', 'Days Idle'],
              rows: inventory.map((i) => [i.sku, i.description, i.quantity, formatNumber(i.unitCost, 2), formatNumber(i.nrvPerUnit, 2), i.daysSinceLastMovement]),
            },
          ],
          sourceReferences: ['IAS 2 — Inventories'],
        };

      case 'fixed-assets-ias16':
        return {
          reportType: 'Fixed Asset Register & IAS 16 Depreciation',
          title: `${org} — Fixed Asset Register & Depreciation Recalculation`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `Independent IAS 16 recalculation across ${fixedAssets.length} asset classes produced expected depreciation of ${formatMoney(faRes.totalExpectedDep, cur)} versus client recorded ${formatMoney(faRes.totalClientDep, cur)} (variance: ${formatMoney(faRes.totalVariance, cur)}).`,
          purpose: 'Independently recalculate straight-line and reducing-balance depreciation charges and closing NBV under IAS 16.',
          methodology: 'Asset-level depreciation recalculation compared against client ledger charge.',
          keyMetrics: [
            { label: 'Total Historical Cost', value: formatMoney(faRes.totalCost, cur) },
            { label: 'Expected Depreciation', value: formatMoney(faRes.totalExpectedDep, cur) },
            { label: 'Client Recorded Dep.', value: formatMoney(faRes.totalClientDep, cur) },
            { label: 'Total Variance', value: formatMoney(faRes.totalVariance, cur) },
            { label: 'Closing Carrying Amount', value: formatMoney(faRes.totalCarryingAmount, cur) },
          ],
          tables: [
            {
              title: 'IAS 16 Depreciation Recalculation Schedule',
              headers: ['Asset ID', 'Asset Name', 'Method', 'Expected Dep.', 'Client Dep.', 'Variance', 'Closing NBV'],
              rows: faRes.schedule.map((r) => [
                r.assetId,
                r.name,
                r.method,
                formatNumber(r.expectedDepreciation, 2),
                formatNumber(r.clientDepRecorded, 2),
                formatNumber(r.variance, 2),
                formatNumber(r.closingCarryingAmount, 2),
              ]),
            },
          ],
          sourceReferences: ['IAS 16 — Property, Plant and Equipment'],
        };

      case 'isa-240-journals': {
        const highRiskCount = jFlags.filter((f) => f.severity === 'High').length;
        return {
          reportType: 'ISA 240 Journal Entry Testing Report',
          title: `${org} — ISA 240 Management Override & Journal Anomaly Testing`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `Tested ${journals.length} journal entries against ISA 240 risk rules. Flagged ${jFlags.length} anomalous journal(s) (${highRiskCount} High risk) based on post-close entries, weekend postings, round amounts, suspense counter-accounts, and duplicate patterns.`,
          purpose: 'Address the presumed risk of management override of controls through systematic journal entry testing under ISA 240.',
          methodology: 'Deterministic 7-rule anomaly scorer calibrated to Performance Materiality.',
          keyMetrics: [
            { label: 'Journals Tested', value: String(journals.length) },
            { label: 'Flagged Anomalies', value: String(jFlags.length) },
            { label: 'High-Risk Journals', value: String(highRiskCount) },
            { label: 'Performance Materiality', value: formatMoney(matCalc.performanceMateriality, cur) },
          ],
          tables: [
            {
              title: 'Flagged Journal Entries Schedule',
              headers: ['Journal ID', 'Date', 'Account', 'Amount', 'Severity', 'Triggered Rules'],
              rows: jFlags.map((f) => [
                f.entry.id,
                f.entry.postingDate,
                `${f.entry.accountCode} ${f.entry.accountName}`,
                formatNumber(f.entry.amount, 2),
                f.severity,
                f.riskIndicators.join('; '),
              ]),
            },
          ],
          sourceReferences: ['ISA 240 — Auditor Responsibilities Relating to Fraud', 'WP C-300'],
        };
      }

      case 'isa-520-analytical': {
        const variances = trialBalance
          .map((r) => {
            const cy = r.debit - r.credit;
            const py = r.priorYearNet ?? 0;
            const diff = cy - py;
            const pct = py !== 0 ? (diff / Math.abs(py)) * 100 : 0;
            return { ...r, cy, py, diff, pct, exceedsPM: Math.abs(diff) >= matCalc.performanceMateriality };
          })
          .filter((v) => Math.abs(v.diff) > 0);
        return {
          reportType: 'ISA 520 Analytical Review Variances',
          title: `${org} — ISA 520 Substantive Analytical Review`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `${variances.filter((v) => v.exceedsPM).length} accounts exceeded Performance Materiality (${formatMoney(matCalc.performanceMateriality, cur)}) in YoY movement and require documented management corroboration.`,
          purpose: 'Evaluate plausible relationships and investigate unusual year-over-year account fluctuations under ISA 520.',
          methodology: 'Account-by-account YoY variance compared against Performance Materiality threshold.',
          keyMetrics: [
            { label: 'Accounts Reviewed', value: String(trialBalance.length) },
            { label: 'Variances > Performance Materiality', value: String(variances.filter((v) => v.exceedsPM).length) },
            { label: 'Investigation Threshold', value: formatMoney(matCalc.performanceMateriality, cur) },
          ],
          tables: [
            {
              title: 'Material Account Variance Schedule',
              headers: ['Code', 'Account', 'CY Net', 'PY Net', 'Variance', 'Var %', 'Exceeds PM?'],
              rows: variances.map((v) => [
                v.accountCode,
                v.accountName,
                formatNumber(v.cy, 2),
                formatNumber(v.py, 2),
                formatNumber(v.diff, 2),
                `${v.pct.toFixed(1)}%`,
                v.exceedsPM ? 'INVESTIGATE' : 'Within Threshold',
              ]),
            },
          ],
          sourceReferences: ['ISA 520 — Analytical Procedures'],
        };
      }

      case 'isa-530-sampling':
        return {
          reportType: 'ISA 530 Reproducible Audit Sampling Report',
          title: `${org} — ISA 530 Monetary-Unit Sampling (MUS) Selection`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Prepared',
          executiveSummary: `Selected ${sampleRes.selectedItems.length} items from a population of ${sampleRes.populationCount} transactions (${formatMoney(sampleRes.populationValue, cur)}) using reproducible seed ${sampleRes.seed}, achieving ${sampleRes.coveragePct.toFixed(1)}% monetary coverage.`,
          purpose: 'Document reproducible audit sample selection parameters, seed, interval, and monetary coverage under ISA 530.',
          methodology: `Seeded deterministic ${sampleRes.method} (Seed: ${sampleRes.seed}).`,
          keyMetrics: [
            { label: 'Sampling Method', value: sampleRes.method },
            { label: 'Reproducible Seed', value: String(sampleRes.seed) },
            { label: 'Sample Size / Population', value: `${sampleRes.selectedItems.length} / ${sampleRes.populationCount}` },
            { label: 'Monetary Coverage', value: `${sampleRes.coveragePct.toFixed(1)}% (${formatMoney(sampleRes.selectedValue, cur)})` },
          ],
          tables: [
            {
              title: 'Selected Sample Items',
              headers: ['Item ID', 'Reference', 'Description', `Amount (${cur})`],
              rows: sampleRes.selectedItems.map((s) => [s.id, s.reference, s.description, formatNumber(s.amount, 2)]),
            },
          ],
          sourceReferences: ['ISA 530 — Audit Sampling'],
        };

      case 'audit-findings':
        return {
          reportType: 'Audit Findings & Management Letter',
          title: `${org} — Summary of Audit Findings & Proposed Adjustments`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Draft — Unreviewed',
          executiveSummary: `${findings.length} audit findings logged with cumulative quantitative impact of ${formatMoney(findings.reduce((s, f) => s + f.financialImpact, 0), cur)}. ${findings.filter((f) => f.status !== 'Adjusted / Resolved').length} finding(s) remain open pending final adjustment or evidence clearance.`,
          purpose: 'Communicate control deficiencies, misstatement exposures, and proposed adjusting entries to management and TCWG under ISA 260 & ISA 450.',
          methodology: 'Linked findings register tracking root cause, materiality comparison, and management response.',
          keyMetrics: [
            { label: 'Total Findings Logged', value: String(findings.length) },
            { label: 'High-Risk Findings', value: String(findings.filter((f) => f.riskClassification === 'High').length) },
            { label: 'Open / Unadjusted Items', value: String(findings.filter((f) => f.status !== 'Adjusted / Resolved').length) },
            { label: 'Aggregate Financial Impact', value: formatMoney(findings.reduce((s, f) => s + f.financialImpact, 0), cur) },
          ],
          tables: [
            {
              title: 'Audit Findings & Adjustments Schedule',
              headers: ['ID', 'Finding', 'Risk', 'Impact', 'Status', 'Evidence'],
              rows: findings.map((f) => [
                f.id,
                f.title,
                f.riskClassification,
                formatNumber(f.financialImpact, 2),
                f.status,
                f.evidenceRef,
              ]),
            },
          ],
          findings: findings.map((f) => `${f.id} [${f.riskClassification}]: ${f.rootCause}`),
          recommendations: findings.map((f) => `${f.id}: ${f.proposedAdjustment}`),
          sourceReferences: ['ISA 260', 'ISA 450'],
        };

      case 'aje-schedule': {
        const impacts = authoritativeSnapshot.ajeImpacts;
        const orig = authoritativeSnapshot.bases.ORIGINAL_UNADJUSTED;
        const full = authoritativeSnapshot.bases.FULLY_ADJUSTED_PRO_FORMA;
        return {
          reportType: 'Adjusting Journal Entry (AJE) Report',
          title: `${org} — Adjusting Journal Entries & 5-Basis Reconciliation`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Draft — Unreviewed',
          executiveSummary: `Tracks ${impacts.length} adjusting journal entries across the 9-state AJE lifecycle (${authoritativeSnapshot.snapshotId}). Original Unadjusted PBT: ${formatMoney(orig.profitBeforeTax, cur)}; Fully Adjusted Pro Forma PBT: ${formatMoney(full.profitBeforeTax, cur)}.`,
          purpose: 'Maintain strict separation between Draft, Proposed, Client-Accepted, Posted, and Unadjusted audit adjustments with full double-entry validation and P&L/Balance Sheet impact.',
          methodology: 'Deterministic Decimal.js journal validation enforcing Dr = Cr equality, status separation, and zero silent auto-balancing.',
          keyMetrics: [
            { label: 'Snapshot ID', value: authoritativeSnapshot.snapshotId },
            { label: 'Total AJEs Tracked', value: String(impacts.length) },
            { label: 'Original Unadjusted PBT', value: formatMoney(orig.profitBeforeTax, cur) },
            { label: 'Fully Adjusted Pro Forma PBT', value: formatMoney(full.profitBeforeTax, cur) },
            { label: 'Overall Materiality', value: formatMoney(matCalc.overallMateriality, cur) },
            { label: 'Reconciliation Exceptions', value: String(authoritativeSnapshot.reconciliationExceptions.length) },
          ],
          tables: [
            {
              title: 'Adjusting Journal Entry Schedule & Financial Impact',
              headers: ['Ref', 'Description', 'Standard', 'Status', 'Amount', 'PBT Impact', 'Asset Impact', 'Evidence'],
              rows:
                impacts.length > 0
                  ? impacts.map((a) => [
                      a.reference,
                      a.title,
                      a.applicableStandard,
                      a.status,
                      formatMoney(a.amount, cur),
                      formatMoney(a.pbtImpact, cur),
                      formatMoney(a.assetImpact, cur),
                      a.evidenceRef,
                    ])
                  : [['—', 'No structured AJEs uploaded for this engagement yet.', '—', '—', formatMoney(0, cur), formatMoney(0, cur), formatMoney(0, cur), '—']],
            },
          ],
          findings: authoritativeSnapshot.reconciliationExceptions.map((e) => `[${e.severity}] ${e.title}: ${e.explanation}`),
          sourceReferences: [authoritativeSnapshot.sourceFileName, 'ISA 450 — Evaluation of Misstatements'],
        };
      }

      case 'covenant-compliance': {
        const orig = authoritativeSnapshot.bases.ORIGINAL_UNADJUSTED;
        const full = authoritativeSnapshot.bases.FULLY_ADJUSTED_PRO_FORMA;
        return {
          reportType: 'Covenant Compliance Report',
          title: `${org} — Loan Covenant Testing & Debt Classification`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Draft — Unreviewed',
          executiveSummary: `Evaluates contractual loan covenants separately per reporting basis (${authoritativeSnapshot.frameworkLabel}). Documented covenant notices/breaches: ${covenantBreaches.length}. Unrestricted Cash: ${formatMoney(full.unrestrictedCash, cur)}; Long-Term Debt: ${formatMoney(full.longTermDebt, cur)}.`,
          purpose: 'Test contractual lender covenants against verified basis figures and determine current vs. non-current debt classification under IAS 1.69–76 / ASC 470.',
          methodology: 'Per-basis covenant evaluation without automatically deducting unverified liabilities from unrestricted cash unless supported by loan agreement terms.',
          keyMetrics: [
            { label: 'Unrestricted Cash (Original)', value: formatMoney(orig.unrestrictedCash, cur) },
            { label: 'Unrestricted Cash (Pro Forma)', value: formatMoney(full.unrestrictedCash, cur) },
            { label: 'Non-Current Restricted Cash', value: formatMoney(full.restrictedCashNonCurrent, cur) },
            { label: 'Long-Term Debt (Pro Forma)', value: formatMoney(full.longTermDebt, cur) },
            { label: 'Debt Reclassified Current', value: formatMoney(full.reclassifiedDebtCurrent, cur) },
            { label: 'Covenant Notices / Breaches', value: String(covenantBreaches.length) },
          ],
          tables: [
            {
              title: 'Documented Covenant Compliance & Classification Schedule',
              headers: ['Lender / Covenant', 'Contractual Threshold', 'Actual / Basis Figure', 'Status', 'Classification Impact'],
              rows:
                covenantBreaches.length > 0
                  ? covenantBreaches.map((c) => [
                      c.covenant,
                      c.required,
                      c.actual,
                      c.severity,
                      c.remediationNote,
                    ])
                  : [['No loan covenant breaches recorded', 'N/A', 'Compliant / Not Configured', 'PASS', 'No current reclassification required']],
            },
          ],
          sourceReferences: ['IAS 1.69–76 / ASC 470-10-45', authoritativeSnapshot.sourceFileName],
        };
      }

      case 'final-audit-report': {
        const op = authoritativeSnapshot.opinionSupport;
        const orig = authoritativeSnapshot.bases.ORIGINAL_UNADJUSTED;
        const full = authoritativeSnapshot.bases.FULLY_ADJUSTED_PRO_FORMA;
        return {
          reportType: 'Final Audit Report (Illustrative ISA 700/705)',
          title: `${org} — Illustrative Audit Opinion Decision Support & Final Report`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: 'Draft — Unreviewed',
          executiveSummary: `ILLUSTRATIVE DECISION SUPPORT ONLY — NOT A SIGNED STATUTORY AUDIT OPINION. Suggested opinion under ${authoritativeSnapshot.frameworkLabel}: ${op.suggestedOpinion} (${op.basisType}). ${op.decisionRationale}`,
          purpose: 'Synthesize validated financial statements, materiality, uncorrected misstatements, pervasiveness evaluation, and completion controls for Engagement Partner sign-off.',
          methodology: `Single Authoritative Snapshot (${authoritativeSnapshot.snapshotId}) with cross-report consistency verification (${authoritativeSnapshot.crossReportConsistency.checkedMetricsCount} metrics checked) and ISA 705 materiality + pervasiveness matrix.`,
          keyMetrics: [
            { label: 'Indicative Opinion (Support Only)', value: op.suggestedOpinion },
            { label: 'Basis Type', value: op.basisType },
            { label: 'Unadjusted Misstatements', value: `${formatMoney(op.materialityAssessment.unadjustedQuantitativeTotal, cur)} (${op.materialityAssessment.multipleOfOverallMateriality}x OM)` },
            { label: 'Pervasive Assessment', value: op.pervasivenessAssessment.isPervasive ? 'Pervasive' : 'Not Pervasive (Confined)' },
            { label: 'Cross-Report Consistency', value: authoritativeSnapshot.crossReportConsistency.allConsistent ? '100% ALIGNED' : 'BLOCKED (DISCREPANCY)' },
            { label: 'Original TB Balance', value: orig.tbBalanced ? `Balanced (${formatMoney(orig.tbTotalDebits, cur)})` : `Variance ${formatMoney(orig.tbVariance, cur)}` },
          ],
          tables: [
            {
              title: 'Reporting Basis Comparison (Authoritative Snapshot)',
              headers: ['Metric', '1. Original Unadjusted', '4. Fully Adjusted Pro Forma'],
              rows: [
                ['Revenue', formatMoney(orig.revenue, cur), formatMoney(full.revenue, cur)],
                ['Gross Profit', formatMoney(orig.grossProfit, cur), formatMoney(full.grossProfit, cur)],
                ['EBIT / Operating Profit', formatMoney(orig.ebit, cur), formatMoney(full.ebit, cur)],
                ['Profit Before Tax (PBT)', formatMoney(orig.profitBeforeTax, cur), formatMoney(full.profitBeforeTax, cur)],
                ['Net Profit', formatMoney(orig.netProfit, cur), formatMoney(full.netProfit, cur)],
                ['Total Assets', formatMoney(orig.totalAssets, cur), formatMoney(full.totalAssets, cur)],
                ['Total Liabilities', formatMoney(orig.totalLiabilities, cur), formatMoney(full.totalLiabilities, cur)],
                ['Total Equity', formatMoney(orig.totalEquity, cur), formatMoney(full.totalEquity, cur)],
              ],
            },
          ],
          findings: [...op.facts, op.pervasivenessAssessment.rationale],
          recommendations: [op.requiredPartnerReview],
          sourceReferences: [...op.relevantAuditingRequirements, ...op.relevantAccountingRequirements, authoritativeSnapshot.sourceFileName],
        };
      }

      case 'completion-signoff':
      default:
        return {
          reportType: 'Engagement Completion & Sign-Off Report',
          title: `${activeEngagement?.reference || 'Engagement'} — Completion Gate & Quality Sign-Off`,
          organization: org,
          reportingPeriod: period,
          currency: cur,
          generatedDate: today,
          reviewStatus: gate.canComplete ? 'Reviewed & Approved' : 'Draft — Unreviewed',
          executiveSummary: gate.canComplete
            ? `All ${gate.checks.length} mandatory completion controls passed. Engagement ${activeEngagement?.reference} satisfies sign-off prerequisites.`
            : `Completion gate BLOCKED: ${gate.checks.filter((c) => !c.passed).length} of ${gate.checks.length} mandatory quality controls have not been satisfied.`,
          purpose: 'Verify Trial Balance equilibrium, ISA 320 materiality documentation, independent working paper review (Preparer != Reviewer), and High-risk finding closure prior to sign-off.',
          methodology: 'Deterministic completion gate mirrored by server-side POST /api/audit/verify-completion enforcement.',
          keyMetrics: [
            { label: 'Completion Gate Status', value: gate.canComplete ? 'READY FOR SIGN-OFF' : 'BLOCKED' },
            { label: 'Controls Passed', value: `${gate.checks.filter((c) => c.passed).length} / ${gate.checks.length}` },
            { label: 'Working Papers Approved', value: `${workingPapers.filter((w) => w.status === 'Reviewed & Approved').length} / ${workingPapers.length}` },
          ],
          tables: [
            {
              title: 'Mandatory Completion Control Checklist',
              headers: ['Control Check', 'Result', 'Detail'],
              rows: gate.checks.map((c) => [c.label, c.passed ? 'PASSED' : 'BLOCKING', c.detail]),
            },
          ],
          sourceReferences: ['ISA 220 — Quality Management', 'POST /api/audit/verify-completion'],
        };
    }
  }, [
    selectedReportId,
    activeEngagement,
    currency,
    financialDataset,
    materiality,
    trialBalance,
    journals,
    samplingPop,
    bankEndingBalance,
    ledgerEndingBalance,
    bankTxs,
    ledgerTxs,
    receivables,
    bookedArAllowance,
    eclAgingMatrix,
    payables,
    inventory,
    fixedAssets,
    covenantBreaches,
    workingPapers,
    findings,
    savedCalculations,
    authoritativeSnapshot,
    today,
  ]);

  const exportSanityGate = useMemo(
    () =>
      validateBeforeExport({
        trialBalanceRows: trialBalance,
        currency: payload.currency,
        payload,
      }),
    [trialBalance, payload]
  );

  const exportablePayload = useMemo<UnifiedReportPayload>(
    () => ({
      ...payload,
      sanityGate: exportSanityGate,
    }),
    [payload, exportSanityGate]
  );

  const handleCopySummary = async () => {
    const lines = [
      `CALCUAUDIT REPORT — ${payload.title}`,
      `Organization: ${payload.organization} | Period: ${payload.reportingPeriod} | Currency: ${payload.currency}`,
      `Status: ${payload.reviewStatus}`,
      '',
      payload.executiveSummary,
      '',
      ...payload.keyMetrics.map((m) => `- ${m.label}: ${m.value}`),
    ];
    const ok = await copyTextToClipboard(lines.join('\n'));
    notify(ok ? 'success' : 'error', ok ? 'Report summary copied to clipboard.' : 'Clipboard copy failed.');
  };

  const handleExportCsv = () => {
    if (exportSanityGate.blocked) {
      notify(
        'error',
        `CSV export blocked by Pre-Export Sanity Gate: ${exportSanityGate.blockingIssues[0]?.message || exportSanityGate.summary}`
      );
      return;
    }
    const firstTable = payload.tables?.[0];
    if (firstTable) {
      exportTableToCSV(payload.reportType, firstTable.headers, firstTable.rows, exportSanityGate);
    } else {
      exportTableToCSV(
        payload.reportType,
        ['Metric', 'Value'],
        payload.keyMetrics.map((m) => [m.label, m.value]),
        exportSanityGate
      );
    }
    notify('success', `Exported ${payload.reportType} CSV.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 no-print">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-900 dark:text-blue-400">
            Unified Reporting &amp; Export Engine
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            Reports &amp; Exports ({REPORT_CATALOG.length} Live Templates)
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Every report compiles live figures from your calculators, Financial Analysis dataset, and Audit Suite schedules with PDF, Excel, CSV, JSON, and print output.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Catalog (4 cols) */}
        <div className="lg:col-span-4 space-y-3 no-print">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Filter ${REPORT_CATALOG.length} report types...`}
              className="w-full h-10 pl-9 pr-3 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 max-h-[680px] overflow-y-auto">
            {filteredCatalog.map((item) => {
              const active = item.id === selectedReportId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedReportId(item.id)}
                  className={`w-full text-left px-4 py-3 transition-colors flex items-start justify-between gap-2 ${
                    active
                      ? 'bg-blue-900/5 dark:bg-blue-950/40 text-blue-900 dark:text-blue-300'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <p className={`text-xs font-semibold truncate ${active ? 'text-blue-900 dark:text-blue-300' : ''}`}>
                      {item.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.category} · {item.standardRef}
                    </p>
                  </div>
                  <FileText className="w-4 h-4 shrink-0 text-slate-400 mt-0.5" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Live Preview & Export Bar (8 cols) */}
        <div className="lg:col-span-8 space-y-4">
          {/* Authoritative Snapshot, Cross-Report Consistency & Data Lineage Bar */}
          <div
            data-testid="reports-consistency-bar"
            className={`rounded-xl border p-4 no-print ${
              authoritativeSnapshot.crossReportConsistency.allConsistent &&
              !authoritativeSnapshot.crossReportConsistency.approvalBlocked
                ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/60'
                : 'bg-amber-50/80 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {authoritativeSnapshot.crossReportConsistency.allConsistent &&
                !authoritativeSnapshot.crossReportConsistency.approvalBlocked ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                )}
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Single Authoritative Snapshot ({authoritativeSnapshot.snapshotId}) ·{' '}
                    {authoritativeSnapshot.crossReportConsistency.allConsistent
                      ? `${authoritativeSnapshot.crossReportConsistency.checkedMetricsCount}/${authoritativeSnapshot.crossReportConsistency.checkedMetricsCount} Cross-Report Figures Aligned`
                      : `${authoritativeSnapshot.crossReportConsistency.discrepancies.length} Discrepancy Blocked`}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    11-Layer Immutable Lineage · Source: {authoritativeSnapshot.sourceFileName} ·{' '}
                    {authoritativeSnapshot.bases.ORIGINAL_UNADJUSTED.accountCount} GL Accounts ·{' '}
                    {authoritativeSnapshot.reconciliationExceptions.length} Open Exception(s)
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="toggle-lineage-drilldown"
                onClick={() => setShowLineageDrawer((v) => !v)}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <GitBranch className="w-3.5 h-3.5 text-blue-800 dark:text-blue-400" />
                Data Lineage Drill-Down
                {showLineageDrawer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {showLineageDrawer && (
              <div
                data-testid="reports-lineage-drawer"
                className="mt-4 pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-3"
              >
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(authoritativeSnapshot.lineageCatalog).map(([key, item]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedLineageKey(key)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        selectedLineageKey === key
                          ? 'bg-blue-900 text-white'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {item.metricLabel}: {formatMoney(item.value, authoritativeSnapshot.currency)}
                    </button>
                  ))}
                </div>
                {authoritativeSnapshot.lineageCatalog[selectedLineageKey] && (
                  <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {authoritativeSnapshot.lineageCatalog[selectedLineageKey].metricLabel} Lineage Trail
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Formula: {authoritativeSnapshot.lineageCatalog[selectedLineageKey].formula}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[11px] border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                            <th className="py-1.5 pr-3">Account Code</th>
                            <th className="py-1.5 pr-3">Original Description</th>
                            <th className="py-1.5 pr-3">Source File · Sheet · Row</th>
                            <th className="py-1.5 pr-3 text-right">Original</th>
                            <th className="py-1.5 pr-3 text-right">Adjustments</th>
                            <th className="py-1.5 text-right">Closing</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {authoritativeSnapshot.lineageCatalog[selectedLineageKey].sourceAccounts.map((acc) => (
                            <tr key={acc.accountCode}>
                              <td className="py-1.5 pr-3 font-mono font-semibold text-slate-900 dark:text-white">
                                {acc.accountCode}
                              </td>
                              <td className="py-1.5 pr-3 text-slate-700 dark:text-slate-300">{acc.accountName}</td>
                              <td className="py-1.5 pr-3 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                {acc.sourceRef}
                                {acc.adjustmentRefs.length > 0 ? ` · AJEs: ${acc.adjustmentRefs.join(', ')}` : ''}
                              </td>
                              <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                                {formatMoney(acc.originalBalance, authoritativeSnapshot.currency)}
                              </td>
                              <td className="py-1.5 pr-3 text-right font-mono tabular-nums text-blue-800 dark:text-blue-400">
                                {formatMoney(acc.adjustmentDelta, authoritativeSnapshot.currency)}
                              </td>
                              <td className="py-1.5 text-right font-mono font-semibold tabular-nums">
                                {formatMoney(acc.closingBalance, authoritativeSnapshot.currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pre-Export Accounting Sanity Gate Status */}
          <div
            data-testid="reports-sanity-gate-banner"
            className={`rounded-xl border px-4 py-3 text-xs flex items-start gap-2.5 no-print ${
              exportSanityGate.blocked
                ? 'bg-red-50 dark:bg-red-950/30 border-red-300 dark:border-red-900 text-red-900 dark:text-red-200'
                : 'bg-emerald-50/75 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            {exportSanityGate.blocked ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
            ) : (
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold">
                Pre-Export Accounting Sanity Gate:{' '}
                {exportSanityGate.blocked ? 'BLOCKED' : 'PASSED (4/4 Checks Verified)'}
              </p>
              {exportSanityGate.blocked ? (
                <ul className="list-disc pl-4 space-y-0.5">
                  {exportSanityGate.blockingIssues.map((issue, idx) => (
                    <li key={`${issue.code}-${idx}`}>{issue.message}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] opacity-90">{exportSanityGate.summary}</p>
              )}
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeMethodology}
                  onChange={(e) => setIncludeMethodology(e.target.checked)}
                />
                Methodology
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeTables}
                  onChange={(e) => setIncludeTables(e.target.checked)}
                />
                Schedules
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeFindings}
                  onChange={(e) => setIncludeFindings(e.target.checked)}
                />
                Findings
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void saveReport(payload)}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  if (exportSanityGate.blocked) {
                    notify(
                      'error',
                      `PDF export blocked by Pre-Export Sanity Gate: ${exportSanityGate.blockingIssues[0]?.message || exportSanityGate.summary}`
                    );
                    return;
                  }
                  try {
                    exportReportToPDF(exportablePayload);
                    notify('success', `Generated PDF: ${payload.reportType}`);
                  } catch (err) {
                    notify('error', err instanceof Error ? err.message : 'PDF export blocked.');
                  }
                }}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  if (exportSanityGate.blocked) {
                    notify(
                      'error',
                      `Excel export blocked by Pre-Export Sanity Gate: ${exportSanityGate.blockingIssues[0]?.message || exportSanityGate.summary}`
                    );
                    return;
                  }
                  try {
                    exportReportToExcel(exportablePayload);
                    notify('success', `Generated Excel workbook: ${payload.reportType}`);
                  } catch (err) {
                    notify('error', err instanceof Error ? err.message : 'Excel export blocked.');
                  }
                }}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Table className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  exportPayloadToJSON(payload.reportType, payload);
                  notify('success', `Generated JSON export: ${payload.reportType}`);
                }}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <FileJson className="w-3.5 h-3.5" />
                JSON
              </button>
              <button
                type="button"
                onClick={() => void handleCopySummary()}
                className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                title="Copy report summary"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                title="Print report"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Printable Institutional Document Sheet */}
          <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {/* Document Masthead */}
            <div className="bg-slate-900 text-white px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold tracking-widest uppercase text-blue-200">
                  CALCUAUDIT · OFFICIAL REPORT
                </p>
                <h2 className="text-lg font-bold mt-1">{payload.title}</h2>
                <p className="text-xs text-slate-300 mt-1">
                  {payload.organization} · {payload.reportingPeriod} · Currency: {payload.currency}
                </p>
              </div>
              <div className="text-left sm:text-right text-xs">
                <span className="inline-block px-2.5 py-1 rounded bg-white/10 border border-white/20 font-medium">
                  {payload.reviewStatus}
                </span>
                <p className="text-slate-400 font-mono mt-1.5">Generated {payload.generatedDate}</p>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {/* Executive Summary */}
              <section>
                <h3 className="text-xs font-bold uppercase tracking-wider text-blue-900 dark:text-blue-400 mb-2">
                  Executive Summary
                </h3>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {payload.executiveSummary}
                </p>
              </section>

              {/* Key Metrics Grid */}
              {payload.keyMetrics.length > 0 && (
                <section>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-blue-900 dark:text-blue-400 mb-2.5">
                    Key Computed Metrics
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {payload.keyMetrics.map((m, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                      >
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{m.label}</p>
                        <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                          {m.value}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Data Schedules */}
              {includeTables && payload.tables && payload.tables.length > 0 && (
                <section className="space-y-5">
                  {payload.tables.map((t, tIdx) => (
                    <div key={tIdx}>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-blue-900 dark:text-blue-400 mb-2">
                        {t.title}
                      </h3>
                      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                              {t.headers.map((h, hIdx) => (
                                <th key={hIdx} className="px-3 py-2 font-semibold">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {t.rows.map((r, rIdx) => (
                              <tr key={rIdx}>
                                {r.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`px-3 py-2 text-slate-800 dark:text-slate-200 ${
                                      typeof cell === 'number' || /^[0-9,.-]+%?$/.test(String(cell))
                                        ? 'font-mono tabular-nums'
                                        : ''
                                    }`}
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </section>
              )}

              {/* Findings & Recommendations */}
              {includeFindings && (payload.findings?.length || payload.recommendations?.length) ? (
                <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {payload.findings && payload.findings.length > 0 && (
                    <div className="p-4 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300 mb-2">
                        Findings &amp; Exceptions
                      </h3>
                      <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                        {payload.findings.map((f, idx) => (
                          <li key={idx}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {payload.recommendations && payload.recommendations.length > 0 && (
                    <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-blue-900 dark:text-blue-400 mb-2">
                        Recommendations
                      </h3>
                      <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                        {payload.recommendations.map((r, idx) => (
                          <li key={idx}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              ) : null}

              {/* Methodology & Provenance */}
              {includeMethodology && (
                <section className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-2">
                  <p>
                    <strong className="text-slate-800 dark:text-slate-200">Purpose:</strong> {payload.purpose}
                  </p>
                  <p>
                    <strong className="text-slate-800 dark:text-slate-200">Methodology:</strong> {payload.methodology}
                  </p>
                  {payload.sourceReferences && payload.sourceReferences.length > 0 && (
                    <p>
                      <strong className="text-slate-800 dark:text-slate-200">Source References:</strong>{' '}
                      {payload.sourceReferences.join(' · ')}
                    </p>
                  )}
                </section>
              )}
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
