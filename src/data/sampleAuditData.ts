import type {
  AuditClient,
  AuditEngagement,
  MaterialityInput,
  TrialBalanceRow,
  JournalEntry,
  PopulationItem,
  BankTx,
  ReceivableInvoice,
  PayableInvoice,
  InventoryItem,
  FixedAssetItem,
  WorkingPaper,
  AuditFinding,
} from '../engines/audit';

export interface DocumentItem {
  id: string;
  fileName: string;
  documentType:
    | 'Trial Balance'
    | 'Bank Statement'
    | 'Sales Invoice'
    | 'Supplier Invoice'
    | 'Inventory Register'
    | 'Fixed Asset Register'
    | 'Contract / Legal';
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  status:
    | 'Uploaded'
    | 'Queued'
    | 'Processing'
    | 'Extracted'
    | 'Validation required'
    | 'Awaiting review'
    | 'Approved'
    | 'Failed'
    | 'Rejected';
  rawPreviewText: string;
  extractedFields: {
    id: string;
    fieldLabel: string;
    pageOrSheet: string;
    cellOrRow: string;
    originalText: string;
    normalizedValue: string;
    currency: string;
    extractionMethod: 'Deterministic Parser' | 'Spreadsheet Cell Reader' | 'Gemini Multimodal OCR';
    confidence: number;
    validationStatus: 'Pending' | 'Accepted' | 'Corrected' | 'Rejected';
  }[];
  linkedWorkingPaperRef?: string;
}

export const INITIAL_CLIENTS: AuditClient[] = [
  {
    id: 'cli-helvetia',
    name: 'Helvetia Precision Components AG',
    registrationNumber: 'CHE-419.802.315',
    industry: 'Industrial Manufacturing',
    country: 'Switzerland',
    defaultCurrency: 'USD',
    accountingFramework: 'IFRS',
    createdAt: '2026-10-12',
  },
  {
    id: 'cli-nordic',
    name: 'Nordic Cloud Systems AB',
    registrationNumber: 'SE-559102-8841',
    industry: 'B2B Enterprise SaaS',
    country: 'Sweden',
    defaultCurrency: 'EUR',
    accountingFramework: 'IFRS for SMEs',
    createdAt: '2026-11-01',
  },
];

export const INITIAL_ENGAGEMENTS: AuditEngagement[] = [
  {
    id: 'eng-2026-001',
    clientId: 'cli-helvetia',
    clientName: 'Helvetia Precision Components AG',
    reference: 'AUD-2026-HPC-01',
    reportingPeriodEnd: '2026-12-31',
    engagementType: 'Statutory Audit',
    reportingCurrency: 'USD',
    accountingFramework: 'IFRS',
    auditingStandards: 'ISA (IAASB)',
    partnerName: 'Dr. Clara Lindqvist, CPA',
    managerName: 'Marcus Vance, ACA',
    teamMembers: [
      { name: 'Dr. Clara Lindqvist, CPA', email: 'c.lindqvist@calcuaudit-demo.org', role: 'Partner' },
      { name: 'Marcus Vance, ACA', email: 'm.vance@calcuaudit-demo.org', role: 'Reviewer' },
      { name: 'Priya Nair, ACCA', email: 'p.nair@calcuaudit-demo.org', role: 'Preparer' },
    ],
    status: 'Fieldwork',
    createdAt: '2026-10-15',
  },
  {
    id: 'eng-2026-002',
    clientId: 'cli-nordic',
    clientName: 'Nordic Cloud Systems AB',
    reference: 'REV-2026-NCS-04',
    reportingPeriodEnd: '2026-12-31',
    engagementType: 'Review Engagement',
    reportingCurrency: 'EUR',
    accountingFramework: 'IFRS for SMEs',
    auditingStandards: 'ISA (IAASB)',
    partnerName: 'Dr. Clara Lindqvist, CPA',
    managerName: 'Henrik Solberg, CPA',
    teamMembers: [
      { name: 'Dr. Clara Lindqvist, CPA', email: 'c.lindqvist@calcuaudit-demo.org', role: 'Partner' },
      { name: 'Henrik Solberg, CPA', email: 'h.solberg@calcuaudit-demo.org', role: 'Preparer' },
    ],
    status: 'Planning',
    createdAt: '2026-11-04',
  },
];

