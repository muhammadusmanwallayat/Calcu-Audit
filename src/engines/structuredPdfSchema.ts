import { z } from 'zod';

// ============================================================================
// STRICT MULTIMODAL GEMINI STRUCTURED OUTPUT SCHEMA FOR FINANCIAL AUDIT PACKS
// Eliminates fragile PDF line-splitting/regex column shifts by extracting
// directly into strictly typed, schema-validated JSON.
// ============================================================================

export const StructuredEngagementMetadataSchema = z.object({
  client_name: z.string().min(1),
  engagement_id: z.string().default(''),
  currency: z.string().default('USD'),
  framework: z.string().default('IFRS'),
  period_end: z.string().default(''),
  audit_period: z.string().default(''),
  fiscal_year: z.string().default(''),
  partner: z.string().default('Assigned Engagement Partner'),
  manager: z.string().default('Assigned Audit Reviewer'),
  senior: z.string().default(''),
  preparer: z.string().default('Lead Audit Preparer'),
  client_ceo: z.string().default(''),
  client_cfo: z.string().default(''),
  client_controller: z.string().default(''),
  governance: z.string().default(''),
  overall_risk: z.string().default('High'),
  management_bonus_triggers: z.string().default(''),
});

export const StructuredMaterialitySchema = z.object({
  benchmark_name: z.string().default('Profit Before Tax'),
  benchmark_pbt: z.number().default(0),
  overall_materiality: z.number().nonnegative().default(0),
  performance_materiality: z.number().nonnegative().default(0),
  clearly_trivial: z.number().nonnegative().default(0),
  specific_materiality: z.number().nonnegative().default(0),
  rationale: z.string().default(''),
});

export const StructuredTrialBalanceRowSchema = z.object({
  account_code: z.string().min(1),
  account_name: z.string().min(1),
  fs_mapping: z.string().default(''),
  prior_balance: z.number().default(0),
  unadjusted_balance: z.number(), // positive = Debit, negative = Credit (parentheses in PDF)
});

export const StructuredIsa240JournalSchema = z.object({
  je_id: z.string().min(1),
  timestamp: z.string().default(''),
  posted_by: z.string().default('Finance User'),
  debit_account: z.string().default(''),
  credit_account: z.string().default(''),
  amount: z.number(),
  risk_level: z.enum(['Critical', 'High', 'Medium', 'Low']).default('High'),
  finding: z.string().default(''),
  linked_aje: z.string().default(''),
});

export const StructuredBankLineItemSchema = z.object({
  reference: z.string().default(''),
  date: z.string().default(''),
  description: z.string().default(''),
  amount: z.number(),
  is_window_dressing: z.boolean().optional(),
  is_stale: z.boolean().optional(),
  age_months: z.number().optional(),
});

export const StructuredBankReconciliationSchema = z.object({
  account_code: z.string().default('1010'),
  confirmation_ref: z.string().default(''),
  confirmed_bank_balance: z.number().default(0),
  deposits_in_transit: z.array(StructuredBankLineItemSchema).default([]),
  outstanding_checks: z.array(StructuredBankLineItemSchema).default([]),
  stale_checks: z.array(StructuredBankLineItemSchema).default([]),
  gl_balance: z.number().default(0),
  restricted_cash_items: z
    .array(
      z.object({
        account_code: z.string().default('1030'),
        description: z.string().default('Restricted Cash'),
        amount: z.number(),
        standard: z.string().default('IAS 7.48'),
      })
    )
    .default([]),
});

export const StructuredEclBucketSchema = z.object({
  bucket_label: z.string().min(1),
  gross_ar: z.number().nonnegative(),
  client_ecl_pct: z.number().nonnegative().default(0),
  client_ecl: z.number().nonnegative().default(0),
  auditor_ecl_pct: z.number().nonnegative().default(0),
  auditor_ecl: z.number().nonnegative().default(0),
  shortfall: z.number().default(0),
});

export const StructuredUnrecordedLiabilitySchema = z.object({
  supplier: z.string().min(1),
  invoice_number: z.string().default(''),
  payment_date: z.string().default(''),
  service_period: z.string().default(''),
  description: z.string().default(''),
  expense_account: z.string().default('6210'),
  amount: z.number().nonnegative(),
  linked_aje: z.string().default(''),
});

export const StructuredInventoryFixedAssetSchema = z.object({
  account_code: z.string().default(''),
  category: z.string().min(1),
  book_value: z.number().nonnegative().default(0),
  misstatement_amount: z.number().default(0), // signed or magnitude of write-down/reclass
  type: z.enum(['shrinkage', 'nrv', 'wip_overhead', 'ppe_repairs', 'other']).default('other'),
  finding: z.string().default(''),
  linked_aje: z.string().default(''),
});

