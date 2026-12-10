import type { CalculatorDefinition, CalculatorField, CalculatorResult } from './calculators';
import type { ExchangeRateSnapshot } from './currency';
import { formatNumber } from './currency';

export interface SliderConfig {
  min: number;
  max: number;
  step: number;
}

export interface GraphicalReportBundle {
  primaryChartType: 'area' | 'bar';
  primaryChartTitle: string;
  primaryChartData: Record<string, string | number>[];
  primaryChartKeys: { key: string; label: string; color: string }[];
  sensitivityDriverLabel: string;
  sensitivityData: { shift: string; inputVal: number; outputVal: number }[];
  donutData: { name: string; value: number; color: string }[];
  takeawayNotes: string[];
  tableHeaders: string[];
  tableRows: (string | number)[][];
}

export interface GoalSeekResult {
  success: boolean;
  fieldKey: string;
  fieldLabel: string;
  originalInput: number;
  solvedInput: number | null;
  targetOutput: number;
  achievedOutput: number | null;
  message: string;
}

const PALETTE = ['#1E3A8A', '#0F766E', '#B45309', '#4F46E5', '#BE123C', '#334155'];

export function getSliderConfigForField(
  field: CalculatorField,
  exampleValue: string | number | undefined,
  currentValue: string | number | undefined
): SliderConfig {
  const base = Number(exampleValue ?? currentValue ?? 100);
  const cur = Number(currentValue ?? base);
  const ref = Math.max(Math.abs(isFinite(base) ? base : 100), Math.abs(isFinite(cur) ? cur : 0), 1);

  if (field.unit === '%') {
    const min = field.min !== undefined ? field.min : 0;
    const max = field.max !== undefined ? Math.min(field.max, Math.max(100, Math.ceil(ref * 2))) : Math.max(100, Math.ceil(ref * 2));
    return { min, max, step: field.step ?? (max <= 25 ? 0.25 : 0.5) };
  }
  if (field.unit === 'years' || field.unit === 'wks' || field.unit === 'hrs' || field.unit === 'months') {
    const min = field.min !== undefined ? field.min : 1;
    const max = field.max !== undefined ? field.max : Math.max(60, Math.ceil(ref * 2.5));
    return { min, max, step: field.step ?? (max <= 10 ? 0.5 : 1) };
  }

  const min = field.min !== undefined ? field.min : 0;
  const computedMax = Math.max(ref * 3, min + 100);
  const roundedMax =
    computedMax >= 1_000_000
      ? Math.ceil(computedMax / 100_000) * 100_000
      : computedMax >= 10_000
      ? Math.ceil(computedMax / 1_000) * 1_000
      : computedMax >= 1_000
      ? Math.ceil(computedMax / 100) * 100
      : Math.ceil(computedMax / 10) * 10;
  const max = field.max !== undefined ? Math.min(field.max, Math.max(roundedMax, cur)) : Math.max(roundedMax, cur);
  const rawStep = (max - min) / 100;
  const step =
    field.step ??
    (rawStep >= 1000
      ? 1000
      : rawStep >= 100
      ? 100
      : rawStep >= 10
      ? 10
      : rawStep >= 1
      ? 1
      : 0.1);

  return { min, max: Math.max(max, min + step), step };
}