export const INITIAL_MATERIALITY: MaterialityInput = {
  benchmark: 'Total Revenue',
  benchmarkAmount: 4850000,
  overallPct: 1.0,
  performancePctOfOverall: 70,
  trivialPctOfOverall: 5,
  rationale:
    'Profit Before Tax experienced temporary margin compression in FY2026; Total Revenue (1.0%) provides a more stable ISA 320 benchmark reflecting operational scale.',
};

export const INITIAL_TRIAL_BALANCE: TrialBalanceRow[] = [
  { accountCode: '1010', accountName: 'Operating Bank Account (UBS)', fsCategory: 'Cash & Equivalents', debit: 310000, credit: 0, priorYearNet: 420000 },
  { accountCode: '1100', accountName: 'Trade Accounts Receivable', fsCategory: 'Trade Receivables', debit: 1140000, credit: 0, priorYearNet: 890000 },
  { accountCode: '1200', accountName: 'Raw Materials & Finished Goods', fsCategory: 'Inventory', debit: 720000, credit: 0, priorYearNet: 615000 },
  { accountCode: '1300', accountName: 'Prepaid Insurance & Deposits', fsCategory: 'Other Current Assets', debit: 95000, credit: 0, priorYearNet: 88000 },
  { accountCode: '1500', accountName: 'Plant, Machinery & Equipment (Net)', fsCategory: 'Property, Plant & Equipment', debit: 2680000, credit: 0, priorYearNet: 2610000 },
  { accountCode: '2010', accountName: 'Trade Accounts Payable', fsCategory: 'Trade Payables', debit: 0, credit: 690000, priorYearNet: -580000 },
  { accountCode: '2100', accountName: 'Revolving Credit Facility', fsCategory: 'Short-Term Borrowings', debit: 0, credit: 860000, priorYearNet: -650000 },
  { accountCode: '2200', accountName: 'Accrued Payroll & VAT Payable', fsCategory: 'Other Current Liabilities', debit: 0, credit: 410000, priorYearNet: -380000 },
  { accountCode: '2500', accountName: 'Term Loan Facility (2029)', fsCategory: 'Long-Term Debt', debit: 0, credit: 1640000, priorYearNet: -1780000 },
  { accountCode: '3000', accountName: 'Issued Share Capital & Retained Earnings', fsCategory: 'Share Capital & Reserves', debit: 0, credit: 1169000, priorYearNet: -823000 },
  { accountCode: '4000', accountName: 'Precision Component Sales Revenue', fsCategory: 'Revenue', debit: 0, credit: 4850000, priorYearNet: -4520000 },
  { accountCode: '5000', accountName: 'Direct Materials & Production Labour', fsCategory: 'Cost of Sales', debit: 3180000, credit: 0, priorYearNet: 2712000 },
  { accountCode: '6100', accountName: 'Selling, General & Admin Expenses', fsCategory: 'Operating Expenses', debit: 1290000, credit: 0, priorYearNet: 1120000 },
  { accountCode: '7100', accountName: 'Loan & Credit Facility Interest', fsCategory: 'Finance Costs', debit: 142000, credit: 0, priorYearNet: 118000 },
  { accountCode: '8100', accountName: 'Corporate Income Tax Provision', fsCategory: 'Income Tax', debit: 62000, credit: 0, priorYearNet: 160000 },
];

