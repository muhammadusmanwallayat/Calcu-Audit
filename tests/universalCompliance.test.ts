import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCOUNTING_FRAMEWORKS,
  AUDITING_FRAMEWORKS,
  resolveApplicableStandards,
  suggestJurisdictionProfile,
  validateEngagementSetupCompleteness,
  generateDualFrameworkReconciliation,
  type UniversalEngagementSetup,
} from '../src/engines/standardsRegistry';
import {
  evaluateEthicsCompliance,
  runUniversalAccountingCalculation,
  validateUniversalJournalEntry,
  summarizeAjeLifecycle,
  generateDynamicAuditProgramme,
  evaluateUniversalMateriality,
  evaluateUniversalAuditOpinion,
  type UniversalJournalEntry,
} from '../src/engines/universalAuditEngine';
import { calculateISA320Materiality } from '../src/engines/audit';

test('Multi-Jurisdiction Standards Registry: Period-Aware Effective Dates & Strict Framework Isolation', () => {
  // Verify at least 12 accounting and 8 auditing frameworks are supported
  assert.ok(ACCOUNTING_FRAMEWORKS.length >= 12);
  assert.ok(AUDITING_FRAMEWORKS.length >= 8);

  // Historical FY2025 IFRS engagement: IAS 1 is Effective, IFRS 18 & IFRS 19 (effective 2027-01-01) MUST NOT auto-apply
  const ifrs2025 = resolveApplicableStandards({
    accountingFramework: 'IFRS_IASB',
    auditingFramework: 'ISA_IAASB',
    reportingPeriodEnd: '2025-12-31',
    allowEarlyAdoption: false,
  });
  const ias1_2025 = ifrs2025.allMatchedStandards.find((s) => s.id === 'IAS 1');
  const ifrs18_2025 = ifrs2025.allMatchedStandards.find((s) => s.id === 'IFRS 18');
  assert.equal(ias1_2025?.effectiveStatusForPeriod, 'Effective');
  assert.equal(ias1_2025?.appliesToEngagement, true);
  assert.equal(ifrs18_2025?.effectiveStatusForPeriod, 'Issued — Not Yet Effective');
  assert.equal(ifrs18_2025?.appliesToEngagement, false);

  // Explicit Early Adoption enables IFRS 18 while keeping lifecycle status transparent
  const ifrs2025Early = resolveApplicableStandards({
    accountingFramework: 'IFRS_IASB',
    auditingFramework: 'ISA_IAASB',
    reportingPeriodEnd: '2025-12-31',
    allowEarlyAdoption: true,
  });
  const ifrs18Early = ifrs2025Early.allMatchedStandards.find((s) => s.id === 'IFRS 18');
  assert.equal(ifrs18Early?.appliesToEngagement, true);

  // FY2027 IFRS engagement: IFRS 18 becomes Effective and IAS 1 is marked Superseded
  const ifrs2027 = resolveApplicableStandards({
    accountingFramework: 'IFRS_IASB',
    auditingFramework: 'ISA_IAASB',
    reportingPeriodEnd: '2027-12-31',
  });
  assert.equal(ifrs2027.allMatchedStandards.find((s) => s.id === 'IFRS 18')?.effectiveStatusForPeriod, 'Effective');
  assert.equal(ifrs2027.allMatchedStandards.find((s) => s.id === 'IAS 1')?.effectiveStatusForPeriod, 'Superseded');

  // Strict framework isolation: US GAAP engagement resolves ASC standards and NEVER mixes IFRS standards
  const usGaap = resolveApplicableStandards({
    accountingFramework: 'US_GAAP',
    auditingFramework: 'PCAOB',
    ethicsFramework: 'AICPA_CODE',
    reportingPeriodEnd: '2025-12-31',
  });
  assert.ok(usGaap.effectiveStandards.some((s) => s.id === 'ASC 606'));
  assert.ok(usGaap.effectiveStandards.some((s) => s.id === 'ASC 842'));
  assert.ok(usGaap.effectiveStandards.some((s) => s.id === 'PCAOB AS 3101 / AS 2110'));
  assert.equal(usGaap.allMatchedStandards.some((s) => s.id.startsWith('IFRS') || s.id.startsWith('IAS ')), false);
});

