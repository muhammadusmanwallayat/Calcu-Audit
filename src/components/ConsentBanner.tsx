import React, { useEffect, useState } from 'react';
import { ShieldCheck, SlidersHorizontal, X } from 'lucide-react';

export interface ConsentPreferences {
  necessary: true;
  analytics: boolean;
  advertising: boolean;
  personalization: boolean;
  updatedAt: string;
}

const CONSENT_STORAGE_KEY = 'calcuaudit_consent_v2';

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

export function applyGoogleConsentModeV2(prefs: ConsentPreferences): void {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  const gtag =
    window.gtag ||
    function (...args: unknown[]) {
      window.dataLayer!.push(args);
    };
  gtag('consent', 'update', {
    analytics_storage: prefs.analytics ? 'granted' : 'denied',
    ad_storage: prefs.advertising ? 'granted' : 'denied',
    ad_user_data: prefs.advertising ? 'granted' : 'denied',
    ad_personalization: prefs.personalization ? 'granted' : 'denied',
  });
}

export const ConsentBanner: React.FC<{ onNavigateLegal?: (route: 'privacy-policy' | 'cookie-policy') => void }> = ({
  onNavigateLegal,
}) => {
  const [visible, setVisible] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [advertising, setAdvertising] = useState(false);
  const [personalization, setPersonalization] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CONSENT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ConsentPreferences;
        applyGoogleConsentModeV2(parsed);
        setVisible(false);
      } else {
        setVisible(true);
      }
    } catch {
      setVisible(true);
    }
  }, []);

  const persist = (prefs: ConsentPreferences) => {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota errors
    }
    applyGoogleConsentModeV2(prefs);
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <aside
      role="dialog"
      aria-label="Privacy and Cookie Consent (GDPR / TCF v2.2 & Google Consent Mode v2)"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-4xl rounded-2xl border border-slate-700 bg-slate-950/95 p-5 text-slate-100 shadow-2xl backdrop-blur"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-emerald-400">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Privacy &amp; Consent Preferences (Google Consent Mode v2 / EEA &amp; UK TCF v2.2)
            </span>
          </div>
          <p className="text-sm leading-relaxed text-slate-200">
            CalcuAudit performs deterministic accounting, materiality, and ratio calculations locally in your browser.
            Uploaded trial balances are never shared with advertising networks. We ask your permission before enabling
            optional analytics or Google AdSense cookies.{' '}
            <button
              type="button"
              onClick={() => onNavigateLegal?.('privacy-policy')}
              className="font-medium text-emerald-300 underline hover:text-emerald-200"
            >
              Privacy Policy
            </button>{' '}
            &middot;{' '}
            <button
              type="button"
              onClick={() => onNavigateLegal?.('cookie-policy')}
              className="font-medium text-emerald-300 underline hover:text-emerald-200"
            >
              Cookie Policy
            </button>
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            persist({
              necessary: true,
              analytics: false,
              advertising: false,
              personalization: false,
              updatedAt: new Date().toISOString(),
            })
          }
          aria-label="Close and reject non-essential cookies"
          className="self-start rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {showCustomize && (
        <div className="mt-4 grid gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 text-xs sm:grid-cols-3">
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-600 accent-emerald-500"
            />
            <span>
              <strong className="block text-slate-100">Analytics (analytics_storage)</strong>
              <span className="text-slate-400">Aggregated page usage metrics (optional GA4).</span>
            </span>
          </label>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={advertising}
              onChange={(e) => setAdvertising(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-600 accent-emerald-500"
            />
            <span>
              <strong className="block text-slate-100">Advertising (ad_storage / ad_user_data)</strong>
              <span className="text-slate-400">Non-personalized ad delivery on public guides.</span>
            </span>
          </label>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={personalization}
              onChange={(e) => setPersonalization(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-600 accent-emerald-500"
            />
            <span>
              <strong className="block text-slate-100">Personalization (ad_personalization)</strong>
              <span className="text-slate-400">Tailored ad relevance where permitted by law.</span>
            </span>
          </label>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={() => setShowCustomize((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {showCustomize ? 'Hide Options' : 'Customize'}
        </button>
        <button
          type="button"
          onClick={() =>
            persist({
              necessary: true,
              analytics: false,
              advertising: false,
              personalization: false,
              updatedAt: new Date().toISOString(),
            })
          }
          className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-800"
        >
          Reject Non-Essential
        </button>
        {showCustomize && (
          <button
            type="button"
            onClick={() =>
              persist({
                necessary: true,
                analytics,
                advertising,
                personalization,
                updatedAt: new Date().toISOString(),
              })
            }
            className="rounded-lg bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-600"
          >
            Save Preferences
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            persist({
              necessary: true,
              analytics: true,
              advertising: true,
              personalization: true,
              updatedAt: new Date().toISOString(),
            })
          }
          className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
        >
          Accept All
        </button>
      </div>
    </aside>
  );
};
