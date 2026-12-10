import Decimal from 'decimal.js';

// ============================================================================
// CALCUAUDIT — PART 1: UNIVERSAL INGESTION, SIGN DETECTOR, CoA MAPPER & VALIDATOR
// Zero hardcoded client account numbers. Handles ANY CoA (4/5/6-digit, dotted,
// multilingual English/Spanish/French/German/Arabic), any scale (units/000s/M),
// any sign convention, multi-entity, comparatives, and scanned-PDF detection.
// ============================================================================

export type StatementLineId =
  // Current Assets
  | 'cash_equivalents'
  | 'restricted_cash_current'
  | 'trade_receivables'
  | 'allowance_credit_loss'
  | 'other_receivables'
  | 'inventory'
  | 'prepaids'
  | 'other_current_assets'
  // Non-Current Assets
  | 'restricted_cash_non_current'
  | 'ppe_cost'
  | 'accumulated_depreciation'
  | 'intangibles'
  | 'investments'
  | 'rou_assets'
  | 'deferred_tax_asset'
  | 'other_non_current_assets'
  // Current Liabilities
  | 'trade_payables'
  | 'accruals'
  | 'contract_liabilities'
  | 'current_tax_liability'
  | 'current_borrowings'
  | 'lease_liabilities_current'
  | 'other_current_liabilities'
  // Non-Current Liabilities
  | 'non_current_borrowings'
  | 'lease_liabilities_non_current'
  | 'provisions'
  | 'deferred_tax_liability'
  | 'other_non_current_liabilities'
  // Equity
  | 'share_capital'
  | 'reserves'
  | 'retained_earnings'
  // Income Statement
  | 'revenue'
  | 'cogs'
  | 'opex'
  | 'depreciation_amortization'
  | 'finance_income'
  | 'finance_cost'
  | 'fx_net'
  | 'income_tax'
  | 'oci'
  | 'unmapped';

export interface StatementLineMeta {
  id: StatementLineId;
  label: string;
  section: 'Current Assets' | 'Non-Current Assets' | 'Current Liabilities' | 'Non-Current Liabilities' | 'Equity' | 'Income Statement' | 'Unmapped';
  naturalSide: 'debit' | 'credit';
  isContra?: boolean;
}

export const STATEMENT_LINE_CATALOG: StatementLineMeta[] = [
  { id: 'cash_equivalents', label: 'Cash & Cash Equivalents', section: 'Current Assets', naturalSide: 'debit' },
  { id: 'restricted_cash_current', label: 'Restricted Cash (Current)', section: 'Current Assets', naturalSide: 'debit' },
  { id: 'trade_receivables', label: 'Trade Receivables (Gross)', section: 'Current Assets', naturalSide: 'debit' },
  { id: 'allowance_credit_loss', label: 'Allowance for Credit Losses', section: 'Current Assets', naturalSide: 'credit', isContra: true },
  { id: 'other_receivables', label: 'Other Receivables', section: 'Current Assets', naturalSide: 'debit' },
  { id: 'inventory', label: 'Inventory', section: 'Current Assets', naturalSide: 'debit' },
  { id: 'prepaids', label: 'Prepayments & Prepaids', section: 'Current Assets', naturalSide: 'debit' },
  { id: 'other_current_assets', label: 'Other Current Assets', section: 'Current Assets', naturalSide: 'debit' },
  { id: 'restricted_cash_non_current', label: 'Restricted Cash (Non-Current)', section: 'Non-Current Assets', naturalSide: 'debit' },
  { id: 'ppe_cost', label: 'Property, Plant & Equipment (Cost)', section: 'Non-Current Assets', naturalSide: 'debit' },
  { id: 'accumulated_depreciation', label: 'Accumulated Depreciation & Amortization', section: 'Non-Current Assets', naturalSide: 'credit', isContra: true },
  { id: 'intangibles', label: 'Intangible Assets & Capitalized Dev', section: 'Non-Current Assets', naturalSide: 'debit' },
  { id: 'investments', label: 'Long-Term Investments', section: 'Non-Current Assets', naturalSide: 'debit' },
  { id: 'rou_assets', label: 'Right-of-Use Assets', section: 'Non-Current Assets', naturalSide: 'debit' },
  { id: 'deferred_tax_asset', label: 'Deferred Tax Assets', section: 'Non-Current Assets', naturalSide: 'debit' },
  { id: 'other_non_current_assets', label: 'Other Non-Current Assets', section: 'Non-Current Assets', naturalSide: 'debit' },
  { id: 'trade_payables', label: 'Trade Payables', section: 'Current Liabilities', naturalSide: 'credit' },
  { id: 'accruals', label: 'Accrued Liabilities', section: 'Current Liabilities', naturalSide: 'credit' },
  { id: 'contract_liabilities', label: 'Contract Liabilities / Deferred Revenue', section: 'Current Liabilities', naturalSide: 'credit' },
  { id: 'current_tax_liability', label: 'Current Tax Payable', section: 'Current Liabilities', naturalSide: 'credit' },
  { id: 'current_borrowings', label: 'Current Borrowings / Short-Term Debt', section: 'Current Liabilities', naturalSide: 'credit' },
  { id: 'lease_liabilities_current', label: 'Lease Liabilities (Current)', section: 'Current Liabilities', naturalSide: 'credit' },
  { id: 'other_current_liabilities', label: 'Other Current Liabilities', section: 'Current Liabilities', naturalSide: 'credit' },
  { id: 'non_current_borrowings', label: 'Non-Current Borrowings / Long-Term Debt', section: 'Non-Current Liabilities', naturalSide: 'credit' },
  { id: 'lease_liabilities_non_current', label: 'Lease Liabilities (Non-Current)', section: 'Non-Current Liabilities', naturalSide: 'credit' },
  { id: 'provisions', label: 'Provisions (Non-Current)', section: 'Non-Current Liabilities', naturalSide: 'credit' },
  { id: 'deferred_tax_liability', label: 'Deferred Tax Liabilities', section: 'Non-Current Liabilities', naturalSide: 'credit' },
  { id: 'other_non_current_liabilities', label: 'Other Non-Current Liabilities', section: 'Non-Current Liabilities', naturalSide: 'credit' },
  { id: 'share_capital', label: 'Share Capital', section: 'Equity', naturalSide: 'credit' },
  { id: 'reserves', label: 'Reserves & Additional Paid-in Capital', section: 'Equity', naturalSide: 'credit' },
  { id: 'retained_earnings', label: 'Retained Earnings (Opening)', section: 'Equity', naturalSide: 'credit' },
  { id: 'revenue', label: 'Revenue / Turnover', section: 'Income Statement', naturalSide: 'credit' },
  { id: 'cogs', label: 'Cost of Sales / COGS', section: 'Income Statement', naturalSide: 'debit' },
  { id: 'opex', label: 'Operating Expenses (SG&A)', section: 'Income Statement', naturalSide: 'debit' },
  { id: 'depreciation_amortization', label: 'Depreciation & Amortization Expense', section: 'Income Statement', naturalSide: 'debit' },
  { id: 'finance_income', label: 'Finance / Interest Income', section: 'Income Statement', naturalSide: 'credit' },
  { id: 'finance_cost', label: 'Finance Cost / Interest Expense', section: 'Income Statement', naturalSide: 'debit' },
  { id: 'fx_net', label: 'Foreign Exchange Loss / (Gain) & Other Finance', section: 'Income Statement', naturalSide: 'debit' },
  { id: 'income_tax', label: 'Income Tax Expense', section: 'Income Statement', naturalSide: 'debit' },
  { id: 'oci', label: 'Other Comprehensive Income (OCI)', section: 'Income Statement', naturalSide: 'credit' },
  { id: 'unmapped', label: 'Unmapped (Requires Assignment)', section: 'Unmapped', naturalSide: 'debit' },
];

