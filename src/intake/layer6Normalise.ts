// ============================================================================
// LAYER 6 — UNIVERSAL NORMALISATION ENGINE
// Handles EVERY international number format, Arabic-Indic/Persian digits,
// Dr/Cr suffixes, currencies, scale words, TB-balance sign convention detection,
// subtotal exclusion + cross-checks, footnote stripping, metadata extraction,
// and section-heading routing regardless of numbering or order.
// ============================================================================

import Decimal from 'decimal.js';
import type {
  ColumnSemanticRole,
  DetectedEntityMetadata,
  DetectedLayoutKind,
  IntakeRow,
  IntakeScaleUnit,
  IntakeSignConvention,
  SheetContentKind,
  SubtotalCrossCheck,
  TbBalanceDiagnostic,
} from './types';

export interface ParsedUniversalNumber {
  value: number | null;
  isPercent: boolean;
  drCrHint: 'Dr' | 'Cr' | null;
  currencyHint: string | null;
  wasZeroPlaceholder: boolean;
}

const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٫': '.', '٬': ',', '−': '-', '–': '-', '—': '-',
};

export function normalizeUnicodeDigits(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    out += ARABIC_INDIC_MAP[ch] ?? ch;
  }
  // Replace non-breaking spaces and narrow no-break spaces with regular space
  return out.replace(/[\u00A0\u202F\u2007\u2009\u200B\uFEFF]/g, ' ');
}

const CURRENCY_TOKEN_REGEX =
  /\b(USD|EUR|GBP|CHF|CAD|AUD|NZD|JPY|CNY|RMB|INR|PKR|AED|SAR|QAR|KWD|BHD|OMR|EGP|ZAR|SGD|HKD|MYR|TRY|BRL|MXN|SEK|NOK|DKK|PLN|CZK|HUF|IDR|THB|VND|KRW|TWD|ILS|NGN|KES|BDT|LKR)\b|Rs\.?|US\$|C\$|A\$|S\$|HK\$|NZ\$|R\$|[$€£¥₹₺₩₽₪₫฿₱]/gi;

export function detectCurrencyToken(raw: string): string | null {
  const s = raw.toUpperCase();
  if (/US\$|\bUSD\b/.test(s)) return 'USD';
  if (/€|\bEUR\b/.test(s)) return 'EUR';
  if (/£|\bGBP\b/.test(s)) return 'GBP';
  if (/\bPKR\b|RS\.?\s*\d/i.test(raw)) return 'PKR';
  if (/₹|\bINR\b/.test(s)) return 'INR';
  if (/\bAED\b/.test(s)) return 'AED';
  if (/\bSAR\b/.test(s)) return 'SAR';
  if (/\bCHF\b/.test(s)) return 'CHF';
  if (/C\$|\bCAD\b/.test(s)) return 'CAD';
  if (/A\$|\bAUD\b/.test(s)) return 'AUD';
  if (/¥|\bJPY\b/.test(s)) return 'JPY';
  if (/\bCNY\b|\bRMB\b/.test(s)) return 'CNY';
  if (/\bSGD\b|S\$/.test(s)) return 'SGD';
  if (/\bZAR\b/.test(s)) return 'ZAR';
  if (/\$/.test(raw)) return 'USD';
  return null;
}

/**
 * Parse ANY international financial number format deterministically:
 * - Parentheses (1,234.56) and trailing minus 1,234.56- as negative
 * - Leading minus -1,234.56
 * - "Dr" / "Cr" suffixes (returns signed value + drCrHint)
 * - Currency symbols & ISO codes ($, EUR, GBP, PKR, Rs., AED, SAR, etc.)
 * - Thousands separators: 1,234.56 | 1.234,56 | 1 234,56 | 1'234.56 | Indian 12,34,567.89
 * - Percent signs (flagged isPercent: true)
 * - Arabic-Indic and Persian digits
 * - Non-breaking spaces
 * - "-" or "nil" meaning 0
 */
