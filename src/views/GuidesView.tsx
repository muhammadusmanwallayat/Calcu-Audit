import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import { SEO_GUIDES, getGuideBySlug, type SeoGuideArticle } from '../data/seoGuidesData';
import {
  ingestAndValidateTrialBalance,
  type RawTrialBalanceRecord,
} from '../engines/universalMapping';
import {
  runUniversalEngine,
  UNIVERSAL_STANDING_DISCLAIMER,
  type IndustryProfileId,
  type UniversalAje,
  type UniversalCovenantDef,
} from '../engines/universalEngine';
import { UNIVERSAL_FRAMEWORKS, type UniversalFrameworkId } from '../standards/registry';
import { formatMoney } from '../engines/currency';

interface GuidesViewProps {
  slug?: string;
  onSelectGuide: (slug: string) => void;
  onBackToIndex: () => void;
  onNavigateTool: (route: 'audit' | 'analysis' | 'calculators') => void;
}

interface SampleCompanySpec {
  id: string;
  label: string;
  entityName: string;
  currency: string;
  fiscalPeriodEnd: string;
  industryProfile: IndustryProfileId;
  records: RawTrialBalanceRecord[];
  ajes: UniversalAje[];
  covenants: UniversalCovenantDef[];
}

const GUIDE_SAMPLE_COMPANIES: SampleCompanySpec[] = [
  {
    id: 'meridian',
    label: 'Meridian Freight & Ports Corp. (USD · 2 Loans · 3 Covenants)',
    entityName: 'Meridian Freight & Ports Corp.',
    currency: 'USD',
    fiscalPeriodEnd: '2025-12-31',
    industryProfile: 'logistics',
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
      { id: 'cov-a-cash', name: 'Facility A Min Unrestricted Cash', metric: 'min_unrestricted_cash', operator: '>=', threshold: 1800000, linkedLoanAccountCode: '2510-A', waiverTiming: 'none' },
      { id: 'cov-a-ic', name: 'Facility A Interest Cover', metric: 'interest_cover', operator: '>=', threshold: 3.5, linkedLoanAccountCode: '2510-A', waiverTiming: 'none' },
      { id: 'cov-b-lev', name: 'Facility B Max Debt/Equity', metric: 'leverage', operator: '<=', threshold: 1.5, linkedLoanAccountCode: '2520-B', waiverTiming: 'none' },
    ],
  },
  {
    id: 'kestrel',
    label: 'Kestrel Precision Manufacturing GmbH (EUR · IAS 2 NRV)',
    entityName: 'Kestrel Precision Manufacturing GmbH',
    currency: 'EUR',
    fiscalPeriodEnd: '2025-12-31',
    industryProfile: 'manufacturing',
    records: [
      { accountCode: '1200', accountName: 'Kasse und Bank (Cash)', debit: 800000, credit: 0 },
      { accountCode: '1400', accountName: 'Trade Receivables', debit: 1400000, credit: 0 },
      { accountCode: '1600', accountName: 'Inventory', debit: 3200000, credit: 0 },
      { accountCode: '0200', accountName: 'Property Plant & Equipment', debit: 5500000, credit: 0 },
      { accountCode: '0290', accountName: 'Accumulated Depreciation', debit: 0, credit: 1500000 },
      { accountCode: '3300', accountName: 'Trade Payables', debit: 0, credit: 1300000 },
      { accountCode: '3500', accountName: 'Accrued Liabilities', debit: 0, credit: 440000 },
      { accountCode: '3150', accountName: 'Long-Term Debt', debit: 0, credit: 2400000 },
      { accountCode: '2900', accountName: 'Share Capital', debit: 0, credit: 2000000 },
      { accountCode: '2970', accountName: 'Retained Earnings', debit: 0, credit: 2600000 },
      { accountCode: '4000', accountName: 'Revenue', debit: 0, credit: 9000000 },
      { accountCode: '5000', accountName: 'Cost of Goods Sold', debit: 6000000, credit: 0 },
      { accountCode: '6000', accountName: 'Operating Expenses', debit: 1600000, credit: 0 },
      { accountCode: '6220', accountName: 'Depreciation Expense', debit: 400000, credit: 0 },
      { accountCode: '7300', accountName: 'Interest Expense', debit: 120000, credit: 0 },
      { accountCode: '7600', accountName: 'Income Tax Expense', debit: 220000, credit: 0 },
    ],
    ajes: [
      {
        id: 'KPM-01',
        title: 'Inventory NRV Write-Down on Slow-Moving Stock',
        status: 'unadjusted_sud',
        standardTopic: 'inventory_nrv',
        lines: [
          { accountCode: '5000', accountName: 'Cost of Goods Sold', statementLine: 'cogs', debit: 350000, credit: 0 },
          { accountCode: '1600', accountName: 'Inventory', statementLine: 'inventory', debit: 0, credit: 350000 },
        ],
      },
    ],
    covenants: [],
  },
  {
    id: 'harborview',
    label: 'HarborView Retail Ltd (GBP · Split Unrecorded Liabilities)',
    entityName: 'HarborView Retail Ltd',
    currency: 'GBP',
    fiscalPeriodEnd: '2025-12-31',
    industryProfile: 'retail',
    records: [
      { accountCode: '1010', accountName: 'Bank Account (Cash)', debit: 620000, credit: 0 },
      { accountCode: '1110', accountName: 'Trade Debtors', debit: 480000, credit: 0 },
      { accountCode: '1210', accountName: 'Merchandise Inventory', debit: 1850000, credit: 0 },
      { accountCode: '1510', accountName: 'Store Fit-Out & Equipment (PPE)', debit: 2100000, credit: 0 },
      { accountCode: '1590', accountName: 'Accumulated Depreciation', debit: 0, credit: 600000 },
      { accountCode: '2010', accountName: 'Trade Creditors', debit: 0, credit: 1100000 },
      { accountCode: '2110', accountName: 'Accrued Expenses', debit: 0, credit: 285000 },
      { accountCode: '2510', accountName: 'Long-Term Loan', debit: 0, credit: 1200000 },
      { accountCode: '3010', accountName: 'Share Capital', debit: 0, credit: 600000 },
      { accountCode: '3110', accountName: 'Retained Earnings', debit: 0, credit: 600000 },
      { accountCode: '4010', accountName: 'Retail Sales Turnover', debit: 0, credit: 8200000 },
      { accountCode: '5010', accountName: 'Cost of Goods Sold', debit: 5200000, credit: 0 },
      { accountCode: '6010', accountName: 'Store Payroll & Operating Expenses', debit: 1950000, credit: 0 },
      { accountCode: '6250', accountName: 'Depreciation Expense', debit: 150000, credit: 0 },
      { accountCode: '7010', accountName: 'Interest Expense', debit: 80000, credit: 0 },
      { accountCode: '8010', accountName: 'Corporate Tax Expense', debit: 155000, credit: 0 },
    ],
    ajes: [
      {
        id: 'HVR-01',
        title: 'Year-End E-Commerce Revenue Cut-Off',
        status: 'booked',
        standardTopic: 'revenue_cutoff',
        lines: [
          { accountCode: '4010', accountName: 'Retail Sales Turnover', statementLine: 'revenue', debit: 180000, credit: 0 },
          { accountCode: '1110', accountName: 'Trade Debtors', statementLine: 'trade_receivables', debit: 0, credit: 180000 },
        ],
      },
      {
        id: 'HVR-02',
        title: 'Multi-Account Split Unrecorded Liabilities',
        status: 'unadjusted_sud',
        standardTopic: 'unrecorded_liabilities',
        lines: [
          { accountCode: '5010', accountName: 'Cost of Goods Sold', statementLine: 'cogs', debit: 85000, credit: 0 },
          { accountCode: '6010', accountName: 'Store Payroll & Operating Expenses', statementLine: 'opex', debit: 55000, credit: 0 },
          { accountCode: '2010', accountName: 'Trade Creditors', statementLine: 'trade_payables', debit: 0, credit: 100000 },
          { accountCode: '2110', accountName: 'Accrued Expenses', statementLine: 'accruals', debit: 0, credit: 40000 },
        ],
      },
    ],
    covenants: [],
  },
];