test('Jurisdiction Suggestion Requires User Confirmation, Flags Missing Fields & Blocks PIE on ISA for LCE', () => {
  const usPie = suggestJurisdictionProfile('United States', 'Public Listed Company (PIE)', true);
  assert.equal(usPie.suggestedAccountingFramework, 'US_GAAP');
  assert.equal(usPie.suggestedAuditingFramework, 'PCAOB');
  assert.equal(usPie.confirmedByUser, false);

  const ukPrivate = suggestJurisdictionProfile('United Kingdom', 'Large Private Corporation', false);
  assert.equal(ukPrivate.suggestedAccountingFramework, 'UK_GAAP_FRS102');
  assert.equal(ukPrivate.suggestedAuditingFramework, 'ISA_UK');
  assert.equal(ukPrivate.suggestedCurrency, 'GBP');

  const incompleteSetup: UniversalEngagementSetup = {
    legalEntityName: '',
    tradingName: '',
    registrationNumber: '',
    entityType: 'Public Listed Company (PIE)',
    countryOfIncorporation: 'United Kingdom',
    operatingCountries: 'United Kingdom',
    registeredAddress: '',
    industry: 'Financial Services',
    businessActivities: 'Lending',
    ownershipStructure: 'Public',
    parentSubsidiaryRelations: 'Group',
    isPublicInterestEntity: true,
    isListed: true,
    reportingPeriodStart: '2025-01-01',
    reportingPeriodEnd: '2025-12-31',
    reportingCurrency: 'GBP',
    functionalCurrency: 'GBP',
    presentationCurrency: 'GBP',
    accountingFramework: 'UK_IFRS',
    localAccountingModifications: 'None',
    statementScope: 'Consolidated',
    reportingBasis: 'Going Concern',
    comparativePeriodsRequired: 1,
    dualFrameworkEnabled: false,
    allowEarlyAdoption: false,
    auditJurisdiction: 'United Kingdom',
    auditingFramework: 'ISA_LCE', // Prohibited for Listed PIE!
    ethicsFramework: 'FRC_ETHICAL_STANDARD',
    engagementType: 'Statutory Audit',
    statutoryOrVoluntary: 'Statutory',
    preparerName: 'Alex Smith',
    reviewerName: 'Alex Smith', // Self-review violation!
    partnerName: 'Jane Partner',
    corporateLegislation: 'Companies Act 2006',
    financialReportingRegulator: 'FRC',
    auditRegulator: 'FRC',
    taxAuthority: 'HMRC',
    industryRegulator: 'FCA',
    filingRequirements: 'Companies House',
    disclosureRequirements: 'UK-Adopted IFRS',
    reportingDeadline: '2026-04-30',
    jurisdictionConfirmed: false,
  };

  const check = validateEngagementSetupCompleteness(incompleteSetup);
  assert.equal(check.complete, false);
  assert.ok(check.missingFields.includes('Legal Entity Name'));
  assert.ok(check.warnings.some((w) => w.includes('ISA for LCE')));
  assert.ok(check.warnings.some((w) => w.includes('Segregation of Duties')));
});

test('Dual-Framework Reconciliation Generates Separate IFRS -> US GAAP Bridge Without Mixing Primary Rules', () => {
  const bridge = generateDualFrameworkReconciliation({
    primaryFramework: 'IFRS_IASB',
    secondaryFramework: 'US_GAAP',
    currency: 'USD',
    primaryNetProfit: 2000000,
    primaryEquity: 15000000,
    capitalizedDevelopmentCosts: 400000,
    priorImpairmentReversal: 150000,
    operatingLeaseLiability: 1000000,
  });
  assert.equal(bridge.items.length, 4);
  // Capitalized dev (-400,000) + Impairment reversal (-150,000) + Lease timing (+12,000) = -538,000
  assert.equal(bridge.totalProfitAdjustments, -538000);
  assert.equal(bridge.reconciledNetProfit, 1462000);
  assert.equal(bridge.reconciledEquity, 14462000);
});

test('Ethics & Independence Engine Enforces PIE 70% Non-Audit Fee Cap, Partner Rotation & Conflict Checks', () => {
  const breach = evaluateEthicsCompliance({
    ethicsFramework: 'IESBA_CODE',
    conflictCheckCompleted: true,
    conflictCheckFindings: 'None',
    auditFeeAmount: 100000,
    nonAuditFeeAmount: 80000, // 80% > 70% PIE cap
    isPublicInterestEntity: true,
    partnerTenureYears: 8, // > 7 years
    maxPartnerRotationYears: 7,
    declarations: [
      {
        id: 'D1',
        memberName: 'Senior Auditor',
        role: 'Preparer',
        financialInterestConflict: true,
        familyOrPersonalRelationship: false,
        priorEmploymentWithClient: false,
        confirmedIndependent: false,
        signedDate: '',
        notes: '',
      },
    ],
    safeguardsDocumented: '',
    ethicsPartnerApproval: 'Pending',
    approvedBy: '',
    approvedAt: '',
  });
  assert.equal(breach.compliant, false);
  assert.equal(breach.feeCapExceeded, true);
  assert.equal(breach.partnerRotationExceeded, true);
  assert.equal(breach.missingDeclarations.length, 1);
  assert.ok(breach.threatsIdentified.length >= 3);
});

