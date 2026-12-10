import React, { useState } from 'react';
import {
  FileText,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Edit3,
  Check,
  Link2,
  Trash2,
  ShieldCheck,
  LineChart,
  Table as TableIcon,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { DocumentItem } from '../data/sampleAuditData';
import { FileDropzone } from '../components/FileDropzone';
import {
  mapParsedFileToFinancialDataset,
  type ParsedWorkspaceFile,
} from '../engines/fileParser';
import type { AppRoute } from './LandingView';

interface DocumentIntelligenceViewProps {
  onNavigate?: (route: AppRoute) => void;
}

const DOCUMENT_TYPES: DocumentItem['documentType'][] = [
  'Trial Balance',
  'Bank Statement',
  'Sales Invoice',
  'Supplier Invoice',
  'Inventory Register',
  'Fixed Asset Register',
  'Contract / Legal',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function statusClass(status: DocumentItem['status']): string {
  switch (status) {
    case 'Approved':
      return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900';
    case 'Validation required':
    case 'Awaiting review':
      return 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900';
    case 'Failed':
    case 'Rejected':
      return 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 border-red-200 dark:border-red-900';
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}

export function DocumentIntelligenceView({ onNavigate }: DocumentIntelligenceViewProps) {
  const {
    documents,
    setDocuments,
    uploadedDatasets,
    registerParsedFile,
    removeUploadedDataset,
    setActiveUploadedFileId,
    bindAuditPackToEngagement,
    financialDataset,
    setFinancialDataset,
    workingPapers,
    notify,
    logAuditEvent,
  } = useWorkspace();

  const [selectedId, setSelectedId] = useState<string>(documents[0]?.id ?? '');
  const [uploadDocType, setUploadDocType] = useState<DocumentItem['documentType']>('Trial Balance');
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const [previewTab, setPreviewTab] = useState<'table' | 'raw'>('table');

  const activeDoc = documents.find((d) => d.id === selectedId) ?? documents[0] ?? null;
  const activeParsed: ParsedWorkspaceFile | null = activeDoc
    ? uploadedDatasets.find((u) => u.id === activeDoc.id) ?? null
    : null;

  const handleParsedUpload = (parsed: ParsedWorkspaceFile) => {
    registerParsedFile(parsed);
    setSelectedId(parsed.id);
    setPreviewTab(parsed.rows.length > 0 ? 'table' : 'raw');
    const bound = bindAuditPackToEngagement(parsed);
    notify(
      'success',
      `Parsed & bound "${parsed.fileName}" → ${bound.client.name} (${bound.extractedCounts.trialBalanceRows} TB rows, ${bound.extractedCounts.findings} finding(s)).`
    );
  };

  const sendToAuditSuite = () => {
    if (!activeParsed) {
      notify('info', 'Upload a PDF, Word, Excel, CSV, or TXT file first to bind it to the Audit Suite.');
      return;
    }
    setActiveUploadedFileId(activeParsed.id);
    const bound = bindAuditPackToEngagement(activeParsed);
    logAuditEvent('DOC_SENT_TO_AUDIT', `Bound ${activeParsed.fileName} → ${bound.client.name} (${bound.engagement.reference})`);
    notify(
      'success',
      `Bound "${activeParsed.fileName}" to Audit Suite (${bound.client.name} · ${bound.extractedCounts.trialBalanceRows} TB accounts · ${bound.extractedCounts.findings} finding(s)).`
    );
    onNavigate?.('audit');
  };

  const sendToFinancialAnalysis = () => {
    if (!activeParsed) {
      notify('info', 'Upload a PDF, Word, Excel, or CSV file first to map figures into Financial Analysis.');
      return;
    }
    const { updated, mappedKeys } = mapParsedFileToFinancialDataset(activeParsed, financialDataset);
    setFinancialDataset(updated);
    setActiveUploadedFileId(activeParsed.id);
    logAuditEvent('DOC_SENT_TO_FIN_ANALYSIS', `Mapped ${mappedKeys.length} financial metrics from ${activeParsed.fileName}`);
    notify(
      'success',
      mappedKeys.length > 0
        ? `Mapped ${mappedKeys.length} financial statement figures from ${activeParsed.fileName} into Financial Analysis.`
        : `Loaded ${activeParsed.fileName} into Financial Analysis (verify and tune figures on the Inputs tab).`
    );
    onNavigate?.('analysis');
  };

  const updateFieldStatus = (
    docId: string,
    fieldId: string,
    validationStatus: 'Accepted' | 'Corrected' | 'Rejected',
    newNormalized?: string
  ) => {
    setDocuments((prev) =>
      prev.map((d) => {
        if (d.id !== docId) return d;
        const updatedFields = d.extractedFields.map((f) =>
          f.id === fieldId
            ? {
                ...f,
                validationStatus,
                normalizedValue: newNormalized !== undefined ? newNormalized : f.normalizedValue,
              }
            : f
        );
        return { ...d, extractedFields: updatedFields };
      })
    );
    setEditingFieldId(null);
    logAuditEvent('DOC_FIELD_REVIEWED', `${docId} field ${fieldId} marked ${validationStatus}`);
  };

  const updateDocumentStatus = (docId: string, nextStatus: DocumentItem['status']) => {
    const target = documents.find((d) => d.id === docId);
    if (!target) return;
    if (nextStatus === 'Approved') {
      const pendingCount = target.extractedFields.filter((f) => f.validationStatus === 'Pending').length;
      if (pendingCount > 0) {
        notify('error', `Cannot approve ${target.fileName}: ${pendingCount} extracted field(s) still require auditor validation.`);
        return;
      }
    }
    setDocuments((prev) => prev.map((d) => (d.id === docId ? { ...d, status: nextStatus } : d)));
    notify(nextStatus === 'Approved' ? 'success' : 'info', `${target.fileName} status updated to ${nextStatus}.`);
    logAuditEvent('DOC_STATUS_CHANGED', `${target.fileName} → ${nextStatus}`);
  };

  const linkWorkingPaper = (docId: string, wpRef: string) => {
    setDocuments((prev) => prev.map((d) => (d.id === docId ? { ...d, linkedWorkingPaperRef: wpRef || undefined } : d)));
    notify('info', wpRef ? `Evidence linked to Working Paper ${wpRef}.` : 'Working paper link cleared.');
  };

  const removeDocument = (docId: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    removeUploadedDataset(docId);
    if (selectedId === docId) {
      const next = documents.find((d) => d.id !== docId);
      setSelectedId(next?.id ?? '');
    }
    notify('info', 'Document removed from session evidence vault.');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-900 dark:text-blue-400">
            Universal Document Ingestion &amp; Extraction Pipeline
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            Document Intelligence Centre
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Drag and drop PDF, Word (.docx/.doc), Excel (.xlsx/.xls), or CSV files. Extracted tables and numeric figures flow directly into the Audit Suite, Financial Analysis, and AI Assistant.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <label htmlFor="doc-type-select" className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Document Type:
          </label>
          <select
            id="doc-type-select"
            aria-label="Document classification"
            value={uploadDocType}
            onChange={(e) => setUploadDocType(e.target.value as DocumentItem['documentType'])}
            className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            {DOCUMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Universal Drag-and-Drop File Upload Zone */}
      <FileDropzone
        documentType={uploadDocType}
        onParsed={handleParsedUpload}
      />

      {/* Document Register Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {documents.map((doc) => {
          const isSelected = activeDoc?.id === doc.id;
          const pendingFields = doc.extractedFields.filter((f) => f.validationStatus === 'Pending').length;
          const hasParsedRows = uploadedDatasets.some((u) => u.id === doc.id);
          return (
            <button
              key={doc.id}
              type="button"
              onClick={() => setSelectedId(doc.id)}
              className={`ca-card text-left p-4 rounded-xl border transition-all cursor-pointer ${
                isSelected
                  ? 'bg-white dark:bg-slate-900 border-blue-900 dark:border-blue-500 ring-1 ring-blue-900/20'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {doc.fileName}
                  </span>
                </div>
                <span className={`shrink-0 text-[11px] font-medium px-2 py-0.5 rounded border ${statusClass(doc.status)}`}>
                  {doc.status}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>{doc.documentType}</span>
                <span>·</span>
                <span className="font-mono">{formatBytes(doc.sizeBytes)}</span>
                {hasParsedRows && (
                  <>
                    <span>·</span>
                    <span className="font-semibold text-blue-900 dark:text-blue-400">Live Dataset</span>
                  </>
                )}
              </div>
              <div className="mt-2.5 text-xs text-slate-600 dark:text-slate-400">
                {doc.extractedFields.length} extracted field(s)
                {pendingFields > 0 && (
                  <span className="ml-2 text-amber-700 dark:text-amber-400 font-medium">
                    ({pendingFields} pending review)
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Side-by-Side Source Preview & Verification Table */}
      {activeDoc ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left: Source Preview & Pipeline Routing */}
          <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">{activeDoc.fileName}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ID: <span className="font-mono">{activeDoc.id}</span> · Uploaded {activeDoc.uploadedAt}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => removeDocument(activeDoc.id)}
                  title="Remove document"
                  aria-label={`Remove ${activeDoc.fileName}`}
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Pipeline Action Buttons for Uploaded Datasets */}
              {activeParsed && (
                <div className="mt-4 p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-2">
                  <p className="text-[11px] font-semibold text-blue-950 dark:text-blue-200">
                    Connected Workspace Pipelines ({activeParsed.rows.length} rows parsed)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={sendToAuditSuite}
                      className="flex-1 h-8 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Run in Audit Suite</span>
                    </button>
                    <button
                      type="button"
                      onClick={sendToFinancialAnalysis}
                      className="flex-1 h-8 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <LineChart className="w-3.5 h-3.5" />
                      <span>Load in Financial Analysis</span>
                    </button>
                  </div>
                </div>
              )}

              {activeParsed?.warnings && activeParsed.warnings.length > 0 && (
                <div className="mt-3 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-300 space-y-1">
                  {activeParsed.warnings.map((w) => (
                    <p key={w}>{w}</p>
                  ))}
                </div>
              )}

              <div className="mt-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Extracted Content Preview
                  </p>
                  {activeParsed && activeParsed.rows.length > 0 && (
                    <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px]">
                      <button
                        type="button"
                        onClick={() => setPreviewTab('table')}
                        className={`px-2 py-0.5 inline-flex items-center gap-1 cursor-pointer ${
                          previewTab === 'table'
                            ? 'bg-blue-900 text-white'
                            : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <TableIcon className="w-3 h-3" /> Table
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewTab('raw')}
                        className={`px-2 py-0.5 cursor-pointer ${
                          previewTab === 'raw'
                            ? 'bg-blue-900 text-white'
                            : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Raw Text
                      </button>
                    </div>
                  )}
                </div>

                {previewTab === 'table' && activeParsed && activeParsed.rows.length > 0 ? (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto max-h-72">
                    <table className="w-full text-[11px] text-left border-collapse">
                      <thead className="bg-slate-50 dark:bg-slate-950 sticky top-0">
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          {activeParsed.headers.slice(0, 6).map((h) => (
                            <th key={h} className="py-2 px-2.5 font-semibold whitespace-nowrap">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                        {activeParsed.rows.slice(0, 20).map((r, i) => (
                          <tr key={i}>
                            {activeParsed.headers.slice(0, 6).map((h) => (
                              <td key={h} className="py-1.5 px-2.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {r[h] === null || r[h] === undefined ? '—' : String(r[h]).slice(0, 36)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <pre className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap overflow-x-auto max-h-72">
                    {activeDoc.rawPreviewText}
                  </pre>
                )}
              </div>

              <div className="mt-4">
                <label htmlFor="doc-wp-link" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" /> Link to Audit Working Paper
                  </span>
                </label>
                <select
                  id="doc-wp-link"
                  value={activeDoc.linkedWorkingPaperRef ?? ''}
                  onChange={(e) => linkWorkingPaper(activeDoc.id, e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="">Unlinked evidence file</option>
                  {workingPapers.map((wp) => (
                    <option key={wp.id} value={wp.refCode}>
                      {wp.refCode} — {wp.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => updateDocumentStatus(activeDoc.id, 'Approved')}
                className="flex-1 h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Approve Evidence
              </button>
              <button
                type="button"
                onClick={() => updateDocumentStatus(activeDoc.id, 'Rejected')}
                className="h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg border border-red-300 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                Reject
              </button>
            </div>
          </div>

          {/* Right: Traceable Extracted Values Table */}
          <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Traceable Extracted Values &amp; Auditor Validation
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Accept, correct, or reject each extracted figure against the source preview on the left.
                </p>
              </div>
              <span className={`text-xs font-medium px-2.5 py-1 rounded border ${statusClass(activeDoc.status)}`}>
                {activeDoc.status}
              </span>
            </div>

            {activeDoc.extractedFields.length === 0 ? (
              <div className="py-12 text-center">
                <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  No structured numeric fields extracted
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                  Upload a PDF, Word (.docx), Excel (.xlsx/.xls), or CSV statement containing numeric figures for automatic extraction.
                </p>
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3">Field &amp; Provenance</th>
                      <th className="py-2 px-2">Original</th>
                      <th className="py-2 px-2 text-right">Normalized</th>
                      <th className="py-2 px-2">Method / Conf.</th>
                      <th className="py-2 pl-2 text-right">Review Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                    {activeDoc.extractedFields.map((field) => {
                      const isEditing = editingFieldId === field.id;
                      return (
                        <tr key={field.id} className="align-middle hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="py-3 pr-3">
                            <p className="font-medium text-slate-900 dark:text-slate-100">{field.fieldLabel}</p>
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {field.pageOrSheet} · {field.cellOrRow}
                            </p>
                          </td>
                          <td className="py-3 px-2 font-mono text-slate-600 dark:text-slate-400">
                            {field.originalText}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="text"
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  className="w-24 px-2 py-1 text-right text-xs bg-white dark:bg-slate-950 border border-blue-900 rounded"
                                />
                                <button
                                  type="button"
                                  onClick={() => updateFieldStatus(activeDoc.id, field.id, 'Corrected', editValue)}
                                  className="p-1 bg-blue-900 text-white rounded cursor-pointer"
                                  title="Save correction"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {field.currency} {field.normalizedValue}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-2">
                            <p className="text-[11px] text-slate-700 dark:text-slate-300">{field.extractionMethod}</p>
                            <p className="text-[11px] font-mono text-slate-500">
                              {Math.round(field.confidence * 100)}% · {field.validationStatus}
                            </p>
                          </td>
                          <td className="py-3 pl-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => updateFieldStatus(activeDoc.id, field.id, 'Accepted')}
                                title="Accept extracted value"
                                className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                                  field.validationStatus === 'Accepted'
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                                }`}
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingFieldId(field.id);
                                  setEditValue(field.normalizedValue);
                                }}
                                title="Correct value"
                                className="p-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => updateFieldStatus(activeDoc.id, field.id, 'Rejected')}
                                title="Reject extracted value"
                                className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                                  field.validationStatus === 'Rejected'
                                    ? 'bg-red-700 text-white border-red-700'
                                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-950/30'
                                }`}
                              >
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
          <FileText className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">No documents uploaded yet</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Drop a PDF, Word, Excel, or CSV file above to start automated parsing and verification.
          </p>
        </div>
      )}
    </div>
  );
}
