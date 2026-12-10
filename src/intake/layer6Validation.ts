// ============================================================================
// LAYER 6B — FINANCIAL DATA & TRIAL BALANCE VALIDATION ENGINE
// Runs deterministically (Decimal.js) BEFORE calculation & audit engines:
// 1. Trial Balance Checks: total debits, total credits, exact difference
//    (NEVER auto-forces balance), opening/prior balance detection, duplicate
//    accounts, missing account codes, invalid/unreadable amounts, unmapped
//    accounts (via universal 4-tier CoA mapper), inconsistent currencies,
//    and period mismatches.
// 2. Financial Statement Checks: Accounting equation (Assets = Liabilities +
//    Equity + Net Income), Income Statement integrity, and statement coverage
//    (Trial Balance, P&L, Balance Sheet, Cash Flow, Equity Changes, Notes).
// ============================================================================

import Decimal from 'decimal.js';
import { mapSingleAccount, STATEMENT_LINE_CATALOG, type StatementLineId } from '../engines/universalMapping';
import { parseFlexibleDateToIso, parseUniversalNumber } from './layer6Normalise';
import type {
  FinancialValidationIssue,
  FinancialValidationReport,
  IntakeDocumentResult,
  IntakeScaleUnit,
  IntakeSheetData,
} from './types';

const LINE_SECTION_MAP = new Map<StatementLineId, (typeof STATEMENT_LINE_CATALOG)[number]['section']>(
  STATEMENT_LINE_CATALOG.map((item) => [item.id, item.section])
);

function scaleFactor(scale: IntakeScaleUnit): Decimal {
  if (scale === 'thousands') return new Decimal(1000);
  if (scale === 'millions') return new Decimal(1_000_000);
  return new Decimal(1);
}

/**
 * Evaluate statement coverage across all sheets and raw document text.
 */
