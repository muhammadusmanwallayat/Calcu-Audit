// ============================================================================
// CALCUAUDIT — BROWSER-LOCAL INDEXEDDB VAULT + "CLEAR ALL DATA" (PART 7)
// All financial data stays strictly inside the user's browser unless explicitly
// saved locally in IndexedDB. Zero server uploads for calculation state.
// ============================================================================

const DB_NAME = 'CalcuAuditLocalVault';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';

export interface SavedLocalProject {
  id: string;
  entityName: string;
  fiscalPeriod: string;
  updatedAt: string;
  payloadJson: string;
}

function openVault(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local IndexedDB vault.'));
  });
}

export async function saveProjectLocally(project: SavedLocalProject): Promise<void> {
  const db = await openVault();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(project);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save project locally.'));
    };
  });
}

export async function listLocalProjects(): Promise<SavedLocalProject[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openVault();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => {
      db.close();
      resolve((req.result as SavedLocalProject[]) || []);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to list local projects.'));
    };
  });
}

export async function clearAllLocalData(): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      const keysToClear: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && (k.startsWith('calcuaudit_') || k.startsWith('ca_mapping_'))) {
          keysToClear.push(k);
        }
      }
      keysToClear.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // ignore storage errors
    }
  }
  if (typeof indexedDB !== 'undefined') {
    await new Promise<void>((resolve) => {
      const del = indexedDB.deleteDatabase(DB_NAME);
      del.onsuccess = () => resolve();
      del.onerror = () => resolve();
      del.onblocked = () => resolve();
    });
  }
}
