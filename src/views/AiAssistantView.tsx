import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Send,
  ShieldAlert,
  Copy,
  Sparkles,
  FileCheck2,
  AlertTriangle,
  RotateCcw,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Calculator,
  FileSpreadsheet,
  ShieldCheck,
  LineChart,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { analyzeFinancialDataset } from '../engines/financialAnalysis';
import { calculateISA320Materiality, runISA240JournalTests, validateTrialBalance } from '../engines/audit';
import { copyTextToClipboard } from '../engines/exportEngine';

type AiTaskType =
  | 'financial-explanation'
  | 'anomaly-investigation'
  | 'finding-draft'
  | 'working-paper-narrative'
  | 'document-interpretation'
  | 'scenario-commentary'
  | 'calculator-guidance'
  | 'general-audit-qa';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  label?: string;
  streaming?: boolean;
  timestamp: string;
}

export function AiAssistantView() {
  const {
    activeRoute,
    activeCalculatorContext,
    uploadedDatasets,
    financialDataset,
    materiality,
    trialBalance,
    journals,
    findings,
    workingPapers,
    engagements,
    activeEngagementId,
    notify,
    logAuditEvent,
  } = useWorkspace();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [taskType, setTaskType] = useState<AiTaskType>('general-audit-qa');
  const [includeContext, setIncludeContext] = useState(true);
  const [showContextPreview, setShowContextPreview] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<{ text: string; task: AiTaskType } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const activeEngagement = engagements.find((e) => e.id === activeEngagementId) ?? engagements[0];

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const workspaceContextText = useMemo(() => {
    const analysis = analyzeFinancialDataset(financialDataset);
    const mat = calculateISA320Materiality(materiality);
    const tb = validateTrialBalance(trialBalance);
    const jFlags = runISA240JournalTests(journals, mat.performanceMateriality);

    const blocks: string[] = [
      `Active Workspace View: ${activeRoute}`,
      `Engagement: ${activeEngagement?.reference || 'N/A'} | Client: ${activeEngagement?.clientName || financialDataset.entityName} | Currency: ${activeEngagement?.reportingCurrency || financialDataset.currency}`,
      `Financial Dataset (${financialDataset.periodLabel}): Revenue=${financialDataset.revenue}, COGS=${financialDataset.cogs}, NetProfit=${analysis.summary.netProfit}, EBITDA=${analysis.summary.ebitda}, FCF=${analysis.summary.freeCashFlow}, Cash=${financialDataset.cashAndEquivalents}, AR=${financialDataset.accountsReceivable}, Inventory=${financialDataset.inventory}, CurrentLiabilities=${analysis.summary.totalCurrentLiabilities}, TotalDebt=${analysis.summary.totalDebt}, Equity=${financialDataset.totalEquity}`,
      `Financial Ratios: ${analysis.ratios.map((r) => `${r.name}=${r.formatted} (${r.status})`).join('; ')}`,
      `ISA 320 Materiality: Overall=${mat.overallMateriality}, Performance=${mat.performanceMateriality}, Trivial=${mat.clearlyTrivialThreshold} (Benchmark: ${materiality.benchmark})`,
      `Trial Balance: Accounts=${trialBalance.length}, Debits=${tb.totalDebits}, Credits=${tb.totalCredits}, Balanced=${tb.isBalanced}, Unmapped=${tb.unmappedAccounts.length}`,
      `ISA 240 Flagged Journals (${jFlags.length}): ${jFlags.map((f) => `${f.entry.id} (${f.entry.accountCode} ${f.entry.accountName}, ${f.entry.amount}, ${f.severity}: ${f.riskIndicators.join(', ')})`).join(' | ')}`,
      `Audit Findings (${findings.length}): ${findings.map((f) => `${f.id} [${f.riskClassification}, ${f.status}, Impact=${f.financialImpact}]: ${f.title}`).join(' | ')}`,
      `Working Papers: ${workingPapers.map((w) => `${w.refCode} (${w.status})`).join(', ')}`,
    ];

    if (activeCalculatorContext) {
      blocks.push(
        `Active Calculator: ${activeCalculatorContext.calculatorName} (${activeCalculatorContext.currency}) | Primary Result: ${activeCalculatorContext.primaryLabel}=${activeCalculatorContext.primaryValue} | Inputs: ${JSON.stringify(activeCalculatorContext.inputs)} | Metrics: ${activeCalculatorContext.metrics.map((m) => `${m.label}=${m.value}`).join(', ')} | Summary: ${activeCalculatorContext.interpretation}`
      );
    }

    if (uploadedDatasets.length > 0) {
      const fileSummaries = uploadedDatasets.slice(0, 3).map((u) => {
        const sampleRows = u.rows
          .slice(0, 8)
          .map((r) => JSON.stringify(r))
          .join('; ');
        const fieldSnip = u.extractedFields
          .slice(0, 8)
          .map((f) => `${f.fieldLabel}=${f.currency} ${f.normalizedValue}`)
          .join('; ');
        return `File "${u.fileName}" (${u.ext.toUpperCase()}, ${u.documentType}, ${u.rows.length} rows, headers=[${u.headers.join(', ')}])${sampleRows ? ` SampleRows: ${sampleRows}` : ''}${fieldSnip ? ` ExtractedFields: ${fieldSnip}` : ''}`;
      });
      blocks.push(`Uploaded Workspace Documents (${uploadedDatasets.length}): ${fileSummaries.join(' || ')}`);
    }

    return blocks.join('\n');
  }, [
    activeRoute,
    activeCalculatorContext,
    uploadedDatasets,
    financialDataset,
    materiality,
    trialBalance,
    journals,
    findings,
    workingPapers,
    activeEngagement,
  ]);

  const quickPrompts = useMemo(() => {
    const prompts: { title: string; badge: string; taskType: AiTaskType; prompt: string }[] = [
      {
        title: 'Explain Financial Ratios & Top 3 Risks',
        badge: 'Financial Analysis',
        taskType: 'financial-explanation',
        prompt:
          'Explain the key liquidity, leverage, and profitability ratios from my workspace dataset and highlight the top 3 financial risks with concrete remediation priorities.',
      },
      {
        title: 'Investigate Flagged ISA 240 Journals',
        badge: 'Audit Suite',
        taskType: 'anomaly-investigation',
        prompt:
          'Review the flagged journal entries from ISA 240 testing in my workspace context and outline the exact substantive audit procedures and corroborating evidence needed for each.',
      },
      {
        title: 'Draft ISA 260 Audit Finding Memo',
        badge: 'Audit Memo',
        taskType: 'finding-draft',
        prompt:
          'Draft a formal ISA 260 audit finding memo for the open High-risk finding in the engagement context, including Condition, Criteria, Cause, Effect, and Recommendation.',
      },
    ];

    if (activeCalculatorContext) {
      prompts.unshift({
        title: `Analyze ${activeCalculatorContext.calculatorName} Result`,
        badge: 'Active Calculator',
        taskType: 'calculator-guidance',
        prompt: `Analyze my active ${activeCalculatorContext.calculatorName} output (${activeCalculatorContext.primaryLabel}: ${activeCalculatorContext.primaryValue}) and recommend the highest-impact target adjustment lever.`,
      });
    }

    if (uploadedDatasets.length > 0) {
      const latest = uploadedDatasets[0];
      prompts.unshift({
        title: `Audit & Summarize "${latest.fileName}"`,
        badge: 'Uploaded File',
        taskType: 'document-interpretation',
        prompt: `Review the uploaded file "${latest.fileName}" in my workspace context. Summarize the key figures, highlight any potential anomalies or missing fields, and suggest audit next steps.`,
      });
    } else {
      prompts.push({
        title: 'Compare Scenario Improvement Levers',
        badge: 'Scenario Strategy',
        taskType: 'scenario-commentary',
        prompt:
          'Based on the workspace financial dataset, explain which working-capital or margin levers would have the fastest measurable impact on cash conversion and interest coverage.',
      });
    }

    return prompts.slice(0, 5);
  }, [activeCalculatorContext, uploadedDatasets]);

  const sendPrompt = async (promptText: string, overrideTask?: AiTaskType) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const chosenTask = overrideTask ?? taskType;
    setErrorBanner(null);
    setLastFailedPrompt(null);
    setLoading(true);

    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: ts,
    };
    const aiMsgId = `a_${Date.now() + 1}`;
    const priorHistory = messages.slice(-10).map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [
      ...prev,
      userMsg,
      {
        id: aiMsgId,
        role: 'assistant',
        content: '',
        model: 'gemini-4-hydrogen',
        label: 'AI-Assisted Â· Requires Human Verification',
        streaming: true,
        timestamp: ts,
      },
    ]);
    setInput('');

    const payload = {
      prompt: trimmed,
      taskType: chosenTask,
      workspaceContext: includeContext ? workspaceContextText.slice(0, 23500) : undefined,
      history: priorHistory,
    };

    try {
      // 1. Primary path: Live SSE streaming from /api/ai/assist/stream
      const streamRes = await fetch('/api/ai/assist/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (streamRes.ok && streamRes.body && streamRes.headers.get('content-type')?.includes('text/event-stream')) {
        const reader = streamRes.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let accumulated = '';
        let activeModel = 'gemini-4-hydrogen';
        let streamError: string | null = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';

          for (const block of parts) {
            const eventLine = block.split('\n').find((l) => l.startsWith('event:'));
            const dataLine = block.split('\n').find((l) => l.startsWith('data:'));
            if (!eventLine || !dataLine) continue;
            const evtName = eventLine.slice(6).trim();
            try {
              const parsedData = JSON.parse(dataLine.slice(5).trim()) as {
                text?: string;
                model?: string;
                error?: string;
              };
              if (evtName === 'meta' && parsedData.model) {
                activeModel = parsedData.model;
              } else if (evtName === 'chunk' && parsedData.text) {
                accumulated += parsedData.text;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === aiMsgId ? { ...m, content: accumulated, model: activeModel, streaming: true } : m
                  )
                );
              } else if (evtName === 'error' && parsedData.error) {
                streamError = parsedData.error;
              }
            } catch {
              // Ignore partial non-JSON lines
            }
          }
        }

        if (accumulated.trim().length > 0) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === aiMsgId ? { ...m, content: accumulated, model: activeModel, streaming: false } : m
            )
          );
          logAuditEvent('AI_ASSIST_QUERY', `${chosenTask} (${activeModel}): ${trimmed.slice(0, 80)}`);
          return;
        }

        if (streamError) {
          throw new Error(streamError);
        }
      }

      // 2. Fallback path: Standard JSON endpoint /api/ai/assist
      const res = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string; reply?: string; model?: string; label?: string };
      if (!res.ok) {
        throw new Error(data.error || `Request failed with HTTP ${res.status}.`);
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === aiMsgId
            ? {
                ...m,
                content: String(data.reply || ''),
                model: String(data.model || 'gemini-4-hydrogen'),
                label: String(data.label || 'AI-Assisted Â· Requires Human Verification'),
                streaming: false,
              }
            : m
        )
      );
      logAuditEvent('AI_ASSIST_QUERY', `${chosenTask}: ${trimmed.slice(0, 80)}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach CalcuAudit Intelligence server.';
      setMessages((prev) => prev.filter((m) => m.id !== aiMsgId));
      setErrorBanner(msg);
      setLastFailedPrompt({ text: trimmed, task: chosenTask });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-900 dark:text-blue-400">
            Live Streaming Gemini Intelligence Â· Automatic Fallback &amp; Strict Audit Safeguards
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            CalcuAudit Intelligence
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Ask structured financial, calculator, uploaded-document, ISA 240 anomaly, or working-paper drafting questions grounded strictly in your live workspace figures.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setMessages([]);
            setErrorBanner(null);
            setLastFailedPrompt(null);
          }}
          className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer self-start md:self-auto"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Conversation
        </button>
      </div>

      {/* Safeguard Notice */}
      <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <p>
          <strong>Audit Governance Safeguard:</strong> CalcuAudit Intelligence never overrides deterministic calculations, never marks working papers approved, and never issues audit opinions. Every AI output is labelled{' '}
          <span className="font-semibold">AI-Assisted Â· Requires Human Verification</span>.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Quick Structured Audit Prompts & Live Workspace Context Inspector */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Data-Aware Quick Actions
            </h2>
            {quickPrompts.map((q) => (
              <button
                key={q.title}
                type="button"
                disabled={loading}
                onClick={() => {
                  setTaskType(q.taskType);
                  void sendPrompt(q.prompt, q.taskType);
                }}
                className="ca-card w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-900 dark:hover:border-blue-500 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all disabled:opacity-50 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">{q.title}</p>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                    {q.badge}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{q.prompt}</p>
              </button>
            ))}
          </div>

          {/* Live Context Inspector */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <label className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
              <span className="inline-flex items-center gap-1.5">
                <FileCheck2 className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                Attach Live Workspace Context
              </span>
              <input
                type="checkbox"
                checked={includeContext}
                onChange={(e) => setIncludeContext(e.target.checked)}
              />
            </label>

            {includeContext && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <LineChart className="w-3.5 h-3.5 text-blue-800 dark:text-blue-400 shrink-0" />
                    <span className="truncate">{financialDataset.entityName}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <span className="truncate">{trialBalance.length} TB Â· {findings.length} Findings</span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                    <span className="truncate">{uploadedDatasets.length} Uploaded File(s)</span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <Calculator className="w-3.5 h-3.5 text-indigo-700 dark:text-indigo-400 shrink-0" />
                    <span className="truncate">
                      {activeCalculatorContext ? activeCalculatorContext.calculatorName.replace(' Calculator', '') : 'No active calc'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowContextPreview((v) => !v)}
                  className="text-[11px] font-medium text-blue-900 dark:text-blue-400 inline-flex items-center gap-1 hover:underline cursor-pointer"
                >
                  {showContextPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {showContextPreview ? 'Hide serialized context' : 'Inspect attached figures'}
                </button>

                <AnimatePresence>
                  {showContextPreview && (
                    <motion.pre
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[10px] font-mono text-slate-600 dark:text-slate-400 whitespace-pre-wrap max-h-48 overflow-y-auto"
                    >
                      {workspaceContextText}
                    </motion.pre>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>

        {/* Right: Conversation Thread & Composer */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col min-h-[460px]">
          <div ref={scrollRef} className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[520px]">
            {messages.length === 0 ? (
              <div className="py-10 text-center max-w-md mx-auto">
                <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-900 dark:text-blue-400 mx-auto mb-3">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Workspace-Aware Financial &amp; Audit Intelligence
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Click any data-aware quick action on the left or ask a custom question below. Live calculator outputs, uploaded PDF/Word/Excel/CSV files, audit findings, and financial ratios are automatically included.
                </p>
              </div>
            ) : (
              messages.map((m) => (
                <motion.div
                  key={m.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className={`rounded-xl p-4 text-sm ${
                    m.role === 'user'
                      ? 'bg-blue-900 text-white ml-8'
                      : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 mr-4'
                  }`}
                >
                  {m.role === 'assistant' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                      <span className="font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 px-2 py-0.5 rounded">
                        {m.label || 'AI-Assisted Â· Requires Human Verification'}
                      </span>
                      <div className="flex items-center gap-2 text-slate-500 font-mono">
                        <span>{m.model}</span>
                        <span>Â·</span>
                        <span>{m.timestamp}</span>
                        {m.content && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await copyTextToClipboard(m.content);
                              notify(ok ? 'success' : 'error', ok ? 'Response copied.' : 'Copy failed.');
                            }}
                            className="p-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            title="Copy response"
                            aria-label="Copy assistant response"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {m.streaming && !m.content ? (
                    <div className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-900 dark:bg-blue-400 animate-bounce [animation-delay:-0.2s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-900 dark:bg-blue-400 animate-bounce [animation-delay:-0.1s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-900 dark:bg-blue-400 animate-bounce" />
                      </span>
                      <span>Analyzing authorized workspace data via server-side Gemini...</span>
                    </div>
                  ) : (
                    <div className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">
                      {m.content}
                      {m.streaming && (
                        <span className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-blue-900 dark:bg-blue-400 animate-pulse" />
                      )}
                    </div>
                  )}
                </motion.div>
              ))
            )}

            {errorBanner && (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">AI Request Error</p>
                    <p className="mt-0.5">{errorBanner}</p>
                  </div>
                </div>
                {lastFailedPrompt && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void sendPrompt(lastFailedPrompt.text, lastFailedPrompt.task)}
                    className="shrink-0 h-8 px-2.5 inline-flex items-center gap-1 rounded-md bg-red-700 hover:bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry
                  </button>
                )}
              </motion.div>
            )}
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendPrompt(input);
            }}
            className="p-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-2.5"
          >
            <select
              aria-label="Assistant task type"
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as AiTaskType)}
              className="h-10 px-2.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value="general-audit-qa">General Finance &amp; Audit</option>
              <option value="financial-explanation">Ratio Explanation</option>
              <option value="anomaly-investigation">ISA 240 Investigation</option>
              <option value="finding-draft">Draft Audit Finding</option>
              <option value="working-paper-narrative">Working Paper Narrative</option>
              <option value="document-interpretation">Uploaded Document Analysis</option>
              <option value="calculator-guidance">Calculator Optimization</option>
              <option value="scenario-commentary">Scenario Commentary</option>
            </select>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about active calculators, uploaded files, ratios, journal anomalies, or audit memos..."
              className="flex-1 h-10 px-3.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={loading || input.trim().length < 2}
              className="h-10 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {loading ? 'Streaming...' : 'Send'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}


