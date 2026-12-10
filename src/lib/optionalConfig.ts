// ============================================================================
// OPTIONAL INTEGRATION CONFIGURATION RESOLVER
// Makes GA4_MEASUREMENT_ID and PAYMENT_PROVIDER_SECRET strictly optional so
// development, preview, and core workflows never fail when unset.
// NEVER generates fake credentials and NEVER exposes secrets to the client.
// ============================================================================

const GA4_ID_PATTERN = /^G-[A-Z0-9]{6,20}$/i;
const PLACEHOLDER_PATTERN = /^(my_|your_|changeme|placeholder|example|todo|xxx|g-xxxx|test_placeholder)/i;

function normalizeOptionalEnv(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/^["']|["']$/g, '').trim();
  if (!trimmed || PLACEHOLDER_PATTERN.test(trimmed)) return '';
  return trimmed;
}

export interface PublicIntegrationConfig {
  analytics: {
    enabled: boolean;
    measurementId: string | null;
    detail: string;
  };
  payments: {
    enabled: boolean;
    detail: string;
  };
}

export interface ServerIntegrationConfig extends PublicIntegrationConfig {
  /** Strictly server-side boolean check; secret value is never serialized to public payloads. */
  hasPaymentSecret: boolean;
}

export function isValidGa4MeasurementId(value: string | undefined | null): boolean {
  const cleaned = normalizeOptionalEnv(value ?? undefined);
  return Boolean(cleaned && GA4_ID_PATTERN.test(cleaned));
}

export function resolveOptionalIntegrationConfig(
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {}
): ServerIntegrationConfig {
  const rawGa4 = normalizeOptionalEnv(env.GA4_MEASUREMENT_ID || env.VITE_GA4_MEASUREMENT_ID);
  const analyticsEnabled = isValidGa4MeasurementId(rawGa4);

  const rawPaymentSecret = normalizeOptionalEnv(env.PAYMENT_PROVIDER_SECRET);
  const paymentsEnabled = rawPaymentSecret.length > 0;

  return {
    analytics: {
      enabled: analyticsEnabled,
      measurementId: analyticsEnabled ? rawGa4.toUpperCase() : null,
      detail: analyticsEnabled
        ? `Google Analytics 4 active (${rawGa4.toUpperCase()})`
        : 'Disabled (GA4_MEASUREMENT_ID not configured — optional in development/preview).',
    },
    payments: {
      enabled: paymentsEnabled,
      detail: paymentsEnabled
        ? 'Payment provider secret configured server-side.'
        : 'Disabled (PAYMENT_PROVIDER_SECRET not configured — optional; all workspace tools remain accessible).',
    },
    hasPaymentSecret: paymentsEnabled,
  };
}

/**
 * Strips any internal server-only fields before returning JSON to the browser.
 * Never includes PAYMENT_PROVIDER_SECRET or raw env values.
 */
export function toPublicIntegrationConfig(config: ServerIntegrationConfig): PublicIntegrationConfig {
  return {
    analytics: {
      enabled: config.analytics.enabled,
      measurementId: config.analytics.measurementId,
      detail: config.analytics.detail,
    },
    payments: {
      enabled: config.payments.enabled,
      detail: config.payments.detail,
    },
  };
}
