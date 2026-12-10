import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged, deleteUser, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  isFirebaseConfigured,
  signInWithGooglePopup,
  signOutFirebase,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import type { ExchangeRateSnapshot } from '../engines/currency';
import { SAMPLE_FINANCIAL_DATASET, type FinancialDatasetInput } from '../engines/financialAnalysis';
import type { UnifiedReportPayload } from '../engines/exportEngine';
import type { ParsedWorkspaceFile } from '../engines/fileParser';
import {
  parseAuditPackFromFile,
  type AuditPackExtractedCounts,
  type IngestionHealthReport,
  type ParsedAuditPack,
} from '../engines/auditPackParser';
import type {
  StructuredEclBucket,
  StructuredInventoryFixedAsset,
} from '../engines/structuredPdfSchema';
import {
  type AuditClient,
  type AuditEngagement,
  type MaterialityInput,
  type TrialBalanceRow,
  type JournalEntry,
  type PopulationItem,
  type BankTx,
  type ReceivableInvoice,
  type PayableInvoice,
  type InventoryItem,
  type FixedAssetItem,
  type WorkingPaper,
  type AuditFinding,
  type CovenantBreachNote,
} from '../engines/audit';
import {
  INITIAL_CLIENTS,
  INITIAL_ENGAGEMENTS,
  INITIAL_MATERIALITY,
  INITIAL_TRIAL_BALANCE,
  INITIAL_JOURNALS,
  INITIAL_SAMPLING_POPULATION,
  INITIAL_BANK_TXS,
  INITIAL_LEDGER_TXS,
  INITIAL_RECEIVABLES,
  INITIAL_PAYABLES,
  INITIAL_INVENTORY,
  INITIAL_FIXED_ASSETS,
  INITIAL_WORKING_PAPERS,
  INITIAL_FINDINGS,
  INITIAL_DOCUMENTS,
  type DocumentItem,
} from '../data/sampleAuditData';

export interface ActiveCalculatorSnapshot {
  calculatorId: string;
  calculatorName: string;
  currency: string;
  inputs: Record<string, string | number>;
  primaryLabel: string;
  primaryValue: string;
  metrics: { label: string; value: string }[];
  interpretation: string;
  calculatedAt: string;
}

export interface SavedCalculationRecord {
  id: string;
  calculatorId: string;
  calculatorName: string;
  currency: string;
  primaryLabel: string;
  primaryValue: string;
  summary: string;
  inputs: Record<string, string | number>;
  createdAt: string;
}

export interface SavedReportRecord {
  id: string;
  payload: UnifiedReportPayload;
  createdAt: string;
}

export interface AuditEventItem {
  id: string;
  action: string;
  detail: string;
  actor: string;
  timestamp: string;
}

export interface ApiKeyItem {
  id: string;
  label: string;
  prefix: string;
  keyHash: string;
  scopes: string[];
  createdAt: string;
  revoked: boolean;
}

export interface ToastNotice {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

interface WorkspaceContextValue {
  // Auth & Session
  user: User | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  sandboxMode: boolean;
  isAuthorizedWorkspace: boolean;
  enterSandbox: () => void;
  exitSandbox: () => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  deleteAccountAndData: () => Promise<void>;

  // Navigation & Live Context for AI Assistant
  activeRoute: string;
  setActiveRoute: (route: string) => void;
  activeCalculatorContext: ActiveCalculatorSnapshot | null;
  setActiveCalculatorContext: (snap: ActiveCalculatorSnapshot | null) => void;

  // Theme & Currency
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  currency: string;
  setCurrency: (code: string) => void;
  fxSnapshot: ExchangeRateSnapshot | null;
  fxLoading: boolean;
  refreshFxRates: (base?: string) => Promise<void>;

  // Notifications
  toasts: ToastNotice[];
  notify: (tone: ToastNotice['tone'], message: string) => void;
  dismissToast: (id: string) => void;

  // Saved Calculations & History
  savedCalculations: SavedCalculationRecord[];
  saveCalculation: (rec: Omit<SavedCalculationRecord, 'id' | 'createdAt'>) => Promise<void>;
  deleteSavedCalculation: (id: string) => Promise<void>;

  // Saved Reports
  savedReports: SavedReportRecord[];
  saveReport: (payload: UnifiedReportPayload) => Promise<void>;
  deleteSavedReport: (id: string) => Promise<void>;

  // Financial Intelligence Dataset
  financialDataset: FinancialDatasetInput;
  setFinancialDataset: React.Dispatch<React.SetStateAction<FinancialDatasetInput>>;

