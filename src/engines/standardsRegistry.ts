import Decimal from 'decimal.js';

// ============================================================================
// CALCUAUDIT — UNIVERSAL MULTI-JURISDICTION STANDARDS & GOVERNANCE ENGINE
// ============================================================================

export type AccountingFrameworkId =
  | 'IFRS_IASB'
  | 'IFRS_EU'
  | 'IFRS_SME'
  | 'US_GAAP'
  | 'UK_IFRS'
  | 'UK_GAAP_FRS102'
  | 'CANADA_ASPE'
  | 'AUSTRALIA_AASB'
  | 'INDIA_IND_AS'
  | 'SWISS_CO'
  | 'GERMAN_HGB'
  | 'LOCAL_NATIONAL_GAAP';

export type AuditingFrameworkId =
  | 'ISA_IAASB'
  | 'ISQM_ISA'
  | 'ISA_LCE'
  | 'PCAOB'
  | 'AICPA_SAS'
  | 'ISA_UK'
  | 'AUSTRALIA_ASA'
  | 'LOCAL_STATUTORY_AUDIT';

export type EthicsFrameworkId =
  | 'IESBA_CODE'
  | 'AICPA_CODE'
  | 'FRC_ETHICAL_STANDARD'
  | 'APES_110'
  | 'ICAI_ETHICS'
  | 'LOCAL_ETHICS_CODE';

export interface FrameworkDefinition {
  id: AccountingFrameworkId;
  label: string;
  shortLabel: string;
  issuingAuthority: string;
  primaryJurisdictions: string[];
  allowsDualReporting: boolean;
  notes: string;
}

export interface AuditingFrameworkDefinition {
  id: AuditingFrameworkId;
  label: string;
  shortLabel: string;
  issuingAuthority: string;
  opinionStandardRef: string;
  goingConcernRef: string;
  kamLabel: string;
  kamStandardRef: string;
  eligibleForLceOnly?: boolean;
}

export type StandardLifecycleStatus = 'Effective' | 'Issued — Not Yet Effective' | 'Superseded';

export interface StandardVersionRecord {
  id: string;
  title: string;
  domain: 'Accounting' | 'Auditing' | 'Quality Management' | 'Ethics';
  framework: AccountingFrameworkId | AuditingFrameworkId | EthicsFrameworkId;
  issuingAuthority: string;
  jurisdiction: string;
  version: string;
  issueDate: string; // YYYY-MM-DD
  effectiveDate: string; // YYYY-MM-DD (annual reporting periods beginning on or after)
  earlyAdoptionAllowed: boolean;
  transitionProvisions: string;
  supersededDate?: string; // YYYY-MM-DD if superseded for periods on or after this date
  supersededBy?: string;
  sourceReference: string;
  implementationStatus: 'Active in Engine' | 'Guidance & Checklist' | 'Requires Local Specialist Review';
  lastVerificationDate: string;
  limitationNote?: string;
}

export interface ResolvedStandardRecord extends StandardVersionRecord {
  effectiveStatusForPeriod: StandardLifecycleStatus;
  appliesToEngagement: boolean;
  applicabilityReason: string;
}

export interface JurisdictionProfile {
  country: string;
  entityType:
    | 'Public Listed Company (PIE)'
    | 'Large Private Corporation'
    | 'Small / Medium Enterprise (SME)'
    | 'Financial Institution / Regulated PIE'
    | 'Non-Profit / Public Sector'
    | 'Partnership / LLP';
  isListedOrPie: boolean;
  suggestedAccountingFramework: AccountingFrameworkId;
  suggestedAuditingFramework: AuditingFrameworkId;
  suggestedEthicsFramework: EthicsFrameworkId;
  suggestedCurrency: string;
  corporateLegislation: string;
  financialReportingRegulator: string;
  auditRegulator: string;
  taxAuthority: string;
  industryRegulator: string;
  filingRequirements: string;
  disclosureRequirements: string;
  reportingDeadlineDays: number;
  confirmedByUser: boolean;
  confirmedAt?: string;
  confirmedBy?: string;
}

export interface UniversalEngagementSetup {
  // Entity information
  legalEntityName: string;
  tradingName: string;
  registrationNumber: string;
  entityType: JurisdictionProfile['entityType'];
  countryOfIncorporation: string;
  operatingCountries: string;
  registeredAddress: string;
  industry: string;
  businessActivities: string;
  ownershipStructure: string;
  parentSubsidiaryRelations: string;
  isPublicInterestEntity: boolean;
  isListed: boolean;

  // Financial reporting information
  reportingPeriodStart: string;
  reportingPeriodEnd: string;
  reportingCurrency: string;
  functionalCurrency: string;
  presentationCurrency: string;
  accountingFramework: AccountingFrameworkId;
  localAccountingModifications: string;
  statementScope: 'Individual' | 'Consolidated';
  reportingBasis: 'Going Concern' | 'Break-up / Liquidation' | 'Special Purpose';
  comparativePeriodsRequired: number;
  dualFrameworkEnabled: boolean;
  secondaryFramework?: AccountingFrameworkId;
  allowEarlyAdoption: boolean;

  // Audit information
  auditJurisdiction: string;
  auditingFramework: AuditingFrameworkId;
  ethicsFramework: EthicsFrameworkId;
  engagementType: 'Statutory Audit' | 'Voluntary Audit' | 'Review Engagement' | 'Agreed-Upon Procedures';
  statutoryOrVoluntary: 'Statutory' | 'Voluntary';
  preparerName: string;
  reviewerName: string;
  partnerName: string;

  // Regulatory information
  corporateLegislation: string;
  financialReportingRegulator: string;
  auditRegulator: string;
  taxAuthority: string;
  industryRegulator: string;
  filingRequirements: string;
  disclosureRequirements: string;
  reportingDeadline: string;

  // Confirmation gate
  jurisdictionConfirmed: boolean;
  jurisdictionConfirmedAt?: string;
}

export interface FrameworkReconciliationItem {
  id: string;
  topic: string;
  primaryStandardRef: string;
  secondaryStandardRef: string;
  primaryTreatment: string;
  secondaryTreatment: string;
  estimatedEquityImpact: number;
  estimatedProfitImpact: number;
  status: 'Quantified' | 'Policy Election Required' | 'Not Applicable';
  limitationNote: string;
}

export interface DualFrameworkReconciliationResult {
  primaryFramework: AccountingFrameworkId;
  secondaryFramework: AccountingFrameworkId;
  primaryLabel: string;
  secondaryLabel: string;
  currency: string;
  primaryNetProfit: number;
  primaryEquity: number;
  totalProfitAdjustments: number;
  totalEquityAdjustments: number;
  reconciledNetProfit: number;
  reconciledEquity: number;
  items: FrameworkReconciliationItem[];
  caveat: string;
}

// ============================================================================
// FRAMEWORK DEFINITIONS
// ============================================================================

export const ACCOUNTING_FRAMEWORKS: FrameworkDefinition[] = [
  {
    id: 'IFRS_IASB',
    label: 'IFRS Accounting Standards (IASB)',
    shortLabel: 'IFRS (IASB)',
    issuingAuthority: 'International Accounting Standards Board (IASB)',
    primaryJurisdictions: ['International', 'Switzerland', 'Singapore', 'UAE', 'South Africa'],
    allowsDualReporting: true,
    notes: 'Full IFRS Accounting Standards as issued by the IASB.',
  },
  {
    id: 'IFRS_EU',
    label: 'IFRS Accounting Standards (EU-Endorsed)',
    shortLabel: 'EU-IFRS',
    issuingAuthority: 'IASB / European Commission (EFRAG)',
    primaryJurisdictions: ['Germany', 'France', 'Netherlands', 'European Union'],
    allowsDualReporting: true,
    notes: 'IFRS subject to European Union endorsement dates and IAS 39 carve-out where applicable.',
  },
  {
    id: 'IFRS_SME',
    label: 'IFRS for SMEs Accounting Standard',
    shortLabel: 'IFRS for SMEs',
    issuingAuthority: 'IASB',
    primaryJurisdictions: ['International', 'South Africa', 'UAE', 'Singapore'],
    allowsDualReporting: true,
    notes: 'Self-contained simplified standard for entities without public accountability.',
  },
  {
    id: 'US_GAAP',
    label: 'US Generally Accepted Accounting Principles (US GAAP)',
    shortLabel: 'US GAAP',
    issuingAuthority: 'Financial Accounting Standards Board (FASB)',
    primaryJurisdictions: ['United States'],
    allowsDualReporting: true,
    notes: 'FASB Accounting Standards Codification (ASC). Never mixes IFRS rules automatically.',
  },
  {
    id: 'UK_IFRS',
    label: 'UK-Adopted International Accounting Standards',
    shortLabel: 'UK-Adopted IFRS',
    issuingAuthority: 'UK Endorsement Board (UKEB)',
    primaryJurisdictions: ['United Kingdom'],
    allowsDualReporting: true,
    notes: 'Required for UK listed groups and permitted for other UK companies under Companies Act 2006.',
  },
  {
    id: 'UK_GAAP_FRS102',
    label: 'UK GAAP (FRS 102)',
    shortLabel: 'UK GAAP (FRS 102)',
    issuingAuthority: 'Financial Reporting Council (FRC)',
    primaryJurisdictions: ['United Kingdom', 'Ireland'],
    allowsDualReporting: true,
    notes: 'Financial Reporting Standard applicable in the UK and Republic of Ireland (includes 2024 Periodic Review amendments effective 2026-01-01).',
  },
  {
    id: 'CANADA_ASPE',
    label: 'Canadian Accounting Standards (ASPE / CPA Handbook)',
    shortLabel: 'Canadian ASPE',
    issuingAuthority: 'Accounting Standards Board (AcSB Canada)',
    primaryJurisdictions: ['Canada'],
    allowsDualReporting: true,
    notes: 'Accounting Standards for Private Enterprises (Part II of CPA Canada Handbook).',
  },
  {
    id: 'AUSTRALIA_AASB',
    label: 'Australian Accounting Standards (AASB)',
    shortLabel: 'AASB',
    issuingAuthority: 'Australian Accounting Standards Board (AASB)',
    primaryJurisdictions: ['Australia'],
    allowsDualReporting: true,
    notes: 'IFRS-equivalent Australian standards including Tier 2 Simplified Disclosures (AASB 1060).',
  },
  {
    id: 'INDIA_IND_AS',
    label: 'Indian Accounting Standards (Ind AS)',
    shortLabel: 'Ind AS',
    issuingAuthority: 'Ministry of Corporate Affairs (MCA) / ICAI',
    primaryJurisdictions: ['India'],
    allowsDualReporting: true,
    notes: 'IFRS-converged standards notified under the Companies (Indian Accounting Standards) Rules with specific carve-ins/carve-outs.',
  },
  {
    id: 'SWISS_CO',
    label: 'Swiss Code of Obligations (CO / OR)',
    shortLabel: 'Swiss CO',
    issuingAuthority: 'Swiss Federal Assembly',
    primaryJurisdictions: ['Switzerland'],
    allowsDualReporting: true,
    notes: 'Statutory Swiss commercial accounting rules (Art. 957–963b CO), distinct from true-and-fair IFRS/Swiss GAAP FER.',
  },
  {
    id: 'GERMAN_HGB',
    label: 'German Commercial Code (HGB)',
    shortLabel: 'German HGB',
    issuingAuthority: 'Federal Ministry of Justice (Germany)',
    primaryJurisdictions: ['Germany'],
    allowsDualReporting: true,
    notes: 'Statutory Handelsgesetzbuch (prudence & creditor protection principle); separate from EU-IFRS group reporting.',
  },
  {
    id: 'LOCAL_NATIONAL_GAAP',
    label: 'Local National Accounting Standards (Configurable)',
    shortLabel: 'Local GAAP',
    issuingAuthority: 'Local National Standard Setter',
    primaryJurisdictions: ['Other / Custom'],
    allowsDualReporting: true,
    notes: 'Configurable local statutory GAAP module. Document local modifications and authoritative references explicitly.',
  },
];