export const INITIAL_JOURNALS: JournalEntry[] = [
  {
    id: 'JE-2026-9941',
    postingDate: '2026-12-06',
    accountCode: '4000',
    accountName: 'Precision Component Sales Revenue',
    counterAccount: 'Unbilled Revenue Suspense',
    description: 'Year-end revenue accrual adj',
    amount: 145000,
    direction: 'Credit',
    postedBy: 'Finance Director',
    isManual: true,
    isPostClose: true,
  },
  {
    id: 'JE-2026-9918',
    postingDate: '2026-12-05',
    accountCode: '6100',
    accountName: 'Selling, General & Admin Expenses',
    counterAccount: 'Accrued Payroll & VAT Payable',
    description: 'Manual consulting accrual',
    amount: 40000,
    direction: 'Debit',
    postedBy: 'Controller',
    isManual: true,
    isPostClose: false,
  },
  {
    id: 'JE-2026-9882',
    postingDate: '2026-11-28',
    accountCode: '5000',
    accountName: 'Direct Materials & Production Labour',
    counterAccount: 'Trade Accounts Payable',
    description: 'Duplicate batch freight posting',
    amount: 18450,
    direction: 'Debit',
    postedBy: 'AP Clerk',
    isManual: false,
  },
  {
    id: 'JE-2026-9883',
    postingDate: '2026-11-28',
    accountCode: '5000',
    accountName: 'Direct Materials & Production Labour',
    counterAccount: 'Trade Accounts Payable',
    description: 'Duplicate batch freight posting',
    amount: 18450,
    direction: 'Debit',
    postedBy: 'AP Clerk',
    isManual: false,
  },
  {
    id: 'JE-2026-9810',
    postingDate: '2026-11-24',
    accountCode: '1500',
    accountName: 'Plant, Machinery & Equipment (Net)',
    counterAccount: 'Operating Bank Account (UBS)',
    description: 'CNC Spindle Assembly Addition #PO-4410',
    amount: 64250,
    direction: 'Debit',
    postedBy: 'Fixed Asset Accountant',
    isManual: false,
  },
  {
    id: 'JE-2026-9790',
    postingDate: '2026-11-19',
    accountCode: '6100',
    accountName: 'Selling, General & Admin Expenses',
    counterAccount: 'Operating Bank Account (UBS)',
    description: 'November facility lease payment',
    amount: 14750,
    direction: 'Debit',
    postedBy: 'AP Clerk',
    isManual: false,
  },
];

export const INITIAL_SAMPLING_POPULATION: PopulationItem[] = [
  { id: 'S01', reference: 'INV-2026-1041', description: 'AeroTurbine GmbH — Q4 Assembly', amount: 184500 },
  { id: 'S02', reference: 'INV-2026-1042', description: 'RheinMetallics AG — Titanium Lot', amount: 96200 },
  { id: 'S03', reference: 'INV-2026-1043', description: 'AlpenMed Devices — Micro-valves', amount: 42800 },
  { id: 'S04', reference: 'INV-2026-1044', description: 'Bavaria Optics — Precision Housings', amount: 118900 },
  { id: 'S05', reference: 'INV-2026-1045', description: 'Nordic Robotics — Actuator Batch', amount: 67400 },
  { id: 'S06', reference: 'INV-2026-1046', description: 'Zurich Instruments — Calibrated Plates', amount: 29500 },
  { id: 'S07', reference: 'INV-2026-1047', description: 'EuroRail Systems — Brake Couplings', amount: 154000 },
  { id: 'S08', reference: 'INV-2026-1048', description: 'Stuttgart Mobility — Gear Shafts', amount: 88300 },
  { id: 'S09', reference: 'INV-2026-1049', description: 'Vortex Energy — Sensor Flanges', amount: 21600 },
  { id: 'S10', reference: 'INV-2026-1050', description: 'Lombardia CNC — Custom Moulds', amount: 53100 },
  { id: 'S11', reference: 'INV-2026-1051', description: 'Basel Biotech — Cleanroom Fittings', amount: 132400 },
  { id: 'S12', reference: 'INV-2026-1052', description: 'Lyon Aerospace — Fastener Kit', amount: 74900 },
];

export const INITIAL_BANK_TXS: BankTx[] = [
  { id: 'BK-1', date: '2026-12-01', reference: 'WIRE-8821', description: 'AeroTurbine GmbH Settlement', amount: 142000 },
  { id: 'BK-2', date: '2026-12-03', reference: 'ACH-4410', description: 'SteelCo Materials Payment', amount: -68500 },
  { id: 'BK-3', date: '2026-12-05', reference: 'DEP-9902', description: 'AlpenMed Devices Receipt', amount: 42800 },
  { id: 'BK-4', date: '2026-12-07', reference: 'UBS-FEE', description: 'Quarterly Cash Management Fee', amount: -1250 },
];

