import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Layers,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import { parseUniversalNumber } from '../intake/layer6Normalise';
import { recomputeDocumentTbDiagnostic } from '../intake/pipeline';
import type {
  ColumnSemanticRole,
  DelimiterOption,
  IntakeDocumentResult,
  IntakeParseOptions,
  IntakeScaleUnit,
  IntakeSignConvention,
  SheetContentKind,
  TextEncodingOption,
} from '../intake/types';

export interface StagedIntakeItem {
  id: string;
  fileName: string;
  bytes: Uint8Array;
  document: IntakeDocumentResult;
  options: IntakeParseOptions;
  ocrReviewed: boolean;
  aiMessage?: string;
}

interface IntakeReviewPanelProps {
  items: StagedIntakeItem[];
  activeId: string;
  reparsing: boolean;
  runningAi: boolean;
  onSelectItem: (id: string) => void;
  onUpdateDocument: (id: string, nextDoc: IntakeDocumentResult) => void;
  onToggleOcrReviewed: (id: string, checked: boolean) => void;
  onReparse: (id: string, nextOptions: IntakeParseOptions) => void;
  onRunAiFallback: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onApplyItem: (id: string) => void;
  onApplyAll: () => void;
  onCancelAll: () => void;
}

const COLUMN_ROLE_OPTIONS: { value: ColumnSemanticRole; label: string }[] = [
  { value: 'account_code', label: 'Account Code' },
  { value: 'account_name', label: 'Account Name' },
  { value: 'debit', label: 'Debit' },
  { value: 'credit', label: 'Credit' },
  { value: 'signed_balance', label: 'Signed Balance' },
  { value: 'prior_balance', label: 'Prior Balance' },
  { value: 'fs_mapping', label: 'FS Mapping' },
  { value: 'notes', label: 'Notes' },
  { value: 'date', label: 'Date' },
  { value: 'reference', label: 'Reference' },
  { value: 'ignore', label: 'Ignore' },
];

const CONTENT_KIND_LABELS: Record<SheetContentKind, string> = {
  trial_balance: 'Trial Balance',
  income_statement: 'Income Statement',
  balance_sheet: 'Balance Sheet',
  aje_schedule: 'AJE Schedule',
  je_list: 'Journal Entries',
  bank_reconciliation: 'Bank Recon',
  ecl_schedule: 'ECL Aging',
  unrecorded_liabilities: 'Unrecorded Liab.',
  covenants: 'Covenants',
  materiality: 'Materiality',
  client_profile: 'Entity Profile',
  other: 'Schedule / Table',
};

const LAYOUT_LABELS: Record<IntakeDocumentResult['detectedLayout'], string> = {
  code_name_dr_cr: 'Code + Name + Debit / Credit',
  code_name_signed: 'Code + Name + Signed Amount',
  name_amount_only: 'Name + Amount Only',
  financial_statement: 'Financial Statement',
  multi_period_comparative: 'Multi-Period Comparative',
  dotted_leader_free_text: 'Free-Text / Dotted Leaders',
  key_value_metadata: 'Key / Value Metadata',
  generic_table: 'Structured Table',
};

