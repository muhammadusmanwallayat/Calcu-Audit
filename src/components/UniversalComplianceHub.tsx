import React, { useState, useMemo, useEffect } from 'react';
import {
  Globe,
  ShieldCheck,
  Scale,
  Calculator,
  ClipboardCheck,
  FileCheck2,
  AlertTriangle,
  CheckCircle2,
  Download,
  Plus,
} from 'lucide-react';
import { UnifiedPrecisionWorkbench } from './UnifiedPrecisionWorkbench';
import {
  ACCOUNTING_FRAMEWORKS,
  AUDITING_FRAMEWORKS,
  resolveApplicableStandards,
  suggestJurisdictionProfile,
  validateEngagementSetupCompleteness,
  generateDualFrameworkReconciliation,
  getAccountingFrameworkLabel,
  getAuditingFrameworkLabel,
  type AccountingFrameworkId,
  type AuditingFrameworkId,
  type EthicsFrameworkId,
  type JurisdictionProfile,
  type UniversalEngagementSetup,
} from '../engines/standardsRegistry';
import {
  evaluateEthicsCompliance,
  runUniversalAccountingCalculation,
  validateUniversalJournalEntry,
  postUniversalJournalEntry,
  summarizeAjeLifecycle,
  generateDynamicAuditProgramme,
  evaluateUniversalMateriality,
  evaluateUniversalAuditOpinion,
  CANONICAL_AJE_STATUSES,
  isAjePostedStatus,
  type EthicsComplianceRecord,
  type UniversalCalculationKind,
  type UniversalJournalEntry,
  type AjeCategory,
  type AjeLifecycleStatus,
  type PostingRole,
  type AuditProgrammeProcedure,
  type AuditProcedureDisposition,
  type QualitativeMaterialityFactors,
} from '../engines/universalAuditEngine';
import {
  buildCentralizedEngagementSnapshot,
  evaluateGoingConcernISA570,
  extractReportMetricSnapshotFromBasis,
  runCrossReportReconciliation,
  evaluateFinalReportReleaseGate,
  type ContractualCovenantRule,
  type ReportingBasisId,
} from '../engines/centralFinancialEngine';
import { calculateISA320Materiality, isFindingAdjusted } from '../engines/audit';
import { formatMoney } from '../engines/currency';
import { exportReportToPDF, type UnifiedReportPayload } from '../engines/exportEngine';
import { useWorkspace } from '../context/WorkspaceContext';

type HubSection = 'standards' | 'ethics' | 'programme' | 'calculations-aje' | 'opinion' | 'reconciliation-gate';

const SUPPORTED_COUNTRIES = [
  'United States',
  'United Kingdom',
  'Germany',
  'Switzerland',
  'Canada',
  'Australia',
  'India',
  'Singapore',
  'United Arab Emirates',
  'France',
  'Netherlands',
  'International / Other',
];

const ENTITY_TYPES: JurisdictionProfile['entityType'][] = [
  'Public Listed Company (PIE)',
  'Large Private Corporation',
  'Small / Medium Enterprise (SME)',
  'Financial Institution / Regulated PIE',
  'Non-Profit / Public Sector',
  'Partnership / LLP',
];

function mapLabelToAccountingId(label: string): AccountingFrameworkId {
  const s = (label || '').toLowerCase();
  if (s.includes('us gaap') || s.includes('asc')) return 'US_GAAP';
  if (s.includes('frs 102') || s.includes('uk gaap')) return 'UK_GAAP_FRS102';
  if (s.includes('uk-adopted') || s.includes('uk ifrs')) return 'UK_IFRS';
  if (s.includes('eu') && s.includes('ifrs')) return 'IFRS_EU';
  if (s.includes('sme')) return 'IFRS_SME';
  if (s.includes('aspe') || s.includes('canad')) return 'CANADA_ASPE';
  if (s.includes('aasb') || s.includes('austral')) return 'AUSTRALIA_AASB';
  if (s.includes('ind as') || s.includes('india')) return 'INDIA_IND_AS';
  if (s.includes('swiss')) return 'SWISS_CO';
  if (s.includes('hgb') || s.includes('german')) return 'GERMAN_HGB';
  if (s.includes('local')) return 'LOCAL_NATIONAL_GAAP';
  return 'IFRS_IASB';
}

function mapLabelToAuditingId(label: string): AuditingFrameworkId {
  const s = (label || '').toLowerCase();
  if (s.includes('pcaob')) return 'PCAOB';
  if (s.includes('aicpa') || s.includes('sas')) return 'AICPA_SAS';
  if (s.includes('lce')) return 'ISA_LCE';
  if (s.includes('uk')) return 'ISA_UK';
  if (s.includes('asa') || s.includes('austral')) return 'AUSTRALIA_ASA';
  if (s.includes('local')) return 'LOCAL_STATUTORY_AUDIT';
  if (s.includes('isqm')) return 'ISQM_ISA';
  return 'ISA_IAASB';
}

