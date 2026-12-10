import React from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Calculator,
  LineChart,
  ShieldCheck,
  FileSearch,
  FileSpreadsheet,
  Lock,
  Check,
} from 'lucide-react';
import { CALCULATORS, CALCULATOR_CATEGORIES } from '../engines/calculators';
import { useWorkspace } from '../context/WorkspaceContext';

export type AppRoute =
  | 'home'
  | 'dashboard'
  | 'calculators'
  | 'analysis'
  | 'audit'
  | 'documents'
  | 'reports'
  | 'saved'
  | 'assistant'
  | 'pricing'
  | 'account'
  | 'guides'
  | 'about'
  | 'contact'
  | 'privacy-policy'
  | 'terms'
  | 'cookie-policy'
  | 'disclaimer'
  | 'self-test';

interface LandingViewProps {
  onNavigate: (route: AppRoute, calcId?: string) => void;
}

const FEATURED_CALC_IDS = [
  'loan-amortization',
  'profit-margin',
  'saas-ltv',
  'break-even',
  'freelance-hourly-rate',
  'currency-converter',
];

export function LandingView({ onNavigate }: LandingViewProps) {
  const { user, enterSandbox } = useWorkspace();

  const handleEnterWorkspace = () => {
    if (user) {
      onNavigate('dashboard');
    } else {
      enterSandbox();
      onNavigate('dashboard');
    }
  };

  return (
    <div className="bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-between"
            >
              <div>
                <p className="text-xs font-medium text-blue-900 dark:text-blue-400 tracking-wide mb-4">
                  Financial Intelligence · Professional Audit · Clear Decisions
                </p>
                <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.1] max-w-2xl">
                  Precision financial modelling and ISA-aligned audit workflows in one platform.
                </h1>
                <p className="mt-6 text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                  CalcuAudit unifies 24 decimal-safe financial calculators, business ratio diagnostics,
                  trial balance reconciliation, ISA 240 journal testing, traceable document extraction,
                  and verified PDF and Excel reporting for finance teams and auditors worldwide.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={handleEnterWorkspace}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{user ? 'Go to Dashboard' : 'Launch Workspace'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('calculators')}
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Explore 24 Calculators</span>
                  </button>
                </div>
              </div>

              <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Decimal-safe arithmetic (Decimal.js)</span>
                <span aria-hidden="true">·</span>
                <span>35+ ISO 4217 currencies</span>
                <span aria-hidden="true">·</span>
                <span>ISA 240 / 315 / 320 / 520 / 530 aligned</span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-900 min-h-[340px]"
            >
              <img
                src="/src/assets/images/hero_fintech_architecture_1796733105093.jpg"
                alt="International financial advisory and audit conference room"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent p-6 text-white">
                <p className="text-xs text-slate-200 font-medium">
                  Deterministic Engine · Verified Exports · Zero Simulated Balances
                </p>
                <p className="mt-1 text-sm font-semibold">
                  Built for business owners, accountants, financial analysts, and audit practices.
                </p>
              </div>
            </motion.div>
          </div>

          {/* Capabilities Strip — Real Platform Coverage */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-6 pt-8 border-t border-slate-200 dark:border-slate-800">
            <div>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">24</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Tested financial calculators</p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">15</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Connected audit workflow modules</p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">22</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Unified report templates (PDF/XLSX)</p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">35+</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">ISO 4217 currencies with ECB rates</p>
            </div>
          </div>
        </section>

        {/* Core Platform Architecture (Numbered Editorial List) */}
        <section className="bg-white dark:bg-slate-900/60 border-y border-slate-200 dark:border-slate-800 py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                One connected financial intelligence and audit architecture
              </h2>
              <p className="mt-3 text-base text-slate-600 dark:text-slate-400">
                Every module reads from verified deterministic engines and exports straight to
                presentation-ready PDF, Excel, CSV, and JSON.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-12">
              <div>
                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-900 dark:text-blue-400 mb-4">
                  <Calculator className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  01. All 24 Financial Calculators
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Freelancing rates, Upwork and Fiverr fees, loan amortization, compound interest,
                  margins, VAT/tax extraction, SaaS LTV/CAC/churn, FX conversion, and statistical outlier analysis.
                </p>
              </div>

              <div>
                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-900 dark:text-blue-400 mb-4">
                  <LineChart className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  02. Financial Intelligence Workspace
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Compute 13 profitability, liquidity, leverage, and cash-conversion ratios, surface
                  threshold-based problems with structured 10-point recommendations, and test scenario levers.
                </p>
              </div>

              <div>
                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-900 dark:text-blue-400 mb-4">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  03. Professional Audit Suite
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Client and engagement management, ISA 320 materiality, TB/GL reconciliation, ISA 240
                  journal testing, ISA 530 reproducible sampling, bank recon, IFRS 9 ECL, IAS 2, IAS 16,
                  working papers, and server-verified completion gates.
                </p>
              </div>

              <div>
                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-900 dark:text-blue-400 mb-4">
                  <FileSearch className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  04. Document Intelligence Centre
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Upload CSV, XLSX, text, or PDF financial records with explicit stage statuses, page and
                  cell traceability, side-by-side human verification, and working-paper evidence linking.
                </p>
              </div>

              <div>
                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-900 dark:text-blue-400 mb-4">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  05. Unified Analysis Reports & Exports
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Preview live reports built exclusively from actual workspace data and download branded
                  multi-page PDFs, numeric-typed Excel workbooks, CSV tables, or structured JSON.
                </p>
              </div>

              <div>
                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-900 dark:text-blue-400 mb-4">
                  <Lock className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  06. Professional Controls & Google Auth
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Google Sign-In authentication, strict per-user data isolation, preparer vs. reviewer
                  segregation enforcement, AI-assisted disclaimers, and instant PDF/Excel/CSV reporting.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Featured Calculators Grid */}
        <section className="max-w-7xl mx-auto px-6 py-20">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Featured Financial Calculators
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                All {CALCULATORS.length} tools across {CALCULATOR_CATEGORIES.length} categories include step-by-step formulas, validation, and PDF/Excel export.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('calculators')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-900 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>View all 24 calculators</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURED_CALC_IDS.map((id) => {
              const calc = CALCULATORS.find((c) => c.id === id);
              if (!calc) return null;
              return (
                <button
                  key={calc.id}
                  type="button"
                  onClick={() => onNavigate('calculators', calc.id)}
                  className="text-left p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl hover:border-blue-800 dark:hover:border-blue-500 transition-colors cursor-pointer group"
                >
                  <p className="text-xs text-slate-500 dark:text-slate-400">{calc.category}</p>
                  <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-white group-hover:text-blue-900 dark:group-hover:text-blue-400 transition-colors">
                    {calc.name}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
                    {calc.description}
                  </p>
                  <p className="mt-4 text-xs font-medium text-blue-900 dark:text-blue-400 inline-flex items-center gap-1">
                    <span>Open calculator</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Audit Suite Spotlight with Editorial Photography */}
        <section className="bg-white dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 py-20">
          <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
              <img
                src="/src/assets/images/audit_desk_editorial_1796733107018.jpg"
                alt="Financial audit ledger working papers and analytical workstation"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover aspect-[4/3]"
              />
            </div>

            <div className="lg:col-span-6">
              <p className="text-xs font-medium text-blue-900 dark:text-blue-400">
                Chartered-Accountant Grade Controls
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Built for audit rigor—never silent overrides
              </h2>
              <p className="mt-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                CalcuAudit never forces an unbalanced trial balance to balance, never treats an anomaly
                score as proof of fraud, and never lets a preparer sign off their own working paper when
                independent review is required.
              </p>
              <ul className="mt-6 space-y-3 text-sm text-slate-700 dark:text-slate-300">
                {[
                  'Server-verified engagement completion gate blocking unresolved high-risk findings',
                  'Deterministic seeded ISA 530 sampling (Random, Systematic, MUS, Stratified, Judgmental)',
                  'ISA 240 journal testing with explicit risk rationales on every flagged entry',
                  'Side-by-side Document Intelligence review with page/sheet/cell provenance',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-8">
                <button
                  type="button"
                  onClick={() => {
                    if (!user) enterSandbox();
                    onNavigate('audit');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Inspect Professional Audit Suite</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
    </div>
  );
}
