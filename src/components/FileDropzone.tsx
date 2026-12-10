import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Upload,
  FileSpreadsheet,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Lock,
  Languages,
  RefreshCw,
} from 'lucide-react';
import {
  checkBackendHealth,
  extractPdfViaMultimodalApi,
  isPdfFile,
  PdfMultimodalExtractionError,
  type ParsedWorkspaceFile,
} from '../engines/fileParser';
import type { DocumentItem } from '../data/sampleAuditData';
import { DEFAULT_INTAKE_LIMITS } from '../intake/config';
import { OCR_LANGUAGE_PACKS } from '../intake/layer4Ocr';
import {
  buildParsedWorkspaceFileFromIntake,
  reparseIntakeDocument,
  runOptionalAiFallback,
  runUniversalIntakePipeline,
} from '../intake/pipeline';
import {
  IntakePasswordRequiredError,
  type IntakeDocumentResult,
  type IntakeParseOptions,
} from '../intake/types';
import { IntakeReviewPanel, type StagedIntakeItem } from './IntakeReviewPanel';

interface FileDropzoneProps {
  title?: string;
  subtitle?: string;
  documentType?: DocumentItem['documentType'];
  compact?: boolean;
  onParsed: (parsed: ParsedWorkspaceFile) => void;
}

interface PendingPasswordPrompt {
  file: File;
  fileType: 'pdf' | 'excel';
  message: string;
  incorrectPassword: boolean;
}

