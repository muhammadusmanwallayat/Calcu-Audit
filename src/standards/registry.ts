// ============================================================================
// CALCUAUDIT — UNIVERSAL STANDARDS REGISTRY (PART 5.1)
// Single authoritative mapping of every accounting/audit finding topic to
// accurate, framework-specific citations across 6 global regimes:
//   1. IFRS + ISA (default)
//   2. IFRS for SMEs + ISA
//   3. US GAAP + AICPA AU-C
//   4. US GAAP + PCAOB AS
//   5. UK FRS 102 + ISA (UK)
//   6. Other / Local GAAP (generic labels without hardcoded citations)
// ============================================================================

export type UniversalFrameworkId =
  | 'IFRS_ISA'
  | 'IFRS_SME_ISA'
  | 'US_GAAP_AICPA'
  | 'US_GAAP_PCAOB'
  | 'UK_FRS102_ISA_UK'
  | 'OTHER_LOCAL_GAAP';

export type UniversalCitationTopic =
  | 'debt_classification'
  | 'debt_waiver_post_period'
  | 'restricted_cash_classification'
  | 'restricted_cash_disclosure'
  | 'expected_credit_loss'
  | 'inventory_nrv'
  | 'revenue_cutoff'
  | 'expense_capitalization'
  | 'unrecorded_liabilities'
  | 'bank_cutoff'
  | 'deferred_tax'
  | 'leases'
  | 'materiality'
  | 'materiality_revisit'
  | 'sud_misstatements'
  | 'audit_opinion'
  | 'going_concern'
  | 'journal_entry_fraud'
  | 'related_parties';

export interface UniversalFrameworkMeta {
  id: UniversalFrameworkId;
  label: string;
  accountingFramework: string;
  auditingFramework: string;
  postPeriodWaiverCuresClassification: boolean; // False under IFRS/UK GAAP; True under US GAAP ASC 470-10-45 if >=12m & probable compliance
  goingConcernLookForwardBasis: '12 months from reporting date' | '12 months from financial statement issuance/approval date';
  jurisdictionNotes: string;
}

export const UNIVERSAL_FRAMEWORKS: UniversalFrameworkMeta[] = [
  {
    id: 'IFRS_ISA',
    label: 'IFRS + ISA (Default)',
    accountingFramework: 'IFRS Accounting Standards (IASB)',
    auditingFramework: 'International Standards on Auditing (ISA)',
    postPeriodWaiverCuresClassification: false,
    goingConcernLookForwardBasis: '12 months from reporting date',
    jurisdictionNotes: 'Global IFRS & IAASB ISA baseline (incl. IAS 1 2020/2022 non-current liability amendments).',
  },
  {
    id: 'IFRS_SME_ISA',
    label: 'IFRS for SMEs + ISA',
    accountingFramework: 'IFRS for SMEs Accounting Standard',
    auditingFramework: 'International Standards on Auditing (ISA)',
    postPeriodWaiverCuresClassification: false,
    goingConcernLookForwardBasis: '12 months from reporting date',
    jurisdictionNotes: 'Entities without public accountability applying IFRS for SMEs.',
  },
  {
    id: 'US_GAAP_AICPA',
    label: 'US GAAP + AICPA AU-C',
    accountingFramework: 'US GAAP (FASB ASC)',
    auditingFramework: 'AICPA Statements on Auditing Standards (AU-C)',
    postPeriodWaiverCuresClassification: true,
    goingConcernLookForwardBasis: '12 months from financial statement issuance/approval date',
    jurisdictionNotes: 'US private / non-issuer entities audited under AICPA GAAS.',
  },
  {
    id: 'US_GAAP_PCAOB',
    label: 'US GAAP + PCAOB AS',
    accountingFramework: 'US GAAP (FASB ASC)',
    auditingFramework: 'PCAOB Auditing Standards (AS)',
    postPeriodWaiverCuresClassification: true,
    goingConcernLookForwardBasis: '12 months from financial statement issuance/approval date',
    jurisdictionNotes: 'US SEC issuers audited under PCAOB standards.',
  },
  {
    id: 'UK_FRS102_ISA_UK',
    label: 'UK FRS 102 + ISA (UK)',
    accountingFramework: 'UK GAAP (FRS 102)',
    auditingFramework: 'International Standards on Auditing (UK)',
    postPeriodWaiverCuresClassification: false,
    goingConcernLookForwardBasis: '12 months from financial statement issuance/approval date',
    jurisdictionNotes: 'United Kingdom & Republic of Ireland entities reporting under FRS 102.',
  },
  {
    id: 'OTHER_LOCAL_GAAP',
    label: 'Other / Local GAAP (Generic)',
    accountingFramework: 'Applicable Local GAAP',
    auditingFramework: 'Applicable Local Auditing Standards',
    postPeriodWaiverCuresClassification: false,
    goingConcernLookForwardBasis: '12 months from reporting date',
    jurisdictionNotes: 'Jurisdiction-neutral mode displaying generic accounting principles without specific paragraph citations.',
  },
];

