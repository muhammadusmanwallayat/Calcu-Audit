import React from 'react';
import {
  Calculator,
  LineChart,
  ShieldCheck,
  FileSearch,
  FileText,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { analyzeFinancialDataset } from '../engines/financialAnalysis';
import { validateTrialBalance } from '../engines/audit';
import { formatMoney } from '../engines/currency';
import type { AppRoute } from './LandingView';

interface DashboardViewProps {
  onNavigate: (route: AppRoute, calcId?: string) => void;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const {
    user,
    sandboxMode,
    currency,
    savedCalculations,
    savedReports,
    financialDataset,
    engagements,
    trialBalance,
    workingPapers,
    findings,
    documents,
    auditEvents,
  } = useWorkspace();

  const analysis = analyzeFinancialDataset(financialDataset);
  const tbCheck = validateTrialBalance(trialBalance);
  const openFindings = findings.filter((f) => f.status !== 'Adjusted / Resolved');
  const pendingDocs = documents.filter((d) => d.status !== 'Approved');
  const pendingWps = workingPapers.filter((w) => w.status !== 'Reviewed & Approved');

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {user ? `Signed in as ${user.email}` : sandboxMode ? 'Interactive Sandbox Session · Local Data' : 'Workspace'}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Welcome{user?.displayName ? `, ${user.displayName.split(' ')[0]}` : ' to CalcuAudit'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('calculators')}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Calculation
          </button>
          <button
            type="button"
            onClick={() => onNavigate('audit')}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Audit Suite
          </button>
        </div>
      </div>

      {/* Live Computed Metrics Grid — Zero Hardcoded Fake Counters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Audit Engagements</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
            {engagements.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {pendingWps.length} working paper(s) awaiting approval
          </p>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <p className="text-xs text-slate-500 dark:text-slate-400">Open Audit Findings</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
            {openFindings.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {openFindings.filter((f) => f.riskClassification === 'High').length} High risk · TB{' '}
            {tbCheck.isBalanced ? 'Balanced' : 'Unbalanced'}
          </p>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <p className="text-xs text-slate-500 dark:text-slate-400">Documents in Review Pipeline</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
            {documents.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {pendingDocs.length} requiring validation/approval
          </p>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <p className="text-xs text-slate-500 dark:text-slate-400">Saved Calculations & Reports</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
            {savedCalculations.length + savedReports.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {savedCalculations.length} calculations · {savedReports.length} reports
          </p>
        </div>
      </div>

      {/* Main 2-Column Operational Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Financial Health + Active Engagements */}
        <div className="lg:col-span-7 space-y-6">
          <section className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Financial Health Overview — {financialDataset.entityName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {financialDataset.periodLabel} · Currency: {financialDataset.currency} · Computed from live workspace dataset
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analysis')}
                className="text-xs font-semibold text-blue-900 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Open Analysis</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Revenue</p>
                <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
                  {formatMoney(analysis.summary.revenue, financialDataset.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Net Profit</p>
                <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
                  {formatMoney(analysis.summary.netProfit, financialDataset.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Working Capital</p>
                <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
                  {formatMoney(analysis.summary.workingCapital, financialDataset.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Free Cash Flow</p>
                <p
                  className={`mt-1 font-mono tabular-nums text-sm font-semibold ${
                    analysis.summary.freeCashFlow < 0
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {formatMoney(analysis.summary.freeCashFlow, financialDataset.currency)}
                </p>
              </div>
            </div>

            {analysis.recommendations.length > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Detected Financial Risks ({analysis.recommendations.length})
                </p>
                {analysis.recommendations.slice(0, 3).map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-start justify-between gap-3 text-xs text-slate-700 dark:text-slate-300"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>{rec.problemIdentified}</span>
                    </div>
                    <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                      {rec.priority}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Active Audit Engagements
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('audit')}
                className="text-xs font-semibold text-blue-900 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Manage Engagements</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {engagements.map((eng) => (
                <div key={eng.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {eng.clientName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      <span className="font-mono">{eng.reference}</span> · {eng.engagementType} · FYE {eng.reportingPeriodEnd} · {eng.reportingCurrency}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 shrink-0">
                    {eng.status}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Quick Actions + Saved Work + Recent Activity */}
        <div className="lg:col-span-5 space-y-6">
          <section className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Quick Actions</h2>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { label: '24 Financial Calculators', icon: Calculator, route: 'calculators' as AppRoute },
                { label: 'Scenario Modelling', icon: LineChart, route: 'analysis' as AppRoute },
                { label: 'ISA 240 Journal Testing', icon: ShieldCheck, route: 'audit' as AppRoute },
                { label: 'Upload Evidence', icon: FileSearch, route: 'documents' as AppRoute },
                { label: 'Generate Reports', icon: FileText, route: 'reports' as AppRoute },
              ].map((qa) => (
                <button
                  key={qa.label}
                  type="button"
                  onClick={() => onNavigate(qa.route)}
                  className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-800 dark:hover:border-blue-500 text-left text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  <qa.icon className="w-4 h-4 text-blue-900 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{qa.label}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Saved Calculations ({savedCalculations.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('saved')}
                className="text-xs font-semibold text-blue-900 dark:text-blue-400 hover:underline cursor-pointer"
              >
                View all
              </button>
            </div>
            {savedCalculations.length === 0 ? (
              <div className="mt-4 py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                <p className="text-sm text-slate-600 dark:text-slate-400">No calculations saved yet.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('calculators')}
                  className="mt-2.5 text-xs font-semibold text-blue-900 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Run your first financial calculator
                </button>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {savedCalculations.slice(0, 4).map((sc) => (
                  <div key={sc.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {sc.calculatorName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{sc.primaryLabel}</p>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-white shrink-0">
                      {sc.primaryValue}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Recent Activity & Audit Trail
            </h2>
            {auditEvents.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Actions you take (saving calculations, approving working papers, generating reports, or signing in) will appear here in chronological order. Default presentation currency: {currency}.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {auditEvents.slice(0, 5).map((ev) => (
                  <div key={ev.id} className="flex items-start gap-2 text-xs">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{ev.action}</p>
                      <p className="text-slate-500 dark:text-slate-400 truncate">
                        {ev.detail} · {ev.timestamp.slice(11, 19)} UTC
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
