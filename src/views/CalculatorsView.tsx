import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  RotateCcw,
  Download,
  Copy,
  BookmarkPlus,
  ArrowLeft,
  ChevronRight,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  Calculator as CalcIcon,
  Target,
  BarChart3,
  TrendingUp,
  PieChart as PieIcon,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  CALCULATORS,
  CALCULATOR_CATEGORIES,
  getCalculatorById,
  type CalculatorCategory,
  type CalculatorDefinition,
} from '../engines/calculators';
import {
  buildGraphicalReportForCalculator,
  getSliderConfigForField,
  solveGoalSeek,
  type GoalSeekResult,
} from '../engines/calculatorAnalytics';
import { ISO_CURRENCIES, formatNumber } from '../engines/currency';
import {
  exportReportToPDF,
  exportReportToExcel,
  exportTableToCSV,
  exportPayloadToJSON,
  copyTextToClipboard,
  type UnifiedReportPayload,
} from '../engines/exportEngine';
import { useWorkspace } from '../context/WorkspaceContext';

interface CalculatorsViewProps {
  initialCalcId?: string | null;
  onSelectCalcId?: (id: string | null) => void;
}

type ChartMode = 'primary' | 'sensitivity' | 'donut';

export function CalculatorsView({ initialCalcId, onSelectCalcId }: CalculatorsViewProps) {
  const {
    currency,
    setCurrency,
    fxSnapshot,
    fxLoading,
    refreshFxRates,
    saveCalculation,
    setActiveCalculatorContext,
    notify,
  } = useWorkspace();

  const [selectedId, setSelectedId] = useState<string | null>(initialCalcId ?? null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CalculatorCategory | 'All'>('All');

  useEffect(() => {
    if (initialCalcId !== undefined) {
      setSelectedId(initialCalcId);
    }
  }, [initialCalcId]);

  const activeCalc: CalculatorDefinition | undefined = selectedId
    ? getCalculatorById(selectedId)
    : undefined;

  const [inputs, setInputs] = useState<Record<string, string | number>>({});
  const [calcRevision, setCalcRevision] = useState<number>(1);
  const [lastCalculatedAt, setLastCalculatedAt] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );
  const [justCalculated, setJustCalculated] = useState(false);
  const [chartMode, setChartMode] = useState<ChartMode>('primary');

  // Target / Goal-Seek State
  const [goalDriverKey, setGoalDriverKey] = useState<string>('');
  const [targetValueInput, setTargetValueInput] = useState<string>('');
  const [goalSeekOutput, setGoalSeekOutput] = useState<GoalSeekResult | null>(null);

  useEffect(() => {
    if (activeCalc) {
      const defaults = { ...activeCalc.exampleInputs };
      setInputs(defaults);
      setChartMode('primary');
      setGoalSeekOutput(null);
      const firstNumeric = activeCalc.fields.find((f) => f.type === 'number');
      setGoalDriverKey(firstNumeric?.key ?? '');
      const initialRes = activeCalc.compute(defaults, currency, fxSnapshot);
      if (initialRes.valid && initialRes.primaryMetric?.rawValue !== null && initialRes.primaryMetric?.rawValue !== undefined) {
        setTargetValueInput(String(Number((initialRes.primaryMetric.rawValue * 1.15).toFixed(2))));
      } else {
        setTargetValueInput('');
      }
      setLastCalculatedAt(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    }
  }, [activeCalc?.id]);

  const openCalculator = (id: string) => {
    setSelectedId(id);
    onSelectCalcId?.(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeCalculator = () => {
    setSelectedId(null);
    onSelectCalcId?.(null);
  };

  const result = useMemo(() => {
    if (!activeCalc) return null;
    void calcRevision;
    return activeCalc.compute(inputs, currency, fxSnapshot);
  }, [activeCalc, inputs, currency, fxSnapshot, calcRevision]);

  const graphicalReport = useMemo(() => {
    if (!activeCalc || !result || !result.valid) return null;
    return buildGraphicalReportForCalculator(activeCalc, inputs, result, currency, fxSnapshot);
  }, [activeCalc, inputs, result, currency, fxSnapshot]);

  // Keep WorkspaceContext synced so AI Assistant always sees active calculator output
  useEffect(() => {
    if (activeCalc && result?.valid && result.primaryMetric) {
      setActiveCalculatorContext({
        calculatorId: activeCalc.id,
        calculatorName: activeCalc.name,
        currency,
        inputs,
        primaryLabel: result.primaryMetric.label,
        primaryValue: result.primaryMetric.value,
        metrics: result.metrics.map((m) => ({ label: m.label, value: m.value })),
        interpretation: result.interpretation,
        calculatedAt: lastCalculatedAt,
      });
    }
  }, [activeCalc, result, currency, inputs, lastCalculatedAt, setActiveCalculatorContext]);

  const triggerExplicitCalculate = useCallback(() => {
    if (!activeCalc) return;
    setCalcRevision((r) => r + 1);
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLastCalculatedAt(now);
    setJustCalculated(true);
    setTimeout(() => setJustCalculated(false), 1400);
    const fresh = activeCalc.compute(inputs, currency, fxSnapshot);
    if (!fresh.valid) {
      notify('error', fresh.errors[0] || 'Check highlighted inputs before calculating.');
    } else {
      notify('success', `Calculated ${activeCalc.shortName}: ${fresh.primaryMetric?.value ?? 'Updated'}`);
    }
  }, [activeCalc, inputs, currency, fxSnapshot, notify]);

  const handleFieldChange = (key: string, val: string | number) => {
    setInputs((prev) => ({ ...prev, [key]: val }));
    setLastCalculatedAt(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
  };

  const handleRunGoalSeek = (overrideTarget?: number) => {
    if (!activeCalc || !goalDriverKey) return;
    const targetNum = overrideTarget !== undefined ? overrideTarget : Number(targetValueInput);
    if (!Number.isFinite(targetNum)) {
      notify('error', 'Enter a valid numeric target output figure.');
      return;
    }
    const solved = solveGoalSeek(activeCalc, inputs, goalDriverKey, targetNum, currency, fxSnapshot);
    const alreadyMatched =
      solved.solvedInput !== null && Math.abs(solved.solvedInput - solved.originalInput) < 0.01;
    const displayResult = alreadyMatched
      ? {
          ...solved,
          message: `Target output (${solved.achievedOutput ?? targetNum}) is already achieved at "${solved.fieldLabel}" = ${solved.solvedInput}.`,
        }
      : solved;
    setGoalSeekOutput(displayResult);
    if (displayResult.solvedInput !== null) {
      setInputs((prev) => ({ ...prev, [displayResult.fieldKey]: displayResult.solvedInput! }));
      setCalcRevision((r) => r + 1);
      setLastCalculatedAt(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
      setJustCalculated(true);
      setTimeout(() => setJustCalculated(false), 1400);
      notify(displayResult.success ? 'success' : 'info', displayResult.message);
    } else {
      notify('error', displayResult.message);
    }
  };

  const filteredCalculators = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CALCULATORS.filter((c) => {
      const catOk = categoryFilter === 'All' || c.category === categoryFilter;
      const textOk =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q);
      return catOk && textOk;
    });
  }, [search, categoryFilter]);

  const buildReportPayload = (): UnifiedReportPayload | null => {
    if (!activeCalc || !result || !result.valid) return null;
    const report = graphicalReport;
    return {
      reportType: 'Calculator Graphical Analysis Report',
      title: `${activeCalc.name} — Graphical Analysis Report`,
      organization: 'CalcuAudit Workspace',
      reportingPeriod: new Date().toISOString().slice(0, 10),
      currency: activeCalc.supportsCurrency ? currency : 'N/A',
      generatedDate: new Date().toISOString().slice(0, 10),
      reviewStatus: 'Prepared',
      executiveSummary: result.interpretation,
      purpose: activeCalc.description,
      methodology: `${activeCalc.formulaLabel}: ${activeCalc.formulaText}`,
      keyMetrics: [
        ...(result.primaryMetric
          ? [{ label: result.primaryMetric.label, value: result.primaryMetric.value }]
          : []),
        ...result.metrics.map((m) => ({ label: m.label, value: m.value })),
      ],
      tables: report
        ? [
            {
              title: `${activeCalc.shortName} Breakdown Table`,
              headers: report.tableHeaders,
              rows: report.tableRows,
            },
          ]
        : undefined,
      assumptions: [
        ...activeCalc.fields.map((f) => `${f.label}: ${inputs[f.key] ?? '—'}${f.unit ? ` (${f.unit})` : ''}`),
        ...(report?.takeawayNotes ?? []),
      ],
      limitations: result.warnings.length ? result.warnings : ['Deterministic calculation using Decimal.js precision.'],
      sourceReferences: [`CalcuAudit Calculator Engine (${activeCalc.id})`],
    };
  };

  const handleSave = async () => {
    if (!activeCalc || !result || !result.valid || !result.primaryMetric) return;
    await saveCalculation({
      calculatorId: activeCalc.id,
      calculatorName: activeCalc.name,
      currency: activeCalc.supportsCurrency ? currency : 'UNIT',
      primaryLabel: result.primaryMetric.label,
      primaryValue: result.primaryMetric.value,
      summary: result.interpretation,
      inputs,
    });
  };

  const handleCopySummary = async () => {
    if (!activeCalc || !result || !result.valid) return;
    const lines = [
      `${activeCalc.name} (${currency})`,
      `----------------------------------------`,
      result.primaryMetric ? `${result.primaryMetric.label}: ${result.primaryMetric.value}` : '',
      ...result.metrics.map((m) => `${m.label}: ${m.value}`),
      '',
      `Formula: ${activeCalc.formulaText}`,
      `Summary: ${result.interpretation}`,
    ].filter(Boolean);
    const ok = await copyTextToClipboard(lines.join('\n'));
    notify(ok ? 'success' : 'error', ok ? 'Calculation summary copied to clipboard.' : 'Clipboard access blocked.');
  };

  // =========================================================================
  // DIRECTORY VIEW (All 24 Calculators across 5 Categories)
  // =========================================================================
  if (!activeCalc) {
    return (
      <div className="space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-900 dark:text-blue-400">
              Decimal-Safe Engines · Graphical Reports &amp; Target Goal-Seek
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              All 24 Financial &amp; Business Calculators
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Every calculator features explicit calculation controls, live interactive sliders, target goal-seek tuning, a Graphical Analysis Report, and instant PDF/Excel export.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search calculators"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search 24 calculators..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
              />
            </div>

            <select
              aria-label="Global display currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="px-3 py-2 text-sm font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              {ISO_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {(['All', ...CALCULATOR_CATEGORIES] as const).map((cat) => {
            const active = categoryFilter === cat;
            const count = cat === 'All' ? CALCULATORS.length : CALCULATORS.filter((c) => c.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-blue-800 text-white border-transparent shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>

        {/* Grouped Directory Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredCalculators.map((calc, idx) => (
            <motion.button
              key={calc.id}
              type="button"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: Math.min(idx * 0.015, 0.25) }}
              onClick={() => openCalculator(calc.id)}
              className="ca-card text-left p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl hover:border-blue-800 dark:hover:border-blue-500 transition-all cursor-pointer group flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{calc.category}</span>
                  <span className="font-mono text-[11px]">{calc.supportsCurrency ? currency : 'UNIT'}</span>
                </div>
                <h2 className="mt-2 text-base font-semibold text-slate-900 dark:text-white group-hover:text-blue-900 dark:group-hover:text-blue-400 transition-colors">
                  {calc.name}
                </h2>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                  {calc.description}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-medium text-blue-900 dark:text-blue-400">
                <span className="inline-flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Calculate &amp; Graphical Report</span>
                </span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </motion.button>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // ACTIVE CALCULATOR VIEW (Explicit Calculate + Sliders + Goal-Seek + Graphical Report)
  // =========================================================================
  const numericFields = activeCalc.fields.filter((f) => f.type === 'number');

  return (
    <div className="space-y-8">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <button
            type="button"
            onClick={closeCalculator}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-900 dark:hover:text-blue-400 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to all 24 calculators</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {activeCalc.name}
            </h1>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {activeCalc.category}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            {activeCalc.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeCalc.supportsCurrency && (
            <select
              aria-label="Calculator currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              {ISO_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol})
                </option>
              ))}
            </select>
          )}
          {activeCalc.id === 'currency-converter' && (
            <button
              type="button"
              onClick={() => void refreshFxRates('USD')}
              disabled={fxLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fxLoading ? 'animate-spin' : ''}`} />
              <span>Refresh FX</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!result?.valid}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-800 hover:bg-slate-800 dark:hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>Save Result</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Adjustable Inputs & Goal-Seek Left, Graphical Report Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Inputs + Explicit Calculate CTA + Target Goal-Seek */}
        <div className="lg:col-span-5 space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              triggerExplicitCalculate();
            }}
            className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Adjustable Input Parameters
              </h2>
              <button
                type="button"
                onClick={() => {
                  setInputs({ ...activeCalc.exampleInputs });
                  setGoalSeekOutput(null);
                  setCalcRevision((r) => r + 1);
                  notify('info', 'Reset inputs to default values.');
                }}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Defaults</span>
              </button>
            </div>

            <div className="space-y-4">
              {activeCalc.fields.map((field) => {
                const val = inputs[field.key] ?? '';
                const sliderCfg =
                  field.type === 'number'
                    ? getSliderConfigForField(field, activeCalc.exampleInputs[field.key], val)
                    : null;

                return (
                  <div key={field.key} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`calc-${field.key}`}
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        {field.label}
                        {field.unit && (
                          <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                            ({field.unit === 'currency' ? currency : field.unit})
                          </span>
                        )}
                      </label>
                      {field.type === 'number' && sliderCfg && (
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {sliderCfg.min}–{formatNumber(sliderCfg.max, 0)}
                        </span>
                      )}
                    </div>

                    {field.type === 'select' ? (
                      <select
                        id={`calc-${field.key}`}
                        value={String(val)}
                        onChange={(e) => handleFieldChange(field.key, e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
                      >
                        {field.options?.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : field.type === 'text' ? (
                      <textarea
                        id={`calc-${field.key}`}
                        rows={3}
                        value={String(val)}
                        onChange={(e) => handleFieldChange(field.key, e.target.value)}
                        placeholder={field.placeholder}
                        className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
                      />
                    ) : (
                      <div className="space-y-1.5">
                        <input
                          id={`calc-${field.key}`}
                          type="number"
                          step={field.step ?? 'any'}
                          min={field.min}
                          max={field.max}
                          value={val}
                          onChange={(e) => handleFieldChange(field.key, e.target.value)}
                          placeholder={field.placeholder}
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
                        />
                        {sliderCfg && (
                          <input
                            type="range"
                            aria-label={`Adjust ${field.label}`}
                            min={sliderCfg.min}
                            max={sliderCfg.max}
                            step={sliderCfg.step}
                            value={
                              Number.isFinite(Number(val))
                                ? Math.min(sliderCfg.max, Math.max(sliderCfg.min, Number(val)))
                                : sliderCfg.min
                            }
                            onChange={(e) => handleFieldChange(field.key, Number(e.target.value))}
                            className="w-full h-1.5 accent-blue-900 dark:accent-blue-500 cursor-pointer"
                          />
                        )}
                      </div>
                    )}
                    {field.helper && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{field.helper}</p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Prominent Explicit Calculate CTA Button */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <button
                type="submit"
                className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 active:scale-[0.99] text-white shadow-sm transition-all cursor-pointer"
              >
                <CalcIcon className="w-4 h-4" />
                <span>Calculate</span>
              </button>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className={`w-3.5 h-3.5 ${justCalculated ? 'text-emerald-600' : 'text-slate-400'}`} />
                  {justCalculated ? 'Recalculated & report refreshed' : `Last computed at ${lastCalculatedAt}`}
                </span>
                <span className="font-mono">Decimal.js</span>
              </div>
            </div>
          </form>

          {/* Interactive Target / Goal Adjustment Panel */}
          {numericFields.length > 0 && result?.valid && result.primaryMetric?.rawValue !== null && (
            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Target className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                  <span>Target &amp; Goal Adjustment</span>
                </h3>
                <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
                  Goal-Seek
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Pick an input driver and set a desired target for <strong>{result.primaryMetric?.label}</strong> to automatically solve for the required input figure.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="goal-driver" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Adjustable Driver
                  </label>
                  <select
                    id="goal-driver"
                    value={goalDriverKey}
                    onChange={(e) => setGoalDriverKey(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {numericFields.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="goal-target" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Desired Target Output
                  </label>
                  <input
                    id="goal-target"
                    type="number"
                    step="any"
                    value={targetValueInput}
                    onChange={(e) => setTargetValueInput(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              {/* Quick Target Adjustment Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500 mr-1">Quick target:</span>
                {[-15, -10, 10, 25].map((pct) => {
                  const baseVal = result.primaryMetric?.rawValue ?? 0;
                  const preset = Number((baseVal * (1 + pct / 100)).toFixed(2));
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setTargetValueInput(String(preset));
                        handleRunGoalSeek(preset);
                      }}
                      className="px-2 py-1 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-blue-800 text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      {pct > 0 ? `+${pct}%` : `${pct}%`}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => handleRunGoalSeek()}
                className="w-full h-9 px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-600 text-white transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Solve &amp; Apply Target Figure</span>
              </button>

              <AnimatePresence>
                {goalSeekOutput && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className={`p-3 rounded-lg border text-xs ${
                      goalSeekOutput.success
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                        : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    {goalSeekOutput.message}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Formula Reference */}
          <div className="p-4 bg-slate-100/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {activeCalc.formulaLabel}
            </p>
            <p className="mt-1 font-mono text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
              {activeCalc.formulaText}
            </p>
          </div>
        </div>

        {/* Right Column: Graphical Analysis Report (All 24 Calculators) */}
        <div className="lg:col-span-7 space-y-6">
          {result && !result.valid && (
            <div className="p-5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl space-y-2">
              <div className="flex items-center gap-2 text-red-800 dark:text-red-300 font-semibold text-sm">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Validation Error — Please correct inputs</span>
              </div>
              <ul className="list-disc pl-5 text-xs text-red-700 dark:text-red-300 space-y-1">
                {result.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          {result && result.valid && result.primaryMetric && graphicalReport && (
            <>
              {/* Primary KPI Card + Export Toolbar */}
              <motion.div
                key={`kpi-${calcRevision}-${result.primaryMetric.value}`}
                initial={justCalculated ? { scale: 0.99 } : false}
                animate={{ scale: 1 }}
                transition={{ duration: 0.2 }}
                className={`p-6 bg-white dark:bg-slate-900 border rounded-xl transition-all ${
                  justCalculated
                    ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {result.primaryMetric.label}
                  </p>
                  <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-2 py-0.5 rounded">
                    Graphical Report Ready
                  </span>
                </div>
                <p className="mt-1 font-mono tabular-nums text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white tracking-tight">
                  {result.primaryMetric.value}
                </p>
                {result.primaryMetric.sublabel && (
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                    {result.primaryMetric.sublabel}
                  </p>
                )}

                {/* Secondary KPI Cards */}
                <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-2 gap-4">
                  {result.metrics.map((m) => (
                    <div
                      key={m.label}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800"
                    >
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{m.label}</p>
                      <p className="mt-0.5 font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-white">
                        {m.value}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Export Controls */}
                <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const p = buildReportPayload();
                      if (p) {
                        exportReportToPDF(p);
                        notify('success', 'Calculator Graphical Report PDF downloaded.');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const p = buildReportPayload();
                      if (p) {
                        exportReportToExcel(p);
                        notify('success', 'Excel workbook downloaded.');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportTableToCSV(activeCalc.slug, graphicalReport.tableHeaders, graphicalReport.tableRows);
                      notify('success', 'Breakdown CSV downloaded.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const p = buildReportPayload();
                      if (p) {
                        exportPayloadToJSON(activeCalc.slug, { calculator: activeCalc.id, inputs, result, report: p });
                        notify('success', 'Structured JSON downloaded.');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopySummary()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Summary</span>
                  </button>
                </div>
              </motion.div>

              {/* Warnings */}
              {result.warnings.length > 0 && (
                <div className="p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl space-y-1.5">
                  <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-semibold text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Assumptions &amp; Analytical Cautions</span>
                  </div>
                  {result.warnings.map((w) => (
                    <p key={w} className="text-xs text-amber-900 dark:text-amber-200 pl-6">
                      {w}
                    </p>
                  ))}
                </div>
              )}

              {/* GUARANTEED GRAPHICAL ANALYSIS REPORT (ALL 24 CALCULATORS) */}
              <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Graphical Analysis Report
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {chartMode === 'primary'
                        ? graphicalReport.primaryChartTitle
                        : chartMode === 'sensitivity'
                        ? `Sensitivity Curve: Impact of ±20% change in "${graphicalReport.sensitivityDriverLabel}"`
                        : `${activeCalc.shortName} — Proportional Composition Breakdown`}
                    </p>
                  </div>

                  {/* Interactive Chart Mode Switcher */}
                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setChartMode('primary')}
                      className={`px-2.5 py-1 rounded font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        chartMode === 'primary'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <BarChart3 className="w-3 h-3" />
                      <span>Overview</span>
                    </button>
                    {graphicalReport.sensitivityData.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setChartMode('sensitivity')}
                        className={`px-2.5 py-1 rounded font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          chartMode === 'sensitivity'
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <TrendingUp className="w-3 h-3" />
                        <span>Sensitivity</span>
                      </button>
                    )}
                    {graphicalReport.donutData.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => setChartMode('donut')}
                        className={`px-2.5 py-1 rounded font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          chartMode === 'donut'
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <PieIcon className="w-3 h-3" />
                        <span>Mix</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Interactive Recharts Canvas */}
                <div className="h-64 w-full" data-testid="calculator-graphical-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    {chartMode === 'sensitivity' && graphicalReport.sensitivityData.length > 0 ? (
                      <LineChart data={graphicalReport.sensitivityData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                        <XAxis dataKey="shift" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line
                          type="monotone"
                          dataKey="outputVal"
                          name={result.primaryMetric.label}
                          stroke="#1E3A8A"
                          strokeWidth={2.5}
                          dot={{ r: 4, fill: '#1E3A8A' }}
                          activeDot={{ r: 6 }}
                        />
                      </LineChart>
                    ) : chartMode === 'donut' && graphicalReport.donutData.length >= 2 ? (
                      <PieChart>
                        <Pie
                          data={graphicalReport.donutData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={56}
                          outerRadius={90}
                          paddingAngle={2}
                        >
                          {graphicalReport.donutData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    ) : graphicalReport.primaryChartType === 'area' ? (
                      <AreaChart data={graphicalReport.primaryChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        {graphicalReport.primaryChartKeys.map((k) => (
                          <Area
                            key={k.key}
                            type="monotone"
                            dataKey={k.key}
                            name={k.label}
                            stroke={k.color}
                            fill={k.color}
                            fillOpacity={0.18}
                            strokeWidth={2}
                          />
                        ))}
                      </AreaChart>
                    ) : (
                      <BarChart data={graphicalReport.primaryChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        {graphicalReport.primaryChartKeys.map((k) => (
                          <Bar key={k.key} dataKey={k.key} name={k.label} fill={k.color} radius={[4, 4, 0, 0]} />
                        ))}
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>

                {/* Automated Takeaway Notes */}
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-blue-900 dark:text-blue-400">
                    Automated Analytical Takeaways
                  </p>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {graphicalReport.takeawayNotes.map((note, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="font-mono text-[11px] text-blue-900 dark:text-blue-400 font-bold mt-0.5">
                          0{idx + 1}.
                        </span>
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Breakdown / Schedule Table (Always Available) */}
              <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  {result.tableHeaders ? 'Detailed Calculation Schedule' : 'Complete Input & Metric Breakdown Table'}
                </h3>
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="sticky top-0 bg-white dark:bg-slate-900">
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        {graphicalReport.tableHeaders.map((h) => (
                          <th key={h} className="py-2 pr-4 font-semibold whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                      {graphicalReport.tableRows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          {row.map((cell, ci) => (
                            <td
                              key={ci}
                              className={`py-2 pr-4 whitespace-nowrap ${
                                ci === 0 ? 'font-sans font-medium text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300'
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

              {/* Step-by-Step Mathematical Proof */}
              <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Step-by-Step Mathematical Breakdown
                  </h3>
                  <ol className="mt-3 space-y-2 text-xs font-mono text-slate-700 dark:text-slate-300">
                    {result.steps.map((s) => (
                      <li key={s} className="leading-relaxed">
                        {s}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </>
          )}

          {/* Calculator FAQs */}
          {activeCalc.faqs.length > 0 && (
            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Methodology &amp; Frequently Asked Questions
              </h3>
              <div className="space-y-4">
                {activeCalc.faqs.map((f) => (
                  <div key={f.q}>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">{f.q}</p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{f.a}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