export function getStatementLineMeta(id: StatementLineId): StatementLineMeta {
  return STATEMENT_LINE_CATALOG.find((s) => s.id === id) ?? STATEMENT_LINE_CATALOG[STATEMENT_LINE_CATALOG.length - 1];
}

export type SignConvention =
  | 'separate_dr_cr'
  | 'debit_positive'
  | 'credit_positive';

export type ScaleUnit = 'units' | 'thousands' | 'millions';

export function getScaleMultiplier(scale: ScaleUnit): number {
  if (scale === 'thousands') return 1000;
  if (scale === 'millions') return 1000000;
  return 1;
}

export interface DetectedColumnMapping {
  accountCodeCol?: string;
  accountNameCol?: string;
  debitCol?: string;
  creditCol?: string;
  signedBalanceCol?: string;
  priorBalanceCol?: string;
  periodCol?: string;
  entityCol?: string;
  currencyCol?: string;
  costCentreCol?: string;
  layoutFingerprint: string;
}

export interface RawTrialBalanceRecord {
  rowNumber?: number;
  accountCode: string;
  accountName: string;
  debit?: number | string | null;
  credit?: number | string | null;
  signedBalance?: number | string | null;
  priorBalance?: number | string | null;
  period?: string;
  entity?: string;
  currency?: string;
  costCentre?: string;
}

export interface MappedTrialBalanceAccount {
  accountCode: string;
  accountName: string;
  statementLine: StatementLineId;
  mappingSource: 'user_template' | 'keyword' | 'code_range' | 'manual' | 'unmapped';
  mappingConfidence: number; // 0..100
  debit: number; // Scaled to base units
  credit: number; // Scaled to base units
  priorNetDebit?: number | null; // Optional prior period net (Dr - Cr) in base units
  entity?: string;
  period?: string;
  currency?: string;
  costCentre?: string;
  linkedLoanId?: string;
}

export interface UserMappingTemplateRule {
  accountCodeExact?: string;
  accountCodePrefix?: string;
  nameKeyword?: string;
  statementLine: StatementLineId;
}

/**
 * Sanitizes text extracted from uploaded files (Part 7 security rule: prevent XSS / control chars).
 */
export function sanitizeUploadedText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses formatted numbers including parentheses negatives "(1,250.50)", trailing minus "1,250-",
 * European comma decimals when unambiguously formatted, and currency prefixes.
 */
export function parseFlexibleNumeric(raw: unknown): { value: number | null; isParenthesesNegative: boolean; invalid: boolean } {
  if (raw === null || raw === undefined || raw === '') {
    return { value: 0, isParenthesesNegative: false, invalid: false };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { value: null, isParenthesesNegative: false, invalid: true };
    return { value: Object.is(raw, -0) ? 0 : raw, isParenthesesNegative: false, invalid: false };
  }

  let s = String(raw).trim();
  if (s === '' || s === '-' || s === '—' || s === '–') {
    return { value: 0, isParenthesesNegative: false, invalid: false };
  }

  let negative = false;
  let isParen = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    isParen = true;
    s = s.slice(1, -1).trim();
  }
  if (s.startsWith('-') || s.startsWith('−')) {
    negative = !negative;
    s = s.slice(1).trim();
  } else if (s.endsWith('-') || s.endsWith('−')) {
    negative = !negative;
    s = s.slice(0, -1).trim();
  }

  // Strip currency codes/symbols and spaces
  s = s.replace(/[$€£¥₹CHFUSDEURGBPCADAUD\s]/gi, '');
  // Handle European format like 1.250,50 -> 1250.50
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    s = s.replace(/,/g, '');
  }

  if (!/^\d+(\.\d+)?$/.test(s)) {
    return { value: null, isParenthesesNegative: isParen, invalid: true };
  }

  const parsed = Number(s);
  if (!Number.isFinite(parsed)) {
    return { value: null, isParenthesesNegative: isParen, invalid: true };
  }
  const signed = negative ? -parsed : parsed;
  return { value: Object.is(signed, -0) ? 0 : signed, isParenthesesNegative: isParen, invalid: false };
}

