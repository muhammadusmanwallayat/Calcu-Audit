import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import { evaluateCompletionGate } from './src/engines/audit';
import { CALCULATORS } from './src/engines/calculators';
import {
  StructuredAuditPdfExtractionSchema,
  sanitizeStructuredPdfExtraction,
  validateStructuredPdfCompleteness,
} from './src/engines/structuredPdfSchema';
import {
  resolveOptionalIntegrationConfig,
  toPublicIntegrationConfig,
} from './src/lib/optionalConfig';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Prevent a single failed async API call or uncaught error from crashing Express and forcing a proxy restart
process.on('unhandledRejection', (reason, promise) => {
  console.error('[CalcuAudit Server] Unhandled Promise Rejection:', reason, promise);
});
process.on('uncaughtException', (err) => {
  console.error('[CalcuAudit Server] Uncaught Exception (kept alive):', err);
});

// Simple in-memory sliding-window rate limiter per IP
const rateBucket = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxReqs: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cur = rateBucket.get(ip);
    if (!cur || cur.resetAt < now) {
      rateBucket.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (cur.count >= maxReqs) {
      return res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
    }
    cur.count += 1;
    return next();
  };
}

// Shared server-side Gemini client (API key stays strictly server-side, never logged or returned)
const GEMINI_TEXT_MODELS = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY)?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown Gemini API error');
  try {
    const startIdx = raw.indexOf('{');
    if (startIdx >= 0) {
      const parsed = JSON.parse(raw.slice(startIdx)) as { error?: { message?: string; code?: number; status?: string } };
      if (parsed?.error?.message) {
        return `${parsed.error.message}${parsed.error.code ? ` (HTTP ${parsed.error.code})` : ''}`;
      }
    }
  } catch {
    // Fall through to raw string
  }
  return raw;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// Currency cache (15 minutes TTL)
interface FxCache {
  base: string;
  rates: Record<string, number>;
  source: string;
  asOfDate: string;
  fetchedAt: string;
  expiresAt: number;
}
let fxCache: FxCache | null = null;

// Strictly validated request schemas
const aiAssistSchema = z.object({
  prompt: z.string().min(2).max(8000),
  taskType: z
    .enum([
      'financial-explanation',
      'anomaly-investigation',
      'finding-draft',
      'working-paper-narrative',
      'document-interpretation',
      'scenario-commentary',
      'calculator-guidance',
      'general-audit-qa',
    ])
    .default('general-audit-qa'),
  workspaceContext: z.string().max(24000).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(6000),
      })
    )
    .max(16)
    .optional(),
});

const completionSchema = z.object({
  engagementRef: z.string().min(2).max(120),
  trialBalanceBalanced: z.boolean(),
  materialityDocumented: z.boolean(),
  requireIndependentReview: z.boolean().default(true),
  overallMateriality: z.number().nonnegative().optional(),
  performanceMateriality: z.number().nonnegative().optional(),
  covenantBreachesCount: z.number().int().nonnegative().optional(),
  workingPapers: z.array(
    z.object({
      id: z.string(),
      refCode: z.string(),
      title: z.string(),
      isaRef: z.string(),
      preparerUid: z.string(),
      preparerName: z.string(),
      reviewerUid: z.string().optional(),
      reviewerName: z.string().optional(),
      status: z.enum(['Draft', 'Ready for Review', 'Reviewed & Approved']),
      conclusion: z.string(),
      evidenceRefs: z.array(z.string()),
      reviewNotes: z.array(z.string()),
      updatedAt: z.string(),
    })
  ),
  findings: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      riskClassification: z.enum(['High', 'Medium', 'Low']),
      rootCause: z.string(),
      financialImpact: z.number(),
      proposedAdjustment: z.string(),
      managementResponse: z.string(),
      status: z.enum(['Open', 'Management Responded', 'Adjusted', 'Waived', 'Adjusted / Resolved']),
      evidenceRef: z.string(),
      isBooked: z.boolean().optional(),
      fixCategory: z
        .enum(['Journal Adjustment', 'Reclassification', 'Cutoff Reversal', 'Provision Update', 'Disclosure & Covenant'])
        .optional(),
    })
  ),
});

const docExtractSchema = z.object({
  fileName: z.string().min(1).max(255),
  documentType: z.string().min(1).max(100),
  mimeType: z.string().min(1).max(150),
  textContent: z.string().max(100000).optional(),
  base64Data: z.string().max(4_000_000).optional(),
});

const keyGenSchema = z.object({
  label: z.string().min(2).max(80),
  scopes: z.array(z.enum(['calculators:read', 'analysis:write', 'reports:read', 'audit:read'])).min(1),
});