  // Shared Uploaded Files (PDF, Word, Excel, CSV, TXT)
  uploadedDatasets: ParsedWorkspaceFile[];
  activeUploadedFileId: string | null;
  setActiveUploadedFileId: (id: string | null) => void;
  registerParsedFile: (parsed: ParsedWorkspaceFile) => void;
  removeUploadedDataset: (id: string) => void;

  // Strict File-to-Engagement Binding & Final Fixing State
  engagementDataSource: 'demo' | 'uploaded';
  activeParsedAuditPack: ParsedAuditPack | null;
  activeAuditPackMeta: {
    sourceFileName: string;
    parsedAt: string;
    parseConfidencePct: number;
    extractedCounts: AuditPackExtractedCounts;
    ingestionHealth: IngestionHealthReport;
    parsingNotes: string[];
  } | null;
  bindAuditPackToEngagement: (parsed: ParsedWorkspaceFile) => ParsedAuditPack;
  loadDemoAuditData: () => void;
  appliedFixIds: string[];
  toggleApplyFix: (findingId: string) => void;
  applyAllRecommendedFixes: () => void;
  resetAllFixes: () => void;

  // Professional Audit Suite State
  clients: AuditClient[];
  addClient: (c: Omit<AuditClient, 'id' | 'createdAt'>) => void;
  engagements: AuditEngagement[];
  activeEngagementId: string;
  setActiveEngagementId: (id: string) => void;
  addEngagement: (e: Omit<AuditEngagement, 'id' | 'createdAt'>) => Promise<void>;
  updateEngagement: (id: string, patch: Partial<AuditEngagement>) => void;
  updateEngagementStatus: (id: string, status: AuditEngagement['status']) => void;
  materiality: MaterialityInput;
  setMateriality: React.Dispatch<React.SetStateAction<MaterialityInput>>;
  trialBalance: TrialBalanceRow[];
  setTrialBalance: React.Dispatch<React.SetStateAction<TrialBalanceRow[]>>;
  journals: JournalEntry[];
  setJournals: React.Dispatch<React.SetStateAction<JournalEntry[]>>;
  samplingPop: PopulationItem[];
  bankEndingBalance: number;
  ledgerEndingBalance: number;
  bankConfirmationRef: string;
  restrictedCashAmount: number;
  restrictedCashNote: string;
  bankTxs: BankTx[];
  ledgerTxs: BankTx[];
  receivables: ReceivableInvoice[];
  bookedArAllowance: number;
  setBookedArAllowance: React.Dispatch<React.SetStateAction<number>>;
  eclAgingMatrix: StructuredEclBucket[];
  payables: PayableInvoice[];
  inventory: InventoryItem[];
  inventoryShrinkageAmount: number;
  inventoryIdleWipAmount: number;
  inventoryNotes: string[];
  fixedAssets: FixedAssetItem[];
  inventoryFixedAssets: StructuredInventoryFixedAsset[];
  prematureRdCapitalizationAmount: number;
  fixedAssetNotes: string[];
  covenantBreaches: CovenantBreachNote[];
  engagementRiskMeta?: ParsedAuditPack['engagementRiskMeta'];
  workingPapers: WorkingPaper[];
  setWorkingPapers: React.Dispatch<React.SetStateAction<WorkingPaper[]>>;
  findings: AuditFinding[];
  setFindings: React.Dispatch<React.SetStateAction<AuditFinding[]>>;

  // Document Intelligence
  documents: DocumentItem[];
  setDocuments: React.Dispatch<React.SetStateAction<DocumentItem[]>>;

  // Security & Audit Trail + API Keys
  auditEvents: AuditEventItem[];
  logAuditEvent: (action: string, detail: string) => void;
  apiKeys: ApiKeyItem[];
  addApiKey: (k: ApiKeyItem) => void;
  revokeApiKey: (id: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [sandboxMode, setSandboxMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      localStorage.setItem('calcuaudit_sandbox', '1');
      return true;
    }
    return localStorage.getItem('calcuaudit_sandbox') === '1';
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    return localStorage.getItem('calcuaudit_theme') === 'dark' ? 'dark' : 'light';
  });

  const [currency, setCurrency] = useState<string>(() => {
    if (typeof window === 'undefined') return 'USD';
    return localStorage.getItem('calcuaudit_currency') || 'USD';
  });

  const [fxSnapshot, setFxSnapshot] = useState<ExchangeRateSnapshot | null>(null);
  const [fxLoading, setFxLoading] = useState(false);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const [savedCalculations, setSavedCalculations] = useState<SavedCalculationRecord[]>([]);
  const [savedReports, setSavedReports] = useState<SavedReportRecord[]>([]);
  const [financialDataset, setFinancialDataset] = useState<FinancialDatasetInput>(SAMPLE_FINANCIAL_DATASET);
  const [activeRoute, setActiveRoute] = useState<string>('home');
  const [activeCalculatorContext, setActiveCalculatorContext] = useState<ActiveCalculatorSnapshot | null>(null);
  const [uploadedDatasets, setUploadedDatasets] = useState<ParsedWorkspaceFile[]>([]);
  const [activeUploadedFileId, setActiveUploadedFileId] = useState<string | null>(null);