/**
 * Part 1.1: Scanned PDF detector — detects PDFs lacking selectable text layer and NEVER guesses numbers.
 */
export function detectPdfTextLayer(extractedText: string, pageCount = 1): {
  isScannedOrImageOnly: boolean;
  status: 'TEXT_BASED' | 'OCR_NEEDED';
  message: string;
} {
  const cleaned = (extractedText || '').replace(/\s+/g, ' ').trim();
  const charsPerPage = cleaned.length / Math.max(1, pageCount);
  if (cleaned.length < 40 || charsPerPage < 25) {
    return {
      isScannedOrImageOnly: true,
      status: 'OCR_NEEDED',
      message:
        'OCR needed: this PDF appears to be scanned or image-only with no extractable text layer. CalcuAudit will never guess or fabricate numbers from unreadable scans. Please run OCR or upload CSV/XLSX/JSON.',
    };
  }
  return {
    isScannedOrImageOnly: false,
    status: 'TEXT_BASED',
    message: 'Text-based PDF layer detected.',
  };
}

/**
 * Part 1.2: Auto-detects column mapping from headers and recalls remembered user layouts.
 */
export function detectColumnMapping(headers: string[]): DetectedColumnMapping {
  const cleanHeaders = headers.map((h) => sanitizeUploadedText(h));
  const fingerprint = cleanHeaders.map((h) => h.toLowerCase()).join('|');

  if (typeof window !== 'undefined') {
    try {
      const remembered = window.localStorage.getItem(`ca_mapping_${fingerprint}`);
      if (remembered) {
        return { ...(JSON.parse(remembered) as DetectedColumnMapping), layoutFingerprint: fingerprint };
      }
    } catch {
      // ignore storage errors
    }
  }

  const find = (re: RegExp) => cleanHeaders.find((h) => re.test(h));
  return {
    accountCodeCol: find(/^(code|acct|account\s*(code|no|num|#)|gl\s*code|c[oó]digo|compte|konto)/i),
    accountNameCol: find(/(account\s*name|description|title|cuenta|nombre|libell[eé]|bezeichnung|الحساب)/i),
    debitCol: find(/^(debit|dr\b|debe|d[eé]bit|soll|مدين)/i),
    creditCol: find(/^(credit|cr\b|haber|cr[eé]dit|haben|دائن)/i),
    signedBalanceCol: find(/(balance|net|amount|saldo|solde|betrag|الرصيد)/i),
    priorBalanceCol: find(/(prior|comparative|opening|prev|anterior|vorjahr)/i),
    periodCol: find(/(period|fiscal|year|fy|per[ií]odo|exercice)/i),
    entityCol: find(/(entity|company|subsidiary|entidad|soci[eé]t[eé]|gesellschaft)/i),
    currencyCol: find(/(currency|ccy|curr|moneda|devise|w[aä]hrung)/i),
    costCentreCol: find(/(cost\s*cent|dept|department|centro|kostenstelle)/i),
    layoutFingerprint: fingerprint,
  };
}

export function rememberColumnMapping(mapping: DetectedColumnMapping): void {
  if (typeof window === 'undefined' || !mapping.layoutFingerprint) return;
  try {
    window.localStorage.setItem(`ca_mapping_${mapping.layoutFingerprint}`, JSON.stringify(mapping));
  } catch {
    // ignore storage errors
  }
}

/**
 * Parses CSV or TSV text into header + row objects safely (handles quoted commas).
 */
export function parseDelimitedTable(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const delimiter = lines[0].includes('\t') ? '\t' : lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]).map((h) => sanitizeUploadedText(h));
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitLine(lines[i]);
    if (vals.every((v) => v === '')) continue;
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rec[h] = vals[idx] ?? '';
    });
    rows.push(rec);
  }
  return { headers, rows };
}

/**
 * Part 1.3: Sign-Convention Auto-Detector.
 * Detects separate_dr_cr vs debit_positive vs credit_positive.
 * If unbalanced under detected convention, tests alternatives and recommends the balancing convention!
 */
export function detectSignConvention(
  records: RawTrialBalanceRecord[],
  preferred?: SignConvention
): {
  detected: SignConvention;
  balancesUnderDetected: boolean;
  recommendedAlternative?: SignConvention;
  hasParenthesesNegatives: boolean;
  message: string;
} {
  let hasDrCr = false;
  let hasSigned = false;
  let hasParenNeg = false;

  for (const r of records) {
    if ((r.debit !== undefined && r.debit !== null && r.debit !== '') || (r.credit !== undefined && r.credit !== null && r.credit !== '')) {
      hasDrCr = true;
    }
    if (r.signedBalance !== undefined && r.signedBalance !== null && r.signedBalance !== '') {
      hasSigned = true;
      if (parseFlexibleNumeric(r.signedBalance).isParenthesesNegative) hasParenNeg = true;
    }
  }

  const initial: SignConvention = preferred ?? (hasDrCr && !hasSigned ? 'separate_dr_cr' : 'debit_positive');

  const testBalance = (conv: SignConvention): Decimal => {
    let net = new Decimal(0);
    for (const r of records) {
      if (conv === 'separate_dr_cr') {
        const dr = parseFlexibleNumeric(r.debit).value ?? 0;
        const cr = parseFlexibleNumeric(r.credit).value ?? 0;
        net = net.plus(dr).minus(cr);
      } else {
        const bal = parseFlexibleNumeric(r.signedBalance).value ?? 0;
        net = conv === 'debit_positive' ? net.plus(bal) : net.minus(bal);
      }
    }
    return net.abs();
  };

  const diff = testBalance(initial);
  if (diff.lte(0.01)) {
    return {
      detected: initial,
      balancesUnderDetected: true,
      hasParenthesesNegatives: hasParenNeg,
      message: `Trial balance reconciles cleanly (variance 0.00) under ${initial.replace(/_/g, ' ')} sign convention${hasParenNeg ? ' (parentheses negatives parsed)' : ''}.`,
    };
  }

  // Test alternative conventions if unbalanced
  const candidates: SignConvention[] = ['separate_dr_cr', 'debit_positive', 'credit_positive'].filter(
    (c) => c !== initial
  ) as SignConvention[];
  for (const alt of candidates) {
    if (testBalance(alt).lte(0.01)) {
      return {
        detected: initial,
        balancesUnderDetected: false,
        recommendedAlternative: alt,
        hasParenthesesNegatives: hasParenNeg,
        message: `Trial balance has a variance of ${diff.toFixed(2)} under ${initial.replace(/_/g, ' ')}, but balances cleanly under ${alt.replace(/_/g, ' ')}. Confirm convention flip before continuing.`,
      };
    }
  }

  return {
    detected: initial,
    balancesUnderDetected: false,
    hasParenthesesNegatives: hasParenNeg,
    message: `Trial balance does not balance under any sign convention (variance ${diff.toFixed(2)}). Inspect source entries.`,
  };
}

