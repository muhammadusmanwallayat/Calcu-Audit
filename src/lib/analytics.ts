import { isValidGa4MeasurementId, type PublicIntegrationConfig } from './optionalConfig';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let initialized = false;
let activeMeasurementId: string | null = null;
let cachedConfigPromise: Promise<PublicIntegrationConfig> | null = null;

const FALLBACK_PUBLIC_CONFIG: PublicIntegrationConfig = {
  analytics: {
    enabled: false,
    measurementId: null,
    detail: 'Disabled (GA4_MEASUREMENT_ID not configured — optional in development/preview).',
  },
  payments: {
    enabled: false,
    detail: 'Disabled (PAYMENT_PROVIDER_SECRET not configured — optional; all workspace tools remain accessible).',
  },
};

export function fetchPublicIntegrationConfig(): Promise<PublicIntegrationConfig> {
  if (cachedConfigPromise) return cachedConfigPromise;
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return Promise.resolve(FALLBACK_PUBLIC_CONFIG);
  }
  cachedConfigPromise = fetch('/api/config', { method: 'GET', headers: { Accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) return FALLBACK_PUBLIC_CONFIG;
      const data = (await res.json()) as Partial<PublicIntegrationConfig>;
      return {
        analytics: {
          enabled: Boolean(data?.analytics?.enabled && isValidGa4MeasurementId(data?.analytics?.measurementId)),
          measurementId:
            data?.analytics?.enabled && isValidGa4MeasurementId(data?.analytics?.measurementId)
              ? data.analytics.measurementId!.trim().toUpperCase()
              : null,
          detail: data?.analytics?.detail || FALLBACK_PUBLIC_CONFIG.analytics.detail,
        },
        payments: {
          enabled: Boolean(data?.payments?.enabled),
          detail: data?.payments?.detail || FALLBACK_PUBLIC_CONFIG.payments.detail,
        },
      };
    })
    .catch(() => FALLBACK_PUBLIC_CONFIG);
  return cachedConfigPromise;
}

function injectGa4Script(measurementId: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (document.querySelector(`script[data-calcuaudit-ga4="${measurementId}"]`)) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag('js', new Date());
  window.gtag('config', measurementId, { anonymize_ip: true });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  script.dataset.calcuauditGa4 = measurementId;
  script.onerror = () => {
    // Analytics script failure must never disrupt app functionality
  };
  document.head.appendChild(script);
}

/**
 * Gracefully initializes Google Analytics 4 ONLY when GA4_MEASUREMENT_ID
 * (server `/api/config` or `VITE_GA4_MEASUREMENT_ID`) is explicitly configured
 * and matches a valid GA4 Measurement ID. Completely no-op when unset.
 */
export async function initOptionalAnalytics(): Promise<boolean> {
  if (initialized || typeof window === 'undefined') return Boolean(activeMeasurementId);
  initialized = true;

  try {
    const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const directId = viteEnv?.VITE_GA4_MEASUREMENT_ID;
    if (isValidGa4MeasurementId(directId)) {
      activeMeasurementId = directId!.trim().toUpperCase();
      injectGa4Script(activeMeasurementId);
      return true;
    }

    const cfg = await fetchPublicIntegrationConfig();
    if (cfg.analytics.enabled && isValidGa4MeasurementId(cfg.analytics.measurementId)) {
      activeMeasurementId = cfg.analytics.measurementId!.trim().toUpperCase();
      injectGa4Script(activeMeasurementId);
      return true;
    }
  } catch {
    // Gracefully disabled on network/offline errors
  }

  return false;
}

export function trackOptionalEvent(eventName: string, params?: Record<string, string | number | boolean>): void {
  if (!activeMeasurementId || typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  try {
    window.gtag('event', eventName, params ?? {});
  } catch {
    // No-op
  }
}