export interface UniversalCitation {
  topic: UniversalCitationTopic;
  ref: string;
  guidance: string;
}

const REGISTRY: Record<UniversalFrameworkId, Record<UniversalCitationTopic, UniversalCitation>> = {
  IFRS_ISA: {
    debt_classification: { topic: 'debt_classification', ref: 'IAS 1.69–76', guidance: 'Classify liability as current if reporting-date covenant breach removes the right to defer settlement for >=12 months.' },
    debt_waiver_post_period: { topic: 'debt_waiver_post_period', ref: 'IAS 1.76 / IAS 10', guidance: 'Waiver obtained after the reporting date does not alter reporting-date current classification; disclose as non-adjusting post-period event.' },
    restricted_cash_classification: { topic: 'restricted_cash_classification', ref: 'IAS 1.66 / IAS 1.69', guidance: 'Exclude cash restricted from settlement/exchange for >=12 months from Current Assets.' },
    restricted_cash_disclosure: { topic: 'restricted_cash_disclosure', ref: 'IAS 7.48', guidance: 'Disclose significant cash and cash equivalent balances not available for use by the entity.' },
    expected_credit_loss: { topic: 'expected_credit_loss', ref: 'IFRS 9', guidance: 'Measure lifetime Expected Credit Losses (ECL) on adjusted gross trade receivables.' },
    inventory_nrv: { topic: 'inventory_nrv', ref: 'IAS 2', guidance: 'Measure inventories at lower of cost and net realizable value (NRV); recognize write-downs in Cost of Sales.' },
    revenue_cutoff: { topic: 'revenue_cutoff', ref: 'IFRS 15', guidance: 'Recognize revenue only when control transfers to the customer within the reporting period.' },
    expense_capitalization: { topic: 'expense_capitalization', ref: 'IAS 38 / IAS 16', guidance: 'Expense research and routine repairs; capitalize only when strict recognition criteria are demonstrated.' },
    unrecorded_liabilities: { topic: 'unrecorded_liabilities', ref: 'IAS 37', guidance: 'Recognize present obligations for goods or services received on or before the reporting date.' },
    bank_cutoff: { topic: 'bank_cutoff', ref: 'IAS 7 / IAS 1', guidance: 'Reconcile cash balances at period end; reverse post-period window-dressed receipts.' },
    deferred_tax: { topic: 'deferred_tax', ref: 'IAS 12', guidance: 'Evaluate current and deferred tax consequences and deductibility of temporary differences from adjustments.' },
    leases: { topic: 'leases', ref: 'IFRS 16', guidance: 'Recognize right-of-use assets and corresponding lease liabilities.' },
    materiality: { topic: 'materiality', ref: 'ISA 320', guidance: 'Establish Overall Materiality, Performance Materiality, and Clearly Trivial Threshold.' },
    materiality_revisit: { topic: 'materiality_revisit', ref: 'ISA 320.12', guidance: 'Revisit materiality if audit adjustments significantly alter the benchmark.' },
    sud_misstatements: { topic: 'sud_misstatements', ref: 'ISA 450', guidance: 'Accumulate uncorrected misstatements separating quantitative P&L effects from classification/disclosure items.' },
    audit_opinion: { topic: 'audit_opinion', ref: 'ISA 700 / ISA 705', guidance: 'Evaluate Unmodified, Qualified, Adverse, or Disclaimer based on materiality and pervasiveness.' },
    going_concern: { topic: 'going_concern', ref: 'ISA 570 / IAS 1.25', guidance: 'Evaluate going concern and report Material Uncertainty in a separate section (ISA 570.22–23).' },
    journal_entry_fraud: { topic: 'journal_entry_fraud', ref: 'ISA 240', guidance: 'Test appropriateness of manual journal entries and management override risk indicators.' },
    related_parties: { topic: 'related_parties', ref: 'IAS 24 / ISA 550', guidance: 'Identify and disclose related-party transactions and balances.' },
  },
  IFRS_SME_ISA: {
    debt_classification: { topic: 'debt_classification', ref: 'IFRS for SMEs §4.7', guidance: 'Classify liability as current if unconditional right to defer >=12 months does not exist at reporting date.' },
    debt_waiver_post_period: { topic: 'debt_waiver_post_period', ref: 'IFRS for SMEs §32', guidance: 'Post-period waiver is a non-adjusting event after the end of the reporting period.' },
    restricted_cash_classification: { topic: 'restricted_cash_classification', ref: 'IFRS for SMEs §4.5', guidance: 'Exclude restricted cash unavailable for >=12 months from Current Assets.' },
    restricted_cash_disclosure: { topic: 'restricted_cash_disclosure', ref: 'IFRS for SMEs §7.21', guidance: 'Disclose significant cash balances not available for use.' },
    expected_credit_loss: { topic: 'expected_credit_loss', ref: 'IFRS for SMEs §11', guidance: 'Assess objective evidence of impairment on adjusted gross trade receivables.' },
    inventory_nrv: { topic: 'inventory_nrv', ref: 'IFRS for SMEs §13', guidance: 'Measure inventory at lower of cost and estimated selling price less costs to complete and sell.' },
    revenue_cutoff: { topic: 'revenue_cutoff', ref: 'IFRS for SMEs §23', guidance: 'Recognize revenue in the period risks, rewards, or control transfer.' },
    expense_capitalization: { topic: 'expense_capitalization', ref: 'IFRS for SMEs §18 / §17', guidance: 'Expense all internal research and development costs as incurred under IFRS for SMEs §18.14.' },
    unrecorded_liabilities: { topic: 'unrecorded_liabilities', ref: 'IFRS for SMEs §21', guidance: 'Accrue obligations existing at the reporting date.' },
    bank_cutoff: { topic: 'bank_cutoff', ref: 'IFRS for SMEs §7', guidance: 'Verify cash cutoff at period end.' },
    deferred_tax: { topic: 'deferred_tax', ref: 'IFRS for SMEs §29', guidance: 'Evaluate current and deferred income tax effects of adjustments.' },
    leases: { topic: 'leases', ref: 'IFRS for SMEs §20', guidance: 'Classify finance vs operating leases under Section 20.' },
    materiality: { topic: 'materiality', ref: 'ISA 320', guidance: 'Establish Overall, Performance, and Clearly Trivial thresholds.' },
    materiality_revisit: { topic: 'materiality_revisit', ref: 'ISA 320.12', guidance: 'Reassess materiality if adjusted benchmark shifts materially.' },
    sud_misstatements: { topic: 'sud_misstatements', ref: 'ISA 450', guidance: 'Accumulate quantitative and classification misstatements.' },
    audit_opinion: { topic: 'audit_opinion', ref: 'ISA 700 / ISA 705', guidance: 'Determine opinion based on materiality and pervasiveness.' },
    going_concern: { topic: 'going_concern', ref: 'ISA 570 / IFRS for SMEs §3.8', guidance: 'Report material going-concern uncertainty separately.' },
    journal_entry_fraud: { topic: 'journal_entry_fraud', ref: 'ISA 240', guidance: 'Perform journal entry testing for management override indicators.' },
    related_parties: { topic: 'related_parties', ref: 'IFRS for SMEs §33 / ISA 550', guidance: 'Identify and disclose related-party relationships and transactions.' },
  },
  US_GAAP_AICPA: {
    debt_classification: { topic: 'debt_classification', ref: 'ASC 470-10-45', guidance: 'Long-term debt callable on covenant violation is current unless >=12-month waiver obtained before issuance and future compliance is probable.' },
    debt_waiver_post_period: { topic: 'debt_waiver_post_period', ref: 'ASC 470-10-45-11', guidance: 'Under US GAAP, a formal waiver obtained prior to financial statement issuance covering >12 months can preserve non-current classification if future cure/compliance is probable.' },
    restricted_cash_classification: { topic: 'restricted_cash_classification', ref: 'ASC 210-10-45-4', guidance: 'Exclude cash restricted for non-current purposes from Current Assets.' },
    restricted_cash_disclosure: { topic: 'restricted_cash_disclosure', ref: 'ASC 230-10-50', guidance: 'Disclose nature of restrictions and reconcile restricted cash on the Statement of Cash Flows.' },
    expected_credit_loss: { topic: 'expected_credit_loss', ref: 'ASC 326 (CECL)', guidance: 'Measure Current Expected Credit Losses over contractual life of adjusted gross receivables.' },
    inventory_nrv: { topic: 'inventory_nrv', ref: 'ASC 330-10', guidance: 'Measure inventory at lower of cost and net realizable value (LCNRV).' },
    revenue_cutoff: { topic: 'revenue_cutoff', ref: 'ASC 606', guidance: 'Recognize revenue when performance obligations are satisfied by transferring control.' },
    expense_capitalization: { topic: 'expense_capitalization', ref: 'ASC 350 / ASC 730', guidance: 'Expense R&D under ASC 730; evaluate internal-use software capitalization under ASC 350-40.' },
    unrecorded_liabilities: { topic: 'unrecorded_liabilities', ref: 'ASC 405 / ASC 450', guidance: 'Accrue liabilities incurred on or before the balance sheet date.' },
    bank_cutoff: { topic: 'bank_cutoff', ref: 'ASC 230', guidance: 'Ensure cash receipts and disbursements reflect proper period-end cutoff.' },
    deferred_tax: { topic: 'deferred_tax', ref: 'ASC 740', guidance: 'Evaluate deferred tax assets, liabilities, and valuation allowance impacts.' },
    leases: { topic: 'leases', ref: 'ASC 842', guidance: 'Recognize ROU assets and lease liabilities under ASC 842.' },
    materiality: { topic: 'materiality', ref: 'AU-C 320', guidance: 'Determine materiality and performance materiality under AICPA AU-C 320.' },
    materiality_revisit: { topic: 'materiality_revisit', ref: 'AU-C 320.12', guidance: 'Revise materiality if audit findings materially change the benchmark.' },
    sud_misstatements: { topic: 'sud_misstatements', ref: 'AU-C 450', guidance: 'Accumulate uncorrected misstatements separating quantitative and classification effects.' },
    audit_opinion: { topic: 'audit_opinion', ref: 'AU-C 700 / AU-C 705', guidance: 'Determine Unmodified, Qualified, Adverse, or Disclaimer opinion.' },
    going_concern: { topic: 'going_concern', ref: 'ASC 205-40 / AU-C 570', guidance: 'Evaluate substantial doubt for 12 months from issuance; include separate Going Concern section.' },
    journal_entry_fraud: { topic: 'journal_entry_fraud', ref: 'AU-C 240', guidance: 'Test manual journal entries for fraud and management override risk.' },
    related_parties: { topic: 'related_parties', ref: 'ASC 850 / AU-C 550', guidance: 'Verify related-party disclosures and arm’s-length representations.' },
  },
  US_GAAP_PCAOB: {
    debt_classification: { topic: 'debt_classification', ref: 'ASC 470-10-45', guidance: 'Long-term debt callable on covenant violation is current unless >=12-month pre-issuance waiver obtained and future compliance is probable.' },
    debt_waiver_post_period: { topic: 'debt_waiver_post_period', ref: 'ASC 470-10-45-11', guidance: 'Pre-issuance waiver covering >12 months can preserve non-current classification under US GAAP when probable future compliance is demonstrated.' },
    restricted_cash_classification: { topic: 'restricted_cash_classification', ref: 'ASC 210-10-45-4', guidance: 'Exclude cash restricted for non-current purposes from Current Assets.' },
    restricted_cash_disclosure: { topic: 'restricted_cash_disclosure', ref: 'ASC 230-10-50', guidance: 'Disclose restrictions and reconcile cash + restricted cash in cash flows.' },
    expected_credit_loss: { topic: 'expected_credit_loss', ref: 'ASC 326 (CECL)', guidance: 'Measure CECL allowance on adjusted gross receivables.' },
    inventory_nrv: { topic: 'inventory_nrv', ref: 'ASC 330-10', guidance: 'Measure inventory at lower of cost and NRV.' },
    revenue_cutoff: { topic: 'revenue_cutoff', ref: 'ASC 606', guidance: 'Verify revenue cutoff upon control transfer.' },
    expense_capitalization: { topic: 'expense_capitalization', ref: 'ASC 350 / ASC 730', guidance: 'Apply ASC 730 R&D expensing and ASC 350-40 software capitalization rules.' },
    unrecorded_liabilities: { topic: 'unrecorded_liabilities', ref: 'ASC 405 / ASC 450', guidance: 'Accrue all obligations incurred as of balance sheet date.' },
    bank_cutoff: { topic: 'bank_cutoff', ref: 'ASC 230', guidance: 'Verify cash cutoff and bank reconciliations.' },
    deferred_tax: { topic: 'deferred_tax', ref: 'ASC 740', guidance: 'Assess deferred tax and valuation allowance effects of adjustments.' },
    leases: { topic: 'leases', ref: 'ASC 842', guidance: 'Recognize ROU assets and lease liabilities under ASC 842.' },
    materiality: { topic: 'materiality', ref: 'PCAOB AS 2105', guidance: 'Establish materiality and tolerable misstatement thresholds.' },
    materiality_revisit: { topic: 'materiality_revisit', ref: 'PCAOB AS 2105.11', guidance: 'Reevaluate materiality if circumstances or adjusted results change materially.' },
    sud_misstatements: { topic: 'sud_misstatements', ref: 'PCAOB AS 2810', guidance: 'Accumulate and evaluate uncorrected misstatements (quantitative and qualitative).' },
    audit_opinion: { topic: 'audit_opinion', ref: 'PCAOB AS 3101 / AS 3105', guidance: 'Evaluate Unqualified, Qualified, Adverse, or Disclaimer opinion.' },
    going_concern: { topic: 'going_concern', ref: 'ASC 205-40 / PCAOB AS 2415', guidance: 'Evaluate substantial doubt for 12 months from issuance; add explanatory paragraph.' },
    journal_entry_fraud: { topic: 'journal_entry_fraud', ref: 'PCAOB AS 2401', guidance: 'Test journal entries for risk of management override of controls.' },
    related_parties: { topic: 'related_parties', ref: 'ASC 850 / PCAOB AS 2410', guidance: 'Evaluate related-party transactions and financial statement disclosures.' },
  },
  UK_FRS102_ISA_UK: {
    debt_classification: { topic: 'debt_classification', ref: 'FRS 102 §4.7', guidance: 'Present debt as falling due within one year if unconditional right to defer >=12 months does not exist at balance sheet date.' },
    debt_waiver_post_period: { topic: 'debt_waiver_post_period', ref: 'FRS 102 §32', guidance: 'Post-year-end waiver is a non-adjusting event; debt remains falling due within one year at balance sheet date.' },
    restricted_cash_classification: { topic: 'restricted_cash_classification', ref: 'FRS 102 §4.7', guidance: 'Separate restricted non-current cash from unrestricted current cash.' },
    restricted_cash_disclosure: { topic: 'restricted_cash_disclosure', ref: 'FRS 102 §7.21', guidance: 'Disclose significant cash balances not available for use.' },
    expected_credit_loss: { topic: 'expected_credit_loss', ref: 'FRS 102 §11', guidance: 'Recognize impairment loss on adjusted gross debtors with objective evidence of impairment.' },
    inventory_nrv: { topic: 'inventory_nrv', ref: 'FRS 102 §13', guidance: 'Measure stocks at lower of cost and estimated selling price less costs to complete and sell.' },
    revenue_cutoff: { topic: 'revenue_cutoff', ref: 'FRS 102 §23', guidance: 'Recognize turnover strictly in the period performance obligations/risks transfer.' },
    expense_capitalization: { topic: 'expense_capitalization', ref: 'FRS 102 §18 / §17', guidance: 'Apply FRS 102 policy election criteria for development costs and tangible fixed assets.' },
    unrecorded_liabilities: { topic: 'unrecorded_liabilities', ref: 'FRS 102 §21', guidance: 'Accrue all liabilities and provisions incurred at balance sheet date.' },
    bank_cutoff: { topic: 'bank_cutoff', ref: 'FRS 102 §7', guidance: 'Verify cash at bank and in hand cutoff.' },
    deferred_tax: { topic: 'deferred_tax', ref: 'FRS 102 §29', guidance: 'Recognize timing differences for deferred tax.' },
    leases: { topic: 'leases', ref: 'FRS 102 §20', guidance: 'Account for leases per FRS 102 Section 20.' },
    materiality: { topic: 'materiality', ref: 'ISA (UK) 320', guidance: 'Determine materiality and performance materiality under FRC ISA (UK) 320.' },
    materiality_revisit: { topic: 'materiality_revisit', ref: 'ISA (UK) 320.12', guidance: 'Revisit materiality if adjusted results materially shift.' },
    sud_misstatements: { topic: 'sud_misstatements', ref: 'ISA (UK) 450', guidance: 'Accumulate quantitative and classification uncorrected misstatements.' },
    audit_opinion: { topic: 'audit_opinion', ref: 'ISA (UK) 700 / 705', guidance: 'Determine opinion based on materiality and pervasiveness.' },
    going_concern: { topic: 'going_concern', ref: 'ISA (UK) 570', guidance: 'Evaluate going concern for >=12 months from approval date; separate MURGC section.' },
    journal_entry_fraud: { topic: 'journal_entry_fraud', ref: 'ISA (UK) 240', guidance: 'Test journal entries for management override risk.' },
    related_parties: { topic: 'related_parties', ref: 'FRS 102 §33 / ISA (UK) 550', guidance: 'Verify related-party disclosures.' },
  },
  OTHER_LOCAL_GAAP: {
    debt_classification: { topic: 'debt_classification', ref: 'Current vs. Non-Current Liability Principle', guidance: 'Classify breached debt as current unless an unconditional >=12-month deferral right exists at period end.' },
    debt_waiver_post_period: { topic: 'debt_waiver_post_period', ref: 'Post-Period Event Disclosure Principle', guidance: 'Evaluate local statutory rules for waivers signed after the balance sheet date.' },
    restricted_cash_classification: { topic: 'restricted_cash_classification', ref: 'Restricted Cash Classification Principle', guidance: 'Separate cash unavailable for current operations from unrestricted current cash.' },
    restricted_cash_disclosure: { topic: 'restricted_cash_disclosure', ref: 'Cash Restriction Disclosure Principle', guidance: 'Disclose restricted cash balances and legal encumbrances in the notes.' },
    expected_credit_loss: { topic: 'expected_credit_loss', ref: 'Receivables Impairment Principle', guidance: 'Measure credit loss allowance on adjusted gross trade receivables.' },
    inventory_nrv: { topic: 'inventory_nrv', ref: 'Inventory Lower-of-Cost-or-Market Principle', guidance: 'Write down damaged or slow-moving stock to net realizable value.' },
    revenue_cutoff: { topic: 'revenue_cutoff', ref: 'Revenue Period Cutoff Principle', guidance: 'Match revenue strictly to goods/services delivered in the period.' },
    expense_capitalization: { topic: 'expense_capitalization', ref: 'Asset Recognition vs. Expense Principle', guidance: 'Expense routine repairs and non-qualifying costs in the period incurred.' },
    unrecorded_liabilities: { topic: 'unrecorded_liabilities', ref: 'Accrual Completeness Principle', guidance: 'Accrue all unpaid liabilities for period-end goods and services.' },
    bank_cutoff: { topic: 'bank_cutoff', ref: 'Cash Cutoff Principle', guidance: 'Reconcile bank accounts and reverse post-period cash entries.' },
    deferred_tax: { topic: 'deferred_tax', ref: 'Income Tax & Deferred Tax Principle', guidance: 'Assess local tax deductibility of audit adjustments.' },
    leases: { topic: 'leases', ref: 'Lease Accounting Principle', guidance: 'Recognize lease obligations under applicable local GAAP.' },
    materiality: { topic: 'materiality', ref: 'Audit Materiality Principle', guidance: 'Calibrate overall, performance, and trivial thresholds to the entity benchmark.' },
    materiality_revisit: { topic: 'materiality_revisit', ref: 'Materiality Reassessment Principle', guidance: 'Reassess materiality if adjusted results shift significantly.' },
    sud_misstatements: { topic: 'sud_misstatements', ref: 'Uncorrected Misstatements Schedule', guidance: 'Track quantitative and classification misstatements separately.' },
    audit_opinion: { topic: 'audit_opinion', ref: 'Audit Reporting Framework', guidance: 'Evaluate opinion modification based on materiality and pervasiveness.' },
    going_concern: { topic: 'going_concern', ref: 'Going-Concern Assessment Principle', guidance: 'Report material going-concern uncertainty separately from opinion modifications.' },
    journal_entry_fraud: { topic: 'journal_entry_fraud', ref: 'Journal Entry Risk Testing', guidance: 'Review high-risk manual entries for override indicators.' },
    related_parties: { topic: 'related_parties', ref: 'Related-Party Disclosure Principle', guidance: 'Verify completeness and disclosure of related-party balances.' },
  },
};

export function getUniversalFrameworkMeta(id: UniversalFrameworkId): UniversalFrameworkMeta {
  return UNIVERSAL_FRAMEWORKS.find((f) => f.id === id) ?? UNIVERSAL_FRAMEWORKS[0];
}

export function getUniversalCitation(
  topic: UniversalCitationTopic,
  framework: UniversalFrameworkId = 'IFRS_ISA'
): UniversalCitation {
  return REGISTRY[framework]?.[topic] ?? REGISTRY.IFRS_ISA[topic];
}

export function getAllUniversalCitations(
  framework: UniversalFrameworkId = 'IFRS_ISA'
): Record<UniversalCitationTopic, UniversalCitation> {
  return REGISTRY[framework] ?? REGISTRY.IFRS_ISA;
}