export function buildGraphicalReportForCalculator(
  calc: CalculatorDefinition,
  inputs: Record<string, string | number>,
  result: CalculatorResult,
  currency: string,
  fxSnapshot?: ExchangeRateSnapshot | null
): GraphicalReportBundle {
  // 1. Primary chart: use calculator's own time-series/chartData if present; otherwise construct crisp visual breakdown
  let primaryChartData = result.chartData && result.chartData.length > 0 ? result.chartData : [];
  let primaryChartKeys = result.chartKeys && result.chartKeys.length > 0 ? result.chartKeys : [];
  let primaryChartType: 'area' | 'bar' = primaryChartData.length > 4 ? 'area' : 'bar';
  let primaryChartTitle =
    primaryChartData.length > 4
      ? `${calc.shortName} — Trajectory & Schedule Projection`
      : `${calc.shortName} — Financial Breakdown Comparison`;

  if (primaryChartData.length === 0) {
    const metricBars: Record<string, string | number>[] = [];
    if (result.primaryMetric && result.primaryMetric.rawValue !== null && isFinite(result.primaryMetric.rawValue)) {
      metricBars.push({
        name: result.primaryMetric.label.slice(0, 22),
        Value: Number(result.primaryMetric.rawValue.toFixed(2)),
      });
    }
    for (const m of result.metrics) {
      if (m.rawValue !== null && isFinite(m.rawValue)) {
        metricBars.push({
          name: m.label.slice(0, 22),
          Value: Number(m.rawValue.toFixed(2)),
        });
      }
    }
    primaryChartData = metricBars.length > 0 ? metricBars : [{ name: calc.shortName, Value: 0 }];
    primaryChartKeys = [{ key: 'Value', label: `Computed Value (${calc.supportsCurrency ? currency : 'Units'})`, color: '#1E3A8A' }];
    primaryChartType = 'bar';
  }

  // 2. Sensitivity Curve on first adjustable numeric field
  const numericFields = calc.fields.filter((f) => f.type === 'number');
  const driverField = numericFields[0];
  const sensitivityData: { shift: string; inputVal: number; outputVal: number }[] = [];
  if (driverField && result.primaryMetric?.rawValue !== null && result.primaryMetric?.rawValue !== undefined) {
    const curVal = Number(inputs[driverField.key] ?? calc.exampleInputs[driverField.key] ?? 0);
    const shifts = [-0.2, -0.1, 0, 0.1, 0.2];
    for (const pct of shifts) {
      const candidate = Number((curVal === 0 ? (pct + 0.3) * 100 : curVal * (1 + pct)).toFixed(2));
      const clamped =
        driverField.min !== undefined && candidate < driverField.min
          ? driverField.min
          : driverField.max !== undefined && candidate > driverField.max
          ? driverField.max
          : candidate;
      const probe = calc.compute({ ...inputs, [driverField.key]: clamped }, currency, fxSnapshot);
      const outVal = probe.valid && probe.primaryMetric?.rawValue !== null && probe.primaryMetric?.rawValue !== undefined
        ? Number(probe.primaryMetric.rawValue.toFixed(2))
        : Number((result.primaryMetric.rawValue ?? 0).toFixed(2));
      sensitivityData.push({
        shift: pct === 0 ? 'Current' : `${pct > 0 ? '+' : ''}${Math.round(pct * 100)}%`,
        inputVal: clamped,
        outputVal: outVal,
      });
    }
  }

  // 3. Composition / Donut Chart data from positive comparable metrics
  const donutCandidates = result.metrics
    .filter((m) => m.rawValue !== null && m.rawValue > 0 && !m.label.toLowerCase().includes('ratio') && !m.label.toLowerCase().includes('multiple') && !m.label.toLowerCase().includes('%'))
    .slice(0, 5);
  const donutData =
    donutCandidates.length >= 2
      ? donutCandidates.map((m, idx) => ({
          name: m.label,
          value: Number((m.rawValue ?? 0).toFixed(2)),
          color: PALETTE[idx % PALETTE.length],
        }))
      : [
          ...(result.primaryMetric && (result.primaryMetric.rawValue ?? 0) > 0
            ? [{ name: result.primaryMetric.label, value: Number((result.primaryMetric.rawValue ?? 0).toFixed(2)), color: PALETTE[0] }]
            : []),
          ...result.metrics
            .filter((m) => m.rawValue !== null && m.rawValue > 0)
            .slice(0, 3)
            .map((m, idx) => ({
              name: m.label,
              value: Number((m.rawValue ?? 0).toFixed(2)),
              color: PALETTE[(idx + 1) % PALETTE.length],
            })),
        ];

  // 4. Automated Takeaway Notes
  const takeawayNotes: string[] = [];
  if (result.primaryMetric) {
    takeawayNotes.push(
      `Primary outcome: ${result.primaryMetric.label} evaluates to ${result.primaryMetric.value}${result.primaryMetric.sublabel ? ` (${result.primaryMetric.sublabel})` : ''}.`
    );
  }
  if (sensitivityData.length >= 5 && driverField) {
    const low = sensitivityData[0].outputVal;
    const mid = sensitivityData[2].outputVal;
    const high = sensitivityData[4].outputVal;
    const swingPct = mid !== 0 ? (((high - low) / Math.abs(mid)) * 100).toFixed(1) : '0.0';
    takeawayNotes.push(
      `Sensitivity check: Varying "${driverField.label}" by ±20% shifts "${result.primaryMetric?.label ?? 'result'}" between ${formatNumber(low, 2)} and ${formatNumber(high, 2)} (${swingPct}% total spread).`
    );
  }
  if (result.warnings.length > 0) {
    takeawayNotes.push(`Risk / Threshold Alert: ${result.warnings[0]}`);
  } else if (result.interpretation) {
    takeawayNotes.push(result.interpretation);
  }

  // 5. Breakdown Table (use schedule table if provided, else build deterministic Audit Summary table)
  const tableHeaders =
    result.tableHeaders && result.tableRows && result.tableRows.length > 0
      ? result.tableHeaders
      : ['Metric / Driver', 'Category', 'Computed / Active Value'];

  const tableRows: (string | number)[][] =
    result.tableHeaders && result.tableRows && result.tableRows.length > 0
      ? result.tableRows
      : [
          ...(result.primaryMetric
            ? [[result.primaryMetric.label, 'Primary Output', result.primaryMetric.value]]
            : []),
          ...result.metrics.map((m) => [m.label, 'Derived Metric', m.value]),
          ...calc.fields.map((f) => [
            f.label,
            'Input Assumption',
            `${inputs[f.key] ?? '—'}${f.unit && f.unit !== 'currency' ? ` ${f.unit}` : f.unit === 'currency' ? ` ${currency}` : ''}`,
          ]),
        ];

  return {
    primaryChartType,
    primaryChartTitle,
    primaryChartData,
    primaryChartKeys,
    sensitivityDriverLabel: driverField?.label ?? 'Primary Input',
    sensitivityData,
    donutData,
    takeawayNotes,
    tableHeaders,
    tableRows,
  };
}

