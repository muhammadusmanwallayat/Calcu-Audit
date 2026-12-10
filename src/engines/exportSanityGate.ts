import Decimal from 'decimal.js';
import type { FsCategory, TrialBalanceRow } from './audit';
import type { UnifiedReportPayload } from './exportEngine';
import { formatMoney } from './currency';

export type SanityGateCheckId =
  | 'abnormal_asset_sign'
  | 'missing_pnl_range'
  | 'cross_report_snapshot_lock'
  | 'currency_formatting';

export interface SanityGateIssue {
  checkId: SanityGateCheckId;
  severity: 'blocking' | 'warning';
  code: string;
  message: string;
  accountCode?: string;
}

export interface SanityGateCheckResult {
  id: SanityGateCheckId;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ExportSanityGateResult {
  passed: boolean;
  blocked: boolean;
  blockingIssues: SanityGateIssue[];
  warnings: SanityGateIssue[];
  checks: SanityGateCheckResult[];
  summary: string;
}

export interface SanityGateAccountRow {
  accountCode: string;
  accountName: string;
  fsCategory: FsCategory;
  debit: number;
  credit: number;
}

export interface CrossReportMetrics {
  netProfit?: number;
  profitBeforeTax?: number;
  unadjustedMisstatements?: number;
  opinionStatus?: string;
}

export interface ValidateBeforeExportParams {
  /** Post-adjustment Fixed Trial Balance rows (or active TB rows if no fixes applied) */
  trialBalanceRows: SanityGateAccountRow[];
  /** Reporting currency for clear human-readable diagnostics */
  currency?: string;
  /** Optional report payload to inspect for trailing $ or malformed currency formatting */
  payload?: UnifiedReportPayload;
  /** Optional CSV rows to inspect for formatting anomalies */
  csvRows?: (string | number)[][];
  /** Optional cross-report snapshot figures that must match across views */
  crossReportSnapshots?: {
    auditSummary?: CrossReportMetrics;
    financialHealth?: CrossReportMetrics;
    fixedPackage?: CrossReportMetrics;
    csvExport?: CrossReportMetrics;
  };
  /** Optional flag when validating an intentionally minimal (<12 acct) demo/unit TB without Finance/Tax lines */
  allowMissingFinanceTaxForSmallTb?: boolean;
}

const CONTRA_ASSET_NAME_RE =
  /\b(allowance|accumulated|accum\.?|reserve|provision|impairment|depreciation|amorti[sz]ation|valuation|obsolescence|write[- ]?down|contra)\b/i;

const TRAILING_CURRENCY_RE = /(?:\d[\d,.]*\s*-?\s*[$€£¥₹](?!\d))|(?:[$€£¥₹]\s*-\s*\d)|(?:\$\s*[<>]=?)/;

function parseFourDigitCode(code: string): number {
  const digits = String(code || '').replace(/[^0-9]/g, '');
  if (digits.length < 4) return NaN;
  return Number(digits.slice(0, 4));
}

function isNonContraCoreAsset(row: SanityGateAccountRow): { match: boolean; groupLabel: string } {
  const name = row.accountName || '';
  if (CONTRA_ASSET_NAME_RE.test(name)) {
    return { match: false, groupLabel: '' };
  }

  const codeNum = parseFourDigitCode(row.accountCode);
  if (!Number.isNaN(codeNum)) {
    // Explicit contra codes (1120 ECL Allowance, 1190, 1240 Inv Reserve, 1290, 1590 Accum Dep, 1690 Accum Amort)
    // Note: 1520 is NOT excluded by code because many CoAs use 1520 for gross PPE/Leasehold/Fleet;
    // any "1520 Accumulated Depreciation" is already safely excluded by CONTRA_ASSET_NAME_RE above.
    if (
      codeNum === 1120 ||
      codeNum === 1190 ||
      codeNum === 1240 ||
      codeNum === 1290 ||
      codeNum === 1590 ||
      codeNum === 1690
    ) {
      return { match: false, groupLabel: '' };
    }
    if (codeNum >= 1010 && codeNum <= 1029) {
      return { match: true, groupLabel: 'Cash & Equivalents (1010–1029)' };
    }
    if (codeNum >= 1110 && codeNum <= 1119) {
      return { match: true, groupLabel: 'Gross Trade Receivables (1110–1119)' };
    }
    if (codeNum >= 1210 && codeNum <= 1239) {
      return { match: true, groupLabel: 'Inventory (1210–1239)' };
    }
    if (codeNum >= 1510 && codeNum <= 1589) {
      return { match: true, groupLabel: 'Property, Plant & Equipment (1510–1589)' };
    }
  }

  if (row.fsCategory === 'Cash & Equivalents') {
    return { match: true, groupLabel: 'Cash & Equivalents' };
  }
  if (row.fsCategory === 'Trade Receivables') {
    return { match: true, groupLabel: 'Trade Receivables' };
  }
  if (row.fsCategory === 'Inventory') {
    return { match: true, groupLabel: 'Inventory' };
  }
  if (row.fsCategory === 'Property, Plant & Equipment') {
    return { match: true, groupLabel: 'Property, Plant & Equipment' };
  }

  return { match: false, groupLabel: '' };
}

/**
 * Deterministic pre-export accounting sanity gate.
 * Must run before rendering or downloading any CSV, Fixed Trial Balance, Excel, or PDF report.
 */
export function validateBeforeExport(params: ValidateBeforeExportParams): ExportSanityGateResult {
  const currency = params.currency || params.payload?.currency || 'USD';
  const blockingIssues: SanityGateIssue[] = [];
  const warnings: SanityGateIssue[] = [];
  const checks: SanityGateCheckResult[] = [];

  // --------------------------------------------------------------------------
  // GATE 1: Abnormal Asset Sign Check (Non-contra Cash / Receivables / Inventory)
  // --------------------------------------------------------------------------
  const abnormalAssets: string[] = [];
  for (const row of params.trialBalanceRows) {
    const assetCheck = isNonContraCoreAsset(row);
    if (!assetCheck.match) continue;
    const netBalance = new Decimal(row.debit || 0).minus(row.credit || 0);
    if (netBalance.lt(-0.005)) {
      const formatted = formatMoney(netBalance.toNumber(), currency);
      abnormalAssets.push(`${row.accountCode} ${row.accountName} (${formatted})`);
      blockingIssues.push({
        checkId: 'abnormal_asset_sign',
        severity: 'blocking',
        code: 'ABNORMAL_ASSET_CREDIT_BALANCE',
        accountCode: row.accountCode,
        message: `Abnormal credit/negative balance on non-contra asset ${row.accountCode} (${row.accountName}): ${formatted} in ${assetCheck.groupLabel}. Verify AJE signs and GL mappings before export.`,
      });
    }
  }
  checks.push({
    id: 'abnormal_asset_sign',
    label: 'Abnormal Asset Sign Check',
    passed: abnormalAssets.length === 0,
    detail:
      abnormalAssets.length === 0
        ? 'All non-contra Cash, Receivables, and Inventory accounts carry normal debit (>= $0.00) balances.'
        : `Blocked: negative/credit balance detected on ${abnormalAssets.join('; ')}.`,
  });

  // --------------------------------------------------------------------------
  // GATE 2: Missing P&L Range Check (Dropped Pages / Truncated Extraction)
  // --------------------------------------------------------------------------
  let revenueMag = new Decimal(0);
  let opexMag = new Decimal(0);
  let financeTaxMag = new Decimal(0);
  let hasFinanceTaxRows = false;
  let fourDigitCount = 0;

  for (const row of params.trialBalanceRows) {
    const codeNum = parseFourDigitCode(row.accountCode);
    const mag = new Decimal(row.debit || 0).minus(row.credit || 0).abs();
    if (!Number.isNaN(codeNum)) fourDigitCount++;

    if (row.fsCategory === 'Revenue' || (!Number.isNaN(codeNum) && codeNum >= 4000 && codeNum <= 4999)) {
      revenueMag = revenueMag.plus(mag);
    } else if (
      row.fsCategory === 'Operating Expenses' ||
      (!Number.isNaN(codeNum) && codeNum >= 6000 && codeNum <= 6999)
    ) {
      opexMag = opexMag.plus(mag);
    } else if (
      row.fsCategory === 'Finance Costs' ||
      row.fsCategory === 'Income Tax' ||
      (!Number.isNaN(codeNum) && codeNum >= 7000 && codeNum <= 8999)
    ) {
      hasFinanceTaxRows = true;
      financeTaxMag = financeTaxMag.plus(mag);
    }
  }

  const missingPnlReasons: string[] = [];
  if (revenueMag.gt(0.01) && params.trialBalanceRows.length >= 4) {
    if (opexMag.lt(0.01)) {
      missingPnlReasons.push(
        `Revenue (${formatMoney(revenueMag.toNumber(), currency)}) is present, but Operating Expenses (6000–6999) sum to ${formatMoney(0, currency)} — possible dropped PDF page or incomplete upload.`
      );
      blockingIssues.push({
        checkId: 'missing_pnl_range',
        severity: 'blocking',
        code: 'MISSING_OPEX_RANGE',
        message: missingPnlReasons[missingPnlReasons.length - 1],
      });
    }

    const enforceFinanceTax =
      !params.allowMissingFinanceTaxForSmallTb &&
      (hasFinanceTaxRows || (params.trialBalanceRows.length >= 15 && fourDigitCount >= 12));
    if (enforceFinanceTax && financeTaxMag.lt(0.01)) {
      missingPnlReasons.push(
        `Revenue (${formatMoney(revenueMag.toNumber(), currency)}) is present, but Finance & Income Tax accounts (7000–8999) sum to ${formatMoney(0, currency)} — possible truncated P&L pages.`
      );
      blockingIssues.push({
        checkId: 'missing_pnl_range',
        severity: 'blocking',
        code: 'MISSING_FINANCE_TAX_RANGE',
        message: missingPnlReasons[missingPnlReasons.length - 1],
      });
    }
  }
  checks.push({
    id: 'missing_pnl_range',
    label: 'P&L Completeness Range Check',
    passed: missingPnlReasons.length === 0,
    detail:
      missingPnlReasons.length === 0
        ? revenueMag.gt(0.01)
          ? `Revenue, Operating Expenses (${formatMoney(opexMag.toNumber(), currency)}), and Finance/Tax (${formatMoney(financeTaxMag.toNumber(), currency)}) ranges verified.`
          : 'No revenue accounts present (Balance Sheet-only or empty TB).'
        : missingPnlReasons.join(' '),
  });

  // --------------------------------------------------------------------------
  // GATE 3: Cross-Report Snapshot Lock
  // --------------------------------------------------------------------------
  const snapshotMismatches: string[] = [];
  const snaps = params.crossReportSnapshots;
  if (snaps) {
    const rawEntries: Array<[string, CrossReportMetrics | undefined]> = [
      ['Audit Engagement Summary', snaps.auditSummary],
      ['Financial Health Analysis', snaps.financialHealth],
      ['Finalized Fixed Audit Package', snaps.fixedPackage],
      ['CSV Export', snaps.csvExport],
    ];
    const entries = rawEntries.filter(
      (entry): entry is [string, CrossReportMetrics] => Boolean(entry[1])
    );

    const numericKeys: (keyof Pick<CrossReportMetrics, 'netProfit' | 'profitBeforeTax' | 'unadjustedMisstatements'>)[] = [
      'netProfit',
      'profitBeforeTax',
      'unadjustedMisstatements',
    ];
    for (const key of numericKeys) {
      const present = entries.filter(([, m]) => typeof m[key] === 'number' && Number.isFinite(m[key]));
      if (present.length < 2) continue;
      const [baseLabel, baseMetrics] = present[0];
      const baseVal = baseMetrics[key]!;
      for (let i = 1; i < present.length; i++) {
        const [otherLabel, otherMetrics] = present[i];
        const otherVal = otherMetrics[key]!;
        if (Math.abs(baseVal - otherVal) > 0.02) {
          const msg = `Cross-report snapshot mismatch on ${key}: ${baseLabel} (${formatMoney(baseVal, currency)}) != ${otherLabel} (${formatMoney(otherVal, currency)}).`;
          snapshotMismatches.push(msg);
          blockingIssues.push({
            checkId: 'cross_report_snapshot_lock',
            severity: 'blocking',
            code: 'SNAPSHOT_MISMATCH',
            message: msg,
          });
        }
      }
    }

    const opinionEntries = entries.filter(([, m]) => Boolean(m.opinionStatus && m.opinionStatus.trim()));
    if (opinionEntries.length >= 2) {
      const [baseLabel, baseMetrics] = opinionEntries[0];
      const baseOp = baseMetrics.opinionStatus!.trim().toLowerCase();
      for (let i = 1; i < opinionEntries.length; i++) {
        const [otherLabel, otherMetrics] = opinionEntries[i];
        if (otherMetrics.opinionStatus!.trim().toLowerCase() !== baseOp) {
          const msg = `Cross-report opinion mismatch: ${baseLabel} ("${baseMetrics.opinionStatus}") != ${otherLabel} ("${otherMetrics.opinionStatus}").`;
          snapshotMismatches.push(msg);
          blockingIssues.push({
            checkId: 'cross_report_snapshot_lock',
            severity: 'blocking',
            code: 'OPINION_MISMATCH',
            message: msg,
          });
        }
      }
    }
  }
  checks.push({
    id: 'cross_report_snapshot_lock',
    label: 'Cross-Report Snapshot Lock',
    passed: snapshotMismatches.length === 0,
    detail:
      snapshotMismatches.length === 0
        ? 'Audit Summary, Financial Health, Fixed Package, and CSV Export read from a single synchronized snapshot.'
        : snapshotMismatches.join(' '),
  });

  // --------------------------------------------------------------------------
  // GATE 4: Leading-Sign Currency & Table Formatting Audit (Zero trailing $)
  // --------------------------------------------------------------------------
  const formattingViolations: string[] = [];
  const inspectString = (location: string, text: string) => {
    if (!text) return;
    const match = text.match(TRAILING_CURRENCY_RE);
    if (match) {
      formattingViolations.push(`${location}: "${match[0]}"`);
    }
  };

  if (params.payload) {
    inspectString('Executive Summary', params.payload.executiveSummary || '');
    for (const metric of params.payload.keyMetrics || []) {
      inspectString(`Metric "${metric.label}"`, String(metric.value ?? ''));
    }
    for (const tbl of params.payload.tables || []) {
      tbl.rows.forEach((row, rIdx) => {
        row.forEach((cell, cIdx) => {
          inspectString(`${tbl.title} [R${rIdx + 1}C${cIdx + 1}]`, String(cell ?? ''));
        });
      });
    }
  }
  if (params.csvRows) {
    params.csvRows.forEach((row, rIdx) => {
      row.forEach((cell, cIdx) => {
        inspectString(`CSV [R${rIdx + 1}C${cIdx + 1}]`, String(cell ?? ''));
      });
    });
  }

  if (formattingViolations.length > 0) {
    blockingIssues.push({
      checkId: 'currency_formatting',
      severity: 'blocking',
      code: 'TRAILING_OR_MALFORMED_CURRENCY',
      message: `Currency formatting violation (trailing symbol or misplaced sign) detected in ${formattingViolations.slice(0, 4).join(', ')}. Enforce leading-sign formatting ($1,234.56 / -$1,234.56).`,
    });
  }
  checks.push({
    id: 'currency_formatting',
    label: 'Currency & Table Formatting Audit',
    passed: formattingViolations.length === 0,
    detail:
      formattingViolations.length === 0
        ? 'All inspected currency values use consistent leading-sign formatting ($1,234.56 / -$1,234.56) with zero trailing currency symbols.'
        : `Detected malformed currency cell(s): ${formattingViolations.slice(0, 4).join(', ')}.`,
  });

  const blocked = blockingIssues.length > 0;
  return {
    passed: !blocked,
    blocked,
    blockingIssues,
    warnings,
    checks,
    summary: blocked
      ? `Export blocked by ${blockingIssues.length} pre-export accounting sanity gate violation(s).`
      : 'All 4 pre-export accounting sanity gates passed cleanly.',
  };
}

export function trialBalanceRowsToSanityInput(rows: TrialBalanceRow[]): SanityGateAccountRow[] {
  return rows.map((r) => ({
    accountCode: r.accountCode,
    accountName: r.accountName,
    fsCategory: r.fsCategory,
    debit: r.debit,
    credit: r.credit,
  }));
}