export const INITIAL_LEDGER_TXS: BankTx[] = [
  { id: 'GL-1', date: '2026-12-01', reference: 'WIRE-8821', description: 'AR Receipt — AeroTurbine GmbH', amount: 142000 },
  { id: 'GL-2', date: '2026-12-03', reference: 'ACH-4410', description: 'AP Payment — SteelCo Materials', amount: -68500 },
  { id: 'GL-3', date: '2026-12-03', reference: 'RCT-1043', description: 'Customer Receipt — AlpenMed', amount: 42800 },
  { id: 'GL-4', date: '2026-12-08', reference: 'CHK-5092', description: 'Year-end Supplier Payment (In Transit)', amount: -24500 },
  { id: 'GL-5', date: '2026-12-08', reference: 'DEP-1208', description: 'Customer Cheque Deposit in Transit', amount: 31000 },
];

export const INITIAL_RECEIVABLES: ReceivableInvoice[] = [
  { id: 'AR-1', customer: 'AeroTurbine GmbH', invoiceNumber: 'INV-2026-1041', amount: 380000, daysPastDue: 0 },
  { id: 'AR-2', customer: 'EuroRail Systems', invoiceNumber: 'INV-2026-1019', amount: 265000, daysPastDue: 22 },
  { id: 'AR-3', customer: 'Bavaria Optics', invoiceNumber: 'INV-2026-0988', amount: 195000, daysPastDue: 48 },
  { id: 'AR-4', customer: 'Stuttgart Mobility', invoiceNumber: 'INV-2026-0942', amount: 175000, daysPastDue: 74 },
  { id: 'AR-5', customer: 'Lombardia CNC', invoiceNumber: 'INV-2026-0815', amount: 125000, daysPastDue: 112 },
];

export const INITIAL_PAYABLES: PayableInvoice[] = [
  { id: 'AP-1', supplier: 'SteelCo Alloys AG', invoiceNumber: 'SC-88210', invoiceDate: '2026-11-18', amount: 245000, daysPastDue: 12 },
  { id: 'AP-2', supplier: 'Precision Tooling GmbH', invoiceNumber: 'PT-4410', invoiceDate: '2026-11-28', amount: 18450, daysPastDue: 5 },
  { id: 'AP-3', supplier: 'Precision Tooling GmbH', invoiceNumber: 'PT-4410A', invoiceDate: '2026-11-29', amount: 18450, daysPastDue: 4 },
  { id: 'AP-4', supplier: 'Alpine Logistics Freight', invoiceNumber: 'AL-9920', invoiceDate: '2026-12-12', amount: 48200, daysPastDue: 0, paidAfterPeriodEnd: true, servicePeriodPriorToCutoff: true },
  { id: 'AP-5', supplier: 'Swiss Industrial Power', invoiceNumber: 'SIP-1226', invoiceDate: '2026-12-01', amount: 359900, daysPastDue: 0 },
];

export const INITIAL_INVENTORY: InventoryItem[] = [
  { sku: 'TI-6AL-4V', description: 'Aerospace Grade Titanium Bar Stock', quantity: 1400, unitCost: 220, nrvPerUnit: 255, daysSinceLastMovement: 24 },
  { sku: 'AL-7075-T6', description: 'High-Strength Aluminium Forgings', quantity: 2100, unitCost: 95, nrvPerUnit: 110, daysSinceLastMovement: 42 },
  { sku: 'VALV-M2022', description: 'Legacy Hydraulic Valve Series (Discontinued)', quantity: 620, unitCost: 185, nrvPerUnit: 115, daysSinceLastMovement: 295 },
  { sku: 'SEAL-VITON', description: 'High-Temp Viton O-Ring Kits', quantity: -18, unitCost: 42, nrvPerUnit: 50, daysSinceLastMovement: 11 },
  { sku: 'SPINDLE-H4', description: 'Finished CNC Spindle Assemblies', quantity: 145, unitCost: 675, nrvPerUnit: 890, daysSinceLastMovement: 19 },
];