test('Universal 9-Part Accounting Calculations Adapt Deterministically Between IFRS and US GAAP', () => {
  // Impairment: Carrying 4,200,000; Undiscounted CF 4,350,000; VIU 3,650,000; FVLCD 3,400,000
  // Under IAS 36: Recoverable = max(3.65M, 3.40M) = 3.65M -> Impairment = $550,000
  const ifrsImp = runUniversalAccountingCalculation({
    kind: 'asset-impairment',
    framework: 'IFRS_IASB',
    currency: 'USD',
    inputs: { carryingAmount: 4200000, undiscountedCashFlows: 4350000, valueInUse: 3650000, fairValueLessCosts: 3400000 },
  });
  assert.match(ifrsImp.applicableStandard, /IAS 36/);
  assert.equal(ifrsImp.result.find((r) => r.label.includes('Impairment Loss'))?.amount, 550000);

  // Under US GAAP ASC 360: Step 1 Undiscounted CF (4.35M) >= Carrying (4.20M) -> $0 Impairment!
  const usImp = runUniversalAccountingCalculation({
    kind: 'asset-impairment',
    framework: 'US_GAAP',
    currency: 'USD',
    inputs: { carryingAmount: 4200000, undiscountedCashFlows: 4350000, valueInUse: 3650000, fairValueLessCosts: 3400000 },
  });
  assert.match(usImp.applicableStandard, /ASC 360/);
  assert.equal(usImp.result.find((r) => r.label.includes('Impairment Loss'))?.amount, 0);

  // Provision (65% probable): Recognized under IAS 37 (>50%), Disclosed only under ASC 450 (~75%+)
  const ifrsProv = runUniversalAccountingCalculation({
    kind: 'provision-discounting',
    framework: 'IFRS_IASB',
    currency: 'USD',
    inputs: { expectedOutflow: 1000000, probabilityPct: 65, yearsToSettlement: 2, discountRatePct: 5 },
  });
  assert.ok((ifrsProv.result[0]?.amount || 0) > 900000);
  const usProv = runUniversalAccountingCalculation({
    kind: 'provision-discounting',
    framework: 'US_GAAP',
    currency: 'USD',
    inputs: { expectedOutflow: 1000000, probabilityPct: 65, yearsToSettlement: 2, discountRatePct: 5 },
  });
  assert.equal(usProv.result[0]?.amount, 0);
});

test('Universal AJE Lifecycle Enforces Balance, Auditor vs Client Separation & 7-State Tracking', () => {
  const unbalanced: UniversalJournalEntry = {
    id: '1',
    reference: 'AJE-01',
    date: '2025-12-31',
    round: 1,
    category: 'Audit Adjustment',
    origin: 'Auditor-Proposed',
    currency: 'USD',
    exchangeRate: 1,
    explanation: 'Unbalanced test',
    applicableStandard: 'IFRS 15',
    supportingEvidence: 'WP-1',
    preparedBy: 'Senior',
    reviewedBy: 'Manager',
    status: 'Posted',
    approvalStatus: 'Pending',
    lines: [
      { accountCode: '4010', accountName: 'Revenue', debit: 100000, credit: 0 },
      { accountCode: '1110', accountName: 'AR', debit: 0, credit: 90000 },
    ],
  };
  const check = validateUniversalJournalEntry(unbalanced);
  assert.equal(check.valid, false);
  assert.equal(check.imbalance, 10000);
  assert.ok(check.errors.some((e) => e.includes('without explicit client/management approval')));

  const validEntry: UniversalJournalEntry = {
    ...unbalanced,
    id: '2',
    reference: 'AJE-02',
    status: 'Proposed',
    lines: [
      { accountCode: '4010', accountName: 'Revenue', debit: 100000, credit: 0 },
      { accountCode: '1110', accountName: 'AR', debit: 0, credit: 100000 },
    ],
  };
  assert.equal(validateUniversalJournalEntry(validEntry).valid, true);
  const summary = summarizeAjeLifecycle([validEntry]);
  assert.equal(summary.auditorProposedCount, 1);
  assert.equal(summary.byStatus.Proposed, 1);
  assert.equal(summary.unadjustedVolume, 100000);
});

