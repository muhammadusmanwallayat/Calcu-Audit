// ============================================================================
// CALCUAUDIT — LAYERED LOCAL-FIRST FILE INTAKE TYPES (LAYERS 1–7)
// All parsing runs locally in a Web Worker unless optional Layer 5 AI fallback
// is explicitly triggered. Zero server or API key required for Layers 1–4 & 6.
// ============================================================================

import type { IntakeLimitsConfig, ProcessingLimitNotice } from './config';

export const MAX_INTAKE_FILE_BYTES = 50 * 1024 * 1024; // 50 MB

export type DetectedMagicType =
  | 'pdf'
  | 'xlsx'
  | 'xlsm'
  | 'xlsb'
  | 'ods'
  | 'xls'
  | 'docx'
  | 'doc'
  | 'csv'
  | 'tsv'
  | 'txt'
  | 'png'
  | 'jpg'
  | 'zip'
  | 'unknown';

export type SheetContentKind =
  | 'trial_balance'
  | 'income_statement'
  | 'balance_sheet'
  | 'aje_schedule'
  | 'je_list'
  | 'bank_reconciliation'
  | 'ecl_schedule'
  | 'unrecorded_liabilities'
  | 'covenants'
  | 'materiality'
  | 'client_profile'
  | 'other';

export type DetectedLayoutKind =
  | 'code_name_dr_cr'
  | 'code_name_signed'
  | 'name_amount_only'
  | 'financial_statement'
  | 'multi_period_comparative'
  | 'dotted_leader_free_text'
  | 'key_value_metadata'
  | 'generic_table';

export type ColumnSemanticRole =
  | 'account_code'
  | 'account_name'
  | 'debit'
  | 'credit'
  | 'signed_balance'
  | 'prior_balance'
  | 'fs_mapping'
  | 'notes'
  | 'date'
  | 'reference'
  | 'ignore';

export type IntakeSignConvention =
  | 'separate_dr_cr'
  | 'debit_positive'
  | 'credit_positive'
  | 'unknown';

export type IntakeScaleUnit = 'units' | 'thousands' | 'millions';

export type TextEncodingOption =
  | 'auto'
  | 'utf-8'
  | 'utf-16le'
  | 'utf-16be'
  | 'windows-1252'
  | 'iso-8859-1';

export type DelimiterOption = 'auto' | ',' | ';' | '\t' | '|';

export interface IntakeSourceRef {
  fileName: string;
  sheetOrPage: string;
  rowNumber: number; // 1-indexed source row / line
}

export interface IntakeRow {
  id: string;
  cells: Record<string, string | number | null>;
  rawCells: Record<string, string>;
  sourceRef: IntakeSourceRef;
  isSubtotal: boolean;
  isHidden?: boolean;
  isDuplicate?: boolean;
  isOcrDerived?: boolean;
  isAiExtracted?: boolean;
  confidence: number; // 0..1
  footnoteMarkers?: string[];
  formulaMissingCacheCols?: string[];
  unreadableCols?: string[];
  indentLevel?: number;
}

export interface SubtotalCrossCheck {
  label: string;
  sourceRef: IntakeSourceRef;
  reportedAmount: number;
  computedAmount: number;
  variance: number;
  matched: boolean;
}

export interface IntakeSheetData {
  id: string;
  name: string;
  contentKind: SheetContentKind;
  hidden: boolean;
  included: boolean;
  layout: DetectedLayoutKind;
  headerRowIndex: number; // 0-indexed within raw rows
  headers: string[];
  columnMapping: Record<string, ColumnSemanticRole>;
  rows: IntakeRow[];
  subtotalRows: IntakeRow[];
  subtotalCrossChecks: SubtotalCrossCheck[];
  metadataKv: Record<string, string>;
  rawMatrix?: string[][];
  warnings: string[];
  hiddenRowCount: number;
  hiddenColCount: number;
  formulaMissingCacheCount: number;
  ocrDerived: boolean;
  aiExtracted: boolean;
  confidence: number; // 0..1
}

export interface DetectedEntityMetadata {
  entityName: string;
  currency: string;
  periodEnd: string;
  framework: string;
  scale: IntakeScaleUnit;
  scaleEvidence?: string;
}