export const AUDITING_FRAMEWORKS: AuditingFrameworkDefinition[] = [
  {
    id: 'ISA_IAASB',
    label: 'International Standards on Auditing (ISAs)',
    shortLabel: 'ISA (IAASB)',
    issuingAuthority: 'International Auditing and Assurance Standards Board (IAASB)',
    opinionStandardRef: 'ISA 700 / ISA 705 / ISA 706',
    goingConcernRef: 'ISA 570 (Revised)',
    kamLabel: 'Key Audit Matters (KAM)',
    kamStandardRef: 'ISA 701',
  },
  {
    id: 'ISQM_ISA',
    label: 'ISQM 1 & 2 + International Standards on Auditing (ISAs)',
    shortLabel: 'ISQM + ISA',
    issuingAuthority: 'IAASB',
    opinionStandardRef: 'ISA 700 / ISA 705 / ISQM 1–2',
    goingConcernRef: 'ISA 570 (Revised)',
    kamLabel: 'Key Audit Matters (KAM)',
    kamStandardRef: 'ISA 701',
  },
  {
    id: 'ISA_LCE',
    label: 'ISA for Audits of Less Complex Entities (ISA for LCE)',
    shortLabel: 'ISA for LCE',
    issuingAuthority: 'IAASB',
    opinionStandardRef: 'ISA for LCE Part 9',
    goingConcernRef: 'ISA for LCE Part 7',
    kamLabel: 'Not Applicable (LCE Scope — Non-Listed Only)',
    kamStandardRef: 'ISA for LCE Authority',
    eligibleForLceOnly: true,
  },
  {
    id: 'PCAOB',
    label: 'PCAOB Auditing Standards (US Public Companies)',
    shortLabel: 'PCAOB',
    issuingAuthority: 'Public Company Accounting Oversight Board (PCAOB)',
    opinionStandardRef: 'PCAOB AS 3101 / AS 3105',
    goingConcernRef: 'PCAOB AS 2415',
    kamLabel: 'Critical Audit Matters (CAM)',
    kamStandardRef: 'PCAOB AS 3101',
  },
  {
    id: 'AICPA_SAS',
    label: 'AICPA Statements on Auditing Standards (US GAAS)',
    shortLabel: 'AICPA SAS',
    issuingAuthority: 'AICPA Auditing Standards Board (ASB)',
    opinionStandardRef: 'AU-C 700 / AU-C 705 / AU-C 706',
    goingConcernRef: 'AU-C 570',
    kamLabel: 'Key Audit Matters (Voluntary — AU-C 701)',
    kamStandardRef: 'AU-C 701',
  },
  {
    id: 'ISA_UK',
    label: 'International Standards on Auditing (UK) — FRC',
    shortLabel: 'ISA (UK)',
    issuingAuthority: 'Financial Reporting Council (UK FRC)',
    opinionStandardRef: 'ISA (UK) 700 / 705 / 706',
    goingConcernRef: 'ISA (UK) 570 (Revised)',
    kamLabel: 'Key Audit Matters (KAM — UK PIEs)',
    kamStandardRef: 'ISA (UK) 701',
  },
  {
    id: 'AUSTRALIA_ASA',
    label: 'Australian Auditing Standards (ASAs)',
    shortLabel: 'ASA (AUASB)',
    issuingAuthority: 'Auditing and Assurance Standards Board (AUASB)',
    opinionStandardRef: 'ASA 700 / ASA 705 / ASA 706',
    goingConcernRef: 'ASA 570',
    kamLabel: 'Key Audit Matters (KAM)',
    kamStandardRef: 'ASA 701',
  },
  {
    id: 'LOCAL_STATUTORY_AUDIT',
    label: 'Local Statutory Auditing Standards',
    shortLabel: 'Local Statutory Audit',
    issuingAuthority: 'Local National Audit Authority',
    opinionStandardRef: 'Local Statutory Audit Reporting Standard',
    goingConcernRef: 'Local Going Concern Standard',
    kamLabel: 'Local Statutory Reporting Matters',
    kamStandardRef: 'Local Statutory Standard',
  },
];

// ============================================================================
// STANDARDS VERSION MANAGEMENT CATALOG (ACCURATE EFFECTIVE DATES & TRANSITIONS)
// ============================================================================