export const INITIAL_FIXED_ASSETS: FixedAssetItem[] = [
  { assetId: 'FA-101', name: '5-Axis CNC Machining Center #1', category: 'Plant & Machinery', cost: 1450000, residualValue: 150000, usefulLifeYears: 10, method: 'Straight-Line', accumulatedDepOpening: 390000, clientDepRecorded: 130000 },
  { assetId: 'FA-102', name: 'Automated CMM Quality Inspection Unit', category: 'Testing Equipment', cost: 620000, residualValue: 20000, usefulLifeYears: 8, method: 'Straight-Line', accumulatedDepOpening: 150000, clientDepRecorded: 92500 },
  { assetId: 'FA-103', name: 'Factory Solar Microgrid Installation', category: 'Building Improvements', cost: 880000, residualValue: 0, usefulLifeYears: 15, method: 'Straight-Line', accumulatedDepOpening: 117333, clientDepRecorded: 58667 },
  { assetId: 'FA-104', name: 'ERP & CAD Workstation Fleet', category: 'IT Hardware', cost: 240000, residualValue: 0, usefulLifeYears: 4, method: 'Reducing-Balance', accumulatedDepOpening: 120000, clientDepRecorded: 60000 },
];

export const INITIAL_WORKING_PAPERS: WorkingPaper[] = [
  {
    id: 'WP-A100',
    refCode: 'A-100',
    title: 'Audit Planning & ISA 320 Materiality Memorandum',
    isaRef: 'ISA 300 / ISA 320',
    preparerUid: 'staff-priya',
    preparerName: 'Priya Nair, ACCA',
    reviewerUid: 'mgr-marcus',
    reviewerName: 'Marcus Vance, ACA',
    status: 'Reviewed & Approved',
    conclusion: 'Overall materiality set at $48,500 (1.0% of Revenue); Performance Materiality at $33,950.',
    evidenceRefs: ['DOC-TB-2026'],
    reviewNotes: ['Benchmark rationale verified against prior-year volatility.'],
    updatedAt: '2026-12-04',
  },
  {
    id: 'WP-B200',
    refCode: 'B-200',
    title: 'Cash & Bank Reconciliation Lead Schedule',
    isaRef: 'ISA 500 / ISA 505',
    preparerUid: 'staff-priya',
    preparerName: 'Priya Nair, ACCA',
    status: 'Ready for Review',
    conclusion: 'UBS operating account reconciled; $1,250 unrecorded bank fee and $42,800 timing item noted for confirmation.',
    evidenceRefs: ['DOC-BANK-UBS'],
    reviewNotes: [],
    updatedAt: '2026-12-07',
  },
  {
    id: 'WP-C300',
    refCode: 'C-300',
    title: 'Revenue Cut-Off & ISA 240 Manual Journal Testing',
    isaRef: 'ISA 240 / IFRS 15',
    preparerUid: 'staff-priya',
    preparerName: 'Priya Nair, ACCA',
    status: 'Draft',
    conclusion: 'Post-close weekend manual revenue accrual ($145,000, JE-2026-9941) requires shipping proof under IFRS 15.',
    evidenceRefs: ['DOC-INV-1041'],
    reviewNotes: [],
    updatedAt: '2026-12-08',
  },
];

export const INITIAL_FINDINGS: AuditFinding[] = [
  {
    id: 'FND-01',
    title: 'Unverified Post-Close Manual Revenue Accrual (JE-2026-9941)',
    riskClassification: 'High',
    rootCause: 'Manual top-side journal posted on Sunday Dec 6 to Unbilled Revenue Suspense without bill-of-lading delivery proof.',
    financialImpact: 145000,
    proposedAdjustment: 'DR Revenue $145,000 / CR Unbilled Revenue Suspense $145,000 unless IFRS 15 performance obligation satisfaction before cutoff is evidenced.',
    managementResponse: 'Finance Director retrieving signed carrier delivery confirmation from AeroTurbine GmbH.',
    status: 'Management Responded',
    evidenceRef: 'JE-2026-9941 · WP C-300',
  },
  {
    id: 'FND-02',
    title: 'IAS 2 Net Realisable Value Write-Down on Discontinued Valves',
    riskClassification: 'Medium',
    rootCause: '620 units of SKU VALV-M2022 carried at $185 cost despite market NRV dropping to $115 after 295 days without movement.',
    financialImpact: 43400,
    proposedAdjustment: 'DR Inventory Obsolescence Expense $43,400 / CR Inventory Allowance $43,400.',
    managementResponse: 'Agreed — adjustment to be booked in final close.',
    status: 'Open',
    evidenceRef: 'INV-REG-2026 · SKU VALV-M2022',
  },
  {
    id: 'FND-03',
    title: 'Duplicate Freight Supplier Posting & Unrecorded Cutoff Liability',
    riskClassification: 'Medium',
    rootCause: 'Precision Tooling invoice ($18,450) entered twice; Alpine Logistics ($48,200) paid post-cutoff for Nov shipment.',
    financialImpact: 29750,
    proposedAdjustment: 'Reverse duplicate AP $18,450 and accrue $48,200 freight liability (net DR COGS $29,750).',
    managementResponse: 'AP supervisor reviewing batch upload controls.',
    status: 'Open',
    evidenceRef: 'JE-2026-9882 · AP-4',
  },
];