export const StructuredAuditAdjustmentSchema = z.object({
  aje_id: z.string().min(1),
  area: z.string().default('General Ledger'),
  standard: z.string().default('IFRS / ISA'),
  description: z.string().default(''),
  debit_account: z.string().default(''),
  credit_account: z.string().default(''),
  amount: z.number().nonnegative(),
  pbt_impact: z.number().default(0), // signed: negative reduces PBT
  revenue_impact: z.number().default(0), // signed: negative reduces Revenue
  cogs_impact: z.number().default(0), // signed: positive increases COGS
  opex_impact: z.number().default(0), // signed: positive increases OpEx
  cash_impact: z.number().default(0), // signed: negative reduces unrestricted cash
  unrecorded_payables_cash_impact: z.number().nonnegative().default(0),
  client_status: z.enum(['Booked', 'Unadjusted']).default('Unadjusted'),
});

export const StructuredCovenantsCompletionSchema = z.object({
  lender_name: z.string().default(''),
  loan_account_code: z.string().default(''),
  min_interest_coverage: z.number().nullable().default(null),
  min_cash: z.number().nullable().default(null),
  max_debt_to_equity: z.number().nullable().default(null),
  related_party_restriction: z.boolean().default(false),
  related_party_loan_account: z.string().default(''),
  unauthorized_officer_loan_amount: z.number().nonnegative().default(0),
  unauthorized_officer_loan_description: z.string().default(''),
  long_term_debt_amount: z.number().nonnegative().default(0),
  unrecorded_payables_total: z.number().nonnegative().default(0),
  completion_gate_status: z.string().default('Blocked'),
  total_da: z.number().nonnegative().default(0),
});

export const StructuredAuditPdfExtractionSchema = z.object({
  engagement_metadata: StructuredEngagementMetadataSchema,
  materiality: StructuredMaterialitySchema,
  trial_balance: z.array(StructuredTrialBalanceRowSchema).default([]),
  isa240_journals: z.array(StructuredIsa240JournalSchema).default([]),
  bank_reconciliation: StructuredBankReconciliationSchema.optional(),
  ecl_aging_matrix: z.array(StructuredEclBucketSchema).default([]),
  unrecorded_liabilities: z.array(StructuredUnrecordedLiabilitySchema).default([]),
  inventory_and_fixed_assets: z.array(StructuredInventoryFixedAssetSchema).default([]),
  audit_adjustments: z.array(StructuredAuditAdjustmentSchema).default([]),
  covenants_and_completion: StructuredCovenantsCompletionSchema.optional(),
});

export type StructuredAuditPdfExtraction = z.infer<typeof StructuredAuditPdfExtractionSchema>;
export type StructuredEclBucket = z.infer<typeof StructuredEclBucketSchema>;
export type StructuredInventoryFixedAsset = z.infer<typeof StructuredInventoryFixedAssetSchema>;
export type StructuredAuditAdjustment = z.infer<typeof StructuredAuditAdjustmentSchema>;
export type StructuredUnrecordedLiability = z.infer<typeof StructuredUnrecordedLiabilitySchema>;

/**
 * Strips concatenated PDF table header suffixes (e.g., "(FY2024 Audited FY2025 Unadj.)",
 * "(Prior Current)", "(Debit Credit)") from extracted account names.
 */
