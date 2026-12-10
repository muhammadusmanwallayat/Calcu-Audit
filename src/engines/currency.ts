import Decimal from 'decimal.js';

export interface CurrencyDefinition {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  locale: string;
}

export interface ExchangeRateSnapshot {
  base: string;
  rates: Record<string, number>;
  source: string;
  asOfDate: string;
  fetchedAt: string;
  isLive: boolean;
  isStale: boolean;
  warning?: string;
}

export interface CurrencyConversionResult {
  sourceAmount: string;
  sourceCurrency: string;
  targetCurrency: string;
  convertedAmount: string | null;
  appliedRate: string | null;
  source: string;
  asOfDate: string;
  warning?: string;
}

export const ISO_CURRENCIES: CurrencyDefinition[] = [
  { code: 'USD', name: 'US Dollar', symbol: '$', decimals: 2, locale: 'en-US' },
  { code: 'EUR', name: 'Euro', symbol: '€', decimals: 2, locale: 'de-DE' },
  { code: 'GBP', name: 'British Pound', symbol: '£', decimals: 2, locale: 'en-GB' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF', decimals: 2, locale: 'de-CH' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', decimals: 0, locale: 'ja-JP' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', decimals: 2, locale: 'en-CA' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', decimals: 2, locale: 'en-AU' },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', decimals: 2, locale: 'en-NZ' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', decimals: 2, locale: 'en-SG' },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', decimals: 2, locale: 'en-HK' },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥', decimals: 2, locale: 'zh-CN' },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', decimals: 2, locale: 'en-IN' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED', decimals: 2, locale: 'en-AE' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR', decimals: 2, locale: 'ar-SA' },
  { code: 'PKR', name: 'Pakistani Rupee', symbol: 'Rs', decimals: 2, locale: 'en-PK' },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R', decimals: 2, locale: 'en-ZA' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', decimals: 2, locale: 'pt-BR' },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$', decimals: 2, locale: 'es-MX' },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr', decimals: 2, locale: 'sv-SE' },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr', decimals: 2, locale: 'nb-NO' },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr', decimals: 2, locale: 'da-DK' },
  { code: 'PLN', name: 'Polish Zloty', symbol: 'zł', decimals: 2, locale: 'pl-PL' },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺', decimals: 2, locale: 'tr-TR' },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩', decimals: 0, locale: 'ko-KR' },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM', decimals: 2, locale: 'ms-MY' },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp', decimals: 0, locale: 'id-ID' },
  { code: 'THB', name: 'Thai Baht', symbol: '฿', decimals: 2, locale: 'th-TH' },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱', decimals: 2, locale: 'en-PH' },
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', decimals: 2, locale: 'en-NG' },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh', decimals: 2, locale: 'en-KE' },
  { code: 'EGP', name: 'Egyptian Pound', symbol: 'E£', decimals: 2, locale: 'en-EG' },
  { code: 'ILS', name: 'Israeli New Shekel', symbol: '₪', decimals: 2, locale: 'he-IL' },
  { code: 'CZK', name: 'Czech Koruna', symbol: 'Kč', decimals: 2, locale: 'cs-CZ' },
  { code: 'HUF', name: 'Hungarian Forint', symbol: 'Ft', decimals: 0, locale: 'hu-HU' },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KD', decimals: 3, locale: 'en-KW' },
];

export const CURRENCY_MAP: Record<string, CurrencyDefinition> = Object.fromEntries(
  ISO_CURRENCIES.map((c) => [c.code, c])
);

export function getCurrency(code: string): CurrencyDefinition {
  return CURRENCY_MAP[code.toUpperCase()] ?? ISO_CURRENCIES[0];
}

/**
 * Formats an amount in its explicit presentation/transaction currency without silently converting.
 */
export function formatMoney(
  value: number | string | Decimal,
  currencyCode: string = 'USD',
  opts?: { showCode?: boolean }
): string {
  const curr = getCurrency(currencyCode);
  let dec: Decimal;
  try {
    dec = new Decimal(value);
  } catch {
    return `${curr.symbol}0.00`;
  }
  if (!dec.isFinite()) return '—';

  const rawRounded = dec.toDecimalPlaces(curr.decimals, Decimal.ROUND_HALF_UP).toNumber();
  const rounded = Object.is(rawRounded, -0) || Math.abs(rawRounded) < 1e-9 ? 0 : rawRounded;
  const isNeg = rounded < 0;
  const absVal = Math.abs(rounded);

  const absNum = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: curr.decimals,
    maximumFractionDigits: curr.decimals,
  }).format(absVal);

  // Always place leading minus strictly before the currency symbol (e.g., -$3,189,999.71, never 3,189,999.71-$)
  const symbolPrefix = curr.symbol.length > 2 ? `${curr.symbol} ` : curr.symbol;
  const formatted = `${isNeg ? '-' : ''}${symbolPrefix}${absNum}`;
  return opts?.showCode ? `${formatted} ${curr.code}` : formatted;
}