export const INITIAL_DOCUMENTS: DocumentItem[] = [
  {
    id: 'DOC-TB-2026',
    fileName: 'Helvetia_Trial_Balance_FY2026.xlsx',
    documentType: 'Trial Balance',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    sizeBytes: 84210,
    uploadedAt: '2026-12-03 09:14',
    status: 'Approved',
    rawPreviewText:
      'Sheet: TB_2026 | Accounts: 15 | Total Debits: $9,619,000.00 | Total Credits: $9,619,000.00 | Difference: $0.00 | Functional Currency: USD',
    extractedFields: [
      {
        id: 'ef-1',
        fieldLabel: 'Total Trial Balance Debits',
        pageOrSheet: 'Sheet: TB_2026',
        cellOrRow: 'Cell C17',
        originalText: '9,619,000.00',
        normalizedValue: '9619000.00',
        currency: 'USD',
        extractionMethod: 'Spreadsheet Cell Reader',
        confidence: 1.0,
        validationStatus: 'Accepted',
      },
      {
        id: 'ef-2',
        fieldLabel: 'Precision Component Sales Revenue (4000)',
        pageOrSheet: 'Sheet: TB_2026',
        cellOrRow: 'Cell D12',
        originalText: '4,850,000.00',
        normalizedValue: '4850000.00',
        currency: 'USD',
        extractionMethod: 'Spreadsheet Cell Reader',
        confidence: 1.0,
        validationStatus: 'Accepted',
      },
    ],
    linkedWorkingPaperRef: 'A-100',
  },
  {
    id: 'DOC-BANK-UBS',
    fileName: 'UBS_Operating_Statement_Dec2026.pdf',
    documentType: 'Bank Statement',
    mimeType: 'application/pdf',
    sizeBytes: 312400,
    uploadedAt: '2026-12-07 14:22',
    status: 'Validation required',
    rawPreviewText:
      'UBS Switzerland AG · Account CH93 0076 2011 6238 5295 7 · Statement Period: 01 Dec 2026 – 08 Dec 2026\nClosing Balance: USD 302,250.00\n01 Dec | WIRE-8821 AeroTurbine GmbH | +142,000.00\n03 Dec | ACH-4410 SteelCo Materials | -68,500.00\n05 Dec | DEP-9902 AlpenMed Devices | +42,800.00\n07 Dec | UBS-FEE Quarterly Management Fee | -1,250.00',
    extractedFields: [
      {
        id: 'ef-3',
        fieldLabel: 'Closing Bank Balance',
        pageOrSheet: 'Page 1',
        cellOrRow: 'Line 4',
        originalText: 'USD 302,250.00',
        normalizedValue: '302250.00',
        currency: 'USD',
        extractionMethod: 'Deterministic Parser',
        confidence: 0.96,
        validationStatus: 'Pending',
      },
      {
        id: 'ef-4',
        fieldLabel: 'Unrecorded Bank Management Fee',
        pageOrSheet: 'Page 1',
        cellOrRow: 'Line 9',
        originalText: '-1,250.00',
        normalizedValue: '-1250.00',
        currency: 'USD',
        extractionMethod: 'Deterministic Parser',
        confidence: 0.93,
        validationStatus: 'Pending',
      },
    ],
    linkedWorkingPaperRef: 'B-200',
  },
];