// Multilingual keyword mapping tables (English, Spanish, French, German, Arabic) — Part 1.4
// Ordered strictly from MOST SPECIFIC (contra, expense, cost-of-sales, interest, tax) to general
// so composite titles like "Cost of Sales — Inventory", "Interest Expense — Senior Term Loan",
// or "Deferred Revenue" ALWAYS map to the exact right canonical statement line.
const KEYWORD_RULES: { line: StatementLineId; pattern: RegExp; confidence: number }[] = [
  // 1. Income Statement specific lines that often mention BS words (Inventory, Loan, PPE, Sales, Tax)
  { line: 'cogs', pattern: /(cost\s*of\s*(sales|goods|revenue|services)|\bcogs\b|direct\s*(cost|material|labor)|fleet\s*fuel|cold[- ]?storage\s*utilit|costo\s*de\s*ventas|coste\s*de\s*ventas|co[uû]t\s*des\s*ventes|materialaufwand|تكلفة\s*المبيعات)/i, confidence: 96 },
  { line: 'depreciation_amortization', pattern: /(depreciation\s*expense|amorti[sz]ation\s*expense|\bd&a\b|gasto\s*por\s*depreciaci[oó]n|dotations\s*aux\s*amortissements|^abschreibungen|مصروف\s*الإهلاك)/i, confidence: 96 },
  { line: 'finance_income', pattern: /(interest\s*income|finance\s*income|ingresos\s*financieros|produits\s*financiers|zinsertr[aä]ge)/i, confidence: 95 },
  { line: 'fx_net', pattern: /(\bfx\b|foreign\s*exchange|currency\s*(loss|gain)|other\s*finance\s*cost|diferencias\s*de\s*cambio|perte\s*de\s*change|w[aä]hrungsdifferenzen)/i, confidence: 95 },
  { line: 'finance_cost', pattern: /(interest\s*expense|finance\s*cost|borrowing\s*cost|gastos\s*financieros|intereses\s*pr[eé]stamos|charges\s*d'int[eé]r[eê]ts|zinsaufwand|تكلفة\s*التمويل)/i, confidence: 96 },
  { line: 'income_tax', pattern: /(income\s*tax\s*expense|corporate\s*tax|corporation\s*tax|tax\s*expense|impuesto\s*sobre\s*beneficios|impuesto\s*a\s*la\s*renta|imp[oô]t\s*sur\s*les\s*b[eé]n[eé]fices|ertragsteuern|ضريبة\s*الدخل)/i, confidence: 96 },
  { line: 'oci', pattern: /(other\s*comprehensive\s*income|\boci\b|revaluation\s*surplus\s*oci)/i, confidence: 92 },
  // Explicit P&L credit loss / bad debt expense MUST run before BS allowance contra
  { line: 'opex', pattern: /(bad\s*debt.*expense|credit\s*loss.*expense|ecl.*expense|impairment\s*expense)/i, confidence: 95 },

  // 2. Contra & Restricted Cash lines (MUST run before parent asset/cash lines)
  { line: 'restricted_cash_non_current', pattern: /(non[- ]?current\s+restricted\s+cash|restricted\s+cash.*non[- ]?current|escrow\s+collateral|efectivo\s+restringido\s+no\s+corriente|tr[eé]sorerie\s+affect[eé]e\s+non\s+courante|gesperrte\s+mittel\s+langfristig|نقد\s+مقيد\s+غير\s+متداول)/i, confidence: 96 },
  { line: 'restricted_cash_current', pattern: /(restricted\s+cash|efectivo\s+restringido|tr[eé]sorerie\s+affect[eé]e|gesperrte\s+mittel|نقد\s+مقيد)/i, confidence: 92 },
  { line: 'allowance_credit_loss', pattern: /(allowance\s*for\s*(expected\s*credit|ecl|cecl|credit|doubtful|bad)|provision\s*for\s*bad|deterioro\s*de\s*clientes|provisi[oó]n\s*incobrables|d[eé]pr[eé]ciation\s*clients|wertberichtigung\s*forderungen|مخصص\s*الديون)/i, confidence: 96 },
  { line: 'accumulated_depreciation', pattern: /(accumulated\s*(depreciat|amorti[sz])|depreciaci[oó]n\s*acumulada|amortizaci[oó]n\s*acumulada|amortissements\s*cumul[eé]s|kumulierte\s*abschreibungen|مجمع\s*الإهلاك)/i, confidence: 96 },

  // 3. Deferred / Contract Liabilities & Tax Balances (MUST run before Revenue & Cash)
  { line: 'contract_liabilities', pattern: /(deferred\s*revenue|unearned\s*revenue|contract\s*liabilit|ingresos\s*diferidos|produits\s*constat[eé]s\s*d'avance|erhaltene\s*anzahlungen|إيرادات\s*مؤجلة)/i, confidence: 95 },
  { line: 'deferred_tax_asset', pattern: /(deferred\s*tax\s*asset|activo\s*por\s*impuesto\s*diferido|imp[oô]t\s*diff[eé]r[eé]\s*actif|aktive\s*latente\s*steuern)/i, confidence: 95 },
  { line: 'deferred_tax_liability', pattern: /(deferred\s*tax\s*liab|deferred\s*tax\s*&|pasivo\s*por\s*impuesto\s*diferido|imp[oô]t\s*diff[eé]r[eé]\s*passif|passive\s*latente\s*steuern)/i, confidence: 95 },
  { line: 'current_tax_liability', pattern: /(current\s*tax\s*payable|income\s*tax\s*payable|impuesto.*por\s*pagar|imp[oô]ts\s*[aà]\s*payer|steuerr[uü]ckstellungen)/i, confidence: 92 },

  // 4. Equity & Borrowings (run ahead of inventory '\bstock\b' and PPE 'equipment' so 'Common Stock' and 'Equipment Term Loan' map accurately)
  { line: 'share_capital', pattern: /(share\s*capital|common\s*stock|issued\s*capital|ordinary\s*shares|capital\s*social|gezeichnetes\s*kapital|رأس\s*المال)/i, confidence: 96 },
  { line: 'reserves', pattern: /(share\s*premium|paid[- ]?in\s*capital|capital\s*reserve|statutory\s*reserve|reservas|r[eé]serves|kapitalr[uü]cklage|الاحتياطيات)/i, confidence: 92 },
  { line: 'retained_earnings', pattern: /(retained\s*earning|accumulated\s*(profit|deficit|loss)|resultados\s*acumulados|report\s*[aà]\s*nouveau|gewinnvortrag|الأرباح\s*المبقاة)/i, confidence: 96 },
  { line: 'current_borrowings', pattern: /(short[- ]?term\s*(?:bank\s*)?(debt|loan|borrow)|current\s*portion\s*of.*debt|overdraft|revolving\s*credit|pr[eé]stamos\s*a\s*corto\s*plazo|emprunts\s*courants|kurzfristige\s*bankverbindlichkeiten)/i, confidence: 94 },
  { line: 'non_current_borrowings', pattern: /(long[- ]?term\s*(?:bank\s*)?(debt|loan|borrow)|senior\s*term\s*loan|term\s*loan|debt\s*facility|facility\s*[a-z]|bonds\s*payable|mortgage|pr[eé]stamos\s*a\s*largo\s*plazo|deuda\s*a\s*largo\s*plazo|emprunts\s*non\s*courants|langfristige\s*darlehen|قروض\s*طويلة\s*الأجل)/i, confidence: 94 },

  // 5. Explicit Operating Expense titles (run ahead of revenue '\bsales\b' so 'Operating Expenses — Engineering & Sales' maps to opex)
  { line: 'opex', pattern: /(operating\s*(?:exp|(?:&|and)\s*admin)|administrative\s*exp|admin\s*(&|and)\s*operating|salar|wage|payroll|\badmin\b|selling|marketing|\brent\b|repair|maintenance|research|gastos\s*operativos|gastos\s*generales|sueldos|charges\s*d'exploitation|betriebsaufwand|مصروفات\s*تشغيلية)/i, confidence: 92 },

  // 6. Current Assets
  { line: 'cash_equivalents', pattern: /(\bcash\b|bank\s*(account|balance|checking|operating)|petty\s*cash|efectivo|caja\s*y\s*bancos|disponibilidades|tr[eé]sorerie|banque|kasse|liquide\s*mittel|النقد|البنك)/i, confidence: 94 },
  { line: 'trade_receivables', pattern: /(trade\s*receiv|accounts\s*receiv|trade\s*debtors|unbilled\s*receiv|clientes|cuentas\s*por\s*cobrar|cr[eé]ances\s*clients|forderungen\s*aus\s*lieferungen|الذمم\s*المدينة)/i, confidence: 93 },
  { line: 'other_receivables', pattern: /(other\s*receiv|vat\s*receiv|otros\s*deudores|autres\s*cr[eé]ances|sonstige\s*forderungen)/i, confidence: 86 },
  { line: 'inventory', pattern: /(inventor|merchandise|\bstock\b|raw\s*material|work\s*in\s*progress|finished\s*goods|existencias|inventarios|mercader[ií]as|stocks\b|vorr[aä]te|المخزون)/i, confidence: 93 },
  { line: 'prepaids', pattern: /(prepaid|prepayment|gastos\s*pagados\s*por\s*anticipado|charges\s*constat[eé]es\s*d'avance|rechnungsabgrenzung|مصروفات\s*مدفوعة\s*مقدماً)/i, confidence: 90 },
  { line: 'other_current_assets', pattern: /(other\s*current\s*asset|otros\s*activos\s*corrientes|autres\s*actifs\s*courants)/i, confidence: 85 },

  // 7. Non-Current Assets
  { line: 'rou_assets', pattern: /(right[- ]?of[- ]?use|\brou\b\s*asset|activo\s*por\s*derecho\s*de\s*uso|droit\s*d'utilisation|nutzungsrecht)/i, confidence: 94 },
  { line: 'ppe_cost', pattern: /(property.*plant|plant.*equipment|\bppe\b|machinery|vehicles|buildings|freehold|leasehold|equipment|propiedades.*planta|inmovilizado\s*material|immobilisations\s*corporelles|sachanlagen|الممتلكات\s*والآلات)/i, confidence: 92 },
  { line: 'intangibles', pattern: /(intangible|goodwill|software|patent|capitali[sz]ed\s*(dev|r&d)|activos\s*intangibles|desarrollo\s*capitalizado|immobilisations\s*incorporelles|immaterielle|الأصول\s*غير\s*الملموسة)/i, confidence: 92 },
  { line: 'investments', pattern: /(long[- ]?term\s*invest|equity\s*invest|inversiones\s*financieras|participations|finanzanlagen)/i, confidence: 86 },

  // 8. Remaining Liabilities
  { line: 'lease_liabilities_current', pattern: /(current\s*lease\s*liab|lease\s*liab.*current|pasivo\s*por\s*arrendamiento\s*corriente)/i, confidence: 93 },
  { line: 'lease_liabilities_non_current', pattern: /(lease\s*liab|pasivo\s*por\s*arrendamiento|dettes\s*de\s*location|leasingverbindlichkeiten)/i, confidence: 90 },
  { line: 'trade_payables', pattern: /(trade\s*payable|accounts\s*payable|trade\s*creditors|suppliers|proveedores|cuentas\s*por\s*pagar|fournisseurs|verbindlichkeiten\s*aus\s*lieferungen|الذمم\s*الدائنة)/i, confidence: 94 },
  { line: 'accruals', pattern: /(accrued|accrual|payroll\s*liab|gastos\s*acumulados|acreedores\s*varios|charges\s*[aà]\s*payer|r[uü]ckstellungen\s*kurzfristig|مصروفات\s*مستحقة)/i, confidence: 90 },
  { line: 'provisions', pattern: /(provision|warranty\s*liab|decommissioning|provisiones\s*a\s*largo\s*plazo|r[uü]ckstellungen)/i, confidence: 86 },
  { line: 'other_current_liabilities', pattern: /(other\s*current\s*liab|otros\s*pasivos\s*corrientes|autres\s*passifs\s*courants)/i, confidence: 84 },
  { line: 'other_non_current_liabilities', pattern: /(other\s*non[- ]?current\s*liab|otros\s*pasivos\s*no\s*corrientes)/i, confidence: 84 },

  // 9. Revenue (last so Cost of Sales, Deferred Revenue, and Sales Expense never collide)
  { line: 'revenue', pattern: /(\brevenue\b|\bsales\b|turnover|subscription\s*income|fee\s*income|service\s*income|ingresos\s*por\s*ventas|ventas\b|chiffre\s*d'affaires|umsatzerl[oö]se|الإيرادات)/i, confidence: 94 },
];

/**
 * Fallback generic numeric scheme mapper (works across 4-digit, 5-digit, 6-digit, and dotted CoA codes
 * by inspecting the normalized leading digit class — NEVER hardcoded to a single company's codes).
 */
function inferFromGenericCodeScheme(accountCode: string): { line: StatementLineId; confidence: number } | null {
  const digits = accountCode.replace(/[^0-9]/g, '').replace(/^0+/, '');
  if (digits.length < 3) return null;
  const firstDigit = digits[0];
  const firstTwo = Number(digits.slice(0, 2));

  if (firstDigit === '1') {
    if (firstTwo >= 15) return { line: 'other_non_current_assets', confidence: 55 };
    return { line: 'other_current_assets', confidence: 55 };
  }
  if (firstDigit === '2') {
    if (firstTwo >= 25) return { line: 'other_non_current_liabilities', confidence: 55 };
    return { line: 'other_current_liabilities', confidence: 55 };
  }
  if (firstDigit === '3') return { line: 'reserves', confidence: 58 };
  if (firstDigit === '4') return { line: 'revenue', confidence: 62 };
  if (firstDigit === '5') return { line: 'cogs', confidence: 60 };
  if (firstDigit === '6') return { line: 'opex', confidence: 60 };
  if (firstDigit === '7') return { line: 'finance_cost', confidence: 55 };
  if (firstDigit === '8') return { line: 'income_tax', confidence: 55 };
  return null;
}

/**
 * Part 1.4: 4-tier Chart-of-Accounts Mapping Engine.
 */
export function mapSingleAccount(
  accountCode: string,
  accountName: string,
  userTemplates: UserMappingTemplateRule[] = [],
  manualOverrides: Record<string, StatementLineId> = {}
): { statementLine: StatementLineId; mappingSource: MappedTrialBalanceAccount['mappingSource']; confidence: number } {
  const code = sanitizeUploadedText(accountCode);
  const name = sanitizeUploadedText(accountName);

  // Tier 0: Explicit manual override by account code
  if (manualOverrides[code]) {
    return { statementLine: manualOverrides[code], mappingSource: 'manual', confidence: 100 };
  }

  // Tier 1 (a): User mapping template
  for (const rule of userTemplates) {
    if (rule.accountCodeExact && rule.accountCodeExact.trim() === code) {
      return { statementLine: rule.statementLine, mappingSource: 'user_template', confidence: 100 };
    }
    if (rule.accountCodePrefix && code.startsWith(rule.accountCodePrefix.trim())) {
      return { statementLine: rule.statementLine, mappingSource: 'user_template', confidence: 98 };
    }
    if (rule.nameKeyword && name.toLowerCase().includes(rule.nameKeyword.toLowerCase())) {
      return { statementLine: rule.statementLine, mappingSource: 'user_template', confidence: 97 };
    }
  }

  // Tier 2 (b): Multi-language keyword table
  for (const kw of KEYWORD_RULES) {
    if (kw.pattern.test(name)) {
      return { statementLine: kw.line, mappingSource: 'keyword', confidence: kw.confidence };
    }
  }

  // Tier 3 (c): Generic scheme range fallback (only if digits match)
  const schemeGuess = inferFromGenericCodeScheme(code);
  if (schemeGuess) {
    return { statementLine: schemeGuess.line, mappingSource: 'code_range', confidence: schemeGuess.confidence };
  }

  // Tier 4 (d): Unmapped queue
  return { statementLine: 'unmapped', mappingSource: 'unmapped', confidence: 0 };
}

export interface ValidationIssue {
  id: string;
  severity: 'error' | 'warning';
  code:
    | 'TB_UNBALANCED'
    | 'DUPLICATE_ACCOUNT_CODE'
    | 'NON_NUMERIC_CELL'
    | 'BLANK_ACCOUNT_NAME'
    | 'ABNORMAL_BALANCE'
    | 'UNMAPPED_ACCOUNTS'
    | 'MULTI_CURRENCY_NO_FX'
    | 'EMPTY_TB';
  message: string;
  affectedAccounts?: string[];
}

export interface IngestedTrialBalanceResult {
  accounts: MappedTrialBalanceAccount[];
  unmappedAccounts: MappedTrialBalanceAccount[];
  signConvention: SignConvention;
  signDetectionMessage: string;
  recommendedSignConvention?: SignConvention;
  scale: ScaleUnit;
  entitiesDetected: string[];
  currenciesDetected: string[];
  hasComparativePriorPeriod: boolean;
  totalDebits: number;
  totalCredits: number;
  tbDifference: number;
  tbBalanced: boolean;
  issues: ValidationIssue[];
  canProceedToFinalRatios: boolean;
}

/**
 * Full Part 1 Ingestion + Mapping + Validation pipeline.
 */
export function ingestAndValidateTrialBalance(params: {
  records: RawTrialBalanceRecord[];
  signConvention?: SignConvention;
  scale?: ScaleUnit;
  baseCurrency?: string;
  fxRatesToBase?: Record<string, number>; // e.g. { EUR: 1.08, GBP: 1.27 }
  userTemplates?: UserMappingTemplateRule[];
  manualOverrides?: Record<string, StatementLineId>;
  acceptDocumentedDefaultForUnmapped?: boolean;
  filterEntity?: string;
}): IngestedTrialBalanceResult {
  const scale = params.scale ?? 'units';
  const multiplier = new Decimal(getScaleMultiplier(scale));
  const issues: ValidationIssue[] = [];

  if (!params.records || params.records.length === 0) {
    return {
      accounts: [],
      unmappedAccounts: [],
      signConvention: params.signConvention ?? 'separate_dr_cr',
      signDetectionMessage: 'No trial balance rows provided.',
      scale,
      entitiesDetected: [],
      currenciesDetected: [],
      hasComparativePriorPeriod: false,
      totalDebits: 0,
      totalCredits: 0,
      tbDifference: 0,
      tbBalanced: false,
      issues: [{ id: 'empty-tb', severity: 'error', code: 'EMPTY_TB', message: 'Upload or enter at least one Trial Balance account before running analysis.' }],
      canProceedToFinalRatios: false,
    };
  }

  const filteredRecords = params.filterEntity
    ? params.records.filter((r) => sanitizeUploadedText(r.entity) === params.filterEntity)
    : params.records;

  const signCheck = detectSignConvention(filteredRecords, params.signConvention);
  const conv = signCheck.detected;

  const seenCodes = new Map<string, number>();
  const duplicateCodes: string[] = [];
  const blankNames: string[] = [];
  const nonNumericAccounts: string[] = [];
  const abnormalAccounts: string[] = [];
  const entitiesSet = new Set<string>();
  const currenciesSet = new Set<string>();
  let hasComparative = false;

  const accounts: MappedTrialBalanceAccount[] = [];
  let totalDr = new Decimal(0);
  let totalCr = new Decimal(0);

  filteredRecords.forEach((raw, idx) => {
    const code = sanitizeUploadedText(raw.accountCode) || `ROW-${idx + 1}`;
    const name = sanitizeUploadedText(raw.accountName);
    if (!name) blankNames.push(code);

    const dupKey = `${sanitizeUploadedText(raw.entity)}::${code}`;
    seenCodes.set(dupKey, (seenCodes.get(dupKey) || 0) + 1);
    if (seenCodes.get(dupKey) === 2) duplicateCodes.push(code);

    const ent = sanitizeUploadedText(raw.entity);
    if (ent) entitiesSet.add(ent);
    const ccy = sanitizeUploadedText(raw.currency).toUpperCase();
    if (ccy) currenciesSet.add(ccy);

    // FX conversion if multi-currency
    let fxFactor = new Decimal(1);
    if (ccy && params.baseCurrency && ccy !== params.baseCurrency.toUpperCase()) {
      const rate = params.fxRatesToBase?.[ccy];
      if (rate && rate > 0) {
        fxFactor = new Decimal(rate);
      }
    }

    let drDec = new Decimal(0);
    let crDec = new Decimal(0);

    if (conv === 'separate_dr_cr') {
      const drParsed = parseFlexibleNumeric(raw.debit);
      const crParsed = parseFlexibleNumeric(raw.credit);
      if (drParsed.invalid || crParsed.invalid) nonNumericAccounts.push(code);
      const drVal = drParsed.value ?? 0;
      const crVal = crParsed.value ?? 0;
      const net = new Decimal(drVal).minus(crVal).mul(multiplier).mul(fxFactor);
      if (net.gte(0)) drDec = net;
      else crDec = net.abs();
    } else {
      const balParsed = parseFlexibleNumeric(raw.signedBalance);
      if (balParsed.invalid) nonNumericAccounts.push(code);
      const val = balParsed.value ?? 0;
      const signedDr = (conv === 'debit_positive' ? new Decimal(val) : new Decimal(val).negated())
        .mul(multiplier)
        .mul(fxFactor);
      if (signedDr.gte(0)) drDec = signedDr;
      else crDec = signedDr.abs();
    }

    let priorNetDebit: number | null = null;
    if (raw.priorBalance !== undefined && raw.priorBalance !== null && raw.priorBalance !== '') {
      const priorParsed = parseFlexibleNumeric(raw.priorBalance);
      if (!priorParsed.invalid && priorParsed.value !== null) {
        hasComparative = true;
        const pDec = (conv === 'credit_positive' ? new Decimal(priorParsed.value).negated() : new Decimal(priorParsed.value))
          .mul(multiplier)
          .mul(fxFactor);
        priorNetDebit = pDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
      }
    }

    const mapped = mapSingleAccount(code, name, params.userTemplates, params.manualOverrides);
    const finalLine: StatementLineId =
      mapped.statementLine === 'unmapped' && params.acceptDocumentedDefaultForUnmapped
        ? drDec.gte(crDec)
          ? 'other_current_assets'
          : 'other_current_liabilities'
        : mapped.statementLine;

    const drNum = drDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
    const crNum = crDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
    totalDr = totalDr.plus(drNum);
    totalCr = totalCr.plus(crNum);

    // Abnormal balance detector (Part 1.6)
    const meta = getStatementLineMeta(finalLine);
    if (finalLine !== 'unmapped' && finalLine !== 'fx_net' && finalLine !== 'retained_earnings' && finalLine !== 'oci') {
      if (meta.naturalSide === 'debit' && crNum > 0 && drNum === 0) {
        abnormalAccounts.push(`${code} (${name || finalLine}: credit balance on debit-normal line)`);
      } else if (meta.naturalSide === 'credit' && drNum > 0 && crNum === 0 && finalLine !== 'income_tax') {
        abnormalAccounts.push(`${code} (${name || finalLine}: debit balance on credit-normal line)`);
      }
    }

    accounts.push({
      accountCode: code,
      accountName: name || `Account ${code}`,
      statementLine: finalLine,
      mappingSource: mapped.mappingSource,
      mappingConfidence: mapped.confidence,
      debit: drNum,
      credit: crNum,
      priorNetDebit,
      entity: ent || undefined,
      period: sanitizeUploadedText(raw.period) || undefined,
      currency: ccy || params.baseCurrency,
      costCentre: sanitizeUploadedText(raw.costCentre) || undefined,
    });
  });

  // Multi-currency check without FX rates (Part 1.7)
  if (currenciesSet.size > 1) {
    const base = (params.baseCurrency || Array.from(currenciesSet)[0]).toUpperCase();
    const missingFx = Array.from(currenciesSet).filter((c) => c !== base && !(params.fxRatesToBase && params.fxRatesToBase[c] > 0));
    if (missingFx.length > 0) {
      issues.push({
        id: 'multi-ccy-no-fx',
        severity: 'error',
        code: 'MULTI_CURRENCY_NO_FX',
        message: `Multi-currency Trial Balance detected (${Array.from(currenciesSet).join(', ')}). Provide exchange rates to ${base} for: ${missingFx.join(', ')}.`,
      });
    }
  }

  const diff = totalDr.minus(totalCr).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  const tbBalanced = Math.abs(diff) <= 0.01;
  if (!tbBalanced) {
    issues.push({
      id: 'tb-unbalanced',
      severity: 'error',
      code: 'TB_UNBALANCED',
      message: `Trial Balance is out of balance by ${Math.abs(diff).toLocaleString('en-US', { minimumFractionDigits: 2 })} (Debits ${totalDr.toFixed(2)} vs Credits ${totalCr.toFixed(2)}). ${signCheck.recommendedAlternative ? `Try flipping sign convention to ${signCheck.recommendedAlternative}.` : ''}`,
    });
  }
  if (duplicateCodes.length > 0) {
    issues.push({
      id: 'dup-codes',
      severity: 'warning',
      code: 'DUPLICATE_ACCOUNT_CODE',
      message: `Duplicate account code(s) detected: ${duplicateCodes.join(', ')}. Review consolidation or merge duplicates.`,
      affectedAccounts: duplicateCodes,
    });
  }
  if (nonNumericAccounts.length > 0) {
    issues.push({
      id: 'non-numeric',
      severity: 'error',
      code: 'NON_NUMERIC_CELL',
      message: `Non-numeric balance values found on account(s): ${nonNumericAccounts.join(', ')}.`,
      affectedAccounts: nonNumericAccounts,
    });
  }
  if (blankNames.length > 0) {
    issues.push({
      id: 'blank-names',
      severity: 'warning',
      code: 'BLANK_ACCOUNT_NAME',
      message: `Blank account description(s) on code(s): ${blankNames.join(', ')}.`,
      affectedAccounts: blankNames,
    });
  }
  if (abnormalAccounts.length > 0) {
    issues.push({
      id: 'abnormal-bal',
      severity: 'warning',
      code: 'ABNORMAL_BALANCE',
      message: `Abnormal balance side detected on ${abnormalAccounts.length} account(s): ${abnormalAccounts.slice(0, 3).join('; ')}.`,
      affectedAccounts: abnormalAccounts,
    });
  }

  const unmappedAccounts = accounts.filter((a) => a.statementLine === 'unmapped');
  if (unmappedAccounts.length > 0) {
    issues.push({
      id: 'unmapped-queue',
      severity: 'error',
      code: 'UNMAPPED_ACCOUNTS',
      message: `${unmappedAccounts.length} account(s) are in the Unmapped queue (${unmappedAccounts.map((a) => a.accountCode).join(', ')}). Map them or accept the documented default before generating final ratios.`,
      affectedAccounts: unmappedAccounts.map((a) => a.accountCode),
    });
  }

  const hasBlockingError = issues.some((i) => i.severity === 'error');

  return {
    accounts,
    unmappedAccounts,
    signConvention: conv,
    signDetectionMessage: signCheck.message,
    recommendedSignConvention: signCheck.recommendedAlternative,
    scale,
    entitiesDetected: Array.from(entitiesSet),
    currenciesDetected: Array.from(currenciesSet),
    hasComparativePriorPeriod: hasComparative,
    totalDebits: totalDr.toDecimalPlaces(2).toNumber(),
    totalCredits: totalCr.toDecimalPlaces(2).toNumber(),
    tbDifference: diff,
    tbBalanced,
    issues,
    canProceedToFinalRatios: !hasBlockingError,
  };
}