/**
 * Canonical USD formatter guaranteeing leading minus before `$` (e.g. -$3,189,999.71)
 * and never emitting -$0.00 or trailing currency symbols.
 */
export function formatUSD(value: number | string | Decimal): string {
  return formatMoney(value, 'USD');
}

export function formatNumber(value: number | string | Decimal, decimals = 2): string {
  let dec: Decimal;
  try {
    dec = new Decimal(value);
  } catch {
    return '0';
  }
  if (!dec.isFinite()) return '—';
  const rawNum = dec.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toNumber();
  const num = Object.is(rawNum, -0) || Math.abs(rawNum) < 1e-9 ? 0 : rawNum;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

/**
 * Converts between currencies using an explicit rate snapshot.
 * Never silently assumes 1:1 if a rate is missing.
 */
export function convertCurrency(
  amount: number | string,
  fromCode: string,
  toCode: string,
  snapshot: ExchangeRateSnapshot | null,
  customRate?: number | null
): CurrencyConversionResult {
  const from = fromCode.toUpperCase();
  const to = toCode.toUpperCase();
  const decAmount = new Decimal(amount);

  if (from === to) {
    return {
      sourceAmount: decAmount.toString(),
      sourceCurrency: from,
      targetCurrency: to,
      convertedAmount: decAmount.toDecimalPlaces(getCurrency(to).decimals, Decimal.ROUND_HALF_UP).toString(),
      appliedRate: '1',
      source: 'Identity (Same Currency)',
      asOfDate: new Date().toISOString().slice(0, 10),
    };
  }

  if (customRate !== undefined && customRate !== null && Number.isFinite(customRate) && customRate > 0) {
    const rate = new Decimal(customRate);
    const converted = decAmount.mul(rate).toDecimalPlaces(getCurrency(to).decimals, Decimal.ROUND_HALF_UP);
    return {
      sourceAmount: decAmount.toString(),
      sourceCurrency: from,
      targetCurrency: to,
      convertedAmount: converted.toString(),
      appliedRate: rate.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toString(),
      source: 'User-Specified Contract / Spot Rate',
      asOfDate: new Date().toISOString().slice(0, 10),
    };
  }

  if (!snapshot || !snapshot.rates) {
    return {
      sourceAmount: decAmount.toString(),
      sourceCurrency: from,
      targetCurrency: to,
      convertedAmount: null,
      appliedRate: null,
      source: 'Unavailable',
      asOfDate: 'N/A',
      warning: `Live exchange rate unavailable for ${from}/${to}. CalcuAudit never assumes a 1:1 fallback rate. Refresh rates or enter a verified manual rate.`,
    };
  }

  const base = snapshot.base.toUpperCase();
  const fromRate = from === base ? new Decimal(1) : snapshot.rates[from] ? new Decimal(snapshot.rates[from]) : null;
  const toRate = to === base ? new Decimal(1) : snapshot.rates[to] ? new Decimal(snapshot.rates[to]) : null;

  if (!fromRate || !toRate || fromRate.lte(0) || toRate.lte(0)) {
    return {
      sourceAmount: decAmount.toString(),
      sourceCurrency: from,
      targetCurrency: to,
      convertedAmount: null,
      appliedRate: null,
      source: snapshot.source,
      asOfDate: snapshot.asOfDate,
      warning: `Exchange rate pair ${from}/${to} is not covered by ${snapshot.source}. Enter an explicit contract or central bank rate to convert.`,
    };
  }

  const crossRate = toRate.div(fromRate);
  const converted = decAmount.mul(crossRate).toDecimalPlaces(getCurrency(to).decimals, Decimal.ROUND_HALF_UP);

  return {
    sourceAmount: decAmount.toString(),
    sourceCurrency: from,
    targetCurrency: to,
    convertedAmount: converted.toString(),
    appliedRate: crossRate.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toString(),
    source: snapshot.source,
    asOfDate: snapshot.asOfDate,
    warning: snapshot.isStale
      ? snapshot.warning ?? `Rate snapshot from ${snapshot.asOfDate} may be stale. Verify against closing rates before posting journal entries.`
      : undefined,
  };
}
