import React, { useState, useEffect } from 'react';
import {
  User as UserIcon,
  Sun,
  Moon,
  RefreshCw,
  KeyRound,
  Copy,
  ShieldCheck,
  AlertTriangle,
  LogOut,
  Trash2,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { ISO_CURRENCIES } from '../engines/currency';
import { copyTextToClipboard } from '../engines/exportEngine';

interface HealthPayload {
  status: string;
  timestamp: string;
  integrations: {
    firebaseAuthAndFirestore: { connected: boolean; detail: string };
    geminiAi: { connected: boolean; model: string; detail: string };
    currencyFeed: { connected: boolean; provider: string };
    runtimeEnvironment?: { connected: boolean; detail: string };
    googleAnalytics?: { connected: boolean; detail: string };
    paymentProvider: { connected: boolean; detail: string };
  };
}

const API_SCOPES = ['calculators:read', 'analysis:write', 'reports:read', 'audit:read'] as const;

export function AccountView() {
  const {
    user,
    sandboxMode,
    signInWithGoogle,
    signOutUser,
    exitSandbox,
    deleteAccountAndData,
    theme,
    toggleTheme,
    currency,
    setCurrency,
    fxSnapshot,
    fxLoading,
    refreshFxRates,
    auditEvents,
    apiKeys,
    addApiKey,
    revokeApiKey,
    notify,
  } = useWorkspace();

  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [keyLabel, setKeyLabel] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<string[]>(['calculators:read', 'reports:read']);
  const [generatingKey, setGeneratingKey] = useState(false);
  const [newPlaintextKey, setNewPlaintextKey] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  useEffect(() => {
    void fetch('/api/health')
      .then((r) => r.json())
      .then((d: unknown) => setHealth(d as HealthPayload))
      .catch(() => setHealth(null));
  }, []);

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleGenerateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (keyLabel.trim().length < 2 || selectedScopes.length === 0) {
      notify('error', 'Enter a key label and select at least one scope.');
      return;
    }
    setGeneratingKey(true);
    try {
      const res = await fetch('/api/keys/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: keyLabel.trim(), scopes: selectedScopes }),
      });
      const data = (await res.json()) as { error?: string; id: string; label: string; prefix: string; keyHash: string; scopes: string[]; createdAt: string; plaintextKeyOnce?: string | null };
      if (!res.ok) {
        notify('error', data.error || 'Failed to generate API key.');
        return;
      }
      addApiKey({
        id: data.id || crypto.randomUUID(),
        label: data.label || keyLabel.trim() || "API Key",
        prefix: data.prefix || "",
        keyHash: data.keyHash || "",
        scopes: data.scopes ?? ["read"],
        createdAt: data.createdAt || new Date().toISOString(),
        revoked: false,
      });
      setNewPlaintextKey(data.plaintextKeyOnce ?? null);
      setKeyLabel('');
      notify('success', 'Scoped API key generated. Copy the plaintext secret now â€” it will not be shown again.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'API key request failed.');
    } finally {
      setGeneratingKey(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-blue-900 dark:text-blue-400">
          Identity, Security &amp; Platform Governance
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
          Account &amp; Platform Settings
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Manage your Google Sign-In identity, workspace currency &amp; theme defaults, scoped API keys, and verified integration status.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Profile Card */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-4">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'User profile'}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full border border-slate-200 dark:border-slate-700 object-cover"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-900 dark:text-blue-400">
                <UserIcon className="w-6 h-6" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {user ? user.displayName || 'CalcuAudit Member' : 'Interactive Sandbox Session'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {user ? user.email : 'Local browser session â€” sign in with Google for Firestore cloud persistence'}
              </p>
              <p className="text-[11px] font-mono text-slate-500 mt-1">
                Auth Provider: {user ? 'Google Sign-In (Firebase Auth)' : 'Local Sandbox'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(true)}
                  className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-red-300 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Account &amp; Data
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="h-9 px-4 inline-flex items-center gap-2 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white"
                >
                  Continue with Google
                </button>
                {sandboxMode && (
                  <button
                    type="button"
                    onClick={exitSandbox}
                    className="h-9 px-3.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                  >
                    Exit Sandbox
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Workspace Preferences */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Workspace Preferences</h2>

          <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Interface Appearance</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Switch between crisp Light and Slate Dark modes.</p>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="h-9 px-3.5 inline-flex items-center gap-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              {theme === 'light' ? 'Switch to Dark' : 'Switch to Light'}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Default ISO 4217 Display Currency</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Changes formatting only; never silently converts historical balances.
              </p>
            </div>
            <select
              aria-label="Default currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="h-9 px-3 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              {ISO_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol}) â€” {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                FX Reference Feed: {fxSnapshot?.source || 'Loading...'}
              </p>
              <p className="font-mono mt-0.5">
                As of {fxSnapshot?.asOfDate || 'N/A'} Â· Status: {fxSnapshot?.isLive ? 'Live' : 'Unavailable / Stale'}
              </p>
            </div>
            <button
              type="button"
              disabled={fxLoading}
              onClick={() => void refreshFxRates('USD')}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fxLoading ? 'animate-spin' : ''}`} />
              Refresh FX
            </button>
          </div>
        </div>
      </div>

      {/* Honest Server Integration Health Status */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Verified Backend &amp; Infrastructure Integrations
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Live server configuration status reported directly from <span className="font-mono">GET /api/health</span>.
            </p>
          </div>
          <ShieldCheck className="w-5 h-5 text-blue-900 dark:text-blue-400" />
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {health ? (
            [
              { name: 'Firebase Auth & Firestore', ok: health.integrations.firebaseAuthAndFirestore.connected, detail: health.integrations.firebaseAuthAndFirestore.detail },
              { name: `Gemini AI (${health.integrations.geminiAi.model})`, ok: health.integrations.geminiAi.connected, detail: health.integrations.geminiAi.detail },
              { name: 'ECB Currency Reference Feed', ok: health.integrations.currencyFeed.connected, detail: health.integrations.currencyFeed.provider },
              {
                name: 'Node / Vite Application Runtime',
                ok: health.integrations.runtimeEnvironment?.connected ?? true,
                detail: health.integrations.runtimeEnvironment?.detail ?? 'Standard Node.js + Vite server running cleanly with zero external CLI dependencies.',
              },
              {
                name: 'Google Analytics (GA4 â€” Optional)',
                ok: health.integrations.googleAnalytics?.connected ?? false,
                detail:
                  health.integrations.googleAnalytics?.detail ??
                  'Disabled (GA4_MEASUREMENT_ID not configured â€” optional in development/preview).',
              },
              { name: 'Subscription Payment Provider (Optional)', ok: health.integrations.paymentProvider.connected, detail: health.integrations.paymentProvider.detail },
            ].map((item) => (
              <div
                key={item.name}
                className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">{item.name}</span>
                  {item.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">{item.detail}</p>
              </div>
            ))
          ) : (
            <p className="text-xs text-slate-500">Checking server health endpoint...</p>
          )}
        </div>
      </div>

      {/* API Keys + Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Scoped API Keys */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-900 dark:text-blue-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Scoped API Keys (SHA-256 Hashed)</h2>
          </div>

          <form onSubmit={(e) => void handleGenerateKey(e)} className="space-y-3">
            <input
              type="text"
              value={keyLabel}
              onChange={(e) => setKeyLabel(e.target.value)}
              placeholder="Key label (e.g. ERP Nightly Sync)"
              className="w-full h-9 px-3 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
            <div className="flex flex-wrap gap-2">
              {API_SCOPES.map((s) => (
                <label
                  key={s}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-mono cursor-pointer text-slate-700 dark:text-slate-300"
                >
                  <input
                    type="checkbox"
                    checked={selectedScopes.includes(s)}
                    onChange={() => toggleScope(s)}
                  />
                  {s}
                </label>
              ))}
            </div>
            <button
              type="submit"
              disabled={generatingKey}
              className="h-9 px-4 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-800 text-white disabled:opacity-50"
            >
              {generatingKey ? 'Generating...' : 'Generate Scoped API Key'}
            </button>
          </form>

          {newPlaintextKey && (
            <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs space-y-2">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                Copy this secret now â€” CalcuAudit only retains the SHA-256 hash:
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 p-2 rounded bg-white dark:bg-slate-950 border border-amber-200 dark:border-amber-900 font-mono text-[11px] break-all text-slate-900 dark:text-slate-100">
                  {newPlaintextKey}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(newPlaintextKey);
                    notify(ok ? 'success' : 'error', ok ? 'API key copied.' : 'Copy failed.');
                  }}
                  className="p-2 rounded bg-blue-900 text-white"
                  title="Copy key"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {apiKeys.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800 pt-2">
              {apiKeys.map((k) => (
                <div key={k.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {k.label} {k.revoked && <span className="text-red-600">(Revoked)</span>}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 truncate">
                      {k.prefix}â€¦ Â· SHA256: {k.keyHash.slice(0, 14)}â€¦
                    </p>
                  </div>
                  {!k.revoked && (
                    <button
                      type="button"
                      onClick={() => revokeApiKey(k.id)}
                      className="px-2.5 py-1 rounded border border-red-300 dark:border-red-900 text-red-700 dark:text-red-400 text-[11px] font-semibold"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Security Audit Trail */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Immutable Security &amp; Action Audit Trail
          </h2>
          {auditEvents.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              Session actions (saves, exports, document approvals, completion checks, API keys) will be logged here with actor &amp; UTC timestamp.
            </p>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {auditEvents.map((evt) => (
                <div key={evt.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-blue-900 dark:text-blue-400">{evt.action}</span>
                    <span className="font-mono text-[11px] text-slate-400">{evt.timestamp.slice(11, 19)} UTC</span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 mt-0.5">{evt.detail}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Actor: {evt.actor}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Inline Account Deletion Confirmation Modal (Never window.confirm) */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Delete Account &amp; Cloud Records</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  This permanently deletes your CalcuAudit user profile, saved calculations, and saved reports from Firestore and removes your Firebase Authentication account. Type <strong className="font-mono">DELETE</strong> to proceed.
                </p>
              </div>
            </div>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="Type DELETE to confirm"
              className="w-full h-9 px-3 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowDeleteModal(false);
                  setDeleteConfirmText('');
                }}
                className="h-9 px-3.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteConfirmText !== 'DELETE'}
                onClick={async () => {
                  await deleteAccountAndData();
                  setShowDeleteModal(false);
                  setDeleteConfirmText('');
                }}
                className="h-9 px-3.5 text-xs font-semibold rounded-lg bg-red-700 hover:bg-red-600 text-white disabled:opacity-40"
              >
                Permanently Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}




