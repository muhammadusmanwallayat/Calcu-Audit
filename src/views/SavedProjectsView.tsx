import React, { useState } from 'react';
import {
  Bookmark,
  Calculator,
  FileText,
  Trash2,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { exportReportToPDF, exportReportToExcel } from '../engines/exportEngine';
import type { AppRoute } from './LandingView';

interface SavedProjectsViewProps {
  onNavigate: (route: AppRoute, calcId?: string) => void;
}

export function SavedProjectsView({ onNavigate }: SavedProjectsViewProps) {
  const {
    user,
    savedCalculations,
    deleteSavedCalculation,
    savedReports,
    deleteSavedReport,
    engagements,
    setActiveEngagementId,
    notify,
  } = useWorkspace();

  const [tab, setTab] = useState<'calculations' | 'reports' | 'engagements'>('calculations');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const filteredCalcs = savedCalculations.filter(
    (c) =>
      !q ||
      c.calculatorName.toLowerCase().includes(q) ||
      c.primaryValue.toLowerCase().includes(q) ||
      c.summary.toLowerCase().includes(q)
  );
  const filteredReports = savedReports.filter(
    (r) =>
      !q ||
      r.payload.title.toLowerCase().includes(q) ||
      r.payload.reportType.toLowerCase().includes(q) ||
      r.payload.organization.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-900 dark:text-blue-400">
            {user ? 'Cloud Synced via Firestore' : 'Local Sandbox Archive'}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            Saved Projects &amp; History
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Reopen saved calculations, export archived reports, or resume active statutory audit engagements.
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved work..."
            className="w-full h-10 pl-9 pr-3 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800">
        {[
          { id: 'calculations', label: `Saved Calculations (${savedCalculations.length})`, icon: Calculator },
          { id: 'reports', label: `Saved Reports (${savedReports.length})`, icon: FileText },
          { id: 'engagements', label: `Audit Engagements (${engagements.length})`, icon: ShieldCheck },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-2 border-b-2 transition-colors ${
                active
                  ? 'border-blue-900 dark:border-blue-400 text-blue-900 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Calculations List */}
      {tab === 'calculations' && (
        <div className="space-y-3">
          {filteredCalcs.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
              <Bookmark className="w-9 h-9 text-slate-400 mx-auto mb-3" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">No saved calculations yet</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                Run any of the 24 financial calculators and click Save to archive the exact inputs, currency, and output here.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('calculators')}
                className="mt-4 h-9 px-4 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white"
              >
                Open Financial Calculators
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredCalcs.map((calc) => (
                <div
                  key={calc.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">{calc.calculatorName}</p>
                        <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {calc.currency} · Saved {calc.createdAt.slice(0, 10)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void deleteSavedCalculation(calc.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                        title="Delete saved calculation"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="mt-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{calc.primaryLabel}</p>
                      <p className="text-lg font-bold font-mono tabular-nums text-blue-900 dark:text-blue-400 mt-0.5">
                        {calc.primaryValue}
                      </p>
                    </div>
                    <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{calc.summary}</p>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onNavigate('calculators', calc.calculatorId)}
                      className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
                    >
                      Reopen Calculator
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Reports List */}
      {tab === 'reports' && (
        <div className="space-y-3">
          {filteredReports.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
              <FileText className="w-9 h-9 text-slate-400 mx-auto mb-3" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">No saved reports yet</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                Generate any of the 22 financial or audit reports in the Reports Centre and click Save to keep a dated record.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="mt-4 h-9 px-4 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white"
              >
                Open Reports Centre
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((rep) => (
                <div
                  key={rep.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{rep.payload.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {rep.payload.reportType} · {rep.payload.organization} · {rep.payload.currency} · {rep.createdAt.slice(0, 10)}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 line-clamp-2">
                      {rep.payload.executiveSummary}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        exportReportToPDF(rep.payload);
                        notify('success', 'Exported saved report PDF.');
                      }}
                      className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white"
                    >
                      <Download className="w-3.5 h-3.5" />
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        exportReportToExcel(rep.payload);
                        notify('success', 'Exported saved report Excel.');
                      }}
                      className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Excel
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteSavedReport(rep.id)}
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg"
                      title="Delete saved report"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Engagements List */}
      {tab === 'engagements' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {engagements.map((eng) => (
            <div
              key={eng.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-semibold text-blue-900 dark:text-blue-400">
                    {eng.reference}
                  </span>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                    {eng.status}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white mt-1.5">{eng.clientName}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {eng.engagementType} · {eng.accountingFramework} / {eng.auditingStandards} · FY End {eng.reportingPeriodEnd}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-2">
                  Partner: {eng.partnerName} · Currency: {eng.reportingCurrency}
                </p>
              </div>
              <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setActiveEngagementId(eng.id);
                    onNavigate('audit');
                  }}
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white"
                >
                  Open in Audit Suite
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