export function FileDropzone({
  title = 'Drop PDF, Excel, CSV, TSV, Word, ZIP, or Scanned Image files here',
  subtitle = 'Local-first browser parsing up to 50 MB (.pdf, .xlsx, .xls, .xlsm, .xlsb, .ods, .csv, .tsv, .txt, .docx, .doc, .zip, .png, .jpg) — multi-file ready, zero API key required.',
  documentType = 'Trial Balance',
  compact = false,
  onParsed,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [failedPdfFile, setFailedPdfFile] = useState<File | null>(null);
  const [lastSuccess, setLastSuccess] = useState<string | null>(null);

  // Layer 7 staged items for "Detected Data" review before calculating
  const [stagedItems, setStagedItems] = useState<StagedIntakeItem[]>([]);
  const [activeStagedId, setActiveStagedId] = useState<string>('');
  const [reparsing, setReparsing] = useState(false);
  const [runningAi, setRunningAi] = useState(false);

  // Transient password prompt (NEVER stored anywhere in state/localStorage after decrypt attempt)
  const [passwordPrompt, setPasswordPrompt] = useState<PendingPasswordPrompt | null>(null);
  const [passwordInput, setPasswordInput] = useState('');

  // Optional OCR language selector (default English)
  const [ocrLanguages, setOcrLanguages] = useState<string[]>(['eng']);
  const [showOcrLangs, setShowOcrLangs] = useState(false);

  // Live backend AI Extraction Server status (strict JSON GET /api/health with status === 'ok')
  const [serverStatus, setServerStatus] = useState<'starting' | 'online'>('starting');
  const [checkingServer, setCheckingServer] = useState(false);

  const runServerHealthCheck = useCallback(async () => {
    setCheckingServer(true);
    try {
      const result = await checkBackendHealth();
      setServerStatus(result.ready ? 'online' : 'starting');
    } finally {
      setCheckingServer(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const verify = async () => {
      const result = await checkBackendHealth();
      if (!active) return;
      if (result.ready) {
        setServerStatus('online');
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
      } else {
        setServerStatus('starting');
      }
    };

    void verify();
    pollTimer = setInterval(() => {
      void verify();
    }, 5000);

    return () => {
      active = false;
      if (pollTimer) clearInterval(pollTimer);
    };
  }, []);

  const toggleOcrLang = (code: string) => {
    setOcrLanguages((prev) => {
      if (prev.includes(code)) {
        const next = prev.filter((c) => c !== code);
        return next.length > 0 ? next : ['eng'];
      }
      return [...prev, code];
    });
  };

  const processSingleFile = async (file: File, transientPassword?: string): Promise<StagedIntakeItem | null> => {
    const parseOptions: IntakeParseOptions = {
      documentType,
      ocrLanguages,
      ...(transientPassword ? { password: transientPassword } : {}),
    };
    const { document, bytes } = await runUniversalIntakePipeline(file, parseOptions, (pct, label) => {
      setProgress(pct);
      setStage(label);
    });

    // Strip password from retained options immediately (never stored!)
    const safeOptions: IntakeParseOptions = {
      documentType,
      ocrLanguages,
    };

    return {
      id: document.id,
      fileName: file.name,
      bytes,
      document,
      options: safeOptions,
      ocrReviewed: !document.ocrUsed,
    };
  };

  const processFiles = async (files: FileList | File[]) => {
    const allFiles = Array.from(files);
    if (allFiles.length === 0) return;

    const maxBatch = DEFAULT_INTAKE_LIMITS.maxFilesPerBatch;
    const list = allFiles.slice(0, maxBatch);
    const errors: string[] = [];
    if (allFiles.length > maxBatch) {
      errors.push(
        `Batch limit reached: selected ${allFiles.length} files; processing first ${maxBatch} files (${allFiles.length - maxBatch} file(s) remain unprocessed — upload remaining files in another batch).`
      );
    }

    setError(null);
    setFailedPdfFile(null);
    setLastSuccess(null);
    setPasswordPrompt(null);
    setParsing(true);
    setProgress(5);

    const newlyStaged: StagedIntakeItem[] = [];
    const appliedPdfNames: string[] = [];

    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      setStage(
        list.length > 1
          ? `Parsing file ${i + 1} of ${list.length}: ${file.name}...`
          : `Reading ${file.name}...`
      );
      try {
        // PDFs MUST go strictly through Gemini Multimodal Structured JSON (/api/audit/extract-pdf)
        // with automatic retry — NEVER silently degrade to local regex PDF text-scraping.
        if (await isPdfFile(file)) {
          const parsedPdf = await extractPdfViaMultimodalApi(file, documentType, (pct, label) => {
            setProgress(pct);
            setStage(label);
          });
          onParsed(parsedPdf);
          appliedPdfNames.push(`${parsedPdf.fileName} (${parsedPdf.rows.length} GL rows)`);
          continue;
        }
        const staged = await processSingleFile(file);
        if (staged) newlyStaged.push(staged);
      } catch (err) {
        if (err instanceof PdfMultimodalExtractionError) {
          setFailedPdfFile(file);
          errors.push(err.message);
        } else if (err instanceof IntakePasswordRequiredError) {
          setPasswordPrompt({
            file,
            fileType: err.fileType,
            message: err.message,
            incorrectPassword: err.incorrectPassword,
          });
          setPasswordInput('');
        } else {
          errors.push(
            `${file.name}: ${err instanceof Error ? err.message : 'Unable to parse uploaded file.'}`
          );
        }
      }
    }

    if (appliedPdfNames.length > 0) {
      setLastSuccess(`Extracted & bound via Multimodal Structured JSON: ${appliedPdfNames.join(', ')}.`);
    }
    if (newlyStaged.length > 0) {
      setStagedItems((prev) => [...prev, ...newlyStaged]);
      setActiveStagedId((prev) => prev || newlyStaged[0].id);
    }
    if (errors.length > 0) {
      setError(errors.join(' | '));
    }

    setParsing(false);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleRetryFailedPdf = async () => {
    if (!failedPdfFile || parsing) return;
    const retryTarget = failedPdfFile;
    setError(null);
    setParsing(true);
    setProgress(10);
    setStage(`Retrying Multimodal Structured JSON extraction for ${retryTarget.name}...`);
    try {
      const parsedPdf = await extractPdfViaMultimodalApi(retryTarget, documentType, (pct, label) => {
        setProgress(pct);
        setStage(label);
      });
      setFailedPdfFile(null);
      onParsed(parsedPdf);
      setLastSuccess(
        `Extracted & bound "${parsedPdf.fileName}" — ${parsedPdf.rows.length} GL account rows (${parsedPdf.extractionEngine || 'Gemini Multimodal Structured JSON'}).`
      );
    } catch (err) {
      setFailedPdfFile(retryTarget);
      setError(err instanceof Error ? err.message : 'PDF extraction retry failed.');
    } finally {
      setParsing(false);
    }
  };

  const handlePasswordUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordPrompt || !passwordInput) return;

    const targetFile = passwordPrompt.file;
    const pwd = passwordInput;
    // Clear password input immediately before running decryption
    setPasswordInput('');
    setError(null);
    setParsing(true);
    setProgress(12);
    setStage(`Unlocking ${targetFile.name} locally...`);

    try {
      const staged = await processSingleFile(targetFile, pwd);
      setPasswordPrompt(null);
      if (staged) {
        setStagedItems((prev) => [...prev, staged]);
        setActiveStagedId(staged.id);
      }
    } catch (err) {
      if (err instanceof IntakePasswordRequiredError) {
        setPasswordPrompt({
          file: targetFile,
          fileType: err.fileType,
          message: err.message,
          incorrectPassword: true,
        });
      } else {
        setPasswordPrompt(null);
        setError(err instanceof Error ? err.message : 'Unable to unlock protected file.');
      }
    } finally {
      setParsing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void processFiles(e.target.files);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void processFiles(e.dataTransfer.files);
    }
  };

  const handleUpdateDocument = (id: string, nextDoc: IntakeDocumentResult) => {
    setStagedItems((prev) => prev.map((it) => (it.id === id ? { ...it, document: nextDoc } : it)));
  };

  const handleToggleOcrReviewed = (id: string, checked: boolean) => {
    setStagedItems((prev) => prev.map((it) => (it.id === id ? { ...it, ocrReviewed: checked } : it)));
  };

  const handleReparse = async (id: string, nextOptions: IntakeParseOptions) => {
    const target = stagedItems.find((it) => it.id === id);
    if (!target) return;
    setReparsing(true);
    setError(null);
    try {
      const reparsed = await reparseIntakeDocument(target.fileName, target.bytes, {
        ...nextOptions,
        ocrLanguages,
      });
      setStagedItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? {
                ...it,
                document: reparsed,
                options: nextOptions,
                ocrReviewed: !reparsed.ocrUsed,
              }
            : it
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-parse failed.');
    } finally {
      setReparsing(false);
    }
  };

  const handleRunAiFallback = async (id: string) => {
    const target = stagedItems.find((it) => it.id === id);
    if (!target) return;
    setRunningAi(true);
    setError(null);
    try {
      const result = await runOptionalAiFallback({
        fileName: target.fileName,
        bytes: target.bytes,
        localDoc: target.document,
      });
      setStagedItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? {
                ...it,
                document: result.document,
                aiMessage: result.message,
              }
            : it
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Optional AI fallback failed.');
    } finally {
      setRunningAi(false);
    }
  };

  const handleRemoveStaged = (id: string) => {
    setStagedItems((prev) => {
      const next = prev.filter((it) => it.id !== id);
      if (activeStagedId === id) {
        setActiveStagedId(next[0]?.id ?? '');
      }
      return next;
    });
  };

  const handleApplyItem = (id: string) => {
    const target = stagedItems.find((it) => it.id === id);
    if (!target) return;
    const parsed = buildParsedWorkspaceFileFromIntake(target.document, documentType);
    onParsed(parsed);
    setLastSuccess(
      `Applied "${parsed.fileName}" — ${parsed.rows.length} structured account row(s), ${parsed.extractedFields.length} traced value(s) (${target.document.parseLayerUsed}).`
    );
    handleRemoveStaged(id);
  };

  const handleApplyAll = () => {
    const appliedNames: string[] = [];
    for (const item of stagedItems) {
      const parsed = buildParsedWorkspaceFileFromIntake(item.document, documentType);
      onParsed(parsed);
      appliedNames.push(parsed.fileName);
    }
    setLastSuccess(`Applied ${appliedNames.length} file(s): ${appliedNames.join(', ')}.`);
    setStagedItems([]);
    setActiveStagedId('');
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`relative rounded-xl border-2 border-dashed transition-all duration-200 ${
          dragging
            ? 'border-blue-700 bg-blue-50/70 dark:bg-blue-950/30 scale-[1.005]'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-800/60 dark:hover:border-blue-500/60'
        } ${compact ? 'p-4' : 'p-6'}`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          aria-label="Upload PDF, Excel, CSV, TSV, Word, ZIP, or Scanned Image files"
          accept=".pdf,.docx,.doc,.xlsx,.xls,.xlsm,.xlsb,.ods,.csv,.tsv,.txt,.zip,.png,.jpg,.jpeg"
          onChange={handleFileChange}
          className="hidden"
        />

        <div
          className={`flex ${
            compact
              ? 'flex-col sm:flex-row sm:items-center justify-between gap-4'
              : 'flex-col items-center text-center gap-3'
          }`}
        >
          <div className={`flex items-center ${compact ? 'gap-3.5 text-left' : 'flex-col gap-2.5'}`}>
            <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-900 dark:text-blue-400 shrink-0">
              {parsing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{title}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-xl">{subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <FileText className="w-3.5 h-3.5 text-red-600" />
              <span>PDF · DOCX · OCR</span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>XLS/XLSX/ODS · CSV/TSV</span>
            </div>
            <button
              type="button"
              onClick={() => setShowOcrLangs((v) => !v)}
              className="h-9 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Select OCR language packs for scanned PDFs and photos"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>OCR: {ocrLanguages.join('+')}</span>
            </button>
            <button
              type="button"
              disabled={parsing}
              onClick={() => inputRef.current?.click()}
              className="h-9 px-4 inline-flex items-center gap-2 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{parsing ? 'Parsing...' : 'Choose File(s)'}</span>
            </button>
          </div>
        </div>

        {/* Lightweight Live Backend Status Bar for PDF Multimodal Extraction */}
        <div
          data-testid="backend-health-bar"
          className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]"
        >
          <div className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span
              className={`w-2 h-2 rounded-full ${
                serverStatus === 'online'
                  ? 'bg-emerald-500'
                  : 'bg-amber-500 animate-pulse'
              }`}
            />
            <span className="font-medium" data-testid="backend-health-status">
              {serverStatus === 'online'
                ? 'AI Extraction Server: Online'
                : 'AI Extraction Server: Starting...'}
            </span>
          </div>
          <button
            type="button"
            data-testid="check-server-btn"
            disabled={checkingServer}
            onClick={() => void runServerHealthCheck()}
            className="h-6 px-2 inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${checkingServer ? 'animate-spin' : ''}`} />
            <span>Check Server</span>
          </button>
        </div>

        {/* Optional OCR Language Pack Selector */}
        {showOcrLangs && (
          <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium">
              Local OCR Language Packs (used only for scanned PDFs &amp; photos):
            </span>
            {OCR_LANGUAGE_PACKS.map((pack) => {
              const active = ocrLanguages.includes(pack.code);
              return (
                <button
                  key={pack.code}
                  type="button"
                  onClick={() => toggleOcrLang(pack.code)}
                  className={`px-2 py-0.5 rounded border text-[11px] font-medium cursor-pointer transition-colors ${
                    active
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {pack.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Live Animated Progress Bar */}
        <AnimatePresence>
          {parsing && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800"
            >
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 mb-1.5">
                <span>{stage}</span>
                <span className="font-mono tabular-nums font-semibold">{progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <motion.div
                  className="h-full bg-blue-900 dark:bg-blue-500 rounded-full"
                  initial={{ width: '5%' }}
                  animate={{ width: `${progress}%` }}
                  transition={{ duration: 0.2 }}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Password-Protected PDF / Excel Prompt (Never Stores Password) */}
      <AnimatePresence>
        {passwordPrompt && (
          <motion.form
            onSubmit={handlePasswordUnlock}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 space-y-2.5"
          >
            <div className="flex items-start gap-2 text-xs text-amber-950 dark:text-amber-100">
              <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
              <div>
                <p className="font-semibold">
                  Password Required ({passwordPrompt.fileType.toUpperCase()}): {passwordPrompt.file.name}
                </p>
                <p className="mt-0.5 opacity-90">{passwordPrompt.message}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                autoComplete="off"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter file password (used once in browser memory, never stored)"
                className="flex-1 min-w-[220px] h-8 px-2.5 text-xs rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={!passwordInput || parsing}
                className="h-8 px-3.5 text-xs font-semibold rounded-md bg-blue-900 hover:bg-blue-800 text-white cursor-pointer disabled:opacity-50"
              >
                Unlock Locally
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasswordPrompt(null);
                  setPasswordInput('');
                }}
                className="h-8 px-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Layer 7 — Detected Data Review Panel (Before Calculating) */}
      {stagedItems.length > 0 && (
        <IntakeReviewPanel
          items={stagedItems}
          activeId={activeStagedId}
          reparsing={reparsing}
          runningAi={runningAi}
          onSelectItem={setActiveStagedId}
          onUpdateDocument={handleUpdateDocument}
          onToggleOcrReviewed={handleToggleOcrReviewed}
          onReparse={handleReparse}
          onRunAiFallback={handleRunAiFallback}
          onRemoveItem={handleRemoveStaged}
          onApplyItem={handleApplyItem}
          onApplyAll={handleApplyAll}
          onCancelAll={() => {
            setStagedItems([]);
            setActiveStagedId('');
          }}
        />
      )}

      {/* Clear Error or Success Feedback */}
      <AnimatePresence>
        {error && (
          <motion.div
            role="alert"
            data-testid="pdf-extraction-error-banner"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-300 dark:border-red-900 text-xs text-red-800 dark:text-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              <span>{error}</span>
            </div>
            {failedPdfFile && (
              <button
                type="button"
                data-testid="retry-pdf-extraction-btn"
                disabled={parsing}
                onClick={() => void handleRetryFailedPdf()}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md bg-red-700 hover:bg-red-800 text-white shrink-0 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${parsing ? 'animate-spin' : ''}`} />
                <span>Retry Extraction</span>
              </button>
            )}
          </motion.div>
        )}
        {lastSuccess && !error && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{lastSuccess}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