export function IntakeReviewPanel({
  items,
  activeId,
  reparsing,
  runningAi,
  onSelectItem,
  onUpdateDocument,
  onToggleOcrReviewed,
  onReparse,
  onRunAiFallback,
  onRemoveItem,
  onApplyItem,
  onApplyAll,
  onCancelAll,
}: IntakeReviewPanelProps) {
  const activeItem = items.find((i) => i.id === activeId) ?? items[0];
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [showAllRows, setShowAllRows] = useState(false);

  const doc = activeItem?.document;
  const activeSheet = useMemo(() => {
    if (!doc || doc.sheets.length === 0) return null;
    const clampedIdx = Math.min(selectedSheetIdx, doc.sheets.length - 1);
    return doc.sheets[clampedIdx] ?? doc.sheets[0];
  }, [doc, selectedSheetIdx]);

  if (!activeItem || !doc) return null;

  const isTextLike =
    doc.identification.detectedType === 'csv' ||
    doc.identification.detectedType === 'tsv' ||
    doc.identification.detectedType === 'txt';

  const isSpreadsheet =
    doc.identification.detectedType === 'xlsx' ||
    doc.identification.detectedType === 'xlsm' ||
    doc.identification.detectedType === 'xlsb' ||
    doc.identification.detectedType === 'ods' ||
    doc.identification.detectedType === 'xls';

  const totalAccountRows = doc.sheets
    .filter((s) => s.included)
    .reduce((sum, s) => sum + s.rows.length, 0);
  const totalSubtotalRows = doc.sheets
    .filter((s) => s.included)
    .reduce((sum, s) => sum + s.subtotalRows.length, 0);

  const updateMeta = <K extends keyof IntakeDocumentResult['metadata']>(
    key: K,
    value: IntakeDocumentResult['metadata'][K]
  ) => {
    const next = recomputeDocumentTbDiagnostic({
      ...doc,
      metadata: { ...doc.metadata, [key]: value },
    });
    onUpdateDocument(activeItem.id, next);
  };

  const updateSignConvention = (signConvention: IntakeSignConvention) => {
    const next = recomputeDocumentTbDiagnostic({ ...doc, signConvention });
    onUpdateDocument(activeItem.id, { ...next, signConvention });
  };

  const toggleSheetIncluded = (sheetId: string) => {
    const nextSheets = doc.sheets.map((s) =>
      s.id === sheetId ? { ...s, included: !s.included } : s
    );
    onUpdateDocument(activeItem.id, recomputeDocumentTbDiagnostic({ ...doc, sheets: nextSheets }));
  };

  const updateColumnRole = (sheetId: string, header: string, role: ColumnSemanticRole) => {
    const nextSheets = doc.sheets.map((s) =>
      s.id === sheetId
        ? { ...s, columnMapping: { ...s.columnMapping, [header]: role } }
        : s
    );
    onUpdateDocument(activeItem.id, recomputeDocumentTbDiagnostic({ ...doc, sheets: nextSheets }));
  };

  const updateCellValue = (sheetId: string, rowId: string, header: string, rawInput: string) => {
    const nextSheets = doc.sheets.map((s) => {
      if (s.id !== sheetId) return s;
      const role = s.columnMapping[header];
      const isMonetaryRole =
        role === 'debit' || role === 'credit' || role === 'signed_balance' || role === 'prior_balance';
      const nextRows = s.rows.map((r) => {
        if (r.id !== rowId) return r;
        const parsed = parseUniversalNumber(rawInput);
        const nextVal =
          rawInput.trim() === ''
            ? null
            : isMonetaryRole && parsed.value !== null
            ? parsed.value
            : !isMonetaryRole && parsed.value !== null && /^\s*[-+$€£¥₹(]?\d/.test(rawInput) && role !== 'account_code'
            ? parsed.value
            : rawInput;
        return {
          ...r,
          cells: { ...r.cells, [header]: nextVal },
          rawCells: { ...r.rawCells, [header]: rawInput },
          unreadableCols: r.unreadableCols?.filter((c) => c !== header),
        };
      });
      return { ...s, rows: nextRows };
    });
    onUpdateDocument(activeItem.id, recomputeDocumentTbDiagnostic({ ...doc, sheets: nextSheets }));
  };

  const canApplyActive = !doc.ocrUsed || activeItem.ocrReviewed;
  const canApplyAll = items.every((it) => !it.document.ocrUsed || it.ocrReviewed);
  const previewRows = activeSheet
    ? showAllRows
      ? activeSheet.rows
      : activeSheet.rows.slice(0, 40)
    : [];

  return (
    <div
      data-testid="intake-review-panel"
      className="rounded-xl border border-blue-200 dark:border-blue-900/70 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
    >
      {/* Top Header */}
      <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-900 text-white flex items-center justify-center shrink-0">
            <Table2 className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Detected Data — Review Before Calculating
              </h4>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                {doc.identification.detectedType.toUpperCase()}
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-900/50 text-blue-900 dark:text-blue-200">
                {doc.parseLayerUsed}
              </span>
              {doc.aiFallbackUsed && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200">
                  AI-extracted - verify
                </span>
              )}
              {doc.ocrUsed && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200">
                  OCR — Verify Required
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {doc.fileName} · {doc.pageOrSheetCount} {isSpreadsheet ? 'sheet(s)' : 'page(s)'} ·{' '}
              {LAYOUT_LABELS[doc.detectedLayout]} · {totalAccountRows} account row(s)
              {totalSubtotalRows > 0 ? ` (${totalSubtotalRows} subtotal row(s) separated)` : ''} ·{' '}
              Confidence {Math.round(doc.confidence * 100)}%
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={runningAi || reparsing}
            onClick={() => onRunAiFallback(activeItem.id)}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
            title="Optional Layer 5 AI extraction (runs only if server API key is configured)"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span>{runningAi ? 'Running AI...' : 'AI Fallback (Optional)'}</span>
          </button>
          <button
            type="button"
            onClick={onCancelAll}
            className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Dismiss</span>
          </button>
        </div>
      </div>

      {/* Multi-File Tab Strip */}
      {items.length > 1 && (
        <div className="px-4 py-2 bg-slate-100/70 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mr-1">
            Staged Files ({items.length}):
          </span>
          {items.map((it) => {
            const isSel = it.id === activeItem.id;
            return (
              <div
                key={it.id}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border transition-colors ${
                  isSel
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-blue-500'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectItem(it.id);
                    setSelectedSheetIdx(0);
                  }}
                  className="inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3 h-3" />
                  <span className="max-w-[160px] truncate">{it.fileName}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveItem(it.id)}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                  aria-label={`Remove ${it.fileName}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="p-4 space-y-4">
        {/* Detected Metadata Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Entity Name
            </span>
            <input
              type="text"
              value={doc.metadata.entityName}
              onChange={(e) => updateMeta('entityName', e.target.value)}
              className="mt-1 w-full h-8 px-2.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Period End
            </span>
            <input
              type="text"
              placeholder="YYYY-MM-DD"
              value={doc.metadata.periodEnd}
              onChange={(e) => updateMeta('periodEnd', e.target.value)}
              className="mt-1 w-full h-8 px-2.5 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Currency
            </span>
            <input
              type="text"
              value={doc.metadata.currency}
              onChange={(e) => updateMeta('currency', e.target.value.toUpperCase().slice(0, 6))}
              className="mt-1 w-full h-8 px-2.5 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Scale / Units
            </span>
            <select
              value={doc.metadata.scale}
              onChange={(e) => updateMeta('scale', e.target.value as IntakeScaleUnit)}
              className="mt-1 w-full h-8 px-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              <option value="units">Exact Units (×1)</option>
              <option value="thousands">Thousands (&apos;000 ×1,000)</option>
              <option value="millions">Millions (×1,000,000)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Sign Convention
            </span>
            <select
              value={doc.signConvention}
              onChange={(e) => updateSignConvention(e.target.value as IntakeSignConvention)}
              className="mt-1 w-full h-8 px-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              <option value="separate_dr_cr">Separate Debit / Credit Columns</option>
              <option value="debit_positive">Signed: Debit (+) / Credit (-)</option>
              <option value="credit_positive">Signed: Credit (+) / Debit (-)</option>
              <option value="unknown">Auto / Unspecified</option>
            </select>
          </label>
        </div>

        {/* CSV/TSV/TXT Live Encoding, Delimiter & Header Row Override Bar */}
        {isTextLike && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Encoding {doc.detectedEncoding ? `(detected: ${doc.detectedEncoding})` : ''}
              </span>
              <select
                disabled={reparsing}
                value={activeItem.options.encoding ?? 'auto'}
                onChange={(e) =>
                  onReparse(activeItem.id, {
                    ...activeItem.options,
                    encoding: e.target.value as TextEncodingOption,
                  })
                }
                className="mt-1 h-8 px-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white block"
              >
                <option value="auto">Auto-Detect</option>
                <option value="utf-8">UTF-8</option>
                <option value="utf-16le">UTF-16 LE</option>
                <option value="utf-16be">UTF-16 BE</option>
                <option value="windows-1252">Windows-1252</option>
                <option value="iso-8859-1">ISO-8859-1 (Latin-1)</option>
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Delimiter {doc.detectedDelimiter ? `(detected: ${doc.detectedDelimiter === '\t' ? 'TAB' : doc.detectedDelimiter})` : ''}
              </span>
              <select
                disabled={reparsing}
                value={activeItem.options.delimiter ?? 'auto'}
                onChange={(e) =>
                  onReparse(activeItem.id, {
                    ...activeItem.options,
                    delimiter: e.target.value as DelimiterOption,
                  })
                }
                className="mt-1 h-8 px-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white block"
              >
                <option value="auto">Auto-Detect</option>
                <option value=",">Comma (,)</option>
                <option value=";">Semicolon (;)</option>
                <option value={'\t'}>Tab (\t)</option>
                <option value="|">Pipe (|)</option>
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Header Row (1-based)
              </span>
              <input
                type="number"
                min={1}
                max={50}
                disabled={reparsing}
                value={(activeItem.options.headerRowOverride ?? activeSheet?.headerRowIndex ?? 0) + 1}
                onChange={(e) => {
                  const n = Math.max(1, Number(e.target.value) || 1);
                  onReparse(activeItem.id, {
                    ...activeItem.options,
                    headerRowOverride: n - 1,
                  });
                }}
                className="mt-1 w-24 h-8 px-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white block"
              />
            </label>

            {reparsing && (
              <span className="inline-flex items-center gap-1.5 text-xs text-blue-700 dark:text-blue-400 pb-1">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                Re-parsing locally...
              </span>
            )}
          </div>
        )}

        {/* Spreadsheet Hidden Rows / Columns Toggle */}
        {isSpreadsheet && (
          <div className="flex flex-wrap items-center gap-4 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              Workbook Options:
            </span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(activeItem.options.excludeHiddenRows)}
                disabled={reparsing}
                onChange={(e) =>
                  onReparse(activeItem.id, {
                    ...activeItem.options,
                    excludeHiddenRows: e.target.checked,
                  })
                }
              />
              <span>Exclude hidden rows</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(activeItem.options.excludeHiddenCols)}
                disabled={reparsing}
                onChange={(e) =>
                  onReparse(activeItem.id, {
                    ...activeItem.options,
                    excludeHiddenCols: e.target.checked,
                  })
                }
              />
              <span>Exclude hidden columns</span>
            </label>
          </div>
        )}

        {/* Sheet / Section Picker */}
        {doc.sheets.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <Layers className="w-3.5 h-3.5" />
              <span>Detected Sheets / Sections ({doc.sheets.length}) — click to preview, check to include</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {doc.sheets.map((s, idx) => {
                const isActive = idx === Math.min(selectedSheetIdx, doc.sheets.length - 1);
                return (
                  <div
                    key={s.id}
                    className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${
                      isActive
                        ? 'border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-950 dark:text-blue-100'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={s.included}
                      onChange={() => toggleSheetIncluded(s.id)}
                      aria-label={`Include ${s.name}`}
                      className="cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSheetIdx(idx);
                        setShowAllRows(false);
                      }}
                      className="text-left inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span className="font-semibold">{s.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {CONTENT_KIND_LABELS[s.contentKind]}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">({s.rows.length})</span>
                      {s.hidden && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                          <EyeOff className="w-2.5 h-2.5" />
                          Hidden
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TB Balance Diagnostic & Subtotal Cross-Checks */}
        {doc.tbDiagnostic.tested && (
          <div
            className={`p-3 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
              doc.tbDiagnostic.balanced
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="flex items-start gap-2">
              {doc.tbDiagnostic.balanced ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              )}
              <div>
                <p className="font-semibold">{doc.tbDiagnostic.explanation}</p>
                {doc.metadata.scaleEvidence && (
                  <p className="text-[11px] opacity-80 mt-0.5">
                    Scale detected from &ldquo;{doc.metadata.scaleEvidence}&rdquo; ({doc.metadata.scale}) — applied automatically on Apply &amp; Calculate.
                  </p>
                )}
              </div>
            </div>
            <div className="font-mono text-[11px] tabular-nums flex items-center gap-3">
              <span>Dr: {doc.tbDiagnostic.totalDebits.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
              <span>Cr: {doc.tbDiagnostic.totalCredits.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
              <span>Var: {doc.tbDiagnostic.variance.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
            </div>
          </div>
        )}

        {/* Subtotal Cross-Checks Summary */}
        {activeSheet && activeSheet.subtotalCrossChecks.length > 0 && (
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs">
            <p className="font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Subtotal Cross-Checks ({activeSheet.subtotalCrossChecks.length} separated from account rows to prevent double-counting):
            </p>
            <div className="flex flex-wrap gap-2">
              {activeSheet.subtotalCrossChecks.slice(0, 6).map((chk, i) => (
                <span
                  key={i}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[11px] ${
                    chk.matched
                      ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200'
                      : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {chk.label}: {chk.reportedAmount.toLocaleString()} ({chk.matched ? 'OK' : `diff ${chk.variance.toLocaleString()}`})
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Processing Limits / Partial Extraction Honest Disclosure */}
        {doc.processingLimits && doc.processingLimits.length > 0 && (
          <div
            data-testid="intake-processing-limits"
            className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-100 space-y-1.5"
          >
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <span>Partial Processing Limit Reached (Never Silently Truncated)</span>
            </p>
            {doc.processingLimits.map((lim, idx) => (
              <div key={idx} className="flex flex-wrap items-center justify-between gap-2 pl-5">
                <span>{lim.message}</span>
                <span className="font-mono text-[11px] font-semibold">
                  Processed {lim.processedCount.toLocaleString()} / {lim.totalCount.toLocaleString()} ({lim.remainingCount.toLocaleString()} remaining)
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Financial Data Validation Engine Summary (Pre-Calculation Gate) */}
        {doc.validationReport && (
          <div
            data-testid="intake-validation-panel"
            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  Financial Data Validation Engine (Pre-Calculation Checks)
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                    doc.validationReport.status === 'Valid'
                      ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200'
                      : doc.validationReport.status === 'Errors Found'
                      ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-200'
                      : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {doc.validationReport.status}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                {[
                  ['TB', doc.validationReport.statementCoverage.trialBalance],
                  ['P&L', doc.validationReport.statementCoverage.incomeStatement],
                  ['BS', doc.validationReport.statementCoverage.balanceSheet],
                  ['CF', doc.validationReport.statementCoverage.cashFlow],
                  ['Equity', doc.validationReport.statementCoverage.equityChanges],
                  ['Notes', doc.validationReport.statementCoverage.notesAndDisclosures],
                ].map(([label, present]) => (
                  <span
                    key={String(label)}
                    className={`px-1.5 py-0.5 rounded border ${
                      present
                        ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 font-semibold'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-400'
                    }`}
                  >
                    {label}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono text-[11px]">
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] text-slate-500">TB Balance</div>
                <div
                  className={`font-bold ${
                    doc.validationReport.trialBalance.isBalanced ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {doc.validationReport.trialBalance.evaluated
                    ? doc.validationReport.trialBalance.isBalanced
                      ? 'Balanced (0.00)'
                      : `Diff ${doc.validationReport.trialBalance.difference.toLocaleString()}`
                    : 'N/A'}
                </div>
              </div>
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] text-slate-500">A = L + E Equation</div>
                <div
                  className={`font-bold ${
                    doc.validationReport.financialStatements.accountingEquationBalanced
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {doc.validationReport.financialStatements.evaluated
                    ? doc.validationReport.financialStatements.accountingEquationBalanced
                      ? 'Reconciled'
                      : `Var ${doc.validationReport.financialStatements.accountingEquationVariance.toLocaleString()}`
                    : 'Pending Map'}
                </div>
              </div>
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] text-slate-500">Unmapped Accts</div>
                <div className="font-bold text-slate-800 dark:text-slate-100">
                  {doc.validationReport.trialBalance.unmappedAccountCount}
                </div>
              </div>
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] text-slate-500">Duplicates / No Code</div>
                <div className="font-bold text-slate-800 dark:text-slate-100">
                  {doc.validationReport.trialBalance.duplicateAccountCount} / {doc.validationReport.trialBalance.missingAccountCodeCount}
                </div>
              </div>
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] text-slate-500">Invalid Amounts</div>
                <div
                  className={`font-bold ${
                    doc.validationReport.trialBalance.invalidAmountCount > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {doc.validationReport.trialBalance.invalidAmountCount}
                </div>
              </div>
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] text-slate-500">Currencies / Period</div>
                <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                  {doc.validationReport.trialBalance.detectedCurrencies.join(', ') || doc.metadata.currency}
                  {doc.validationReport.trialBalance.periodMismatchCount > 0
                    ? ` (${doc.validationReport.trialBalance.periodMismatchCount} out)`
                    : ''}
                </div>
              </div>
            </div>

            {doc.validationReport.issues.length > 0 && (
              <div className="space-y-1 pt-1">
                {doc.validationReport.issues.slice(0, 5).map((iss) => (
                  <p
                    key={iss.id}
                    className={`flex items-start gap-1.5 text-[11px] ${
                      iss.severity === 'error'
                        ? 'text-rose-700 dark:text-rose-300 font-medium'
                        : 'text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{iss.message}</span>
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Warnings & AI Notice */}
        {(doc.warnings.length > 0 || activeItem.aiMessage) && (
          <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 space-y-1">
            {activeItem.aiMessage && (
              <p className="font-semibold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{activeItem.aiMessage}</span>
              </p>
            )}
            {doc.warnings.slice(0, 6).map((w, i) => (
              <p key={i} className="flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{w}</span>
              </p>
            ))}
          </div>
        )}

        {/* Editable Preview Table with Per-Column Role Mapping */}
        {activeSheet && activeSheet.headers.length > 0 && (
          <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
            <div className="overflow-x-auto max-h-[340px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-2.5 py-2 font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap w-24">
                      Source
                    </th>
                    {activeSheet.headers.map((h) => (
                      <th key={h} className="px-2 py-2 min-w-[130px] align-top">
                        <div className="font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[180px]" title={h}>
                          {h}
                        </div>
                        <select
                          aria-label={`Column mapping for ${h}`}
                          value={activeSheet.columnMapping[h] ?? 'ignore'}
                          onChange={(e) =>
                            updateColumnRole(activeSheet.id, h, e.target.value as ColumnSemanticRole)
                          }
                          className="mt-1 w-full h-6 px-1 text-[11px] rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                        >
                          {COLUMN_ROLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {previewRows.map((row) => (
                    <tr
                      key={row.id}
                      className={`${
                        row.isDuplicate
                          ? 'bg-amber-50/50 dark:bg-amber-950/20'
                          : row.isHidden
                          ? 'bg-slate-50 dark:bg-slate-800/40 opacity-80'
                          : 'bg-white dark:bg-slate-900'
                      }`}
                    >
                      <td className="px-2.5 py-1.5 font-mono text-[10px] text-slate-500 whitespace-nowrap align-top">
                        <div>R{row.sourceRef.rowNumber}</div>
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {row.isHidden && (
                            <span className="px-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                              Hidden
                            </span>
                          )}
                          {row.isDuplicate && (
                            <span className="px-1 rounded bg-amber-100 text-amber-800">Dup</span>
                          )}
                          {row.isOcrDerived && (
                            <span className="px-1 rounded bg-amber-100 text-amber-800">OCR</span>
                          )}
                          {row.isAiExtracted && (
                            <span className="px-1 rounded bg-blue-100 text-blue-800">AI</span>
                          )}
                        </div>
                      </td>
                      {activeSheet.headers.map((h) => {
                        const val = row.cells[h];
                        const isUnreadable = row.unreadableCols?.includes(h);
                        const isNoCache = row.formulaMissingCacheCols?.includes(h);
                        const displayVal = val === null || val === undefined ? '' : String(val);
                        return (
                          <td key={h} className="px-1.5 py-1 align-top">
                            <input
                              type="text"
                              value={displayVal}
                              placeholder={
                                isUnreadable
                                  ? 'Unreadable OCR'
                                  : isNoCache
                                  ? 'Formula (no cache)'
                                  : ''
                              }
                              onChange={(e) => updateCellValue(activeSheet.id, row.id, h, e.target.value)}
                              className={`w-full h-7 px-2 text-xs rounded border transition-colors ${
                                isUnreadable || isNoCache
                                  ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                                  : 'border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-600 bg-transparent text-slate-900 dark:text-slate-100'
                              } ${typeof val === 'number' ? 'font-mono text-right tabular-nums' : ''}`}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {previewRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={activeSheet.headers.length + 1}
                        className="px-4 py-6 text-center text-slate-500"
                      >
                        No data rows detected in this sheet. Try adjusting the Header Row or Delimiter above, or click AI Fallback (Optional).
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {activeSheet.rows.length > 40 && (
              <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>
                  Showing {previewRows.length} of {activeSheet.rows.length} rows in &ldquo;{activeSheet.name}&rdquo;
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllRows((v) => !v)}
                  className="font-semibold text-blue-800 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {showAllRows ? 'Show first 40 rows' : `Show all ${activeSheet.rows.length} rows`}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Mandatory OCR Verification Gate */}
        {doc.ocrUsed && (
          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-100 cursor-pointer">
            <input
              type="checkbox"
              checked={activeItem.ocrReviewed}
              onChange={(e) => onToggleOcrReviewed(activeItem.id, e.target.checked)}
              className="mt-0.5 cursor-pointer"
            />
            <span className="flex items-start gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400 mt-0.5" />
              <span>
                <strong>Mandatory OCR Review:</strong> I have inspected the OCR-extracted numbers, checked any flagged unreadable cells, and verified the totals above before calculating.
              </span>
            </span>
          </label>
        )}

        {/* Action Footer */}
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            All numbers parsed locally in your browser · Subtotals excluded from account totals · Scale ({doc.metadata.scale}) applied on confirm.
          </p>
          <div className="flex items-center gap-2">
            {items.length > 1 && (
              <button
                type="button"
                disabled={!canApplyAll || reparsing || runningAi}
                onClick={onApplyAll}
                className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-blue-800 text-blue-900 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Apply All ({items.length})</span>
              </button>
            )}
            <button
              type="button"
              data-testid="intake-apply-button"
              disabled={!canApplyActive || reparsing || runningAi}
              onClick={() => onApplyItem(activeItem.id)}
              className="h-9 px-5 inline-flex items-center gap-2 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Apply &amp; Calculate</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
