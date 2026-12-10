import Decimal from 'decimal.js';
import {
  analyzeIAS16FixedAssets,
  analyzeIAS2Inventory,
  analyzePayables,
  applyAuditAdjustmentsToTrialBalance,
  calculateIFRS9ReceivablesECL,
  calculateISA320Materiality,
  compileFinancialStatements,
  reconcileBankAndLedger,
  runISA240JournalTests,
  validateTrialBalance,
  type AuditAdjustmentLine,
  type AuditClient,
  type AuditEngagement,
  type AuditFinding,
  type BankTx,
  type BridgeIntegrityCheck,
  type CompiledFinancialStatements,
  type CovenantBreachNote,
  type FixedAssetItem,
  type FsCategory,
  type InventoryItem,
  type JournalEntry,
  type MaterialityInput,
  type PayableInvoice,
  type PopulationItem,
  type ReceivableInvoice,
  type TrialBalanceRow,
  type WorkingPaper,
} from './audit';
import {
  inferFsCategory,
  isTotalOrSummaryLabel,
  mapParsedFileToTrialBalance,
  parseNumericCell,
  PdfMultimodalExtractionError,
  type ParsedWorkspaceFile,
} from './fileParser';
import {
  buildFinancialDatasetFromTrialBalance,
  deriveBalanceSheetDeltasFromLines,
  runDualColumnAuditAnalysis,
  type DualColumnAuditAnalysis,
  type FinancialDatasetInput,
  type LoanCovenantInput,
  type StructuredAjeItem,
} from './financialAnalysis';
import { formatMoney } from './currency';
import type {
  StructuredAuditPdfExtraction,
  StructuredEclBucket,
  StructuredInventoryFixedAsset,
  StructuredUnrecordedLiability,
} from './structuredPdfSchema';

// ============================================================================
// STRICT FILE-TO-ENGAGEMENT AUDIT PACK PARSER (SINGLE SOURCE OF TRUTH)
// Parses PDF, Word (.docx/.doc), Excel (.xlsx/.xls), CSV, and TXT audit packs
// into a complete, strictly bound engagement without demo-data leakage.
// ============================================================================

export interface AuditPackExtractedCounts {
  trialBalanceRows: number;
  journals: number;
  bankItems: number;
  receivables: number;
  payables: number;
  inventoryItems: number;
  fixedAssets: number;
  covenantBreaches: number;
  findings: number;
  structuredAjes: number;
}

export interface IngestionHealthReport {
  sourceFileName: string;
  fileFormat: string;
  parsedAt: string;
  totalRowsParsed: number;
  trialBalanceRows: number;
  mappedAccountsCount: number;
  unmappedAccountsCount: number;
  unmappedAccountCodes: string[];
  totalDebits: number;
  totalCredits: number;
  debitCreditVariance: number;
  isBalanced: boolean;
  bridgeIntegrity: BridgeIntegrityCheck;
  domainCoverage: {
    domain: string;
    rowsParsed: number;
    status: 'Parsed' | 'Not Present';
  }[];
  missingOrAmbiguousFields: string[];
}

export interface ParsedAuditPack {
  sourceFileId: string;
  sourceFileName: string;
  parsedAt: string;
  parseConfidencePct: number;
  extractedCounts: AuditPackExtractedCounts;
  ingestionHealth: IngestionHealthReport;
  parsingNotes: string[];
  client: AuditClient;
  engagement: AuditEngagement;
  materiality: MaterialityInput;
  trialBalance: TrialBalanceRow[];
  journals: JournalEntry[];
  samplingPop: PopulationItem[];
  bankEndingBalance: number;
  ledgerEndingBalance: number;
  bankConfirmationRef?: string;
  bankTxs: BankTx[];
  ledgerTxs: BankTx[];
  restrictedCashAmount: number;
  restrictedCashNote: string;
  receivables: ReceivableInvoice[];
  bookedArAllowance: number;
  eclAgingMatrix: StructuredEclBucket[];
  payables: PayableInvoice[];
  unrecordedLiabilities: StructuredUnrecordedLiability[];
  inventory: InventoryItem[];
  inventoryShrinkageAmount: number;
  inventoryIdleWipAmount: number;
  inventoryNotes: string[];
  fixedAssets: FixedAssetItem[];
  prematureRdCapitalizationAmount: number;
  fixedAssetNotes: string[];
  inventoryFixedAssets: StructuredInventoryFixedAsset[];
  covenantBreaches: CovenantBreachNote[];
  covenantInputs: LoanCovenantInput;
  structuredAjes: StructuredAjeItem[];
  financialDataset: FinancialDatasetInput;
  dualColumnAnalysis: DualColumnAuditAnalysis;
  bookedDraftFs?: CompiledFinancialStatements;
  fullyAdjustedFs?: CompiledFinancialStatements;
  engagementRiskMeta?: {
    overallRisk: string;
    managementBonusTriggers: string;
    lenderName: string;
    specificMateriality: number;
    extractionEngine?: string;
  };
  workingPapers: WorkingPaper[];
  findings: AuditFinding[];
}

function cleanEntityFromFilename(fileName: string): string {
  const base = fileName
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b(audit|pack|trial|balance|tb|gl|subledger|fy\d{2,4}|20\d{2}|final|draft|v\d+)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (base.length >= 3) {
    return base
      .split(' ')
      .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
      .join(' ');
  }
  return 'Uploaded Audit Entity';
}

function normalizeDate(raw: string | null | undefined, fallback = '2026-12-31'): string {
  if (!raw) return fallback;
  const iso = raw.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const monthNames: Record<string, string> = {
    jan: '01', january: '01', feb: '02', february: '02', mar: '03', march: '03',
    apr: '04', april: '04', may: '05', jun: '06', june: '06', jul: '07', july: '07',
    aug: '08', august: '08', sep: '09', sept: '09', september: '09',
    oct: '10', october: '10', nov: '11', november: '11', dec: '12', december: '12',
  };
  const mdy = raw.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2}),?\s+(20\d{2})\b/i);
  if (mdy) {
    const mm = monthNames[mdy[1].toLowerCase()] ?? '12';
    return `${mdy[3]}-${mm}-${mdy[2].padStart(2, '0')}`;
  }
  const dmy = raw.match(/\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(20\d{2})\b/i);
  if (dmy) {
    const mm = monthNames[dmy[2].toLowerCase()] ?? '12';
    return `${dmy[3]}-${mm}-${dmy[1].padStart(2, '0')}`;
  }
  return fallback;
}

function detectCurrency(text: string): string {
  const explicit = text.match(/(?:reporting\s+)?currency\s*[:=-]\s*([A-Z]{3})\b/i);
  if (explicit) return explicit[1].toUpperCase();
  if (/\bEUR\b|€/.test(text)) return 'EUR';
  if (/\bGBP\b|£/.test(text)) return 'GBP';
  if (/\bCHF\b/.test(text)) return 'CHF';
  if (/\bCAD\b/.test(text)) return 'CAD';
  if (/\bAUD\b/.test(text)) return 'AUD';
  return 'USD';
}

function extractFirstAmountNear(text: string, regex: RegExp): number | null {
  const m = text.match(regex);
  if (!m) return null;
  for (let i = 1; i < m.length; i++) {
    if (m[i]) {
      const n = parseNumericCell(m[i]);
      if (n !== null) return Math.abs(n);
    }
  }
  return null;
}

function extractSectionText(rawText: string, headingPatterns: RegExp[]): string {
  const lines = rawText.split(/\r?\n/);
  let startIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const looksLikeHeading =
      /^#{1,4}\s+/.test(line) ||
      /^(?:section|part|schedule|appendix)\s+[0-9A-Z]{1,3}\s*[.):-]/i.test(line) ||
      /^[0-9A-Z]{1,2}[.):]\s+[A-Z]/i.test(line) ||
      /^===+/.test(line) ||
      (/^[A-Z0-9\s&/(),.:-]{5,80}$/.test(line) && !/\|/.test(line));
    if (looksLikeHeading && headingPatterns.some((p) => p.test(line))) {
      startIdx = i + 1;
      break;
    }
  }
  if (startIdx < 0) return '';

  const startedWithSection = /^(?:section|part|schedule|appendix)\s+/i.test(lines[startIdx - 1]?.trim() || '');
  const collected: string[] = [];
  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i].trim();
    const isSubHeadingOnly = startedWithSection && /^#{3,4}\s+/.test(line);
    if (
      collected.length > 0 &&
      !isSubHeadingOnly &&
      (/^#{1,3}\s+/.test(line) ||
        /^===\s*Sheet:/i.test(line) ||
        /^(?:section|part|schedule|appendix)\s+[0-9A-Z]{1,3}\s*[.):-]/i.test(line) ||
        /^(?:[0-9]+[.)]|[A-O][.)])\s+[A-Z]/i.test(line) ||
        (/^[A-Z][A-Z0-9\s&/()-]{5,60}:?$/.test(line) && !/\|/.test(line) && !/\d{2,}/.test(line)))
    ) {
      break;
    }
    collected.push(lines[i]);
  }
  return collected.join('\n').trim();
}

function splitDelimitedLine(line: string): string[] {
  if (line.includes('|')) {
    return line
      .split('|')
      .map((s) => s.trim())
      .filter((s, idx, arr) => !(s === '' && (idx === 0 || idx === arr.length - 1)));
  }
  if (line.includes('\t')) {
    return line.split('\t').map((s) => s.trim());
  }
  if ((line.match(/,/g)?.length ?? 0) >= 2 && !/\$\d{1,3},\d{3}/.test(line)) {
    return line.split(',').map((s) => s.trim());
  }
  return line.split(/\s{2,}/).map((s) => s.trim()).filter(Boolean);
}