const CALCUAUDIT_AI_SYSTEM_PROMPT = `You are CalcuAudit Intelligence, an AI-assisted financial analysis and professional audit support tool.
STRICT MANDATORY SAFEGUARDS:
1. NEVER invent financial figures, account balances, invoice numbers, or audit evidence. Only cite numbers explicitly present in the provided workspace context or user prompt.
2. NEVER fabricate ISA, IFRS, US GAAP, or regulatory citations. If unsure of a paragraph number, cite only the standard name or state that verification against authoritative texts is required.
3. NEVER mark an audit procedure complete, approve a working paper, claim to be a licensed auditor, or issue a definitive audit opinion.
4. NEVER override deterministic mathematical calculations from CalcuAudit's engines.
5. If evidence or data is missing to answer accurately, state explicitly what is missing and what source document is needed.
6. Format outputs clearly with concise headings, structured bullet points, and reference the specific account codes, journal IDs, or document references from the workspace context when available.
7. Keep responses authoritative, objective, and concise (under 450 words unless drafting a formal memo).`;

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '55mb' }));

  // Convert malformed JSON or oversized upload bodies into strict JSON errors (never HTML)
  app.use((err: { status?: number; type?: string; message?: string }, req: Request, res: Response, next: NextFunction) => {
    if (err && req.path.startsWith('/api/')) {
      if (err.type === 'entity.too.large' || err.status === 413) {
        return res.status(413).json({
          ok: false,
          error: 'Upload payload exceeds the 55 MB request limit. Split large documents or parse locally in the browser.',
        });
      }
      if (err instanceof SyntaxError || err.status === 400) {
        return res.status(400).json({
          ok: false,
          error: 'Malformed JSON request payload.',
        });
      }
      return res.status(err.status && err.status >= 400 ? err.status : 500).json({
        ok: false,
        error: err.message || 'Server request error.',
      });
    }
    return next(err);
  });

  // Basic security headers (iframe-compatible)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Public non-secret runtime configuration (never exposes PAYMENT_PROVIDER_SECRET or private keys)
  app.get('/api/config', (_req, res) => {
    const cfg = resolveOptionalIntegrationConfig(process.env);
    res.json(toPublicIntegrationConfig(cfg));
  });

  // Optional payment provider endpoints — gracefully disabled when PAYMENT_PROVIDER_SECRET is unset
  app.get('/api/payments/status', (_req, res) => {
    const cfg = resolveOptionalIntegrationConfig(process.env);
    res.json({
      enabled: cfg.payments.enabled,
      detail: cfg.payments.detail,
    });
  });

  app.post('/api/payments/checkout', rateLimit(20, 60_000), (_req, res) => {
    const cfg = resolveOptionalIntegrationConfig(process.env);
    if (!cfg.hasPaymentSecret) {
      return res.status(503).json({
        enabled: false,
        disabled: true,
        error: 'Payment processing is currently disabled (PAYMENT_PROVIDER_SECRET not configured).',
      });
    }
    return res.status(501).json({
      enabled: true,
      error: 'Live merchant checkout adapter is not bound yet for the configured provider secret.',
    });
  });

  // Honest integration health check
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const firebaseConfigured = fs.existsSync(path.resolve(__dirname, 'firebase-applet-config.json'));
    const geminiConfigured = Boolean(getGeminiClient());
    const optionalCfg = resolveOptionalIntegrationConfig(process.env);
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      integrations: {
        firebaseAuthAndFirestore: {
          connected: firebaseConfigured,
          detail: firebaseConfigured ? 'Configured via firebase-applet-config.json' : 'Not configured',
        },
        geminiAi: {
          connected: geminiConfigured,
          model: 'gemini-4-hydrogen',
          detail: geminiConfigured ? 'Server-side GEMINI_API_KEY active' : 'GEMINI_API_KEY not configured in Secrets',
        },
        currencyFeed: {
          connected: true,
          provider: process.env.CURRENCY_API_URL || 'https://api.frankfurter.app (ECB Reference Rates)',
        },
        runtimeEnvironment: {
          connected: true,
          detail: 'Node.js + Vite Express runtime active (AI Studio preview ready, zero external CLI dependencies).',
        },
        googleAnalytics: {
          connected: optionalCfg.analytics.enabled,
          detail: optionalCfg.analytics.detail,
        },
        paymentProvider: {
          connected: optionalCfg.payments.enabled,
          detail: optionalCfg.payments.detail,
        },
      },
    });
  });

  // Live ISO 4217 Currency Exchange Rates (never silently defaults to 1:1)
  app.get('/api/currency/rates', rateLimit(60, 60_000), async (req, res) => {
    const base = String(req.query.base || 'USD').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'USD';
    const now = Date.now();
    if (fxCache && fxCache.base === base && fxCache.expiresAt > now) {
      return res.json({
        base: fxCache.base,
        rates: fxCache.rates,
        source: fxCache.source,
        asOfDate: fxCache.asOfDate,
        fetchedAt: fxCache.fetchedAt,
        isLive: true,
        isStale: false,
      });
    }

    const providerBase = (process.env.CURRENCY_API_URL || 'https://api.frankfurter.app').replace(/\/$/, '');
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const upstream = await fetch(`${providerBase}/latest?from=${encodeURIComponent(base)}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        throw new Error(`FX provider responded HTTP ${upstream.status}`);
      }
      const data = (await upstream.json()) as { base?: string; date?: string; rates?: Record<string, number> };
      if (!data.rates || typeof data.rates !== 'object') {
        throw new Error('Malformed FX rate payload');
      }
      const rates = { ...data.rates, [base]: 1 };
      fxCache = {
        base,
        rates,
        source: 'European Central Bank via Frankfurter',
        asOfDate: data.date || new Date().toISOString().slice(0, 10),
        fetchedAt: new Date().toISOString(),
        expiresAt: now + 15 * 60_000,
      };
      return res.json({
        base: fxCache.base,
        rates: fxCache.rates,
        source: fxCache.source,
        asOfDate: fxCache.asOfDate,
        fetchedAt: fxCache.fetchedAt,
        isLive: true,
        isStale: false,
      });
    } catch (err) {
      // Return honest unavailable/stale status — NEVER fabricate a 1:1 rate
      if (fxCache && fxCache.base === base) {
        return res.json({
          base: fxCache.base,
          rates: fxCache.rates,
          source: fxCache.source,
          asOfDate: fxCache.asOfDate,
          fetchedAt: fxCache.fetchedAt,
          isLive: false,
          isStale: true,
          warning: 'Live FX feed unreachable; displaying last cached ECB reference rates. Verify before posting accounting entries.',
        });
      }
      return res.status(503).json({
        base,
        rates: null,
        source: 'Unavailable',
        asOfDate: 'N/A',
        fetchedAt: new Date().toISOString(),
        isLive: false,
        isStale: true,
        warning: `Live FX provider unreachable (${err instanceof Error ? err.message : 'network error'}). Enter a verified spot/closing rate manually — CalcuAudit will not assume 1:1.`,
      });
    }
  });

  // Build unified Gemini prompt payload
  function buildAiContents(data: z.infer<typeof aiAssistSchema>): string {
    const { prompt, taskType, workspaceContext, history } = data;
    const contextBlock = workspaceContext
      ? `\n\n[AUTHORISED WORKSPACE CONTEXT — USE ONLY THESE FIGURES]\n${workspaceContext}\n`
      : '\n\n[NO WORKSPACE CONTEXT SUPPLIED — DO NOT INVENT NUMBERS]\n';

    const historyBlock =
      history && history.length > 0
        ? `\n[PRIOR CONVERSATION]\n${history.map((h) => `${h.role.toUpperCase()}: ${h.content}`).join('\n')}\n`
        : '';

    return `Task Category: ${taskType}${contextBlock}${historyBlock}\nUser Request: ${prompt}`;
  }

  // CalcuAudit Intelligence — JSON endpoint with timeout & automatic model fallback
  app.post('/api/ai/assist', rateLimit(35, 60_000), async (req, res) => {
    const parsed = aiAssistSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid AI request payload.', details: parsed.error.flatten() });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'CalcuAudit Intelligence requires GEMINI_API_KEY configured in server secrets. Deterministic calculators and audit engines remain fully operational.',
      });
    }

    const contents = buildAiContents(parsed.data);
    let lastError = 'Gemini service unavailable.';

    for (const model of GEMINI_TEXT_MODELS) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction: CALCUAUDIT_AI_SYSTEM_PROMPT,
            },
          }),
          18_000,
          `Gemini (${model})`
        );
        const text = response.text?.trim();
        if (text) {
          return res.json({
            reply: text,
            model,
            label: 'AI-Assisted · Requires Human Verification',
            generatedAt: new Date().toISOString(),
          });
        }
        lastError = `Model ${model} returned an empty response.`;
      } catch (err) {
        lastError = formatGeminiError(err);
      }
    }

    return res.status(502).json({
      error: `CalcuAudit Intelligence could not reach Gemini right now: ${lastError}`,
    });
  });

  // CalcuAudit Intelligence — Streaming SSE endpoint with automatic model fallback
  app.post('/api/ai/assist/stream', rateLimit(35, 60_000), async (req, res) => {
    const parsed = aiAssistSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid AI request payload.', details: parsed.error.flatten() });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'CalcuAudit Intelligence requires GEMINI_API_KEY configured in server secrets.',
      });
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (event: string, payload: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const contents = buildAiContents(parsed.data);
    let lastError = 'Gemini streaming service unavailable.';

    for (const model of GEMINI_TEXT_MODELS) {
      try {
        const stream = await withTimeout(
          ai.models.generateContentStream({
            model,
            contents,
            config: {
              systemInstruction: CALCUAUDIT_AI_SYSTEM_PROMPT,
            },
          }),
          15_000,
          `Gemini stream (${model})`
        );

        let fullText = '';
        writeEvent('meta', {
          model,
          label: 'AI-Assisted · Requires Human Verification',
        });

        for await (const chunk of stream) {
          const piece = chunk.text || '';
          if (piece) {
            fullText += piece;
            writeEvent('chunk', { text: piece });
          }
        }

        if (fullText.trim().length > 0) {
          writeEvent('done', {
            model,
            label: 'AI-Assisted · Requires Human Verification',
            generatedAt: new Date().toISOString(),
          });
          res.end();
          return;
        }
        lastError = `Model ${model} produced an empty stream.`;
      } catch (err) {
        lastError = formatGeminiError(err);
      }
    }

    writeEvent('error', {
      error: `CalcuAudit Intelligence is temporarily busy: ${lastError}. Please retry in a few seconds.`,
    });
    res.end();
  });

  // Trusted Server-Side Engagement Completion Gate
  app.post('/api/audit/verify-completion', rateLimit(40, 60_000), (req, res) => {
    const parsed = completionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid completion verification payload.', details: parsed.error.flatten() });
    }

    const evaluation = evaluateCompletionGate({
      trialBalanceBalanced: parsed.data.trialBalanceBalanced,
      materialityDocumented: parsed.data.materialityDocumented,
      workingPapers: parsed.data.workingPapers,
      findings: parsed.data.findings,
      requireIndependentReview: parsed.data.requireIndependentReview,
      overallMateriality: parsed.data.overallMateriality,
      performanceMateriality: parsed.data.performanceMateriality,
      covenantBreachesCount: parsed.data.covenantBreachesCount,
    });

    return res.json({
      engagementRef: parsed.data.engagementRef,
      verifiedByServer: true,
      verifiedAt: new Date().toISOString(),
      canComplete: evaluation.canComplete,
      checks: evaluation.checks,
      bookedAdjustmentsTotal: evaluation.bookedAdjustmentsTotal,
      unadjustedMisstatementsTotal: evaluation.unadjustedMisstatementsTotal,
      opinionStatus: evaluation.opinionStatus,
      opinionRationale: evaluation.opinionRationale,
      auditTrailEvent: evaluation.canComplete
        ? `COMPLETION_APPROVED:${parsed.data.engagementRef}:${new Date().toISOString()}`
        : `COMPLETION_BLOCKED:${parsed.data.engagementRef}:${evaluation.checks.filter((c) => !c.passed).length}_FAILED`,
    });
  });

  // Document Intelligence Extraction Endpoint (Deterministic + Optional Gemini OCR)
  app.post('/api/documents/extract', rateLimit(20, 60_000), async (req, res) => {
    const parsed = docExtractSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid document extraction payload.' });
    }

    const { fileName, documentType, mimeType, textContent, base64Data } = parsed.data;
    const extractedFields: {
      id: string;
      fieldLabel: string;
      pageOrSheet: string;
      cellOrRow: string;
      originalText: string;
      normalizedValue: string;
      currency: string;
      extractionMethod: 'Deterministic Parser' | 'Spreadsheet Cell Reader' | 'Gemini Multimodal OCR';
      confidence: number;
      validationStatus: 'Pending';
    }[] = [];

    // 1. Deterministic extraction from plain text / CSV content
    if (textContent && textContent.trim().length > 0) {
      const lines = textContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const moneyRegex = /(?:USD|EUR|GBP|CHF|\$|€|£)?\s?-?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?/g;

      lines.slice(0, 60).forEach((line, idx) => {
        const matches = line.match(moneyRegex)?.filter((m) => /\d{2,}/.test(m));
        if (matches && matches.length > 0 && extractedFields.length < 15) {
          const valStr = matches[matches.length - 1].trim();
          const numOnly = valStr.replace(/[^0-9.-]/g, '');
          if (numOnly && !isNaN(Number(numOnly))) {
            const labelPart = line.replace(valStr, '').replace(/[,;|\t]+/g, ' ').trim().slice(0, 64) || `Extracted Line ${idx + 1}`;
            extractedFields.push({
              id: `ext-${crypto.randomBytes(4).toString('hex')}`,
              fieldLabel: labelPart,
              pageOrSheet: mimeType.includes('csv') ? 'CSV Table' : 'Text Stream',
              cellOrRow: `Row ${idx + 1}`,
              originalText: valStr,
              normalizedValue: Number(numOnly).toFixed(2),
              currency: valStr.includes('€') || line.includes('EUR') ? 'EUR' : valStr.includes('£') || line.includes('GBP') ? 'GBP' : 'USD',
              extractionMethod: 'Deterministic Parser',
              confidence: 0.94,
              validationStatus: 'Pending',
            });
          }
        }
      });

      return res.json({
        status: extractedFields.length > 0 ? 'Validation required' : 'Extracted',
        fileName,
        documentType,
        extractedFields,
        note:
          extractedFields.length > 0
            ? `Deterministically extracted ${extractedFields.length} monetary value(s). Human verification required before linking to working papers.`
            : 'Text parsed cleanly, but no structured monetary figures matched deterministic rules.',
      });
    }

    // 2. Multimodal OCR via Gemini if PDF/image base64 provided and Gemini is configured
    const ai = getGeminiClient();
    if (base64Data && ai && (mimeType === 'application/pdf' || mimeType.startsWith('image/'))) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              { inlineData: { mimeType, data: base64Data } },
              {
                text: `Extract key financial fields (totals, invoice amounts, balances, dates, tax amounts) from this ${documentType} (${fileName}). Return ONLY a JSON array of objects with keys: fieldLabel, pageOrSheet, originalText, normalizedValue, currency. Never invent figures not visibly printed on the document.`,
              },
            ],
          },
          config: { responseMimeType: 'application/json' },
        });
        const rawJson = (response.text || '[]').trim();
        const items = JSON.parse(rawJson) as Array<{
          fieldLabel?: string;
          pageOrSheet?: string;
          originalText?: string;
          normalizedValue?: string;
          currency?: string;
        }>;
        if (Array.isArray(items)) {
          items.slice(0, 20).forEach((item, idx) => {
            extractedFields.push({
              id: `ocr-${crypto.randomBytes(4).toString('hex')}`,
              fieldLabel: String(item.fieldLabel || `Field ${idx + 1}`).slice(0, 80),
              pageOrSheet: String(item.pageOrSheet || 'Page 1').slice(0, 40),
              cellOrRow: `OCR Item ${idx + 1}`,
              originalText: String(item.originalText || '').slice(0, 80),
              normalizedValue: String(item.normalizedValue || '').slice(0, 40),
              currency: String(item.currency || 'USD').slice(0, 6),
              extractionMethod: 'Gemini Multimodal OCR',
              confidence: 0.85,
              validationStatus: 'Pending',
            });
          });
        }
        return res.json({
          status: 'Validation required',
          fileName,
          documentType,
          extractedFields,
          note: 'Extracted via Gemini Multimodal OCR. Every extracted figure requires human auditor review against the original document.',
        });
      } catch (err) {
        return res.status(502).json({
          status: 'Failed',
          error: `OCR extraction failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
        });
      }
    }

    return res.status(422).json({
      status: 'Failed',
      error: 'Unable to parse binary document without text content or configured server-side OCR key. Upload CSV/XLSX/TXT or enable GEMINI_API_KEY for PDF/Image OCR.',
    });
  });

  // Multimodal Structured JSON Audit Pack PDF Extraction (Eliminates Regex Column-Shift Errors)
  const structuredPdfRequestSchema = z.object({
    fileName: z.string().min(1).max(255),
    mimeType: z.string().default('application/pdf'),
    base64Data: z.string().min(20).max(22_000_000),
  });

  app.post('/api/audit/extract-pdf', rateLimit(15, 60_000), async (req, res) => {
    const parsed = structuredPdfRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid PDF extraction request payload.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Server-side GEMINI_API_KEY is not configured. Configure GEMINI_API_KEY in Secrets to extract financial PDFs.',
      });
    }

    const { fileName, mimeType, base64Data } = parsed.data;

    const engagementMetadataSchema = {
      type: Type.OBJECT,
      properties: {
        client_name: { type: Type.STRING },
        engagement_id: { type: Type.STRING },
        currency: { type: Type.STRING },
        framework: { type: Type.STRING },
        period_end: { type: Type.STRING },
        audit_period: { type: Type.STRING },
        fiscal_year: { type: Type.STRING },
        partner: { type: Type.STRING },
        manager: { type: Type.STRING },
        senior: { type: Type.STRING },
        preparer: { type: Type.STRING },
        client_ceo: { type: Type.STRING },
        client_cfo: { type: Type.STRING },
        client_controller: { type: Type.STRING },
        governance: { type: Type.STRING },
        overall_risk: { type: Type.STRING },
        management_bonus_triggers: { type: Type.STRING },
      },
      required: ['client_name', 'currency', 'framework', 'period_end'],
    };

    const substantiveScheduleProperties = {
      isa240_journals: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            je_id: { type: Type.STRING },
            timestamp: { type: Type.STRING },
            posted_by: { type: Type.STRING },
            debit_account: { type: Type.STRING },
            credit_account: { type: Type.STRING },
            amount: { type: Type.NUMBER },
            risk_level: { type: Type.STRING },
            finding: { type: Type.STRING },
            linked_aje: { type: Type.STRING },
          },
          required: ['je_id', 'debit_account', 'credit_account', 'amount', 'risk_level'],
        },
      },
      bank_reconciliation: {
        type: Type.OBJECT,
        properties: {
          account_code: { type: Type.STRING },
          confirmation_ref: { type: Type.STRING },
          confirmed_bank_balance: { type: Type.NUMBER },
          deposits_in_transit: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                reference: { type: Type.STRING },
                date: { type: Type.STRING },
                description: { type: Type.STRING },
                amount: { type: Type.NUMBER },
                is_window_dressing: { type: Type.BOOLEAN },
              },
              required: ['description', 'amount'],
            },
          },
          outstanding_checks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                reference: { type: Type.STRING },
                date: { type: Type.STRING },
                description: { type: Type.STRING },
                amount: { type: Type.NUMBER },
              },
              required: ['description', 'amount'],
            },
          },
          stale_checks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                reference: { type: Type.STRING },
                date: { type: Type.STRING },
                description: { type: Type.STRING },
                amount: { type: Type.NUMBER },
                is_stale: { type: Type.BOOLEAN },
                age_months: { type: Type.NUMBER },
              },
              required: ['description', 'amount'],
            },
          },
          gl_balance: { type: Type.NUMBER },
          restricted_cash_items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                account_code: { type: Type.STRING },
                description: { type: Type.STRING },
                amount: { type: Type.NUMBER },
                standard: { type: Type.STRING },
              },
              required: ['account_code', 'description', 'amount'],
            },
          },
        },
      },
      ecl_aging_matrix: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            bucket_label: { type: Type.STRING },
            gross_ar: { type: Type.NUMBER },
            client_ecl_pct: { type: Type.NUMBER },
            client_ecl: { type: Type.NUMBER },
            auditor_ecl_pct: { type: Type.NUMBER },
            auditor_ecl: { type: Type.NUMBER },
            shortfall: { type: Type.NUMBER },
          },
          required: ['bucket_label', 'gross_ar', 'client_ecl', 'auditor_ecl', 'shortfall'],
        },
      },
      unrecorded_liabilities: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            supplier: { type: Type.STRING },
            invoice_number: { type: Type.STRING },
            payment_date: { type: Type.STRING },
            service_period: { type: Type.STRING },
            description: { type: Type.STRING },
            expense_account: { type: Type.STRING },
            amount: { type: Type.NUMBER },
            linked_aje: { type: Type.STRING },
          },
          required: ['supplier', 'amount'],
        },
      },
      inventory_and_fixed_assets: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            account_code: { type: Type.STRING },
            category: { type: Type.STRING },
            book_value: { type: Type.NUMBER },
            misstatement_amount: { type: Type.NUMBER },
            type: { type: Type.STRING },
            finding: { type: Type.STRING },
            linked_aje: { type: Type.STRING },
          },
          required: ['category', 'book_value', 'misstatement_amount', 'type'],
        },
      },
      audit_adjustments: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            aje_id: { type: Type.STRING },
            area: { type: Type.STRING },
            standard: { type: Type.STRING },
            description: { type: Type.STRING },
            debit_account: { type: Type.STRING },
            credit_account: { type: Type.STRING },
            amount: { type: Type.NUMBER },
            pbt_impact: { type: Type.NUMBER },
            revenue_impact: { type: Type.NUMBER },
            cogs_impact: { type: Type.NUMBER },
            opex_impact: { type: Type.NUMBER },
            cash_impact: { type: Type.NUMBER },
            unrecorded_payables_cash_impact: { type: Type.NUMBER },
            client_status: { type: Type.STRING },
          },
          required: ['aje_id', 'area', 'standard', 'debit_account', 'credit_account', 'amount', 'pbt_impact', 'client_status'],
        },
      },
      covenants_and_completion: {
        type: Type.OBJECT,
        properties: {
          lender_name: { type: Type.STRING },
          loan_account_code: { type: Type.STRING },
          min_interest_coverage: { type: Type.NUMBER },
          min_cash: { type: Type.NUMBER },
          max_debt_to_equity: { type: Type.NUMBER },
          related_party_restriction: { type: Type.BOOLEAN },
          related_party_loan_account: { type: Type.STRING },
          unauthorized_officer_loan_amount: { type: Type.NUMBER },
          unauthorized_officer_loan_description: { type: Type.STRING },
          long_term_debt_amount: { type: Type.NUMBER },
          unrecorded_payables_total: { type: Type.NUMBER },
          completion_gate_status: { type: Type.STRING },
          total_da: { type: Type.NUMBER },
        },
      },
    };

    const auditPackResponseSchema = {
      type: Type.OBJECT,
      properties: {
        engagement_metadata: engagementMetadataSchema,
        materiality: {
          type: Type.OBJECT,
          properties: {
            benchmark_name: { type: Type.STRING },
            benchmark_pbt: { type: Type.NUMBER },
            overall_materiality: { type: Type.NUMBER },
            performance_materiality: { type: Type.NUMBER },
            clearly_trivial: { type: Type.NUMBER },
            specific_materiality: { type: Type.NUMBER },
            rationale: { type: Type.STRING },
          },
          required: ['benchmark_pbt', 'overall_materiality', 'performance_materiality', 'clearly_trivial'],
        },
        trial_balance: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              account_code: { type: Type.STRING },
              account_name: { type: Type.STRING },
              fs_mapping: { type: Type.STRING },
              prior_balance: { type: Type.NUMBER },
              unadjusted_balance: { type: Type.NUMBER },
            },
            required: ['account_code', 'account_name', 'unadjusted_balance'],
          },
        },
        ...substantiveScheduleProperties,
      },
      required: [
        'engagement_metadata',
        'materiality',
        'trial_balance',
        'isa240_journals',
        'ecl_aging_matrix',
        'unrecorded_liabilities',
        'inventory_and_fixed_assets',
        'audit_adjustments',
      ],
    };

    const substantiveSchedulesOnlySchema = {
      type: Type.OBJECT,
      properties: {
        engagement_metadata: engagementMetadataSchema,
        ...substantiveScheduleProperties,
      },
      required: [
        'isa240_journals',
        'bank_reconciliation',
        'ecl_aging_matrix',
        'unrecorded_liabilities',
        'inventory_and_fixed_assets',
        'audit_adjustments',
        'covenants_and_completion',
      ],
    };

    const extractionSystemInstruction = `You are a universal statutory audit & financial statement multimodal extraction engine.
MANDATORY EXTRACTION GUARDRAILS:
1. CURRENCY VS. METADATA SEPARATION: NEVER extract percentages (e.g., 5.0%), GL account codes (e.g., 1030), or confirmation/reference IDs (e.g., DB-8821) into monetary amount fields.
2. CURRENT VS. COMPARATIVE COLUMN SEPARATION: When a Trial Balance has multiple period columns (e.g., FY2024 Audited and FY2025 Unadjusted), ALWAYS extract the CURRENT reporting period column (e.g., FY2025 Unadj.) into unadjusted_balance and the COMPARATIVE prior period column (e.g., FY2024 Audited) into prior_balance. NEVER put prior-year balances into unadjusted_balance.
3. CLEAN ACCOUNT NAMES & LEGAL ENTITY NAME: Strip table column header strings (such as "(FY2024 Audited FY2025 Unadj.)" or "(Prior Current)") from account_name. ALWAYS extract the actual legal entity name from Section A / document title into engagement_metadata.client_name — NEVER return "Unnamed-Entity" when a legal name exists in the document.
4. SIGN CONVENTION: Credit balances shown in parentheses or in a Credit column MUST be extracted as NEGATIVE numbers. Debit balances are POSITIVE numbers.
5. COMPLETE TRIAL BALANCE: Extract EVERY GL account row across ALL pages (never drop accounts such as 1150 or 5030–8010, never include Total/Subtotal rows). Preserve exact printed figures — if the source document itself has an imbalanced Trial Balance, report the exact printed numbers without fabricating balancing lines.
6. AUDIT TEAM VS. CLIENT MANAGEMENT SEPARATION: Put ONLY the external audit firm engagement team (Engagement Partner, Audit Manager/Reviewer, Audit Senior/Preparer) into partner, manager, senior, preparer. Put client executives (CEO, CFO, Controller, Managing Director) STRICTLY into client_ceo, client_cfo, client_controller — NEVER assign client management as audit preparers or reviewers.
7. UNRESTRICTED VS. RESTRICTED CASH: Operating cash and operational payroll/tax clearing accounts are Unrestricted Cash. Put ONLY explicitly non-current restricted cash (litigation holds, debt service collateral >12 months under IAS 1.66 / IAS 7.48) into bank_reconciliation.restricted_cash_items.
8. LONG-TERM DEBT VS. DEFERRED TAX & IAS 1.74 RECLASSIFICATION: Never include Deferred Tax Liabilities inside covenants_and_completion.long_term_debt_amount. Put ONLY actual long-term borrowings into long_term_debt_amount. For any IAS 1.74 covenant-breach debt reclassification, credit a dedicated current debt account (2410 Current Portion of Long-Term Debt (Default)) — NEVER credit 2150 Deferred Revenue or any unrelated liability account.
9. EXACT FISCAL PERIOD: Extract the actual fiscal year and audit period from the document. NEVER invent or override the fiscal year printed in the document.
10. COMPLETE SUBSTANTIVE SCHEDULES & AJEs: You MUST read EVERY page of the PDF and extract ALL audit adjustments (with exact "Booked" vs "Unadjusted" client_status, signed revenue_impact, cogs_impact, opex_impact, pbt_impact), ALL ISA 240 flagged journals, full bank_reconciliation (confirmed_bank_balance, deposits_in_transit separating window-dressing vs valid, outstanding_checks, stale_checks, gl_balance, restricted_cash_items), ALL ECL aging buckets, ALL unrecorded liabilities with expense_account, ALL inventory_and_fixed_assets keeping book_value separate from misstatement_amount, and ALL covenants_and_completion items.
11. ZERO HALLUCINATION: Never invent figures not visibly printed in the PDF.`;

    const normalizeRawExtraction = (rawObj: Record<string, unknown>) => sanitizeStructuredPdfExtraction(rawObj);

    const runExtractionPass = async (model: string, promptText: string) => {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: {
            parts: [
              { inlineData: { mimeType: mimeType || 'application/pdf', data: base64Data } },
              { text: promptText },
            ],
          },
          config: {
            systemInstruction: extractionSystemInstruction,
            responseMimeType: 'application/json',
            responseSchema: auditPackResponseSchema,
          },
        }),
        35_000,
        `Gemini Structured PDF (${model})`
      );

      const rawText = (response.text || '').trim();
      if (!rawText) throw new Error(`Model ${model} returned an empty JSON response.`);
      const rawObj = normalizeRawExtraction(JSON.parse(rawText) as Record<string, unknown>);
      const validated = StructuredAuditPdfExtractionSchema.safeParse(rawObj);
      if (!validated.success) {
        throw new Error(
          `Schema validation failed: ${validated.error.issues
            .slice(0, 3)
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join('; ')}`
        );
      }
      return validated.data;
    };

    const runSubstantiveSchedulePass = async (model: string) => {
      const schedulePrompt = `Perform a DEDICATED COMPLETE EXTRACTION of ALL substantive audit schedules and Adjusting Journal Entries (AJEs) from EVERY page of "${fileName}" (skip the Trial Balance table so you have full output budget for the schedules):
1. audit_adjustments: Extract EVERY SINGLE AJE row with aje_id, area, standard, description, debit_account, credit_account, amount, signed pbt_impact, signed revenue_impact, signed cogs_impact, signed opex_impact, signed cash_impact, unrecorded_payables_cash_impact, and exact client_status ("Booked" vs "Unadjusted").
2. isa240_journals: Extract EVERY flagged journal entry from the ISA 240 / Journal Entry testing section with je_id, timestamp, posted_by, debit_account, credit_account, amount, risk_level ("Critical"/"High"/"Medium"/"Low"), finding, and linked_aje.
3. bank_reconciliation: Extract confirmed_bank_balance, confirmation_ref, gl_balance, deposits_in_transit (flag is_window_dressing: true for post-year-end cutoff items), outstanding_checks, stale_checks (>180 days), and restricted_cash_items (ONLY non-current restricted cash — NEVER unrestricted operating or payroll accounts).
4. ecl_aging_matrix: Extract EVERY aging bucket row (e.g., Current, 1-30, 31-60, 61-90, >90 Days) with gross_ar, client_ecl_pct, client_ecl, auditor_ecl_pct, auditor_ecl, and shortfall.
5. unrecorded_liabilities: Extract EVERY subsequent disbursement / unrecorded payable supplier row with supplier, invoice_number, payment_date, service_period, description, expense_account, amount, and linked_aje.
6. inventory_and_fixed_assets: Extract EVERY inventory (shrinkage, NRV, WIP idle overhead) and fixed asset / R&D item keeping book_value strictly separate from misstatement_amount.
7. covenants_and_completion: Extract lender_name, loan_account_code, long_term_debt_amount (ONLY actual long-term borrowings, NEVER Deferred Tax Liabilities), min_interest_coverage, min_cash, max_debt_to_equity, related_party_restriction, related_party_loan_account, unauthorized_officer_loan_amount, unauthorized_officer_loan_description, unrecorded_payables_total, and total_da.
8. engagement_metadata: Confirm Audit Engagement Team (partner, manager, senior, preparer) strictly separate from Client Management (client_ceo, client_cfo, client_controller).`;

      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: {
            parts: [
              { inlineData: { mimeType: mimeType || 'application/pdf', data: base64Data } },
              { text: schedulePrompt },
            ],
          },
          config: {
            systemInstruction: extractionSystemInstruction,
            responseMimeType: 'application/json',
            responseSchema: substantiveSchedulesOnlySchema,
          },
        }),
        35_000,
        `Gemini Substantive Schedules Pass (${model})`
      );

      const rawText = (response.text || '').trim();
      if (!rawText) return null;
      return normalizeRawExtraction(JSON.parse(rawText) as Record<string, unknown>);
    };

    const basePrompt = `Extract ALL financial schedules from EVERY page of "${fileName}" into the strict JSON schema. Capture every single Trial Balance account with credits negative and debits positive (never drop accounts, preserve exact printed amounts). Also extract ALL Audit Adjustments (with exact Booked vs. Unadjusted status), ALL ISA 240 flagged journals, Bank Reconciliation (separating Non-Current Restricted Cash from Unrestricted Cash), ALL ECL aging buckets, ALL Unrecorded Liabilities, ALL Inventory/PPE items (book value vs. misstatement), Loan Covenants (excluding Deferred Tax Liabilities from Long-Term Debt), and Audit Engagement Team strictly separated from Client Management.`;

    let lastError = 'Structured PDF extraction failed.';
    for (const model of GEMINI_TEXT_MODELS) {
      try {
        let extracted = await runExtractionPass(model, basePrompt);
        let tbSum = extracted.trial_balance.reduce((s, r) => s + r.unadjusted_balance, 0);
        let retried = false;
        let schedulePassExecuted = false;

        // Pass 1b: Automatic self-correction retry whenever TB is empty, all-$0.00, missing P&L ranges, or placeholder entity name
        let completeness = validateStructuredPdfCompleteness(extracted);
        if (!completeness.complete) {
          retried = true;
          const retryPrompt = `${basePrompt}\n\nSELF-CORRECTION REQUIRED: Prior extraction failed completeness checks (${completeness.reasons.join(' ')}). Re-read EVERY page of the PDF carefully: extract the legal entity name from Section A/title, extract EVERY Trial Balance account across all pages (including 1150 and 5030–8010), use the CURRENT period column as unadjusted_balance and comparative column as prior_balance, strip column headers from account_name, and set Credit balances negative and Debit balances positive.`;
          try {
            const retriedData = await runExtractionPass(model, retryPrompt);
            const retriedCheck = validateStructuredPdfCompleteness(retriedData);
            if (
              retriedCheck.complete ||
              retriedData.trial_balance.length > extracted.trial_balance.length
            ) {
              extracted = retriedData;
              tbSum = retriedData.trial_balance.reduce((s, r) => s + r.unadjusted_balance, 0);
              completeness = retriedCheck;
            }
          } catch {
            // Keep initial validated extraction if retry errored
          }
        }

        if (!completeness.complete && extracted.trial_balance.length === 0) {
          return res.status(422).json({
            error: `Extraction integrity gate failed for "${fileName}": ${completeness.reasons.join(' ')}`,
            trialBalanceCount: 0,
            tbSignedSum: 0,
          });
        }
        if (extracted.trial_balance.every((r) => Math.abs(r.unadjusted_balance) < 0.005)) {
          return res.status(422).json({
            error: `Extraction integrity gate failed for "${fileName}": all extracted Trial Balance rows had $0.00 balances. Click Retry Extraction.`,
            trialBalanceCount: extracted.trial_balance.length,
            tbSignedSum: 0,
          });
        }

        // Pass 2: Dedicated Substantive Schedule & AJE Hydration Pass ONLY when audit_adjustments came back empty
        // (skip Pass 2 whenever audit_adjustments.length > 0 to stay well within preview proxy timeout budgets)
        const needsScheduleHydration = extracted.audit_adjustments.length === 0;

        if (needsScheduleHydration) {
          try {
            const pass2Raw = await runSubstantiveSchedulePass(model);
            if (pass2Raw) {
              schedulePassExecuted = true;
              const mergedCandidate = {
                ...extracted,
                engagement_metadata: {
                  ...extracted.engagement_metadata,
                  ...(typeof pass2Raw.engagement_metadata === 'object' && pass2Raw.engagement_metadata
                    ? Object.fromEntries(
                        Object.entries(pass2Raw.engagement_metadata as Record<string, unknown>).filter(
                          ([, v]) => typeof v === 'string' && v.trim().length > 0
                        )
                      )
                    : {}),
                },
                isa240_journals:
                  Array.isArray(pass2Raw.isa240_journals) && pass2Raw.isa240_journals.length > extracted.isa240_journals.length
                    ? pass2Raw.isa240_journals
                    : extracted.isa240_journals,
                bank_reconciliation:
                  pass2Raw.bank_reconciliation &&
                  typeof pass2Raw.bank_reconciliation === 'object' &&
                  Number((pass2Raw.bank_reconciliation as Record<string, unknown>).confirmed_bank_balance || 0) > 0
                    ? pass2Raw.bank_reconciliation
                    : extracted.bank_reconciliation,
                ecl_aging_matrix:
                  Array.isArray(pass2Raw.ecl_aging_matrix) && pass2Raw.ecl_aging_matrix.length > extracted.ecl_aging_matrix.length
                    ? pass2Raw.ecl_aging_matrix
                    : extracted.ecl_aging_matrix,
                unrecorded_liabilities:
                  Array.isArray(pass2Raw.unrecorded_liabilities) &&
                  pass2Raw.unrecorded_liabilities.length > extracted.unrecorded_liabilities.length
                    ? pass2Raw.unrecorded_liabilities
                    : extracted.unrecorded_liabilities,
                inventory_and_fixed_assets:
                  Array.isArray(pass2Raw.inventory_and_fixed_assets) &&
                  pass2Raw.inventory_and_fixed_assets.length > extracted.inventory_and_fixed_assets.length
                    ? pass2Raw.inventory_and_fixed_assets
                    : extracted.inventory_and_fixed_assets,
                audit_adjustments:
                  Array.isArray(pass2Raw.audit_adjustments) &&
                  pass2Raw.audit_adjustments.length > extracted.audit_adjustments.length
                    ? pass2Raw.audit_adjustments
                    : extracted.audit_adjustments,
                covenants_and_completion:
                  pass2Raw.covenants_and_completion && typeof pass2Raw.covenants_and_completion === 'object'
                    ? {
                        ...(extracted.covenants_and_completion ?? {}),
                        ...(pass2Raw.covenants_and_completion as Record<string, unknown>),
                      }
                    : extracted.covenants_and_completion,
              };
              const revalidated = StructuredAuditPdfExtractionSchema.safeParse(mergedCandidate);
              if (revalidated.success) {
                extracted = revalidated.data;
              }
            }
          } catch {
            // Preserve Pass 1 validated TB and partial schedules gracefully
          }
        }

        res.setHeader('Cache-Control', 'no-store');
        return res.json({
          ok: true,
          data: extracted,
          structuredExtraction: extracted,
          model,
          verifiedZeroSum: Math.abs(tbSum) < 0.01,
          tbSignedSum: Number(tbSum.toFixed(2)),
          retried,
          schedulePassExecuted,
        });
      } catch (err) {
        lastError = formatGeminiError(err);
      }
    }

    return res.status(502).json({
      error: `Structured PDF extraction unavailable: ${lastError}`,
    });
  });

  // Layer 5 — Optional AI Fallback for Universal File Intake
  // Runs ONLY if local Layers 2–4 fail or user opts in. Silently skips when GEMINI_API_KEY is unset.
  const intakeAiFallbackReqSchema = z.object({
    fileName: z.string().min(1).max(255),
    mimeType: z.string().min(1).max(150).default('text/plain'),
    base64Data: z.string().max(22_000_000).optional(),
    rawText: z.string().max(70_000).optional(),
  });

  const intakeAiFallbackResSchema = z.object({
    entityName: z.string().optional(),
    currency: z.string().optional(),
    periodEnd: z.string().optional(),
    scale: z.enum(['units', 'thousands', 'millions']).optional(),
    headers: z.array(z.string().min(1)).min(2).max(24),
    rows: z.array(z.array(z.union([z.string(), z.number(), z.null()]))).min(1).max(1500),
  });

  function stripMarkdownCodeFences(raw: string): string {
    const trimmed = raw.trim();
    const fenceMatch = trimmed.match(/^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i);
    if (fenceMatch) return fenceMatch[1].trim();
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return trimmed.slice(firstBrace, lastBrace + 1);
    }
    return trimmed;
  }

  app.post('/api/intake/ai-fallback', rateLimit(15, 60_000), async (req, res) => {
    const parsed = intakeAiFallbackReqSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid AI fallback intake payload.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.json({
        ok: false,
        skipped: true,
        reason: 'AI fallback skipped silently (no GEMINI_API_KEY configured on server). Local parser remains active.',
      });
    }

    const { fileName, mimeType, base64Data, rawText } = parsed.data;
    const prompt = `Extract the primary financial table (Trial Balance, Income Statement, Balance Sheet, or Audit Schedule) from "${fileName}" into strict JSON.
RULES:
1. Return ONLY a valid JSON object matching: { "entityName": string, "currency": "USD|EUR|GBP|...", "periodEnd": "YYYY-MM-DD", "scale": "units"|"thousands"|"millions", "headers": string[], "rows": (string|number|null)[][] }.
2. NEVER invent figures not visibly present in the source. Leave unreadable cells as null.
3. Exclude Total/Subtotal lines from rows or label them clearly.
4. Keep every numeric figure as a clean JSON number (credits/parentheses negative if single signed column, or separate Debit/Credit columns).`;

    const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];
    if (base64Data && (mimeType === 'application/pdf' || mimeType.startsWith('image/'))) {
      parts.push({ inlineData: { mimeType, data: base64Data } });
    }
    if (rawText && rawText.trim().length > 0 && parts.length === 0) {
      parts.push({ text: `SOURCE DOCUMENT TEXT (${fileName}):\n${rawText.slice(0, 50_000)}` });
    }
    parts.push({ text: prompt });

    if (parts.length < 2 && !base64Data) {
      return res.status(400).json({ ok: false, error: 'No readable binary payload or text excerpt supplied for AI fallback.' });
    }

    const attemptExtract = async (model: string, attemptIdx: number) => {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: { parts },
          config: {
            responseMimeType: 'application/json',
          },
        }),
        60_000,
        `Layer 5 AI Fallback (${model}, attempt ${attemptIdx + 1})`
      );
      const cleaned = stripMarkdownCodeFences(response.text || '');
      if (!cleaned) throw new Error('Empty JSON response from AI fallback.');
      const obj = JSON.parse(cleaned) as unknown;
      const validated = intakeAiFallbackResSchema.safeParse(obj);
      if (!validated.success) {
        throw new Error(
          `AI fallback JSON failed schema validation: ${validated.error.issues
            .slice(0, 2)
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join('; ')}`
        );
      }
      return validated.data;
    };

    let lastErr = 'AI fallback extraction failed.';
    for (let attempt = 0; attempt < GEMINI_TEXT_MODELS.length; attempt++) {
      const model = GEMINI_TEXT_MODELS[attempt];
      try {
        const data = await attemptExtract(model, attempt);
        return res.json({
          ok: true,
          skipped: false,
          label: 'AI-extracted - verify',
          model,
          retried: attempt > 0,
          data,
        });
      } catch (err) {
        lastErr = formatGeminiError(err);
      }
    }

    return res.status(502).json({
      ok: false,
      skipped: false,
      error: `Optional AI fallback could not extract structured rows after retry: ${lastErr}`,
    });
  });

  // Secure API Key Generation (returns plaintext secret once, SHA-256 hash for storage)
  app.post('/api/keys/generate', rateLimit(15, 60_000), (req, res) => {
    const parsed = keyGenSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid API key parameters.' });
    }
    const rawSecret = `ca_live_${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = crypto.createHash('sha256').update(rawSecret).digest('hex');
    const prefix = rawSecret.slice(0, 14);
    return res.json({
      id: `key_${crypto.randomBytes(6).toString('hex')}`,
      label: parsed.data.label,
      prefix,
      keyHash,
      scopes: parsed.data.scopes,
      plaintextKeyOnce: rawSecret,
      createdAt: new Date().toISOString(),
    });
  });

  // SEO & AdSense: ads.txt, robots.txt & dynamic sitemap.xml
  app.get('/ads.txt', (_req, res) => {
    const pubId = process.env.ADSENSE_PUBLISHER_ID || '[PUBLISHER-ID]';
    res.type('text/plain').send(`google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`);
  });

  app.get('/robots.txt', (_req, res) => {
    const baseUrl = (process.env.APP_URL || 'https://[YOUR-DOMAIN]').replace(/\/$/, '');
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Allow: /guides',
        'Allow: /guides/',
        'Allow: /self-test',
        'Allow: /calculators',
        'Allow: /analysis',
        'Allow: /audit',
        'Allow: /pricing',
        'Allow: /about',
        'Allow: /contact',
        'Allow: /privacy-policy',
        'Allow: /terms',
        'Allow: /cookie-policy',
        'Allow: /disclaimer',
        'Disallow: /api/',
        `Sitemap: ${baseUrl}/sitemap.xml`,
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', (_req, res) => {
    const baseUrl = (process.env.APP_URL || 'https://[YOUR-DOMAIN]').replace(/\/$/, '');
    const today = new Date().toISOString().slice(0, 10);
    const guideSlugs = [
      'isa-320-materiality-calculator-guide',
      'ias-1-74-covenant-breach-debt-classification',
      'ifrs-9-expected-credit-loss-calculator-guide',
      'audit-adjusting-entries-aje-sud-isa-450',
      'financial-ratio-analysis-guide',
      'going-concern-assessment-isa-570',
      'cut-off-testing-unrecorded-liabilities-ias-2-nrv',
      'interactive-sample-audit-report',
      'bank-reconciliation-fraud-indicators-audit',
    ];
    const legalPaths = ['/about', '/contact', '/privacy-policy', '/terms', '/cookie-policy', '/disclaimer'];
    const urls = [
      `${baseUrl}/`,
      `${baseUrl}/calculators`,
      `${baseUrl}/analysis`,
      `${baseUrl}/audit`,
      `${baseUrl}/pricing`,
      `${baseUrl}/guides`,
      `${baseUrl}/self-test`,
      ...guideSlugs.map((slug) => `${baseUrl}/guides/${slug}`),
      ...legalPaths.map((p) => `${baseUrl}${p}`),
      ...CALCULATORS.map((c) => `${baseUrl}/calculators/${c.slug}`),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq></url>`)
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });

  // Strict API 404 JSON barrier BEFORE SPA fallback: prevents /api/* from ever returning index.html with HTTP 200
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      ok: false,
      error: `API endpoint "${req.method} ${req.path}" does not exist.`,
    });
  });

  // Frontend serving (Vite dev middleware in dev, dist/ static assets in prod)
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CalcuAudit server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CalcuAudit server:', err);
  process.exit(1);
});