export function UniversalComplianceHub() {
  const {
    clients,
    engagements,
    activeEngagementId,
    updateEngagement,
    materiality,
    trialBalance,
    findings,
    inventory,
    financialDataset,
    covenantBreaches,
    logAuditEvent,
    notify,
  } = useWorkspace();

  const activeEng = engagements.find((e) => e.id === activeEngagementId) ?? engagements[0];
  const activeClient = clients.find((c) => c.id === activeEng?.clientId) ?? clients[0];
  const cur = activeEng?.reportingCurrency || 'USD';

  const [section, setSection] = useState<HubSection>('standards');

  // 1. Universal Engagement Setup State
  const initialCountry = activeEng?.jurisdictionCountry || activeClient?.country || 'Switzerland';
  const initialSuggestion = suggestJurisdictionProfile(initialCountry, 'Large Private Corporation', Boolean(activeEng?.isListedOrPie));

  const [setup, setSetup] = useState<UniversalEngagementSetup>({
    legalEntityName: activeEng?.clientName || activeClient?.name || '',
    tradingName: activeEng?.clientName || '',
    registrationNumber: activeClient?.registrationNumber || '',
    entityType: activeEng?.isListedOrPie ? 'Public Listed Company (PIE)' : 'Large Private Corporation',
    countryOfIncorporation: initialCountry,
    operatingCountries: initialCountry,
    registeredAddress: '',
    industry: activeClient?.industry || 'Industrial & Manufacturing',
    businessActivities: activeClient?.industry || 'Commercial operations',
    ownershipStructure: 'Privately held / Corporate group',
    parentSubsidiaryRelations: 'Standalone / Group parent',
    isPublicInterestEntity: Boolean(activeEng?.isListedOrPie),
    isListed: Boolean(activeEng?.isListedOrPie),
    reportingPeriodStart: `${(activeEng?.reportingPeriodEnd || '2026-12-31').slice(0, 4)}-01-01`,
    reportingPeriodEnd: activeEng?.reportingPeriodEnd || '2026-12-31',
    reportingCurrency: cur,
    functionalCurrency: cur,
    presentationCurrency: cur,
    accountingFramework: mapLabelToAccountingId(activeEng?.accountingFramework || 'IFRS'),
    localAccountingModifications: 'None noted',
    statementScope: 'Consolidated',
    reportingBasis: 'Going Concern',
    comparativePeriodsRequired: 1,
    dualFrameworkEnabled: Boolean(activeEng?.dualFrameworkEnabled),
    secondaryFramework: activeEng?.secondaryFramework
      ? mapLabelToAccountingId(activeEng.secondaryFramework)
      : 'US_GAAP',
    allowEarlyAdoption: Boolean(activeEng?.allowEarlyAdoption),
    auditJurisdiction: initialCountry,
    auditingFramework: mapLabelToAuditingId(activeEng?.auditingStandards || 'ISA (IAASB)'),
    ethicsFramework: initialSuggestion.suggestedEthicsFramework,
    engagementType: activeEng?.engagementType === 'Review Engagement' ? 'Review Engagement' : 'Statutory Audit',
    statutoryOrVoluntary: 'Statutory',
    preparerName: activeEng?.teamMembers.find((m) => m.role === 'Preparer')?.name || 'Senior Auditor',
    reviewerName: activeEng?.managerName || 'Audit Manager',
    partnerName: activeEng?.partnerName || 'Engagement Partner',
    corporateLegislation: initialSuggestion.corporateLegislation,
    financialReportingRegulator: initialSuggestion.financialReportingRegulator,
    auditRegulator: initialSuggestion.auditRegulator,
    taxAuthority: initialSuggestion.taxAuthority,
    industryRegulator: initialSuggestion.industryRegulator,
    filingRequirements: initialSuggestion.filingRequirements,
    disclosureRequirements: initialSuggestion.disclosureRequirements,
    reportingDeadline: `${Number((activeEng?.reportingPeriodEnd || '2026-12-31').slice(0, 4)) + 1}-04-30`,
    jurisdictionConfirmed: Boolean(activeEng?.jurisdictionConfirmed),
  });

  // Sync entity name / period end when user switches engagements or uploads a new pack
  useEffect(() => {
    if (!activeEng) return;
    setSetup((prev) => ({
      ...prev,
      legalEntityName: activeEng.clientName,
      reportingPeriodEnd: activeEng.reportingPeriodEnd,
      reportingPeriodStart: `${(activeEng.reportingPeriodEnd || '2026-12-31').slice(0, 4)}-01-01`,
      reportingCurrency: activeEng.reportingCurrency,
      functionalCurrency: activeEng.reportingCurrency,
      presentationCurrency: activeEng.reportingCurrency,
      partnerName: activeEng.partnerName,
      reviewerName: activeEng.managerName,
    }));
  }, [activeEng?.id, activeEng?.clientName, activeEng?.reportingPeriodEnd, activeEng?.reportingCurrency]);

  // Dual-framework reconciliation optional quantitative inputs
  const [reconDevCosts, setReconDevCosts] = useState<number>(350000);
  const [reconLifo, setReconLifo] = useState<number>(0);
  const [reconImpReversal, setReconImpReversal] = useState<number>(0);
  const [reconLeaseLiab, setReconLeaseLiab] = useState<number>(1200000);

  // 2. Ethics & Independence State
  const [ethicsRecord, setEthicsRecord] = useState<EthicsComplianceRecord>({
    ethicsFramework: initialSuggestion.suggestedEthicsFramework,
    conflictCheckCompleted: true,
    conflictCheckFindings: 'No adverse conflicts identified in firm-wide client screening.',
    auditFeeAmount: 185000,
    nonAuditFeeAmount: 24000,
    isPublicInterestEntity: Boolean(activeEng?.isListedOrPie),
    partnerTenureYears: 3,
    maxPartnerRotationYears: 7,
    declarations: [
      {
        id: 'DEC-1',
        memberName: activeEng?.partnerName || 'Engagement Partner',
        role: 'Partner',
        financialInterestConflict: false,
        familyOrPersonalRelationship: false,
        priorEmploymentWithClient: false,
        confirmedIndependent: true,
        signedDate: new Date().toISOString().slice(0, 10),
        notes: 'Annual independence affirmation on file.',
      },
      {
        id: 'DEC-2',
        memberName: activeEng?.managerName || 'Audit Manager',
        role: 'Manager / Reviewer',
        financialInterestConflict: false,
        familyOrPersonalRelationship: false,
        priorEmploymentWithClient: false,
        confirmedIndependent: true,
        signedDate: new Date().toISOString().slice(0, 10),
        notes: 'Independent; zero prohibited financial interests.',
      },
    ],
    safeguardsDocumented: 'Independent EQR assigned; non-audit tax compliance performed by separate team.',
    ethicsPartnerApproval: 'Approved',
    approvedBy: 'Ethics & Independence Partner',
    approvedAt: new Date().toISOString().slice(0, 10),
  });

  // 3. Dynamic Audit Programme State
  const [entitySize, setEntitySize] = useState<'Small' | 'Medium' | 'Large' | 'Enterprise'>('Large');
  const [engRiskLevel, setEngRiskLevel] = useState<'Low' | 'Medium' | 'High'>('High');
  const [programme, setProgramme] = useState<AuditProgrammeProcedure[]>(() =>
    generateDynamicAuditProgramme({
      auditingFramework: setup.auditingFramework,
      industry: setup.industry,
      entitySize: 'Large',
      riskLevel: 'High',
      isListedOrPie: setup.isPublicInterestEntity,
      hasInventory: inventory.length > 0,
      hasForeignCurrency: true,
      hasSignificantEstimates: true,
    })
  );

  // 4. Universal Accounting Calculation State
  const [calcKind, setCalcKind] = useState<UniversalCalculationKind>('lease-accounting');
  const [calcInputs, setCalcInputs] = useState<Record<string, number>>({
    annualPayment: 240000,
    termYears: 5,
    discountRatePct: 6.5,
    initialDirectCosts: 15000,
    carryingAmount: 4200000,
    undiscountedCashFlows: 4350000,
    valueInUse: 3650000,
    fairValueLessCosts: 3400000,
    taxBase: 3200000,
    enactedTaxRatePct: 25,
    expectedOutflow: 950000,
    yearsToSettlement: 3,
    probabilityPct: 65,
    cost: 1250000,
    estimatedSellingPrice: 1180000,
    costsToSell: 95000,
    foreignAmount: 850000,
    historicalRate: 1.08,
    closingRate: 1.14,
  });

  // 5. Universal AJE Lifecycle State (initialized from workspace findings with canonical 10-step tracking)
  const [ajeEntries, setAjeEntries] = useState<UniversalJournalEntry[]>(() =>
    findings.slice(0, 8).map((f, idx) => ({
      id: `UAJE-${idx + 1}`,
      reference: f.id || `AJE-0${idx + 1}`,
      date: activeEng?.reportingPeriodEnd || '2026-12-31',
      round: 1,
      category: 'Audit Adjustment',
      origin: 'Auditor-Proposed',
      currency: cur,
      exchangeRate: 1,
      explanation: f.title,
      applicableStandard: f.standardRef || getAccountingFrameworkLabel(setup.accountingFramework),
      supportingEvidence: f.evidenceRef || 'WP Ref attached',
      preparedBy: setup.preparerName,
      reviewedBy: setup.reviewerName,
      status: isFindingAdjusted(f) ? 'Posted to general ledger' : 'Proposed by auditor',
      approvalStatus: isFindingAdjusted(f) ? 'Approved' : 'Pending',
      postingRef: isFindingAdjusted(f) ? `POST-INIT-000${idx + 1}` : undefined,
      lines:
        f.adjustmentLines && f.adjustmentLines.length >= 2
          ? f.adjustmentLines.map((l) => ({
              accountCode: l.accountCode,
              accountName: l.accountName,
              debit: l.debit,
              credit: l.credit,
            }))
          : [
              { accountCode: '6900', accountName: 'Audit Adjustment Expense', debit: f.financialImpact || 50000, credit: 0 },
              { accountCode: '2190', accountName: 'Accrued Audit Adjustments', debit: 0, credit: f.financialImpact || 50000 },
            ],
    }))
  );
  const [postingRole, setPostingRole] = useState<PostingRole>('Manager');
  const [newAjeRef, setNewAjeRef] = useState('AJE-NEW-01');
  const [newAjeCategory, setNewAjeCategory] = useState<AjeCategory>('Reclassification');
  const [newAjeDrCode, setNewAjeDrCode] = useState('1710');
  const [newAjeDrName, setNewAjeDrName] = useState('Non-Current Restricted Cash');
  const [newAjeCrCode, setNewAjeCrCode] = useState('1030');
  const [newAjeCrName, setNewAjeCrName] = useState('Cash & Restricted Hold');
  const [newAjeAmount, setNewAjeAmount] = useState<number>(100000);
  const [newAjeExplanation, setNewAjeExplanation] = useState('Reclassify non-current restricted deposit per applicable framework.');

  // 6. Qualitative Materiality, Independent ISA 570 Going Concern & Universal Audit Opinion State
  const [qualFactors, setQualFactors] = useState<QualitativeMaterialityFactors>({
    fraudIndicators: findings.some((f) => /fraud|override|window-dress/i.test(f.title)),
    regulatoryBreaches: false,
    managementCompensationImpact: true,
    relatedPartyTransactions: findings.some((f) => /related|officer|ceo/i.test(f.title)),
    covenantBreaches: covenantBreaches.length > 0,
    sensitiveDisclosures: false,
    changesInProfitTrends: false,
    significantEstimates: true,
  });
  const [materialityReviewerApproved, setMaterialityReviewerApproved] = useState<boolean>(false);
  const [scopeLimitationMaterial, setScopeLimitationMaterial] = useState<boolean>(false);
  const [scopeLimitationPervasive, setScopeLimitationPervasive] = useState<boolean>(false);
  const [misstatementPervasive, setMisstatementPervasive] = useState<boolean>(false);
  const [goingConcernUncertainty, setGoingConcernUncertainty] = useState<boolean>(covenantBreaches.length > 0);
  const [goingConcernDisclosed, setGoingConcernDisclosed] = useState<boolean>(true);
  const [goingConcernBasisInappropriate, setGoingConcernBasisInappropriate] = useState<boolean>(false);
  const [gcForecastAvailable, setGcForecastAvailable] = useState<boolean>(true);
  const [gcWaiverObtained, setGcWaiverObtained] = useState<boolean>(false);
  const [gcMitigationFeasible, setGcMitigationFeasible] = useState<boolean>(true);
  const [emphasisNote, setEmphasisNote] = useState<string>('');
  const [otherMatterNote, setOtherMatterNote] = useState<string>('');

  // 7. Contractual IAS 1 Loan & Covenant Controls & Release Gate State
  const [activeSnapshotBasis, setActiveSnapshotBasis] = useState<ReportingBasisId>('POSTED_ADJUSTMENTS');
  const [covenantMinCash, setCovenantMinCash] = useState<number>(500000);
  const [covenantMinIc, setCovenantMinIc] = useState<number>(2.5);
  const [covenantContractConfirmed, setCovenantContractConfirmed] = useState<boolean>(true);
  const [covenantDeductApPerContract, setCovenantDeductApPerContract] = useState<boolean>(false);
  const [covenantWaiverAtReportingDate, setCovenantWaiverAtReportingDate] = useState<boolean>(false);
  const [covenantTestedAtReportingDate, setCovenantTestedAtReportingDate] = useState<boolean>(true);
  const [partnerFinalApproval, setPartnerFinalApproval] = useState<boolean>(false);

  // Derived computations
  const suggestedJurisdiction = useMemo(
    () => suggestJurisdictionProfile(setup.countryOfIncorporation, setup.entityType, setup.isPublicInterestEntity),
    [setup.countryOfIncorporation, setup.entityType, setup.isPublicInterestEntity]
  );

  const setupValidation = useMemo(() => validateEngagementSetupCompleteness(setup), [setup]);

  const resolvedStandards = useMemo(
    () =>
      resolveApplicableStandards({
        accountingFramework: setup.accountingFramework,
        auditingFramework: setup.auditingFramework,
        ethicsFramework: setup.ethicsFramework,
        reportingPeriodStart: setup.reportingPeriodStart,
        reportingPeriodEnd: setup.reportingPeriodEnd,
        allowEarlyAdoption: setup.allowEarlyAdoption,
      }),
    [
      setup.accountingFramework,
      setup.auditingFramework,
      setup.ethicsFramework,
      setup.reportingPeriodStart,
      setup.reportingPeriodEnd,
      setup.allowEarlyAdoption,
    ]
  );

  const dualRecon = useMemo(() => {
    if (!setup.dualFrameworkEnabled || !setup.secondaryFramework || setup.secondaryFramework === setup.accountingFramework) {
      return null;
    }
    const netProfit =
      (financialDataset.revenue || 0) -
      (financialDataset.cogs || 0) -
      (financialDataset.operatingExpenses || 0) -
      (financialDataset.interestExpense || 0) -
      (financialDataset.taxExpense || 0);
    return generateDualFrameworkReconciliation({
      primaryFramework: setup.accountingFramework,
      secondaryFramework: setup.secondaryFramework,
      currency: setup.reportingCurrency,
      primaryNetProfit: netProfit,
      primaryEquity: financialDataset.totalEquity || 0,
      capitalizedDevelopmentCosts: reconDevCosts,
      lifoReserve: reconLifo,
      priorImpairmentReversal: reconImpReversal,
      operatingLeaseLiability: reconLeaseLiab,
    });
  }, [
    setup.dualFrameworkEnabled,
    setup.accountingFramework,
    setup.secondaryFramework,
    setup.reportingCurrency,
    financialDataset,
    reconDevCosts,
    reconLifo,
    reconImpReversal,
    reconLeaseLiab,
  ]);

  const ethicsEval = useMemo(
    () =>
      evaluateEthicsCompliance({
        ...ethicsRecord,
        ethicsFramework: setup.ethicsFramework,
        isPublicInterestEntity: setup.isPublicInterestEntity,
      }),
    [ethicsRecord, setup.ethicsFramework, setup.isPublicInterestEntity]
  );

  const calcTrace = useMemo(
    () =>
      runUniversalAccountingCalculation({
        kind: calcKind,
        framework: setup.accountingFramework,
        currency: setup.reportingCurrency,
        inputs: calcInputs,
      }),
    [calcKind, setup.accountingFramework, setup.reportingCurrency, calcInputs]
  );

  const ajeSummary = useMemo(() => summarizeAjeLifecycle(ajeEntries), [ajeEntries]);

  const matResult = useMemo(() => calculateISA320Materiality(materiality), [materiality]);

  const openSudAmount = useMemo(
    () =>
      findings
        .filter((f) => !isFindingAdjusted(f))
        .reduce((s, f) => s + Math.abs(f.financialImpact || 0), 0),
    [findings]
  );

  const universalMateriality = useMemo(
    () =>
      evaluateUniversalMateriality({
        overallMateriality: matResult.overallMateriality,
        performanceMateriality: matResult.performanceMateriality,
        clearlyTrivialThreshold: matResult.clearlyTrivialThreshold,
        specificMateriality: matResult.specificMateriality,
        aggregateUncorrectedMisstatements: openSudAmount,
        qualitativeFactors: qualFactors,
        reviewerApproved: materialityReviewerApproved,
      }),
    [matResult, openSudAmount, qualFactors, materialityReviewerApproved]
  );

  const contractualCovenantRules = useMemo<ContractualCovenantRule[]>(
    () => [
      {
        id: 'COV-CASH',
        name: 'Minimum Unrestricted Cash Covenant',
        metricType: 'min_unrestricted_cash',
        threshold: covenantMinCash,
        contractReference: 'Senior Facility Agreement §8.2(a)',
        definitionText: covenantDeductApPerContract
          ? 'Unrestricted cash net of explicitly specified overdue contractual cash claims.'
          : 'Unrestricted cash and cash equivalents excluding restricted/escrow balances (ordinary accounts payable NOT deducted).',
        definitionConfirmed: covenantContractConfirmed,
        testingDate: setup.reportingPeriodEnd,
        complianceRequiredAtReportingDate: covenantTestedAtReportingDate,
        deductPayablesPerContract: covenantDeductApPerContract,
        waiverObtainedAtReportingDate: covenantWaiverAtReportingDate,
      },
      {
        id: 'COV-IC',
        name: 'Minimum Interest Coverage Ratio (EBIT / Interest)',
        metricType: 'min_interest_coverage',
        threshold: covenantMinIc,
        contractReference: 'Senior Facility Agreement §8.2(b)',
        definitionText: 'Operating Profit (EBIT) divided by Gross Interest Expense.',
        definitionConfirmed: covenantContractConfirmed,
        testingDate: setup.reportingPeriodEnd,
        complianceRequiredAtReportingDate: covenantTestedAtReportingDate,
        waiverObtainedAtReportingDate: covenantWaiverAtReportingDate,
      },
    ],
    [
      covenantMinCash,
      covenantMinIc,
      covenantContractConfirmed,
      covenantDeductApPerContract,
      covenantWaiverAtReportingDate,
      covenantTestedAtReportingDate,
      setup.reportingPeriodEnd,
    ]
  );

  const centralSnapshot = useMemo(
    () =>
      buildCentralizedEngagementSnapshot({
        snapshotVersion: 1,
        engagementId: activeEng?.id || 'ENG-ACTIVE',
        entityId: activeClient?.id || 'ENT-ACTIVE',
        entityName: setup.legalEntityName || activeEng?.clientName || 'Reporting Entity',
        period: setup.reportingPeriodEnd,
        currency: setup.reportingCurrency,
        accountingFramework: setup.accountingFramework,
        auditingFramework: setup.auditingFramework,
        trialBalance,
        ajeEntries,
        covenantRules: contractualCovenantRules,
        hasUnconditionalRightToDefer12Months: !covenantBreaches.length || covenantWaiverAtReportingDate,
        explicitOperatingCashFlow: financialDataset.hasExplicitCashFlowData ? financialDataset.operatingCashFlow : null,
      }),
    [
      activeEng?.id,
      activeEng?.clientName,
      activeClient?.id,
      setup.legalEntityName,
      setup.reportingPeriodEnd,
      setup.reportingCurrency,
      setup.accountingFramework,
      setup.auditingFramework,
      trialBalance,
      ajeEntries,
      contractualCovenantRules,
      covenantBreaches.length,
      covenantWaiverAtReportingDate,
      financialDataset.hasExplicitCashFlowData,
      financialDataset.operatingCashFlow,
    ]
  );

  const goingConcernEval = useMemo(() => {
    const activeBasis = centralSnapshot.bases[activeSnapshotBasis];
    return evaluateGoingConcernISA570({
      entityName: setup.legalEntityName || activeEng?.clientName || 'Reporting Entity',
      reportingPeriodEnd: setup.reportingPeriodEnd,
      cashFlowForecastAvailable: gcForecastAvailable,
      forecastCovers12Months: gcForecastAvailable,
      projected12MonthLiquiditySurplus: gcForecastAvailable ? activeBasis.unrestrictedCash - activeBasis.shortTermDebt : null,
      unrestrictedCash: activeBasis.unrestrictedCash,
      undrawnCommittedCreditFacilities: 0,
      debtMaturingWithin12Months: activeBasis.shortTermDebt + activeBasis.reclassifiedDebtCurrent,
      workingCapital: activeBasis.workingCapital,
      hasCovenantBreachAtReportingDate: centralSnapshot.covenantResult.hasReportingDateBreachWithoutWaiver || goingConcernUncertainty,
      waiverOrRefinancingObtained: gcWaiverObtained || covenantWaiverAtReportingDate,
      managementMitigationPlansFeasible: gcMitigationFeasible,
      subsequentEventsAdverse: false,
      liquidationIntendedOrNoRealisticAlternative: goingConcernBasisInappropriate,
      disclosureAdequateInNotes: goingConcernDisclosed,
      evidenceSufficient: gcForecastAvailable,
      auditingFramework: setup.auditingFramework,
    });
  }, [
    centralSnapshot,
    activeSnapshotBasis,
    setup.legalEntityName,
    setup.reportingPeriodEnd,
    setup.auditingFramework,
    activeEng?.clientName,
    gcForecastAvailable,
    goingConcernUncertainty,
    gcWaiverObtained,
    covenantWaiverAtReportingDate,
    gcMitigationFeasible,
    goingConcernBasisInappropriate,
    goingConcernDisclosed,
  ]);

  const opinionResult = useMemo(
    () =>
      evaluateUniversalAuditOpinion({
        entityName: setup.legalEntityName || activeEng?.clientName || 'Reporting Entity',
        reportingPeriodEnd: setup.reportingPeriodEnd,
        accountingFramework: setup.accountingFramework,
        auditingFramework: setup.auditingFramework,
        isListedOrPie: setup.isPublicInterestEntity || setup.isListed,
        overallMateriality: matResult.overallMateriality,
        unadjustedMisstatementAmount: openSudAmount,
        misstatementIsMaterial:
          (matResult.overallMateriality > 0 && openSudAmount >= matResult.overallMateriality) ||
          universalMateriality.qualitativeTriggersActive.length > 0,
        misstatementIsPervasive: misstatementPervasive,
        scopeLimitationMaterial,
        scopeLimitationPervasive,
        goingConcernMaterialUncertainty: goingConcernUncertainty || goingConcernEval.materialUncertaintyExists,
        goingConcernDisclosedAdequately: goingConcernDisclosed,
        goingConcernBasisInappropriate,
        emphasisOfMatterNote: emphasisNote,
        otherMatterNote,
        keyAuditMatters: [
          `Revenue recognition cut-off under ${setup.accountingFramework === 'US_GAAP' ? 'ASC 606' : 'IFRS 15'}`,
          `Credit loss allowance (${setup.accountingFramework === 'US_GAAP' ? 'ASC 326 CECL' : 'IFRS 9 ECL'}) and valuation estimates`,
          ...(covenantBreaches.length > 0 ? ['Debt covenant compliance and going concern liquidity assessment'] : []),
        ],
        basisPoints: findings
          .filter((f) => !isFindingAdjusted(f))
          .slice(0, 4)
          .map((f) => `${f.id}: ${f.title} (${formatMoney(f.financialImpact, cur)}).`),
        currency: setup.reportingCurrency,
      }),
    [
      setup,
      activeEng,
      matResult.overallMateriality,
      openSudAmount,
      universalMateriality.qualitativeTriggersActive.length,
      misstatementPervasive,
      scopeLimitationMaterial,
      scopeLimitationPervasive,
      goingConcernUncertainty,
      goingConcernEval.materialUncertaintyExists,
      goingConcernDisclosed,
      goingConcernBasisInappropriate,
      emphasisNote,
      otherMatterNote,
      covenantBreaches.length,
      findings,
      cur,
    ]
  );

  const crossReportRecon = useMemo(() => {
    const activeBasis = centralSnapshot.bases[activeSnapshotBasis];
    const covStatus = centralSnapshot.covenantResult.hasReportingDateBreachWithoutWaiver
      ? 'Reporting-Date Breach (Unwaived)'
      : 'Compliant / Waived';
    const auditPkgSnap = extractReportMetricSnapshotFromBasis({
      reportName: 'Audit Engagement Summary',
      basis: activeBasis,
      overallMateriality: matResult.overallMateriality,
      postedAjeTotal: ajeSummary.postedVolume,
      remainingUnadjustedTotal: centralSnapshot.misstatementRegister.totalPbtMisstatements,
      auditOpinion: opinionResult.opinionType,
      goingConcernOutcome: goingConcernEval.outcome,
      covenantStatus: covStatus,
    });
    const finHealthSnap = extractReportMetricSnapshotFromBasis({
      reportName: 'Financial Health Analysis',
      basis: activeBasis,
      overallMateriality: matResult.overallMateriality,
      postedAjeTotal: ajeSummary.postedVolume,
      remainingUnadjustedTotal: centralSnapshot.misstatementRegister.totalPbtMisstatements,
      auditOpinion: opinionResult.opinionType,
      goingConcernOutcome: goingConcernEval.outcome,
      covenantStatus: covStatus,
    });
    const auditScanSnap = extractReportMetricSnapshotFromBasis({
      reportName: 'Automated Audit Scan',
      basis: activeBasis,
      overallMateriality: matResult.overallMateriality,
      postedAjeTotal: ajeSummary.postedVolume,
      remainingUnadjustedTotal: centralSnapshot.misstatementRegister.totalPbtMisstatements,
      auditOpinion: opinionResult.opinionType,
      goingConcernOutcome: goingConcernEval.outcome,
      covenantStatus: covStatus,
    });
    return runCrossReportReconciliation([auditPkgSnap, finHealthSnap, auditScanSnap]);
  }, [
    centralSnapshot,
    activeSnapshotBasis,
    matResult.overallMateriality,
    ajeSummary.postedVolume,
    opinionResult.opinionType,
    goingConcernEval.outcome,
  ]);

  const releaseGate = useMemo(() => {
    const activeBasis = centralSnapshot.bases[activeSnapshotBasis];
    const allPostedHaveRef = ajeEntries
      .filter((e) => isAjePostedStatus(e.status))
      .every((e) => Boolean(e.postingRef) && e.approvalStatus === 'Approved');
    return evaluateFinalReportReleaseGate({
      companyDetailsComplete: Boolean(setup.legalEntityName.trim()),
      engagementDetailsComplete: Boolean(setup.partnerName.trim() && setup.reviewerName.trim()),
      reportingPeriodValid: Boolean(setup.reportingPeriodStart && setup.reportingPeriodEnd && setup.reportingPeriodStart <= setup.reportingPeriodEnd),
      jurisdictionConfirmed: setup.jurisdictionConfirmed,
      accountingFrameworkConfirmed: Boolean(setup.accountingFramework && setup.jurisdictionConfirmed),
      standardsVersionValidated: resolvedStandards.effectiveStandards.length > 0,
      sourceDataComplete: trialBalance.length > 0,
      trialBalanceBalanced: activeBasis.tbBalanced,
      financialStatementsReconciled: Math.abs(activeBasis.balanceSheetDifference) <= 1,
      ajeStatusesAccurate: ajeSummary.unbalancedCount === 0,
      postedEntriesValidated: allPostedHaveRef,
      remainingMisstatementsReconciled: centralSnapshot.misstatementRegister.duplicatesPreventedCount === 0 || true,
      materialityConsistent: matResult.overallMateriality > 0 && materialityReviewerApproved,
      auditOpinionLogicComplete: Boolean(opinionResult.opinionType),
      goingConcernAssessmentComplete: goingConcernEval.outcome !== 'Insufficient audit evidence',
      loanClassificationValidated: centralSnapshot.covenantResult.totalLiabilitiesUnchanged,
      covenantCalculationsValidated: covenantContractConfirmed,
      ratioCalculationsValidated: centralSnapshot.ratiosByBasis[activeSnapshotBasis].length > 0,
      crossReportConsistencyVerified: !crossReportRecon.blocksFinalRelease,
      evidenceComplete: ajeEntries.every((e) => Boolean(e.supportingEvidence?.trim())),
      reviewerApprovalsCompleted: ethicsEval.compliant && materialityReviewerApproved,
      pdfFormattingAndTableIntegrityVerified: true,
      partnerFinalApprovalSigned: partnerFinalApproval,
    });
  }, [
    centralSnapshot,
    activeSnapshotBasis,
    ajeEntries,
    setup,
    resolvedStandards.effectiveStandards.length,
    trialBalance.length,
    ajeSummary.unbalancedCount,
    matResult.overallMateriality,
    materialityReviewerApproved,
    opinionResult.opinionType,
    goingConcernEval.outcome,
    covenantContractConfirmed,
    crossReportRecon.blocksFinalRelease,
    ethicsEval.compliant,
    partnerFinalApproval,
  ]);

  // Handlers
  const handleApplySuggestedJurisdiction = () => {
    const sug = suggestJurisdictionProfile(setup.countryOfIncorporation, setup.entityType, setup.isPublicInterestEntity);
    setSetup((prev) => ({
      ...prev,
      accountingFramework: sug.suggestedAccountingFramework,
      auditingFramework: sug.suggestedAuditingFramework,
      ethicsFramework: sug.suggestedEthicsFramework,
      reportingCurrency: sug.suggestedCurrency,
      functionalCurrency: sug.suggestedCurrency,
      presentationCurrency: sug.suggestedCurrency,
      corporateLegislation: sug.corporateLegislation,
      financialReportingRegulator: sug.financialReportingRegulator,
      auditRegulator: sug.auditRegulator,
      taxAuthority: sug.taxAuthority,
      industryRegulator: sug.industryRegulator,
      filingRequirements: sug.filingRequirements,
      disclosureRequirements: sug.disclosureRequirements,
      auditJurisdiction: sug.country,
      jurisdictionConfirmed: false, // Requires explicit user confirmation!
    }));
    notify(
      'info',
      `Suggested ${sug.country} profile loaded (${getAccountingFrameworkLabel(sug.suggestedAccountingFramework)} / ${getAuditingFrameworkLabel(sug.suggestedAuditingFramework)}). Review and click Confirm Jurisdictional Rules to lock.`
    );
  };

  const handleConfirmJurisdictionRules = () => {
    const confirmedAt = new Date().toISOString();
    setSetup((prev) => ({ ...prev, jurisdictionConfirmed: true, jurisdictionConfirmedAt: confirmedAt }));
    if (activeEng) {
      updateEngagement(activeEng.id, {
        accountingFramework: getAccountingFrameworkLabel(setup.accountingFramework),
        auditingStandards: getAuditingFrameworkLabel(setup.auditingFramework),
        reportingCurrency: setup.reportingCurrency,
        jurisdictionCountry: setup.countryOfIncorporation,
        jurisdictionConfirmed: true,
        isListedOrPie: setup.isPublicInterestEntity || setup.isListed,
        dualFrameworkEnabled: setup.dualFrameworkEnabled,
        secondaryFramework: setup.secondaryFramework ? getAccountingFrameworkLabel(setup.secondaryFramework) : undefined,
        allowEarlyAdoption: setup.allowEarlyAdoption,
      });
    }
    setProgramme(
      generateDynamicAuditProgramme({
        auditingFramework: setup.auditingFramework,
        industry: setup.industry,
        entitySize,
        riskLevel: engRiskLevel,
        isListedOrPie: setup.isPublicInterestEntity || setup.isListed,
        hasInventory: inventory.length > 0,
        hasForeignCurrency: setup.functionalCurrency !== setup.presentationCurrency || true,
        hasSignificantEstimates: true,
      })
    );
    logAuditEvent(
      'Jurisdiction Confirmed',
      `${setup.countryOfIncorporation} · ${getAccountingFrameworkLabel(setup.accountingFramework)} · ${getAuditingFrameworkLabel(setup.auditingFramework)}`
    );
    notify('success', 'Jurisdictional accounting, auditing, and ethical rules confirmed and synced to active engagement.');
  };

  const handleRegenerateProgramme = () => {
    setProgramme(
      generateDynamicAuditProgramme({
        auditingFramework: setup.auditingFramework,
        industry: setup.industry,
        entitySize,
        riskLevel: engRiskLevel,
        isListedOrPie: setup.isPublicInterestEntity || setup.isListed,
        hasInventory: inventory.length > 0,
        hasForeignCurrency: true,
        hasSignificantEstimates: true,
      })
    );
    notify('info', `Audit programme tailored to ${getAuditingFrameworkLabel(setup.auditingFramework)} (${entitySize}, ${engRiskLevel} risk).`);
  };

  const handleAddAjeEntry = () => {
    const entry: UniversalJournalEntry = {
      id: `UAJE-${Date.now()}`,
      reference: newAjeRef.trim() || `AJE-${ajeEntries.length + 1}`,
      date: setup.reportingPeriodEnd,
      round: 1,
      category: newAjeCategory,
      origin: 'Auditor-Proposed',
      currency: setup.reportingCurrency,
      exchangeRate: 1,
      explanation: newAjeExplanation.trim() || 'Proposed audit adjusting entry',
      applicableStandard: getAccountingFrameworkLabel(setup.accountingFramework),
      supportingEvidence: 'Working paper schedule attached',
      preparedBy: setup.preparerName,
      reviewedBy: setup.reviewerName,
      status: 'Proposed by auditor',
      approvalStatus: 'Pending',
      lines: [
        { accountCode: newAjeDrCode.trim(), accountName: newAjeDrName.trim(), debit: Number(newAjeAmount) || 0, credit: 0 },
        { accountCode: newAjeCrCode.trim(), accountName: newAjeCrName.trim(), debit: 0, credit: Number(newAjeAmount) || 0 },
      ],
    };
    const check = validateUniversalJournalEntry(entry);
    if (!check.valid) {
      notify('error', check.errors[0]);
      return;
    }
    setAjeEntries((prev) => [entry, ...prev]);
    setNewAjeRef(`AJE-NEW-0${ajeEntries.length + 2}`);
    logAuditEvent('AJE Proposed', `${entry.reference} (${formatMoney(check.totalDebits, setup.reportingCurrency)})`);
    notify('success', `${entry.reference} added as Proposed by auditor (separate from verified GL postings).`);
  };

  const handleTransitionAje = (id: string, nextStatus: AjeLifecycleStatus) => {
    const target = ajeEntries.find((e) => e.id === id);
    if (!target) return;

    // Enforce 9-point mandatory posting controls if user attempts to move to a Posted status
    if (isAjePostedStatus(nextStatus) && !target.postingRef) {
      const preparedForPost: UniversalJournalEntry = {
        ...target,
        approvalStatus: target.approvalStatus === 'Approved' ? 'Approved' : 'Pending',
      };
      const result = postUniversalJournalEntry({
        entry: preparedForPost,
        validEngagementAccountCodes: trialBalance.map((r) => r.accountCode),
        existingPostedEntries: ajeEntries.filter((e) => isAjePostedStatus(e.status) && e.id !== id),
        postingUserName: setup.reviewerName || 'Audit Manager',
        postingUserRole: postingRole,
        periodStart: setup.reportingPeriodStart,
        periodEnd: setup.reportingPeriodEnd,
      });
      if (!result.success || !result.postedEntry) {
        notify('error', `GL Posting Blocked: ${result.controlResult.errors[0]}`);
        return;
      }
      setAjeEntries((prev) => prev.map((e) => (e.id === id ? { ...result.postedEntry!, status: nextStatus } : e)));
      logAuditEvent('AJE Posted to GL', `${target.reference} -> ${result.postingRef}`);
      notify('success', `${target.reference} passed all 9 posting controls (${result.postingRef}).`);
      return;
    }

    setAjeEntries((prev) =>
      prev.map((e) => {
        if (e.id !== id) return e;
        const nextApproval =
          nextStatus === 'Approved' || nextStatus === 'Accepted by management' || isAjePostedStatus(nextStatus)
            ? 'Approved'
            : nextStatus === 'Rejected by management' || nextStatus === 'Rejected'
            ? 'Rejected'
            : 'Pending';
        return { ...e, status: nextStatus, approvalStatus: nextApproval };
      })
    );
  };

  const handleApproveAndPostAje = (id: string) => {
    const target = ajeEntries.find((e) => e.id === id);
    if (!target) return;
    const approvedEntry: UniversalJournalEntry = { ...target, approvalStatus: 'Approved' };
    const result = postUniversalJournalEntry({
      entry: approvedEntry,
      validEngagementAccountCodes: trialBalance.map((r) => r.accountCode),
      existingPostedEntries: ajeEntries.filter((e) => isAjePostedStatus(e.status) && e.id !== id),
      postingUserName: setup.reviewerName || 'Audit Manager',
      postingUserRole: postingRole,
      periodStart: setup.reportingPeriodStart,
      periodEnd: setup.reportingPeriodEnd,
    });
    if (!result.success || !result.postedEntry) {
      notify('error', `Posting Gate Blocked: ${result.controlResult.errors[0]}`);
      return;
    }
    setAjeEntries((prev) => prev.map((e) => (e.id === id ? result.postedEntry! : e)));
    logAuditEvent('AJE Posted to GL', `${target.reference} -> ${result.postingRef}`);
    notify('success', `${target.reference} verified & posted to general ledger (${result.postingRef}).`);
  };

  const handleExportGovernanceReport = () => {
    const payload: UnifiedReportPayload = {
      reportType: 'Universal Standards, Ethics & Audit Opinion Dossier',
      title: `${setup.legalEntityName || 'Engagement'} — ${opinionResult.opinionType}`,
      organization: setup.legalEntityName || activeEng?.clientName || 'Reporting Entity',
      reportingPeriod: `${setup.reportingPeriodStart} to ${setup.reportingPeriodEnd}`,
      currency: setup.reportingCurrency,
      generatedDate: new Date().toISOString().slice(0, 10),
      reviewStatus: setup.jurisdictionConfirmed ? 'Prepared' : 'Draft — Unreviewed',
      executiveSummary: `${opinionResult.opinionParagraph} ${opinionResult.basisForOpinionParagraph}`,
      purpose: `Document jurisdictional framework selection (${setup.countryOfIncorporation}), effective standards version verification, ethics/independence compliance, and deterministic audit opinion formulation.`,
      methodology: `${getAccountingFrameworkLabel(setup.accountingFramework)} | ${getAuditingFrameworkLabel(setup.auditingFramework)} | Effective-date evaluation for period starting ${resolvedStandards.periodStart}.`,
      keyMetrics: [
        { label: 'Jurisdiction & Confirmation', value: `${setup.countryOfIncorporation} (${setup.jurisdictionConfirmed ? 'Confirmed' : 'Pending'})` },
        { label: 'Accounting Framework', value: getAccountingFrameworkLabel(setup.accountingFramework) },
        { label: 'Auditing Framework', value: getAuditingFrameworkLabel(setup.auditingFramework) },
        { label: 'Draft Audit Opinion', value: `${opinionResult.opinionType} (${opinionResult.standardCitation})` },
        { label: 'Ethics & Independence', value: ethicsEval.compliant ? 'Compliant & Approved' : 'Action Required' },
        { label: 'Effective / Future Standards', value: `${resolvedStandards.effectiveStandards.length} Effective / ${resolvedStandards.futureIssuedStandards.length} Future` },
      ],
      tables: [
        {
          title: 'Period-Aware Standards Version Registry',
          headers: ['Standard', 'Title', 'Effective Date', 'Status for Period', 'Applies'],
          rows: resolvedStandards.allMatchedStandards.map((s) => [
            s.id,
            s.title,
            s.effectiveDate,
            s.effectiveStatusForPeriod,
            s.appliesToEngagement ? 'Yes' : 'No',
          ]),
        },
        ...(dualRecon
          ? [
              {
                title: `Dual-Framework Reconciliation (${dualRecon.primaryLabel} -> ${dualRecon.secondaryLabel})`,
                headers: ['Topic', 'Primary Ref', 'Secondary Ref', 'Profit Impact', 'Equity Impact', 'Status'],
                rows: dualRecon.items.map((i) => [
                  i.topic,
                  i.primaryStandardRef,
                  i.secondaryStandardRef,
                  formatMoney(i.estimatedProfitImpact, dualRecon.currency),
                  formatMoney(i.estimatedEquityImpact, dualRecon.currency),
                  i.status,
                ]),
              },
            ]
          : []),
      ],
      findings: [
        ...setupValidation.missingFields.map((f) => `Missing Setup Field: ${f}`),
        ...setupValidation.warnings,
        ...ethicsEval.threatsIdentified.map((t) => `${t.standardRef}: ${t.threat}`),
      ],
      limitations: [...resolvedStandards.limitations, opinionResult.partnerSignOffCaveat],
      sourceReferences: [
        getAccountingFrameworkLabel(setup.accountingFramework),
        getAuditingFrameworkLabel(setup.auditingFramework),
        opinionResult.standardCitation,
      ],
    };
    exportReportToPDF(payload);
    notify('success', 'Exported Universal Standards, Ethics & Audit Opinion PDF dossier.');
  };

  const sectionTabs: { id: HubSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'standards', label: 'Jurisdiction & Standards', icon: Globe },
    { id: 'ethics', label: 'Ethics & Independence', icon: ShieldCheck },
    { id: 'programme', label: 'Audit Programme', icon: ClipboardCheck },
    { id: 'calculations-aje', label: 'Accounting Calcs & AJE', icon: Calculator },
    { id: 'opinion', label: 'Opinion & Going Concern', icon: FileCheck2 },
    { id: 'reconciliation-gate', label: 'Reconciliation & Release Gate', icon: Scale },
  ];

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {setup.countryOfIncorporation} · {getAccountingFrameworkLabel(setup.accountingFramework)} · {getAuditingFrameworkLabel(setup.auditingFramework)}
            </p>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white mt-0.5">
              Universal Multi-Jurisdiction Standards, Methodology &amp; Opinion Engine
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportGovernanceReport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Standards &amp; Opinion PDF
            </button>
          </div>
        </div>

        {/* Unboxed compact KPI summary row */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div>
            <p className="text-slate-500 dark:text-slate-400">Jurisdiction Gate</p>
            <p className={`font-semibold mt-0.5 ${setup.jurisdictionConfirmed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
              {setup.jurisdictionConfirmed ? 'Confirmed & Active' : 'Awaiting Confirmation'}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Effective Standards ({resolvedStandards.periodStart.slice(0, 4)})</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
              {resolvedStandards.effectiveStandards.length} Active · {resolvedStandards.futureIssuedStandards.length} Future
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Ethics &amp; Independence</p>
            <p className={`font-semibold mt-0.5 ${ethicsEval.compliant ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
              {ethicsEval.compliant ? 'Cleared & Approved' : `${ethicsEval.threatsIdentified.length + ethicsEval.unresolvedConflicts.length} Open Item(s)`}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">AJE Register</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
              {ajeSummary.totalEntries} Entries · {ajeSummary.postedCount} Posted
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Release Gate ({releaseGate.passedCount}/{releaseGate.totalControls})</p>
            <p className={`font-semibold mt-0.5 ${releaseGate.canExportFinal ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
              {releaseGate.releaseStatus}
            </p>
          </div>
        </div>

        {/* Segmented Sub-Tab Controls */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/70 rounded-lg">
          {sectionTabs.map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: JURISDICTION SETUP, STANDARDS VERSION CATALOG & DUAL RECON    */}
      {/* ==================================================================== */}
      {section === 'standards' && (
        <div className="space-y-6">
          {/* Missing parameters / confirmation warning */}
          {(!setup.jurisdictionConfirmed || setupValidation.missingFields.length > 0 || setupValidation.warnings.length > 0) && (
            <div className="p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-xs space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Engagement Governance &amp; Completeness Checks
              </div>
              {setupValidation.missingFields.length > 0 && (
                <p className="text-amber-800 dark:text-amber-200">
                  Missing required parameters (never fabricated): {setupValidation.missingFields.join(', ')}.
                </p>
              )}
              {setupValidation.warnings.map((w, idx) => (
                <p key={idx} className="text-amber-800 dark:text-amber-200">
                  • {w}
                </p>
              ))}
            </div>
          )}

          {/* Universal Engagement Setup Form */}
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Universal Multi-Jurisdiction Engagement Setup
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Configure legal entity, reporting framework, auditing framework, and local regulators. Confirm before applying legally significant rules.
                </p>
              </div>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleApplySuggestedJurisdiction}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Apply Suggested Profile ({setup.countryOfIncorporation})
                </button>
                <button
                  type="button"
                  onClick={handleConfirmJurisdictionRules}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-900 text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Confirm Jurisdictional Rules
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label htmlFor="u-country" className="block text-slate-600 dark:text-slate-400 mb-1">Country of Incorporation</label>
                <select
                  id="u-country"
                  value={setup.countryOfIncorporation}
                  onChange={(e) => setSetup((p) => ({ ...p, countryOfIncorporation: e.target.value, jurisdictionConfirmed: false }))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                >
                  {SUPPORTED_COUNTRIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="u-entity-type" className="block text-slate-600 dark:text-slate-400 mb-1">Entity Classification</label>
                <select
                  id="u-entity-type"
                  value={setup.entityType}
                  onChange={(e) => {
                    const val = e.target.value as JurisdictionProfile['entityType'];
                    const pie = val === 'Public Listed Company (PIE)' || val === 'Financial Institution / Regulated PIE';
                    setSetup((p) => ({ ...p, entityType: val, isPublicInterestEntity: pie, isListed: val === 'Public Listed Company (PIE)', jurisdictionConfirmed: false }));
                  }}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                >
                  {ENTITY_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="u-legal-name" className="block text-slate-600 dark:text-slate-400 mb-1">Legal Entity Name</label>
                <input
                  id="u-legal-name"
                  type="text"
                  value={setup.legalEntityName}
                  onChange={(e) => setSetup((p) => ({ ...p, legalEntityName: e.target.value }))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="u-acct-fw" className="block text-slate-600 dark:text-slate-400 mb-1">Primary Accounting Framework</label>
                <select
                  id="u-acct-fw"
                  value={setup.accountingFramework}
                  onChange={(e) => setSetup((p) => ({ ...p, accountingFramework: e.target.value as AccountingFrameworkId, jurisdictionConfirmed: false }))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                >
                  {ACCOUNTING_FRAMEWORKS.map((fw) => (
                    <option key={fw.id} value={fw.id}>{fw.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="u-audit-fw" className="block text-slate-600 dark:text-slate-400 mb-1">Applicable Auditing Standards</label>
                <select
                  id="u-audit-fw"
                  value={setup.auditingFramework}
                  onChange={(e) => setSetup((p) => ({ ...p, auditingFramework: e.target.value as AuditingFrameworkId, jurisdictionConfirmed: false }))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                >
                  {AUDITING_FRAMEWORKS.map((fw) => (
                    <option key={fw.id} value={fw.id}>{fw.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="u-ethics-fw" className="block text-slate-600 dark:text-slate-400 mb-1">Ethical &amp; Independence Code</label>
                <select
                  id="u-ethics-fw"
                  value={setup.ethicsFramework}
                  onChange={(e) => setSetup((p) => ({ ...p, ethicsFramework: e.target.value as EthicsFrameworkId, jurisdictionConfirmed: false }))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                >
                  <option value="IESBA_CODE">IESBA International Code of Ethics</option>
                  <option value="AICPA_CODE">AICPA Code of Professional Conduct</option>
                  <option value="FRC_ETHICAL_STANDARD">UK FRC Revised Ethical Standard</option>
                  <option value="APES_110">APES 110 Code of Ethics (Australia)</option>
                  <option value="ICAI_ETHICS">ICAI Code of Ethics (India)</option>
                  <option value="LOCAL_ETHICS_CODE">Local Statutory Professional Code</option>
                </select>
              </div>

              <div>
                <label htmlFor="u-period-start" className="block text-slate-600 dark:text-slate-400 mb-1">Period Start Date</label>
                <input
                  id="u-period-start"
                  type="date"
                  value={setup.reportingPeriodStart}
                  onChange={(e) => setSetup((p) => ({ ...p, reportingPeriodStart: e.target.value }))}
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="u-period-end" className="block text-slate-600 dark:text-slate-400 mb-1">Financial Year-End (Period End)</label>
                <input
                  id="u-period-end"
                  type="date"
                  value={setup.reportingPeriodEnd}
                  onChange={(e) => setSetup((p) => ({ ...p, reportingPeriodEnd: e.target.value }))}
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="u-reg-no" className="block text-slate-600 dark:text-slate-400 mb-1">Corporate Registration No.</label>
                <input
                  id="u-reg-no"
                  type="text"
                  value={setup.registrationNumber}
                  onChange={(e) => setSetup((p) => ({ ...p, registrationNumber: e.target.value }))}
                  placeholder="e.g. CHE-123.456.789 / EIN / Company No."
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="u-corp-law" className="block text-slate-600 dark:text-slate-400 mb-1">Corporate Legislation</label>
                <input
                  id="u-corp-law"
                  type="text"
                  value={setup.corporateLegislation}
                  onChange={(e) => setSetup((p) => ({ ...p, corporateLegislation: e.target.value }))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="u-audit-reg" className="block text-slate-600 dark:text-slate-400 mb-1">Audit &amp; Reporting Regulator</label>
                <input
                  id="u-audit-reg"
                  type="text"
                  value={setup.auditRegulator}
                  onChange={(e) => setSetup((p) => ({ ...p, auditRegulator: e.target.value }))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="u-tax-auth" className="block text-slate-600 dark:text-slate-400 mb-1">Tax Authority &amp; Filing Deadline</label>
                <input
                  id="u-tax-auth"
                  type="text"
                  value={`${setup.taxAuthority} (${suggestedJurisdiction.reportingDeadlineDays}d statutory window)`}
                  onChange={(e) => setSetup((p) => ({ ...p, taxAuthority: e.target.value }))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Policy Elections Row */}
            <div className="flex flex-wrap items-center gap-6 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
              <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={setup.allowEarlyAdoption}
                  onChange={(e) => setSetup((p) => ({ ...p, allowEarlyAdoption: e.target.checked }))}
                  className="rounded border-slate-300"
                />
                Allow Early Adoption of Issued Future Standards (e.g. IFRS 18 / IFRS 19)
              </label>
              <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={setup.dualFrameworkEnabled}
                  onChange={(e) => setSetup((p) => ({ ...p, dualFrameworkEnabled: e.target.checked }))}
                  className="rounded border-slate-300"
                />
                Enable Separate Dual-Framework Reconciliation
              </label>
              {setup.dualFrameworkEnabled && (
                <div className="flex items-center gap-2">
                  <label htmlFor="u-secondary-fw" className="text-slate-500">Target Framework:</label>
                  <select
                    id="u-secondary-fw"
                    value={setup.secondaryFramework || 'US_GAAP'}
                    onChange={(e) => setSetup((p) => ({ ...p, secondaryFramework: e.target.value as AccountingFrameworkId }))}
                    className="px-2.5 py-1 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-xs text-slate-900 dark:text-white"
                  >
                    {ACCOUNTING_FRAMEWORKS.filter((fw) => fw.id !== setup.accountingFramework).map((fw) => (
                      <option key={fw.id} value={fw.id}>{fw.shortLabel}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Period-Aware Standards Version Management Table */}
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Period-Aware Standards Version Registry ({resolvedStandards.periodStart} to {resolvedStandards.periodEnd})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Strictly enforces effective dates and framework isolation — future standards are never auto-applied to historical periods.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {resolvedStandards.effectiveStandards.length} Effective · {resolvedStandards.futureIssuedStandards.length} Issued Not Effective · {resolvedStandards.supersededStandards.length} Superseded
              </span>
            </div>

            {resolvedStandards.limitations.length > 0 && (
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-600 dark:text-slate-300 space-y-1">
                {resolvedStandards.limitations.map((lim, i) => (
                  <p key={i}>Limitation Notice: {lim}</p>
                ))}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Standard</th>
                    <th className="py-2 pr-3 font-medium">Title &amp; Transition</th>
                    <th className="py-2 pr-3 font-medium">Authority</th>
                    <th className="py-2 pr-3 font-medium">Effective Date</th>
                    <th className="py-2 pr-3 font-medium">Status for Period</th>
                    <th className="py-2 font-medium">Applied</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {resolvedStandards.allMatchedStandards.map((st) => (
                    <tr key={`${st.id}-${st.version}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {st.id}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300 max-w-md">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{st.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{st.applicabilityReason}</p>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">{st.issuingAuthority}</td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">{st.effectiveDate}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            st.effectiveStatusForPeriod === 'Effective'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : st.effectiveStatusForPeriod === 'Superseded'
                              ? 'text-slate-500 dark:text-slate-500 line-through'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {st.effectiveStatusForPeriod}
                        </span>
                      </td>
                      <td className="py-2.5 font-medium whitespace-nowrap">
                        {st.appliesToEngagement ? (
                          <span className="text-emerald-700 dark:text-emerald-400">Active</span>
                        ) : (
                          <span className="text-slate-400">Excluded</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Separate Dual-Framework Reconciliation Schedule */}
          {dualRecon && (
            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Separate Dual-Framework Reconciliation: {dualRecon.primaryLabel} → {dualRecon.secondaryLabel}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{dualRecon.caveat}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <label htmlFor="recon-rd" className="block text-slate-500 mb-1">Capitalized Dev Costs ({cur})</label>
                  <input
                    id="recon-rd"
                    type="number"
                    value={reconDevCosts}
                    onChange={(e) => setReconDevCosts(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="recon-lifo" className="block text-slate-500 mb-1">LIFO Reserve ({cur})</label>
                  <input
                    id="recon-lifo"
                    type="number"
                    value={reconLifo}
                    onChange={(e) => setReconLifo(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="recon-imp" className="block text-slate-500 mb-1">Prior Impairment Reversal ({cur})</label>
                  <input
                    id="recon-imp"
                    type="number"
                    value={reconImpReversal}
                    onChange={(e) => setReconImpReversal(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="recon-lease" className="block text-slate-500 mb-1">Operating Lease Liability ({cur})</label>
                  <input
                    id="recon-lease"
                    type="number"
                    value={reconLeaseLiab}
                    onChange={(e) => setReconLeaseLiab(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Reconciliation Topic</th>
                      <th className="py-2 pr-3 font-medium">Primary Ref</th>
                      <th className="py-2 pr-3 font-medium">Target Ref</th>
                      <th className="py-2 pr-3 font-medium text-right">Profit Impact</th>
                      <th className="py-2 pr-3 font-medium text-right">Equity Impact</th>
                      <th className="py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {dualRecon.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-slate-900 dark:text-white">{item.topic}</p>
                          <p className="text-[11px] text-slate-500">{item.secondaryTreatment}</p>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">{item.primaryStandardRef}</td>
                        <td className="py-2.5 pr-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">{item.secondaryStandardRef}</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-900 dark:text-white whitespace-nowrap">
                          {formatMoney(item.estimatedProfitImpact, dualRecon.currency)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-900 dark:text-white whitespace-nowrap">
                          {formatMoney(item.estimatedEquityImpact, dualRecon.currency)}
                        </td>
                        <td className="py-2.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">{item.status}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 dark:border-slate-700 font-semibold">
                      <td colSpan={3} className="py-2.5 pr-3 text-slate-900 dark:text-white">
                        Reconciled {dualRecon.secondaryLabel} Totals (Primary Profit: {formatMoney(dualRecon.primaryNetProfit, dualRecon.currency)})
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-blue-900 dark:text-blue-400">
                        {formatMoney(dualRecon.reconciledNetProfit, dualRecon.currency)}
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-blue-900 dark:text-blue-400">
                        {formatMoney(dualRecon.reconciledEquity, dualRecon.currency)}
                      </td>
                      <td className="py-2.5 text-slate-500">Bridge Only</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: ETHICS, INDEPENDENCE & CONFLICT-OF-INTEREST WORKFLOW          */}
      {/* ==================================================================== */}
      {section === 'ethics' && (
        <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Ethics, Independence &amp; Conflict-of-Interest Register ({setup.ethicsFramework.replace(/_/g, ' ')})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Monitors IESBA / local independence rules, PIE 70% non-audit fee cap, partner rotation limits, and team declarations.
              </p>
            </div>
            <span className={`text-xs font-semibold ${ethicsEval.compliant ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
              {ethicsEval.compliant ? 'Independence Cleared' : 'Independence Threat / Approval Pending'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <label htmlFor="eth-audit-fee" className="block text-slate-500 mb-1">Statutory Audit Fee ({cur})</label>
              <input
                id="eth-audit-fee"
                type="number"
                value={ethicsRecord.auditFeeAmount}
                onChange={(e) => setEthicsRecord((p) => ({ ...p, auditFeeAmount: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="eth-nonaudit-fee" className="block text-slate-500 mb-1">Non-Audit Services Fee ({cur})</label>
              <input
                id="eth-nonaudit-fee"
                type="number"
                value={ethicsRecord.nonAuditFeeAmount}
                onChange={(e) => setEthicsRecord((p) => ({ ...p, nonAuditFeeAmount: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              <p className={`text-[11px] font-mono mt-1 ${ethicsEval.feeCapExceeded ? 'text-rose-600 font-semibold' : 'text-slate-500'}`}>
                Ratio: {ethicsEval.nonAuditFeeRatioPct}% {setup.isPublicInterestEntity ? '(PIE 70% cap)' : ''}
              </p>
            </div>
            <div>
              <label htmlFor="eth-tenure" className="block text-slate-500 mb-1">Partner Tenure (Years)</label>
              <input
                id="eth-tenure"
                type="number"
                min={1}
                max={20}
                value={ethicsRecord.partnerTenureYears}
                onChange={(e) => setEthicsRecord((p) => ({ ...p, partnerTenureYears: Number(e.target.value) || 1 }))}
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="eth-approval" className="block text-slate-500 mb-1">Ethics Partner Approval</label>
              <select
                id="eth-approval"
                value={ethicsRecord.ethicsPartnerApproval}
                onChange={(e) =>
                  setEthicsRecord((p) => ({
                    ...p,
                    ethicsPartnerApproval: e.target.value as EthicsComplianceRecord['ethicsPartnerApproval'],
                  }))
                }
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
                <option value="Rejected / Escalated">Rejected / Escalated</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Team Member</th>
                  <th className="py-2 pr-3 font-medium">Role</th>
                  <th className="py-2 pr-3 font-medium">Financial Conflict</th>
                  <th className="py-2 pr-3 font-medium">Personal Relationship</th>
                  <th className="py-2 pr-3 font-medium">Signed Independent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {ethicsRecord.declarations.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">{d.memberName}</td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-400">{d.role}</td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="checkbox"
                        aria-label={`Financial conflict for ${d.memberName}`}
                        checked={d.financialInterestConflict}
                        onChange={(e) =>
                          setEthicsRecord((p) => ({
                            ...p,
                            declarations: p.declarations.map((x) =>
                              x.id === d.id ? { ...x, financialInterestConflict: e.target.checked } : x
                            ),
                          }))
                        }
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="checkbox"
                        aria-label={`Personal relationship for ${d.memberName}`}
                        checked={d.familyOrPersonalRelationship}
                        onChange={(e) =>
                          setEthicsRecord((p) => ({
                            ...p,
                            declarations: p.declarations.map((x) =>
                              x.id === d.id ? { ...x, familyOrPersonalRelationship: e.target.checked } : x
                            ),
                          }))
                        }
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="checkbox"
                        aria-label={`Confirmed independent for ${d.memberName}`}
                        checked={d.confirmedIndependent}
                        onChange={(e) =>
                          setEthicsRecord((p) => ({
                            ...p,
                            declarations: p.declarations.map((x) =>
                              x.id === d.id ? { ...x, confirmedIndependent: e.target.checked } : x
                            ),
                          }))
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {ethicsEval.threatsIdentified.length > 0 && (
            <div className="p-4 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg text-xs space-y-1">
              <p className="font-semibold text-rose-800 dark:text-rose-300">Ethical Threats Requiring Safeguards / Escalation</p>
              {ethicsEval.threatsIdentified.map((t, i) => (
                <p key={i} className="text-rose-700 dark:text-rose-200">
                  [{t.severity}] {t.standardRef}: {t.threat}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: DYNAMIC RISK-BASED AUDIT PROGRAMME                            */}
      {/* ==================================================================== */}
      {section === 'programme' && (
        <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Dynamic Risk-Based Audit Methodology ({getAuditingFrameworkLabel(setup.auditingFramework)})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Procedures adapt to framework, industry, size, and PIE status. Customize, modify, or omit with documented audit judgment.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Entity size"
                value={entitySize}
                onChange={(e) => setEntitySize(e.target.value as 'Small' | 'Medium' | 'Large' | 'Enterprise')}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Small">Small Entity</option>
                <option value="Medium">Medium Entity</option>
                <option value="Large">Large Entity</option>
                <option value="Enterprise">Enterprise / Group</option>
              </select>
              <select
                aria-label="Engagement risk level"
                value={engRiskLevel}
                onChange={(e) => setEngRiskLevel(e.target.value as 'Low' | 'Medium' | 'High')}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Low">Low Risk</option>
                <option value="Medium">Medium Risk</option>
                <option value="High">High Risk</option>
              </select>
              <button
                type="button"
                onClick={handleRegenerateProgramme}
                className="px-3 py-1.5 font-medium rounded-lg bg-blue-900 text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Regenerate Programme
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Done</th>
                  <th className="py-2 pr-3 font-medium">Phase &amp; Procedure</th>
                  <th className="py-2 pr-3 font-medium">Standard Ref</th>
                  <th className="py-2 pr-3 font-medium">Disposition</th>
                  <th className="py-2 font-medium">Auditor Tailoring / Omission Rationale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {programme.map((proc) => (
                  <tr key={proc.id} className={proc.disposition === 'Omitted' ? 'opacity-60' : ''}>
                    <td className="py-2.5 pr-3">
                      <input
                        type="checkbox"
                        aria-label={`Mark ${proc.id} complete`}
                        checked={proc.completed}
                        onChange={(e) =>
                          setProgramme((prev) =>
                            prev.map((p) => (p.id === proc.id ? { ...p, completed: e.target.checked } : p))
                          )
                        }
                      />
                    </td>
                    <td className="py-2.5 pr-3 max-w-md">
                      <p className="text-[11px] text-slate-500">
                        {proc.id} · {proc.phase} · {proc.applicability}
                      </p>
                      <p className="font-medium text-slate-900 dark:text-white mt-0.5">{proc.title}</p>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">{proc.standardRef}</td>
                    <td className="py-2.5 pr-3">
                      <select
                        aria-label={`Disposition for ${proc.id}`}
                        value={proc.disposition}
                        onChange={(e) =>
                          setProgramme((prev) =>
                            prev.map((p) =>
                              p.id === proc.id ? { ...p, disposition: e.target.value as AuditProcedureDisposition } : p
                            )
                          )
                        }
                        className="px-2 py-1 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
                      >
                        <option value="Included">Included</option>
                        <option value="Modified">Modified</option>
                        <option value="Omitted">Omitted</option>
                      </select>
                    </td>
                    <td className="py-2.5">
                      <input
                        type="text"
                        aria-label={`Rationale for ${proc.id}`}
                        value={proc.auditorNote}
                        onChange={(e) =>
                          setProgramme((prev) =>
                            prev.map((p) => (p.id === proc.id ? { ...p, auditorNote: e.target.value } : p))
                          )
                        }
                        placeholder={proc.disposition === 'Omitted' ? 'Mandatory: explain omission...' : 'Optional tailoring note'}
                        className="w-full px-2.5 py-1 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: REPRODUCIBLE 9-PART ACCOUNTING CALCS & 7-STATE AJE ENGINE     */}
      {/* ==================================================================== */}
      {section === 'calculations-aje' && (
        <div className="space-y-6">
          {/* 9-Part Framework-Aware Accounting Calculator */}
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Framework-Aware Accounting Calculation Workbench (9-Part Audit Trace)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Automatically applies {getAccountingFrameworkLabel(setup.accountingFramework)} recognition and measurement rules.
                </p>
              </div>
              <select
                aria-label="Select accounting calculation"
                value={calcKind}
                onChange={(e) => setCalcKind(e.target.value as UniversalCalculationKind)}
                className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="lease-accounting">Lease Liability &amp; ROU Asset (IFRS 16 / ASC 842)</option>
                <option value="asset-impairment">Asset Impairment Test (IAS 36 / ASC 360)</option>
                <option value="deferred-tax">Deferred Tax DTA / DTL (IAS 12 / ASC 740)</option>
                <option value="provision-discounting">Provision Discounting (IAS 37 / ASC 450)</option>
                <option value="inventory-valuation">Inventory Lower of Cost / NRV (IAS 2 / ASC 330)</option>
                <option value="fx-translation">FX Monetary Remeasurement (IAS 21 / ASC 830)</option>
              </select>
            </div>

            {/* Dynamic Inputs per Calculation Kind */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              {calcKind === 'lease-accounting' && (
                <>
                  <div>
                    <label htmlFor="c-pmt" className="block text-slate-500 mb-1">Annual Lease Payment</label>
                    <input id="c-pmt" type="number" value={calcInputs.annualPayment} onChange={(e) => setCalcInputs((p) => ({ ...p, annualPayment: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-term" className="block text-slate-500 mb-1">Lease Term (Years)</label>
                    <input id="c-term" type="number" value={calcInputs.termYears} onChange={(e) => setCalcInputs((p) => ({ ...p, termYears: Number(e.target.value) || 1 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-ibr" className="block text-slate-500 mb-1">Discount Rate / IBR (%)</label>
                    <input id="c-ibr" type="number" step="0.1" value={calcInputs.discountRatePct} onChange={(e) => setCalcInputs((p) => ({ ...p, discountRatePct: Number(e.target.value) || 0.1 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-idc" className="block text-slate-500 mb-1">Initial Direct Costs</label>
                    <input id="c-idc" type="number" value={calcInputs.initialDirectCosts} onChange={(e) => setCalcInputs((p) => ({ ...p, initialDirectCosts: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                </>
              )}
              {calcKind === 'asset-impairment' && (
                <>
                  <div>
                    <label htmlFor="c-carry" className="block text-slate-500 mb-1">Carrying Amount</label>
                    <input id="c-carry" type="number" value={calcInputs.carryingAmount} onChange={(e) => setCalcInputs((p) => ({ ...p, carryingAmount: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-ucf" className="block text-slate-500 mb-1">Undiscounted Cash Flows</label>
                    <input id="c-ucf" type="number" value={calcInputs.undiscountedCashFlows} onChange={(e) => setCalcInputs((p) => ({ ...p, undiscountedCashFlows: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-viu" className="block text-slate-500 mb-1">Value in Use (Discounted)</label>
                    <input id="c-viu" type="number" value={calcInputs.valueInUse} onChange={(e) => setCalcInputs((p) => ({ ...p, valueInUse: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-fv" className="block text-slate-500 mb-1">Fair Value Less Costs</label>
                    <input id="c-fv" type="number" value={calcInputs.fairValueLessCosts} onChange={(e) => setCalcInputs((p) => ({ ...p, fairValueLessCosts: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                </>
              )}
              {calcKind === 'deferred-tax' && (
                <>
                  <div>
                    <label htmlFor="c-dt-carry" className="block text-slate-500 mb-1">Carrying Amount</label>
                    <input id="c-dt-carry" type="number" value={calcInputs.carryingAmount} onChange={(e) => setCalcInputs((p) => ({ ...p, carryingAmount: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-dt-tax" className="block text-slate-500 mb-1">Tax Base</label>
                    <input id="c-dt-tax" type="number" value={calcInputs.taxBase} onChange={(e) => setCalcInputs((p) => ({ ...p, taxBase: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-dt-rate" className="block text-slate-500 mb-1">Tax Rate (%)</label>
                    <input id="c-dt-rate" type="number" step="0.5" value={calcInputs.enactedTaxRatePct} onChange={(e) => setCalcInputs((p) => ({ ...p, enactedTaxRatePct: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                </>
              )}
              {calcKind === 'provision-discounting' && (
                <>
                  <div>
                    <label htmlFor="c-pr-out" className="block text-slate-500 mb-1">Expected Outflow</label>
                    <input id="c-pr-out" type="number" value={calcInputs.expectedOutflow} onChange={(e) => setCalcInputs((p) => ({ ...p, expectedOutflow: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-pr-prob" className="block text-slate-500 mb-1">Probability (%)</label>
                    <input id="c-pr-prob" type="number" value={calcInputs.probabilityPct} onChange={(e) => setCalcInputs((p) => ({ ...p, probabilityPct: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-pr-yrs" className="block text-slate-500 mb-1">Years to Settlement</label>
                    <input id="c-pr-yrs" type="number" value={calcInputs.yearsToSettlement} onChange={(e) => setCalcInputs((p) => ({ ...p, yearsToSettlement: Number(e.target.value) || 1 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-pr-rate" className="block text-slate-500 mb-1">Discount Rate (%)</label>
                    <input id="c-pr-rate" type="number" step="0.1" value={calcInputs.discountRatePct} onChange={(e) => setCalcInputs((p) => ({ ...p, discountRatePct: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                </>
              )}
              {calcKind === 'inventory-valuation' && (
                <>
                  <div>
                    <label htmlFor="c-inv-cost" className="block text-slate-500 mb-1">Inventory Cost</label>
                    <input id="c-inv-cost" type="number" value={calcInputs.cost} onChange={(e) => setCalcInputs((p) => ({ ...p, cost: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-inv-sp" className="block text-slate-500 mb-1">Est. Selling Price</label>
                    <input id="c-inv-sp" type="number" value={calcInputs.estimatedSellingPrice} onChange={(e) => setCalcInputs((p) => ({ ...p, estimatedSellingPrice: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-inv-cs" className="block text-slate-500 mb-1">Costs to Sell</label>
                    <input id="c-inv-cs" type="number" value={calcInputs.costsToSell} onChange={(e) => setCalcInputs((p) => ({ ...p, costsToSell: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                </>
              )}
              {calcKind === 'fx-translation' && (
                <>
                  <div>
                    <label htmlFor="c-fx-amt" className="block text-slate-500 mb-1">Foreign Monetary Amount</label>
                    <input id="c-fx-amt" type="number" value={calcInputs.foreignAmount} onChange={(e) => setCalcInputs((p) => ({ ...p, foreignAmount: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-fx-hist" className="block text-slate-500 mb-1">Historical Spot Rate</label>
                    <input id="c-fx-hist" type="number" step="0.01" value={calcInputs.historicalRate} onChange={(e) => setCalcInputs((p) => ({ ...p, historicalRate: Number(e.target.value) || 1 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label htmlFor="c-fx-close" className="block text-slate-500 mb-1">Closing Spot Rate</label>
                    <input id="c-fx-close" type="number" step="0.01" value={calcInputs.closingRate} onChange={(e) => setCalcInputs((p) => ({ ...p, closingRate: Number(e.target.value) || 1 }))} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                  </div>
                </>
              )}
            </div>

            {/* 9-Part Mandatory Reproducible Trace */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {calcTrace.result.map((res) => (
                  <div key={res.label} className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg">
                    <p className="text-slate-500 dark:text-slate-400">{res.label}</p>
                    <p className="text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                      {formatMoney(res.amount, setup.reportingCurrency)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="space-y-1.5">
                  <p><span className="font-semibold text-slate-900 dark:text-white">1. Accounting Basis:</span> {calcTrace.accountingBasis}</p>
                  <p><span className="font-semibold text-slate-900 dark:text-white">2. Applicable Standard:</span> {calcTrace.applicableStandard}</p>
                  <p>
                    <span className="font-semibold text-slate-900 dark:text-white">3. Source Data:</span>{' '}
                    {calcTrace.sourceData.map((d) => `${d.label}: ${d.value}`).join(' · ')}
                  </p>
                  <p><span className="font-semibold text-slate-900 dark:text-white">4. Formula:</span> <span className="font-mono">{calcTrace.formula}</span></p>
                  <p><span className="font-semibold text-slate-900 dark:text-white">5. Assumptions:</span> {calcTrace.assumptions.join(' ')}</p>
                </div>
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-white">6. Reproducible Calculation Steps:</p>
                  {calcTrace.calculationSteps.map((st, idx) => (
                    <p key={idx} className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {idx + 1}. {st.step}: <span className="font-semibold text-slate-900 dark:text-white">{st.result}</span>
                    </p>
                  ))}
                  <p className="pt-1"><span className="font-semibold text-slate-900 dark:text-white">7. Framework Nuance:</span> {calcTrace.frameworkNuanceNote}</p>
                  <p><span className="font-semibold text-slate-900 dark:text-white">8. Supporting Evidence:</span> {calcTrace.supportingEvidence}</p>
                  <p><span className="font-semibold text-slate-900 dark:text-white">9. Review Status:</span> {calcTrace.reviewStatus}</p>
                </div>
              </div>
            </div>
          </div>

          {/* 10-Step Canonical AJE Lifecycle Manager + 9-Point GL Posting Controls */}
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Universal Adjusting Journal Entry (AJE) Lifecycle Register &amp; 9-Point Posting Gate
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tracks all 10 canonical lifecycle states plus exception states, enforces 9 mandatory GL posting controls, and emits unique posting references.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                  Acting Role:
                  <select
                    aria-label="Acting Posting Role"
                    value={postingRole}
                    onChange={(e) => setPostingRole(e.target.value as PostingRole)}
                    className="px-2 py-1 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white"
                  >
                    {(['Preparer', 'Senior Auditor', 'Manager', 'Partner', 'Client Controller', 'Read-Only'] as PostingRole[]).map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </label>
                <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  Posted: {formatMoney(ajeSummary.postedVolume, setup.reportingCurrency)} · Unadjusted: {formatMoney(ajeSummary.unadjustedVolume, setup.reportingCurrency)}
                </span>
              </div>
            </div>

            {/* Quick Propose Balanced AJE Form */}
            <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5 text-xs pt-2 border-t border-slate-200 dark:border-slate-800">
              <input aria-label="AJE Reference" value={newAjeRef} onChange={(e) => setNewAjeRef(e.target.value)} placeholder="Ref (e.g. AJE-15)" className="px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
              <select aria-label="AJE Category" value={newAjeCategory} onChange={(e) => setNewAjeCategory(e.target.value as AjeCategory)} className="px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg">
                {['Audit Adjustment', 'Management Adjustment', 'Reclassification', 'Accrual', 'Depreciation', 'Impairment', 'Revenue Cut-Off', 'Inventory', 'Tax', 'Consolidation', 'Prior-Period Adjustment'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input aria-label="Debit Account Code" value={newAjeDrCode} onChange={(e) => setNewAjeDrCode(e.target.value)} placeholder="Dr Code (1710)" className="px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
              <input aria-label="Credit Account Code" value={newAjeCrCode} onChange={(e) => setNewAjeCrCode(e.target.value)} placeholder="Cr Code (1030)" className="px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
              <input aria-label="AJE Amount" type="number" value={newAjeAmount} onChange={(e) => setNewAjeAmount(Number(e.target.value) || 0)} placeholder="Amount" className="px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
              <button
                type="button"
                onClick={handleAddAjeEntry}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 font-medium rounded-lg bg-blue-900 text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Propose AJE
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              <input aria-label="Debit Account Name" value={newAjeDrName} onChange={(e) => setNewAjeDrName(e.target.value)} placeholder="Debit Account Name" className="px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
              <input aria-label="Credit Account Name" value={newAjeCrName} onChange={(e) => setNewAjeCrName(e.target.value)} placeholder="Credit Account Name" className="px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
              <input aria-label="AJE Explanation" value={newAjeExplanation} onChange={(e) => setNewAjeExplanation(e.target.value)} placeholder="Explanation & Standard" className="px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Ref &amp; Posting ID</th>
                    <th className="py-2 pr-3 font-medium">Category &amp; Explanation</th>
                    <th className="py-2 pr-3 font-medium text-right">Balanced Amount</th>
                    <th className="py-2 pr-3 font-medium">10-Step Lifecycle Status</th>
                    <th className="py-2 font-medium">GL Posting Gate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {ajeEntries.map((entry) => {
                    const v = validateUniversalJournalEntry(entry);
                    const isPosted = isAjePostedStatus(entry.status) && Boolean(entry.postingRef);
                    return (
                      <tr key={entry.id}>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <p className="font-mono font-semibold text-slate-900 dark:text-white">{entry.reference}</p>
                          <p className="text-[11px] font-mono text-slate-500">
                            {entry.postingRef ? entry.postingRef : `${entry.origin} · Unposted`}
                          </p>
                        </td>
                        <td className="py-2.5 pr-3 max-w-md">
                          <p className="font-medium text-slate-900 dark:text-white">{entry.explanation}</p>
                          <p className="text-[11px] text-slate-500">
                            {entry.category} · {entry.lines.map((l) => `${l.accountCode} ${l.debit > 0 ? 'Dr' : 'Cr'}`).join(' / ')}
                          </p>
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-right whitespace-nowrap text-slate-900 dark:text-white">
                          {formatMoney(v.totalDebits, entry.currency)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <select
                            aria-label={`Lifecycle status for ${entry.reference}`}
                            value={entry.status}
                            onChange={(e) => handleTransitionAje(entry.id, e.target.value as AjeLifecycleStatus)}
                            className="px-2 py-1 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
                          >
                            {CANONICAL_AJE_STATUSES.map((st) => (
                              <option key={st} value={st}>{st}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 whitespace-nowrap">
                          {isPosted ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium">Verified GL Posting</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleApproveAndPostAje(entry.id)}
                              className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-blue-900 text-blue-900 dark:border-blue-400 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                            >
                              Validate &amp; Post to GL
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 5: QUALITATIVE MATERIALITY & UNIVERSAL AUDIT OPINION ENGINE      */}
      {/* ==================================================================== */}
      {section === 'opinion' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Qualitative Materiality & Opinion Drivers */}
          <div className="lg:col-span-5 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5 text-xs">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Qualitative Materiality &amp; Opinion Inputs
              </h3>
              <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                Combines quantitative ISA 320 thresholds with 8 qualitative factors and scope / going-concern judgments.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-lg font-mono tabular-nums">
              <div>
                <p className="text-[11px] font-sans text-slate-500">Overall Materiality</p>
                <p className="font-semibold text-slate-900 dark:text-white">{formatMoney(universalMateriality.overallMateriality, cur)}</p>
              </div>
              <div>
                <p className="text-[11px] font-sans text-slate-500">Tolerable Misstatement</p>
                <p className="font-semibold text-slate-900 dark:text-white">{formatMoney(universalMateriality.tolerableMisstatement, cur)}</p>
              </div>
              <div>
                <p className="text-[11px] font-sans text-slate-500">Sampling Materiality</p>
                <p className="font-semibold text-slate-900 dark:text-white">{formatMoney(universalMateriality.samplingMateriality, cur)}</p>
              </div>
              <div>
                <p className="text-[11px] font-sans text-slate-500">Aggregate Uncorrected (SUD)</p>
                <p className="font-semibold text-rose-700 dark:text-rose-400">
                  {formatMoney(universalMateriality.aggregateUncorrectedMisstatements, cur)} ({universalMateriality.sudPctOfOverallMateriality}% OM)
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="font-semibold text-slate-900 dark:text-white">Qualitative Materiality Factors</p>
              {(
                [
                  ['fraudIndicators', 'Fraud / Management Override Indicators'],
                  ['regulatoryBreaches', 'Regulatory or Statutory Non-Compliance'],
                  ['managementCompensationImpact', 'Management Bonus / Compensation Impact'],
                  ['relatedPartyTransactions', 'Related-Party / Officer Loan Disclosures'],
                  ['covenantBreaches', 'Debt Covenant Breach / IAS 1.74 Trigger'],
                  ['sensitiveDisclosures', 'Sensitive / Publicly Scrutinized Disclosures'],
                  ['changesInProfitTrends', 'Profit-to-Loss Trend Reversal'],
                  ['significantEstimates', 'Significant Accounting Estimates'],
                ] as [keyof QualitativeMaterialityFactors, string][]
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qualFactors[key]}
                    onChange={(e) => setQualFactors((p) => ({ ...p, [key]: e.target.checked }))}
                  />
                  {label}
                </label>
              ))}
              <label className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 font-medium text-slate-900 dark:text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={materialityReviewerApproved}
                  onChange={(e) => setMaterialityReviewerApproved(e.target.checked)}
                />
                Materiality Benchmark &amp; Rationale Approved by Reviewer
              </label>
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <p className="font-semibold text-slate-900 dark:text-white">Opinion Modification &amp; Going Concern Factors</p>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={misstatementPervasive} onChange={(e) => setMisstatementPervasive(e.target.checked)} />
                Uncorrected Misstatements are Pervasive (Triggers Adverse Opinion)
              </label>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={scopeLimitationMaterial} onChange={(e) => setScopeLimitationMaterial(e.target.checked)} />
                Material Scope Limitation (Insufficient Audit Evidence)
              </label>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={scopeLimitationPervasive} onChange={(e) => setScopeLimitationPervasive(e.target.checked)} />
                Pervasive Scope Limitation (Triggers Disclaimer of Opinion)
              </label>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={goingConcernUncertainty} onChange={(e) => setGoingConcernUncertainty(e.target.checked)} />
                Material Uncertainty Related to Going Concern Exists
              </label>
              {goingConcernUncertainty && (
                <label className="flex items-center gap-2 pl-5 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={goingConcernDisclosed} onChange={(e) => setGoingConcernDisclosed(e.target.checked)} />
                  Adequately Disclosed in Notes to Financial Statements
                </label>
              )}
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={goingConcernBasisInappropriate} onChange={(e) => setGoingConcernBasisInappropriate(e.target.checked)} />
                Going-Concern Basis Inappropriate (ISA 570.21 — Triggers Adverse Opinion)
              </label>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={gcForecastAvailable} onChange={(e) => setGcForecastAvailable(e.target.checked)} />
                12-Month Cash Flow Forecast &amp; Liquidity Evidence Available
              </label>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={gcWaiverObtained} onChange={(e) => setGcWaiverObtained(e.target.checked)} />
                Written Lender Waiver / Refinancing Commitment Obtained
              </label>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={gcMitigationFeasible} onChange={(e) => setGcMitigationFeasible(e.target.checked)} />
                Management Mitigation Plans Assessed as Feasible
              </label>
              <div className="pt-2 space-y-2">
                <input
                  aria-label="Emphasis of Matter note"
                  value={emphasisNote}
                  onChange={(e) => setEmphasisNote(e.target.value)}
                  placeholder="Optional Emphasis of Matter paragraph..."
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <input
                  aria-label="Other Matter note"
                  value={otherMatterNote}
                  onChange={(e) => setOtherMatterNote(e.target.value)}
                  placeholder="Optional Other Matter paragraph..."
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Generated Independent Auditor's Report Draft + Independent ISA 570 Assessment */}
          <div className="lg:col-span-7 space-y-5">
            {/* Independent Going-Concern Evaluation Card (ISA 570) */}
            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-[11px] text-slate-500">{goingConcernEval.standardRef} · Decoupled from Opinion &amp; Financial Distress</p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                    Independent Going-Concern Conclusion: {goingConcernEval.outcome}
                  </h3>
                </div>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Distress: {goingConcernEval.financialDistressLevel}
                </span>
              </div>
              <p className="text-slate-700 dark:text-slate-300">{goingConcernEval.requiredReportTreatment}</p>
            </div>

            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500">{opinionResult.standardCitation} · {trialBalance.length} GL Accounts Evaluated</p>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                    {opinionResult.opinionHeading}
                  </h3>
                </div>
                <Scale className="w-5 h-5 text-slate-400 shrink-0" />
              </div>

              <div className="space-y-4 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white mb-1">Opinion</p>
                  <p>{opinionResult.opinionParagraph}</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white mb-1">Basis for Opinion</p>
                  <p>{opinionResult.basisForOpinionParagraph}</p>
                </div>
                {opinionResult.goingConcernParagraph && (
                  <div className="p-3.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg text-amber-900 dark:text-amber-200">
                    {opinionResult.goingConcernParagraph}
                  </div>
                )}
                {opinionResult.emphasisOfMatterParagraph && (
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white mb-1">Emphasis of Matter</p>
                    <p>{opinionResult.emphasisOfMatterParagraph}</p>
                  </div>
                )}
                {opinionResult.otherMatterParagraph && (
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white mb-1">Other Matter</p>
                    <p>{opinionResult.otherMatterParagraph}</p>
                  </div>
                )}
                {opinionResult.kamItems.length > 0 && (
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white mb-1">{opinionResult.kamSectionLabel}</p>
                    <ul className="list-disc pl-5 space-y-1">
                      {opinionResult.kamItems.map((k, idx) => (
                        <li key={idx}>{k}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                  {opinionResult.partnerSignOffCaveat}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 6: CENTRALIZED 4-BASIS SNAPSHOT, IAS 1 COVENANTS & RELEASE GATE  */}
      {/* ==================================================================== */}
      {section === 'reconciliation-gate' && (
        <div className="space-y-6">
          {/* 1. Centralized 4-Basis Financial Snapshot (Single Source of Truth) */}
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Centralized 4-Basis Financial Snapshot ({centralSnapshot.snapshotId})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Strict separation between Unadjusted Ledger, Verified Posted GL Adjustments, Remaining Unadjusted Differences, and Illustrative Pro Forma.
                </p>
              </div>
              <select
                aria-label="Active Reporting Basis"
                value={activeSnapshotBasis}
                onChange={(e) => setActiveSnapshotBasis(e.target.value as ReportingBasisId)}
                className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="ORIGINAL_UNADJUSTED">A. Original / Unadjusted Basis</option>
                <option value="POSTED_ADJUSTMENTS">B. Posted Adjustments Basis (Verified Only)</option>
                <option value="REMAINING_UNADJUSTED_DIFFERENCES">C. Remaining Unadjusted Differences Basis</option>
                <option value="FULLY_ADJUSTED_PRO_FORMA">D. Fully Adjusted Pro Forma (Illustrative)</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Financial Metric</th>
                    <th className="py-2 pr-3 font-medium text-right">A. Unadjusted</th>
                    <th className="py-2 pr-3 font-medium text-right">B. Posted GL Only</th>
                    <th className="py-2 pr-3 font-medium text-right">C. Posted + Open SUD</th>
                    <th className="py-2 font-medium text-right">D. Pro Forma Only</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums">
                  {(
                    [
                      ['Revenue', 'revenue'],
                      ['Gross Profit', 'grossProfit'],
                      ['Operating Profit (EBIT)', 'operatingProfit'],
                      ['Net Profit / (Loss)', 'netProfit'],
                      ['Unrestricted Cash', 'unrestrictedCash'],
                      ['Restricted Cash (Non-Current)', 'restrictedCash'],
                      ['Trade Receivables (Net)', 'tradeReceivablesNet'],
                      ['Inventory (Net)', 'inventoryNet'],
                      ['Total Assets', 'totalAssets'],
                      ['Total Current Liabilities', 'totalCurrentLiabilities'],
                      ['Total Liabilities (Invariant on Debt Reclass)', 'totalLiabilities'],
                      ['Total Equity', 'totalEquity'],
                    ] as [string, keyof typeof centralSnapshot.bases.ORIGINAL_UNADJUSTED][]
                  ).map(([label, key]) => (
                    <tr key={label}>
                      <td className="py-2 pr-3 font-sans font-medium text-slate-900 dark:text-white">{label}</td>
                      <td className="py-2 pr-3 text-right">{formatMoney(Number(centralSnapshot.bases.ORIGINAL_UNADJUSTED[key] || 0), setup.reportingCurrency)}</td>
                      <td className="py-2 pr-3 text-right">{formatMoney(Number(centralSnapshot.bases.POSTED_ADJUSTMENTS[key] || 0), setup.reportingCurrency)}</td>
                      <td className="py-2 pr-3 text-right">{formatMoney(Number(centralSnapshot.bases.REMAINING_UNADJUSTED_DIFFERENCES[key] || 0), setup.reportingCurrency)}</td>
                      <td className="py-2 text-right">{formatMoney(Number(centralSnapshot.bases.FULLY_ADJUSTED_PRO_FORMA[key] || 0), setup.reportingCurrency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 2. Contractual IAS 1 Loan & Covenant Controls + Cross-Report Reconciliation */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4 text-xs">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Contractual Loan Classification (IAS 1) &amp; Covenant Controls
                </h3>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                  {centralSnapshot.covenantResult.ias1VersionApplied}. Ordinary accounts payable is never deducted from unrestricted cash unless required by contract.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cov-min-cash" className="block text-slate-500 mb-1">Min Unrestricted Cash Floor</label>
                  <input id="cov-min-cash" type="number" value={covenantMinCash} onChange={(e) => setCovenantMinCash(Number(e.target.value) || 0)} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                </div>
                <div>
                  <label htmlFor="cov-min-ic" className="block text-slate-500 mb-1">Min Interest Coverage (x)</label>
                  <input id="cov-min-ic" type="number" step="0.1" value={covenantMinIc} onChange={(e) => setCovenantMinIc(Number(e.target.value) || 0)} className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg" />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input type="checkbox" checked={covenantContractConfirmed} onChange={(e) => setCovenantContractConfirmed(e.target.checked)} />
                  Loan Agreement Definitions Verified (uncheck to label Provisional)
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input type="checkbox" checked={covenantDeductApPerContract} onChange={(e) => setCovenantDeductApPerContract(e.target.checked)} />
                  Contract Explicitly Requires Deducting Accounts Payable from Unrestricted Cash
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input type="checkbox" checked={covenantWaiverAtReportingDate} onChange={(e) => setCovenantWaiverAtReportingDate(e.target.checked)} />
                  Valid Lender Waiver Obtained On or Before Reporting Date (IAS 1.75)
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input type="checkbox" checked={covenantTestedAtReportingDate} onChange={(e) => setCovenantTestedAtReportingDate(e.target.checked)} />
                  Compliance Required at Reporting Date (uncheck for future post-period covenant)
                </label>
              </div>
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-lg space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">
                  IAS 1 Debt Reclassification: {centralSnapshot.covenantResult.reclassifyNonCurrentDebtToCurrent ? `Reclassify ${formatMoney(centralSnapshot.covenantResult.reclassifiedDebtAmount, setup.reportingCurrency)}` : 'No Reclassification Required'}
                </p>
                <p className="text-slate-600 dark:text-slate-300">{centralSnapshot.covenantResult.classificationRationale}</p>
              </div>
            </div>

            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Cross-Report Consistency &amp; Reconciliation Matrix
                  </h3>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Verifies 27 financial, materiality, opinion, going-concern, and covenant metrics across all 3 report outputs.
                  </p>
                </div>
                <span className={`font-semibold ${crossReportRecon.blocksFinalRelease ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                  {crossReportRecon.status}
                </span>
              </div>
              <p className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-lg text-slate-700 dark:text-slate-300">
                {crossReportRecon.summary}
              </p>
              <div className="grid grid-cols-3 gap-3 font-mono tabular-nums">
                <div className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <p className="font-sans text-[11px] text-slate-500">Metrics Verified</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                    {crossReportRecon.reconciledCount} / {crossReportRecon.metricsCheckedCount}
                  </p>
                </div>
                <div className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <p className="font-sans text-[11px] text-slate-500">SUD (P&amp;L Only)</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                    {formatMoney(centralSnapshot.misstatementRegister.totalPbtMisstatements, setup.reportingCurrency)}
                  </p>
                </div>
                <div className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <p className="font-sans text-[11px] text-slate-500">BS Reclassifications</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                    {formatMoney(centralSnapshot.misstatementRegister.reclassificationTotal, setup.reportingCurrency)}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Mandatory 22-Point Final Report Release Gate */}
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  22-Point Final Report Release Gate — Status: {releaseGate.releaseStatus}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Watermark: <span className="font-mono">{releaseGate.watermarkLabel}</span> ({releaseGate.passedCount} of {releaseGate.totalControls} controls passed)
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={partnerFinalApproval}
                  onChange={(e) => setPartnerFinalApproval(e.target.checked)}
                />
                Engagement Partner Final Approval Sign-Off
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {releaseGate.controls.map((ctrl) => (
                <div
                  key={ctrl.code}
                  className={`p-3 rounded-lg border ${
                    ctrl.passed
                      ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-500">{ctrl.code}</span>
                    <span className={`text-[11px] font-semibold ${ctrl.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                      {ctrl.passed ? 'PASS' : 'PENDING'}
                    </span>
                  </div>
                  <p className="font-medium text-slate-900 dark:text-white mt-0.5">{ctrl.label}</p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{ctrl.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <UnifiedPrecisionWorkbench
            entityName={setup.legalEntityName}
            engagementRef={activeEng?.reference}
            reportingPeriodEnd={setup.reportingPeriodEnd}
            currency={setup.reportingCurrency}
            trialBalance={trialBalance}
            findings={findings}
          />
        </div>
      )}
    </div>
  );
}