function parseTrialBalanceFromText(rawText: string): TrialBalanceRow[] {
  const section = extractSectionText(rawText, [/trial\s*balance/i, /\bgeneral\s*ledger\s*summary\b/i, /\btb\b/i]);
  const targetText = section || rawText;
  const lines = targetText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: TrialBalanceRow[] = [];
  const seenCodes = new Set<string>();

  for (const line of lines) {
    if (/^[-=|+:\s]+$/.test(line)) continue;
    if (/account\s*code.*debit.*credit/i.test(line) || /account\s*name.*debit/i.test(line)) continue;

    // Strategy 1: Pipe / Tab / Multi-space tabular row with code + name + dr + cr
    const cols = splitDelimitedLine(line);
    if (cols.length >= 3) {
      const firstCol = cols[0];
      if (isTotalOrSummaryLabel(firstCol) || (cols[1] && isTotalOrSummaryLabel(cols[1]))) continue;

      const hasCodeFirst = /^[A-Z]{0,3}\d{3,6}$/i.test(firstCol);
      if (hasCodeFirst && cols.length >= 4) {
        const accountCode = firstCol;
        const accountName = cols[1];
        if (!accountName || isTotalOrSummaryLabel(accountName)) continue;
        // Find numeric columns (Dr, Cr, optional Prior)
        const numCols: number[] = [];
        for (let c = 2; c < cols.length; c++) {
          const v = cols[c] === '-' || cols[c] === '—' ? 0 : parseNumericCell(cols[c]);
          if (v !== null) numCols.push(v);
        }
        if (numCols.length >= 2) {
          const debit = Math.max(0, numCols[0]);
          const credit = Math.max(0, numCols[1]);
          const priorYearNet = numCols.length >= 3 ? numCols[2] : 0;
          if ((debit > 0 || credit > 0) && !seenCodes.has(accountCode)) {
            seenCodes.add(accountCode);
            rows.push({
              accountCode,
              accountName: accountName.slice(0, 80),
              fsCategory: inferFsCategory(accountName, accountCode),
              debit,
              credit,
              priorYearNet,
            });
            continue;
          }
        }
      }
    }

    // Strategy 2: Single-spaced PDF/TXT line like: "1010 Cash & Bank Balances   450,000.00   0.00" or "1010 Cash $450,000 Dr"
    const tbLineMatch = line.match(
      /^([A-Z]{0,3}\d{3,6})\s+([A-Za-z][A-Za-z0-9\s&/,.'()%-]{2,60}?)\s+([$€£]?\s?[\d,]+(?:\.\d{1,2})?|-|—)\s+([$€£]?\s?[\d,]+(?:\.\d{1,2})?|-|—)(?:\s+([$€£]?\s?\(?-?[\d,]+(?:\.\d{1,2})?\)?))?$/
    );
    if (tbLineMatch) {
      const accountCode = tbLineMatch[1];
      const accountName = tbLineMatch[2].trim();
      if (isTotalOrSummaryLabel(accountName) || seenCodes.has(accountCode)) continue;
      const dr = tbLineMatch[3] === '-' || tbLineMatch[3] === '—' ? 0 : parseNumericCell(tbLineMatch[3]) ?? 0;
      const cr = tbLineMatch[4] === '-' || tbLineMatch[4] === '—' ? 0 : parseNumericCell(tbLineMatch[4]) ?? 0;
      const py = tbLineMatch[5] ? parseNumericCell(tbLineMatch[5]) ?? 0 : 0;
      if (dr > 0 || cr > 0) {
        seenCodes.add(accountCode);
        rows.push({
          accountCode,
          accountName: accountName.slice(0, 80),
          fsCategory: inferFsCategory(accountName, accountCode),
          debit: Math.max(0, dr),
          credit: Math.max(0, cr),
          priorYearNet: py,
        });
        continue;
      }
    }

    // Strategy 3: "1010 Cash & Bank: $450,000 (Dr)" or "2010 Accounts Payable | 120,000 Cr"
    const drCrTagMatch = line.match(
      /^([A-Z]{0,3}\d{3,6})\s+([A-Za-z][A-Za-z0-9\s&/,.'()%-]{2,60}?)[\s:|]+[$€£]?\s?([\d,]+(?:\.\d{1,2})?)\s*\(?(Dr|Cr|Debit|Credit)\)?$/i
    );
    if (drCrTagMatch) {
      const accountCode = drCrTagMatch[1];
      const accountName = drCrTagMatch[2].trim();
      const val = parseNumericCell(drCrTagMatch[3]) ?? 0;
      const isDr = /^dr|debit$/i.test(drCrTagMatch[4]);
      if (!isTotalOrSummaryLabel(accountName) && val > 0 && !seenCodes.has(accountCode)) {
        seenCodes.add(accountCode);
        rows.push({
          accountCode,
          accountName: accountName.slice(0, 80),
          fsCategory: inferFsCategory(accountName, accountCode),
          debit: isDr ? val : 0,
          credit: isDr ? 0 : val,
          priorYearNet: 0,
        });
      }
    }
  }

  return rows;
}

function parseJournalsFromFile(file: ParsedWorkspaceFile, periodEnd: string): JournalEntry[] {
  const entries: JournalEntry[] = [];

  // 1. Check dedicated Excel sheet if available
  const jeSheet = file.sheets?.find((s) => /journal|je|gl\s*entries|manual\s*entries/i.test(s.name));
  if (jeSheet && jeSheet.rows.length > 0) {
    const find = (pats: RegExp[]) => jeSheet.headers.find((h) => pats.some((p) => p.test(h.toLowerCase())));
    const idCol = find([/id/, /ref/, /je/]);
    const dateCol = find([/date/]);
    const timeCol = find([/time/, /hour/, /timestamp/]);
    const acctCol = find([/account/, /dr.?acct/, /gl/]);
    const counterCol = find([/counter/, /offset/, /cr.?acct/]);
    const descCol = find([/desc/, /narrat/, /memo/, /detail/]);
    const amtCol = find([/amount/, /value/, /debit/, /total/]);
    const userCol = find([/user/, /posted.?by/, /preparer/, /author/]);

    jeSheet.rows.forEach((r, i) => {
      const amt = amtCol ? Math.abs(parseNumericCell(r[amtCol]) ?? 0) : 0;
      if (amt <= 0) return;
      const desc = String(r[descCol ?? ''] ?? 'Manual journal entry');
      const rawDate = String(r[dateCol ?? ''] ?? periodEnd);
      const timeFromDate = rawDate.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/)?.[0];
      const postingTime = (timeCol ? String(r[timeCol] ?? '') : '') || timeFromDate || undefined;
      const pDate = normalizeDate(rawDate, periodEnd);
      entries.push({
        id: String(r[idCol ?? ''] ?? `JE-${String(i + 1).padStart(3, '0')}`),
        postingDate: pDate,
        postingTime,
        accountCode: String(r[acctCol ?? ''] ?? '4000').slice(0, 12),
        accountName: String(r[acctCol ?? ''] ?? 'General Ledger Account'),
        counterAccount: String(r[counterCol ?? ''] ?? 'Suspense / Offset'),
        description: desc,
        amount: amt,
        direction: /credit|\bcr\b/i.test(desc) ? 'Credit' : 'Debit',
        postedBy: String(r[userCol ?? ''] ?? 'Finance User'),
        isManual: !/system|auto|batch/i.test(String(r[userCol ?? ''] ?? '')),
        isPostClose: pDate >= periodEnd || /post[- ]?close|top[- ]?side|year[- ]?end/i.test(desc),
        isRelatedParty: /related[- ]?party|shareholder|director|intercompany/i.test(desc),
        isWireTransfer: /wire|transfer|offshore/i.test(desc),
      });
    });
  }

  // 2. Parse journal lines from rawText
  if (entries.length === 0) {
    const jeSection = extractSectionText(file.rawText, [
      /journal\s*entr/i,
      /isa\s*240/i,
      /manual\s*journal/i,
      /high[- ]?risk\s*journal/i,
    ]);
    const lines = (jeSection || file.rawText).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const seen = new Set<string>();

    for (const line of lines) {
      if (!/\b(JE|JNL|MAN|AJE)[- ]?\d+/i.test(line)) continue;
      if (/^AJE[- ]?\d+/i.test(line) && /proposed|audit adjustment/i.test(line)) continue;
      const idMatch = line.match(/\b((?:JE|JNL|MAN)[- ]?\d+[A-Z]?)\b/i);
      if (!idMatch) continue;
      const id = idMatch[1].toUpperCase().replace(/\s+/g, '-');
      if (seen.has(id)) continue;

      const dateMatch = line.match(/\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2})\b/);
      const timeMatch = line.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
      const amounts = Array.from(line.matchAll(/(?:USD|EUR|GBP|CHF|\$|€|£)\s?([\d,]+(?:\.\d{1,2})?)|\b([\d]{1,3}(?:,\d{3})+(?:\.\d{1,2})?)\b/g))
        .map((m) => parseNumericCell(m[1] || m[2]))
        .filter((n): n is number => n !== null && n >= 100);
      if (amounts.length === 0) continue;

      const amount = Math.max(...amounts);
      const cols = splitDelimitedLine(line);
      const userMatch = line.match(/(?:by|user|posted\s*by)\s*[:=-]?\s*([A-Za-z][A-Za-z.\s]{2,28})/i);
      const acctMatch = line.match(/\bDr\.?\s+([A-Za-z0-9\s&/-]{3,36}?)(?:\s*[/,|;]\s*Cr\.?\s+([A-Za-z0-9\s&/-]{3,36}))/i);

      seen.add(id);
      const pDate = dateMatch ? normalizeDate(dateMatch[1], periodEnd) : periodEnd;
      entries.push({
        id,
        postingDate: pDate,
        postingTime: timeMatch ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}` : undefined,
        accountCode: acctMatch ? 'GL-JE' : cols[2]?.match(/^\d{4}/)?.[0] ?? '4000',
        accountName: acctMatch?.[1]?.trim() || cols[2] || (/revenue/i.test(line) ? 'Revenue' : /r&d|intangible/i.test(line) ? 'Capitalized R&D' : 'Manual GL Account'),
        counterAccount: acctMatch?.[2]?.trim() || cols[3] || (/cash|wire/i.test(line) ? 'Cash & Bank' : 'Accrued / Offset Account'),
        description: line.slice(0, 160),
        amount,
        direction: /\bCr\.?\b/i.test(line) && !/\bDr\.?\b/i.test(line) ? 'Credit' : 'Debit',
        postedBy: userMatch?.[1]?.trim() || (/cfo|ceo|controller|director/i.exec(line)?.[0]?.toUpperCase() ?? 'Finance Admin'),
        isManual: !/system|erp-auto/i.test(line),
        isPostClose: pDate >= periodEnd || /post[- ]?close|year[- ]?end|top[- ]?side|23:|22:|00:|01:/i.test(line),
        isRelatedParty: /related[- ]?party|shareholder|director|offshore|affiliate/i.test(line),
        isWireTransfer: /wire|transfer|swift/i.test(line),
      });
    }
  }

  return entries;
}

function parseBankSection(
  file: ParsedWorkspaceFile,
  trialBalance: TrialBalanceRow[],
  periodEnd: string
): {
  bankEndingBalance: number;
  ledgerEndingBalance: number;
  bankTxs: BankTx[];
  ledgerTxs: BankTx[];
  restrictedCashAmount: number;
  restrictedCashNote: string;
} {
  const bankSection = extractSectionText(file.rawText, [/bank\s*reconcil/i, /cash\s*&?\s*bank/i, /treasury/i]);
  const text = bankSection || file.rawText;

  const cashFromTb = trialBalance
    .filter((r) => r.fsCategory === 'Cash & Equivalents')
    .reduce((sum, r) => sum.plus(r.debit).minus(r.credit), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();

  const bankBal =
    extractFirstAmountNear(text, /bank\s*(?:statement\s*)?(?:ending|closing)?\s*balance[^\d$€£\n]{0,25}[$€£]?\s?([\d,]+(?:\.\d{1,2})?)/i) ??
    cashFromTb;
  const bookBal =
    extractFirstAmountNear(text, /(?:book|ledger|gl|cash\s*book)\s*(?:ending|closing)?\s*balance[^\d$€£\n]{0,25}[$€£]?\s?([\d,]+(?:\.\d{1,2})?)/i) ??
    cashFromTb;

  const restrictedCashAmount =
    extractFirstAmountNear(
      file.rawText,
      /(?:restricted|escrow|pledged|collateral)\s*(?:cash|deposit|account|funds)[^\d$€£\n]{0,40}[$€£]?\s?([\d,]+(?:\.\d{1,2})?)/i
    ) ?? 0;

  const restrictedLine = file.rawText
    .split(/\r?\n/)
    .find((l) => /restricted|escrow|pledged/i.test(l) && /\d/.test(l))
    ?.trim();

  const bankTxs: BankTx[] = [];
  const ledgerTxs: BankTx[] = [];
  const lines = (bankSection || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  lines.forEach((line, idx) => {
    const amt = extractFirstAmountNear(line, /(?:[$€£]|USD|EUR|GBP|CHF)\s?([\d,]+(?:\.\d{1,2})?)|\b([\d]{1,3}(?:,\d{3})+(?:\.\d{1,2})?)\b/i);
    if (!amt || amt <= 0) return;
    if (/ending\s*balance|closing\s*balance|adjusted\s*balance|total\s*cash/i.test(line)) return;

    const dtMatch = line.match(/\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+20\d{2})\b/i);
    const txDate = dtMatch ? normalizeDate(dtMatch[1], periodEnd) : periodEnd;
    const refMatch = line.match(/\b((?:CHK|CHQ|DEP|DIT|WIRE|BNK|REF)[- #]?\d+[A-Z]?)\b/i);
    const ref = refMatch ? refMatch[1].replace(/\s+/g, '-') : `TX-${idx + 1}`;

    if (/deposit\s*in\s*transit|\bdit\b|post[- ]?year[- ]?end\s*deposit|window[- ]?dress|undeposited/i.test(line)) {
      ledgerTxs.push({
        id: `LD-DIT-${idx + 1}`,
        date: txDate,
        reference: ref,
        description: line.slice(0, 120),
        amount: amt,
        isWindowDressing: txDate > periodEnd || /post[- ]?(year[- ]?end|period|close)|jan(?:uary)?\s*20\d{2}|window[- ]?dress|cutoff/i.test(line),
      });
    } else if (/outstanding\s*(check|cheque|payment)|unpresented\s*(check|cheque)|stale\s*(check|cheque)/i.test(line)) {
      ledgerTxs.push({
        id: `LD-OUT-${idx + 1}`,
        date: txDate,
        reference: ref,
        description: line.slice(0, 120),
        amount: -amt,
        isStaleCheck: /stale|void|>?\s*180\s*days|old\s*check/i.test(line),
      });
    } else if (/bank\s*(fee|charge|service|interest)|nsf|returned\s*check|unrecorded\s*bank/i.test(line)) {
      const isInflow = /interest\s*(earned|credit|income)|wire\s*received/i.test(line);
      bankTxs.push({
        id: `BK-UNR-${idx + 1}`,
        date: txDate,
        reference: ref,
        description: line.slice(0, 120),
        amount: isInflow ? amt : -amt,
      });
    }
  });

  return {
    bankEndingBalance: bankBal,
    ledgerEndingBalance: bookBal,
    bankTxs,
    ledgerTxs,
    restrictedCashAmount,
    restrictedCashNote: restrictedLine || (restrictedCashAmount > 0 ? 'Escrow / restricted cash requires separate IAS 7 presentation.' : ''),
  };
}

function parseReceivablesSection(
  file: ParsedWorkspaceFile,
  trialBalance: TrialBalanceRow[]
): { receivables: ReceivableInvoice[]; bookedArAllowance: number } {
  const arSection = extractSectionText(file.rawText, [/accounts?\s*receivable/i, /trade\s*receivable/i, /ifrs\s*9/i, /ageing|aging/i, /\becl\b/i]);
  const text = arSection || file.rawText;

  // Check booked allowance from TB first, then explicit text
  const allowanceFromTb = trialBalance
    .filter((r) => /\b(allowance|provision|doubtful|bad\s*debt|ecl)\b/i.test(r.accountName) && r.fsCategory === 'Trade Receivables')
    .reduce((sum, r) => sum.plus(r.credit).minus(r.debit), new Decimal(0))
    .abs()
    .toNumber();

  const bookedFromText = extractFirstAmountNear(
    text,
    /(?:booked|recorded|current|existing)\s*(?:allowance|ecl|provision|reserve)[^\d$€£\n]{0,30}[$€£]?\s?([\d,]+(?:\.\d{1,2})?)/i
  );

  const bookedArAllowance = bookedFromText ?? allowanceFromTb;

  const receivables: ReceivableInvoice[] = [];
  const lines = (arSection || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // 1. Check for ageing bucket summary lines (e.g. "Current (0-30): $400,000", "90+ days: $180,000")
  const bucketSpecs: { pat: RegExp; days: number; label: string }[] = [
    { pat: /\b(current|0\s*days|not\s*past\s*due)\b/i, days: 0, label: 'Current Bucket' },
    { pat: /\b(1\s*[-–to]+\s*30|0\s*[-–to]+\s*30)\s*days?\b/i, days: 18, label: '1–30 Days Bucket' },
    { pat: /\b(31\s*[-–to]+\s*60)\s*days?\b/i, days: 45, label: '31–60 Days Bucket' },
    { pat: /\b(61\s*[-–to]+\s*90)\s*days?\b/i, days: 75, label: '61–90 Days Bucket' },
    { pat: /\b(90\+|>\s*90|over\s*90|91\+|120\+)\s*days?\b/i, days: 120, label: '90+ Days Bucket' },
  ];

  // First try individual customer invoice lines
  lines.forEach((line, idx) => {
    if (isTotalOrSummaryLabel(line)) return;
    const invMatch = line.match(/\b(INV[- #]?\d+|AR[- #]?\d+|CUST[- #]?\d+)\b/i);
    const daysMatch = line.match(/\b(\d{1,3})\s*(?:days?\s*(?:past\s*due|overdue|aged)|dpd)\b/i);
    const amt = extractFirstAmountNear(line, /(?:[$€£]|USD|EUR|GBP|CHF)\s?([\d,]+(?:\.\d{1,2})?)|\b([\d]{1,3}(?:,\d{3})+(?:\.\d{1,2})?)\b/i);
    if ((invMatch || daysMatch) && amt && amt > 0 && !/booked|allowance|total|ecl/i.test(line)) {
      const cols = splitDelimitedLine(line);
      let daysPastDue = daysMatch ? Number(daysMatch[1]) : 0;
      if (!daysMatch && cols.length >= 4) {
        const trailingDays = parseNumericCell(cols[cols.length - 1]);
        if (trailingDays !== null && trailingDays >= 0 && trailingDays <= 999 && trailingDays !== amt) {
          daysPastDue = trailingDays;
        }
      }
      const customerFromCol =
        cols[0] && !invMatch?.[0]?.includes(cols[0]) && !/^[$€£]?[\d,]+/.test(cols[0])
          ? cols[0].slice(0, 48)
          : cols[1] && !/^\$?[\d,]+/.test(cols[1])
          ? cols[1].slice(0, 48)
          : line.replace(/[$€£]?[\d,]+(?:\.\d{1,2})?/g, '').trim().slice(0, 48) || `Customer ${idx + 1}`;
      receivables.push({
        id: `AR-${idx + 1}`,
        customer: customerFromCol,
        invoiceNumber: invMatch?.[1] ?? `AR-INV-${100 + idx}`,
        amount: amt,
        daysPastDue,
      });
    }
  });

  // If no individual invoices, parse ageing buckets
  if (receivables.length === 0) {
    bucketSpecs.forEach((spec, idx) => {
      const hitLine = lines.find((l) => spec.pat.test(l) && /\d/.test(l) && !/rate|%|loss\s*matrix/i.test(l.split(/[:|]/)[0] || ''));
      if (!hitLine) return;
      const amt = extractFirstAmountNear(hitLine, /(?:[$€£]|USD|EUR|GBP|CHF)\s?([\d,]+(?:\.\d{1,2})?)|\b([\d]{1,3}(?:,\d{3})+(?:\.\d{1,2})?)\b/i);
      if (amt && amt > 0) {
        receivables.push({
          id: `AR-BKT-${idx + 1}`,
          customer: `${spec.label} (Summary)`,
          invoiceNumber: `AGE-${idx + 1}`,
          amount: amt,
          daysPastDue: spec.days,
        });
      }
    });
  }

  // Fallback: if TB has Trade Receivables but no detailed ageing table was supplied, derive a clean single-line current schedule
  if (receivables.length === 0) {
    const grossAr = trialBalance
      .filter((r) => r.fsCategory === 'Trade Receivables' && !/allowance|provision|doubtful/i.test(r.accountName))
      .reduce((sum, r) => sum.plus(r.debit), new Decimal(0))
      .toNumber();
    if (grossAr > 0) {
      receivables.push({
        id: 'AR-TB-1',
        customer: 'Trade Receivables Control (per Trial Balance)',
        invoiceNumber: 'TB-AR-CTRL',
        amount: grossAr,
        daysPastDue: 0,
      });
    }
  }

  return { receivables, bookedArAllowance };
}

function parsePayablesSection(file: ParsedWorkspaceFile, periodEnd: string): PayableInvoice[] {
  const apSection = extractSectionText(file.rawText, [/accounts?\s*payable/i, /trade\s*payable/i, /unrecorded\s*liabilit/i, /cut-?off/i]);
  const lines = (apSection || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const payables: PayableInvoice[] = [];

  lines.forEach((line, idx) => {
    if (isTotalOrSummaryLabel(line)) return;
    const amt = extractFirstAmountNear(line, /(?:[$€£]|USD|EUR|GBP|CHF)\s?([\d,]+(?:\.\d{1,2})?)|\b([\d]{1,3}(?:,\d{3})+(?:\.\d{1,2})?)\b/i);
    if (!amt || amt <= 0) return;
    if (/total\s*payables|ending\s*balance/i.test(line)) return;

    const invMatch = line.match(/\b((?:BILL|AP|VINV|SUP|INV)[- #]?\d+)\b/i);
    const dtMatch = line.match(/\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2})\b/);
    const isUnrecorded =
      /unrecorded|omitted|not\s*accrued|cut-?off|paid\s*(?:in\s*jan|after\s*(?:year|period))|prior\s*to\s*(?:year|period)|dec(?:ember)?\s*service/i.test(
        line
      );

    if (invMatch || isUnrecorded || /vendor|supplier|payable|disbursement|invoice/i.test(line)) {
      const cols = splitDelimitedLine(line);
      payables.push({
        id: `AP-${idx + 1}`,
        supplier:
          cols[1] && !/^\$?[\d,]+/.test(cols[1])
            ? cols[1].slice(0, 48)
            : line.replace(/[$€£]?[\d,]+(?:\.\d{1,2})?/g, '').trim().slice(0, 48) || `Supplier ${idx + 1}`,
        invoiceNumber: invMatch?.[1] ?? `AP-DOC-${100 + idx}`,
        invoiceDate: dtMatch ? normalizeDate(dtMatch[1], periodEnd) : periodEnd,
        amount: amt,
        daysPastDue: /overdue|past\s*due/i.test(line) ? 35 : 0,
        paidAfterPeriodEnd: isUnrecorded,
        servicePeriodPriorToCutoff: isUnrecorded,
      });
    }
  });

  return payables;
}

function parseInventorySection(file: ParsedWorkspaceFile): {
  inventory: InventoryItem[];
  shrinkageAmount: number;
  idleWipOverheadAmount: number;
  notes: string[];
} {
  const invSection = extractSectionText(file.rawText, [/inventory|inventories/i, /ias\s*2/i, /nrv|shrinkage|work[- ]?in[- ]?progress/i]);
  const text = invSection || file.rawText;
  const inventory: InventoryItem[] = [];
  const notes: string[] = [];

  const extractLineMonetaryAmount = (pattern: RegExp): number => {
    const hit = text
      .split(/\r?\n/)
      .find(
        (l) =>
          pattern.test(l) &&
          !/^section\s+\d+/i.test(l.trim()) &&
          /(?:[$€£]|USD|EUR|GBP|CHF|\d{1,3},\d{3})/i.test(l)
      );
    if (!hit) return 0;
    return (
      extractFirstAmountNear(
        hit,
        /(?:[$€£]|USD|EUR|GBP|CHF)\s?([\d,]+(?:\.\d{1,2})?)|\b([\d]{1,3}(?:,\d{3})+(?:\.\d{1,2})?)\b/i
      ) ?? 0
    );
  };

  const shrinkageAmount = extractLineMonetaryAmount(
    /(?:inventory\s*)?(?:shrinkage|count\s*shortage|physical\s*count\s*variance|missing\s*stock)/i
  );
  const idleWipOverheadAmount = extractLineMonetaryAmount(
    /(?:idle\s*(?:capacity|plant|factory)|abnormal\s*waste|excess\s*overhead\s*(?:in\s*)?wip|wip\s*overhead|idle\s*capacity\s*overhead)/i
  );
  const explicitNrvWriteDown = extractLineMonetaryAmount(
    /(?:nrv\s*write[- ]?down|obsolete\s*(?:inventory|stock)|lower\s*of\s*cost\s*and\s*nrv)/i
  );

  const lines = (invSection || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  lines.forEach((line, idx) => {
    if (isTotalOrSummaryLabel(line)) return;
    if (/shrinkage|idle\s*capacity|wip|nrv|obsolete/i.test(line)) {
      notes.push(line.slice(0, 180));
    }
    const cols = splitDelimitedLine(line);
    if (
      cols.length >= 4 &&
      (/^[A-Z]{2,6}[-_][A-Z0-9-]+$/i.test(cols[0]) || /\bSKU|\bITEM|\bINV[- ]?\d+/i.test(cols[0])) &&
      !/^sku$/i.test(cols[0])
    ) {
      const qty = parseNumericCell(cols[2]) ?? 0;
      const cost = parseNumericCell(cols[3]) ?? 0;
      const nrv = cols[4] ? parseNumericCell(cols[4]) ?? cost : cost;
      const days = cols[5] ? parseNumericCell(cols[5]) ?? 30 : 30;
      if (qty !== 0 && cost > 0) {
        inventory.push({
          sku: cols[0],
          description: cols[1] || `Item ${idx + 1}`,
          quantity: qty,
          unitCost: cost,
          nrvPerUnit: nrv,
          daysSinceLastMovement: days,
        });
      }
    }
  });

  // If explicit NRV write-down was mentioned in notes without SKU-level rows, synthesize a transparent summary line
  if (inventory.length === 0 && explicitNrvWriteDown > 0) {
    inventory.push({
      sku: 'SKU-NRV-01',
      description: 'Obsolete / Slow-Moving Stock Requiring IAS 2 NRV Write-Down (per Audit Pack)',
      quantity: 1,
      unitCost: explicitNrvWriteDown,
      nrvPerUnit: 0,
      daysSinceLastMovement: 240,
    });
  }

  return { inventory, shrinkageAmount, idleWipOverheadAmount, notes };
}

function parseFixedAssetsSection(file: ParsedWorkspaceFile): {
  fixedAssets: FixedAssetItem[];
  prematureRdCapitalizationAmount: number;
  notes: string[];
} {
  const faSection = extractSectionText(file.rawText, [/fixed\s*assets?|ppe|property,?\s*plant/i, /ias\s*16|ias\s*38/i, /r&d|intangible/i]);
  const text = faSection || file.rawText;
  const fixedAssets: FixedAssetItem[] = [];
  const notes: string[] = [];

  let prematureRdCapitalizationAmount = 0;
  const rdCandidateLine = file.rawText
    .split(/\r?\n/)
    .find(
      (l) =>
        /(?:premature(?:ly)?\s*(?:r&d\s*)?capitali[sz]|research[- ]?phase|early[- ]?stage\s*r&d|ias\s*38\s*(?:feasibility|research|capitali|violation|exception)|capitali[sz]ed\s*r&d[^\n]{0,40}(?:feasibility|research|expensed|premature))/i.test(
          l
        ) && /(?:[$€£]|USD|EUR|GBP|CHF|\d{1,3},\d{3})/i.test(l)
    );
  if (rdCandidateLine) {
    prematureRdCapitalizationAmount =
      extractFirstAmountNear(
        rdCandidateLine,
        /(?:[$€£]|USD|EUR|GBP|CHF)\s?([\d,]+(?:\.\d{1,2})?)|\b([\d]{1,3}(?:,\d{3})+(?:\.\d{1,2})?)\b/i
      ) ?? 0;
  }

  const lines = (faSection || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  lines.forEach((line, idx) => {
    if (/r&d|ias\s*38|depreciation|impairment|useful\s*life/i.test(line)) {
      notes.push(line.slice(0, 180));
    }
    const cols = splitDelimitedLine(line);
    if (cols.length >= 5 && /\bFA[- ]?\d+|\bPPE[- ]?\d+|\bAST[- ]?\d+/i.test(cols[0])) {
      const cost = parseNumericCell(cols[2]) ?? parseNumericCell(cols[3]) ?? 0;
      const life = parseNumericCell(cols[4]) ?? 5;
      const clientDep = cols[5] ? parseNumericCell(cols[5]) ?? 0 : 0;
      if (cost > 0) {
        fixedAssets.push({
          assetId: cols[0],
          name: cols[1] || `Fixed Asset ${idx + 1}`,
          category: 'Machinery & Equipment',
          cost,
          residualValue: 0,
          usefulLifeYears: life > 0 ? life : 5,
          method: 'Straight-Line',
          accumulatedDepOpening: 0,
          clientDepRecorded: clientDep,
        });
      }
    }
  });

  return { fixedAssets, prematureRdCapitalizationAmount, notes };
}

function parseCovenants(rawText: string): CovenantBreachNote[] {
  const breaches: CovenantBreachNote[] = [];
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  lines.forEach((line, idx) => {
    if (
      /(?:covenant|debt\s*ratio|dscr|interest\s*coverage|current\s*ratio|leverage|unrestricted\s*cash|related[- ]?party|ceo\s*loan)[^\n]{0,80}(?:breach|violat|default|below\s*minimum|exceeds?\s*maximum|non-?complian|prohibit|unauthori[sz]ed)/i.test(
        line
      )
    ) {
      const reqMatch = line.match(/(?:required|min(?:imum)?|max(?:imum)?|threshold|limit)\s*[:=]?\s*([<>≤≥]?\s*[$€£]?\s*\d[\d,]*(?:\.\d+)?[x%]?)/i);
      const actMatch = line.match(/(?:actual|reported|current|adjusted)\s*[:=]?\s*([$€£]?\s*\d[\d,]*(?:\.\d+)?[x%]?)/i);
      breaches.push({
        id: `COV-${idx + 1}`,
        covenant: line.slice(0, 120),
        required: reqMatch?.[1] ?? (/ceo\s*loan|related[- ]?party/i.test(line) ? 'Prohibited ($0)' : 'Per Loan Agreement'),
        actual: actMatch?.[1] ?? (/ceo\s*loan|related[- ]?party/i.test(line) ? 'Event of Default' : 'In Breach'),
        severity: 'High',
        remediationNote:
          'Under IAS 1.74, long-term debt subject to an unwaived covenant breach or Event of Default at period-end must be reclassified as Current Liabilities with ISA 570 going-concern disclosure.',
      });
    }
  });
  return breaches;
}

function parseSignedAmountNear(text: string, regex: RegExp): number | null {
  const m = text.match(regex);
  if (!m) return null;
  for (let i = 1; i < m.length; i++) {
    if (m[i]) {
      const n = parseNumericCell(m[i]);
      if (n !== null) return n;
    }
  }
  return null;
}

function parseLoanCovenantInputs(
  rawText: string,
  trialBalance: TrialBalanceRow[],
  payablesUnrecordedTotal: number
): LoanCovenantInput {
  const minInterestCoverage =
    extractFirstAmountNear(
      rawText,
      /(?:min(?:imum)?\s*interest\s*coverage|interest\s*coverage\s*(?:covenant|floor|min(?:imum)?|ratio))[^\d\n]{0,35}(?:>=|≥|min\.?)?\s*(\d+(?:\.\d+)?)\s*x/i
    ) ?? undefined;

  const minUnrestrictedCash =
    extractFirstAmountNear(
      rawText,
      /(?:min(?:imum)?\s*unrestricted\s*cash|unrestricted\s*cash\s*(?:covenant|floor|min(?:imum)?|balance))[^\d$€£\n]{0,35}[$€£]?\s*([\d,]+(?:\.\d{1,2})?)/i
    ) ?? undefined;

  const maxDebtToEquity =
    extractFirstAmountNear(
      rawText,
      /(?:max(?:imum)?\s*debt[- ]?to[- ]?equity|leverage\s*covenant)[^\d\n]{0,35}(?:<=|≤|max\.?)?\s*(\d+(?:\.\d+)?)\s*x/i
    ) ?? undefined;

  const relatedPartyProhibition =
    /(?:prohibit(?:ed|ion)?|no\s+unauthori[sz]ed|negative\s*covenant)[^\n]{0,60}(?:related[- ]?party|officer\s*loan|ceo\s*loan|shareholder\s*loan)/i.test(
      rawText
    ) || /unauthori[sz]ed\s*(?:ceo|officer|related[- ]?party)\s*loan/i.test(rawText);

  const ceoLoanLine = rawText
    .split(/\r?\n/)
    .find((l) => /(?:unauthori[sz]ed|undisclosed|prohibited)[^\n]{0,50}(?:ceo|director|officer|related[- ]?party)\s*loan|ceo\s*loan[^\n]{0,50}(?:default|prohibit|unauthori[sz]ed|breach|covenant)/i.test(l));

  const unauthorizedRelatedPartyLoanAmount = ceoLoanLine
    ? extractFirstAmountNear(
        ceoLoanLine,
        /(?:[$€£]|USD|EUR|GBP|CHF)\s?([\d,]+(?:\.\d{1,2})?)|\b([\d]{1,3}(?:,\d{3})+(?:\.\d{1,2})?)\b/i
      ) ?? 0
    : 0;

  const unrecordedPayablesText =
    extractFirstAmountNear(
      rawText,
      /unrecorded\s*(?:supplier\s*)?(?:payables|liabilities)[^\d$€£\n]{0,45}[$€£]?\s*([\d,]+(?:\.\d{1,2})?)/i
    ) ?? 0;

  const ltDebt = trialBalance
    .filter((r) => r.fsCategory === 'Long-Term Debt')
    .reduce((s, r) => s.plus(r.credit).minus(r.debit), new Decimal(0))
    .abs()
    .toNumber();

  return {
    minInterestCoverage,
    minUnrestrictedCash,
    maxDebtToEquity,
    relatedPartyProhibition,
    unauthorizedRelatedPartyLoanAmount:
      unauthorizedRelatedPartyLoanAmount > 0 ? unauthorizedRelatedPartyLoanAmount : undefined,
    unauthorizedRelatedPartyDescription: ceoLoanLine?.trim(),
    unrecordedPayablesCashClaim: Math.max(payablesUnrecordedTotal, unrecordedPayablesText) || undefined,
    longTermDebtSubjectToCovenant: ltDebt > 0 ? ltDebt : undefined,
  };
}

function parseStructuredAjesFromFile(file: ParsedWorkspaceFile): StructuredAjeItem[] {
  const ajes: StructuredAjeItem[] = [];
  const seen = new Set<string>();

  // 1. Dedicated Excel sheet if present
  const ajeSheet = file.sheets?.find((s) => /aje|adjustment|sud|misstatement/i.test(s.name));
  if (ajeSheet && ajeSheet.rows.length > 0) {
    const find = (pats: RegExp[]) => ajeSheet.headers.find((h) => pats.some((p) => p.test(h.toLowerCase())));
    const idCol = find([/aje/, /id/, /ref/]);
    const titleCol = find([/desc/, /title/, /item/, /summary/]);
    const stdCol = find([/std/, /standard/, /ifrs/, /ias/, /isa/]);
    const statusCol = find([/status/, /booked/, /sud/, /type/]);
    const revCol = find([/rev/]);
    const cogsCol = find([/cogs/, /cost\s*of\s*sales/]);
    const opexCol = find([/opex/, /operating\s*exp/]);
    const pbtCol = find([/pbt/, /pre-?tax/, /ebt/, /profit\s*impact/]);
    const cashCol = find([/^cash/, /cash\s*impact/]);
    const payCol = find([/payable/, /cash\s*claim/]);
    const glCol = find([/gl/, /account/]);

    ajeSheet.rows.forEach((r, idx) => {
      const id = String(r[idCol ?? ''] ?? `AJE-${String(idx + 1).padStart(2, '0')}`).trim();
      if (!id || seen.has(id)) return;
      const revImpact = revCol ? parseNumericCell(r[revCol]) ?? 0 : 0;
      const cogsImpact = cogsCol ? parseNumericCell(r[cogsCol]) ?? 0 : 0;
      const opexImpact = opexCol ? parseNumericCell(r[opexCol]) ?? 0 : 0;
      const rawPbt = pbtCol ? parseNumericCell(r[pbtCol]) : null;
      const pbtImpact = rawPbt !== null ? rawPbt : revImpact - cogsImpact - opexImpact;
      const cashImpact = cashCol ? parseNumericCell(r[cashCol]) ?? 0 : 0;
      const payClaim = payCol ? Math.abs(parseNumericCell(r[payCol]) ?? 0) : 0;
      if (Math.abs(pbtImpact) < 0.01 && Math.abs(revImpact) < 0.01 && Math.abs(cashImpact) < 0.01) return;

      const statusText = String(r[statusCol ?? ''] ?? 'Unbooked').toLowerCase();
      const status: 'Booked' | 'Unbooked' =
        /\bbooked\b|\badjusted\b|\bposted\b/.test(statusText) && !/unbooked|unadjusted|sud/.test(statusText)
          ? 'Booked'
          : 'Unbooked';
      seen.add(id);
      ajes.push({
        id,
        title: String(r[titleCol ?? ''] ?? `Audit Adjustment ${id}`).slice(0, 110),
        standardRef: String(r[stdCol ?? ''] ?? 'IFRS / ISA'),
        status,
        revenueImpact: revImpact,
        cogsImpact,
        opexImpact,
        pbtImpact,
        cashImpact,
        unrecordedPayablesCashImpact: payClaim,
        glAccounts: glCol ? String(r[glCol] ?? '').split(/[,;]/).map((s) => s.trim()).filter(Boolean) : [],
        rationale: String(r[titleCol ?? ''] ?? ''),
      });
    });
  }

  // 2. Parse explicit AJE-XX / SUD-XX rows from full raw text (handles split Booked AJE & Unbooked SUD sections)
  if (ajes.length === 0) {
    const targetLines = file.rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let currentStatusContext: 'Booked' | 'Unbooked' = 'Unbooked';

    for (const line of targetLines) {
      if (/(?:^#{1,4}\s*|^\*\*|^section\s+\d+[^a-z]*|^)(?:booked\s*(?:audit\s*)?adjustments?|booked\s*ajes?)/i.test(line) && !/unbooked/i.test(line)) {
        currentStatusContext = 'Booked';
        continue;
      }
      if (/(?:^#{1,4}\s*|^\*\*|^section\s+\d+[^a-z]*|^)(?:unbooked|summary\s*of\s*unadjusted|\bsud\b|waived\s*adjustments?)/i.test(line)) {
        currentStatusContext = 'Unbooked';
        continue;
      }

      const idMatch = line.match(/^(?:\|\s*)?((?:AJE|SUD)[- ]?\d{1,2}[A-Z]?)\b/i);
      if (!idMatch) continue;
      const id = idMatch[1].toUpperCase().replace(/\s+/g, '-');
      if (seen.has(id)) continue;

      const cols = splitDelimitedLine(line);
      const lineLower = line.toLowerCase();
      const status: 'Booked' | 'Unbooked' =
        /\b(unbooked|unadjusted|sud|waived|open)\b/.test(lineLower)
          ? 'Unbooked'
          : /\b(booked|posted|recorded|adjusted)\b/.test(lineLower)
          ? 'Booked'
          : currentStatusContext;

      const stdMatch = line.match(/\b((?:IFRS|IAS|ISA)\s*\d+(?:\.\d+)?(?:\s*\/\s*(?:IFRS|IAS|ISA)\s*\d+(?:\.\d+)?)?)\b/i);
      const glMatches = Array.from(line.matchAll(/\b([1-8]\d{3})\b/g)).map((m) => m[1]);

      // Named inline fields take highest priority (e.g. "Rev: -850,000 | COGS: -410,000 | OpEx: +278,500 | PBT: -440,000")
      let revImpact = parseSignedAmountNear(line, /\brev(?:enue)?\s*[:=]\s*([+-]?[$€£]?\(?-?[\d,]+(?:\.\d{1,2})?\)?)/i);
      const cogsExplicit = line.match(/\b(?:cogs|cost\s*of\s*sales)\s*[:=]\s*([+-]?[$€£]?\(?-?[\d,]+(?:\.\d{1,2})?\)?)/i);
      let cogsImpact = cogsExplicit ? parseNumericCell(cogsExplicit[1]) : null;
      const opexExplicit = line.match(/\b(?:opex|operating\s*exp(?:enses?)?)\s*[:=]\s*([+-]?[$€£]?\(?-?[\d,]+(?:\.\d{1,2})?\)?)/i);
      let opexImpact = opexExplicit ? parseNumericCell(opexExplicit[1]) : null;
      const pbtExplicit = line.match(/\b(?:pbt|pre-?tax(?:\s*income)?|ebt)\s*(?:impact)?\s*[:=]\s*([+-]?[$€£]?\(?-?[\d,]+(?:\.\d{1,2})?\)?)/i);
      let pbtImpact = pbtExplicit ? parseNumericCell(pbtExplicit[1]) : null;
      const cashExplicit = line.match(/\b(?:unrestricted\s*)?cash\s*(?:impact)?\s*[:=]\s*([+-]?[$€£]?\(?-?[\d,]+(?:\.\d{1,2})?\)?)/i);
      const cashImpact = cashExplicit ? parseNumericCell(cashExplicit[1]) ?? 0 : 0;
      const payClaimExplicit = line.match(/\b(?:unrecorded\s*payables?|payables?\s*cash\s*claim)\s*[:=]\s*([+-]?[$€£]?\(?-?[\d,]+(?:\.\d{1,2})?\)?)/i);
      let unrecordedPayablesCashImpact = payClaimExplicit ? Math.abs(parseNumericCell(payClaimExplicit[1]) ?? 0) : 0;

      // Fallback positional pipe table: ID | Description | Standard | Status | Rev | COGS | OpEx | PBT [| Cash]
      if (revImpact === null && cogsImpact === null && opexImpact === null && pbtImpact === null && cols.length >= 6) {
        const numericCells: number[] = [];
        for (let ci = 2; ci < cols.length; ci++) {
          const cell = cols[ci];
          if (/^(?:IFRS|IAS|ISA)\s*\d/i.test(cell) || /^(?:Booked|Unbooked|SUD)/i.test(cell) || /^GL\b/i.test(cell)) continue;
          const v = cell === '-' || cell === '—' ? 0 : parseNumericCell(cell);
          if (v !== null) numericCells.push(v);
        }
        if (numericCells.length >= 4) {
          revImpact = numericCells[0];
          cogsImpact = numericCells[1];
          opexImpact = numericCells[2];
          pbtImpact = numericCells[3];
        } else if (numericCells.length === 1) {
          pbtImpact = numericCells[0];
        }
      }

      const finalRev = revImpact ?? 0;
      const finalCogs = cogsImpact ?? 0;
      let finalOpex = opexImpact ?? 0;
      const finalPbt = pbtImpact !== null ? pbtImpact : finalRev - finalCogs - finalOpex;

      // If only PBT was specified without rev/cogs/opex split, classify into OpEx or COGS cleanly so EBIT = GP - OpEx matches PBT!
      if (finalRev === 0 && finalCogs === 0 && finalOpex === 0 && finalPbt !== 0) {
        if (/inventory|nrv|cogs|shrinkage|cost\s*of\s*sales/i.test(line)) {
          // positive COGS reduces GP & PBT
          const impliedCogs = -finalPbt;
          finalOpex = 0;
          ajes.push({
            id,
            title: (cols[1] || line).slice(0, 110),
            standardRef: stdMatch?.[1] ?? 'IAS 2',
            status,
            revenueImpact: 0,
            cogsImpact: impliedCogs,
            opexImpact: 0,
            pbtImpact: finalPbt,
            cashImpact,
            unrecordedPayablesCashImpact,
            glAccounts: Array.from(new Set(glMatches)),
            rationale: line.slice(0, 220),
          });
          seen.add(id);
          continue;
        } else {
          finalOpex = -finalPbt;
        }
      }

      if (unrecordedPayablesCashImpact === 0 && /unrecorded\s*(?:supplier\s*)?(?:payable|liabilit)/i.test(line)) {
        unrecordedPayablesCashImpact = Math.abs(finalPbt || finalOpex);
      }

      if (Math.abs(finalPbt) > 0 || Math.abs(finalRev) > 0 || Math.abs(finalCogs) > 0 || Math.abs(finalOpex) > 0 || Math.abs(cashImpact) > 0) {
        seen.add(id);
        ajes.push({
          id,
          title: (cols[1] && cols[1] !== id ? cols[1] : line).slice(0, 110),
          standardRef: stdMatch?.[1] ?? 'IFRS / ISA',
          status,
          revenueImpact: finalRev,
          cogsImpact: finalCogs,
          opexImpact: finalOpex,
          pbtImpact: finalPbt,
          cashImpact,
          unrecordedPayablesCashImpact,
          glAccounts: Array.from(new Set(glMatches)),
          rationale: line.slice(0, 220),
        });
      }
    }
  }

  return ajes;
}

function makeBalancedAdjustment(
  debitAcct: { code: string; name: string; cat: TrialBalanceRow['fsCategory'] },
  creditAcct: { code: string; name: string; cat: TrialBalanceRow['fsCategory'] },
  amount: number
): AuditAdjustmentLine[] {
  const amt = new Decimal(Math.abs(amount)).toDecimalPlaces(2).toNumber();
  return [
    { accountCode: debitAcct.code, accountName: debitAcct.name, fsCategory: debitAcct.cat, debit: amt, credit: 0 },
    { accountCode: creditAcct.code, accountName: creditAcct.name, fsCategory: creditAcct.cat, debit: 0, credit: amt },
  ];
}

function resolveAccountSpecFromTb(
  spec: string,
  trialBalance: TrialBalanceRow[],
  fallback: { code: string; name: string; cat: FsCategory },
  contextHint: string = ''
): { code: string; name: string; cat: FsCategory } {
  const cleaned = (spec || '').trim();
  if (!cleaned) return fallback;

  const codeMatch = cleaned.match(/\b([1-9]\d{3})\b/);
  if (codeMatch) {
    const code = codeMatch[1];
    const tbHit = trialBalance.find((r) => r.accountCode === code);
    if (tbHit) {
      return { code: tbHit.accountCode, name: tbHit.accountName, cat: tbHit.fsCategory };
    }
    const stripped = cleaned.replace(code, '').replace(/^[-:\s|]+/, '').trim();
    const hintText = `${stripped} ${contextHint}`.trim();
    const isNonCurrentRestricted =
      /restricted\s*cash|litigation\s*hold|non[- ]?current\s*restricted|escrow\s*collateral/i.test(hintText) &&
      !/payroll|tax\s*escrow/i.test(hintText);
    const namePart =
      stripped ||
      (isNonCurrentRestricted
        ? 'Non-Current Restricted Cash'
        : contextHint.trim()
        ? contextHint.trim().slice(0, 72)
        : fallback.name);
    const cat: FsCategory = isNonCurrentRestricted
      ? 'Restricted Cash (Non-Current)'
      : inferFsCategory(`${namePart} ${contextHint}`, code);
    return { code, name: namePart.slice(0, 72), cat };
  }

  const lower = cleaned.toLowerCase();
  const byName = trialBalance.find(
    (r) => r.accountName.toLowerCase() === lower || r.accountName.toLowerCase().includes(lower)
  );
  if (byName) {
    return { code: byName.accountCode, name: byName.accountName, cat: byName.fsCategory };
  }

  return {
    code: fallback.code,
    name: cleaned.slice(0, 72),
    cat: inferFsCategory(cleaned, fallback.code),
  };
}

function inferBucketDaysPastDue(label: string, idx: number): number {
  const l = label.toLowerCase();
  if (/current|not\s*past\s*due|0\s*days/.test(l)) return 0;
  if (/1\s*[-–to]+\s*30|0\s*[-–to]+\s*30/.test(l)) return 18;
  if (/31\s*[-–to]+\s*60/.test(l)) return 45;
  if (/61\s*[-–to]+\s*90/.test(l)) return 75;
  if (/90\+|>\s*90|over\s*90|91\+|120\+/.test(l)) return 120;
  return [0, 18, 45, 75, 120][idx] ?? 0;
}

export function buildAuditPackFromStructuredPdf(
  extracted: StructuredAuditPdfExtraction,
  file: ParsedWorkspaceFile
): ParsedAuditPack {
  const nowIso = new Date().toISOString();
  const meta = extracted.engagement_metadata;
  const entityName = meta.client_name?.trim() || cleanEntityFromFilename(file.fileName);
  const currency = (meta.currency || 'USD').toUpperCase();
  const periodHint = meta.period_end || meta.audit_period || meta.fiscal_year || '';
  const inferredYear = periodHint.match(/\b(20\d{2})\b/)?.[1];
  const reportingPeriodEnd = normalizeDate(
    meta.period_end || meta.audit_period,
    inferredYear ? `${inferredYear}-12-31` : '2025-12-31'
  );
  const displayPeriodLabel = meta.fiscal_year?.trim() || meta.audit_period?.trim() || `FY ${reportingPeriodEnd.slice(0, 4)}`;
  const sanitizedSlug = entityName.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'ENT';
  const engagementRef = meta.engagement_id?.trim() || `AUD-${reportingPeriodEnd.slice(0, 4)}-${sanitizedSlug}-01`;

  const fwUpper = (meta.framework || 'IFRS').toUpperCase();
  const accountingFramework: AuditClient['accountingFramework'] = fwUpper.includes('US GAAP')
    ? 'US GAAP'
    : fwUpper.includes('SME')
    ? 'IFRS for SMEs'
    : fwUpper.includes('UK')
    ? 'UK GAAP (FRS 102)'
    : 'IFRS';

  const clientId = `CLI-PDF-${file.id.slice(-6)}`;
  const client: AuditClient = {
    id: clientId,
    name: entityName,
    registrationNumber: `REG-${sanitizedSlug}-${reportingPeriodEnd.slice(0, 4)}`,
    industry: 'Commercial & Industrial',
    country: 'Global / International',
    defaultCurrency: currency,
    accountingFramework,
    createdAt: nowIso.slice(0, 10),
  };

  const clientMgmtNames = [meta.client_ceo, meta.client_cfo, meta.client_controller]
    .map((s) => (s || '').trim().toLowerCase())
    .filter((s) => s.length >= 3);

  const isClientManagementName = (raw: string | undefined): boolean => {
    const val = (raw || '').trim();
    if (!val) return true;
    const lower = val.toLowerCase();
    if (/\b(ceo|cfo|chief\s+executive|chief\s+financial|controller|client\s+mgmt|client\s+management|managing\s+director)\b/i.test(lower)) {
      return true;
    }
    return clientMgmtNames.some((cm) => lower === cm || lower.includes(cm) || cm.includes(lower));
  };

  const sanitizeAuditTeamName = (candidates: (string | undefined)[], fallback: string): string => {
    for (const c of candidates) {
      const trimmed = (c || '').trim();
      if (!trimmed) continue;
      if (/^(assigned|lead|n\/a|none|tbd)/i.test(trimmed)) continue;
      if (!isClientManagementName(trimmed)) return trimmed;
    }
    return fallback;
  };

  const partnerName = sanitizeAuditTeamName([meta.partner], 'Assigned Engagement Partner');
  const managerName = sanitizeAuditTeamName([meta.manager], 'Assigned Audit Reviewer');
  const preparerName = sanitizeAuditTeamName([meta.senior, meta.preparer], 'Lead Audit Preparer');

  const engagement: AuditEngagement = {
    id: `ENG-PDF-${file.id.slice(-6)}`,
    clientId,
    clientName: entityName,
    reference: engagementRef,
    reportingPeriodEnd,
    engagementType: 'Statutory Audit',
    reportingCurrency: currency,
    accountingFramework,
    auditingStandards: accountingFramework === 'US GAAP' ? 'AICPA SAS' : 'ISA (IAASB)',
    partnerName,
    managerName,
    teamMembers: [
      { name: partnerName, email: 'partner@audit-team.local', role: 'Partner' },
      { name: managerName, email: 'reviewer@audit-team.local', role: 'Reviewer' },
      { name: preparerName, email: 'preparer@audit-team.local', role: 'Preparer' },
    ],
    status: 'Fieldwork',
    createdAt: nowIso.slice(0, 10),
  };

  // 1. Deterministic Trial Balance (positive = Debit, negative = Credit)
  const trialBalance: TrialBalanceRow[] = extracted.trial_balance.map((r) => {
    const bal = new Decimal(r.unadjusted_balance || 0).toDecimalPlaces(2).toNumber();
    const mappedCat = inferFsCategory(
      r.fs_mapping ? `${r.account_name} ${r.fs_mapping}` : r.account_name,
      r.account_code
    );
    return {
      accountCode: r.account_code.trim(),
      accountName: r.account_name.trim(),
      fsCategory: mappedCat,
      debit: bal > 0 ? bal : 0,
      credit: bal < 0 ? Math.abs(bal) : 0,
      priorYearNet: new Decimal(r.prior_balance || 0).toDecimalPlaces(2).toNumber(),
    };
  });

  const tbVal = validateTrialBalance(trialBalance);
  const fsCompiled = compileFinancialStatements(trialBalance);

  // 2. Exact ISA 320 Materiality (Overall, Performance, Trivial, Specific)
  const mat = extracted.materiality;
  const benchmarkPbt = mat.benchmark_pbt > 0 ? mat.benchmark_pbt : fsCompiled.profitBeforeTax;
  const overallMatTarget =
    mat.overall_materiality > 0
      ? mat.overall_materiality
      : new Decimal(Math.abs(benchmarkPbt || fsCompiled.totalRevenue || 100000)).mul(0.05).toDecimalPlaces(2).toNumber();
  const baseAmt = benchmarkPbt > 0 ? benchmarkPbt : overallMatTarget * 20;
  const overallPct = baseAmt > 0 ? Number(((overallMatTarget / baseAmt) * 100).toFixed(8)) : 5;
  const perfPct =
    mat.performance_materiality > 0 && overallMatTarget > 0
      ? Number(((mat.performance_materiality / overallMatTarget) * 100).toFixed(6))
      : 65;
  const trivPct =
    mat.clearly_trivial > 0 && overallMatTarget > 0
      ? Number(((mat.clearly_trivial / overallMatTarget) * 100).toFixed(6))
      : 5;

  const materiality: MaterialityInput = {
    benchmark:
      mat.benchmark_name?.toLowerCase().includes('revenue')
        ? 'Total Revenue'
        : mat.benchmark_name?.toLowerCase().includes('asset')
        ? 'Total Assets'
        : 'Profit Before Tax',
    benchmarkAmount: baseAmt,
    overallPct,
    performancePctOfOverall: perfPct,
    trivialPctOfOverall: trivPct,
    specificMateriality: mat.specific_materiality || 0,
    rationale:
      mat.rationale ||
      `Extracted via Gemini Multimodal Structured JSON from ${file.fileName} under ISA 320 (OM ${currency} ${overallMatTarget.toLocaleString()}, PM ${perfPct.toFixed(1)}%, Trivial ${trivPct.toFixed(1)}%).`,
  };
  const matResult = calculateISA320Materiality(materiality);

  // 3. ISA 240 Journals
  const journals: JournalEntry[] = extracted.isa240_journals.map((j) => {
    const dateMatch = j.timestamp.match(/\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2})\b/);
    const timeMatch = j.timestamp.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    const drCode = j.debit_account.match(/\b([1-9]\d{3})\b/)?.[1] ?? '4010';
    const postingDate = dateMatch ? normalizeDate(dateMatch[1], reportingPeriodEnd) : reportingPeriodEnd;
    const lowerText = `${j.debit_account} ${j.credit_account} ${j.finding}`.toLowerCase();
    return {
      id: j.je_id,
      postingDate,
      postingTime: timeMatch ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}` : undefined,
      accountCode: drCode,
      accountName: j.debit_account || 'General Ledger Account',
      counterAccount: j.credit_account || 'Counter Account',
      description: j.finding || `${j.debit_account} / ${j.credit_account}`,
      amount: Math.abs(j.amount),
      direction: 'Debit',
      postedBy: j.posted_by || 'Finance User',
      isManual: true,
      isPostClose: postingDate >= reportingPeriodEnd || /post[- ]?close|23:|22:|00:|01:|year[- ]?end|top[- ]?side/i.test(`${j.timestamp} ${j.finding}`),
      isRelatedParty: /related[- ]?party|ceo|officer|shareholder|director/i.test(lowerText),
      isWireTransfer: /wire|transfer/i.test(lowerText),
      linkedAje: j.linked_aje || undefined,
      findingNote: j.finding || undefined,
    };
  });

  // 4. Bank Reconciliation
  const br = extracted.bank_reconciliation;
  const cashFromTb = fsCompiled.unrestrictedCash;
  const bankEndingBalance = br?.confirmed_bank_balance || cashFromTb;
  const ledgerEndingBalance = br?.gl_balance || cashFromTb;
  const bankConfirmationRef = br?.confirmation_ref || '';
  const bankTxs: BankTx[] = [];
  const ledgerTxs: BankTx[] = [];

  (br?.deposits_in_transit ?? []).forEach((d, idx) => {
    const txDate = normalizeDate(d.date, reportingPeriodEnd);
    ledgerTxs.push({
      id: `LD-DIT-${idx + 1}`,
      date: txDate,
      reference: d.reference || `DIT-${idx + 1}`,
      description: d.description || 'Deposit in Transit',
      amount: Math.abs(d.amount),
      isWindowDressing:
        d.is_window_dressing ??
        (txDate > reportingPeriodEnd || /window[- ]?dress|post[- ]?year|jan|cutoff/i.test(`${d.date} ${d.description}`)),
    });
  });

  (br?.outstanding_checks ?? []).forEach((c, idx) => {
    ledgerTxs.push({
      id: `LD-OUT-${idx + 1}`,
      date: normalizeDate(c.date, reportingPeriodEnd),
      reference: c.reference || `CHK-OUT-${idx + 1}`,
      description: c.description || 'Outstanding Check',
      amount: -Math.abs(c.amount),
      isStaleCheck: Boolean(c.is_stale),
    });
  });

  (br?.stale_checks ?? []).forEach((c, idx) => {
    ledgerTxs.push({
      id: `LD-STALE-${idx + 1}`,
      date: normalizeDate(c.date, reportingPeriodEnd),
      reference: c.reference || `CHK-STALE-${idx + 1}`,
      description: c.description || 'Stale Check (>180 days)',
      amount: -Math.abs(c.amount),
      isStaleCheck: true,
    });
  });

  // Filter restricted cash items so operational Payroll & Tax Escrow (1020) is NEVER treated as Restricted Cash
  const restrictedCashItems = (br?.restricted_cash_items ?? []).filter((item) => {
    const codeDigits = (item.account_code || '').replace(/[^0-9]/g, '');
    const desc = (item.description || '').toLowerCase();
    if (codeDigits === '1010' || codeDigits === '1020') return false;
    if (/payroll|tax\s*escrow|operating/i.test(desc) && !/litigation|restricted\s*cash|non[- ]?current/i.test(desc)) {
      return false;
    }
    return Math.abs(item.amount || 0) > 0;
  });
  const restrictedCashAmount =
    restrictedCashItems.length > 0
      ? restrictedCashItems.reduce((s, item) => s.plus(Math.abs(item.amount)), new Decimal(0)).toNumber()
      : fsCompiled.restrictedCashNonCurrent;
  const restrictedCashNote =
    restrictedCashItems.length > 0
      ? restrictedCashItems
          .map((i) => `Acct ${i.account_code}: ${i.description} (${formatMoney(Math.abs(i.amount), currency)})`)
          .join('; ')
      : restrictedCashAmount > 0
      ? `Restricted Cash (Acct 1030, Non-Current) excluded from Cash & Cash Equivalents under IAS 7.48.`
      : '';

  // 5. ECL Aging Matrix & Receivables
  const eclAgingMatrix: StructuredEclBucket[] = extracted.ecl_aging_matrix.map((b) => {
    const clientEcl = b.client_ecl || Number(((b.gross_ar * b.client_ecl_pct) / 100).toFixed(2));
    const auditorEcl = b.auditor_ecl || Number(((b.gross_ar * b.auditor_ecl_pct) / 100).toFixed(2));
    const shortfall = b.shortfall || Number((auditorEcl - clientEcl).toFixed(2));
    return {
      ...b,
      client_ecl: clientEcl,
      auditor_ecl: auditorEcl,
      shortfall,
    };
  });

  const receivables: ReceivableInvoice[] =
    eclAgingMatrix.length > 0
      ? eclAgingMatrix.map((b, idx) => ({
          id: `AR-BKT-${idx + 1}`,
          customer: `${b.bucket_label} Aging Stratum`,
          invoiceNumber: `ECL-BKT-${idx + 1}`,
          amount: b.gross_ar,
          daysPastDue: inferBucketDaysPastDue(b.bucket_label, idx),
        }))
      : trialBalance
          .filter((r) => r.fsCategory === 'Trade Receivables' && !/allowance|ecl|doubtful/i.test(r.accountName))
          .map((r, idx) => ({
            id: `AR-TB-${idx + 1}`,
            customer: r.accountName,
            invoiceNumber: `GL-${r.accountCode}`,
            amount: r.debit,
            daysPastDue: 0,
          }));

  const bookedArAllowance =
    eclAgingMatrix.length > 0
      ? eclAgingMatrix.reduce((s, b) => s.plus(b.client_ecl), new Decimal(0)).toDecimalPlaces(2).toNumber()
      : trialBalance
          .filter((r) => r.fsCategory === 'Trade Receivables' && /allowance|ecl|doubtful/i.test(r.accountName))
          .reduce((s, r) => s.plus(r.credit).minus(r.debit), new Decimal(0))
          .abs()
          .toNumber();

  // 6. Unrecorded Liabilities / Payables
  const unrecordedLiabilities: StructuredUnrecordedLiability[] = extracted.unrecorded_liabilities;
  const payables: PayableInvoice[] = unrecordedLiabilities.map((u, idx) => ({
    id: `AP-UNR-${idx + 1}`,
    supplier: u.supplier,
    invoiceNumber: u.invoice_number || `UNR-${idx + 1}`,
    invoiceDate: normalizeDate(u.payment_date, reportingPeriodEnd),
    amount: Math.abs(u.amount),
    daysPastDue: 0,
    paidAfterPeriodEnd: true,
    servicePeriodPriorToCutoff: true,
  }));

  // 7. Inventory & Fixed Assets (NEVER mistake book_value for misstatement_amount)
  const inventoryFixedAssets: StructuredInventoryFixedAsset[] = extracted.inventory_and_fixed_assets;
  const inventory: InventoryItem[] = [];
  const fixedAssets: FixedAssetItem[] = [];
  let inventoryShrinkageAmount = 0;
  let inventoryIdleWipAmount = 0;
  let prematureRdCapitalizationAmount = 0;
  const inventoryNotes: string[] = [];
  const fixedAssetNotes: string[] = [];

  for (const item of inventoryFixedAssets) {
    const label = `${item.account_code} ${item.category} ${item.finding}`.toLowerCase();
    const mis = Math.abs(item.misstatement_amount || 0);
    const isInv =
      /^12\d{2}/.test(item.account_code) ||
      /raw\s*material|finished\s*good|wip|work[- ]?in[- ]?progress|inventory|nrv|shrinkage/.test(label);
    if (isInv) {
      inventoryNotes.push(
        `${item.account_code ? `Acct ${item.account_code} ` : ''}${item.category}: Book Value ${currency} ${item.book_value.toLocaleString()} | Misstatement ${currency} ${mis.toLocaleString()} (${item.finding}${item.linked_aje ? `, ${item.linked_aje}` : ''})`
      );
      if (/shrinkage|shortage|count\s*variance/.test(label)) {
        inventoryShrinkageAmount += mis;
      } else if (/wip|idle\s*labor|idle\s*capacity|overhead/.test(label)) {
        inventoryIdleWipAmount += mis;
      } else {
        inventory.push({
          sku: item.account_code || `INV-${inventory.length + 1}`,
          description: `${item.category}${item.finding ? ` — ${item.finding}` : ''}`,
          quantity: 1,
          unitCost: item.book_value > 0 ? item.book_value : mis,
          nrvPerUnit: Math.max(0, (item.book_value > 0 ? item.book_value : mis) - mis),
          daysSinceLastMovement: mis > 0 ? 220 : 45,
        });
      }
    } else {
      fixedAssetNotes.push(
        `${item.account_code ? `Acct ${item.account_code} ` : ''}${item.category}: Book Value ${currency} ${item.book_value.toLocaleString()} | Misstatement ${currency} ${mis.toLocaleString()} (${item.finding}${item.linked_aje ? `, ${item.linked_aje}` : ''})`
      );
      if (/r&d|research|ias\s*38|intangible|development/.test(label)) {
        prematureRdCapitalizationAmount += mis;
      } else {
        fixedAssets.push({
          assetId: item.account_code || `FA-${fixedAssets.length + 1}`,
          name: `${item.category}${item.finding ? ` (${item.finding})` : ''}`,
          category: 'Property, Plant & Equipment',
          cost: item.book_value > 0 ? item.book_value : mis,
          residualValue: 0,
          usefulLifeYears: 5,
          method: 'Straight-Line',
          accumulatedDepOpening: 0,
          clientDepRecorded: 0,
        });
      }
    }
  }

  // 8. Structured Audit Adjustments (AJE-01..N) — Preserve exact Booked vs Unadjusted status & balanced double-entry lines
  const structuredAjes: StructuredAjeItem[] = [];
  const findings: AuditFinding[] = [];

  // Fallback: if no explicit audit_adjustments rows were printed in the document, synthesize from parsed schedule exceptions
  const effectiveAjeRows = [...extracted.audit_adjustments];
  if (effectiveAjeRows.length === 0) {
    let synIdx = 1;
    const nextSynId = () => `AJE-${String(synIdx++).padStart(2, '0')}`;
    const windowDressingTotal = ledgerTxs
      .filter((t) => t.isWindowDressing)
      .reduce((s, t) => s + Math.abs(t.amount), 0);
    if (windowDressingTotal > 0) {
      effectiveAjeRows.push({
        aje_id: nextSynId(),
        area: 'Cash Cutoff (Window-Dressing DIT)',
        standard: 'IAS 7 / ISA 505',
        description: 'Reverse post-year-end deposit in transit back to Trade Receivables.',
        debit_account: '1110 Trade Receivables',
        credit_account: '1010 Operating Cash',
        amount: windowDressingTotal,
        pbt_impact: 0,
        revenue_impact: 0,
        cogs_impact: 0,
        opex_impact: 0,
        cash_impact: -windowDressingTotal,
        unrecorded_payables_cash_impact: 0,
        client_status: 'Unadjusted',
      });
    }
    const staleChecksTotal = ledgerTxs
      .filter((t) => t.isStaleCheck)
      .reduce((s, t) => s + Math.abs(t.amount), 0);
    if (staleChecksTotal > 0) {
      effectiveAjeRows.push({
        aje_id: nextSynId(),
        area: 'Stale Checks (>180 Days)',
        standard: 'IAS 7 / IAS 32',
        description: 'Reclassify unpresented stale checks >180 days from Cash to Accrued Liabilities.',
        debit_account: '1010 Operating Cash',
        credit_account: '2110 Accrued Liabilities',
        amount: staleChecksTotal,
        pbt_impact: 0,
        revenue_impact: 0,
        cogs_impact: 0,
        opex_impact: 0,
        cash_impact: staleChecksTotal,
        unrecorded_payables_cash_impact: 0,
        client_status: 'Unadjusted',
      });
    }
    const synEclShortfall = eclAgingMatrix.reduce((s, b) => s + Math.max(0, b.shortfall), 0);
    if (synEclShortfall > 0) {
      effectiveAjeRows.push({
        aje_id: nextSynId(),
        area: 'IFRS 9 Expected Credit Loss Shortfall',
        standard: 'IFRS 9',
        description: 'Increase lifetime Expected Credit Loss allowance to match auditor aging matrix.',
        debit_account: '6310 Bad Debt & ECL Expense',
        credit_account: '1120 Allowance for Expected Credit Losses',
        amount: synEclShortfall,
        pbt_impact: -synEclShortfall,
        revenue_impact: 0,
        cogs_impact: 0,
        opex_impact: synEclShortfall,
        cash_impact: 0,
        unrecorded_payables_cash_impact: 0,
        client_status: 'Unadjusted',
      });
    }
    const synUnrecAp = unrecordedLiabilities.reduce((s, u) => s + Math.abs(u.amount), 0);
    if (synUnrecAp > 0) {
      effectiveAjeRows.push({
        aje_id: nextSynId(),
        area: 'Unrecorded Supplier Liabilities',
        standard: 'IAS 37 / ISA 500',
        description: 'Accrue prior-period supplier invoices identified in subsequent disbursements testing.',
        debit_account: '6210 General & Administrative Expenses',
        credit_account: '2010 Trade Payables',
        amount: synUnrecAp,
        pbt_impact: -synUnrecAp,
        revenue_impact: 0,
        cogs_impact: 0,
        opex_impact: synUnrecAp,
        cash_impact: 0,
        unrecorded_payables_cash_impact: synUnrecAp,
        client_status: 'Unadjusted',
      });
    }
    for (const invItem of inventoryFixedAssets) {
      const mis = Math.abs(invItem.misstatement_amount || 0);
      if (mis <= 0) continue;
      const isPpe = invItem.type === 'ppe_repairs' || /^15|^16|^18/.test(invItem.account_code || '');
      effectiveAjeRows.push({
        aje_id: nextSynId(),
        area: invItem.category,
        standard: isPpe ? 'IAS 16 / IAS 38' : 'IAS 2',
        description: invItem.finding || `${invItem.category} valuation adjustment`,
        debit_account: isPpe ? '6210 Repairs & Maintenance Expense' : '5010 Cost of Sales',
        credit_account: invItem.account_code ? `${invItem.account_code} ${invItem.category}` : isPpe ? '1510 PPE' : '1210 Inventory',
        amount: mis,
        pbt_impact: -mis,
        revenue_impact: 0,
        cogs_impact: isPpe ? 0 : mis,
        opex_impact: isPpe ? mis : 0,
        cash_impact: 0,
        unrecorded_payables_cash_impact: 0,
        client_status: 'Unadjusted',
      });
    }
  }

  for (const aje of effectiveAjeRows) {
    const isBooked = aje.client_status === 'Booked';
    const amt = new Decimal(Math.abs(aje.amount || Math.abs(aje.pbt_impact) || 0)).toDecimalPlaces(2).toNumber();
    const ajeContextHint = `${aje.area || ''} ${aje.description || ''}`.trim();
    const debitAcct = resolveAccountSpecFromTb(
      aje.debit_account,
      trialBalance,
      {
        code: '6390',
        name: aje.debit_account || 'Operating Expenses',
        cat: 'Operating Expenses',
      },
      ajeContextHint
    );
    const creditAcct = resolveAccountSpecFromTb(
      aje.credit_account,
      trialBalance,
      {
        code: '2110',
        name: aje.credit_account || 'Accrued Liabilities',
        cat: 'Other Current Liabilities',
      },
      ajeContextHint
    );

    // IAS 1.74 Debt Reclassification Guard: NEVER credit 2150 Deferred Revenue / Contract Liabilities
    // or any unrelated non-debt liability for a covenant-breach long-term debt reclassification.
    const isIas174DebtReclassAje =
      /ias\s*1\.74|covenant.*breach|reclass.*(?:debt|loan|borrow)|event\s*of\s*default/i.test(ajeContextHint) &&
      (debitAcct.cat === 'Long-Term Debt' || /long[- ]?term\s*(?:debt|loan|facility)|term\s*loan/i.test(debitAcct.name));
    const effectiveCreditAcct =
      isIas174DebtReclassAje &&
      (/deferred\s*rev|contract\s*liab|unearned|tax\s*pay|payroll|accrued\s*exp/i.test(creditAcct.name) ||
        creditAcct.cat === 'Other Current Liabilities')
        ? {
            code: '2410',
            name: 'Current Portion of Long-Term Debt (Default)',
            cat: 'Short-Term Borrowings' as FsCategory,
          }
        : creditAcct;

    // Compute signed P&L impacts deterministically from debit/credit FS categories when not explicitly populated
    let revImpact = aje.revenue_impact || 0;
    let cogsImpact = aje.cogs_impact || 0;
    let opexImpact = aje.opex_impact || 0;
    let pbtImpact = aje.pbt_impact || 0;
    let cashImpact = aje.cash_impact || 0;

    if (revImpact === 0 && cogsImpact === 0 && opexImpact === 0 && pbtImpact !== 0) {
      if (debitAcct.cat === 'Revenue' || creditAcct.cat === 'Revenue') {
        revImpact = pbtImpact;
      } else if (debitAcct.cat === 'Cost of Sales' || creditAcct.cat === 'Cost of Sales') {
        cogsImpact = -pbtImpact;
      } else {
        opexImpact = -pbtImpact;
      }
    }
    if (pbtImpact === 0 && (revImpact !== 0 || cogsImpact !== 0 || opexImpact !== 0)) {
      pbtImpact = revImpact - cogsImpact - opexImpact;
    }
    if (cashImpact === 0) {
      if (debitAcct.cat === 'Cash & Equivalents' && creditAcct.cat !== 'Cash & Equivalents') {
        cashImpact = amt;
      } else if (creditAcct.cat === 'Cash & Equivalents' && debitAcct.cat !== 'Cash & Equivalents') {
        cashImpact = -amt;
      }
    }

    // Build balanced double-entry lines; when Revenue cutoff reversal also carries a COGS reversal
    // (revImpact < 0 && cogsImpact < 0), emit BOTH balanced pairs so Final Fixing Studio hits exact PBT!
    let lines: AuditAdjustmentLine[] = [];
    if (revImpact < 0 && cogsImpact < 0) {
      const revMag = new Decimal(Math.abs(revImpact)).toDecimalPlaces(2).toNumber();
      const cogsMag = new Decimal(Math.abs(cogsImpact)).toDecimalPlaces(2).toNumber();
      const invSpec = resolveAccountSpecFromTb('1210 Inventory', trialBalance, {
        code: '1210',
        name: 'Inventory',
        cat: 'Inventory',
      });
      const cogsSpec = resolveAccountSpecFromTb('5010 Cost of Sales', trialBalance, {
        code: '5010',
        name: 'Cost of Sales',
        cat: 'Cost of Sales',
      });
      lines = [
        ...makeBalancedAdjustment(debitAcct, effectiveCreditAcct, revMag),
        ...makeBalancedAdjustment(invSpec, cogsSpec, cogsMag),
      ];
    } else if (amt > 0) {
      lines = makeBalancedAdjustment(debitAcct, effectiveCreditAcct, amt);
    }

    const isReclass =
      Math.abs(pbtImpact) < 0.01 &&
      (debitAcct.cat === 'Restricted Cash (Non-Current)' ||
        debitAcct.cat === 'Long-Term Debt' ||
        /reclass|ias\s*1\.74|restricted|stale\s*check/i.test(`${aje.area} ${aje.standard} ${aje.description}`));

    const glAccounts = Array.from(new Set(lines.map((l) => l.accountCode).concat([debitAcct.code, effectiveCreditAcct.code]).filter(Boolean)));
    const fixCategory: AuditFinding['fixCategory'] = /covenant|ias\s*1\.74|default/i.test(`${aje.area} ${aje.standard} ${aje.description}`)
      ? 'Disclosure & Covenant'
      : isReclass
      ? 'Reclassification'
      : /cutoff|cut-?off|window[- ]?dress|unrecorded/i.test(`${aje.area} ${aje.description}`)
      ? 'Cutoff Reversal'
      : /ecl|ifrs\s*9|nrv|inventory|ias\s*2|provision|allowance/i.test(`${aje.area} ${aje.standard} ${aje.description}`)
      ? 'Provision Update'
      : 'Journal Adjustment';

    const evidenceRef =
      /revenue|journal|isa\s*240/i.test(`${aje.area} ${aje.standard}`)
        ? 'WP-E10'
        : /cash|bank|ias\s*7/i.test(`${aje.area} ${aje.standard}`)
        ? 'WP-H10'
        : /receivable|ecl|ifrs\s*9/i.test(`${aje.area} ${aje.standard}`)
        ? 'WP-I10'
        : /payable|unrecorded|liabilit/i.test(`${aje.area} ${aje.standard}`)
        ? 'WP-J10'
        : /inventory|ias\s*2|wip|shrinkage/i.test(`${aje.area} ${aje.standard}`)
        ? 'WP-K10'
        : /fixed|ppe|r&d|ias\s*16|ias\s*38/i.test(`${aje.area} ${aje.standard}`)
        ? 'WP-L10'
        : 'WP-O10';

    const bsDeltas = deriveBalanceSheetDeltasFromLines(lines);

    structuredAjes.push({
      id: aje.aje_id,
      title: aje.description || `${aje.area} Adjustment`,
      standardRef: aje.standard || 'IFRS / ISA',
      status: isBooked ? 'Booked' : 'Unbooked',
      revenueImpact: revImpact,
      cogsImpact,
      opexImpact,
      pbtImpact,
      cashImpact: bsDeltas.hasCashLine ? bsDeltas.cashImpact : cashImpact,
      unrecordedPayablesCashImpact: aje.unrecorded_payables_cash_impact || 0,
      arImpact: bsDeltas.arImpact,
      inventoryImpact: bsDeltas.inventoryImpact,
      otherCurrentAssetsImpact: bsDeltas.otherCurrentAssetsImpact,
      restrictedCashImpact: bsDeltas.restrictedCashImpact,
      nonCurrentAssetsImpact: bsDeltas.nonCurrentAssetsImpact,
      apImpact: bsDeltas.apImpact,
      otherCurrentLiabImpact: bsDeltas.otherCurrentLiabImpact,
      glAccounts,
      rationale: aje.description || `${aje.area} (${aje.standard})`,
      adjustmentLines: lines,
    });

    const impactForFinding = Math.abs(pbtImpact) > 0 ? Math.abs(pbtImpact) : amt;
    const drLegSummary = lines
      .filter((l) => l.debit > 0)
      .map((l) => `Dr ${l.accountCode} ${l.accountName} ${formatMoney(l.debit, currency)}`)
      .join(' + ');
    const crLegSummary = lines
      .filter((l) => l.credit > 0)
      .map((l) => `Cr ${l.accountCode} ${l.accountName} ${formatMoney(l.credit, currency)}`)
      .join(' + ');
    const proposedJournalText =
      drLegSummary && crLegSummary
        ? `${drLegSummary} / ${crLegSummary}`
        : `Dr ${debitAcct.code} ${debitAcct.name} ${formatMoney(amt, currency)} / Cr ${effectiveCreditAcct.code} ${effectiveCreditAcct.name} ${formatMoney(amt, currency)}`;

    findings.push({
      id: aje.aje_id,
      title: `${aje.aje_id}: ${aje.area}${aje.description ? ` — ${aje.description}` : ''}`,
      standardRef: aje.standard || 'IFRS / ISA',
      riskClassification:
        impactForFinding >= matResult.performanceMateriality || fixCategory === 'Disclosure & Covenant'
          ? 'High'
          : impactForFinding >= matResult.clearlyTrivialThreshold
          ? 'Medium'
          : 'Low',
      rootCause: aje.description || `${aje.area} exception identified under ${aje.standard}.`,
      financialImpact: impactForFinding,
      proposedAdjustment: proposedJournalText,
      proposedFixSummary: `Post ${aje.aje_id} (${aje.standard}): ${proposedJournalText}.`,
      fixCategory,
      affectedAccounts: Array.from(new Set(lines.map((l) => `${l.accountCode} ${l.accountName}`))),
      adjustmentLines: lines,
      managementResponse: isBooked
        ? 'Booked by management in Adjusted Draft financial statements.'
        : 'Unadjusted by management — carried on Summary of Unadjusted Differences (SUD).',
      status: isBooked ? 'Adjusted' : 'Open',
      isBooked,
      evidenceRef,
    });
  }

  // 9. Covenants & Dual-Column / 3-Column Compiled Financial Statements
  const cov = extracted.covenants_and_completion;
  const ltDebtFromTb = trialBalance
    .filter((r) => r.fsCategory === 'Long-Term Debt')
    .reduce((s, r) => s.plus(r.credit).minus(r.debit), new Decimal(0))
    .abs()
    .toNumber();
  const unrecApTotal =
    unrecordedLiabilities.reduce((s, u) => s.plus(u.amount), new Decimal(0)).toNumber() ||
    cov?.unrecorded_payables_total ||
    0;

  const covenantInputs: LoanCovenantInput = {
    minInterestCoverage: cov?.min_interest_coverage ?? undefined,
    minUnrestrictedCash: cov?.min_cash ?? undefined,
    maxDebtToEquity: cov?.max_debt_to_equity ?? undefined,
    relatedPartyProhibition: Boolean(cov?.related_party_restriction),
    unauthorizedRelatedPartyLoanAmount: cov?.unauthorized_officer_loan_amount || undefined,
    unauthorizedRelatedPartyDescription:
      cov?.unauthorized_officer_loan_description ||
      (cov?.unauthorized_officer_loan_amount
        ? `Unauthorized officer/CEO loan of ${currency} ${cov.unauthorized_officer_loan_amount.toLocaleString()} violates ${cov.lender_name || 'lender'} negative covenant.`
        : undefined),
    unrecordedPayablesCashClaim: unrecApTotal || undefined,
    longTermDebtSubjectToCovenant: cov?.long_term_debt_amount || ltDebtFromTb || undefined,
  };

  const financialDataset = buildFinancialDatasetFromTrialBalance(
    trialBalance,
    {
      entityName,
      periodLabel: displayPeriodLabel,
      priorPeriodLabel: `FY ${Number(reportingPeriodEnd.slice(0, 4)) - 1}`,
      currency,
      dataSource: 'uploaded-pack',
    },
    {
      depreciationAmortization: cov?.total_da && cov.total_da > 0 ? cov.total_da : undefined,
      hasCustomerConcentrationData: false,
    },
    fsCompiled
  );

  const dualColumnAnalysis = runDualColumnAuditAnalysis({
    unadjustedDataset: financialDataset,
    ajes: structuredAjes,
    covenants: covenantInputs,
    overallMateriality: matResult.overallMateriality,
    performanceMateriality: matResult.performanceMateriality,
  });

  const covenantBreaches: CovenantBreachNote[] = dualColumnAnalysis.covenantEvaluation.tests
    .filter((t) => t.status === 'Breach' || t.status === 'Event of Default')
    .map((t, idx) => ({
      id: `COV-${idx + 1}`,
      covenant: `${cov?.lender_name ? `${cov.lender_name}: ` : ''}${t.name}`,
      required: t.thresholdLabel,
      actual: `${t.adjustedValue} (${t.status})`,
      severity: 'High',
      remediationNote: t.detail,
    }));

  // 3-column compiled financial statements directly from TB + balanced AJE lines
  const bookedLines = structuredAjes
    .filter((a) => a.status === 'Booked')
    .flatMap((a) => a.adjustmentLines ?? []);
  const allAjeLines = structuredAjes.flatMap((a) => a.adjustmentLines ?? []);
  const bookedDraftTb = applyAuditAdjustmentsToTrialBalance(trialBalance, bookedLines);
  const fullyAdjustedTb = applyAuditAdjustmentsToTrialBalance(trialBalance, allAjeLines);
  const hasExplicitDebtReclassAje = allAjeLines.some(
    (l) => l.fsCategory === 'Long-Term Debt' && l.debit > 0
  );
  const shouldReclassDebt =
    !hasExplicitDebtReclassAje &&
    (dualColumnAnalysis.covenantEvaluation.hasEventOfDefault ||
      dualColumnAnalysis.covenantEvaluation.hasCovenantBreach);

  const bookedDraftFs = compileFinancialStatements(bookedDraftTb);
  const fullyAdjustedFs = compileFinancialStatements(fullyAdjustedTb, {
    reclassifyDebtToCurrent: shouldReclassDebt,
  });

  // 10. Sampling Population & Working Papers
  const samplingPop: PopulationItem[] =
    receivables.length >= 2
      ? receivables.map((r) => ({
          id: r.id,
          reference: r.invoiceNumber,
          description: `${r.customer} (${r.daysPastDue}d past due)`,
          amount: r.amount,
          stratum: r.daysPastDue > 60 ? 'High Risk (>60d)' : 'Standard',
        }))
      : trialBalance.map((r, i) => ({
          id: `TB-POP-${i + 1}`,
          reference: r.accountCode,
          description: `${r.accountName} (${r.fsCategory})`,
          amount: Math.max(r.debit, r.credit),
          stratum: r.fsCategory,
        }));

  const wpDate = nowIso.slice(0, 10);
  const openCountFor = (ref: string) => findings.filter((f) => f.evidenceRef === ref && f.status !== 'Adjusted').length;
  const eclTotalAuditor = eclAgingMatrix.reduce((s, b) => s + b.auditor_ecl, 0);
  const eclTotalShortfall = eclAgingMatrix.reduce((s, b) => s + b.shortfall, 0);

  const workingPapers: WorkingPaper[] = [
    {
      id: `WP-PDF-B10-${file.id.slice(-4)}`,
      refCode: 'WP-B10',
      title: 'Planning & ISA 320 Materiality Determination',
      isaRef: 'ISA 315 / ISA 320',
      preparerUid: 'u-prep',
      preparerName,
      reviewerUid: 'u-rev',
      reviewerName: managerName,
      status: 'Reviewed & Approved',
      conclusion: `OM ${formatMoney(matResult.overallMateriality, currency)} | PM ${formatMoney(matResult.performanceMateriality, currency)} | Trivial ${formatMoney(matResult.clearlyTrivialThreshold, currency)}${matResult.specificMateriality > 0 ? ` | Specific ${formatMoney(matResult.specificMateriality, currency)}` : ''}.`,
      evidenceRefs: [file.fileName],
      reviewNotes: ['Extracted via Multimodal Gemini Structured JSON schema.'],
      updatedAt: wpDate,
    },
    {
      id: `WP-PDF-C10-${file.id.slice(-4)}`,
      refCode: 'WP-C10',
      title: 'Trial Balance Reconciliation & 3-Column FS Compilation',
      isaRef: 'ISA 500 / IAS 1',
      preparerUid: 'u-prep',
      preparerName,
      reviewerUid: 'u-rev',
      reviewerName: managerName,
      status: tbVal.isBalanced ? 'Ready for Review' : 'Draft',
      conclusion: `${trialBalance.length} GL accounts mapped (${fsCompiled.bridgeIntegrity.unmappedAccountCodes.length} unmapped); Variance ${formatMoney(tbVal.difference, currency)}.`,
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
    {
      id: `WP-PDF-E10-${file.id.slice(-4)}`,
      refCode: 'WP-E10',
      title: 'ISA 240 Journal Entry Fraud & Override Testing',
      isaRef: 'ISA 240',
      preparerUid: 'u-prep',
      preparerName,
      reviewerUid: 'u-rev',
      reviewerName: managerName,
      status: openCountFor('WP-E10') === 0 ? 'Ready for Review' : 'Draft',
      conclusion: `Tested ${journals.length} high-risk journal entries linked to audit adjustments.`,
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
    {
      id: `WP-PDF-H10-${file.id.slice(-4)}`,
      refCode: 'WP-H10',
      title: 'Cash & Bank Confirmation, Cutoff & Restricted Cash',
      isaRef: 'ISA 505 / IAS 7',
      preparerUid: 'u-prep',
      preparerName,
      reviewerUid: 'u-rev',
      reviewerName: managerName,
      status: openCountFor('WP-H10') === 0 ? 'Ready for Review' : 'Draft',
      conclusion: `Confirmed Bank ${formatMoney(bankEndingBalance, currency)} (${bankConfirmationRef || 'Confirmed'}) vs GL ${formatMoney(ledgerEndingBalance, currency)}; Restricted Cash ${formatMoney(restrictedCashAmount, currency)}.`,
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
    {
      id: `WP-PDF-I10-${file.id.slice(-4)}`,
      refCode: 'WP-I10',
      title: 'IFRS 9 Expected Credit Loss (ECL) Aging Matrix',
      isaRef: 'IFRS 9 / ISA 540',
      preparerUid: 'u-prep',
      preparerName,
      reviewerUid: 'u-rev',
      reviewerName: managerName,
      status: openCountFor('WP-I10') === 0 ? 'Ready for Review' : 'Draft',
      conclusion: `Auditor ECL ${formatMoney(eclTotalAuditor, currency)} vs Client ECL ${formatMoney(bookedArAllowance, currency)} (Shortfall ${formatMoney(eclTotalShortfall, currency)}).`,
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
    {
      id: `WP-PDF-J10-${file.id.slice(-4)}`,
      refCode: 'WP-J10',
      title: 'Accounts Payable Cutoff & Unrecorded Liabilities',
      isaRef: 'IAS 37 / ISA 500',
      preparerUid: 'u-prep',
      preparerName,
      reviewerUid: 'u-rev',
      reviewerName: managerName,
      status: openCountFor('WP-J10') === 0 ? 'Ready for Review' : 'Draft',
      conclusion: `Identified ${unrecordedLiabilities.length} unrecorded supplier liability items totaling ${formatMoney(unrecApTotal, currency)}.`,
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
    {
      id: `WP-PDF-K10-${file.id.slice(-4)}`,
      refCode: 'WP-K10',
      title: 'IAS 2 Inventory Valuation, Shrinkage & WIP Overhead',
      isaRef: 'IAS 2 / ISA 501',
      preparerUid: 'u-prep',
      preparerName,
      reviewerUid: 'u-rev',
      reviewerName: managerName,
      status: openCountFor('WP-K10') === 0 ? 'Ready for Review' : 'Draft',
      conclusion: `Evaluated ${inventoryFixedAssets.length} inventory & fixed asset schedules; shrinkage ${formatMoney(inventoryShrinkageAmount, currency)}, idle WIP ${formatMoney(inventoryIdleWipAmount, currency)}.`,
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
    {
      id: `WP-PDF-O10-${file.id.slice(-4)}`,
      refCode: 'WP-O10',
      title: 'Completion, Loan Covenants (IAS 1.74) & Audit Opinion (ISA 705)',
      isaRef: 'ISA 450 / ISA 705 / IAS 1.74',
      preparerUid: 'u-prep',
      preparerName,
      reviewerUid: 'u-rev',
      reviewerName: partnerName,
      status: 'Draft',
      conclusion: `${dualColumnAnalysis.bookedAjes.length} Booked AJEs (${formatMoney(dualColumnAnalysis.bookedPbtImpact, currency)}) vs ${dualColumnAnalysis.unbookedAjes.length} Unadjusted SUD (${formatMoney(dualColumnAnalysis.unbookedSudPbtImpact, currency)}). ${dualColumnAnalysis.covenantEvaluation.opinionTrigger}.`,
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
  ];

  const domainCoverage: IngestionHealthReport['domainCoverage'] = [
    { domain: 'Trial Balance & GL', rowsParsed: trialBalance.length, status: trialBalance.length > 0 ? 'Parsed' : 'Not Present' },
    { domain: 'Journal Entries (ISA 240)', rowsParsed: journals.length, status: journals.length > 0 ? 'Parsed' : 'Not Present' },
    { domain: 'Bank & Cash Cutoff (IAS 7)', rowsParsed: ledgerTxs.length + restrictedCashItems.length, status: br ? 'Parsed' : 'Not Present' },
    { domain: 'AR Ageing & ECL (IFRS 9)', rowsParsed: eclAgingMatrix.length, status: eclAgingMatrix.length > 0 ? 'Parsed' : 'Not Present' },
    { domain: 'AP & Unrecorded Liabilities (IAS 37)', rowsParsed: unrecordedLiabilities.length, status: unrecordedLiabilities.length > 0 ? 'Parsed' : 'Not Present' },
    { domain: 'Inventory & Fixed Assets (IAS 2/16/38)', rowsParsed: inventoryFixedAssets.length, status: inventoryFixedAssets.length > 0 ? 'Parsed' : 'Not Present' },
    { domain: 'AJEs / SUD & Loan Covenants', rowsParsed: structuredAjes.length + dualColumnAnalysis.covenantEvaluation.tests.length, status: structuredAjes.length > 0 ? 'Parsed' : 'Not Present' },
  ];

  const ingestionHealth: IngestionHealthReport = {
    sourceFileName: file.fileName,
    fileFormat: 'PDF (MULTIMODAL JSON)',
    parsedAt: nowIso,
    totalRowsParsed:
      trialBalance.length +
      journals.length +
      ledgerTxs.length +
      eclAgingMatrix.length +
      unrecordedLiabilities.length +
      inventoryFixedAssets.length +
      structuredAjes.length,
    trialBalanceRows: trialBalance.length,
    mappedAccountsCount: trialBalance.length - fsCompiled.bridgeIntegrity.unmappedAccountCodes.length,
    unmappedAccountsCount: fsCompiled.bridgeIntegrity.unmappedAccountCodes.length,
    unmappedAccountCodes: fsCompiled.bridgeIntegrity.unmappedAccountCodes,
    totalDebits: tbVal.totalDebits,
    totalCredits: tbVal.totalCredits,
    debitCreditVariance: tbVal.difference,
    isBalanced: tbVal.isBalanced,
    bridgeIntegrity: fsCompiled.bridgeIntegrity,
    domainCoverage,
    missingOrAmbiguousFields: fsCompiled.bridgeIntegrity.errors,
  };

  const extractedCounts: AuditPackExtractedCounts = {
    trialBalanceRows: trialBalance.length,
    journals: journals.length,
    bankItems: ledgerTxs.length + restrictedCashItems.length,
    receivables: eclAgingMatrix.length || receivables.length,
    payables: payables.length,
    inventoryItems: inventoryFixedAssets.length,
    fixedAssets: fixedAssets.length,
    covenantBreaches: covenantBreaches.length,
    findings: findings.length,
    structuredAjes: structuredAjes.length,
  };

  return {
    sourceFileId: file.id,
    sourceFileName: file.fileName,
    parsedAt: nowIso,
    parseConfidencePct: tbVal.isBalanced ? 99 : 94,
    extractedCounts,
    ingestionHealth,
    parsingNotes: [
      `Multimodal Structured JSON Extraction (${file.extractionEngine || 'Gemini Schema'}) completed: ${trialBalance.length} GL accounts (${tbVal.isBalanced ? 'Balanced 0.00 variance' : `Variance ${formatMoney(tbVal.difference, currency)}`}), ${structuredAjes.length} AJEs (${dualColumnAnalysis.bookedAjes.length} Booked, ${dualColumnAnalysis.unbookedAjes.length} Unadjusted), ${eclAgingMatrix.length} ECL buckets, ${journals.length} ISA 240 journals.`,
    ],
    client,
    engagement,
    materiality,
    trialBalance,
    journals,
    samplingPop,
    bankEndingBalance,
    ledgerEndingBalance,
    bankConfirmationRef,
    bankTxs,
    ledgerTxs,
    restrictedCashAmount,
    restrictedCashNote,
    receivables,
    bookedArAllowance,
    eclAgingMatrix,
    payables,
    unrecordedLiabilities,
    inventory,
    inventoryShrinkageAmount,
    inventoryIdleWipAmount,
    inventoryNotes,
    fixedAssets,
    prematureRdCapitalizationAmount,
    fixedAssetNotes,
    inventoryFixedAssets,
    covenantBreaches,
    covenantInputs,
    structuredAjes,
    financialDataset,
    dualColumnAnalysis,
    bookedDraftFs,
    fullyAdjustedFs,
    engagementRiskMeta: {
      overallRisk: meta.overall_risk || 'High',
      managementBonusTriggers: meta.management_bonus_triggers || '',
      lenderName: cov?.lender_name || 'Syndicated Lender',
      specificMateriality: matResult.specificMateriality,
      extractionEngine: file.extractionEngine || 'Gemini Multimodal Structured JSON',
    },
    workingPapers,
    findings,
  };
}

export function parseAuditPackFromFile(file: ParsedWorkspaceFile): ParsedAuditPack {
  // Priority 1: Use strict Multimodal Structured PDF JSON extraction whenever present
  if (file.structuredPdfData && (file.structuredPdfData.trial_balance.length > 0 || file.structuredPdfData.audit_adjustments.length > 0)) {
    return buildAuditPackFromStructuredPdf(file.structuredPdfData, file);
  }

  // HARD GUARD: NEVER silently fall back to fragile regex text-scraping for PDF files!
  if (file.ext === 'pdf') {
    throw new PdfMultimodalExtractionError(
      file.fileName,
      `Structured multimodal JSON extraction is required for PDF "${file.fileName}". Silent regex PDF scraping is disabled to prevent corrupted or $0.00 balances — click "Retry Extraction" or upload a CSV/XLSX Trial Balance.`,
      422,
      true
    );
  }

  const text = file.rawText || '';
  const nowIso = new Date().toISOString();
  const parsingNotes: string[] = [];

  // 1. Engagement & Entity Metadata (Strictly from uploaded file — ZERO demo leakage)
  const entityMatch =
    text.match(/(?:entity|client|company|auditee|organization)\s*(?:name)?\s*[:=-]\s*([^\n|]{3,72})/i) ??
    text.match(/^#\s+([^\n]{3,72})/m);
  const entityName = entityMatch
    ? entityMatch[1].replace(/\b(audit\s*pack|statutory\s*audit|trial\s*balance)\b/gi, '').trim() || cleanEntityFromFilename(file.fileName)
    : cleanEntityFromFilename(file.fileName);

  const engRefMatch = text.match(/(?:engagement\s*(?:id|code|ref(?:erence)?)|audit\s*ref)\s*[:=-]\s*([A-Z0-9-]{4,36})/i);
  const sanitizedSlug = entityName.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'ENT';
  const engagementRef = engRefMatch ? engRefMatch[1].trim() : `AUD-${new Date().getFullYear()}-${sanitizedSlug}-01`;

  const fyeMatch = text.match(/(?:period\s*end(?:ed)?|year\s*end(?:ed)?|fye|as\s*at|reporting\s*date)\s*[:=-]?\s*([^\n|]{6,32})/i);
  const reportingPeriodEnd = normalizeDate(fyeMatch?.[1], `${new Date().getFullYear()}-12-31`);

  const currency = detectCurrency(text);
  const frameworkMatch = text.match(/\b(IFRS\s*for\s*SMEs|IFRS|US\s*GAAP|UK\s*GAAP)\b/i);
  const accountingFramework: AuditClient['accountingFramework'] =
    frameworkMatch?.[1]?.toUpperCase().includes('US GAAP')
      ? 'US GAAP'
      : frameworkMatch?.[1]?.toUpperCase().includes('SME')
      ? 'IFRS for SMEs'
      : frameworkMatch?.[1]?.toUpperCase().includes('UK')
      ? 'UK GAAP (FRS 102)'
      : 'IFRS';

  const partnerMatch = text.match(/(?:engagement\s*)?partner\s*[:=-]\s*([^\n|]{3,48})/i);
  const managerMatch = text.match(/(?:audit\s*)?(?:manager|reviewer)\s*[:=-]\s*([^\n|]{3,48})/i);
  const preparerMatch = text.match(/(?:preparer|senior\s*auditor|lead\s*auditor)\s*[:=-]\s*([^\n|]{3,48})/i);
  const industryMatch = text.match(/industry\s*[:=-]\s*([^\n|]{3,48})/i);
  const countryMatch = text.match(/(?:country|jurisdiction)\s*[:=-]\s*([^\n|]{2,40})/i);

  const clientId = `CLI-UP-${file.id.slice(-6)}`;
  const client: AuditClient = {
    id: clientId,
    name: entityName,
    registrationNumber: `REG-${sanitizedSlug}-${reportingPeriodEnd.slice(0, 4)}`,
    industry: industryMatch?.[1]?.trim() || 'Commercial & Industrial',
    country: countryMatch?.[1]?.trim() || 'Global / International',
    defaultCurrency: currency,
    accountingFramework,
    createdAt: nowIso.slice(0, 10),
  };

  const partnerName = partnerMatch?.[1]?.trim() || 'Assigned Engagement Partner';
  const managerName = managerMatch?.[1]?.trim() || 'Assigned Audit Reviewer';
  const preparerName = preparerMatch?.[1]?.trim() || 'Lead Audit Preparer';

  const engagement: AuditEngagement = {
    id: `ENG-UP-${file.id.slice(-6)}`,
    clientId,
    clientName: entityName,
    reference: engagementRef,
    reportingPeriodEnd,
    engagementType: 'Statutory Audit',
    reportingCurrency: currency,
    accountingFramework,
    auditingStandards: accountingFramework === 'US GAAP' ? 'AICPA SAS' : 'ISA (IAASB)',
    partnerName,
    managerName,
    teamMembers: [
      { name: partnerName, email: 'partner@audit-team.local', role: 'Partner' },
      { name: managerName, email: 'reviewer@audit-team.local', role: 'Reviewer' },
      { name: preparerName, email: 'preparer@audit-team.local', role: 'Preparer' },
    ],
    status: 'Fieldwork',
    createdAt: nowIso.slice(0, 10),
  };

  // 2. Trial Balance Extraction (Try text multi-section TB parser first for PDF/DOCX/TXT, or structured mapper for CSV/XLSX)
  let trialBalance: TrialBalanceRow[] = [];
  if (file.ext === 'csv' || file.ext === 'xlsx' || file.ext === 'xls') {
    trialBalance = mapParsedFileToTrialBalance(file);
  }
  if (trialBalance.length === 0) {
    trialBalance = parseTrialBalanceFromText(text);
  }
  if (trialBalance.length === 0) {
    trialBalance = mapParsedFileToTrialBalance(file);
  }

  const tbVal = validateTrialBalance(trialBalance);
  const fsCompiled = compileFinancialStatements(trialBalance);

  if (trialBalance.length > 0) {
    parsingNotes.push(
      tbVal.isBalanced
        ? `Trial Balance parsed cleanly: ${trialBalance.length} accounts balanced (${tbVal.totalDebits.toLocaleString()} Dr = ${tbVal.totalCredits.toLocaleString()} Cr, variance 0.00).`
        : `Trial Balance parsed with ${trialBalance.length} accounts and an out-of-balance variance of ${tbVal.difference.toLocaleString()}.`
    );
  }

  // 3. ISA 320 Materiality Inputs (Extracted with artifact safeguard, or derived from compiled FS)
  const rawExplicitOm = extractFirstAmountNear(text, /overall\s*materiality[^\d$€£\n]{0,30}[$€£]?\s?([\d,]+(?:\.\d{1,2})?)/i);
  const explicitPmPct = extractFirstAmountNear(text, /performance\s*materiality[^\d%\n]{0,30}(\d{2}(?:\.\d+)?)\s*%/i);
  const explicitTrivPct = extractFirstAmountNear(text, /(?:clearly\s*)?trivial[^\d%\n]{0,30}(\d{1,2}(?:\.\d+)?)\s*%/i);

  // Safeguard against tiny regex artifacts (e.g., "$5.00" or "5%" parsed as "$5") on large datasets
  const scaleRef = Math.max(fsCompiled.totalRevenue, fsCompiled.totalAssets, Math.abs(fsCompiled.profitBeforeTax));
  const minPlausibleOm = scaleRef > 100_000 ? Math.max(1000, scaleRef * 0.0005) : 1;
  const explicitOm = rawExplicitOm !== null && rawExplicitOm >= minPlausibleOm ? rawExplicitOm : null;

  let materiality: MaterialityInput;
  const totalExpenses = fsCompiled.statementOfProfitOrLoss
    .filter((l) => l.lineItem === 'Cost of Sales' || l.lineItem === 'Operating Expenses')
    .reduce((s, l) => s + Math.abs(l.currentAmount), 0);

  if (explicitOm && explicitOm > 0) {
    const omContext = text.match(/overall\s*materiality[^\n]{0,90}/i)?.[0] ?? '';
    const prefersPbt =
      fsCompiled.profitBeforeTax > 0 &&
      (/pbt|pre-?tax|profit\s*before\s*tax/i.test(omContext) ||
        Math.abs(explicitOm / fsCompiled.profitBeforeTax - 0.05) < 0.015);
    const benchmarkName: MaterialityInput['benchmark'] = prefersPbt
      ? 'Profit Before Tax'
      : fsCompiled.totalRevenue > 0
      ? 'Total Revenue'
      : 'Total Assets';
    const baseAmt = prefersPbt
      ? fsCompiled.profitBeforeTax
      : fsCompiled.totalRevenue > 0
      ? fsCompiled.totalRevenue
      : explicitOm * 100;
    const pct = Number(((explicitOm / baseAmt) * 100).toFixed(8));
    materiality = {
      benchmark: benchmarkName,
      benchmarkAmount: baseAmt,
      overallPct: pct > 0 && pct <= 25 ? pct : 5,
      performancePctOfOverall: explicitPmPct && explicitPmPct >= 40 && explicitPmPct <= 85 ? explicitPmPct : 70,
      trivialPctOfOverall: explicitTrivPct && explicitTrivPct >= 1 && explicitTrivPct <= 10 ? explicitTrivPct : 5,
      rationale: `Extracted directly from uploaded audit pack (${file.fileName}) under ISA 320.`,
    };
  } else if (fsCompiled.profitBeforeTax > 0 && fsCompiled.profitBeforeTax >= fsCompiled.totalRevenue * 0.04) {
    materiality = {
      benchmark: 'Profit Before Tax',
      benchmarkAmount: fsCompiled.profitBeforeTax,
      overallPct: 5,
      performancePctOfOverall: explicitPmPct && explicitPmPct >= 40 && explicitPmPct <= 85 ? explicitPmPct : 70,
      trivialPctOfOverall: explicitTrivPct && explicitTrivPct >= 1 && explicitTrivPct <= 10 ? explicitTrivPct : 5,
      rationale: `Derived from parsed Profit Before Tax (${currency} ${fsCompiled.profitBeforeTax.toLocaleString()}) at 5% under ISA 320.`,
    };
  } else if (fsCompiled.totalRevenue > 0) {
    materiality = {
      benchmark: 'Total Revenue',
      benchmarkAmount: fsCompiled.totalRevenue,
      overallPct: 1,
      performancePctOfOverall: explicitPmPct && explicitPmPct >= 40 && explicitPmPct <= 85 ? explicitPmPct : 70,
      trivialPctOfOverall: explicitTrivPct && explicitTrivPct >= 1 && explicitTrivPct <= 10 ? explicitTrivPct : 5,
      rationale: `Derived from parsed Total Revenue (${currency} ${fsCompiled.totalRevenue.toLocaleString()}) at 1.0% under ISA 320.`,
    };
  } else if (totalExpenses > 0) {
    materiality = {
      benchmark: 'Total Expenses',
      benchmarkAmount: totalExpenses,
      overallPct: 1,
      performancePctOfOverall: explicitPmPct && explicitPmPct >= 40 && explicitPmPct <= 85 ? explicitPmPct : 70,
      trivialPctOfOverall: explicitTrivPct && explicitTrivPct >= 1 && explicitTrivPct <= 10 ? explicitTrivPct : 5,
      rationale: `Derived from parsed Total Expenses (${currency} ${totalExpenses.toLocaleString()}) at 1.0% for cost-focused entity under ISA 320.`,
    };
  } else {
    materiality = {
      benchmark: 'Total Assets',
      benchmarkAmount: Math.max(fsCompiled.totalAssets, 100_000),
      overallPct: 1.5,
      performancePctOfOverall: 70,
      trivialPctOfOverall: 5,
      rationale: 'Derived from parsed Total Assets under ISA 320.',
    };
  }

  const matResult = calculateISA320Materiality(materiality);

  // 4. Subledger, AJE Schedule & Covenant Parsing
  const journals = parseJournalsFromFile(file, reportingPeriodEnd);
  const bankParsed = parseBankSection(file, trialBalance, reportingPeriodEnd);
  const arParsed = parseReceivablesSection(file, trialBalance);
  const payables = parsePayablesSection(file, reportingPeriodEnd);
  const invParsed = parseInventorySection(file);
  const faParsed = parseFixedAssetsSection(file);
  const covenantBreaches = parseCovenants(text);
  const parsedStructuredAjes = parseStructuredAjesFromFile(file);

  // Build ISA 530 Sampling Population strictly from parsed receivables or journals or TB revenue/expense accounts
  let samplingPop: PopulationItem[] = [];
  if (arParsed.receivables.length >= 2) {
    samplingPop = arParsed.receivables.map((r) => ({
      id: r.id,
      reference: r.invoiceNumber,
      description: `${r.customer} (${r.daysPastDue}d past due)`,
      amount: r.amount,
      stratum: r.daysPastDue > 60 ? 'High Risk (>60d)' : 'Standard',
    }));
  } else if (journals.length >= 2) {
    samplingPop = journals.map((j) => ({
      id: j.id,
      reference: j.id,
      description: `${j.accountName} — ${j.description.slice(0, 60)}`,
      amount: j.amount,
      stratum: j.isManual ? 'Manual JE' : 'Automated',
    }));
  } else {
    samplingPop = trialBalance
      .filter((r) => r.debit > 0 || r.credit > 0)
      .map((r, i) => ({
        id: `TB-POP-${i + 1}`,
        reference: r.accountCode,
        description: `${r.accountName} (${r.fsCategory})`,
        amount: Math.max(r.debit, r.credit),
        stratum: r.fsCategory,
      }));
  }

  // 5. Run Deterministic Audit Procedures & Auto-Synthesize Structured Findings
  const flaggedJournals = runISA240JournalTests(journals, matResult.performanceMateriality, reportingPeriodEnd);
  const bankRecon = reconcileBankAndLedger(
    bankParsed.bankTxs,
    bankParsed.ledgerTxs,
    bankParsed.bankEndingBalance,
    bankParsed.ledgerEndingBalance,
    5,
    {
      periodEndDate: reportingPeriodEnd,
      restrictedCashAmount: bankParsed.restrictedCashAmount,
      restrictedCashNote: bankParsed.restrictedCashNote,
    }
  );
  const arEcl = calculateIFRS9ReceivablesECL(arParsed.receivables, undefined, arParsed.bookedArAllowance);
  const apAnalysis = analyzePayables(payables);
  const invAnalysis = analyzeIAS2Inventory(invParsed.inventory, 180, {
    shrinkageAmount: invParsed.shrinkageAmount,
    idleWipOverheadAmount: invParsed.idleWipOverheadAmount,
  });
  const faAnalysis = analyzeIAS16FixedAssets(faParsed.fixedAssets, {
    prematureRdCapitalizationAmount: faParsed.prematureRdCapitalizationAmount,
  });

  const findings: AuditFinding[] = [];
  let fIdx = 1;
  const nextId = () => `FND-${String(fIdx++).padStart(2, '0')}`;
  const resolveTbAcct = (
    cat: TrialBalanceRow['fsCategory'],
    fallback: { code: string; name: string },
    opts?: { preferContra?: boolean }
  ): { code: string; name: string; cat: TrialBalanceRow['fsCategory'] } => {
    const candidates = trialBalance.filter((r) => r.fsCategory === cat);
    const hit = opts?.preferContra
      ? candidates.find((r) => /allowance|provision|accumulated|doubtful|ecl/i.test(r.accountName))
      : candidates.find((r) => !/allowance|provision|accumulated|restricted|doubtful|ecl/i.test(r.accountName)) ?? candidates[0];
    return hit ? { code: hit.accountCode, name: hit.accountName, cat } : { ...fallback, cat };
  };
  const tbCash = resolveTbAcct('Cash & Equivalents', { code: '1010', name: 'Cash & Equivalents' });
  const tbAr = resolveTbAcct('Trade Receivables', { code: '1110', name: 'Trade Receivables' });
  const tbArAllowance = resolveTbAcct('Trade Receivables', { code: '1190', name: 'Allowance for Expected Credit Losses' }, { preferContra: true });
  const tbInv = resolveTbAcct('Inventory', { code: '1210', name: 'Inventory' });
  const tbRd = resolveTbAcct('Intangible & R&D Assets', { code: '1610', name: 'Capitalized R&D / Intangible Assets' });
  const tbAp = resolveTbAcct('Trade Payables', { code: '2010', name: 'Trade Payables' });
  const tbRev = resolveTbAcct('Revenue', { code: '4010', name: 'Revenue' });

  // FND: Trial Balance Imbalance (ONLY when > 0.01)
  if (!tbVal.isBalanced && trialBalance.length > 0) {
    const absDiff = Math.abs(tbVal.difference);
    const drExcess = tbVal.difference > 0;
    findings.push({
      id: nextId(),
      title: `Trial Balance Out-of-Balance Variance (${currency} ${absDiff.toLocaleString()})`,
      standardRef: 'ISA 500 / ISA 315',
      riskClassification: 'High',
      rootCause: `Total Debits (${tbVal.totalDebits.toLocaleString()}) do not equal Total Credits (${tbVal.totalCredits.toLocaleString()}).`,
      financialImpact: absDiff,
      proposedAdjustment: drExcess
        ? `Cr Suspense / TB Clearing Account ${absDiff.toLocaleString()} (investigate source posting)`
        : `Dr Suspense / TB Clearing Account ${absDiff.toLocaleString()} (investigate source posting)`,
      proposedFixSummary: `Post temporary Trial Balance reconciliation entry to clear ${currency} ${absDiff.toLocaleString()} imbalance pending root-cause voucher verification.`,
      fixCategory: 'Journal Adjustment',
      affectedAccounts: tbVal.varianceContributors.map((v) => `${v.accountCode} ${v.accountName}`),
      adjustmentLines: drExcess
        ? [{ accountCode: '2999', accountName: 'TB Reconciliation Suspense', fsCategory: 'Other Current Liabilities', debit: 0, credit: absDiff }]
        : [{ accountCode: '1999', accountName: 'TB Reconciliation Suspense', fsCategory: 'Other Current Assets', debit: absDiff, credit: 0 }],
      managementResponse: 'Pending accounting investigation of unposted leg.',
      status: 'Open',
      evidenceRef: 'WP-C10',
    });
  }

  // FND: High-risk ISA 240 journals (after-hours / post-close / related-party / revenue cutoff)
  const highRiskJes = flaggedJournals.filter((j) => j.severity === 'High');
  highRiskJes.slice(0, 3).forEach((fj) => {
    const isRev = /revenue|sales/i.test(`${fj.entry.accountName} ${fj.entry.description}`);
    const isRd = /r&d|research|intangible|capitali/i.test(`${fj.entry.accountName} ${fj.entry.description}`);
    if (isRd && faAnalysis.prematureRdCapitalizationAmount > 0) return; // Avoid duplicating with dedicated IAS 38 finding
    findings.push({
      id: nextId(),
      title: `High-Risk Manual Journal ${fj.entry.id}${fj.entry.postingTime ? ` (${fj.entry.postingTime})` : ''} — ${fj.entry.accountName}`,
      standardRef: 'ISA 240',
      riskClassification: 'High',
      rootCause: fj.riskIndicators.join(' '),
      financialImpact: fj.entry.amount,
      proposedAdjustment: isRev
        ? `Dr Revenue ${fj.entry.amount.toLocaleString()} / Cr Trade Receivables or Deferred Revenue ${fj.entry.amount.toLocaleString()}`
        : `Reverse unsupported manual journal ${fj.entry.id} (${fj.entry.amount.toLocaleString()})`,
      proposedFixSummary: isRev
        ? `Reverse premature / unsupported manual revenue entry ${fj.entry.id} to Deferred Revenue pending IFRS 15 delivery proof.`
        : `Reverse high-risk manual entry ${fj.entry.id} pending independent authorization and source voucher.`,
      fixCategory: isRev ? 'Cutoff Reversal' : 'Journal Adjustment',
      affectedAccounts: [fj.entry.accountName, fj.entry.counterAccount],
      adjustmentLines: isRev
        ? makeBalancedAdjustment(
            tbRev,
            { code: '2310', name: 'Deferred Revenue / Contract Liability', cat: 'Other Current Liabilities' },
            fj.entry.amount
          )
        : makeBalancedAdjustment(
            { code: '6900', name: 'Operating Expenses (JE Reversal)', cat: 'Operating Expenses' },
            { code: '2390', name: 'Accrued / Suspense Reversal', cat: 'Other Current Liabilities' },
            fj.entry.amount
          ),
      managementResponse: 'Pending CFO authorization memo and underlying contract documentation.',
      status: 'Open',
      evidenceRef: 'WP-E10',
    });
  });

  // FND: Bank window-dressing deposits in transit
  if (bankRecon.windowDressingDeposits.length > 0) {
    const wdSum = bankRecon.windowDressingDeposits.reduce((s, d) => s + Math.abs(d.amount), 0);
    findings.push({
      id: nextId(),
      title: `Cash Cutoff / Window-Dressing Deposit in Transit (${currency} ${wdSum.toLocaleString()})`,
      standardRef: 'IAS 7 / ISA 505',
      riskClassification: 'High',
      rootCause: `${bankRecon.windowDressingDeposits.length} deposit(s) in transit carry post-period-end dates or cutoff indicators after ${reportingPeriodEnd}.`,
      financialImpact: wdSum,
      proposedAdjustment: `Dr ${tbAr.name} ${wdSum.toLocaleString()} / Cr ${tbCash.name} ${wdSum.toLocaleString()}`,
      proposedFixSummary: `Reverse post-period-end deposit(s) from Cash back to Trade Receivables to restore accurate ${reportingPeriodEnd} cash cutoff.`,
      fixCategory: 'Cutoff Reversal',
      affectedAccounts: [tbCash.name, tbAr.name],
      adjustmentLines: makeBalancedAdjustment(tbAr, tbCash, wdSum),
      managementResponse: 'Pending treasury cutoff confirmation.',
      status: 'Open',
      evidenceRef: 'WP-H10',
    });
  }

  // FND: Restricted / Escrow Cash Reclassification (IAS 7)
  if (bankRecon.restrictedCashAmount > 0) {
    findings.push({
      id: nextId(),
      title: `Restricted / Escrow Cash Included in Unrestricted Cash (${currency} ${bankRecon.restrictedCashAmount.toLocaleString()})`,
      standardRef: 'IAS 7.48',
      riskClassification: 'Medium',
      rootCause: bankRecon.restrictedCashNote || 'Escrow / pledged funds cannot be used for general operations and must be presented separately.',
      financialImpact: bankRecon.restrictedCashAmount,
      proposedAdjustment: `Dr Restricted Cash (Other Current Assets) ${bankRecon.restrictedCashAmount.toLocaleString()} / Cr ${tbCash.name} ${bankRecon.restrictedCashAmount.toLocaleString()}`,
      proposedFixSummary: `Reclassify ${currency} ${bankRecon.restrictedCashAmount.toLocaleString()} of restricted/escrow cash out of Cash & Cash Equivalents into Restricted Cash.`,
      fixCategory: 'Reclassification',
      affectedAccounts: [tbCash.name, 'Restricted Cash'],
      adjustmentLines: makeBalancedAdjustment(
        { code: '1390', name: 'Restricted Cash (Escrow)', cat: 'Other Current Assets' },
        tbCash,
        bankRecon.restrictedCashAmount
      ),
      managementResponse: 'Management agrees to reclassify for IAS 7 compliance.',
      status: 'Open',
      evidenceRef: 'WP-H10',
    });
  }

  // FND: Stale checks
  if (bankRecon.staleChecks.length > 0) {
    const staleSum = bankRecon.staleChecks.reduce((s, c) => s + Math.abs(c.amount), 0);
    findings.push({
      id: nextId(),
      title: `Stale Unpresented Checks > 180 Days (${currency} ${staleSum.toLocaleString()})`,
      standardRef: 'IAS 7 / IAS 37',
      riskClassification: 'Low',
      rootCause: `${bankRecon.staleChecks.length} outstanding payment(s) remain unpresented beyond 180 days and require write-back to Trade Payables.`,
      financialImpact: staleSum,
      proposedAdjustment: `Dr Cash & Equivalents ${staleSum.toLocaleString()} / Cr Trade Payables ${staleSum.toLocaleString()}`,
      proposedFixSummary: `Reverse stale unpresented checks into Cash & Equivalents with offsetting liability in Trade Payables.`,
      fixCategory: 'Reclassification',
      affectedAccounts: ['Cash & Equivalents', 'Trade Payables'],
      adjustmentLines: makeBalancedAdjustment(
        { code: '1010', name: 'Cash & Equivalents', cat: 'Cash & Equivalents' },
        { code: '2010', name: 'Trade Payables', cat: 'Trade Payables' },
        staleSum
      ),
      managementResponse: 'Pending vendor follow-up and check reissuance check.',
      status: 'Open',
      evidenceRef: 'WP-H10',
    });
  }

  // FND: Unrecorded bank fees / charges
  const bankCharges = bankRecon.unmatchedBank.filter((b) => b.amount < 0);
  if (bankCharges.length > 0) {
    const feeSum = bankCharges.reduce((s, b) => s + Math.abs(b.amount), 0);
    findings.push({
      id: nextId(),
      title: `Unrecorded Bank Charges / Fees (${currency} ${feeSum.toLocaleString()})`,
      standardRef: 'ISA 500',
      riskClassification: feeSum >= matResult.clearlyTrivialThreshold ? 'Medium' : 'Low',
      rootCause: `${bankCharges.length} bank debit(s) cleared the bank statement before period-end but were not posted to the GL.`,
      financialImpact: feeSum,
      proposedAdjustment: `Dr Finance Costs (Bank Charges) ${feeSum.toLocaleString()} / Cr Cash & Equivalents ${feeSum.toLocaleString()}`,
      proposedFixSummary: `Record missing period-end bank service charges to Finance Costs and Cash.`,
      fixCategory: 'Journal Adjustment',
      affectedAccounts: ['Finance Costs', 'Cash & Equivalents'],
      adjustmentLines: makeBalancedAdjustment(
        { code: '7510', name: 'Bank Charges & Finance Costs', cat: 'Finance Costs' },
        { code: '1010', name: 'Cash & Equivalents', cat: 'Cash & Equivalents' },
        feeSum
      ),
      managementResponse: 'Pending posting.',
      status: 'Open',
      evidenceRef: 'WP-H10',
    });
  }

  // FND: IFRS 9 ECL Allowance Shortfall
  if (arEcl.hasShortfall && arEcl.eclShortfall >= Math.max(100, matResult.clearlyTrivialThreshold * 0.25)) {
    findings.push({
      id: nextId(),
      title: `IFRS 9 Expected Credit Loss (ECL) Allowance Shortfall (${currency} ${arEcl.eclShortfall.toLocaleString()})`,
      standardRef: 'IFRS 9',
      riskClassification: arEcl.eclShortfall >= matResult.performanceMateriality * 0.5 ? 'High' : 'Medium',
      rootCause: `Computed IFRS 9 lifetime ECL (${currency} ${arEcl.totalECL.toLocaleString()}) exceeds booked allowance (${currency} ${arEcl.bookedAllowance.toLocaleString()}) by ${currency} ${arEcl.eclShortfall.toLocaleString()}.`,
      financialImpact: arEcl.eclShortfall,
      proposedAdjustment: `Dr Credit Loss Expense ${arEcl.eclShortfall.toLocaleString()} / Cr Allowance for Expected Credit Losses ${arEcl.eclShortfall.toLocaleString()}`,
      proposedFixSummary: `Increase IFRS 9 credit loss allowance by ${currency} ${arEcl.eclShortfall.toLocaleString()} to cover overdue receivables.`,
      fixCategory: 'Provision Update',
      affectedAccounts: ['Operating Expenses', 'Allowance for Doubtful Accounts'],
      adjustmentLines: makeBalancedAdjustment(
        { code: '6810', name: 'Expected Credit Loss Expense (IFRS 9)', cat: 'Operating Expenses' },
        tbArAllowance,
        arEcl.eclShortfall
      ),
      managementResponse: 'Pending credit committee review of overdue accounts.',
      status: 'Open',
      evidenceRef: 'WP-I10',
    });
  }

  // FND: AP Cutoff / Unrecorded Liabilities
  if (apAnalysis.unrecordedLiabilityCandidates.length > 0) {
    const unrecSum = apAnalysis.unrecordedLiabilityCandidates.reduce((s, p) => s + p.amount, 0);
    findings.push({
      id: nextId(),
      title: `Unrecorded Liabilities / Payables Cutoff Omission (${currency} ${unrecSum.toLocaleString()})`,
      standardRef: 'IAS 37 / ISA 500',
      riskClassification: unrecSum >= matResult.performanceMateriality * 0.4 ? 'High' : 'Medium',
      rootCause: `${apAnalysis.unrecordedLiabilityCandidates.length} post-period-end supplier invoice(s)/disbursement(s) relate to goods or services received on or before ${reportingPeriodEnd}.`,
      financialImpact: unrecSum,
      proposedAdjustment: `Dr Operating Expenses ${unrecSum.toLocaleString()} / Cr ${tbAp.name} ${unrecSum.toLocaleString()}`,
      proposedFixSummary: `Accrue ${currency} ${unrecSum.toLocaleString()} of omitted prior-period supplier liabilities to restore AP completeness.`,
      fixCategory: 'Cutoff Reversal',
      affectedAccounts: ['Operating Expenses', tbAp.name],
      adjustmentLines: makeBalancedAdjustment(
        { code: '6200', name: 'Operating Expenses (Accrued Cutoff)', cat: 'Operating Expenses' },
        tbAp,
        unrecSum
      ),
      managementResponse: 'Pending AP cutoff accrual entry.',
      status: 'Open',
      evidenceRef: 'WP-J10',
    });
  }

  // FND: IAS 2 Inventory NRV Write-Down, Shrinkage & Idle WIP Overhead
  if (invAnalysis.totalInventoryAdjustments > 0) {
    const parts: string[] = [];
    if (invAnalysis.totalNrvWriteDown > 0) parts.push(`NRV write-down ${currency} ${invAnalysis.totalNrvWriteDown.toLocaleString()}`);
    if (invAnalysis.shrinkageAmount > 0) parts.push(`physical shrinkage ${currency} ${invAnalysis.shrinkageAmount.toLocaleString()}`);
    if (invAnalysis.idleWipOverheadAmount > 0) parts.push(`idle capacity / WIP overhead ${currency} ${invAnalysis.idleWipOverheadAmount.toLocaleString()}`);

    findings.push({
      id: nextId(),
      title: `IAS 2 Inventory Valuation & Costing Adjustments (${currency} ${invAnalysis.totalInventoryAdjustments.toLocaleString()})`,
      standardRef: 'IAS 2',
      riskClassification: invAnalysis.totalInventoryAdjustments >= matResult.performanceMateriality * 0.4 ? 'High' : 'Medium',
      rootCause: `Inventory carrying value requires downward adjustment for ${parts.join(', ')}.`,
      financialImpact: invAnalysis.totalInventoryAdjustments,
      proposedAdjustment: `Dr Cost of Sales (Inventory Write-Down / Variance) ${invAnalysis.totalInventoryAdjustments.toLocaleString()} / Cr ${tbInv.name} ${invAnalysis.totalInventoryAdjustments.toLocaleString()}`,
      proposedFixSummary: `Write down Inventory to lower of cost and NRV and expense shrinkage / unallocated idle overhead under IAS 2.`,
      fixCategory: 'Provision Update',
      affectedAccounts: ['Cost of Sales', tbInv.name],
      adjustmentLines: makeBalancedAdjustment(
        { code: '5190', name: 'Cost of Sales — IAS 2 Write-Down & Shrinkage', cat: 'Cost of Sales' },
        tbInv,
        invAnalysis.totalInventoryAdjustments
      ),
      managementResponse: 'Pending warehouse valuation adjustment.',
      status: 'Open',
      evidenceRef: 'WP-K10',
    });
  }

  // FND: IAS 38 Premature R&D Capitalization
  if (faAnalysis.prematureRdCapitalizationAmount > 0) {
    const rdAmt = faAnalysis.prematureRdCapitalizationAmount;
    findings.push({
      id: nextId(),
      title: `IAS 38 Premature Capitalization of Early-Stage R&D (${currency} ${rdAmt.toLocaleString()})`,
      standardRef: 'IAS 38.54–57',
      riskClassification: 'High',
      rootCause: `Research / early-stage R&D expenditure of ${currency} ${rdAmt.toLocaleString()} was capitalized without demonstrating all six IAS 38.57 technical & commercial feasibility criteria.`,
      financialImpact: rdAmt,
      proposedAdjustment: `Dr R&D Expense (Operating Expenses) ${rdAmt.toLocaleString()} / Cr ${tbRd.name} ${rdAmt.toLocaleString()}`,
      proposedFixSummary: `Expense prematurely capitalized research-phase R&D costs (${currency} ${rdAmt.toLocaleString()}) under IAS 38.54.`,
      fixCategory: 'Journal Adjustment',
      affectedAccounts: ['Operating Expenses', tbRd.name],
      adjustmentLines: makeBalancedAdjustment(
        { code: '6410', name: 'Research & Development Expense (IAS 38)', cat: 'Operating Expenses' },
        tbRd,
        rdAmt
      ),
      managementResponse: 'Pending technical feasibility documentation or expense reclassification.',
      status: 'Open',
      evidenceRef: 'WP-L10',
    });
  }

  // FND: IAS 16 Depreciation Variance
  if (Math.abs(faAnalysis.totalVariance) > 100) {
    const depVar = Math.abs(faAnalysis.totalVariance);
    const underDepreciated = faAnalysis.totalVariance < 0;
    findings.push({
      id: nextId(),
      title: `IAS 16 Fixed Asset Depreciation Recalculation Variance (${currency} ${depVar.toLocaleString()})`,
      standardRef: 'IAS 16',
      riskClassification: depVar >= matResult.performanceMateriality * 0.5 ? 'High' : 'Medium',
      rootCause: `Client depreciation (${currency} ${faAnalysis.totalClientDep.toLocaleString()}) differs from recalculated IAS 16 depreciation (${currency} ${faAnalysis.totalExpectedDep.toLocaleString()}).`,
      financialImpact: depVar,
      proposedAdjustment: underDepreciated
        ? `Dr Depreciation Expense ${depVar.toLocaleString()} / Cr Accumulated Depreciation ${depVar.toLocaleString()}`
        : `Dr Accumulated Depreciation ${depVar.toLocaleString()} / Cr Depreciation Expense ${depVar.toLocaleString()}`,
      proposedFixSummary: `Align recorded depreciation expense with recalculated IAS 16 useful-life schedule.`,
      fixCategory: 'Journal Adjustment',
      affectedAccounts: ['Operating Expenses', 'Property, Plant & Equipment'],
      adjustmentLines: underDepreciated
        ? makeBalancedAdjustment(
            { code: '6510', name: 'Depreciation Expense', cat: 'Operating Expenses' },
            { code: '1590', name: 'Accumulated Depreciation', cat: 'Property, Plant & Equipment' },
            depVar
          )
        : makeBalancedAdjustment(
            { code: '1590', name: 'Accumulated Depreciation', cat: 'Property, Plant & Equipment' },
            { code: '6510', name: 'Depreciation Expense', cat: 'Operating Expenses' },
            depVar
          ),
      managementResponse: 'Pending fixed asset register update.',
      status: 'Open',
      evidenceRef: 'WP-L10',
    });
  }

  // FND: Debt Covenant Breaches (IAS 1.74 Reclassification)
  if (covenantBreaches.length > 0) {
    const ltDebt = trialBalance
      .filter((r) => r.fsCategory === 'Long-Term Debt')
      .reduce((sum, r) => sum.plus(r.credit).minus(r.debit), new Decimal(0))
      .abs()
      .toNumber();
    const reclassAmt = ltDebt > 0 ? ltDebt : 0;
    findings.push({
      id: nextId(),
      title: `IAS 1.74 Debt Covenant Breach & Current Liability Reclassification`,
      standardRef: 'IAS 1.74 / ISA 570',
      riskClassification: 'High',
      rootCause: covenantBreaches.map((c) => `${c.covenant} (Required: ${c.required}, Actual: ${c.actual})`).join('; '),
      financialImpact: reclassAmt,
      proposedAdjustment:
        reclassAmt > 0
          ? `Dr Long-Term Debt ${reclassAmt.toLocaleString()} / Cr Short-Term Borrowings (Current Portion) ${reclassAmt.toLocaleString()} + Going-Concern Note`
          : 'Add IAS 1.74 Debt Covenant Breach & ISA 570 Going-Concern Disclosure Note.',
      proposedFixSummary:
        reclassAmt > 0
          ? `Reclassify ${currency} ${reclassAmt.toLocaleString()} of Long-Term Debt to Short-Term Borrowings (Current) and append IAS 1 / ISA 570 disclosure.`
          : 'Document lender waiver status and going-concern disclosure under IAS 1 & ISA 570.',
      fixCategory: 'Disclosure & Covenant',
      affectedAccounts: reclassAmt > 0 ? ['Long-Term Debt', 'Short-Term Borrowings'] : ['Financial Statement Disclosures'],
      adjustmentLines:
        reclassAmt > 0
          ? makeBalancedAdjustment(
              { code: '2510', name: 'Long-Term Debt', cat: 'Long-Term Debt' },
              { code: '2410', name: 'Current Portion of Long-Term Debt (Default)', cat: 'Short-Term Borrowings' },
              reclassAmt
            )
          : [],
      managementResponse: 'Management negotiating post-period lender waiver.',
      status: 'Open',
      evidenceRef: 'WP-O10',
    });
  }

  // FND: Explicit Structured AJEs (when uploaded audit pack includes AJE/SUD schedule)
  if (parsedStructuredAjes.length > 0) {
    for (const aje of parsedStructuredAjes) {
      const alreadyCovered = findings.some(
        (f) => f.title.toLowerCase().includes(aje.id.toLowerCase())
      );
      if (alreadyCovered) continue;
      const absImpact = Math.abs(aje.pbtImpact || aje.revenueImpact || aje.cogsImpact || aje.opexImpact || aje.cashImpact || 0);
      if (absImpact <= 0) continue;
      const isRev = Math.abs(aje.revenueImpact) > 0;
      const isCogs = !isRev && Math.abs(aje.cogsImpact) > 0;
      findings.push({
        id: nextId(),
        title: `${aje.id}: ${aje.title} (${aje.status === 'Booked' ? 'Booked' : 'Unbooked / SUD'})`,
        standardRef: aje.standardRef,
        riskClassification: absImpact >= matResult.performanceMateriality * 0.5 ? 'High' : 'Medium',
        rootCause: aje.rationale || `Audit adjustment ${aje.id} identified under ${aje.standardRef}.`,
        financialImpact: absImpact,
        proposedAdjustment: `PBT Impact: ${currency} ${aje.pbtImpact.toLocaleString()} (Rev ${aje.revenueImpact.toLocaleString()}, COGS ${aje.cogsImpact.toLocaleString()}, OpEx ${aje.opexImpact.toLocaleString()})`,
        proposedFixSummary:
          aje.status === 'Booked'
            ? `Verify booked journal entry ${aje.id} against supporting schedule (${aje.glAccounts.join(', ') || 'GL'}).`
            : `Post unbooked audit adjustment ${aje.id} (${aje.standardRef}) to remove misstatement from financial statements.`,
        fixCategory: isRev ? 'Cutoff Reversal' : isCogs ? 'Provision Update' : 'Journal Adjustment',
        affectedAccounts: aje.glAccounts.length > 0 ? aje.glAccounts.map((g) => `GL ${g}`) : ['General Ledger'],
        adjustmentLines: isRev
          ? makeBalancedAdjustment(
              tbRev,
              { code: '2150', name: 'Contract Liabilities / Deferred Revenue', cat: 'Other Current Liabilities' },
              Math.abs(aje.revenueImpact)
            )
          : isCogs
          ? makeBalancedAdjustment(
              { code: '5190', name: 'Cost of Sales — Audit Adjustment', cat: 'Cost of Sales' },
              tbInv,
              Math.abs(aje.cogsImpact)
            )
          : makeBalancedAdjustment(
              { code: '6390', name: 'Operating Expenses — Audit Adjustment', cat: 'Operating Expenses' },
              tbAp,
              Math.abs(aje.opexImpact || aje.pbtImpact)
            ),
        managementResponse: aje.status === 'Booked' ? 'Booked by management in adjusted draft.' : 'Waived / Unbooked by management (tracked in SUD).',
        status: aje.status === 'Booked' ? 'Adjusted' : 'Open',
        isBooked: aje.status === 'Booked',
        evidenceRef: isRev ? 'WP-E10' : isCogs ? 'WP-K10' : 'WP-O10',
      });
    }
  }

  // Build Loan Covenant Inputs & Structured AJE List (explicit AJEs or synthesized from findings)
  const unrecApTotal = apAnalysis.unrecordedLiabilityCandidates.reduce((s, p) => s + p.amount, 0);
  const covenantInputs = parseLoanCovenantInputs(text, trialBalance, unrecApTotal);

  const effectiveStructuredAjes: StructuredAjeItem[] =
    parsedStructuredAjes.length > 0
      ? parsedStructuredAjes
      : findings
          .filter((f) => f.financialImpact > 0 && f.fixCategory !== 'Disclosure & Covenant' && f.fixCategory !== 'Reclassification')
          .map((f, idx) => {
            const isRev = /revenue|ifrs 15|deferred/i.test(`${f.title} ${f.standardRef}`);
            const isCogs = !isRev && /inventory|ias 2|cogs|nrv|shrinkage/i.test(`${f.title} ${f.standardRef}`);
            const amt = Math.abs(f.financialImpact);
            const bsDeltas = deriveBalanceSheetDeltasFromLines(f.adjustmentLines);
            return {
              id: `AJE-${String(idx + 1).padStart(2, '0')}`,
              title: f.title,
              standardRef: f.standardRef ?? 'IFRS / ISA',
              status: f.status === 'Adjusted' || f.isBooked ? 'Booked' : 'Unbooked',
              revenueImpact: isRev ? -amt : 0,
              cogsImpact: isCogs ? amt : 0,
              opexImpact: !isRev && !isCogs ? amt : 0,
              pbtImpact: -amt,
              cashImpact: bsDeltas.hasCashLine
                ? bsDeltas.cashImpact
                : /window-?dress|bank\s*charge/i.test(f.title)
                ? -amt
                : 0,
              unrecordedPayablesCashImpact: /unrecorded\s*liabilit|payables?\s*cutoff/i.test(f.title) ? amt : 0,
              arImpact: bsDeltas.arImpact,
              inventoryImpact: bsDeltas.inventoryImpact,
              otherCurrentAssetsImpact: bsDeltas.otherCurrentAssetsImpact,
              restrictedCashImpact: bsDeltas.restrictedCashImpact,
              nonCurrentAssetsImpact: bsDeltas.nonCurrentAssetsImpact,
              apImpact: bsDeltas.apImpact,
              otherCurrentLiabImpact: bsDeltas.otherCurrentLiabImpact,
              glAccounts: f.affectedAccounts ?? [],
              rationale: f.rootCause,
              adjustmentLines: f.adjustmentLines,
            };
          });

  // Extract explicit D&A, OCF, CapEx from document text only when explicitly stated (never synthetic)
  const explicitDa = extractFirstAmountNear(
    text,
    /(?:depreciation\s*(?:&|and)\s*amorti[sz]ation|total\s*d&a)[^\d$€£\n]{0,30}[$€£]?\s?([\d,]+(?:\.\d{1,2})?)/i
  );
  const explicitOcf = parseSignedAmountNear(
    text,
    /operating\s*cash\s*flow\s*(?:\(ocf\))?[^\d$€£\n-]{0,30}([+-]?[$€£]?\(?-?[\d,]+(?:\.\d{1,2})?\)?)/i
  );
  const explicitCapex = extractFirstAmountNear(
    text,
    /(?:capital\s*expenditures?|capex)[^\d$€£\n]{0,30}[$€£]?\s?([\d,]+(?:\.\d{1,2})?)/i
  );

  // Build strict FinancialDatasetInput & Dual-Column Audit Analysis (Single Source of Truth)
  const financialDataset = buildFinancialDatasetFromTrialBalance(
    trialBalance,
    {
      entityName,
      periodLabel: `FY ${reportingPeriodEnd.slice(0, 4)}`,
      priorPeriodLabel: `FY ${Number(reportingPeriodEnd.slice(0, 4)) - 1}`,
      currency,
      dataSource: 'uploaded-pack',
    },
    {
      depreciationAmortization: explicitDa ?? undefined,
      operatingCashFlow: explicitOcf ?? undefined,
      capitalExpenditures: explicitCapex ?? undefined,
      hasCustomerConcentrationData: false,
    },
    fsCompiled
  );

  const dualColumnAnalysis = runDualColumnAuditAnalysis({
    unadjustedDataset: financialDataset,
    ajes: effectiveStructuredAjes,
    covenants: covenantInputs,
    overallMateriality: matResult.overallMateriality,
    performanceMateriality: matResult.performanceMateriality,
  });

  // 6. Dynamically Synchronized Working Papers for the Active Parsed Engagement
  const wpDate = nowIso.slice(0, 10);
  const openCountFor = (ref: string) => findings.filter((f) => f.evidenceRef === ref && f.status !== 'Adjusted').length;
  const wpStatusFor = (ref: string, hasData: boolean): WorkingPaper['status'] => {
    if (!hasData) return 'Ready for Review';
    return openCountFor(ref) === 0 ? 'Ready for Review' : 'Draft';
  };

  const workingPapers: WorkingPaper[] = [
    {
      id: `WP-UP-B10-${file.id.slice(-4)}`,
      refCode: 'WP-B10',
      title: 'Planning & ISA 320 Materiality Determination',
      isaRef: 'ISA 315 / ISA 320',
      preparerUid: 'u-prep',
      preparerName,
      reviewerUid: 'u-rev',
      reviewerName: managerName,
      status: 'Reviewed & Approved',
      conclusion: `Overall Materiality set at ${currency} ${matResult.overallMateriality.toLocaleString()} (${materiality.overallPct}% of ${materiality.benchmark}); PM ${currency} ${matResult.performanceMateriality.toLocaleString()} (${materiality.performancePctOfOverall}%); AMPT ${currency} ${matResult.clearlyTrivialThreshold.toLocaleString()}.`,
      evidenceRefs: [file.fileName],
      reviewNotes: ['Materiality synchronized automatically with uploaded audit pack figures.'],
      updatedAt: wpDate,
    },
    {
      id: `WP-UP-C10-${file.id.slice(-4)}`,
      refCode: 'WP-C10',
      title: 'Trial Balance Reconciliation & FS Compilation',
      isaRef: 'ISA 500 / IAS 1',
      preparerUid: 'u-prep',
      preparerName,
      status: tbVal.isBalanced ? 'Ready for Review' : 'Draft',
      conclusion: tbVal.isBalanced
        ? `${trialBalance.length} accounts parsed and balanced (${currency} ${tbVal.totalDebits.toLocaleString()} Dr = Cr, variance 0.00).`
        : `${trialBalance.length} accounts parsed with variance of ${currency} ${tbVal.difference.toLocaleString()} requiring reconciliation.`,
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
    {
      id: `WP-UP-E10-${file.id.slice(-4)}`,
      refCode: 'WP-E10',
      title: 'ISA 240 Journal Entry Fraud & Override Testing',
      isaRef: 'ISA 240',
      preparerUid: 'u-prep',
      preparerName,
      status: wpStatusFor('WP-E10', journals.length > 0),
      conclusion:
        journals.length > 0
          ? `Tested ${journals.length} journal entry(ies); ${flaggedJournals.length} flagged (${highRiskJes.length} high-risk).`
          : 'No separate journal subledger extracted from uploaded pack; verify full GL population.',
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
    {
      id: `WP-UP-H10-${file.id.slice(-4)}`,
      refCode: 'WP-H10',
      title: 'Cash & Bank Reconciliation & Cutoff Testing',
      isaRef: 'ISA 505 / IAS 7',
      preparerUid: 'u-prep',
      preparerName,
      status: wpStatusFor('WP-H10', bankParsed.bankEndingBalance > 0 || bankParsed.ledgerEndingBalance > 0),
      conclusion: `Bank balance ${currency} ${bankParsed.bankEndingBalance.toLocaleString()} vs. Ledger ${currency} ${bankParsed.ledgerEndingBalance.toLocaleString()}. Window-dressing DIT: ${bankRecon.windowDressingDeposits.length}; Restricted cash: ${currency} ${bankRecon.restrictedCashAmount.toLocaleString()}.`,
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
    {
      id: `WP-UP-I10-${file.id.slice(-4)}`,
      refCode: 'WP-I10',
      title: 'Accounts Receivable Ageing & IFRS 9 ECL Assessment',
      isaRef: 'IFRS 9 / ISA 540',
      preparerUid: 'u-prep',
      preparerName,
      status: wpStatusFor('WP-I10', arParsed.receivables.length > 0),
      conclusion: `Gross AR ${currency} ${arEcl.totalGross.toLocaleString()}; Computed ECL ${currency} ${arEcl.totalECL.toLocaleString()} vs. Booked Allowance ${currency} ${arEcl.bookedAllowance.toLocaleString()} (Shortfall: ${currency} ${arEcl.eclShortfall.toLocaleString()}).`,
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
    {
      id: `WP-UP-J10-${file.id.slice(-4)}`,
      refCode: 'WP-J10',
      title: 'Accounts Payable Completeness & Cutoff Testing',
      isaRef: 'ISA 500 / IAS 37',
      preparerUid: 'u-prep',
      preparerName,
      status: wpStatusFor('WP-J10', payables.length > 0),
      conclusion:
        payables.length > 0
          ? `Reviewed ${payables.length} AP record(s); ${apAnalysis.unrecordedLiabilityCandidates.length} unrecorded liability cutoff exception(s) identified.`
          : 'No AP cutoff exceptions extracted from uploaded file.',
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
    {
      id: `WP-UP-K10-${file.id.slice(-4)}`,
      refCode: 'WP-K10',
      title: 'IAS 2 Inventory Valuation, NRV & WIP Overhead Review',
      isaRef: 'IAS 2 / ISA 501',
      preparerUid: 'u-prep',
      preparerName,
      status: wpStatusFor('WP-K10', invParsed.inventory.length > 0 || invAnalysis.totalInventoryAdjustments > 0),
      conclusion:
        invAnalysis.totalInventoryAdjustments > 0
          ? `Total IAS 2 inventory adjustment required: ${currency} ${invAnalysis.totalInventoryAdjustments.toLocaleString()}.`
          : 'No IAS 2 NRV, shrinkage, or idle WIP overhead adjustments detected.',
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
    {
      id: `WP-UP-L10-${file.id.slice(-4)}`,
      refCode: 'WP-L10',
      title: 'IAS 16 Fixed Assets & IAS 38 Capitalized R&D Review',
      isaRef: 'IAS 16 / IAS 38',
      preparerUid: 'u-prep',
      preparerName,
      status: wpStatusFor('WP-L10', faParsed.fixedAssets.length > 0 || faAnalysis.prematureRdCapitalizationAmount > 0),
      conclusion:
        faAnalysis.prematureRdCapitalizationAmount > 0
          ? `Premature R&D capitalization exception of ${currency} ${faAnalysis.prematureRdCapitalizationAmount.toLocaleString()} flagged under IAS 38.`
          : faParsed.fixedAssets.length > 0
          ? `Recalculated depreciation across ${faParsed.fixedAssets.length} asset(s); variance ${currency} ${faAnalysis.totalVariance.toLocaleString()}.`
          : 'No IAS 16 / IAS 38 exceptions extracted.',
      evidenceRefs: [file.fileName],
      reviewNotes: [],
      updatedAt: wpDate,
    },
  ];

  // 7. Compute Parsing Confidence Score & Ingestion Health Report
  let confidenceScore = 52;
  if (entityMatch) confidenceScore += 10;
  if (trialBalance.length >= 4) confidenceScore += 16;
  if (tbVal.isBalanced) confidenceScore += 10;
  if (journals.length > 0) confidenceScore += 4;
  if (arParsed.receivables.length > 0 || payables.length > 0) confidenceScore += 4;
  if (invParsed.inventory.length > 0 || invAnalysis.totalInventoryAdjustments > 0 || faAnalysis.prematureRdCapitalizationAmount > 0 || effectiveStructuredAjes.length > 0) {
    confidenceScore += 4;
  }
  const parseConfidencePct = Math.min(99, confidenceScore);

  const missingOrAmbiguousFields: string[] = [];
  if (!entityMatch) missingOrAmbiguousFields.push('Entity name inferred from filename (not explicitly labeled in header).');
  if (!fyeMatch) missingOrAmbiguousFields.push('Reporting period end date defaulted; confirm FYE.');
  if (fsCompiled.bridgeIntegrity.hasUnmappedAccounts) {
    missingOrAmbiguousFields.push(`Unmapped GL accounts: ${fsCompiled.bridgeIntegrity.unmappedAccountCodes.join(', ')}.`);
  }
  if (!tbVal.isBalanced && trialBalance.length > 0) {
    missingOrAmbiguousFields.push(`Trial Balance variance of ${currency} ${tbVal.difference.toLocaleString()} requires investigation.`);
  }
  if (explicitOcf === null) {
    missingOrAmbiguousFields.push('Explicit Statement of Cash Flows not found; OCF derived via Indirect Method.');
  }
  if (journals.length === 0) missingOrAmbiguousFields.push('No dedicated journal entry subledger rows detected.');
  if (payables.length === 0 && !covenantInputs.unrecordedPayablesCashClaim) {
    missingOrAmbiguousFields.push('No separate AP invoice/subledger schedule detected.');
  }

  const domainCoverage: IngestionHealthReport['domainCoverage'] = [
    { domain: 'Trial Balance & GL', rowsParsed: trialBalance.length, status: trialBalance.length > 0 ? 'Parsed' : 'Not Present' },
    { domain: 'Journal Entries (ISA 240)', rowsParsed: journals.length, status: journals.length > 0 ? 'Parsed' : 'Not Present' },
    { domain: 'Bank & Cash Cutoff (IAS 7)', rowsParsed: bankParsed.bankTxs.length + bankParsed.ledgerTxs.length + (bankParsed.restrictedCashAmount > 0 ? 1 : 0), status: bankParsed.bankTxs.length + bankParsed.ledgerTxs.length + (bankParsed.restrictedCashAmount > 0 ? 1 : 0) > 0 ? 'Parsed' : 'Not Present' },
    { domain: 'AR Ageing & ECL (IFRS 9)', rowsParsed: arParsed.receivables.length, status: arParsed.receivables.length > 0 ? 'Parsed' : 'Not Present' },
    { domain: 'AP & Unrecorded Liabilities (IAS 37)', rowsParsed: payables.length, status: payables.length > 0 ? 'Parsed' : 'Not Present' },
    { domain: 'Inventory & NRV (IAS 2)', rowsParsed: invParsed.inventory.length, status: invParsed.inventory.length > 0 || invAnalysis.totalInventoryAdjustments > 0 ? 'Parsed' : 'Not Present' },
    { domain: 'Fixed Assets & R&D (IAS 16/38)', rowsParsed: faParsed.fixedAssets.length, status: faParsed.fixedAssets.length > 0 || faAnalysis.prematureRdCapitalizationAmount > 0 ? 'Parsed' : 'Not Present' },
    { domain: 'AJEs / SUD & Loan Covenants', rowsParsed: effectiveStructuredAjes.length + dualColumnAnalysis.covenantEvaluation.tests.length, status: effectiveStructuredAjes.length + dualColumnAnalysis.covenantEvaluation.tests.length > 0 ? 'Parsed' : 'Not Present' },
  ];

  const ingestionHealth: IngestionHealthReport = {
    sourceFileName: file.fileName,
    fileFormat: file.ext.toUpperCase(),
    parsedAt: nowIso,
    totalRowsParsed:
      trialBalance.length +
      journals.length +
      bankParsed.bankTxs.length +
      bankParsed.ledgerTxs.length +
      arParsed.receivables.length +
      payables.length +
      invParsed.inventory.length +
      faParsed.fixedAssets.length +
      effectiveStructuredAjes.length,
    trialBalanceRows: trialBalance.length,
    mappedAccountsCount: trialBalance.length - fsCompiled.bridgeIntegrity.unmappedAccountCodes.length,
    unmappedAccountsCount: fsCompiled.bridgeIntegrity.unmappedAccountCodes.length,
    unmappedAccountCodes: fsCompiled.bridgeIntegrity.unmappedAccountCodes,
    totalDebits: tbVal.totalDebits,
    totalCredits: tbVal.totalCredits,
    debitCreditVariance: tbVal.difference,
    isBalanced: tbVal.isBalanced,
    bridgeIntegrity: fsCompiled.bridgeIntegrity,
    domainCoverage,
    missingOrAmbiguousFields,
  };

  const extractedCounts: AuditPackExtractedCounts = {
    trialBalanceRows: trialBalance.length,
    journals: journals.length,
    bankItems: bankParsed.bankTxs.length + bankParsed.ledgerTxs.length + (bankParsed.restrictedCashAmount > 0 ? 1 : 0),
    receivables: arParsed.receivables.length,
    payables: payables.length,
    inventoryItems: invParsed.inventory.length,
    fixedAssets: faParsed.fixedAssets.length,
    covenantBreaches: covenantBreaches.length + dualColumnAnalysis.covenantEvaluation.tests.filter((t) => t.status === 'Breach' || t.status === 'Event of Default').length,
    findings: findings.length,
    structuredAjes: effectiveStructuredAjes.length,
  };

  const bookedLines = effectiveStructuredAjes
    .filter((a) => a.status === 'Booked')
    .flatMap((a) => a.adjustmentLines ?? []);
  const allAjeLines = effectiveStructuredAjes.flatMap((a) => a.adjustmentLines ?? []);
  const bookedDraftFs =
    bookedLines.length > 0
      ? compileFinancialStatements(applyAuditAdjustmentsToTrialBalance(trialBalance, bookedLines))
      : fsCompiled;
  const fullyAdjustedFs =
    allAjeLines.length > 0
      ? compileFinancialStatements(applyAuditAdjustmentsToTrialBalance(trialBalance, allAjeLines), {
          reclassifyDebtToCurrent:
            dualColumnAnalysis.covenantEvaluation.hasEventOfDefault ||
            dualColumnAnalysis.covenantEvaluation.hasCovenantBreach,
        })
      : fsCompiled;

  return {
    sourceFileId: file.id,
    sourceFileName: file.fileName,
    parsedAt: nowIso,
    parseConfidencePct,
    extractedCounts,
    ingestionHealth,
    parsingNotes,
    client,
    engagement,
    materiality,
    trialBalance,
    journals,
    samplingPop,
    bankEndingBalance: bankParsed.bankEndingBalance,
    ledgerEndingBalance: bankParsed.ledgerEndingBalance,
    bankTxs: bankParsed.bankTxs,
    ledgerTxs: bankParsed.ledgerTxs,
    restrictedCashAmount: bankParsed.restrictedCashAmount,
    restrictedCashNote: bankParsed.restrictedCashNote,
    receivables: arParsed.receivables,
    bookedArAllowance: arParsed.bookedArAllowance,
    eclAgingMatrix: [],
    payables,
    unrecordedLiabilities: payables
      .filter((p) => p.paidAfterPeriodEnd && p.servicePeriodPriorToCutoff)
      .map((p) => ({
        supplier: p.supplier,
        invoice_number: p.invoiceNumber,
        payment_date: p.invoiceDate,
        service_period: `Prior to ${reportingPeriodEnd}`,
        description: `Post-period disbursement for prior-period service (${p.invoiceNumber})`,
        expense_account: '6210',
        amount: p.amount,
        linked_aje: '',
      })),
    inventory: invParsed.inventory,
    inventoryShrinkageAmount: invParsed.shrinkageAmount,
    inventoryIdleWipAmount: invParsed.idleWipOverheadAmount,
    inventoryNotes: invParsed.notes,
    fixedAssets: faParsed.fixedAssets,
    prematureRdCapitalizationAmount: faParsed.prematureRdCapitalizationAmount,
    fixedAssetNotes: faParsed.notes,
    inventoryFixedAssets: [],
    covenantBreaches,
    covenantInputs,
    structuredAjes: effectiveStructuredAjes,
    financialDataset,
    dualColumnAnalysis,
    bookedDraftFs,
    fullyAdjustedFs,
    engagementRiskMeta: {
      overallRisk: covenantBreaches.length > 0 || highRiskJes.length > 0 ? 'High' : 'Moderate',
      managementBonusTriggers: '',
      lenderName: 'Syndicated Lender',
      specificMateriality: matResult.specificMateriality,
      extractionEngine: file.extractionEngine || 'Deterministic Tabular/Text Parser',
    },
    workingPapers,
    findings,
  };
}