export interface TbBalanceDiagnostic {
  tested: boolean;
  balanced: boolean;
  totalDebits: number;
  totalCredits: number;
  variance: number;
  detectedSignConvention: IntakeSignConvention;
  explanation: string;
}

export interface FileIdentificationResult {
  fileName: string;
  fileSize: number;
  declaredExt: string;
  detectedType: DetectedMagicType;
  extensionMismatch: boolean;
  isEncryptedZipOrOle: boolean;
  detectedEncoding?: Exclude<TextEncodingOption, 'auto'>;
  warnings: string[];
}

export interface FinancialValidationIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  category: 'trial_balance' | 'financial_statements' | 'data_quality' | 'limits';
  code: string;
  message: string;
  affectedRows?: string[];
}

export interface FinancialValidationReport {
  status: 'Valid' | 'Needs Review' | 'Errors Found';
  trialBalance: {
    evaluated: boolean;
    totalDebits: number;
    totalCredits: number;
    difference: number;
    isBalanced: boolean;
    hasOpeningOrPriorBalances: boolean;
    duplicateAccountCount: number;
    missingAccountCodeCount: number;
    invalidAmountCount: number;
    unmappedAccountCount: number;
    unmappedAccountSamples: string[];
    detectedCurrencies: string[];
    hasInconsistentCurrencies: boolean;
    periodMismatchCount: number;
  };
  financialStatements: {
    evaluated: boolean;
    totalAssets: number;
    totalLiabilities: number;
    totalEquityWithIncome: number;
    netIncomeImplied: number;
    accountingEquationVariance: number;
    accountingEquationBalanced: boolean;
    revenueTotal: number;
    expensesTotal: number;
  };
  statementCoverage: {
    trialBalance: boolean;
    incomeStatement: boolean;
    balanceSheet: boolean;
    cashFlow: boolean;
    equityChanges: boolean;
    notesAndDisclosures: boolean;
  };
  issues: FinancialValidationIssue[];
}

export interface IntakeParseOptions {
  password?: string;
  encoding?: TextEncodingOption;
  delimiter?: DelimiterOption;
  headerRowOverride?: number;
  excludeHiddenRows?: boolean;
  excludeHiddenCols?: boolean;
  ocrLanguages?: string[]; // e.g. ['eng', 'ara']
  documentType?: string;
  limits?: Partial<IntakeLimitsConfig>;
}

export interface IntakeDocumentResult {
  id: string;
  fileName: string;
  fileSize: number;
  identification: FileIdentificationResult;
  pageOrSheetCount: number;
  detectedLayout: DetectedLayoutKind;
  detectedEncoding?: string;
  detectedDelimiter?: string;
  metadata: DetectedEntityMetadata;
  signConvention: IntakeSignConvention;
  tbDiagnostic: TbBalanceDiagnostic;
  sheets: IntakeSheetData[];
  sectionRouting: Partial<Record<SheetContentKind, string[]>>; // section kind -> sheet IDs
  rawText: string;
  confidence: number; // 0..1
  requiresPassword?: boolean;
  passwordError?: string;
  scannedPages?: number[];
  ocrUsed: boolean;
  requiresMandatoryReview: boolean;
  aiFallbackUsed: boolean;
  aiLabel?: string;
  warnings: string[];
  processingLimits?: ProcessingLimitNotice[];
  failedPagesOrSheets?: string[];
  validationReport?: FinancialValidationReport;
  parseLayerUsed: 'Layer 2 (Spreadsheet)' | 'Layer 2 (Delimited Text)' | 'Layer 3 (PDF Text Layer)' | 'Layer 4 (Local OCR)' | 'Layer 5 (AI Fallback)' | 'Word Extractor';
}

export class IntakePasswordRequiredError extends Error {
  public readonly fileType: 'pdf' | 'excel';
  public readonly incorrectPassword: boolean;
  constructor(message: string, fileType: 'pdf' | 'excel', incorrectPassword = false) {
    super(message);
    this.name = 'IntakePasswordRequiredError';
    this.fileType = fileType;
    this.incorrectPassword = incorrectPassword;
  }
}

export type IntakeProgressFn = (pct: number, stage: string) => void;