  const [engagementDataSource, setEngagementDataSource] = useState<'demo' | 'uploaded'>('demo');
  const [activeParsedAuditPack, setActiveParsedAuditPack] = useState<ParsedAuditPack | null>(null);
  const [activeAuditPackMeta, setActiveAuditPackMeta] = useState<WorkspaceContextValue['activeAuditPackMeta']>(null);
  const [appliedFixIds, setAppliedFixIds] = useState<string[]>([]);

  const [clients, setClients] = useState<AuditClient[]>(INITIAL_CLIENTS);
  const [engagements, setEngagements] = useState<AuditEngagement[]>(INITIAL_ENGAGEMENTS);
  const [activeEngagementId, setActiveEngagementId] = useState<string>(INITIAL_ENGAGEMENTS[0].id);
  const [materiality, setMateriality] = useState<MaterialityInput>(INITIAL_MATERIALITY);
  const [trialBalance, setTrialBalance] = useState<TrialBalanceRow[]>(INITIAL_TRIAL_BALANCE);
  const [journals, setJournals] = useState<JournalEntry[]>(INITIAL_JOURNALS);
  const [samplingPop, setSamplingPop] = useState<PopulationItem[]>(INITIAL_SAMPLING_POPULATION);
  const [bankEndingBalance, setBankEndingBalance] = useState<number>(302250);
  const [ledgerEndingBalance, setLedgerEndingBalance] = useState<number>(310000);
  const [bankConfirmationRef, setBankConfirmationRef] = useState<string>('');
  const [restrictedCashAmount, setRestrictedCashAmount] = useState<number>(0);
  const [restrictedCashNote, setRestrictedCashNote] = useState<string>('');
  const [bankTxs, setBankTxs] = useState<BankTx[]>(INITIAL_BANK_TXS);
  const [ledgerTxs, setLedgerTxs] = useState<BankTx[]>(INITIAL_LEDGER_TXS);
  const [receivables, setReceivables] = useState<ReceivableInvoice[]>(INITIAL_RECEIVABLES);
  const [bookedArAllowance, setBookedArAllowance] = useState<number>(22000);
  const [eclAgingMatrix, setEclAgingMatrix] = useState<StructuredEclBucket[]>([]);
  const [payables, setPayables] = useState<PayableInvoice[]>(INITIAL_PAYABLES);
  const [inventory, setInventory] = useState<InventoryItem[]>(INITIAL_INVENTORY);
  const [inventoryShrinkageAmount, setInventoryShrinkageAmount] = useState<number>(0);
  const [inventoryIdleWipAmount, setInventoryIdleWipAmount] = useState<number>(0);
  const [inventoryNotes, setInventoryNotes] = useState<string[]>([]);
  const [fixedAssets, setFixedAssets] = useState<FixedAssetItem[]>(INITIAL_FIXED_ASSETS);
  const [inventoryFixedAssets, setInventoryFixedAssets] = useState<StructuredInventoryFixedAsset[]>([]);
  const [prematureRdCapitalizationAmount, setPrematureRdCapitalizationAmount] = useState<number>(0);
  const [fixedAssetNotes, setFixedAssetNotes] = useState<string[]>([]);
  const [covenantBreaches, setCovenantBreaches] = useState<CovenantBreachNote[]>([]);
  const [engagementRiskMeta, setEngagementRiskMeta] = useState<ParsedAuditPack['engagementRiskMeta']>(undefined);
  const [workingPapers, setWorkingPapers] = useState<WorkingPaper[]>(INITIAL_WORKING_PAPERS);
  const [findings, setFindings] = useState<AuditFinding[]>(INITIAL_FINDINGS);
  const [documents, setDocuments] = useState<DocumentItem[]>(INITIAL_DOCUMENTS);
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);

  const notify = useCallback((tone: ToastNotice['tone'], message: string) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Sync light/dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('calcuaudit_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('calcuaudit_currency', currency);
  }, [currency]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const refreshFxRates = useCallback(async (base = 'USD') => {
    setFxLoading(true);
    try {
      const res = await fetch(`/api/currency/rates?base=${encodeURIComponent(base)}`);
      const data = (await res.json()) as ExchangeRateSnapshot;
      setFxSnapshot(data);
    } catch {
      setFxSnapshot({
        base,
        rates: {},
        source: 'Unavailable',
        asOfDate: 'N/A',
        fetchedAt: new Date().toISOString(),
        isLive: false,
        isStale: true,
        warning: 'Unable to reach server FX endpoint. Enter a verified manual rate.',
      });
    } finally {
      setFxLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshFxRates('USD');
  }, [refreshFxRates]);

  const logAuditEvent = useCallback(
    (action: string, detail: string) => {
      const actor = user?.email || (sandboxMode ? 'Sandbox Session' : 'Visitor');
      const evt: AuditEventItem = {
        id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        action,
        detail,
        actor,
        timestamp: new Date().toISOString(),
      };
      setAuditEvents((prev) => [evt, ...prev.slice(0, 49)]);

      if (user) {
        const ref = doc(db, 'auditEvents', evt.id);
        void setDoc(ref, {
          ownerId: user.uid,
          action: action.slice(0, 100),
          detail: detail.slice(0, 500),
          createdAt: serverTimestamp(),
        }).catch(() => {
          // Non-blocking audit log write
        });
      }
    },
    [user, sandboxMode]
  );

  // Hydrate authenticated user data from Firestore (bounded queries)
  const loadUserCloudData = useCallback(async (u: User) => {
    try {
      // Create or update private user profile without mutating immutable fields
      const userRef = doc(db, 'users', u.uid);
      const existingSnap = await getDoc(userRef);
      if (!existingSnap.exists()) {
        await setDoc(userRef, {
          ownerId: u.uid,
          displayName: (u.displayName || 'CalcuAudit Member').slice(0, 120),
          email: (u.email || '').slice(0, 254),
          photoURL: (u.photoURL || '').slice(0, 500),
          defaultCurrency: currency,
          planTier: 'Free',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(userRef, {
          displayName: (u.displayName || 'CalcuAudit Member').slice(0, 120),
          email: (u.email || '').slice(0, 254),
          photoURL: (u.photoURL || '').slice(0, 500),
          defaultCurrency: currency,
          updatedAt: serverTimestamp(),
        });
      }

      const calcQ = query(collection(db, 'savedCalculations'), where('ownerId', '==', u.uid), limit(50));
      const calcSnap = await getDocs(calcQ);
      const loadedCalcs: SavedCalculationRecord[] = calcSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          calculatorId: String(data.calculatorId || ''),
          calculatorName: String(data.calculatorName || ''),
          currency: String(data.currency || 'USD'),
          primaryLabel: String(data.primaryLabel || ''),
          primaryValue: String(data.primaryValue || ''),
          summary: String(data.summary || ''),
          inputs: {},
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
        };
      });
      setSavedCalculations(loadedCalcs);

      const repQ = query(collection(db, 'savedReports'), where('ownerId', '==', u.uid), limit(50));
      const repSnap = await getDocs(repQ);
      const loadedReps: SavedReportRecord[] = repSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
          payload: {
            reportType: String(data.reportType || 'Report'),
            title: String(data.title || 'Saved Report'),
            organization: String(data.organization || ''),
            reportingPeriod: 'Current Period',
            currency: String(data.currency || 'USD'),
            generatedDate: data.createdAt?.toDate ? data.createdAt.toDate().toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
            reviewStatus: (data.reviewStatus || 'Draft — Unreviewed') as UnifiedReportPayload['reviewStatus'],
            executiveSummary: String(data.executiveSummary || ''),
            purpose: 'Saved CalcuAudit Report',
            methodology: 'Deterministic CalcuAudit computation',
            keyMetrics: [],
          },
        };
      });
      setSavedReports(loadedReps);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'savedCalculations');
    }
  }, [currency]);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setSandboxMode(false);
        void loadUserCloudData(firebaseUser);
      }
    });
    return unsub;
  }, [loadUserCloudData]);

  const registerParsedFile = useCallback(
    (parsed: ParsedWorkspaceFile) => {
      setUploadedDatasets((prev) => [parsed, ...prev.filter((f) => f.id !== parsed.id)]);
      setActiveUploadedFileId(parsed.id);
      const docItem: DocumentItem = {
        id: parsed.id,
        fileName: parsed.fileName,
        documentType: parsed.documentType,
        mimeType: parsed.mimeType,
        sizeBytes: parsed.sizeBytes,
        uploadedAt: parsed.uploadedAt,
        status: parsed.extractedFields.length > 0 ? 'Validation required' : 'Extracted',
        rawPreviewText: parsed.rawText,
        extractedFields: parsed.extractedFields,
      };
      setDocuments((prev) => [docItem, ...prev.filter((d) => d.id !== docItem.id)]);
      logAuditEvent(
        'FILE_UPLOADED',
        `${parsed.fileName} (${parsed.ext.toUpperCase()}, ${parsed.rows.length} rows, ${parsed.extractedFields.length} fields)`
      );
    },
    [logAuditEvent]
  );

  const removeUploadedDataset = useCallback((id: string) => {
    setUploadedDatasets((prev) => prev.filter((f) => f.id !== id));
    setActiveUploadedFileId((cur) => (cur === id ? null : cur));
  }, []);

  // STRICT SINGLE-SOURCE-OF-TRUTH AUDIT PACK BINDING (ZERO STALE DEMO OR PRIOR-RUN LEAKAGE)
  const bindAuditPackToEngagement = useCallback(
    (parsed: ParsedWorkspaceFile): ParsedAuditPack => {
      // Purge any cached prior-run audit/financial state in localStorage while preserving UI preferences
      if (typeof window !== 'undefined') {
        try {
          const preserved = new Set(['calcuaudit_theme', 'calcuaudit_currency', 'calcuaudit_sandbox']);
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const key = localStorage.key(i);
            if (key && key.startsWith('calcuaudit_') && !preserved.has(key)) {
              localStorage.removeItem(key);
            }
          }
        } catch {
          // Ignore storage restrictions inside sandboxed iframes
        }
      }

      const pack = parseAuditPackFromFile(parsed);

      // Atomically replace active engagement & all subledgers so NO demo or prior-run rows remain
      setClients([pack.client]);
      setEngagements([pack.engagement]);
      setActiveEngagementId(pack.engagement.id);
      setMateriality(pack.materiality);
      setTrialBalance(pack.trialBalance);
      setJournals(pack.journals);
      setSamplingPop(pack.samplingPop);
      setBankEndingBalance(pack.bankEndingBalance);
      setLedgerEndingBalance(pack.ledgerEndingBalance);
      setBankConfirmationRef(pack.bankConfirmationRef || '');
      setRestrictedCashAmount(pack.restrictedCashAmount);
      setRestrictedCashNote(pack.restrictedCashNote);
      setBankTxs(pack.bankTxs);
      setLedgerTxs(pack.ledgerTxs);
      setReceivables(pack.receivables);
      setBookedArAllowance(pack.bookedArAllowance);
      setEclAgingMatrix(pack.eclAgingMatrix || []);
      setPayables(pack.payables);
      setInventory(pack.inventory);
      setInventoryShrinkageAmount(pack.inventoryShrinkageAmount);
      setInventoryIdleWipAmount(pack.inventoryIdleWipAmount);
      setInventoryNotes(pack.inventoryNotes);
      setFixedAssets(pack.fixedAssets);
      setInventoryFixedAssets(pack.inventoryFixedAssets || []);
      setPrematureRdCapitalizationAmount(pack.prematureRdCapitalizationAmount);
      setFixedAssetNotes(pack.fixedAssetNotes);
      setCovenantBreaches(pack.covenantBreaches);
      setEngagementRiskMeta(pack.engagementRiskMeta);
      setWorkingPapers(pack.workingPapers);
      setFindings(pack.findings);
      setAppliedFixIds(
        pack.findings.filter((f) => f.isBooked || f.status === 'Adjusted').map((f) => f.id)
      );
      setEngagementDataSource('uploaded');
      setActiveParsedAuditPack(pack);
      setActiveAuditPackMeta({
        sourceFileName: pack.sourceFileName,
        parsedAt: pack.parsedAt,
        parseConfidencePct: pack.parseConfidencePct,
        extractedCounts: pack.extractedCounts,
        ingestionHealth: pack.ingestionHealth,
        parsingNotes: pack.parsingNotes,
      });

      if (pack.engagement.reportingCurrency) {
        setCurrency(pack.engagement.reportingCurrency);
      }

      // Strictly replace Financial Analysis dataset from parsed Trial Balance (ZERO stale demo leakage!)
      if (pack.trialBalance.length > 0) {
        setFinancialDataset(pack.financialDataset);
      }

      logAuditEvent(
        'AUDIT_PACK_BOUND',
        `Bound "${pack.sourceFileName}" -> ${pack.client.name} (${pack.engagement.reference}, ${pack.extractedCounts.trialBalanceRows} TB rows, ${pack.extractedCounts.findings} findings, ${pack.extractedCounts.structuredAjes} AJEs)`
      );
      return pack;
    },
    [logAuditEvent]
  );

  const loadDemoAuditData = useCallback(() => {
    setClients(INITIAL_CLIENTS);
    setEngagements(INITIAL_ENGAGEMENTS);
    setActiveEngagementId(INITIAL_ENGAGEMENTS[0].id);
    setMateriality(INITIAL_MATERIALITY);
    setTrialBalance(INITIAL_TRIAL_BALANCE);
    setJournals(INITIAL_JOURNALS);
    setSamplingPop(INITIAL_SAMPLING_POPULATION);
    setBankEndingBalance(302250);
    setLedgerEndingBalance(310000);
    setBankConfirmationRef('');
    setRestrictedCashAmount(0);
    setRestrictedCashNote('');
    setBankTxs(INITIAL_BANK_TXS);
    setLedgerTxs(INITIAL_LEDGER_TXS);
    setReceivables(INITIAL_RECEIVABLES);
    setBookedArAllowance(22000);
    setEclAgingMatrix([]);
    setPayables(INITIAL_PAYABLES);
    setInventory(INITIAL_INVENTORY);
    setInventoryShrinkageAmount(0);
    setInventoryIdleWipAmount(0);
    setInventoryNotes([]);
    setFixedAssets(INITIAL_FIXED_ASSETS);
    setInventoryFixedAssets([]);
    setPrematureRdCapitalizationAmount(0);
    setFixedAssetNotes([]);
    setCovenantBreaches([]);
    setEngagementRiskMeta(undefined);
    setWorkingPapers(INITIAL_WORKING_PAPERS);
    setFindings(INITIAL_FINDINGS);
    setAppliedFixIds([]);
    setEngagementDataSource('demo');
    setActiveParsedAuditPack(null);
    setActiveAuditPackMeta(null);
    setFinancialDataset(SAMPLE_FINANCIAL_DATASET);
    notify('info', 'Loaded Helvetia Precision Components AG demo engagement.');
    logAuditEvent('DEMO_DATA_LOADED', 'Restored sample audit engagement (AUD-2026-HPC-01)');
  }, [notify, logAuditEvent]);

  const toggleApplyFix = useCallback(
    (findingId: string) => {
      setAppliedFixIds((prev) => {
        const exists = prev.includes(findingId);
        const next = exists ? prev.filter((id) => id !== findingId) : [...prev, findingId];
        setFindings((curFindings) =>
          curFindings.map((f) =>
            f.id === findingId
              ? { ...f, status: exists ? 'Open' : 'Adjusted', isBooked: !exists }
              : f
          )
        );
        logAuditEvent(
          exists ? 'AUDIT_FIX_REVERTED' : 'AUDIT_FIX_APPLIED',
          `${exists ? 'Reverted' : 'Applied'} remediation fix for ${findingId}`
        );
        return next;
      });
    },
    [logAuditEvent]
  );

  const applyAllRecommendedFixes = useCallback(() => {
    const allIds = findings.map((f) => f.id);
    setAppliedFixIds(allIds);
    setFindings((prev) => prev.map((f) => ({ ...f, status: 'Adjusted', isBooked: true })));
    notify('success', `Applied all ${allIds.length} recommended audit fix(es) to Fixed Trial Balance.`);
    logAuditEvent('AUDIT_FIX_ALL_APPLIED', `Applied ${allIds.length} recommended fixes in Final Fixing Studio`);
  }, [findings, notify, logAuditEvent]);

  const resetAllFixes = useCallback(() => {
    setAppliedFixIds([]);
    setFindings((prev) => prev.map((f) => ({ ...f, status: 'Open', isBooked: false })));
    notify('info', 'Reset all applied audit fixes to original unadjusted state.');
    logAuditEvent('AUDIT_FIX_RESET', 'Reset all applied fixes in Final Fixing Studio');
  }, [notify, logAuditEvent]);

  const signInWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const signedIn = await signInWithGooglePopup();
      setUser(signedIn);
      setSandboxMode(false);
      localStorage.removeItem('calcuaudit_sandbox');
      notify('success', `Signed in as ${signedIn.displayName || signedIn.email}`);
      logAuditEvent('AUTH_GOOGLE_SIGN_IN', `Authenticated via Google Sign-In (${signedIn.email})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setAuthError(msg);
      notify('error', `Google sign-in failed: ${msg}`);
    } finally {
      setAuthLoading(false);
    }
  }, [notify, logAuditEvent]);

  const signOutUser = useCallback(async () => {
    try {
      logAuditEvent('AUTH_SIGN_OUT', 'User signed out cleanly');
      await signOutFirebase();
      setUser(null);
      setSavedCalculations([]);
      setSavedReports([]);
      notify('info', 'Signed out securely.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Sign-out failed.');
    }
  }, [notify, logAuditEvent]);

  const deleteAccountAndData = useCallback(async () => {
    if (!user) return;
    try {
      for (const c of savedCalculations) {
        await deleteDoc(doc(db, 'savedCalculations', c.id));
      }
      for (const r of savedReports) {
        await deleteDoc(doc(db, 'savedReports', r.id));
      }
      await deleteDoc(doc(db, 'users', user.uid));
      await deleteUser(user);
      setUser(null);
      setSavedCalculations([]);
      setSavedReports([]);
      notify('info', 'Account and associated cloud records deleted.');
    } catch (err) {
      notify(
        'error',
        err instanceof Error
          ? `Account deletion requires recent authentication: ${err.message}`
          : 'Account deletion failed.'
      );
    }
  }, [user, savedCalculations, savedReports, notify]);

  const enterSandbox = useCallback(() => {
    setSandboxMode(true);
    localStorage.setItem('calcuaudit_sandbox', '1');
    notify('info', 'Interactive Sandbox active (local browser session — sign in with Google for cloud sync).');
  }, [notify]);

  const exitSandbox = useCallback(() => {
    setSandboxMode(false);
    localStorage.removeItem('calcuaudit_sandbox');
  }, []);

  const saveCalculation = useCallback(
    async (rec: Omit<SavedCalculationRecord, 'id' | 'createdAt'>) => {
      const id = `calc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const full: SavedCalculationRecord = {
        ...rec,
        id,
        createdAt: new Date().toISOString(),
      };
      setSavedCalculations((prev) => [full, ...prev]);

      if (user) {
        try {
          await setDoc(doc(db, 'savedCalculations', id), {
            ownerId: user.uid,
            calculatorId: rec.calculatorId.slice(0, 80),
            calculatorName: rec.calculatorName.slice(0, 120),
            currency: rec.currency.slice(0, 3),
            primaryLabel: rec.primaryLabel.slice(0, 120),
            primaryValue: rec.primaryValue.slice(0, 120),
            summary: rec.summary.slice(0, 1200),
            createdAt: serverTimestamp(),
          });
          notify('success', `Saved "${rec.calculatorName}" to your CalcuAudit cloud account.`);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `savedCalculations/${id}`);
        }
      } else {
        notify('success', `Saved "${rec.calculatorName}" to current session history.`);
      }
      logAuditEvent('CALCULATION_SAVED', `${rec.calculatorName}: ${rec.primaryValue}`);
    },
    [user, notify, logAuditEvent]
  );

  const deleteSavedCalculation = useCallback(
    async (id: string) => {
      setSavedCalculations((prev) => prev.filter((c) => c.id !== id));
      if (user) {
        try {
          await deleteDoc(doc(db, 'savedCalculations', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `savedCalculations/${id}`);
        }
      }
      notify('info', 'Removed saved calculation.');
    },
    [user, notify]
  );

  const saveReport = useCallback(
    async (payload: UnifiedReportPayload) => {
      const id = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const rec: SavedReportRecord = { id, payload, createdAt: new Date().toISOString() };
      setSavedReports((prev) => [rec, ...prev]);

      if (user) {
        try {
          await setDoc(doc(db, 'savedReports', id), {
            ownerId: user.uid,
            reportType: payload.reportType.slice(0, 100),
            title: payload.title.slice(0, 160),
            organization: payload.organization.slice(0, 160),
            currency: payload.currency.slice(0, 3),
            reviewStatus: payload.reviewStatus,
            executiveSummary: payload.executiveSummary.slice(0, 3000),
            createdAt: serverTimestamp(),
          });
          notify('success', `Report "${payload.title}" saved to your cloud account.`);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `savedReports/${id}`);
        }
      } else {
        notify('success', `Report "${payload.title}" saved to local session.`);
      }
      logAuditEvent('REPORT_SAVED', `${payload.reportType}: ${payload.title}`);
    },
    [user, notify, logAuditEvent]
  );

  const deleteSavedReport = useCallback(
    async (id: string) => {
      setSavedReports((prev) => prev.filter((r) => r.id !== id));
      if (user) {
        try {
          await deleteDoc(doc(db, 'savedReports', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `savedReports/${id}`);
        }
      }
      notify('info', 'Deleted saved report.');
    },
    [user, notify]
  );

  const addClient = useCallback(
    (c: Omit<AuditClient, 'id' | 'createdAt'>) => {
      const created: AuditClient = {
        ...c,
        id: `cli_${Date.now()}`,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      setClients((prev) => [created, ...prev]);
      notify('success', `Client "${created.name}" created.`);
      logAuditEvent('AUDIT_CLIENT_CREATED', created.name);
    },
    [notify, logAuditEvent]
  );

  const addEngagement = useCallback(
    async (e: Omit<AuditEngagement, 'id' | 'createdAt'>) => {
      const id = `eng_${Date.now()}`;
      const created: AuditEngagement = {
        ...e,
        id,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      setEngagements((prev) => [created, ...prev]);
      setActiveEngagementId(id);

      if (user) {
        try {
          await setDoc(doc(db, 'auditEngagements', id), {
            ownerId: user.uid,
            reference: created.reference.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64),
            clientName: created.clientName.slice(0, 160),
            reportingPeriodEnd: created.reportingPeriodEnd.slice(0, 20),
            reportingCurrency: created.reportingCurrency.slice(0, 3),
            status: created.status,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `auditEngagements/${id}`);
        }
      }
      notify('success', `Engagement ${created.reference} created.`);
      logAuditEvent('AUDIT_ENGAGEMENT_CREATED', `${created.reference} (${created.clientName})`);
    },
    [user, notify, logAuditEvent]
  );

  const updateEngagement = useCallback(
    (id: string, patch: Partial<AuditEngagement>) => {
      setEngagements((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
      if (patch.clientName) {
        setClients((prev) =>
          prev.map((c, idx) => (idx === 0 ? { ...c, name: patch.clientName! } : c))
        );
      }
      if (patch.reportingCurrency) {
        setCurrency(patch.reportingCurrency);
      }
      logAuditEvent('AUDIT_ENGAGEMENT_UPDATED', `Updated engagement metadata for ${id}`);
    },
    [logAuditEvent]
  );

  const updateEngagementStatus = useCallback(
    (id: string, status: AuditEngagement['status']) => {
      setEngagements((prev) => prev.map((e) => (e.id === id ? { ...e, status } : e)));
      logAuditEvent('AUDIT_ENGAGEMENT_STATUS', `Engagement ${id} transitioned to ${status}`);
    },
    [logAuditEvent]
  );

  const addApiKey = useCallback(
    (k: ApiKeyItem) => {
      setApiKeys((prev) => [k, ...prev]);
      logAuditEvent('API_KEY_CREATED', `${k.label} (${k.prefix}...)`);
    },
    [logAuditEvent]
  );

  const revokeApiKey = useCallback(
    (id: string) => {
      setApiKeys((prev) => prev.map((k) => (k.id === id ? { ...k, revoked: true } : k)));
      notify('info', 'API key revoked.');
      logAuditEvent('API_KEY_REVOKED', `Key ${id} revoked`);
    },
    [notify, logAuditEvent]
  );

  return (
    <WorkspaceContext.Provider
      value={{
        user,
        authReady,
        authLoading,
        authError,
        sandboxMode,
        isAuthorizedWorkspace: Boolean(user) || sandboxMode,
        enterSandbox,
        exitSandbox,
        signInWithGoogle,
        signOutUser,
        deleteAccountAndData,
        activeRoute,
        setActiveRoute,
        activeCalculatorContext,
        setActiveCalculatorContext,
        theme,
        toggleTheme,
        currency,
        setCurrency,
        fxSnapshot,
        fxLoading,
        refreshFxRates,
        toasts,
        notify,
        dismissToast,
        savedCalculations,
        saveCalculation,
        deleteSavedCalculation,
        savedReports,
        saveReport,
        deleteSavedReport,
        financialDataset,
        setFinancialDataset,
        uploadedDatasets,
        activeUploadedFileId,
        setActiveUploadedFileId,
        registerParsedFile,
        removeUploadedDataset,
        engagementDataSource,
        activeParsedAuditPack,
        activeAuditPackMeta,
        bindAuditPackToEngagement,
        loadDemoAuditData,
        appliedFixIds,
        toggleApplyFix,
        applyAllRecommendedFixes,
        resetAllFixes,
        clients,
        addClient,
        engagements,
        activeEngagementId,
        setActiveEngagementId,
        addEngagement,
        updateEngagement,
        updateEngagementStatus,
        materiality,
        setMateriality,
        trialBalance,
        setTrialBalance,
        journals,
        setJournals,
        samplingPop,
        bankEndingBalance,
        ledgerEndingBalance,
        bankConfirmationRef,
        restrictedCashAmount,
        restrictedCashNote,
        bankTxs,
        ledgerTxs,
        receivables,
        bookedArAllowance,
        setBookedArAllowance,
        eclAgingMatrix,
        payables,
        inventory,
        inventoryShrinkageAmount,
        inventoryIdleWipAmount,
        inventoryNotes,
        fixedAssets,
        inventoryFixedAssets,
        prematureRdCapitalizationAmount,
        fixedAssetNotes,
        covenantBreaches,
        engagementRiskMeta,
        workingPapers,
        setWorkingPapers,
        findings,
        setFindings,
        documents,
        setDocuments,
        auditEvents,
        logAuditEvent,
        apiKeys,
        addApiKey,
        revokeApiKey,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