/**
 * Deterministic numeric goal-seek solver (bisection over sensible search range)
 * Solves for the value of `adjustFieldKey` that makes `primaryMetric.rawValue === targetOutputValue`.
 */
export function solveGoalSeek(
  calc: CalculatorDefinition,
  inputs: Record<string, string | number>,
  adjustFieldKey: string,
  targetOutputValue: number,
  currency: string,
  fxSnapshot?: ExchangeRateSnapshot | null
): GoalSeekResult {
  const field = calc.fields.find((f) => f.key === adjustFieldKey && f.type === 'number');
  if (!field) {
    return {
      success: false,
      fieldKey: adjustFieldKey,
      fieldLabel: adjustFieldKey,
      originalInput: 0,
      solvedInput: null,
      targetOutput: targetOutputValue,
      achievedOutput: null,
      message: 'Selected input is not a numeric adjustable field.',
    };
  }

  const origVal = Number(inputs[adjustFieldKey] ?? calc.exampleInputs[adjustFieldKey] ?? 0);
  const evalAt = (candidate: number): number | null => {
    const res = calc.compute({ ...inputs, [adjustFieldKey]: candidate }, currency, fxSnapshot);
    if (!res.valid || res.primaryMetric?.rawValue === null || res.primaryMetric?.rawValue === undefined) {
      return null;
    }
    return res.primaryMetric.rawValue;
  };

  const minBound = field.min !== undefined ? field.min : field.unit === '%' ? 0 : 0.01;
  const maxBound =
    field.max !== undefined
      ? field.max
      : Math.max(Math.abs(origVal) * 20, Math.abs(targetOutputValue) * 10, 1_000_000);

  // Sample 80 grid points across [minBound, maxBound] (log + linear mix) to find sign change bracketing target
  const grid: number[] = [];
  const span = maxBound - minBound;
  for (let i = 0; i <= 40; i++) {
    grid.push(minBound + (span * i) / 40);
  }
  if (origVal > minBound && origVal < maxBound) {
    for (const mult of [0.1, 0.25, 0.5, 0.75, 0.9, 1.0, 1.1, 1.25, 1.5, 2, 3, 5, 10]) {
      const p = origVal * mult;
      if (p >= minBound && p <= maxBound) grid.push(p);
    }
  }
  const sortedGrid = Array.from(new Set(grid)).sort((a, b) => a - b);

  let bestX = origVal;
  let bestErr = Infinity;
  let bestY: number | null = null;
  let bracket: [number, number, number, number] | null = null;

  let prevX: number | null = null;
  let prevDiff: number | null = null;

  for (const x of sortedGrid) {
    const y = evalAt(x);
    if (y === null) continue;
    const diff = y - targetOutputValue;
    const absErr = Math.abs(diff);
    if (absErr < bestErr) {
      bestErr = absErr;
      bestX = x;
      bestY = y;
    }
    if (prevX !== null && prevDiff !== null && ((prevDiff <= 0 && diff >= 0) || (prevDiff >= 0 && diff <= 0))) {
      bracket = [prevX, x, prevDiff, diff];
      break;
    }
    prevX = x;
    prevDiff = diff;
  }

  if (bracket) {
    let [lo, hi, fLo] = bracket;
    for (let iter = 0; iter < 48; iter++) {
      const mid = (lo + hi) / 2;
      const yMid = evalAt(mid);
      if (yMid === null) break;
      const fMid = yMid - targetOutputValue;
      if (Math.abs(fMid) < bestErr) {
        bestErr = Math.abs(fMid);
        bestX = mid;
        bestY = yMid;
      }
      if (Math.abs(fMid) <= Math.max(0.005, Math.abs(targetOutputValue) * 1e-5)) {
        break;
      }
      if ((fLo <= 0 && fMid <= 0) || (fLo >= 0 && fMid >= 0)) {
        lo = mid;
        fLo = fMid;
      } else {
        hi = mid;
      }
    }
  }

  if (bestY === null) {
    return {
      success: false,
      fieldKey: adjustFieldKey,
      fieldLabel: field.label,
      originalInput: origVal,
      solvedInput: null,
      targetOutput: targetOutputValue,
      achievedOutput: null,
      message: `Unable to reach target output by varying ${field.label} within valid bounds.`,
    };
  }

  const roundedInput = Number(bestX.toFixed(field.unit === '%' || Math.abs(bestX) < 100 ? 2 : 2));
  const finalY = evalAt(roundedInput) ?? bestY;
  const tol = Math.max(0.5, Math.abs(targetOutputValue) * 0.02);
  const reached = Math.abs(finalY - targetOutputValue) <= tol;

  return {
    success: reached,
    fieldKey: adjustFieldKey,
    fieldLabel: field.label,
    originalInput: origVal,
    solvedInput: roundedInput,
    targetOutput: targetOutputValue,
    achievedOutput: Number(finalY.toFixed(2)),
    message: reached
      ? `Set "${field.label}" to ${formatNumber(roundedInput, 2)} (from ${formatNumber(origVal, 2)}) to achieve ${formatNumber(finalY, 2)}.`
      : `Closest valid value within bounds is "${field.label}" = ${formatNumber(roundedInput, 2)}, achieving ${formatNumber(finalY, 2)} (target: ${formatNumber(targetOutputValue, 2)}).`,
  };
}