export function parseUniversalNumber(rawInput: unknown): ParsedUniversalNumber {
  const empty: ParsedUniversalNumber = {
    value: null,
    isPercent: false,
    drCrHint: null,
    currencyHint: null,
    wasZeroPlaceholder: false,
  };

  if (typeof rawInput === 'number') {
    return Number.isFinite(rawInput)
      ? { ...empty, value: rawInput }
      : empty;
  }
  if (rawInput === null || rawInput === undefined) return empty;

  const normalized = normalizeUnicodeDigits(String(rawInput)).trim();
  if (!normalized) return empty;

  // Dash or "nil" meaning zero
  if (/^[-]+$/.test(normalized) || /^(nil|none|zero)$/i.test(normalized)) {
    return { ...empty, value: 0, wasZeroPlaceholder: true };
  }
  if (/^(n\/a|na|n\/m|nm|#n\/a|#ref!|#value!|#div\/0!)$/i.test(normalized)) {
    return empty;
  }

  const currencyHint = detectCurrencyToken(normalized);
  const isPercent = normalized.includes('%');

  let work = normalized;

  // Detect Dr / Cr suffix or prefix
  let drCrHint: 'Dr' | 'Cr' | null = null;
  if (/\b(CR|CREDIT)\b\.?$/i.test(work) || /^\s*(CR|CREDIT)\b\.?/i.test(work)) {
    drCrHint = 'Cr';
    work = work.replace(/\b(CR|CREDIT)\b\.?/gi, '').trim();
  } else if (/\b(DR|DEBIT)\b\.?$/i.test(work) || /^\s*(DR|DEBIT)\b\.?/i.test(work)) {
    drCrHint = 'Dr';
    work = work.replace(/\b(DR|DEBIT)\b\.?/gi, '').trim();
  }

  // Strip currency tokens and percent sign
  work = work.replace(CURRENCY_TOKEN_REGEX, '').replace(/%/g, '').trim();

  // Detect negative via parentheses, leading minus, or trailing minus
  let negative = false;
  if (work.startsWith('(') && work.endsWith(')')) {
    negative = true;
    work = work.slice(1, -1).trim();
  }
  if (work.startsWith('-')) {
    negative = true;
    work = work.slice(1).trim();
  } else if (work.startsWith('+')) {
    work = work.slice(1).trim();
  }
  if (work.endsWith('-')) {
    negative = true;
    work = work.slice(0, -1).trim();
  }

  // If Cr suffix was explicit without already being negative, treat Cr as negative for signed interpretation
  if (drCrHint === 'Cr' && !negative) {
    negative = true;
  }

  // Must contain at least one digit and no stray letters
  if (!/\d/.test(work) || /[A-Za-z]/.test(work)) {
    return empty;
  }

  // Remove Swiss apostrophes and internal spaces used as thousands separators
  // e.g. "1'234'567.89", "1’234’567.89", "1 234 567,89"
  work = work.replace(/['’`\s]/g, '');

  // Now resolve comma vs dot thousands/decimal ambiguity:
  const hasComma = work.includes(',');
  const hasDot = work.includes('.');

  let canonical = work;
  if (hasComma && hasDot) {
    // Whichever appears LAST is the decimal separator
    const lastComma = work.lastIndexOf(',');
    const lastDot = work.lastIndexOf('.');
    if (lastComma > lastDot) {
      // European: 1.234.567,89 -> remove dots, replace last comma with dot
      canonical = work.replace(/\./g, '').replace(',', '.');
    } else {
      // US/UK/Indian: 1,234,567.89 or 12,34,567.89 -> remove commas
      canonical = work.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    const parts = work.split(',');
    if (parts.length === 2) {
      const decLen = parts[1].length;
      // Single comma with 1 or 2 digits after it (e.g. 1234,56 or 12,5) -> decimal comma
      // Single comma with 3 digits after it (e.g. 1,234) -> thousands separator
      if (decLen === 1 || decLen === 2) {
        canonical = `${parts[0]}.${parts[1]}`;
      } else if (decLen === 3 && parts[0].length >= 1 && parts[0].length <= 3) {
        canonical = parts.join('');
      } else {
        // Ambiguous (>3 digits after comma or >3 before): likely European decimal or malformed thousands
        canonical = decLen === 3 ? parts.join('') : `${parts[0]}.${parts[1]}`;
      }
    } else {
      // Multiple commas: either standard thousands (1,234,567) or Indian grouping (12,34,567)
      // Verify all trailing groups are 2 or 3 digits
      const validGrouping = parts.slice(1).every((g, idx) =>
        idx === parts.length - 2 ? g.length === 3 : g.length === 2 || g.length === 3
      );
      if (!validGrouping) return empty;
      canonical = parts.join('');
    }
  } else if (hasDot && !hasComma) {
    const parts = work.split('.');
    if (parts.length > 2) {
      // Multiple dots: European thousands separator (e.g. 1.234.567)
      const validGroups = parts.slice(1).every((g) => g.length === 3);
      if (!validGroups) return empty;
      canonical = parts.join('');
    }
  }

  if (!/^\d+(\.\d+)?$/.test(canonical)) {
    return empty;
  }

  const dec = new Decimal(canonical);
  const signed = negative && !dec.isZero() ? dec.negated() : dec;
  const num = signed.toNumber();
  if (!Number.isFinite(num)) return empty;

  return {
    value: Object.is(num, -0) ? 0 : num,
    isPercent,
    drCrHint,
    currencyHint,
    wasZeroPlaceholder: false,
  };
}

/**
 * Detect scale multiplier words in headers/title blocks ("in thousands", "USD '000", "in millions").
 */
export function detectScaleFromText(text: string): {
  scale: IntakeScaleUnit;
  evidence?: string;
} {
  const sample = text.slice(0, 6000);
  const millionsMatch = sample.match(
    /(?:in\s+millions|\(\s*(?:USD|EUR|GBP|CHF|CAD|AUD|PKR|AED|SAR|INR|\$|€|£)?\s*(?:millions?|'000,000|000,000|mn|m)\s*\)|(?:USD|EUR|GBP|\$|€|£)\s*millions)/i
  );
  if (millionsMatch) {
    return { scale: 'millions', evidence: millionsMatch[0].trim() };
  }
  const thousandsMatch = sample.match(
    /(?:in\s+thousands|\(\s*(?:USD|EUR|GBP|CHF|CAD|AUD|PKR|AED|SAR|INR|\$|€|£)?\s*(?:thousands?|'000|000s?|k)\s*\)|(?:USD|EUR|GBP|PKR|AED|SAR|\$|€|£)\s*'000|figures\s+in\s+000)/i
  );
  if (thousandsMatch) {
    return { scale: 'thousands', evidence: thousandsMatch[0].trim() };
  }
  return { scale: 'units' };
}

/**
 * Strip footnote markers like "(Note 12)", "[4]", "*", "†", superscripts from account labels.
 */
export function stripFootnoteMarkers(label: string): {
  cleanLabel: string;
  markers: string[];
} {
  const markers: string[] = [];
  let work = label.trim();

  const patterns: RegExp[] = [
    /\(\s*Note\s+[0-9A-Za-z.-]+\s*\)/gi,
    /\[\s*(?:Note\s+)?\d+\s*\]/gi,
    /[\u00B9\u00B2\u00B3\u2070-\u2079]+/g,
    /\s+[*†‡§]+$/g,
  ];

  for (const re of patterns) {
    const found = work.match(re);
    if (found) {
      markers.push(...found.map((m) => m.trim()));
      work = work.replace(re, ' ');
    }
  }

  return {
    cleanLabel: work.replace(/\s+/g, ' ').trim(),
    markers,
  };
}

/**
 * Detect whether a row represents a Subtotal / Total / Summary line that MUST
 * be excluded from GL account lines to prevent double counting, while kept
 * separately for subtotal cross-checks.
 */
const SUBTOTAL_LABEL_PATTERNS: RegExp[] = [
  /^(?:sub-?total|total|grand\s+total|net\s+total)\b/i,
  /\btotal\s+(?:current|non-?current|fixed|operating|other)?\s*(?:assets|liabilities|equity|revenue|income|expenses|costs|debits|credits|trial\s+balance)\b/i,
  /^(?:gross\s+profit|gross\s+margin|operating\s+profit|operating\s+income|ebit|ebitda|profit\s+before\s+tax|income\s+before\s+tax|loss\s+before\s+tax|net\s+profit|net\s+income|net\s+loss|profit\s+for\s+the\s+(?:year|period)|total\s+comprehensive\s+income)\b/i,
  /^(?:net\s+assets|net\s+current\s+assets|working\s+capital|shareholders['’]?\s+equity\s+total|total\s+liabilities\s+and\s+equity)\b/i,
  /^(?:summe|gesamt|zwischensumme|jahresüberschuss|ergebnis\s+vor\s+steuern)\b/i, // DE
  /^(?:sous-?total|total\s+général|résultat\s+net|résultat\s+d['’]exploitation|total\s+actif|total\s+passif)\b/i, // FR
  /^(?:subtotal|total\s+activo|total\s+pasivo|total\s+patrimonio|resultado\s+neto|beneficio\s+neto)\b/i, // ES
  /^(?:الإجمالي|المجموع|صافي\s+الربح|مجمل\s+الربح)/, // AR
];

export function isSubtotalOrTotalRow(label: string, code = ''): boolean {
  const clean = stripFootnoteMarkers(label).cleanLabel;
  if (!clean) return false;
  // Genuine GL account rows with a numeric account code and non-"Total" start are NOT subtotals
  // unless the entire label is literally "Total ..."
  if (SUBTOTAL_LABEL_PATTERNS.some((re) => re.test(clean))) {
    if (code && /^\d{3,8}$/.test(code.trim()) && !/^(?:total|sub-?total|grand\s+total)\b/i.test(clean)) {
      return false;
    }
    return true;
  }
  if (/^check\s*(?:sum|total|variance)?$/i.test(clean) || /^difference$/i.test(clean)) {
    return true;
  }
  return false;
}

/**
 * Recognize data-pack sections by heading regardless of numbering or ordering.
 */
export function classifySectionHeading(heading: string): SheetContentKind {
  const h = heading.toLowerCase().trim();
  if (!h) return 'other';
  if (/trial\s*balance|balance\s+de\s+comprobaci[oó]n|summen-?\s*und\s*saldenliste|balance\s+g[eé]n[eé]rale|ميزان\s+المراجعة|\btb\b/.test(h)) {
    return 'trial_balance';
  }
  if (/adjusting\s+(?:journal\s+)?entr|audit\s+adjustment|\baje\b|summary\s+of\s+(?:unadjusted|audit)\s+difference|\bsud\b/.test(h)) {
    return 'aje_schedule';
  }
  if (/journal\s+entr|isa\s*240|general\s+ledger\s+detail|\bje\s+(?:list|testing|log)\b/.test(h)) {
    return 'je_list';
  }
  if (/bank\s+recon|cash\s+recon|restricted\s+cash|deposits?\s+in\s+transit|outstanding\s+che(?:ck|que)/.test(h)) {
    return 'bank_reconciliation';
  }
  if (/\becl\b|\bcecl\b|expected\s+credit\s+loss|receivables?\s+aging|provision\s+matrix|ifrs\s*9/.test(h)) {
    return 'ecl_schedule';
  }
  if (/unrecorded\s+liabilit|subsequent\s+disbursement|search\s+for\s+unrecorded|cut-?off\s+payables/.test(h)) {
    return 'unrecorded_liabilities';
  }
  if (/covenant|debt\s+agreement|loan\s+facility|borrowing\s+terms|ias\s*1\.74/.test(h)) {
    return 'covenants';
  }
  if (/materiality|isa\s*320|performance\s+materiality|clearly\s+trivial/.test(h)) {
    return 'materiality';
  }
  if (/client\s+profile|engagement\s+(?:overview|metadata|profile|info)|entity\s+profile/.test(h)) {
    return 'client_profile';
  }
  if (/income\s+statement|profit\s+(?:&|and)\s+loss|\bp\s*&\s*l\b|statement\s+of\s+(?:comprehensive\s+)?income|gewinn-?\s*und\s*verlust|compte\s+de\s+r[eé]sultat|estado\s+de\s+resultados/.test(h)) {
    return 'income_statement';
  }
  if (/balance\s+sheet|statement\s+of\s+financial\s+position|bilanz|bilan|balance\s+general/.test(h)) {
    return 'balance_sheet';
  }
  return 'other';
}

/**
 * Infer column semantic roles from header labels & sample row values.
 */
export function inferColumnRoles(
  headers: string[],
  sampleRows: Record<string, string | number | null>[]
): Record<string, ColumnSemanticRole> {
  const mapping: Record<string, ColumnSemanticRole> = {};
  const assigned = new Set<ColumnSemanticRole>();

  const claim = (header: string, role: ColumnSemanticRole, allowMultiple = false) => {
    if (!allowMultiple && assigned.has(role)) return false;
    mapping[header] = role;
    assigned.add(role);
    return true;
  };

  const balanceCandidates: string[] = [];

  for (const h of headers) {
    const hl = h.toLowerCase().trim();
    if (/^(?:acct|account|gl|ledger|nominal)?\s*(?:code|no\.?|num|number|id|konto|compte|cuenta)$|^code$|رقم\s+الحساب/i.test(hl)) {
      claim(h, 'account_code');
    } else if (/^(?:account|acct|ledger|line\s*item|description|particulars|name|title|bezeichnung|libell[eé]|descripci[oó]n)|الحساب|البيان|البند/i.test(hl)) {
      claim(h, 'account_name');
    } else if ((/\b(?:debit|dr\.?|soll|d[eé]bit|debe)\b/i.test(hl) || /مدين/.test(hl)) && !/credit|cr\b|haben|haber|دائن/i.test(hl)) {
      claim(h, 'debit');
    } else if ((/\b(?:credit|cr\.?|haben|cr[eé]dit|haber)\b/i.test(hl) || /دائن/.test(hl)) && !/debit|dr\b|soll|debe|مدين/i.test(hl)) {
      claim(h, 'credit');
    } else if (/\b(?:prior|comparative|prev|previous|py|opening|last\s*year|202\d\s*prior)\b/i.test(hl) || /السابق|المقارن/.test(hl)) {
      claim(h, 'prior_balance');
    } else if (/\b(?:fs\s*map|category|classification|group|section|statement\s*line|type)\b/i.test(hl)) {
      claim(h, 'fs_mapping');
    } else if (/\b(?:note|notes|ref|footnote)\b/i.test(hl) || /إيضاح|ملاحظ/.test(hl)) {
      claim(h, 'notes');
    } else if (/\b(?:date|posting\s*date|period)\b/i.test(hl) || /التاريخ/.test(hl)) {
      claim(h, 'date');
    } else if (/\b(?:balance|amount|closing|unadj(?:usted)?|current|ending|net|saldo|solde|betrag|montant|importe|fy\s*20\d\d|20\d\d)\b/i.test(hl) || /الرصيد|المبلغ|القيمة/.test(hl)) {
      balanceCandidates.push(h);
    } else {
      mapping[h] = 'ignore';
    }
  }

  // Universally disambiguate comparative vs current period across multiple balance/year columns
  // (e.g., "FY2024 Audited" left + "FY2025 Unadj. Closing Balance" right -> FY2025 is signed_balance, FY2024 is prior_balance).
  if (balanceCandidates.length > 0) {
    const extractYear = (label: string): number | null => {
      const m = label.match(/(?:fy\s*)?(20\d{2})\b/i);
      return m ? Number(m[1]) : null;
    };
    const scoreCurrentBalance = (label: string, idx: number): number => {
      const lower = label.toLowerCase();
      let score = 0;
      const yr = extractYear(lower);
      if (yr !== null) score += (yr - 2000) * 10;
      if (/\b(?:unadj(?:usted)?|closing|current|ending|draft|ytd)\b/i.test(lower)) score += 40;
      if (/\b(?:audited|prior|comparative|prev|opening)\b/i.test(lower)) score -= 25;
      // Tie-breaker: preserve left-to-right priority when no year/current cues differentiate columns
      score -= idx * 0.01;
      return score;
    };

    const ranked = balanceCandidates
      .map((h, idx) => ({ h, score: scoreCurrentBalance(h, idx) }))
      .sort((a, b) => b.score - a.score);

    for (const item of ranked) {
      if (!assigned.has('signed_balance')) {
        claim(item.h, 'signed_balance');
      } else if (!assigned.has('prior_balance')) {
        claim(item.h, 'prior_balance');
      } else {
        mapping[item.h] = 'ignore';
      }
    }
  }

  // Fallback heuristics using sample cell types if key columns were unnamed (e.g. Column_1, Column_2)
  const numericRatio = (h: string) => {
    if (sampleRows.length === 0) return 0;
    let numCount = 0;
    let nonEmpty = 0;
    for (const r of sampleRows.slice(0, 30)) {
      const v = r[h];
      if (v === null || v === undefined || String(v).trim() === '') continue;
      nonEmpty++;
      if (typeof v === 'number' || parseUniversalNumber(v).value !== null) numCount++;
    }
    return nonEmpty > 0 ? numCount / nonEmpty : 0;
  };

  const codeLikeRatio = (h: string) => {
    if (sampleRows.length === 0) return 0;
    let hits = 0;
    let nonEmpty = 0;
    for (const r of sampleRows.slice(0, 30)) {
      const s = String(r[h] ?? '').trim();
      if (!s) continue;
      nonEmpty++;
      if (/^[A-Za-z0-9]{2,10}(?:[-.][A-Za-z0-9]{1,6})?$/.test(s) && /\d/.test(s) && !/[.,]\d{2}$/.test(s)) {
        hits++;
      }
    }
    return nonEmpty > 0 ? hits / nonEmpty : 0;
  };

  if (!assigned.has('account_code') && headers.length >= 3) {
    const cand = headers.find((h) => mapping[h] === 'ignore' && codeLikeRatio(h) >= 0.65);
    if (cand) claim(cand, 'account_code');
  }
  if (!assigned.has('account_name')) {
    const cand = headers.find((h) => mapping[h] === 'ignore' && numericRatio(h) < 0.35);
    if (cand) claim(cand, 'account_name');
  }
  if (!assigned.has('debit') && !assigned.has('credit') && !assigned.has('signed_balance')) {
    const numCols = headers.filter((h) => mapping[h] === 'ignore' && numericRatio(h) >= 0.5);
    if (numCols.length >= 2) {
      // Check if two numeric columns are mostly mutually exclusive (Debit/Credit) vs comparative years
      let bothPositiveCount = 0;
      let nonZeroCount = 0;
      for (const r of sampleRows.slice(0, 30)) {
        const a = Number(r[numCols[0]] ?? 0);
        const b = Number(r[numCols[1]] ?? 0);
        if (a !== 0 || b !== 0) {
          nonZeroCount++;
          if (a !== 0 && b !== 0) bothPositiveCount++;
        }
      }
      if (nonZeroCount > 0 && bothPositiveCount / nonZeroCount < 0.25) {
        claim(numCols[0], 'debit');
        claim(numCols[1], 'credit');
      } else {
        claim(numCols[0], 'signed_balance');
        claim(numCols[1], 'prior_balance');
      }
    } else if (numCols.length === 1) {
      claim(numCols[0], 'signed_balance');
    }
  }

  return mapping;
}

/**
 * Detect structural layout of a parsed sheet/table (Layouts a–f).
 */
export function detectTableLayout(
  headers: string[],
  columnMapping: Record<string, ColumnSemanticRole>,
  rows: IntakeRow[],
  subtotalRows: IntakeRow[],
  hasDottedLeaders = false
): DetectedLayoutKind {
  if (hasDottedLeaders) return 'dotted_leader_free_text';
  const roles = new Set(Object.values(columnMapping));
  const hasCode = roles.has('account_code');
  const hasDrCr = roles.has('debit') && roles.has('credit');
  const hasSigned = roles.has('signed_balance');
  const hasPrior = roles.has('prior_balance');
  const hasNotes = roles.has('notes');

  if (hasCode && hasDrCr) return 'code_name_dr_cr';
  if (hasPrior && (hasSigned || hasDrCr)) return 'multi_period_comparative';
  if (hasCode && hasSigned) return 'code_name_signed';
  if (!hasCode && (hasNotes || subtotalRows.length >= 2 || rows.some((r) => (r.indentLevel ?? 0) > 0))) {
    return 'financial_statement';
  }
  if (!hasCode && (hasSigned || hasDrCr)) return 'name_amount_only';
  if (headers.length === 2 && rows.length <= 20) return 'key_value_metadata';
  return 'generic_table';
}

/**
 * Auto-detect sign convention via the Trial Balance zero-sum test.
 */
export function detectSignConventionWithTbTest(
  rows: IntakeRow[],
  columnMapping: Record<string, ColumnSemanticRole>
): TbBalanceDiagnostic {
  const debitCol = Object.keys(columnMapping).find((k) => columnMapping[k] === 'debit');
  const creditCol = Object.keys(columnMapping).find((k) => columnMapping[k] === 'credit');
  const signedCol = Object.keys(columnMapping).find((k) => columnMapping[k] === 'signed_balance');
  const nameCol = Object.keys(columnMapping).find((k) => columnMapping[k] === 'account_name');

  const activeRows = rows.filter((r) => !r.isSubtotal);
  if (activeRows.length === 0) {
    return {
      tested: false,
      balanced: false,
      totalDebits: 0,
      totalCredits: 0,
      variance: 0,
      detectedSignConvention: 'unknown',
      explanation: 'No account lines available to run TB balance test.',
    };
  }

  if (debitCol && creditCol) {
    let sumDr = new Decimal(0);
    let sumCr = new Decimal(0);
    for (const r of activeRows) {
      const drVal = parseUniversalNumber(r.cells[debitCol]).value ?? 0;
      const crVal = parseUniversalNumber(r.cells[creditCol]).value ?? 0;
      sumDr = sumDr.plus(Math.abs(drVal));
      sumCr = sumCr.plus(Math.abs(crVal));
    }
    const variance = sumDr.minus(sumCr).toDecimalPlaces(2).toNumber();
    const balanced = Math.abs(variance) <= 0.05 && sumDr.gt(0);
    return {
      tested: true,
      balanced,
      totalDebits: sumDr.toDecimalPlaces(2).toNumber(),
      totalCredits: sumCr.toDecimalPlaces(2).toNumber(),
      variance,
      detectedSignConvention: 'separate_dr_cr',
      explanation: balanced
        ? `Separate Debit/Credit columns balanced (Σ Dr = Σ Cr = ${sumDr.toDecimalPlaces(2).toFixed(2)}).`
        : `Separate Debit/Credit columns have a variance of ${variance.toFixed(2)} (Σ Dr ${sumDr.toDecimalPlaces(2).toFixed(2)} vs Σ Cr ${sumCr.toDecimalPlaces(2).toFixed(2)}).`,
    };
  }

  if (signedCol) {
    let sumSigned = new Decimal(0);
    let sumPos = new Decimal(0);
    let sumNeg = new Decimal(0);
    let cashOrAssetSign = 0;
    let revenueOrLiabSign = 0;

    for (const r of activeRows) {
      const val = parseUniversalNumber(r.cells[signedCol]).value ?? 0;
      sumSigned = sumSigned.plus(val);
      if (val >= 0) sumPos = sumPos.plus(val);
      else sumNeg = sumNeg.plus(Math.abs(val));

      const label = nameCol ? String(r.cells[nameCol] ?? '').toLowerCase() : '';
      if (/\b(cash|bank|receivable|inventory|equipment|kasse|banque|efectivo|نقدية)\b/.test(label)) {
        cashOrAssetSign += Math.sign(val);
      }
      if (/\b(revenue|sales|payable|loan|share\s*capital|umsatz|ventes|ventas|إيرادات)\b/.test(label)) {
        revenueOrLiabSign += Math.sign(val);
      }
    }

    const variance = sumSigned.toDecimalPlaces(2).toNumber();
    const balanced = Math.abs(variance) <= 0.05 && sumPos.gt(0) && sumNeg.gt(0);

    let detectedSignConvention: IntakeSignConvention = 'debit_positive';
    if (cashOrAssetSign < 0 && revenueOrLiabSign > 0) {
      detectedSignConvention = 'credit_positive';
    } else if (cashOrAssetSign > 0 || revenueOrLiabSign < 0 || balanced) {
      detectedSignConvention = 'debit_positive';
    }

    return {
      tested: true,
      balanced,
      totalDebits: detectedSignConvention === 'debit_positive' ? sumPos.toDecimalPlaces(2).toNumber() : sumNeg.toDecimalPlaces(2).toNumber(),
      totalCredits: detectedSignConvention === 'debit_positive' ? sumNeg.toDecimalPlaces(2).toNumber() : sumPos.toDecimalPlaces(2).toNumber(),
      variance,
      detectedSignConvention,
      explanation: balanced
        ? `Single signed balance column balances to zero (${detectedSignConvention === 'credit_positive' ? 'Credit positive / Debit negative' : 'Debit positive / Credit negative'}).`
        : `Single signed balance column sum is ${variance.toFixed(2)} (${detectedSignConvention}). Review sign convention or confirm whether file is a P&L / partial statement.`,
    };
  }

  return {
    tested: false,
    balanced: false,
    totalDebits: 0,
    totalCredits: 0,
    variance: 0,
    detectedSignConvention: 'unknown',
    explanation: 'No numeric amount columns mapped yet.',
  };
}

/**
 * Cross-check excluded subtotal rows against computed running/total sums of account lines.
 */
export function buildSubtotalCrossChecks(
  accountRows: IntakeRow[],
  subtotalRows: IntakeRow[],
  columnMapping: Record<string, ColumnSemanticRole>
): SubtotalCrossCheck[] {
  const checks: SubtotalCrossCheck[] = [];
  const nameCol = Object.keys(columnMapping).find((k) => columnMapping[k] === 'account_name');
  const debitCol = Object.keys(columnMapping).find((k) => columnMapping[k] === 'debit');
  const creditCol = Object.keys(columnMapping).find((k) => columnMapping[k] === 'credit');
  const signedCol = Object.keys(columnMapping).find((k) => columnMapping[k] === 'signed_balance');

  for (const sub of subtotalRows) {
    const label = nameCol ? String(sub.cells[nameCol] ?? 'Subtotal') : 'Subtotal';
    const subRowNum = sub.sourceRef.rowNumber;

    // Collect preceding account rows up to this subtotal
    const priorRows = accountRows.filter((r) => r.sourceRef.rowNumber < subRowNum);
    if (priorRows.length === 0) continue;

    if (debitCol && creditCol && /total/i.test(label)) {
      const repDr = parseUniversalNumber(sub.cells[debitCol]).value;
      const repCr = parseUniversalNumber(sub.cells[creditCol]).value;
      if (repDr !== null && repDr !== 0) {
        const compDr = priorRows.reduce(
          (acc, r) => acc.plus(Math.abs(parseUniversalNumber(r.cells[debitCol]).value ?? 0)),
          new Decimal(0)
        ).toDecimalPlaces(2).toNumber();
        const variance = Number((repDr - compDr).toFixed(2));
        checks.push({
          label: `${label} (Debit)`,
          sourceRef: sub.sourceRef,
          reportedAmount: repDr,
          computedAmount: compDr,
          variance,
          matched: Math.abs(variance) <= 0.05,
        });
      }
      if (repCr !== null && repCr !== 0) {
        const compCr = priorRows.reduce(
          (acc, r) => acc.plus(Math.abs(parseUniversalNumber(r.cells[creditCol]).value ?? 0)),
          new Decimal(0)
        ).toDecimalPlaces(2).toNumber();
        const variance = Number((repCr - compCr).toFixed(2));
        checks.push({
          label: `${label} (Credit)`,
          sourceRef: sub.sourceRef,
          reportedAmount: repCr,
          computedAmount: compCr,
          variance,
          matched: Math.abs(variance) <= 0.05,
        });
      }
    } else if (signedCol) {
      const rep = parseUniversalNumber(sub.cells[signedCol]).value;
      if (rep === null) continue;
      // Compare against sum of all preceding rows since previous subtotal (or full table if Grand Total)
      const prevSubRowNum =
        /grand\s+total|total\s+(?:trial\s+balance|assets|liabilities|equity)/i.test(label)
          ? 0
          : Math.max(0, ...subtotalRows.filter((s) => s.sourceRef.rowNumber < subRowNum).map((s) => s.sourceRef.rowNumber));

      const sliceRows = priorRows.filter((r) => r.sourceRef.rowNumber > prevSubRowNum);
      if (sliceRows.length === 0) continue;

      const comp = sliceRows
        .reduce((acc, r) => acc.plus(parseUniversalNumber(r.cells[signedCol]).value ?? 0), new Decimal(0))
        .toDecimalPlaces(2)
        .toNumber();
      const variance = Number((rep - comp).toFixed(2));
      checks.push({
        label,
        sourceRef: sub.sourceRef,
        reportedAmount: rep,
        computedAmount: comp,
        variance,
        matched: Math.abs(variance) <= 0.05,
      });
    }
  }

  return checks;
}

/**
 * Extract entity name, currency, period end date, accounting framework, and scale
 * from preamble title blocks, key/value sections, and headers.
 */
export function extractMetadataFromLines(
  lines: string[],
  metadataKv: Record<string, string>,
  fallbackFileName: string
): DetectedEntityMetadata {
  const joined = `${Object.entries(metadataKv).map(([k, v]) => `${k}: ${v}`).join('\n')}\n${lines.slice(0, 60).join('\n')}`;

  // 1. Entity name from KV or top company-like line
  let entityName = '';
  for (const [k, v] of Object.entries(metadataKv)) {
    if (/(?:legal\s*entity|entity\s*name|client\s*name|company\s*name|^entity$|client|company)/i.test(k.trim()) && v.trim().length >= 2) {
      entityName = v.trim();
      break;
    }
  }
  if (!entityName) {
    const corpLine = lines
      .slice(0, 15)
      .map((l) => l.trim().replace(/^(?:entity|client|company)\s*(?:name)?\s*[:=-]\s*/i, ''))
      .find(
        (l) =>
          l.length >= 4 &&
          l.length <= 90 &&
          /\b(?:Inc\.?|Ltd\.?|LLC|LLP|plc|GmbH|AG|AB|NV|N\.V\.|AS|Oy|B\.V\.|S\.A\.|S\.A\.S\.|Pty|Corp\.?|Corporation|Company|Holdings|Group|Partners)\b/i.test(l) &&
          !/trial\s+balance|income\s+statement|balance\s+sheet/i.test(l)
      );
    if (corpLine) entityName = corpLine.replace(/^(?:client|entity|company)\s*[:|-]\s*/i, '').trim();
  }
  if (!entityName) {
    entityName = fallbackFileName
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\b(?:trial\s*balance|tb|fy\d{2,4}|draft|final|audit\s*pack)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim() || 'Uploaded Entity';
  }

  // 2. Currency
  let currency = '';
  for (const [k, v] of Object.entries(metadataKv)) {
    if (/currency/i.test(k)) {
      currency = detectCurrencyToken(v) || v.trim().slice(0, 3).toUpperCase();
      break;
    }
  }
  if (!currency) {
    currency = detectCurrencyToken(joined) || 'USD';
  }

  // 3. Period End Date (ISO YYYY-MM-DD preferred)
  let periodEnd = '';
  for (const [k, v] of Object.entries(metadataKv)) {
    if (/(?:period\s*end|reporting\s*date|as\s*at|year\s*ended|fiscal\s*year)/i.test(k)) {
      const parsedDate = parseFlexibleDateToIso(v);
      if (parsedDate) {
        periodEnd = parsedDate;
        break;
      }
    }
  }
  if (!periodEnd) {
    const dateLine = lines
      .slice(0, 40)
      .find((l) => /(?:as\s+at|as\s+of|year\s+ended|period\s+ended|ended|31\s+dec|30\s+jun|31\s+mar|30\s+sep|20\d\d-\d\d-\d\d)/i.test(l));
    if (dateLine) {
      periodEnd = parseFlexibleDateToIso(dateLine) || '';
    }
  }
  if (!periodEnd) {
    const fyMatch = joined.match(/\bFY\s*(20\d\d)\b/i);
    if (fyMatch) periodEnd = `${fyMatch[1]}-12-31`;
  }

  // 4. Framework
  let framework = 'IFRS + ISA';
  if (/us\s*gaap|asc\s*\d{3}|pcaob/i.test(joined)) framework = 'US GAAP + PCAOB';
  else if (/frs\s*102|uk\s*gaap|isa\s*\(uk\)/i.test(joined)) framework = 'UK FRS 102 + ISA (UK)';
  else if (/\bhgb\b|handelsgesetzbuch|idw/i.test(joined)) framework = 'German HGB + IDW';
  else if (/\bpcg\b|plan\s+comptable/i.test(joined)) framework = 'French PCG + NEP';
  else if (/ifrs\s+for\s+smes/i.test(joined)) framework = 'IFRS for SMEs';

  // 5. Scale
  const { scale, evidence } = detectScaleFromText(joined);

  return {
    entityName,
    currency,
    periodEnd: periodEnd || `${new Date().getFullYear()}-12-31`,
    framework,
    scale,
    scaleEvidence: evidence,
  };
}

const MONTH_MAP: Record<string, string> = {
  jan: '01', january: '01', feb: '02', february: '02', mar: '03', march: '03',
  apr: '04', april: '04', may: '05', jun: '06', june: '06', jul: '07', july: '07',
  aug: '08', august: '08', sep: '09', sept: '09', september: '09',
  oct: '10', october: '10', nov: '11', november: '11', dec: '12', december: '12',
};

export function parseFlexibleDateToIso(text: string): string | null {
  const iso = text.match(/\b(20\d\d)-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  if (iso) return iso[0];

  const dmyText = text.match(/\b(0?[1-9]|[12]\d|3[01])\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*(20\d\d)\b/i);
  if (dmyText) {
    const dd = dmyText[1].padStart(2, '0');
    const mm = MONTH_MAP[dmyText[2].toLowerCase()];
    return `${dmyText[3]}-${mm}-${dd}`;
  }

  const mdyText = text.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(0?[1-9]|[12]\d|3[01])\s*,?\s*(20\d\d)\b/i);
  if (mdyText) {
    const dd = mdyText[2].padStart(2, '0');
    const mm = MONTH_MAP[mdyText[1].toLowerCase()];
    return `${mdyText[3]}-${mm}-${dd}`;
  }

  const slash = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d)\b/);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    const year = slash[3];
    if (a >= 1 && a <= 12 && b > 12 && b <= 31) {
      // Unambiguously US MM/DD/YYYY
      return `${year}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
    }
    if (a >= 1 && a <= 31 && b >= 1 && b <= 12) {
      // DD/MM/YYYY
      return `${year}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`;
    }
  }

  return null;
}

/**
 * Convert Excel serial date number (1900 date system) to ISO YYYY-MM-DD.
 */
export function excelSerialToIsoDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return null;
  // Excel leap-year bug: serial 60 is fake 1900-02-29
  const adjusted = serial > 59 ? serial - 1 : serial;
  const epoch = Date.UTC(1899, 11, 31);
  const dt = new Date(epoch + Math.round(adjusted) * 86_400_000);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
}

/**
 * Mark duplicate account lines (identical code + name + numeric signature) without silently deleting them.
 */
export function flagDuplicateRows(rows: IntakeRow[]): number {
  const seen = new Set<string>();
  let dupCount = 0;
  for (const row of rows) {
    if (row.isSubtotal) continue;
    const key = Object.entries(row.cells)
      .map(([k, v]) => `${k}=${String(v ?? '').trim().toLowerCase()}`)
      .join('|');
    if (seen.has(key)) {
      row.isDuplicate = true;
      dupCount++;
    } else {
      seen.add(key);
    }
  }
  return dupCount;
}