const LiveUniversalSampleBlock: React.FC = () => {
  const [companyId, setCompanyId] = useState<string>(GUIDE_SAMPLE_COMPANIES[0].id);
  const [framework, setFramework] = useState<UniversalFrameworkId>('IFRS_ISA');
  const [taxEffect, setTaxEffect] = useState(true);

  const selected = GUIDE_SAMPLE_COMPANIES.find((c) => c.id === companyId) ?? GUIDE_SAMPLE_COMPANIES[0];

  const result = useMemo(() => {
    const ingested = ingestAndValidateTrialBalance({
      records: selected.records,
      baseCurrency: selected.currency,
    });
    return runUniversalEngine({
      mappedTB: ingested.accounts,
      ajes: selected.ajes,
      config: {
        entityName: selected.entityName,
        fiscalPeriodEnd: selected.fiscalPeriodEnd,
        currency: selected.currency,
        framework,
        industryProfile: selected.industryProfile,
        taxEffectAdjustments: taxEffect,
        covenants: selected.covenants,
      },
    });
  }, [selected, framework, taxEffect]);

  const basesList = [
    result.bases.asSubmitted,
    result.bases.postBooked,
    result.bases.fullyAdjustedProForma,
    result.bases.auditRiskProForma,
  ];
  const full = result.bases.fullyAdjustedProForma;

  return (
    <section
      aria-label="Live Interactive Multi-Company Sample Report"
      className="my-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700">
            <FileSpreadsheet className="h-4 w-4" /> Live Browser-Computed Universal Engine (Zero Static Figures)
          </span>
          <h2 className="mt-1 text-xl font-bold text-slate-900">
            {result.entityName} ({result.fiscalPeriodSlug})
          </h2>
          <p className="text-xs text-slate-600">
            {result.frameworkLabel} &middot; {result.currency} &middot; {UNIVERSAL_STANDING_DISCLAIMER}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Synthetic Company"
            value={companyId}
            onChange={(e) => setCompanyId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
          >
            {GUIDE_SAMPLE_COMPANIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Accounting & Auditing Framework"
            value={framework}
            onChange={(e) => setFramework(e.target.value as UniversalFrameworkId)}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
          >
            {UNIVERSAL_FRAMEWORKS.map((fb) => (
              <option key={fb.id} value={fb.id}>
                {fb.label}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={taxEffect}
              onChange={(e) => setTaxEffect(e.target.checked)}
              className="accent-emerald-600"
            />
            Tax-Effected Net Profit
          </label>
        </div>
      </div>

      {/* Key KPI strip */}
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="text-xs font-medium text-slate-500">Materiality ({result.materiality.citation})</div>
          <div className="mt-1 text-lg font-bold text-slate-900">
            OM {formatMoney(result.materiality.overallMateriality, result.currency)}
          </div>
          <div className="text-xs text-slate-600">
            PM {formatMoney(result.materiality.performanceMateriality, result.currency)} &middot; CTT{' '}
            {formatMoney(result.materiality.clearlyTrivial, result.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="text-xs font-medium text-slate-500">Unbooked SUD ({result.sud.citation})</div>
          <div className="mt-1 text-lg font-bold text-rose-700">
            {formatMoney(result.sud.totalQuantitativeAbsPbt, result.currency)} P&amp;L
          </div>
          <div className="text-xs text-slate-600">
            + {formatMoney(result.sud.totalClassificationVolume, result.currency)} Classification
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="text-xs font-medium text-slate-500">Reconciliation Gate</div>
          <div className="mt-1 text-lg font-bold text-emerald-700">
            {result.reconciliationGate.passed ? 'PASS (0.00 Variance)' : 'FAIL'}
          </div>
          <div className="text-xs text-slate-600">
            Dr = Cr = {formatMoney(full.totalDebits, result.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
          <div className="text-xs font-medium text-amber-800">{result.opinion.indicativeLabel}</div>
          <div className="mt-1 text-sm font-bold text-amber-950">{result.opinion.opinionType}</div>
          <div className="mt-0.5 text-xs text-amber-800">GC: {result.opinion.citations.goingConcern}</div>
        </div>
      </div>

      {/* 4-Basis Side-by-Side Comparison */}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b-2 border-slate-200 bg-slate-100 text-slate-700">
              <th className="px-3 py-2.5 font-semibold">Metric (Single Decimal.js Engine)</th>
              {basesList.map((b) => (
                <th key={b.basisId} className="px-3 py-2.5 text-right font-semibold">
                  {b.basisLabel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {[
              { label: 'Revenue', fn: (b: typeof full) => formatMoney(b.revenue, result.currency) },
              { label: 'Gross Profit', fn: (b: typeof full) => formatMoney(b.grossProfit, result.currency) },
              { label: 'Operating Profit (EBIT)', fn: (b: typeof full) => formatMoney(b.operatingProfit, result.currency) },
              { label: 'Profit Before Tax (PBT)', fn: (b: typeof full) => formatMoney(b.pbt, result.currency) },
              {
                label: taxEffect ? 'Net Profit (After Tax Effect)' : 'Net Profit (Before Tax Effect)',
                fn: (b: typeof full) =>
                  formatMoney(taxEffect ? b.dualTax.netProfitAfterTaxEffect : b.dualTax.netProfitBeforeTaxEffect, result.currency),
              },
              { label: 'Unrestricted Cash', fn: (b: typeof full) => formatMoney(b.unrestrictedCash, result.currency) },
              { label: 'Current Assets', fn: (b: typeof full) => formatMoney(b.currentAssets, result.currency) },
              { label: 'Current Liabilities', fn: (b: typeof full) => formatMoney(b.currentLiabilities, result.currency) },
              { label: 'Debt Reclassified to Current', fn: (b: typeof full) => formatMoney(b.debtReclassifiedToCurrent, result.currency) },
              { label: 'Working Capital', fn: (b: typeof full) => formatMoney(b.workingCapital, result.currency) },
              { label: 'Total Assets', fn: (b: typeof full) => formatMoney(b.totalAssets, result.currency) },
              { label: 'Closing Equity', fn: (b: typeof full) => formatMoney(b.closingEquity, result.currency) },
              {
                label: 'Covenant Result',
                fn: (b: typeof full) =>
                  !b.covenantsConfigured ? 'No covenants entered' : b.anyCovenantBreached ? 'BREACH (Reclass Triggered)' : 'PASS',
              },
            ].map((row) => (
              <tr key={row.label} className="hover:bg-slate-50">
                <td className="px-3 py-2 font-medium text-slate-800">{row.label}</td>
                {basesList.map((b) => (
                  <td key={b.basisId} className="px-3 py-2 text-right font-mono text-slate-900">
                    {row.fn(b)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export const GuidesView: React.FC<GuidesViewProps> = ({
  slug,
  onSelectGuide,
  onBackToIndex,
  onNavigateTool,
}) => {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const article: SeoGuideArticle | undefined = slug ? getGuideBySlug(slug) : undefined;

  if (article) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 text-xs text-slate-500">
          <button type="button" onClick={onBackToIndex} className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Technical Accounting &amp; Audit Guides
          </button>
          <span>/</span>
          <span className="truncate text-slate-700">{article.category}</span>
        </nav>

        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <header className="border-b border-slate-200 pb-6">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-700">
              <span>{article.category}</span>
              <span>&middot;</span>
              <span>{article.readingMinutes} min read</span>
              <span>&middot;</span>
              <span>Updated {article.updatedDate}</span>
            </div>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              {article.title}
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600">{article.summary}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {article.standardsCited.map((std) => (
                <span key={std} className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
                  {std}
                </span>
              ))}
            </div>
          </header>

          {article.isLiveSampleReport && <LiveUniversalSampleBlock />}

          <div className="mt-8 space-y-8">
            {article.sections.map((sec) => (
              <section key={sec.heading} className="space-y-4">
                <h2 className="text-xl font-bold text-slate-900">{sec.heading}</h2>
                {sec.paragraphs.map((p, idx) => (
                  <p key={idx} className="text-sm leading-7 text-slate-700 sm:text-base">
                    {p}
                  </p>
                ))}
                {sec.formula && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 font-mono text-xs font-semibold text-emerald-950 sm:text-sm">
                    Formula: {sec.formula}
                  </div>
                )}
                {sec.bulletPoints && (
                  <ul className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                    {sec.bulletPoints.map((bp, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{bp}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {sec.workedExample && (
                  <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                    <h3 className="text-sm font-bold text-slate-900">{sec.workedExample.title}</h3>
                    <dl className="mt-3 divide-y divide-slate-100 text-sm">
                      {sec.workedExample.rows.map((r) => (
                        <div key={r.label} className="flex flex-col justify-between gap-1 py-2 sm:flex-row">
                          <dt className="text-slate-600">{r.label}</dt>
                          <dd className="font-mono font-semibold text-slate-900">{r.value}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-3 rounded-lg bg-slate-100 p-3 text-xs font-medium text-slate-700">
                      Key Takeaway: {sec.workedExample.takeaway}
                    </p>
                  </div>
                )}
              </section>
            ))}
          </div>

          {/* Non-intrusive reserved-height AdSense container (prevents CLS < 0.1; placed away from buttons) */}
          <div
            aria-label="Sponsored content space"
            className="my-8 flex min-h-[100px] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-3 text-center text-xs text-slate-400"
          >
            Reserved AdSense Display Unit (min-height 100px — activates only after publisher verification &amp; user consent)
          </div>

          {/* Interactive CTA back into deterministic tool */}
          <div className="rounded-2xl bg-slate-900 p-6 text-white sm:flex sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold">Apply This Standard on Your Own Trial Balance</h2>
              <p className="mt-1 text-xs text-slate-300">
                100% deterministic Decimal.js calculations run locally in your browser. Zero hardcoded figures.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTool(article.ctaRoute)}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 sm:mt-0"
            >
              {article.ctaLabel} <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {/* FAQ Accordion (synced with FAQPage JSON-LD) */}
          <section className="mt-10 border-t border-slate-200 pt-8">
            <h2 className="text-xl font-bold text-slate-900">Frequently Asked Questions</h2>
            <div className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200">
              {article.faqs.map((f, idx) => (
                <div key={f.question} className="p-4">
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(openFaqIdx === idx ? null : idx)}
                    className="flex w-full items-center justify-between text-left text-sm font-semibold text-slate-900"
                  >
                    <span>{f.question}</span>
                    {openFaqIdx === idx ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                    )}
                  </button>
                  {openFaqIdx === idx && (
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{f.answer}</p>
                  )}
                </div>
              ))}
            </div>
          </section>

          <footer className="mt-8 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              <strong>Professional Notice:</strong> {UNIVERSAL_STANDING_DISCLAIMER} Citations reflect IFRS / IAS, US GAAP (FASB ASC), UK GAAP (FRS 102), and ISA / AICPA / PCAOB frameworks; always consult applicable local statutory guidance.
            </p>
          </footer>
        </article>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <header className="max-w-3xl">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
          <BookOpen className="h-4 w-4" /> CalcuAudit Technical Accounting &amp; Audit Library
        </div>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          Authoritative Guides on IFRS, US GAAP, ISA Audits &amp; Financial Health
        </h1>
        <p className="mt-3 text-base leading-relaxed text-slate-600">
          Practitioner-written technical guides with exact Decimal.js formulas, multi-framework citations (IFRS + ISA, US GAAP + PCAOB/AICPA, UK FRS 102 + ISA UK), worked examples, and a live interactive statutory audit sample report.
        </p>
      </header>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        {SEO_GUIDES.map((g) => (
          <article
            key={g.slug}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:border-emerald-300 hover:shadow-md"
          >
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
                <span>{g.category}</span>
                <span className="text-slate-500">{g.readingMinutes} min read</span>
              </div>
              <h2 className="mt-2 text-lg font-bold text-slate-900">{g.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{g.summary}</p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {g.standardsCited.slice(0, 4).map((s) => (
                  <span key={s} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {s}
                  </span>
                ))}
              </div>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Scale className="h-3.5 w-3.5" /> {g.primaryKeyword}
              </span>
              <button
                type="button"
                onClick={() => onSelectGuide(g.slug)}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-600"
              >
                Read Guide <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