test('Dynamic Audit Programme, Qualitative Materiality & Universal Audit Opinion Engine (ISA vs PCAOB)', () => {
  const pcaobProg = generateDynamicAuditProgramme({
    auditingFramework: 'PCAOB',
    industry: 'Biotech',
    entitySize: 'Enterprise',
    riskLevel: 'High',
    isListedOrPie: true,
    hasInventory: true,
    hasForeignCurrency: true,
    hasSignificantEstimates: true,
  });
  assert.ok(pcaobProg.some((p) => p.standardRef.includes('PCAOB AS 2201')));
  assert.ok(pcaobProg.length >= 10);

  // Gross Profit materiality benchmark support
  const gpMat = calculateISA320Materiality({
    benchmark: 'Gross Profit',
    benchmarkAmount: 20000000,
    overallPct: 1.5,
    performancePctOfOverall: 70,
    trivialPctOfOverall: 5,
    rationale: 'Volatile PBT; Gross Profit reflects core trading volume.',
  });
  assert.equal(gpMat.overallMateriality, 300000);
  assert.equal(gpMat.performanceMateriality, 210000);

  const univMat = evaluateUniversalMateriality({
    overallMateriality: 300000,
    performanceMateriality: 210000,
    clearlyTrivialThreshold: 15000,
    specificMateriality: 50000,
    aggregateUncorrectedMisstatements: 120000,
    qualitativeFactors: {
      fraudIndicators: true,
      regulatoryBreaches: false,
      managementCompensationImpact: true,
      relatedPartyTransactions: false,
      covenantBreaches: true,
      sensitiveDisclosures: false,
      changesInProfitTrends: false,
      significantEstimates: false,
    },
    reviewerApproved: false,
  });
  assert.equal(univMat.tolerableMisstatement, 189000);
  assert.equal(univMat.materialityConclusion, 'Qualitative Materiality Triggered');
  assert.equal(univMat.reviewerApprovalRequired, true);

  // Opinion Engine: Unmodified, Qualified, Adverse, Disclaimer (KAM suppressed on Disclaimer per ISA 705.29)
  const unmodified = evaluateUniversalAuditOpinion({
    entityName: 'Global Corp',
    reportingPeriodEnd: '2025-12-31',
    accountingFramework: 'US_GAAP',
    auditingFramework: 'PCAOB',
    isListedOrPie: true,
    overallMateriality: 500000,
    unadjustedMisstatementAmount: 25000,
    misstatementIsMaterial: false,
    misstatementIsPervasive: false,
    scopeLimitationMaterial: false,
    scopeLimitationPervasive: false,
    goingConcernMaterialUncertainty: false,
    goingConcernDisclosedAdequately: true,
    keyAuditMatters: ['Revenue recognition under ASC 606'],
    basisPoints: [],
    currency: 'USD',
  });
  assert.equal(unmodified.opinionType, 'Unmodified Opinion');
  assert.equal(unmodified.kamSectionLabel, 'Critical Audit Matters (CAM)');
  assert.equal(unmodified.kamItems.length, 1);

  const adverse = evaluateUniversalAuditOpinion({
    ...unmodified,
    entityName: 'Global Corp',
    reportingPeriodEnd: '2025-12-31',
    accountingFramework: 'IFRS_IASB',
    auditingFramework: 'ISA_IAASB',
    isListedOrPie: true,
    overallMateriality: 270000,
    unadjustedMisstatementAmount: 3014175,
    misstatementIsMaterial: true,
    misstatementIsPervasive: true,
    scopeLimitationMaterial: false,
    scopeLimitationPervasive: false,
    goingConcernMaterialUncertainty: true,
    goingConcernDisclosedAdequately: true,
    keyAuditMatters: ['Debt covenant breaches'],
    basisPoints: ['Unadjusted misstatements exceed overall materiality by 11.16x.'],
    currency: 'USD',
  });
  assert.equal(adverse.opinionType, 'Adverse Opinion');
  assert.equal(adverse.standardCitation, 'ISA 705.08');
  assert.equal(adverse.goingConcernSectionRequired, true);

  const disclaimer = evaluateUniversalAuditOpinion({
    entityName: 'Global Corp',
    reportingPeriodEnd: '2025-12-31',
    accountingFramework: 'IFRS_IASB',
    auditingFramework: 'ISA_IAASB',
    isListedOrPie: true,
    overallMateriality: 270000,
    unadjustedMisstatementAmount: 0,
    misstatementIsMaterial: false,
    misstatementIsPervasive: false,
    scopeLimitationMaterial: true,
    scopeLimitationPervasive: true,
    goingConcernMaterialUncertainty: false,
    goingConcernDisclosedAdequately: true,
    keyAuditMatters: ['Should be suppressed on disclaimer'],
    basisPoints: ['Management denied access to accounting records.'],
    currency: 'USD',
  });
  assert.equal(disclaimer.opinionType, 'Disclaimer of Opinion');
  assert.equal(disclaimer.kamItems.length, 0);
});
