/// <reference types="@cloudflare/workers-types" />
import { GoogleGenAI } from '@google/genai';
import { evaluateCompletionGate } from '../src/engines/audit';
import {
  resolveOptionalIntegrationConfig,
  toPublicIntegrationConfig,
} from '../src/lib/optionalConfig';

export interface Env {
  ASSETS: Fetcher;
  GEMINI_API_KEY?: string;
  APP_URL?: string;
  CURRENCY_API_URL?: string;
  GA4_MEASUREMENT_ID?: string;
  PAYMENT_PROVIDER_SECRET?: string;
}

function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    const envMap: Record<string, string | undefined> = {
      GA4_MEASUREMENT_ID: env.GA4_MEASUREMENT_ID,
      PAYMENT_PROVIDER_SECRET: env.PAYMENT_PROVIDER_SECRET,
    };

    try {
      if (pathname === '/api/config' && request.method === 'GET') {
        return json(toPublicIntegrationConfig(resolveOptionalIntegrationConfig(envMap)));
      }

      if (pathname === '/api/health' && request.method === 'GET') {
        const optionalCfg = resolveOptionalIntegrationConfig(envMap);
        const geminiConfigured = Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
        return json(
          {
            status: 'ok',
            timestamp: new Date().toISOString(),
            integrations: {
              firebaseAuthAndFirestore: { connected: true, detail: 'Configured via client bundle' },
              geminiAi: {
                connected: geminiConfigured,
                model: 'gemini-4-hydrogen',
                detail: geminiConfigured ? 'Cloudflare Worker GEMINI_API_KEY active' : 'GEMINI_API_KEY secret missing',
              },
              currencyFeed: {
                connected: true,
                provider: env.CURRENCY_API_URL || 'https://api.frankfurter.app',
              },
              runtimeEnvironment: { connected: true, detail: 'Cloudflare Workers + Static Assets' },
              googleAnalytics: { connected: optionalCfg.analytics.enabled, detail: optionalCfg.analytics.detail },
              paymentProvider: { connected: optionalCfg.payments.enabled, detail: optionalCfg.payments.detail },
            },
          },
          200,
          { 'Cache-Control': 'no-store' }
        );
      }

      if (pathname === '/api/currency/rates' && request.method === 'GET') {
        const base = (url.searchParams.get('base') || 'USD').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'USD';
        const provider = (env.CURRENCY_API_URL || 'https://api.frankfurter.app').replace(/\/$/, '');
        const upstream = await fetch(provider + '/latest?from=' + encodeURIComponent(base));
        if (!upstream.ok) {
          return json({ error: 'FX provider returned HTTP ' + upstream.status }, 503);
        }
        const payload = (await upstream.json()) as { base: string; date: string; rates: Record<string, number> };
        return json({
          base: payload.base || base,
          rates: { [base]: 1, ...(payload.rates || {}) },
          source: 'European Central Bank (Frankfurter)',
          asOfDate: payload.date,
          fetchedAt: new Date().toISOString(),
        });
      }

      if (pathname === '/api/audit/verify-completion' && request.method === 'POST') {
        const body = await request.json();
        const result = evaluateCompletionGate(body as Parameters<typeof evaluateCompletionGate>[0]);
        return json(result);
      }

      if (pathname === '/api/keys/generate' && request.method === 'POST') {
        const bytes = new Uint8Array(24);
        crypto.getRandomValues(bytes);
        const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        const plaintextKey = 'ca_live_' + hex;
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(plaintextKey));
        const sha256Hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
        return json({ key: plaintextKey, prefix: plaintextKey.slice(0, 14), sha256Hash, createdAt: new Date().toISOString() });
      }

      if (pathname === '/api/ai/assist' && request.method === 'POST') {
        if (!env.GEMINI_API_KEY) {
          return json({ error: 'GEMINI_API_KEY is not configured in Cloudflare Secrets.' }, 503);
        }
        const body = (await request.json()) as { prompt?: string; workspaceContext?: string };
        const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
        const content = body.workspaceContext
          ? 'Workspace Context:\n' + body.workspaceContext + '\n\nQuestion:\n' + (body.prompt || '')
          : body.prompt || '';
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: content,
        });
        return json({
          answer: response.text || '',
          model: 'gemini-4-hydrogen',
          disclaimer: 'AI-Assisted · Requires Human Verification',
        });
      }

      if (pathname === '/api/payments/status' && request.method === 'GET') {
        const cfg = resolveOptionalIntegrationConfig(envMap);
        return json({ enabled: cfg.payments.enabled, detail: cfg.payments.detail });
      }

      return json({ error: 'API route ' + pathname + ' is not wired in worker/index.ts yet.' }, 404);
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : 'Worker execution error' }, 500);
    }
  },
};