function detectStatementCoverage(
  sheets: IntakeSheetData[],
  rawText: string
): FinancialValidationReport['statementCoverage'] {
  const namesAndText = `${sheets.map((s) => `${s.name} ${s.contentKind}`).join(' ')} ${rawText.slice(0, 20_000)}`.toLowerCase();

  return {
    trialBalance:
      sheets.some((s) => s.contentKind === 'trial_balance') ||
      /\btrial\s+balance\b|\bsummen[\s-]+und\s+saldenliste\b|\bbalance\s+g[eé]n[eé]rale\b/i.test(namesAndText),
    incomeStatement:
      sheets.some((s) => s.contentKind === 'income_statement') ||
      /\bincome\s+statement\b|\bprofit\s+(?:and|&)\s+loss\b|\bstatement\s+of\s+(?:profit|comprehensive\s+income|operations)\b|\bgewinn[\s-]+und\s+verlust/i.test(namesAndText),
    balanceSheet:
      sheets.some((s) => s.contentKind === 'balance_sheet') ||
      /\bbalance\s+sheet\b|\bstatement\s+of\s+financial\s+position\b|\bbilanz\b|\bbilan\b/i.test(namesAndText),
    cashFlow:
      /\bcash\s+flow\s+statement\b|\bstatement\s+of\s+cash\s+flows\b|\boperating\s+activities\b.*\binvesting\s+activities\b/is.test(namesAndText),
    equityChanges:
      /\bstatement\s+of\s+changes\s+in\s+equity\b|\bchanges\s+in\s+shareholders['’]?\s+equity\b/i.test(namesAndText),
    notesAndDisclosures:
      /\bnotes\s+to\s+(?:the\s+)?financial\s+statements\b|\baccounting\s+policies\b|\bsignificant\s+accounting\s+judgments\b|\bdisclosures\b/i.test(namesAndText),
  };
}

/**
 * Run comprehensive financial data validation on an IntakeDocumentResult.
 * Never alters balances or forces an imbalanced Trial Balance to balance.
 */
export function validateIntakeDocument(
  doc: Pick<
    IntakeDocumentResult,
    'sheets' | 'metadata' | 'signConvention' | 'tbDiagnostic' | 'rawText' | 'processingLimits'
  >
): FinancialValidationReport {
  const issues: FinancialValidationIssue[] = [];
  const mult = scaleFactor(doc.metadata.scale);
  const includedSheets = doc.sheets.filter((s) => s.included);
  const activeSheets = includedSheets.length > 0 ? includedSheets : doc.sheets;

  const primarySheet =
    activeSheets.find((s) => s.contentKind === 'trial_balance') ??
    activeSheets.find((s) => s.contentKind === 'balance_sheet' || s.contentKind === 'income_statement') ??
    activeSheets[0];

  const statementCoverage = detectStatementCoverage(activeSheets, doc.rawText || '');

  // Surface any processing limit notices directly in the validation issues list
  for (const lim of doc.processingLimits ?? []) {
    issues.push({
      id: `limit-${lim.dimension}-${lim.scope}`,
      severity: 'warning',
      category: 'limits',
      code: `LIMIT_${lim.dimension.toUpperCase()}`,
      message: lim.message,
    });
  }

  if (!primarySheet || primarySheet.rows.length === 0) {
    issues.push({
      id: 'no-rows',
      severity: 'error',
      category: 'data_quality',
      code: 'NO_FINANCIAL_ROWS',
      message: 'No readable financial account rows were extracted. Review column mappings or upload a valid tabular statement.',
    });
    return {
      status: 'Errors Found',
      trialBalance: {
        evaluated: false,
        totalDebits: 0,
        totalCredits: 0,
        difference: 0,
        isBalanced: false,
        hasOpeningOrPriorBalances: false,
        duplicateAccountCount: 0,
        missingAccountCodeCount: 0,
        invalidAmountCount: 0,
        unmappedAccountCount: 0,
        unmappedAccountSamples: [],
        detectedCurrencies: doc.metadata.currency ? [doc.metadata.currency] : [],
        hasInconsistentCurrencies: false,
        periodMismatchCount: 0,
      },
      financialStatements: {
        evaluated: false,
        totalAssets: 0,
        totalLiabilities: 0,
        totalEquityWithIncome: 0,
        netIncomeImplied: 0,
        accountingEquationVariance: 0,
        accountingEquationBalanced: false,
        revenueTotal: 0,
        expensesTotal: 0,
      },
      statementCoverage,
      issues,
    };
  }

  const mapping = primarySheet.columnMapping;
  const codeCol = primarySheet.headers.find((h) => mapping[h] === 'account_code');
  const nameCol = primarySheet.headers.find((h) => mapping[h] === 'account_name');
  const drCol = primarySheet.headers.find((h) => mapping[h] === 'debit');
  const crCol = primarySheet.headers.find((h) => mapping[h] === 'credit');
  const signedCol = primarySheet.headers.find((h) => mapping[h] === 'signed_balance');
  const priorCol = primarySheet.headers.find((h) => mapping[h] === 'prior_balance');
  const dateCol = primarySheet.headers.find((h) => mapping[h] === 'date');

  const expectedPeriodYear = (() => {
    const m = (doc.metadata.periodEnd || '').match(/(20\d{2}|19\d{2})/);
    return m ? Number(m[1]) : null;
  })();

  let totalDebits = new Decimal(0);
  let totalCredits = new Decimal(0);
  let duplicateAccountCount = 0;
  let missingAccountCodeCount = 0;
  let invalidAmountCount = 0;
  let periodMismatchCount = 0;
  const unmappedAccountSamples: string[] = [];
  let unmappedAccountCount = 0;
  const currencySet = new Set<string>();
  if (doc.metadata.currency) currencySet.add(doc.metadata.currency.toUpperCase());

  const duplicateCodes: string[] = [];
  const invalidAmountRows: string[] = [];
  const periodMismatchRows: string[] = [];

  // Accounting equation accumulators (in natural signed terms: Assets Dr+, Liabilities Cr+, Equity Cr+, Income Cr+, Expense Dr+)
  let assetsDec = new Decimal(0);
  let liabilitiesDec = new Decimal(0);
  let equityDec = new Decimal(0);
  let revenueDec = new Decimal(0);
  let expensesDec = new Decimal(0);
  let mappedBsOrPlCount = 0;

  const accountRows = primarySheet.rows.filter((r) => !r.isSubtotal);
  const seenKeyMap = new Map<string, number>();

  for (const row of accountRows) {
    const code = codeCol ? String(row.cells[codeCol] ?? '').trim() : '';
    const name = nameCol ? String(row.cells[nameCol] ?? '').trim() : String(row.cells[primarySheet.headers[0]] ?? '').trim();

    if (codeCol && !code && name) {
      missingAccountCodeCount++;
    }

    const dedupKey = code ? `code:${code.toLowerCase()}` : name ? `name:${name.toLowerCase()}` : '';
    if (dedupKey) {
      const prev = seenKeyMap.get(dedupKey) ?? 0;
      if (prev >= 1) {
        duplicateAccountCount++;
        if (duplicateCodes.length < 8) duplicateCodes.push(code || name);
      }
      seenKeyMap.set(dedupKey, prev + 1);
    }

    // Track row-level unreadable or non-numeric amount cells
    const amountColsToCheck = [drCol, crCol, signedCol].filter((c): c is string => Boolean(c));
    let rowHasInvalid = Boolean(row.unreadableCols && row.unreadableCols.length > 0);

    for (const col of amountColsToCheck) {
      const rawStr = (row.rawCells[col] ?? '').trim();
      if (!rawStr) continue;
      const parsed = parseUniversalNumber(rawStr);
      if (parsed.currencyHint) currencySet.add(parsed.currencyHint.toUpperCase());
      if (parsed.value === null && !parsed.wasZeroPlaceholder) {
        rowHasInvalid = true;
      }
    }
    if (rowHasInvalid) {
      invalidAmountCount++;
      if (invalidAmountRows.length < 8) invalidAmountRows.push(`Row ${row.sourceRef.rowNumber} (${code || name || 'unnamed'})`);
    }

    // Period consistency check if a date column exists and reporting year is known
    if (dateCol && expectedPeriodYear) {
      const rawDate = String(row.cells[dateCol] ?? row.rawCells[dateCol] ?? '').trim();
      if (rawDate) {
        const iso = parseFlexibleDateToIso(rawDate);
        if (iso) {
          const rowYear = Number(iso.slice(0, 4));
          if (Math.abs(rowYear - expectedPeriodYear) > 1) {
            periodMismatchCount++;
            if (periodMismatchRows.length < 6) periodMismatchRows.push(`Row ${row.sourceRef.rowNumber}: ${iso}`);
          }
        }
      }
    }

    // Compute exact signed Debit(+) / Credit(-) balance using Decimal.js
    let signedDrMinusCr = new Decimal(0);
    if (drCol || crCol) {
      const rawDr = drCol ? parseUniversalNumber(row.cells[drCol]).value : null;
      const rawCr = crCol ? parseUniversalNumber(row.cells[crCol]).value : null;
      const drD = rawDr !== null ? new Decimal(rawDr).times(mult) : new Decimal(0);
      const crD = rawCr !== null ? new Decimal(rawCr).times(mult) : new Decimal(0);
      if (drD.gte(0)) {
        totalDebits = totalDebits.plus(drD);
      } else {
        totalCredits = totalCredits.plus(drD.abs());
      }
      if (crD.gte(0)) {
        totalCredits = totalCredits.plus(crD);
      } else {
        totalDebits = totalDebits.plus(crD.abs());
      }
      signedDrMinusCr = drD.minus(crD);
    } else if (signedCol) {
      const rawSigned = parseUniversalNumber(row.cells[signedCol]).value;
      if (rawSigned !== null) {
        const scaled = new Decimal(rawSigned).times(mult);
        const normalized = doc.signConvention === 'credit_positive' ? scaled.negated() : scaled;
        if (normalized.gte(0)) totalDebits = totalDebits.plus(normalized);
        else totalCredits = totalCredits.plus(normalized.abs());
        signedDrMinusCr = normalized;
      }
    }

    // Map account via universal 4-tier CoA mapper for unmapped detection & accounting equation check
    if (code || name) {
      const mapped = mapSingleAccount(code, name);
      if (mapped.statementLine === 'unmapped') {
        unmappedAccountCount++;
        if (unmappedAccountSamples.length < 10) {
          unmappedAccountSamples.push(code ? `${code} ${name}`.trim() : name);
        }
      } else {
        mappedBsOrPlCount++;
        const section = LINE_SECTION_MAP.get(mapped.statementLine);
        if (section === 'Current Assets' || section === 'Non-Current Assets') {
          // Assets are natural Debit (+)
          assetsDec = assetsDec.plus(signedDrMinusCr);
        } else if (section === 'Current Liabilities' || section === 'Non-Current Liabilities') {
          // Liabilities are natural Credit (-) -> flip sign for positive Liability total
          liabilitiesDec = liabilitiesDec.plus(signedDrMinusCr.negated());
        } else if (section === 'Equity') {
          // Equity is natural Credit (-) -> flip sign for positive Equity total
          equityDec = equityDec.plus(signedDrMinusCr.negated());
        } else if (section === 'Income Statement') {
          if (mapped.statementLine === 'revenue' || mapped.statementLine === 'finance_income') {
            revenueDec = revenueDec.plus(signedDrMinusCr.negated());
          } else {
            expensesDec = expensesDec.plus(signedDrMinusCr);
          }
        }
      }
    }
  }

  const tbDiff = totalDebits.minus(totalCredits);
  const tbEvaluated = Boolean(drCol || crCol || signedCol) && accountRows.length > 0;
  const tbBalanced = tbEvaluated && tbDiff.abs().lte(0.05);
  const hasOpeningOrPriorBalances = Boolean(priorCol);
  const detectedCurrencies = Array.from(currencySet);
  const hasInconsistentCurrencies = detectedCurrencies.length > 1;

  // Accounting equation: Assets = Liabilities + Equity + Net Income (Revenue - Expenses)
  const netIncomeImplied = revenueDec.minus(expensesDec);
  const totalEquityWithIncome = equityDec.plus(netIncomeImplied);
  const eqVariance = assetsDec.minus(liabilitiesDec.plus(totalEquityWithIncome));
  const fsEvaluated = mappedBsOrPlCount >= 2 && (assetsDec.abs().gt(0) || liabilitiesDec.abs().gt(0) || equityDec.abs().gt(0));
  const eqBalanced = fsEvaluated && eqVariance.abs().lte(0.05);

  // Emit transparent, actionable validation findings
  if (tbEvaluated && !tbBalanced && primarySheet.contentKind === 'trial_balance') {
    issues.push({
      id: 'tb-out-of-balance',
      severity: 'error',
      category: 'trial_balance',
      code: 'TB_OUT_OF_BALANCE',
      message: `Trial Balance is out of balance by ${tbDiff.toFixed(2)} (Total Debits ${totalDebits.toFixed(2)} vs. Total Credits ${totalCredits.toFixed(2)}). CalcuAudit never auto-balances an imbalanced Trial Balance — review missing lines or sign convention.`,
    });
  }

  if (duplicateAccountCount > 0) {
    issues.push({
      id: 'tb-duplicate-accounts',
      severity: 'warning',
      category: 'trial_balance',
      code: 'DUPLICATE_ACCOUNTS',
      message: `${duplicateAccountCount} duplicate account code/name line(s) detected: ${duplicateCodes.join(', ')}.`,
      affectedRows: duplicateCodes,
    });
  }

  if (missingAccountCodeCount > 0) {
    issues.push({
      id: 'tb-missing-codes',
      severity: 'warning',
      category: 'trial_balance',
      code: 'MISSING_ACCOUNT_CODES',
      message: `${missingAccountCodeCount} account row(s) are missing an Account Code in column "${codeCol}".`,
    });
  }

  if (invalidAmountCount > 0) {
    issues.push({
      id: 'tb-invalid-amounts',
      severity: 'error',
      category: 'data_quality',
      code: 'INVALID_AMOUNTS',
      message: `${invalidAmountCount} row(s) contain unreadable or non-numeric monetary amounts (${invalidAmountRows.join(', ')}).`,
      affectedRows: invalidAmountRows,
    });
  }

  if (unmappedAccountCount > 0) {
    issues.push({
      id: 'tb-unmapped-accounts',
      severity: 'warning',
      category: 'trial_balance',
      code: 'UNMAPPED_ACCOUNTS',
      message: `${unmappedAccountCount} account(s) could not be auto-mapped to a standard financial statement line (${unmappedAccountSamples.slice(0, 5).join(', ')}${unmappedAccountSamples.length > 5 ? '…' : ''}). Assign them in the Chart of Accounts mapper.`,
      affectedRows: unmappedAccountSamples,
    });
  }

  if (hasInconsistentCurrencies) {
    issues.push({
      id: 'tb-mixed-currencies',
      severity: 'warning',
      category: 'data_quality',
      code: 'INCONSISTENT_CURRENCIES',
      message: `Multiple currencies detected across document/rows (${detectedCurrencies.join(', ')}). Confirm base reporting currency and FX conversion rates.`,
    });
  }

  if (periodMismatchCount > 0) {
    issues.push({
      id: 'tb-period-mismatch',
      severity: 'warning',
      category: 'data_quality',
      code: 'PERIOD_MISMATCH',
      message: `${periodMismatchCount} row date(s) fall outside the detected reporting period (${doc.metadata.periodEnd || expectedPeriodYear}): ${periodMismatchRows.join(', ')}.`,
      affectedRows: periodMismatchRows,
    });
  }

  if (fsEvaluated && !eqBalanced && primarySheet.contentKind === 'trial_balance' && unmappedAccountCount === 0) {
    issues.push({
      id: 'fs-accounting-equation',
      severity: 'error',
      category: 'financial_statements',
      code: 'ACCOUNTING_EQUATION_VARIANCE',
      message: `Accounting equation variance of ${eqVariance.toFixed(2)}: Assets (${assetsDec.toFixed(2)}) ≠ Liabilities (${liabilitiesDec.toFixed(2)}) + Equity & Net Income (${totalEquityWithIncome.toFixed(2)}).`,
    });
  }

  const hasErrors = issues.some((i) => i.severity === 'error');
  const hasWarnings = issues.some((i) => i.severity === 'warning');
  const status: FinancialValidationReport['status'] = hasErrors
    ? 'Errors Found'
    : hasWarnings
    ? 'Needs Review'
    : 'Valid';

  return {
    status,
    trialBalance: {
      evaluated: tbEvaluated,
      totalDebits: Number(totalDebits.toFixed(2)),
      totalCredits: Number(totalCredits.toFixed(2)),
      difference: Number(tbDiff.toFixed(2)),
      isBalanced: tbBalanced,
      hasOpeningOrPriorBalances,
      duplicateAccountCount,
      missingAccountCodeCount,
      invalidAmountCount,
      unmappedAccountCount,
      unmappedAccountSamples,
      detectedCurrencies,
      hasInconsistentCurrencies,
      periodMismatchCount,
    },
    financialStatements: {
      evaluated: fsEvaluated,
      totalAssets: Number(assetsDec.toFixed(2)),
      totalLiabilities: Number(liabilitiesDec.toFixed(2)),
      totalEquityWithIncome: Number(totalEquityWithIncome.toFixed(2)),
      netIncomeImplied: Number(netIncomeImplied.toFixed(2)),
      accountingEquationVariance: Number(eqVariance.toFixed(2)),
      accountingEquationBalanced: eqBalanced,
      revenueTotal: Number(revenueDec.toFixed(2)),
      expensesTotal: Number(expensesDec.toFixed(2)),
    },
    statementCoverage,
    issues,
  };
}