export function sanitizeAccountName(raw: string): string {
  return String(raw || '')
    .replace(
      /\s*\((?:[^)]*(?:FY\s*\d{2,4}|20\d{2}|Audited|Unadj\.?|Unadjusted|Prior\s*Year|Comparative|Debit\s+Credit|Dr\s+Cr)[^)]*)\)\s*/gi,
      ' '
    )
    .replace(/\b(?:FY\s*\d{2,4}\s*(?:Audited|Unadj\.?|Unadjusted)\s*){1,2}$/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function isPlaceholderEntityName(name: string | undefined | null): boolean {
  const cleaned = String(name || '').trim();
  if (cleaned.length < 2) return true;
  return /^(?:unnamed[-_\s]*entity|unknown(?:\s*entity|\s*company)?|untitled|n\/a|none|null|sample\s*entity)$/i.test(
    cleaned
  );
}

/**
 * Normalizes and sanitizes raw structured JSON returned by Gemini Multimodal PDF extraction
 * prior to Zod schema validation.
 */
export function sanitizeStructuredPdfExtraction(rawObj: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...rawObj };

  if (next.engagement_metadata && typeof next.engagement_metadata === 'object') {
    const meta = { ...(next.engagement_metadata as Record<string, unknown>) };
    if (typeof meta.client_name === 'string') {
      meta.client_name = meta.client_name.replace(/\s{2,}/g, ' ').trim();
    }
    next.engagement_metadata = meta;
  }

  if (Array.isArray(next.trial_balance)) {
    next.trial_balance = next.trial_balance
      .filter((row: unknown) => {
        if (!row || typeof row !== 'object') return false;
        const r = row as Record<string, unknown>;
        const code = String(r.account_code ?? '').trim();
        const name = String(r.account_name ?? '').trim();
        if (!code || !name) return false;
        // Drop subtotal / total summary lines accidentally included inside TB rows
        if (/^(?:total|grand\s*total|subtotal|net\s*total|check\s*sum)\b/i.test(code)) return false;
        if (/^(?:total\s+trial\s+balance|total\s+debits?|total\s+credits?|grand\s+total)\b/i.test(name)) return false;
        return true;
      })
      .map((row: unknown) => {
        const r = { ...(row as Record<string, unknown>) };
        const cleanName = sanitizeAccountName(String(r.account_name ?? ''));
        return {
          ...r,
          account_code: String(r.account_code ?? '').trim(),
          account_name: cleanName || String(r.account_name ?? '').trim(),
        };
      });
  }

  if (Array.isArray(next.audit_adjustments)) {
    next.audit_adjustments = next.audit_adjustments.map((a: Record<string, unknown>) => ({
      ...a,
      client_status:
        typeof a.client_status === 'string' && /^(booked|posted|recorded|adjusted)$/i.test(a.client_status.trim())
          ? 'Booked'
          : 'Unadjusted',
    }));
  }

  if (Array.isArray(next.isa240_journals)) {
    next.isa240_journals = next.isa240_journals.map((j: Record<string, unknown>) => ({
      ...j,
      risk_level:
        typeof j.risk_level === 'string' && /^critical$/i.test(j.risk_level.trim())
          ? 'Critical'
          : typeof j.risk_level === 'string' && /^high$/i.test(j.risk_level.trim())
          ? 'High'
          : typeof j.risk_level === 'string' && /^low$/i.test(j.risk_level.trim())
          ? 'Low'
          : 'Medium',
    }));
  }

  if (Array.isArray(next.inventory_and_fixed_assets)) {
    next.inventory_and_fixed_assets = next.inventory_and_fixed_assets.map((item: Record<string, unknown>) => {
      const rawType = String(item.type || '').toLowerCase();
      const normalizedType =
        rawType === 'shrinkage' || rawType === 'nrv' || rawType === 'wip_overhead' || rawType === 'ppe_repairs'
          ? rawType
          : /shrink/i.test(String(item.finding || ''))
          ? 'shrinkage'
          : /nrv|net realizable/i.test(String(item.finding || ''))
          ? 'nrv'
          : /wip|idle|overhead/i.test(String(item.finding || ''))
          ? 'wip_overhead'
          : /ppe|repair|maintenance/i.test(String(item.finding || ''))
          ? 'ppe_repairs'
          : 'other';
      return { ...item, type: normalizedType };
    });
  }

  return next;
}

/**
 * Verifies a multimodal structured PDF extraction payload is complete and not silently truncated
 * (e.g., dropped P&L pages, all-$0.00 rows, or placeholder entity name).
 */
export function validateStructuredPdfCompleteness(data: StructuredAuditPdfExtraction): {
  complete: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];

  if (!data.trial_balance || data.trial_balance.length === 0) {
    reasons.push('Trial Balance contains 0 extracted rows.');
    return { complete: false, reasons };
  }

  const nonZeroCount = data.trial_balance.filter((r) => Math.abs(r.unadjusted_balance) > 0.005).length;
  if (nonZeroCount === 0) {
    reasons.push('All extracted Trial Balance rows have $0.00 unadjusted balances.');
  }

  if (isPlaceholderEntityName(data.engagement_metadata?.client_name)) {
    reasons.push(`Entity name "${data.engagement_metadata?.client_name || ''}" is empty or a placeholder.`);
  }

  // Check for dropped P&L pages when standard 4-digit GL ranges are used (4xxx revenue present, 6xxx opex missing)
  let hasRevenue4xxx = false;
  let opex6xxxAbsSum = 0;
  let hasFourDigitCodes = 0;
  for (const row of data.trial_balance) {
    const digits = row.account_code.replace(/[^0-9]/g, '');
    if (digits.length >= 4) {
      hasFourDigitCodes++;
      const codeNum = Number(digits.slice(0, 4));
      if (codeNum >= 4000 && codeNum <= 4999 && Math.abs(row.unadjusted_balance) > 0.005) {
        hasRevenue4xxx = true;
      }
      if (codeNum >= 6000 && codeNum <= 6999) {
        opex6xxxAbsSum += Math.abs(row.unadjusted_balance);
      }
    }
  }
  if (hasFourDigitCodes >= 10 && hasRevenue4xxx && opex6xxxAbsSum < 0.01) {
    reasons.push('Revenue (4000–4999) was extracted, but Operating Expenses (6000–6999) sum to $0.00 (possible dropped PDF page).');
  }

  return {
    complete: reasons.length === 0,
    reasons,
  };
}