export const STANDARDS_VERSION_CATALOG: StandardVersionRecord[] = [
  // --- IFRS ACCOUNTING STANDARDS (IASB / EU / UK-ADOPTED) ---
  {
    id: 'IAS 1',
    title: 'Presentation of Financial Statements',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: '2024 Amended (Classification of Liabilities with Covenants)',
    issueDate: '2022-10-31',
    effectiveDate: '2024-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Retrospective application under IAS 8; superseded by IFRS 18 for annual periods beginning on or after 2027-01-01.',
    supersededDate: '2027-01-01',
    supersededBy: 'IFRS 18',
    sourceReference: 'IASB IFRS Bound Volume — IAS 1 (incl. IAS 1.74 Covenant Breach Classification)',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IFRS 18',
    title: 'Presentation and Disclosure in Financial Statements',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Original Issuance (April 2024)',
    issueDate: '2024-04-09',
    effectiveDate: '2027-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Retrospective application with comparative period reconciliation; replaces IAS 1 and introduces Operating/Investing/Financing P&L categories and MPM disclosures.',
    sourceReference: 'IASB IFRS 18 (Issued April 2024; subject to local endorsement in EU/UK)',
    implementationStatus: 'Guidance & Checklist',
    lastVerificationDate: '2026-01-15',
    limitationNote: 'Check local endorsement date before early adoption in EU-IFRS or UK-Adopted IFRS engagements.',
  },
  {
    id: 'IFRS 19',
    title: 'Subsidiaries without Public Accountability: Disclosures',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Original Issuance (May 2024)',
    issueDate: '2024-05-09',
    effectiveDate: '2027-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Voluntary reduced-disclosure election for eligible non-publicly accountable subsidiaries whose parent produces consolidated IFRS statements.',
    sourceReference: 'IASB IFRS 19 (Issued May 2024)',
    implementationStatus: 'Guidance & Checklist',
    lastVerificationDate: '2026-01-15',
    limitationNote: 'Eligibility must be verified annually; subject to local statutory endorsement.',
  },
  {
    id: 'IAS 2',
    title: 'Inventories',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2003-12-18',
    effectiveDate: '2005-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Lower of cost and net realizable value (NRV); LIFO prohibited.',
    sourceReference: 'IASB IAS 2',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 7',
    title: 'Statement of Cash Flows',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Amended (Supplier Finance Arrangements)',
    issueDate: '2023-05-25',
    effectiveDate: '2024-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Includes IAS 7.48 restricted cash disclosure and supplier finance disclosures.',
    sourceReference: 'IASB IAS 7',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 8',
    title: 'Accounting Policies, Changes in Accounting Estimates and Errors',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Amended (Definition of Accounting Estimates)',
    issueDate: '2021-02-12',
    effectiveDate: '2023-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Prospective for changes in accounting estimates; retrospective for material prior-period errors.',
    sourceReference: 'IASB IAS 8',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 10',
    title: 'Events after the Reporting Period',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2003-12-18',
    effectiveDate: '2005-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Adjusting vs non-adjusting subsequent events and going concern reassessment.',
    sourceReference: 'IASB IAS 10',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 12',
    title: 'Income Taxes',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Amended (Pillar Two Model Rules & Deferred Tax on Single Transactions)',
    issueDate: '2023-05-23',
    effectiveDate: '2023-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Temporary difference balance-sheet liability method with mandatory temporary exception for Pillar Two deferred taxes.',
    sourceReference: 'IASB IAS 12',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 16',
    title: 'Property, Plant and Equipment',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Amended (Proceeds before Intended Use)',
    issueDate: '2020-05-14',
    effectiveDate: '2022-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Component depreciation; cost or revaluation model permitted.',
    sourceReference: 'IASB IAS 16',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 19',
    title: 'Employee Benefits',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2011-06-16',
    effectiveDate: '2013-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Projected unit credit method for defined benefit plans; remeasurements in OCI.',
    sourceReference: 'IASB IAS 19',
    implementationStatus: 'Guidance & Checklist',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 21',
    title: 'The Effects of Changes in Foreign Exchange Rates',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Amended (Lack of Exchangeability)',
    issueDate: '2023-08-15',
    effectiveDate: '2025-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Closing rate for monetary items; historical rate for non-monetary items at cost; exchangeability assessment from 2025.',
    sourceReference: 'IASB IAS 21',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 23',
    title: 'Borrowing Costs',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2007-03-29',
    effectiveDate: '2009-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Mandatory capitalization of borrowing costs directly attributable to qualifying assets.',
    sourceReference: 'IASB IAS 23',
    implementationStatus: 'Guidance & Checklist',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 24',
    title: 'Related Party Disclosures',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2009-11-04',
    effectiveDate: '2011-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Mandatory disclosure of key management personnel compensation and all related-party balances/transactions.',
    sourceReference: 'IASB IAS 24',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 32',
    title: 'Financial Instruments: Presentation',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2003-12-17',
    effectiveDate: '2005-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Liability vs equity classification and offsetting criteria.',
    sourceReference: 'IASB IAS 32',
    implementationStatus: 'Guidance & Checklist',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 36',
    title: 'Impairment of Assets',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2004-03-31',
    effectiveDate: '2004-03-31',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Recoverable amount = higher of Fair Value Less Costs of Disposal (FVLCD) and Value in Use (VIU); impairment reversal permitted except for goodwill.',
    sourceReference: 'IASB IAS 36',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 37',
    title: 'Provisions, Contingent Liabilities and Contingent Assets',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Amended (Onerous Contracts)',
    issueDate: '2020-05-14',
    effectiveDate: '2022-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Recognize when present obligation, probable (>50%) outflow, and reliable estimate; discount when time value of money is material.',
    sourceReference: 'IASB IAS 37',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 38',
    title: 'Intangible Assets',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2004-03-31',
    effectiveDate: '2004-03-31',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Research costs expensed; development costs capitalized only when all 6 IAS 38.57 technical/commercial feasibility criteria are met.',
    sourceReference: 'IASB IAS 38',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IAS 40',
    title: 'Investment Property',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2003-12-18',
    effectiveDate: '2005-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Accounting policy choice between Fair Value model (changes in P&L) and Cost model.',
    sourceReference: 'IASB IAS 40',
    implementationStatus: 'Guidance & Checklist',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IFRS 2',
    title: 'Share-based Payment',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2004-02-19',
    effectiveDate: '2005-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Grant-date fair value for equity-settled awards; remeasurement at each reporting date for cash-settled awards.',
    sourceReference: 'IASB IFRS 2',
    implementationStatus: 'Guidance & Checklist',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IFRS 3',
    title: 'Business Combinations',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Revised (Reference to Conceptual Framework)',
    issueDate: '2020-05-14',
    effectiveDate: '2022-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Acquisition method; goodwill tested annually for impairment; NCI measured at fair value or proportionate share of identifiable net assets.',
    sourceReference: 'IASB IFRS 3',
    implementationStatus: 'Guidance & Checklist',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IFRS 7',
    title: 'Financial Instruments: Disclosures',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Amended (Classification & Measurement Disclosures)',
    issueDate: '2024-05-30',
    effectiveDate: '2026-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Credit risk, liquidity risk, market risk, and fair value hierarchy disclosures.',
    sourceReference: 'IASB IFRS 7',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IFRS 9',
    title: 'Financial Instruments',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Amended (Settlement by Electronic Payment / ESG-linked Features)',
    issueDate: '2024-05-30',
    effectiveDate: '2018-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Expected Credit Loss (ECL) impairment model (simplified lifetime ECL matrix for trade receivables); 2024 amendments effective 2026-01-01.',
    sourceReference: 'IASB IFRS 9',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IFRS 10',
    title: 'Consolidated Financial Statements',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2011-05-12',
    effectiveDate: '2013-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Single control model (power, variable returns, ability to use power to affect returns).',
    sourceReference: 'IASB IFRS 10',
    implementationStatus: 'Guidance & Checklist',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IFRS 15',
    title: 'Revenue from Contracts with Customers',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2014-05-28',
    effectiveDate: '2018-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Five-step revenue recognition model based on transfer of control (point in time vs over time).',
    sourceReference: 'IASB IFRS 15',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IFRS 16',
    title: 'Leases',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Amended (Lease Liability in a Sale and Leaseback)',
    issueDate: '2022-09-22',
    effectiveDate: '2019-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Single lessee on-balance-sheet model (ROU Asset + Lease Liability); 2022 sale-and-leaseback amendment effective 2024-01-01.',
    sourceReference: 'IASB IFRS 16',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IFRS 17',
    title: 'Insurance Contracts',
    domain: 'Accounting',
    framework: 'IFRS_IASB',
    issuingAuthority: 'IASB',
    jurisdiction: 'International',
    version: 'Amended (Initial Application Comparative Info)',
    issueDate: '2021-12-09',
    effectiveDate: '2023-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'General Measurement Model (GMM), Premium Allocation Approach (PAA), and Variable Fee Approach (VFA) for insurance contracts.',
    sourceReference: 'IASB IFRS 17',
    implementationStatus: 'Requires Local Specialist Review',
    lastVerificationDate: '2026-01-15',
    limitationNote: 'Actuarial CSM and risk adjustment models require qualified actuarial input.',
  },

  // --- US GAAP (FASB ASC) ---
  {
    id: 'ASC 606',
    title: 'Revenue from Contracts with Customers',
    domain: 'Accounting',
    framework: 'US_GAAP',
    issuingAuthority: 'FASB',
    jurisdiction: 'United States',
    version: 'ASU 2014-09 (Codified)',
    issueDate: '2014-05-28',
    effectiveDate: '2018-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Five-step control-based revenue recognition model under US GAAP.',
    sourceReference: 'FASB ASC Topic 606',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ASC 842',
    title: 'Leases',
    domain: 'Accounting',
    framework: 'US_GAAP',
    issuingAuthority: 'FASB',
    jurisdiction: 'United States',
    version: 'ASU 2016-02 (Dual Lessee Model)',
    issueDate: '2016-02-25',
    effectiveDate: '2019-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Retains Finance vs Operating lease classification on P&L while recognizing ROU asset and lease liability on balance sheet.',
    sourceReference: 'FASB ASC Topic 842',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ASC 326',
    title: 'Financial Instruments — Credit Losses (CECL)',
    domain: 'Accounting',
    framework: 'US_GAAP',
    issuingAuthority: 'FASB',
    jurisdiction: 'United States',
    version: 'ASU 2016-13 (CECL)',
    issueDate: '2016-06-16',
    effectiveDate: '2020-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Full lifetime Current Expected Credit Losses (CECL) recognized at origination for amortized cost financial assets.',
    sourceReference: 'FASB ASC Topic 326',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ASC 330',
    title: 'Inventory',
    domain: 'Accounting',
    framework: 'US_GAAP',
    issuingAuthority: 'FASB',
    jurisdiction: 'United States',
    version: 'ASU 2015-11',
    issueDate: '2015-07-22',
    effectiveDate: '2017-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Lower of cost or NRV for FIFO/average cost; Lower of cost or market for LIFO/retail inventory; LIFO permitted.',
    sourceReference: 'FASB ASC Topic 330',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ASC 360',
    title: 'Property, Plant, and Equipment (Impairment)',
    domain: 'Accounting',
    framework: 'US_GAAP',
    issuingAuthority: 'FASB',
    jurisdiction: 'United States',
    version: 'Current Effective Edition',
    issueDate: '2009-07-01',
    effectiveDate: '2009-07-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Two-step undiscounted cash flow recoverability test followed by fair value measurement; impairment reversals prohibited for held-and-used assets.',
    sourceReference: 'FASB ASC Topic 360-10',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ASC 450',
    title: 'Contingencies',
    domain: 'Accounting',
    framework: 'US_GAAP',
    issuingAuthority: 'FASB',
    jurisdiction: 'United States',
    version: 'Current Effective Edition',
    issueDate: '2009-07-01',
    effectiveDate: '2009-07-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Accrue loss contingency when probable (generally >=75–80% threshold under US practice) and reasonably estimable; record minimum of range if no point is better.',
    sourceReference: 'FASB ASC Topic 450-20',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ASC 730',
    title: 'Research and Development',
    domain: 'Accounting',
    framework: 'US_GAAP',
    issuingAuthority: 'FASB',
    jurisdiction: 'United States',
    version: 'Current Effective Edition',
    issueDate: '2009-07-01',
    effectiveDate: '2009-07-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Generally expenses both research and development costs as incurred (narrow exceptions for software under ASC 985-20 / 350-40).',
    sourceReference: 'FASB ASC Topic 730',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ASC 740',
    title: 'Income Taxes',
    domain: 'Accounting',
    framework: 'US_GAAP',
    issuingAuthority: 'FASB',
    jurisdiction: 'United States',
    version: 'ASU 2023-09 (Improvements to Income Tax Disclosures)',
    issueDate: '2023-12-14',
    effectiveDate: '2025-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Uses enacted tax rates only; recognizes valuation allowance against deferred tax assets not more-likely-than-not realizable.',
    sourceReference: 'FASB ASC Topic 740',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ASC 205-40',
    title: 'Presentation of Financial Statements — Going Concern',
    domain: 'Accounting',
    framework: 'US_GAAP',
    issuingAuthority: 'FASB',
    jurisdiction: 'United States',
    version: 'ASU 2014-15',
    issueDate: '2014-08-27',
    effectiveDate: '2016-12-15',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Management evaluates substantial doubt within one year after the date the financial statements are issued or available to be issued.',
    sourceReference: 'FASB ASC Subtopic 205-40',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },

  // --- UK GAAP (FRS 102) ---
  {
    id: 'FRS 102 (2024 Periodic Review)',
    title: 'The Financial Reporting Standard applicable in the UK and Republic of Ireland',
    domain: 'Accounting',
    framework: 'UK_GAAP_FRS102',
    issuingAuthority: 'UK Financial Reporting Council (FRC)',
    jurisdiction: 'United Kingdom',
    version: 'Amendments to FRS 102 — Periodic Review 2024',
    issueDate: '2024-03-27',
    effectiveDate: '2026-01-01',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Aligns Section 23 Revenue with 5-step IFRS 15 model and Section 20 Leases with on-balance-sheet lessee model from periods beginning on or after 2026-01-01.',
    sourceReference: 'FRC FRS 102 (March 2024 Periodic Review)',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'FRS 102 (2018 Edition)',
    title: 'FRS 102 — Pre-2026 Edition (Operating Leases Off-Balance-Sheet)',
    domain: 'Accounting',
    framework: 'UK_GAAP_FRS102',
    issuingAuthority: 'UK Financial Reporting Council (FRC)',
    jurisdiction: 'United Kingdom',
    version: '2018 Triennial Review Edition',
    issueDate: '2017-12-14',
    effectiveDate: '2019-01-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Applies to accounting periods beginning before 2026-01-01 unless 2024 Periodic Review amendments are early adopted.',
    supersededDate: '2026-01-01',
    supersededBy: 'FRS 102 (2024 Periodic Review)',
    sourceReference: 'FRC FRS 102 (2018 Edition)',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },

  // --- INDIA IND AS ---
  {
    id: 'Ind AS 115 / 116 / 109',
    title: 'Indian Accounting Standards (Revenue, Leases & Financial Instruments)',
    domain: 'Accounting',
    framework: 'INDIA_IND_AS',
    issuingAuthority: 'Ministry of Corporate Affairs (MCA) / ICAI',
    jurisdiction: 'India',
    version: 'Notified Ind AS Rules (Amended 2024)',
    issueDate: '2024-08-12',
    effectiveDate: '2024-04-01',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Converged with IFRS 15, IFRS 16, and IFRS 9 with MCA statutory carve-outs (e.g., Ind AS 101/103/28 differences).',
    sourceReference: 'MCA Companies (Indian Accounting Standards) Rules',
    implementationStatus: 'Guidance & Checklist',
    lastVerificationDate: '2026-01-15',
  },

  // --- AUDITING, QUALITY MANAGEMENT & ETHICS STANDARDS ---
  {
    id: 'ISQM 1',
    title: 'Quality Management for Firms that Perform Audits or Reviews',
    domain: 'Quality Management',
    framework: 'ISQM_ISA',
    issuingAuthority: 'IAASB',
    jurisdiction: 'International',
    version: 'Effective December 2022',
    issueDate: '2020-12-15',
    effectiveDate: '2022-12-15',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Requires firm-wide risk-based System of Quality Management (SoQM) and annual evaluation.',
    sourceReference: 'IAASB ISQM 1',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ISA 315 (Revised 2019)',
    title: 'Identifying and Assessing the Risks of Material Misstatement',
    domain: 'Auditing',
    framework: 'ISA_IAASB',
    issuingAuthority: 'IAASB',
    jurisdiction: 'International',
    version: 'Revised 2019',
    issueDate: '2019-12-19',
    effectiveDate: '2021-12-15',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Separate inherent and control risk assessments; spectrum of inherent risk; IT general controls focus.',
    sourceReference: 'IAASB ISA 315 (Revised 2019)',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ISA 240',
    title: "The Auditor's Responsibilities Relating to Fraud in an Audit of Financial Statements",
    domain: 'Auditing',
    framework: 'ISA_IAASB',
    issuingAuthority: 'IAASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2009-12-15',
    effectiveDate: '2009-12-15',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Presumed risks of fraud in revenue recognition and management override of controls (journal entry testing).',
    sourceReference: 'IAASB ISA 240',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ISA 320 / ISA 450',
    title: 'Materiality in Planning & Evaluation of Misstatements Identified during the Audit',
    domain: 'Auditing',
    framework: 'ISA_IAASB',
    issuingAuthority: 'IAASB',
    jurisdiction: 'International',
    version: 'Current Effective Edition',
    issueDate: '2009-12-15',
    effectiveDate: '2009-12-15',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Overall, performance, specific materiality, and accumulation/evaluation of uncorrected misstatements (SUD).',
    sourceReference: 'IAASB ISA 320 & ISA 450',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ISA 600 (Revised)',
    title: 'Special Considerations — Audits of Group Financial Statements',
    domain: 'Auditing',
    framework: 'ISA_IAASB',
    issuingAuthority: 'IAASB',
    jurisdiction: 'International',
    version: 'Revised 2022',
    issueDate: '2022-04-06',
    effectiveDate: '2023-12-15',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Risk-based group audit approach replacing rigid significant component rules.',
    sourceReference: 'IAASB ISA 600 (Revised)',
    implementationStatus: 'Guidance & Checklist',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'ISA for LCE',
    title: 'International Standard on Auditing for Audits of Financial Statements of Less Complex Entities',
    domain: 'Auditing',
    framework: 'ISA_LCE',
    issuingAuthority: 'IAASB',
    jurisdiction: 'International (Where Adopted)',
    version: 'Original Issuance (December 2023)',
    issueDate: '2023-12-06',
    effectiveDate: '2025-12-15',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Standalone standard permitted ONLY where adopted locally and strictly prohibited for listed entities and PIEs.',
    sourceReference: 'IAASB ISA for LCE (Effective for periods beginning on or after 2025-12-15)',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
    limitationNote: 'Verify national regulator adoption before using ISA for LCE.',
  },
  {
    id: 'PCAOB AS 3101 / AS 2110',
    title: "The Auditor's Report & Identifying and Assessing Risks of Material Misstatement",
    domain: 'Auditing',
    framework: 'PCAOB',
    issuingAuthority: 'PCAOB',
    jurisdiction: 'United States (SEC Issuers)',
    version: 'Current Effective Edition (incl. Critical Audit Matters)',
    issueDate: '2017-06-01',
    effectiveDate: '2019-06-30',
    earlyAdoptionAllowed: false,
    transitionProvisions: 'Mandatory Critical Audit Matters (CAMs) and auditor tenure disclosure for SEC issuers.',
    sourceReference: 'PCAOB AS 3101 & AS 2110',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'AU-C 700 / 705 / 315',
    title: 'AICPA Statements on Auditing Standards (US Private Entities)',
    domain: 'Auditing',
    framework: 'AICPA_SAS',
    issuingAuthority: 'AICPA ASB',
    jurisdiction: 'United States (Non-Issuers)',
    version: 'SAS 145 (Risk Assessment) & SAS 134–140',
    issueDate: '2021-10-12',
    effectiveDate: '2023-12-15',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Aligns US GAAS risk assessment with ISA 315 (Revised) for non-issuers.',
    sourceReference: 'AICPA Professional Standards — AU-C Sections',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
  {
    id: 'IESBA Code (2024 Edition)',
    title: 'International Code of Ethics for Professional Accountants (incl. International Independence Standards)',
    domain: 'Ethics',
    framework: 'IESBA_CODE',
    issuingAuthority: 'IESBA',
    jurisdiction: 'International',
    version: '2024 Handbook (incl. Technology & PIE Definition Revisions)',
    issueDate: '2024-09-01',
    effectiveDate: '2024-12-15',
    earlyAdoptionAllowed: true,
    transitionProvisions: 'Five fundamental principles, independence rules for PIEs, fee-dependency thresholds, and non-assurance services prohibitions.',
    sourceReference: 'IESBA International Code of Ethics',
    implementationStatus: 'Active in Engine',
    lastVerificationDate: '2026-01-15',
  },
];

// ============================================================================
// PERIOD-AWARE STANDARDS RESOLVER (ZERO FRAMEWORK MIXING)
// ============================================================================

function normalizeDateString(dateStr: string): string {
  const m = String(dateStr || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const yearOnly = String(dateStr || '').match(/\b(20\d{2}|19\d{2})\b/);
  if (yearOnly) return `${yearOnly[1]}-12-31`;
  return new Date().toISOString().slice(0, 10);
}

/**
 * Estimates annual period start from a reporting period end date (e.g. 2025-12-31 -> 2025-01-01)
 * because accounting/auditing standards become effective for annual periods BEGINNING on or after effectiveDate.
 */
function inferPeriodStartFromEnd(periodEnd: string): string {
  const norm = normalizeDateString(periodEnd);
  const dt = new Date(`${norm}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return `${norm.slice(0, 4)}-01-01`;
  const start = new Date(Date.UTC(dt.getUTCFullYear() - 1, dt.getUTCMonth(), dt.getUTCDate() + 1));
  return start.toISOString().slice(0, 10);
}

function frameworkMatchesCatalog(
  selectedAccounting: AccountingFrameworkId,
  selectedAuditing: AuditingFrameworkId,
  selectedEthics: EthicsFrameworkId,
  record: StandardVersionRecord
): boolean {
  if (record.domain === 'Accounting') {
    if (record.framework === selectedAccounting) return true;
    // EU-IFRS, UK-IFRS, and AASB inherit IASB IFRS standards (with local endorsement notes)
    if (
      record.framework === 'IFRS_IASB' &&
      (selectedAccounting === 'IFRS_EU' ||
        selectedAccounting === 'UK_IFRS' ||
        selectedAccounting === 'AUSTRALIA_AASB')
    ) {
      return true;
    }
    return false;
  }
  if (record.domain === 'Auditing' || record.domain === 'Quality Management') {
    if (record.framework === selectedAuditing) return true;
    if (
      record.framework === 'ISA_IAASB' &&
      (selectedAuditing === 'ISQM_ISA' || selectedAuditing === 'ISA_UK' || selectedAuditing === 'AUSTRALIA_ASA')
    ) {
      return true;
    }
    if (record.framework === 'ISQM_ISA' && selectedAuditing === 'ISA_IAASB') return true;
    return false;
  }
  if (record.domain === 'Ethics') {
    if (record.framework === selectedEthics) return true;
    if (record.framework === 'IESBA_CODE' && selectedEthics !== 'AICPA_CODE') return true;
    return false;
  }
  return false;
}

/**
 * Resolves exact standards applicable to the engagement's selected frameworks and reporting period.
 * - Strictly isolates frameworks (never mixes IFRS into US GAAP or US GAAP into IFRS).
 * - Never auto-applies future-effective standards (e.g. IFRS 18 / IFRS 19 effective 2027-01-01)
 *   to historical periods unless early adoption is explicitly enabled.
 */
export function resolveApplicableStandards(params: {
  accountingFramework: AccountingFrameworkId;
  auditingFramework: AuditingFrameworkId;
  ethicsFramework?: EthicsFrameworkId;
  reportingPeriodStart?: string;
  reportingPeriodEnd: string;
  allowEarlyAdoption?: boolean;
}): {
  periodStart: string;
  periodEnd: string;
  effectiveStandards: ResolvedStandardRecord[];
  futureIssuedStandards: ResolvedStandardRecord[];
  supersededStandards: ResolvedStandardRecord[];
  allMatchedStandards: ResolvedStandardRecord[];
  limitations: string[];
} {
  const periodEnd = normalizeDateString(params.reportingPeriodEnd);
  const periodStart = params.reportingPeriodStart
    ? normalizeDateString(params.reportingPeriodStart)
    : inferPeriodStartFromEnd(periodEnd);
  const ethics = params.ethicsFramework ?? 'IESBA_CODE';
  const allowEarly = Boolean(params.allowEarlyAdoption);

  const matched = STANDARDS_VERSION_CATALOG.filter((rec) =>
    frameworkMatchesCatalog(params.accountingFramework, params.auditingFramework, ethics, rec)
  );

  const resolved: ResolvedStandardRecord[] = matched.map((rec) => {
    const isSuperseded = Boolean(rec.supersededDate && periodStart >= rec.supersededDate);
    const isEffective = periodStart >= rec.effectiveDate;

    let effectiveStatusForPeriod: StandardLifecycleStatus;
    let appliesToEngagement: boolean;
    let applicabilityReason: string;

    if (isSuperseded) {
      effectiveStatusForPeriod = 'Superseded';
      appliesToEngagement = false;
      applicabilityReason = `Superseded effective ${rec.supersededDate}${rec.supersededBy ? ` by ${rec.supersededBy}` : ''}.`;
    } else if (isEffective) {
      effectiveStatusForPeriod = 'Effective';
      appliesToEngagement = true;
      applicabilityReason = `Mandatory effective for periods beginning on or after ${rec.effectiveDate} (Period start: ${periodStart}).`;
    } else {
      effectiveStatusForPeriod = 'Issued — Not Yet Effective';
      if (allowEarly && rec.earlyAdoptionAllowed) {
        appliesToEngagement = true;
        applicabilityReason = `Issued (${rec.issueDate}), mandatory ${rec.effectiveDate}; applied via explicit Early Adoption election.`;
      } else {
        appliesToEngagement = false;
        applicabilityReason = `Issued (${rec.issueDate}), effective ${rec.effectiveDate} — NOT yet effective for period starting ${periodStart}.`;
      }
    }

    return {
      ...rec,
      effectiveStatusForPeriod,
      appliesToEngagement,
      applicabilityReason,
    };
  });

  const limitations: string[] = [];
  if (params.accountingFramework === 'LOCAL_NATIONAL_GAAP' || params.accountingFramework === 'SWISS_CO' || params.accountingFramework === 'GERMAN_HGB' || params.accountingFramework === 'CANADA_ASPE') {
    limitations.push(
      `Local statutory framework (${getAccountingFrameworkLabel(params.accountingFramework)}) selected: authoritative paragraph text must be cross-checked against current national statutory codification; IFRS rules are NOT auto-applied.`
    );
  }
  if (params.accountingFramework === 'IFRS_EU' || params.accountingFramework === 'UK_IFRS') {
    limitations.push(
      `Endorsement check required: verify local ${params.accountingFramework === 'IFRS_EU' ? 'EU (EFRAG)' : 'UK (UKEB)'} endorsement date for recently issued IASB standards before early adoption.`
    );
  }
  if (params.auditingFramework === 'ISA_LCE') {
    limitations.push(
      'ISA for LCE is strictly prohibited for listed entities, Public Interest Entities (PIEs), and jurisdictions that have not formally adopted ISA for LCE.'
    );
  }

  return {
    periodStart,
    periodEnd,
    effectiveStandards: resolved.filter((r) => r.appliesToEngagement),
    futureIssuedStandards: resolved.filter((r) => r.effectiveStatusForPeriod === 'Issued — Not Yet Effective' && !r.appliesToEngagement),
    supersededStandards: resolved.filter((r) => r.effectiveStatusForPeriod === 'Superseded'),
    allMatchedStandards: resolved,
    limitations,
  };
}

export function getAccountingFrameworkLabel(id: AccountingFrameworkId): string {
  return ACCOUNTING_FRAMEWORKS.find((f) => f.id === id)?.label ?? id;
}

export function getAuditingFrameworkLabel(id: AuditingFrameworkId): string {
  return AUDITING_FRAMEWORKS.find((f) => f.id === id)?.label ?? id;
}

// ============================================================================
// JURISDICTION AUTO-SUGGESTION & MISSING-PARAMETER VALIDATOR
// ============================================================================

export function suggestJurisdictionProfile(
  country: string,
  entityType: JurisdictionProfile['entityType'] = 'Large Private Corporation',
  isListedOrPie?: boolean
): JurisdictionProfile {
  const c = (country || '').trim().toLowerCase();
  const pie =
    isListedOrPie !== undefined
      ? isListedOrPie
      : entityType === 'Public Listed Company (PIE)' || entityType === 'Financial Institution / Regulated PIE';
  const isSme = entityType === 'Small / Medium Enterprise (SME)';

  if (c.includes('united states') || c === 'us' || c === 'usa') {
    return {
      country: 'United States',
      entityType,
      isListedOrPie: pie,
      suggestedAccountingFramework: 'US_GAAP',
      suggestedAuditingFramework: pie ? 'PCAOB' : 'AICPA_SAS',
      suggestedEthicsFramework: 'AICPA_CODE',
      suggestedCurrency: 'USD',
      corporateLegislation: pie ? 'Securities Exchange Act of 1934 & Sarbanes-Oxley Act' : 'State Corporate Statutes (e.g., DGCL)',
      financialReportingRegulator: pie ? 'U.S. Securities and Exchange Commission (SEC)' : 'FASB / State Boards',
      auditRegulator: pie ? 'PCAOB' : 'AICPA / State Boards of Accountancy',
      taxAuthority: 'Internal Revenue Service (IRS)',
      industryRegulator: pie ? 'SEC / Applicable Federal Sector Regulator' : 'State & Sector Regulators',
      filingRequirements: pie ? 'Form 10-K Annual Report & ICFR Attestation' : 'Lender / Shareholder Financial Statements',
      disclosureRequirements: 'FASB ASC Full Disclosures (incl. ASC 205-40 Going Concern)',
      reportingDeadlineDays: pie ? 60 : 120,
      confirmedByUser: false,
    };
  }

  if (c.includes('united kingdom') || c === 'uk' || c.includes('britain')) {
    return {
      country: 'United Kingdom',
      entityType,
      isListedOrPie: pie,
      suggestedAccountingFramework: pie ? 'UK_IFRS' : 'UK_GAAP_FRS102',
      suggestedAuditingFramework: 'ISA_UK',
      suggestedEthicsFramework: 'FRC_ETHICAL_STANDARD',
      suggestedCurrency: 'GBP',
      corporateLegislation: 'Companies Act 2006',
      financialReportingRegulator: 'Financial Reporting Council (FRC) / UKEB',
      auditRegulator: 'Financial Reporting Council (FRC) / ICAEW',
      taxAuthority: 'HM Revenue & Customs (HMRC)',
      industryRegulator: pie ? 'Financial Conduct Authority (FCA)' : 'Companies House / Sector Regulator',
      filingRequirements: 'Companies House Statutory Accounts & Strategic Report',
      disclosureRequirements: pie ? 'UK-Adopted IFRS & UK Corporate Governance Code' : 'FRS 102 & Companies Act 2006 Disclosures',
      reportingDeadlineDays: pie ? 120 : 270,
      confirmedByUser: false,
    };
  }

  if (c.includes('germany') || c.includes('deutschland')) {
    return {
      country: 'Germany',
      entityType,
      isListedOrPie: pie,
      suggestedAccountingFramework: pie ? 'IFRS_EU' : 'GERMAN_HGB',
      suggestedAuditingFramework: 'ISQM_ISA',
      suggestedEthicsFramework: 'IESBA_CODE',
      suggestedCurrency: 'EUR',
      corporateLegislation: 'Handelsgesetzbuch (HGB) & AktG / GmbHG',
      financialReportingRegulator: 'BaFin / DRSC (ASCG)',
      auditRegulator: 'Abschlussprüferaufsichtsstelle (APAS) / WPK',
      taxAuthority: 'Bundeszentralamt für Steuern (BZSt) / Finanzamt',
      industryRegulator: pie ? 'BaFin' : 'Local Trade & Industry Chamber (IHK)',
      filingRequirements: 'Unternehmensregister Statutory Publication & Lagebericht',
      disclosureRequirements: pie ? 'EU-Endorsed IFRS & HGB §315e Disclosures' : 'HGB Anhang & Management Report',
      reportingDeadlineDays: pie ? 120 : 365,
      confirmedByUser: false,
    };
  }

  if (c.includes('switzerland') || c.includes('schweiz')) {
    return {
      country: 'Switzerland',
      entityType,
      isListedOrPie: pie,
      suggestedAccountingFramework: pie ? 'IFRS_IASB' : 'SWISS_CO',
      suggestedAuditingFramework: 'ISQM_ISA',
      suggestedEthicsFramework: 'IESBA_CODE',
      suggestedCurrency: 'CHF',
      corporateLegislation: 'Swiss Code of Obligations (CO Art. 957–963b)',
      financialReportingRegulator: pie ? 'SIX Exchange Regulation / FINMA' : 'Federal Audit Oversight Authority (FAOA)',
      auditRegulator: 'Federal Audit Oversight Authority (FAOA / RAB)',
      taxAuthority: 'Swiss Federal Tax Administration (FTA / ESTV)',
      industryRegulator: pie ? 'FINMA / SIX' : 'Cantonal Commercial Register',
      filingRequirements: 'Annual General Meeting Statutory Accounts & Audit Report',
      disclosureRequirements: pie ? 'IFRS (IASB) + Swiss CO Statutory Reconciliation' : 'Swiss CO Art. 959c Notes',
      reportingDeadlineDays: 180,
      confirmedByUser: false,
    };
  }

  if (c.includes('canada')) {
    return {
      country: 'Canada',
      entityType,
      isListedOrPie: pie,
      suggestedAccountingFramework: pie ? 'IFRS_IASB' : 'CANADA_ASPE',
      suggestedAuditingFramework: 'ISQM_ISA',
      suggestedEthicsFramework: 'IESBA_CODE',
      suggestedCurrency: 'CAD',
      corporateLegislation: 'Canada Business Corporations Act (CBCA) / Provincial Acts',
      financialReportingRegulator: pie ? 'Canadian Securities Administrators (CSA)' : 'Accounting Standards Board (AcSB)',
      auditRegulator: pie ? 'Canadian Public Accountability Board (CPAB)' : 'CPA Canada / Provincial CPA Bodies',
      taxAuthority: 'Canada Revenue Agency (CRA)',
      industryRegulator: pie ? 'OSC / CSA / OSFI' : 'Provincial Corporate Registry',
      filingRequirements: pie ? 'SEDAR+ Annual Filings & MD&A' : 'Shareholder Statutory Financial Statements',
      disclosureRequirements: pie ? 'CPA Canada Handbook Part I (IFRS)' : 'CPA Canada Handbook Part II (ASPE)',
      reportingDeadlineDays: pie ? 90 : 180,
      confirmedByUser: false,
    };
  }

  if (c.includes('australia')) {
    return {
      country: 'Australia',
      entityType,
      isListedOrPie: pie,
      suggestedAccountingFramework: 'AUSTRALIA_AASB',
      suggestedAuditingFramework: 'AUSTRALIA_ASA',
      suggestedEthicsFramework: 'APES_110',
      suggestedCurrency: 'AUD',
      corporateLegislation: 'Corporations Act 2001 (Cth)',
      financialReportingRegulator: 'Australian Securities & Investments Commission (ASIC) / AASB',
      auditRegulator: 'ASIC / AUASB',
      taxAuthority: 'Australian Taxation Office (ATO)',
      industryRegulator: pie ? 'ASX / APRA / ASIC' : 'ASIC',
      filingRequirements: 'ASIC Annual Financial Report & Directors Declaration',
      disclosureRequirements: pie ? 'AASB Tier 1 Full Disclosures' : 'AASB 1060 Tier 2 Simplified Disclosures',
      reportingDeadlineDays: pie ? 90 : 120,
      confirmedByUser: false,
    };
  }

  if (c.includes('india')) {
    return {
      country: 'India',
      entityType,
      isListedOrPie: pie,
      suggestedAccountingFramework: 'INDIA_IND_AS',
      suggestedAuditingFramework: 'ISQM_ISA',
      suggestedEthicsFramework: 'ICAI_ETHICS',
      suggestedCurrency: 'INR',
      corporateLegislation: 'Companies Act, 2013',
      financialReportingRegulator: 'Ministry of Corporate Affairs (MCA) / NFRA / SEBI',
      auditRegulator: 'National Financial Reporting Authority (NFRA) / ICAI',
      taxAuthority: 'Income Tax Department (CBDT)',
      industryRegulator: pie ? 'SEBI / RBI' : 'Registrar of Companies (RoC)',
      filingRequirements: 'MCA Form AOC-4, CARO 2020 & Statutory Audit Report',
      disclosureRequirements: 'Schedule III to Companies Act, 2013 & Ind AS Disclosures',
      reportingDeadlineDays: pie ? 60 : 180,
      confirmedByUser: false,
    };
  }

  return {
    country: country || 'International',
    entityType,
    isListedOrPie: pie,
    suggestedAccountingFramework: isSme ? 'IFRS_SME' : 'IFRS_IASB',
    suggestedAuditingFramework: isSme && !pie ? 'ISA_LCE' : 'ISQM_ISA',
    suggestedEthicsFramework: 'IESBA_CODE',
    suggestedCurrency: 'USD',
    corporateLegislation: 'Applicable National Companies Legislation (Confirm Locally)',
    financialReportingRegulator: 'National Financial Reporting Authority (Confirm Locally)',
    auditRegulator: 'National Audit Oversight Body (Confirm Locally)',
    taxAuthority: 'National Revenue Authority (Confirm Locally)',
    industryRegulator: 'Applicable Industry Regulator (Confirm Locally)',
    filingRequirements: 'Statutory Annual Financial Statements & Independent Auditor Report',
    disclosureRequirements: isSme ? 'IFRS for SMEs Disclosure Checklist' : 'Full IFRS Accounting Standards Disclosures',
    reportingDeadlineDays: 180,
    confirmedByUser: false,
  };
}

/**
 * Flags missing mandatory engagement setup fields rather than silently fabricating them.
 */
export function validateEngagementSetupCompleteness(setup: UniversalEngagementSetup): {
  complete: boolean;
  missingFields: string[];
  warnings: string[];
} {
  const missingFields: string[] = [];
  const warnings: string[] = [];

  if (!setup.legalEntityName.trim()) missingFields.push('Legal Entity Name');
  if (!setup.countryOfIncorporation.trim()) missingFields.push('Country of Incorporation');
  if (!setup.reportingPeriodEnd.trim()) missingFields.push('Financial Year-End (Reporting Period End)');
  if (!setup.reportingCurrency.trim()) missingFields.push('Reporting Currency');
  if (!setup.functionalCurrency.trim()) missingFields.push('Functional Currency');
  if (!setup.partnerName.trim()) missingFields.push('Engagement Partner');
  if (!setup.preparerName.trim()) missingFields.push('Engagement Preparer');
  if (!setup.reviewerName.trim()) missingFields.push('Engagement Reviewer');

  if (!setup.jurisdictionConfirmed) {
    warnings.push(
      'Jurisdictional legal, accounting, and auditing framework rules have NOT yet been formally confirmed by the engagement team.'
    );
  }
  if (setup.auditingFramework === 'ISA_LCE' && (setup.isListed || setup.isPublicInterestEntity)) {
    warnings.push(
      'CRITICAL SCOPE CONFLICT: ISA for LCE is strictly prohibited for Listed Entities and Public Interest Entities (PIEs). Switch to ISA (IAASB) / ISQM or local PIE auditing standards.'
    );
  }
  if (setup.dualFrameworkEnabled && setup.secondaryFramework === setup.accountingFramework) {
    warnings.push('Dual-framework reporting is enabled, but primary and secondary frameworks are identical. Select a distinct secondary framework.');
  }
  if (setup.preparerName.trim() && setup.reviewerName.trim() && setup.preparerName.trim().toLowerCase() === setup.reviewerName.trim().toLowerCase()) {
    warnings.push('Segregation of Duties violation (ISQM 1 / ISA 220): Preparer and Reviewer cannot be the same individual.');
  }
  if (!setup.registrationNumber.trim()) {
    warnings.push('Corporate Registration Number is blank — verify against statutory registry extract.');
  }

  return {
    complete: missingFields.length === 0 && setup.jurisdictionConfirmed && !warnings.some((w) => w.startsWith('CRITICAL')),
    missingFields,
    warnings,
  };
}

// ============================================================================
// DUAL-FRAMEWORK RECONCILIATION ENGINE (NEVER MIXES FRAMEWORKS AUTOMATICALLY)
// ============================================================================

export function generateDualFrameworkReconciliation(params: {
  primaryFramework: AccountingFrameworkId;
  secondaryFramework: AccountingFrameworkId;
  currency: string;
  primaryNetProfit: number;
  primaryEquity: number;
  capitalizedDevelopmentCosts?: number;
  lifoReserve?: number;
  priorImpairmentReversal?: number;
  operatingLeaseLiability?: number;
  uncertainTaxAllowance?: number;
}): DualFrameworkReconciliationResult {
  const {
    primaryFramework,
    secondaryFramework,
    currency,
    primaryNetProfit,
    primaryEquity,
    capitalizedDevelopmentCosts = 0,
    lifoReserve = 0,
    priorImpairmentReversal = 0,
    operatingLeaseLiability = 0,
  } = params;

  const isPrimaryIfrsFamily =
    primaryFramework === 'IFRS_IASB' ||
    primaryFramework === 'IFRS_EU' ||
    primaryFramework === 'UK_IFRS' ||
    primaryFramework === 'AUSTRALIA_AASB' ||
    primaryFramework === 'INDIA_IND_AS';
  const isSecondaryUsGaap = secondaryFramework === 'US_GAAP';
  const isPrimaryUsGaap = primaryFramework === 'US_GAAP';
  const isSecondaryIfrsFamily =
    secondaryFramework === 'IFRS_IASB' ||
    secondaryFramework === 'IFRS_EU' ||
    secondaryFramework === 'UK_IFRS' ||
    secondaryFramework === 'AUSTRALIA_AASB' ||
    secondaryFramework === 'INDIA_IND_AS';

  const items: FrameworkReconciliationItem[] = [];

  if ((isPrimaryIfrsFamily && isSecondaryUsGaap) || (isPrimaryUsGaap && isSecondaryIfrsFamily)) {
    const sign = isPrimaryIfrsFamily && isSecondaryUsGaap ? -1 : 1;

    // 1. Development costs: IAS 38 capitalizes feasible development; ASC 730 expenses as incurred
    const devAmt = new Decimal(Math.abs(capitalizedDevelopmentCosts)).mul(sign).toDecimalPlaces(2).toNumber();
    items.push({
      id: 'RECON-RD',
      topic: 'Development Expenditure Capitalization',
      primaryStandardRef: isPrimaryIfrsFamily ? 'IAS 38.57' : 'ASC 730-10',
      secondaryStandardRef: isSecondaryUsGaap ? 'ASC 730-10' : 'IAS 38.57',
      primaryTreatment: isPrimaryIfrsFamily
        ? 'Capitalize qualifying development costs meeting all 6 feasibility criteria.'
        : 'Expense R&D costs as incurred (except narrow software exceptions).',
      secondaryTreatment: isSecondaryUsGaap
        ? 'Expense development costs immediately; derecognize capitalized development asset.'
        : 'Capitalize qualifying development expenditure meeting IAS 38.57.',
      estimatedEquityImpact: devAmt,
      estimatedProfitImpact: devAmt,
      status: capitalizedDevelopmentCosts > 0 ? 'Quantified' : 'Policy Election Required',
      limitationNote: 'Software development under ASC 985-20 / 350-40 requires contract-level review.',
    });

    // 2. Inventory LIFO reserve: Prohibited under IAS 2; Permitted under ASC 330
    const lifoAmt = new Decimal(Math.abs(lifoReserve)).mul(isPrimaryUsGaap ? 1 : 0).toDecimalPlaces(2).toNumber();
    items.push({
      id: 'RECON-INV',
      topic: 'Inventory Costing Formula (LIFO vs FIFO / Weighted Average)',
      primaryStandardRef: isPrimaryIfrsFamily ? 'IAS 2.25' : 'ASC 330-10',
      secondaryStandardRef: isSecondaryUsGaap ? 'ASC 330-10' : 'IAS 2.25',
      primaryTreatment: isPrimaryIfrsFamily
        ? 'LIFO prohibited; lower of cost and NRV.'
        : 'LIFO permitted; lower of cost or market for LIFO.',
      secondaryTreatment: isSecondaryUsGaap
        ? 'FIFO/Weighted-average inventory compatible with ASC 330 (no mandatory LIFO change).'
        : 'Eliminate LIFO reserve to restate inventory to FIFO / Weighted Average.',
      estimatedEquityImpact: lifoAmt,
      estimatedProfitImpact: lifoAmt,
      status: lifoAmt !== 0 ? 'Quantified' : 'Not Applicable',
      limitationNote: 'Confirm whether entity uses LIFO in statutory books before quantifying.',
    });

    // 3. Impairment reversals: IAS 36 permits reversal (non-goodwill); ASC 360 prohibits reversal
    const revAmt = new Decimal(Math.abs(priorImpairmentReversal)).mul(sign).toDecimalPlaces(2).toNumber();
    items.push({
      id: 'RECON-IMP',
      topic: 'Long-Lived Asset Impairment Reversals',
      primaryStandardRef: isPrimaryIfrsFamily ? 'IAS 36.114' : 'ASC 360-10-35',
      secondaryStandardRef: isSecondaryUsGaap ? 'ASC 360-10-35' : 'IAS 36.114',
      primaryTreatment: isPrimaryIfrsFamily
        ? 'Permits reversal of prior non-goodwill impairment losses up to depreciated historical cost.'
        : 'Prohibits reversal of previously recognized impairment losses for held-and-used assets.',
      secondaryTreatment: isSecondaryUsGaap
        ? 'Eliminate impairment reversals recognized under IAS 36.'
        : 'Assess recoverable amount for potential impairment reversal.',
      estimatedEquityImpact: revAmt,
      estimatedProfitImpact: revAmt,
      status: priorImpairmentReversal > 0 ? 'Quantified' : 'Not Applicable',
      limitationNote: 'Goodwill impairment cannot be reversed under either IFRS or US GAAP.',
    });

    // 4. Lease expense profile: IFRS 16 single front-loaded model vs ASC 842 dual Operating/Finance model
    const leaseDiff =
      operatingLeaseLiability > 0
        ? new Decimal(operatingLeaseLiability).mul(0.012).mul(-sign).toDecimalPlaces(2).toNumber()
        : 0;
    items.push({
      id: 'RECON-LEASE',
      topic: 'Lessee Lease Classification & P&L Expense Pattern',
      primaryStandardRef: isPrimaryIfrsFamily ? 'IFRS 16' : 'ASC 842',
      secondaryStandardRef: isSecondaryUsGaap ? 'ASC 842' : 'IFRS 16',
      primaryTreatment: isPrimaryIfrsFamily
        ? 'Single finance-type model (amortization + interest = front-loaded total expense).'
        : 'Dual model (Operating leases recognize straight-line lease expense).',
      secondaryTreatment: isSecondaryUsGaap
        ? 'Reclassify qualifying operating leases to straight-line single lease cost (affects EBITDA & Interest Coverage).'
        : 'Reclassify operating leases to single on-balance-sheet ROU amortization + interest model.',
      estimatedEquityImpact: leaseDiff,
      estimatedProfitImpact: leaseDiff,
      status: operatingLeaseLiability > 0 ? 'Quantified' : 'Policy Election Required',
      limitationNote: 'Exact lease-by-lease schedule required for final conversion audit sign-off.',
    });
  } else {
    // Generic cross-framework bridge (e.g. Local GAAP <-> IFRS or UK GAAP <-> IFRS)
    items.push({
      id: 'RECON-GEN-1',
      topic: 'Statutory Prudence vs Fair Value / True-and-Fair Recognition',
      primaryStandardRef: getAccountingFrameworkLabel(primaryFramework),
      secondaryStandardRef: getAccountingFrameworkLabel(secondaryFramework),
      primaryTreatment: `Recognize balances strictly under ${getAccountingFrameworkLabel(primaryFramework)}.`,
      secondaryTreatment: `Adjust hidden reserves, tax-driven depreciation, and off-balance-sheet leases for ${getAccountingFrameworkLabel(secondaryFramework)}.`,
      estimatedEquityImpact: 0,
      estimatedProfitImpact: 0,
      status: 'Policy Election Required',
      limitationNote: 'Entity-specific local statutory vs target framework policy mapping must be documented and approved.',
    });
  }

  const totalProfitAdjustments = items
    .reduce((sum, item) => sum.plus(item.estimatedProfitImpact), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();
  const totalEquityAdjustments = items
    .reduce((sum, item) => sum.plus(item.estimatedEquityImpact), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();

  return {
    primaryFramework,
    secondaryFramework,
    primaryLabel: getAccountingFrameworkLabel(primaryFramework),
    secondaryLabel: getAccountingFrameworkLabel(secondaryFramework),
    currency,
    primaryNetProfit: new Decimal(primaryNetProfit).toDecimalPlaces(2).toNumber(),
    primaryEquity: new Decimal(primaryEquity).toDecimalPlaces(2).toNumber(),
    totalProfitAdjustments,
    totalEquityAdjustments,
    reconciledNetProfit: new Decimal(primaryNetProfit).plus(totalProfitAdjustments).toDecimalPlaces(2).toNumber(),
    reconciledEquity: new Decimal(primaryEquity).plus(totalEquityAdjustments).toDecimalPlaces(2).toNumber(),
    items,
    caveat:
      'Separate framework reconciliation only — primary financial statements remain strictly governed by the selected primary accounting framework without automatic rule mixing.',
  };
}

// ============================================================================
// PART 2: UNIVERSAL FRAMEWORK BUNDLE CITATION MAPPER
// Switches standard citations dynamically across IFRS+ISA, US GAAP+AICPA/PCAOB,
// and UK FRS 102+ISA (UK) without ever hardcoding a single jurisdiction.
// ============================================================================

export type FrameworkBundleId = 'IFRS_ISA' | 'US_GAAP_PCAOB' | 'UK_FRS102_ISA_UK';

export type StandardCitationTopic =
  | 'debt_covenant_reclassification'
  | 'restricted_cash_classification'
  | 'restricted_cash_disclosure'
  | 'expected_credit_loss'
  | 'inventory_nrv'
  | 'revenue_cutoff'
  | 'unrecorded_liabilities'
  | 'deferred_tax_adjustments'
  | 'materiality'
  | 'audit_misstatements_sud'
  | 'audit_opinion'
  | 'going_concern';

export interface FrameworkBundleMeta {
  id: FrameworkBundleId;
  label: string;
  accountingFramework: string;
  auditingFramework: string;
  jurisdictions: string;
}

export const FRAMEWORK_BUNDLES: FrameworkBundleMeta[] = [
  {
    id: 'IFRS_ISA',
    label: 'IFRS + ISA (IAASB)',
    accountingFramework: 'IFRS Accounting Standards (IASB)',
    auditingFramework: 'International Standards on Auditing (ISA)',
    jurisdictions: 'International, EU, Australia, Canada (PIE), Singapore, UAE, South Africa',
  },
  {
    id: 'US_GAAP_PCAOB',
    label: 'US GAAP + AICPA / PCAOB',
    accountingFramework: 'US GAAP (FASB ASC)',
    auditingFramework: 'AICPA AU-C / PCAOB AS',
    jurisdictions: 'United States (SEC Issuers & Private Entities)',
  },
  {
    id: 'UK_FRS102_ISA_UK',
    label: 'UK GAAP (FRS 102) + ISA (UK)',
    accountingFramework: 'UK GAAP (FRS 102)',
    auditingFramework: 'International Standards on Auditing (UK)',
    jurisdictions: 'United Kingdom & Republic of Ireland',
  },
];

export interface StandardCitationEntry {
  topic: StandardCitationTopic;
  primaryRef: string;
  secondaryRef?: string;
  summary: string;
}

const CITATION_MATRIX: Record<FrameworkBundleId, Record<StandardCitationTopic, StandardCitationEntry>> = {
  IFRS_ISA: {
    debt_covenant_reclassification: {
      topic: 'debt_covenant_reclassification',
      primaryRef: 'IAS 1.74',
      secondaryRef: 'IAS 1.69–76',
      summary: 'Classify liability as current on reporting-date covenant breach unless reporting-date waiver provides >=12 months grace (post-period waiver disclosed under IAS 1.76 only).',
    },
    restricted_cash_classification: {
      topic: 'restricted_cash_classification',
      primaryRef: 'IAS 1.66 / IAS 1.69',
      summary: 'Exclude cash restricted from being exchanged or used to settle a liability for at least 12 months from Current Assets.',
    },
    restricted_cash_disclosure: {
      topic: 'restricted_cash_disclosure',
      primaryRef: 'IAS 7.48',
      summary: 'Disclose significant cash and cash equivalent balances not available for use by the entity together with management commentary.',
    },
    expected_credit_loss: {
      topic: 'expected_credit_loss',
      primaryRef: 'IFRS 9.5.5',
      summary: 'Measure lifetime Expected Credit Losses (ECL) on adjusted gross trade receivables using a simplified provision matrix.',
    },
    inventory_nrv: {
      topic: 'inventory_nrv',
      primaryRef: 'IAS 2.9',
      summary: 'Measure inventories at the lower of cost and net realizable value (NRV); recognize write-downs in Cost of Sales.',
    },
    revenue_cutoff: {
      topic: 'revenue_cutoff',
      primaryRef: 'IFRS 15.31',
      summary: 'Recognize revenue only when control of promised goods or services transfers to the customer in the reporting period.',
    },
    unrecorded_liabilities: {
      topic: 'unrecorded_liabilities',
      primaryRef: 'IAS 37 / Conceptual Framework',
      summary: 'Recognize all present obligations for goods or services received on or before the reporting date.',
    },
    deferred_tax_adjustments: {
      topic: 'deferred_tax_adjustments',
      primaryRef: 'IAS 12',
      summary: 'Recognize current and deferred tax consequences of temporary differences arising from audit adjustments (verify deductibility).',
    },
    materiality: {
      topic: 'materiality',
      primaryRef: 'ISA 320',
      summary: 'Determine Overall Materiality, Performance Materiality, and Clearly Trivial Threshold; revisit if circumstances change materially.',
    },
    audit_misstatements_sud: {
      topic: 'audit_misstatements_sud',
      primaryRef: 'ISA 450',
      summary: 'Accumulate uncorrected misstatements (SUD), distinguishing quantitative P&L misstatements from classification/disclosure items.',
    },
    audit_opinion: {
      topic: 'audit_opinion',
      primaryRef: 'ISA 705',
      summary: 'Modify the opinion (Qualified vs Adverse) based on materiality and pervasiveness; subject to engagement partner judgment.',
    },
    going_concern: {
      topic: 'going_concern',
      primaryRef: 'ISA 570 (Revised)',
      summary: 'Evaluate material uncertainty related to going concern and report in a separate section when adequately disclosed.',
    },
  },
  US_GAAP_PCAOB: {
    debt_covenant_reclassification: {
      topic: 'debt_covenant_reclassification',
      primaryRef: 'ASC 470-10-45',
      secondaryRef: 'ASC 470-10-45-11',
      summary: 'Long-term obligations callable due to covenant violation are classified as current unless a waiver of >=12 months is obtained or cure is probable per ASC 470-10-45.',
    },
    restricted_cash_classification: {
      topic: 'restricted_cash_classification',
      primaryRef: 'ASC 210-10-45-4',
      summary: 'Exclude cash restricted as to withdrawal or use for other than current operations from Current Assets.',
    },
    restricted_cash_disclosure: {
      topic: 'restricted_cash_disclosure',
      primaryRef: 'ASC 230-10-50-7 / 50-8',
      summary: 'Disclose nature of restrictions on cash and reconcile cash, cash equivalents, and restricted cash in the Statement of Cash Flows.',
    },
    expected_credit_loss: {
      topic: 'expected_credit_loss',
      primaryRef: 'ASC 326 (CECL)',
      summary: 'Measure Current Expected Credit Losses (CECL) over the contractual life of adjusted gross receivables.',
    },
    inventory_nrv: {
      topic: 'inventory_nrv',
      primaryRef: 'ASC 330-10-35',
      summary: 'Measure inventory (FIFO/Avg) at lower of cost and net realizable value (LCNRV).',
    },
    revenue_cutoff: {
      topic: 'revenue_cutoff',
      primaryRef: 'ASC 606-10-25',
      summary: 'Recognize revenue when performance obligations are satisfied by transferring control to the customer.',
    },
    unrecorded_liabilities: {
      topic: 'unrecorded_liabilities',
      primaryRef: 'ASC 405 / ASC 450',
      summary: 'Accrue liabilities for goods and services received prior to balance sheet date.',
    },
    deferred_tax_adjustments: {
      topic: 'deferred_tax_adjustments',
      primaryRef: 'ASC 740',
      summary: 'Evaluate current and deferred income tax effects and valuation allowance impacts of audit adjustments.',
    },
    materiality: {
      topic: 'materiality',
      primaryRef: 'AU-C 320 / PCAOB AS 2105',
      summary: 'Establish materiality and tolerable misstatement thresholds and revise when audit results significantly alter the benchmark.',
    },
    audit_misstatements_sud: {
      topic: 'audit_misstatements_sud',
      primaryRef: 'AU-C 450 / PCAOB AS 2810',
      summary: 'Accumulate uncorrected misstatements and evaluate both quantitative and qualitative/classification effects.',
    },
    audit_opinion: {
      topic: 'audit_opinion',
      primaryRef: 'AU-C 705 / PCAOB AS 3105',
      summary: 'Determine Qualified vs Adverse opinion based on materiality and pervasiveness; requires engagement partner judgment.',
    },
    going_concern: {
      topic: 'going_concern',
      primaryRef: 'ASC 205-40 / AU-C 570 / PCAOB AS 2415',
      summary: 'Evaluate substantial doubt about the entity’s ability to continue as a going concern for 12 months from financial statement issuance.',
    },
  },
  UK_FRS102_ISA_UK: {
    debt_covenant_reclassification: {
      topic: 'debt_covenant_reclassification',
      primaryRef: 'FRS 102 §4.7 / §11',
      summary: 'Present borrowings as falling due within one year where the entity lacks an unconditional right at the reporting date to defer settlement for >=12 months.',
    },
    restricted_cash_classification: {
      topic: 'restricted_cash_classification',
      primaryRef: 'FRS 102 §4.7',
      summary: 'Present cash restricted beyond 12 months separately from unrestricted current cash balances.',
    },
    restricted_cash_disclosure: {
      topic: 'restricted_cash_disclosure',
      primaryRef: 'FRS 102 §7.21',
      summary: 'Disclose significant cash and cash equivalent balances not available for use by the entity.',
    },
    expected_credit_loss: {
      topic: 'expected_credit_loss',
      primaryRef: 'FRS 102 §11.21–26',
      summary: 'Assess objective evidence of impairment on adjusted gross trade debtors and recognize impairment loss.',
    },
    inventory_nrv: {
      topic: 'inventory_nrv',
      primaryRef: 'FRS 102 §13.4',
      summary: 'Measure inventories at the lower of cost and estimated selling price less costs to complete and sell.',
    },
    revenue_cutoff: {
      topic: 'revenue_cutoff',
      primaryRef: 'FRS 102 §23',
      summary: 'Recognize revenue strictly when risks, rewards, and performance obligations are fulfilled within the accounting period.',
    },
    unrecorded_liabilities: {
      topic: 'unrecorded_liabilities',
      primaryRef: 'FRS 102 §2.39 / §21',
      summary: 'Recognize accruals and liabilities for all obligations incurred on or before the balance sheet date.',
    },
    deferred_tax_adjustments: {
      topic: 'deferred_tax_adjustments',
      primaryRef: 'FRS 102 §29',
      summary: 'Recognize current and deferred tax timing differences arising from audit adjustments.',
    },
    materiality: {
      topic: 'materiality',
      primaryRef: 'ISA (UK) 320',
      summary: 'Determine materiality and performance materiality under FRC ISA (UK) 320 and reconsider if adjusted profit shifts materially.',
    },
    audit_misstatements_sud: {
      topic: 'audit_misstatements_sud',
      primaryRef: 'ISA (UK) 450',
      summary: 'Accumulate uncorrected misstatements, separating P&L adjustments from classification misstatements.',
    },
    audit_opinion: {
      topic: 'audit_opinion',
      primaryRef: 'ISA (UK) 705',
      summary: 'Determine Qualified vs Adverse opinion based on materiality and pervasiveness under FRC ISA (UK) 705.',
    },
    going_concern: {
      topic: 'going_concern',
      primaryRef: 'ISA (UK) 570 (Revised)',
      summary: 'Evaluate going concern and report Material Uncertainty Related to Going Concern separately under ISA (UK) 570.',
    },
  },
};

export function getFindingStandardCitation(
  topic: StandardCitationTopic,
  framework: FrameworkBundleId = 'IFRS_ISA'
): StandardCitationEntry {
  return CITATION_MATRIX[framework]?.[topic] ?? CITATION_MATRIX.IFRS_ISA[topic];
}

