import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type {
  Branch,
  Category,
  Customer,
  Dataset,
  Employee,
  Expense,
  OutboxOp,
  Payment,
  Product,
  QueuedOp,
  SalePayload,
  Settings,
  StockMovement,
  SyncResponse,
} from '../types';
import { ApiError, api, getOfflineSession, refreshOfflineCredentialUser, storeOfflineCredential, syncRequest, verifyOfflineLogin } from '../lib/auth';
import { addToDraftCart, type CartLine } from '../lib/cart';
import {
  DATA_STORES,
  clearMirror,
  clearOutbox,
  countOutbox,
  deleteMeta,
  deleteOutbox,
  getMeta,
  getOutbox,
  hardResetLocal,
  loadMirror,
  putOutbox,
  putRecords,
  saveExpenseLocally,
  saveLocalBackup,
  saveSaleLocally,
  setMeta,
} from '../lib/localDb';
import { round3, uuid } from '../lib/utils';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  tone?: 'danger' | 'primary';
}

interface ConfirmState {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

export interface StockMovementInput {
  product: Product;
  type: 'in' | 'out' | 'adjustment';
  qty?: number;
  targetStock?: number;
  note: string;
  reference?: string;
}

interface AppContextValue {
  ready: boolean;
  user: Employee | null;
  data: Dataset;
  currentBranchId: string;
  setCurrentBranch: (id: string) => void;
  online: boolean;
  syncing: boolean;
  pendingCount: number;
  lastSync: number | null;
  syncError: string | null;
  login: (username: string, password: string) => Promise<void>;
  register: (storeName: string, name: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  syncNow: (announce?: boolean) => Promise<void>;
  reloadLocal: () => Promise<void>;
  toast: (message: string, type?: ToastType) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  passwordDialogOpen: boolean;
  setPasswordDialogOpen: (open: boolean) => void;
  updateCurrentUser: (patch: Partial<Employee>) => void;
  // mutations
  saveBranch: (branch: Branch) => Promise<void>;
  deleteBranch: (id: string) => Promise<void>;
  saveProduct: (product: Product, initialStock?: number) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  setProductBarcode: (id: string, barcode: string) => Promise<void>;
  saveCategory: (category: Category) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  saveCustomer: (customer: Customer) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  createSale: (payload: SalePayload, updatedProducts: Product[]) => Promise<void>;
  createStockMovement: (input: StockMovementInput) => Promise<void>;
  saveExpense: (expense: Expense, payment: Payment) => Promise<void>;
  deleteExpense: (expenseId: string, paymentId: string) => Promise<void>;
  saveManualPayment: (payment: Payment) => Promise<void>;
  deleteManualPayment: (payment: Payment) => Promise<void>;
  addProductToCart: (productId: string, qty?: number) => CartLine[];
}

const AppContext = createContext<AppContextValue | null>(null);

const DEFAULT_SETTINGS: Settings = {
  id: 'main',
  storeName: "Mening do'konim",
  address: '',
  phone: '',
  receiptFooter: 'Xaridingiz uchun rahmat! Yana kelib turing.',
  updatedAt: new Date(0).toISOString(),
};

const EMPTY_DATA: Dataset = {
  settings: DEFAULT_SETTINGS,
  branches: [],
  categories: [],
  products: [],
  customers: [],
  employees: [],
  sales: [],
  saleItems: [],
  expenses: [],
  payments: [],
  stockMovements: [],
};

const CHANGED_STORES = new Set<string>(['settings', ...DATA_STORES]);
const mainBranchIdFor = (storeId: string) => `br-main-${storeId}`;

async function applyChanges(changes: Record<string, unknown[]> | undefined): Promise<void> {
  if (!changes) return;
  for (const [entity, rows] of Object.entries(changes)) {
    if (!CHANGED_STORES.has(entity) || !Array.isArray(rows) || rows.length === 0) continue;
    await putRecords(entity, rows as Record<string, unknown>[]);
  }
}

let opCounter = 0;
function nextOpId(): string {
  opCounter = (opCounter + 1) % 1296;
  return `${Date.now().toString(36).padStart(9, '0')}-${opCounter.toString(36).padStart(2, '0')}-${uuid().slice(0, 8)}`;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<Employee | null>(null);
  const [data, setData] = useState<Dataset>(EMPTY_DATA);
  const [currentBranchId, setCurrentBranchId] = useState<string>('');
  const [online, setOnline] = useState<boolean>(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  const userRef = useRef<Employee | null>(null);
  const syncingRef = useRef(false);
  const syncQueuedRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const syncNowRef = useRef<(announce?: boolean) => Promise<void>>(async () => {});
  const sessionGenRef = useRef(0);
  const toastIdRef = useRef(0);
  const branchRef = useRef('');
  const backupBusyRef = useRef(false);

  const resolveBranchId = useCallback(() => {
    return branchRef.current || mainBranchIdFor(userRef.current?.storeId ?? '');
  }, []);

  const toast = useCallback((message: string, type: ToastType = 'info') => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ options, resolve });
    });
  }, []);

  const closeConfirm = useCallback(
    (result: boolean) => {
      setConfirmState((prev) => {
        if (prev) prev.resolve(result);
        return null;
      });
    },
    []
  );

  const refreshPending = useCallback(async () => {
    try {
      setPendingCount(await countOutbox());
    } catch {
      // ignore
    }
  }, []);

  const reloadLocal = useCallback(async () => {
    const d = await loadMirror();
    setData(d);
    setPendingCount(await countOutbox());

    // Joriy filialni saqlab qolamiz; mavjud bo'lmasa birinchi faol filialni olamiz.
    const activeBranches = d.branches.filter((b) => !b.deletedAt);
    const storeKey = `currentBranchId:${userRef.current?.storeId ?? d.settings.id}`;
    const savedBranch = await getMeta<string | null>(storeKey, null).catch(() => null);
    const pick =
      (branchRef.current && activeBranches.some((b) => b.id === branchRef.current) ? branchRef.current : '') ||
      (savedBranch && activeBranches.some((b) => b.id === savedBranch) ? savedBranch : '') ||
      activeBranches.find((b) => b.isActive)?.id ||
      activeBranches[0]?.id ||
      '';
    if (pick && pick !== branchRef.current) {
      branchRef.current = pick;
      setCurrentBranchId(pick);
    }

    // Kuniga bir marta qurilmadagi avtomatik zaxira nusxasini yangilaymiz.
    if (!backupBusyRef.current && (d.products.length > 0 || d.sales.length > 0)) {
      const last = await getMeta<number>('lastLocalBackupAt', 0).catch(() => 0);
      if (Date.now() - (Number(last) || 0) > 24 * 60 * 60 * 1000) {
        backupBusyRef.current = true;
        try {
          const saved = await saveLocalBackup(d);
          if (saved) await setMeta('lastLocalBackupAt', Date.now());
        } finally {
          backupBusyRef.current = false;
        }
      }
    }
    const cur = userRef.current;
    if (cur) {
      const fresh = d.employees.find((e) => e.id === cur.id);
      if (fresh && !fresh.deletedAt && fresh.isActive) {
        // Parol almashtirilgach, eski ko'zgu ma'lumoti "vaqtinchalik parol" bayrog'ini qaytarib
        // qo'ymasligi uchun u faqat joriy sessiyada ham o'rnatilgan bo'lsa saqlanadi.
        const next: Employee = { ...fresh, mustChangePassword: fresh.mustChangePassword && cur.mustChangePassword };
        if (
          next.name !== cur.name ||
          next.username !== cur.username ||
          next.role !== cur.role ||
          next.allowedDiscountPercent !== cur.allowedDiscountPercent ||
          next.mustChangePassword !== cur.mustChangePassword ||
          next.phone !== cur.phone
        ) {
          userRef.current = next;
          setUser(next);
          void refreshOfflineCredentialUser(next);
        }
      }
    }
  }, []);

  const expireSession = useCallback(
    async (message = 'Sessiya muddati tugadi. Iltimos, qayta kiring.') => {
      if (!userRef.current) return;
      sessionGenRef.current += 1;
      userRef.current = null;
      setUser(null);
      setSyncError(null);
      setSyncing(false);
      syncingRef.current = false;
      await deleteMeta('currentUserId').catch(() => undefined);
      setPendingCount(await countOutbox().catch(() => 0));
      toast(message, 'error');
    },
    [toast]
  );

  const syncNow = useCallback(
    async (announce = false) => {
      const current = userRef.current;
      if (!current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (syncingRef.current) {
        syncQueuedRef.current = true;
        return;
      }
      syncingRef.current = true;
      setSyncing(true);
      const gen = sessionGenRef.current;
      const initialPending = (await getOutbox().catch(() => [] as QueuedOp[])).filter((o) => o.actorId === current.id).length;
      let retryError: string | null = null;
      let networkError: string | null = null;
      const rejectedErrors: string[] = [];

      try {
        let cursor = await getMeta<number>('cursor', 0);
        let epoch = await getMeta<number>('epoch', 0);
        let pushEnabled = true;
        let iterations = 0;

        while (iterations++ < 80) {
          if (gen !== sessionGenRef.current) return;
          const actorId = userRef.current?.id ?? current.id;
          // Faqat joriy xodim yaratgan amallarni yuboramiz. Boshqa xodimning amallari u tizimga kirganda yuboriladi.
          const outbox = pushEnabled ? (await getOutbox()).filter((o) => o.actorId === actorId) : [];
          const ops = outbox.slice(0, 100);
          let res: SyncResponse;
          try {
            res = await syncRequest({ cursor, epoch, ops });
          } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
              await expireSession();
              return;
            }
            if (err instanceof ApiError && err.status === 0) {
              networkError = "Internet aloqasi yo'q yoki serverga ulanib bo'lmadi.";
            } else {
              networkError = err instanceof Error ? err.message : 'Sinxronlashda xatolik yuz berdi.';
            }
            break;
          }
          if (gen !== sessionGenRef.current) return;

          if (res.reset) {
            await hardResetLocal();
            await applyChanges(res.changes);
            await setMeta('cursor', res.cursor);
            await setMeta('epoch', res.epoch);
            cursor = res.cursor;
            epoch = res.epoch;
            pushEnabled = true;
            await reloadLocal();
            continue;
          }

          epoch = res.epoch;
          let sawRejected = false;
          if (Array.isArray(res.results) && res.results.length > 0) {
            const okIds = res.results.filter((r) => r.ok && r.opId).map((r) => r.opId);
            const permanent = res.results.filter((r) => !r.ok && !r.retry);
            const retryList = res.results.filter((r) => !r.ok && r.retry);
            if (okIds.length > 0) await deleteOutbox(okIds);
            if (permanent.length > 0) {
              await deleteOutbox(permanent.map((r) => r.opId).filter(Boolean));
              for (const r of permanent) rejectedErrors.push(r.error || 'Amal server tomonidan rad etildi.');
              sawRejected = true;
            }
            if (retryList.length > 0) {
              retryError = retryList[0].error || "Ba'zi amallar keyinroq qayta yuboriladi.";
            }
          }

          if (sawRejected) {
            // Server rad etgan amallar lokal ko'zguda qolib ketmasligi uchun ko'zguni tozalaymiz.
            // Javobdagi o'zgarishlar eski kursordan boshlanadi, shuning uchun ularni qo'llamaymiz:
            // keyingi so'rov cursor = 0 bilan butun bazani qaytaradi.
            await clearMirror();
            cursor = 0;
            await setMeta('cursor', 0);
            pushEnabled = true;
            continue;
          }
          await applyChanges(res.changes);
          cursor = res.cursor;
          await setMeta('cursor', cursor);
          await setMeta('epoch', epoch);

          if (res.hasMore) {
            pushEnabled = false;
            continue;
          }
          pushEnabled = true;
          if (retryError) break;
          const remaining = (await getOutbox()).filter((o) => o.actorId === actorId).length;
          if (remaining === 0 && res.results.length === 0) break;
          // Yuborilgan amallar natijalari olingach, yangi o'zgarishlarni tortish uchun yana bir marta so'raymiz.
          if (remaining === 0) continue;
        }

        await reloadLocal();
        setLastSync(Date.now());

        if (rejectedErrors.length > 0) {
          setSyncError(rejectedErrors[0]);
          toast(`Sinxronlanmagan amal: ${rejectedErrors[0]}`, 'error');
        } else if (retryError) {
          setSyncError(retryError);
        } else if (networkError) {
          setSyncError(networkError);
        } else {
          setSyncError(null);
          if (announce) {
            const finalPending = (await getOutbox().catch(() => [] as QueuedOp[])).filter((o) => o.actorId === current.id).length;
            if (finalPending === 0 && initialPending > 0) {
              toast('Sinxronizatsiya yakunlandi. Barcha amallar saqlandi.', 'success');
            }
          }
        }
      } catch (err) {
        console.error('Sync error', err);
        setSyncError('Sinxronlashda kutilmagan xatolik yuz berdi.');
      } finally {
        syncingRef.current = false;
        setSyncing(false);
        if (syncQueuedRef.current) {
          syncQueuedRef.current = false;
          window.setTimeout(() => {
            void syncNowRef.current(false);
          }, 80);
        }
      }
    },
    [expireSession, reloadLocal, toast]
  );

  syncNowRef.current = syncNow;

  const scheduleSync = useCallback(() => {
    if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      void syncNowRef.current(false);
    }, 200);
  }, []);

  const enqueue = useCallback(
    async (op: OutboxOp) => {
      const actor = userRef.current;
      if (!actor) throw new Error('Tizimga kirilmagan.');
      const queued: QueuedOp = {
        opId: nextOpId(),
        actorId: actor.id,
        createdAt: new Date().toISOString(),
        op,
      };
      await putOutbox(queued);
      await refreshPending();
      scheduleSync();
    },
    [refreshPending, scheduleSync]
  );

  const setCurrentBranch = useCallback((id: string) => {
    branchRef.current = id;
    setCurrentBranchId(id);
    const storeId = userRef.current?.storeId ?? '';
    void setMeta(`currentBranchId:${storeId}`, id).catch(() => undefined);
  }, []);

  // ---------- BOOT ----------

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const currentUserId = await getMeta<string | null>('currentUserId', null);
        if (currentUserId) {
          let restored: Employee | null = null;
          if (navigator.onLine) {
            try {
              const res = await api<{ user: Employee }>('/api/auth/me');
              restored = res.user;
            } catch (err) {
              if (err instanceof ApiError && err.status === 401) {
                await deleteMeta('currentUserId').catch(() => undefined);
              } else {
                restored = await getOfflineSession(currentUserId);
              }
            }
          } else {
            restored = await getOfflineSession(currentUserId);
          }
          if (restored && !cancelled) {
            userRef.current = restored;
            setUser(restored);
            await reloadLocal();
            if (navigator.onLine) void syncNowRef.current(false);
          } else if (!cancelled) {
            const pending = await countOutbox().catch(() => 0);
            setPendingCount(pending);
            const d = await loadMirror().catch(() => EMPTY_DATA);
            setData(d);
          }
        } else {
          const pending = await countOutbox().catch(() => 0);
          setPendingCount(pending);
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadLocal]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      if (userRef.current) void syncNowRef.current(true);
    };
    const onOffline = () => setOnline(false);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine && userRef.current) {
        void syncNowRef.current(false);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(() => {
      if (navigator.onLine && userRef.current) void syncNowRef.current(false);
    }, 25000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    };
  }, []);

  // Vaqti kelgan Telegram kunlik hisobotlarini tekshiramiz (admin, onlayn bo'lsa, 6 soatda bir marta).
  useEffect(() => {
    if (!online || !user || user.role !== 'admin') return;
    const timer = window.setTimeout(async () => {
      try {
        const last = await getMeta<number>('lastTelegramCheckAt', 0);
        if (Date.now() - (Number(last) || 0) < 6 * 60 * 60 * 1000) return;
        await setMeta('lastTelegramCheckAt', Date.now());
        await api('/api/integrations/telegram/run-due', { method: 'POST' });
      } catch {
        // Telegram sozlanmagan yoki internet yo'q — keyinroq yana tekshiriladi.
      }
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [online, user]);

  // ---------- AUTH ----------

  const completeLogin = useCallback(
    async (logged: Employee, serverReachable: boolean) => {
      sessionGenRef.current += 1;
      const prevStore = await getMeta<string | null>('storeId', null);
      if (prevStore !== logged.storeId) {
        // Boshqa do'kon hisobi: eski do'kon ko'zgusini tozalaymiz, yuborilmagan amallar esa qoladi.
        await clearMirror();
        await setMeta('cursor', 0);
        await setMeta('epoch', 0);
        await setMeta('storeId', logged.storeId);
      }
      await setMeta('currentUserId', logged.id);
      userRef.current = logged;
      setUser(logged);
      setSyncError(null);
      await reloadLocal();
      if (navigator.onLine && serverReachable) {
        window.setTimeout(() => void syncNowRef.current(false), 50);
      }
    },
    [reloadLocal]
  );

  const login = useCallback(
    async (usernameInput: string, password: string) => {
      const username = usernameInput.trim().toLowerCase();
      if (!username || !password) throw new Error('Login va parolni kiriting.');
      let logged: Employee | null = null;
      let serverReachable = false;

      if (navigator.onLine) {
        try {
          const res = await api<{ user: Employee }>('/api/auth/login', {
            method: 'POST',
            body: { username, password },
          });
          logged = res.user;
          serverReachable = true;
        } catch (err) {
          if (err instanceof ApiError && err.status === 0) {
            serverReachable = false;
          } else if (err instanceof ApiError) {
            throw new Error(err.message);
          } else {
            serverReachable = false;
          }
        }
      }

      if (logged) {
        await storeOfflineCredential(logged, password).catch(() => undefined);
      } else {
        const offline = await verifyOfflineLogin(username, password);
        if (!offline) {
          if (!serverReachable && !navigator.onLine) {
            throw new Error("Internet yo'q. Avval shu qurilmada onlayn kirgan xodim login-paroli bilan kiring.");
          }
          if (!serverReachable) {
            throw new Error("Serverga ulanib bo'lmadi. Internetni tekshirib, qayta urinib ko'ring.");
          }
          throw new Error("Login yoki parol noto'g'ri.");
        }
        const local = await loadMirror();
        const localEmp = local.employees.find((e) => e.id === offline.id);
        if (localEmp && (!localEmp.isActive || localEmp.deletedAt)) {
          throw new Error("Bu xodim faolsizlantirilgan. Administrator bilan bog'laning.");
        }
        logged = offline;
        // Oflayn kirishda oxirgi ma'lum ma'lumotlarni yuklaymiz.
      }

      await completeLogin(logged, serverReachable);
    },
    [completeLogin, reloadLocal]
  );

  const register = useCallback(
    async (storeName: string, name: string, usernameInput: string, password: string) => {
      const username = usernameInput.trim().toLowerCase();
      if (!storeName.trim() || !name.trim() || !username || !password) {
        throw new Error("Barcha maydonlarni to'ldiring.");
      }
      if (!navigator.onLine) {
        throw new Error("Ro'yxatdan o'tish uchun internet aloqasi kerak.");
      }
      let logged: Employee;
      try {
        const res = await api<{ user: Employee }>('/api/auth/register', {
          method: 'POST',
          body: { storeName: storeName.trim(), name: name.trim(), username, password },
        });
        logged = res.user;
      } catch (err) {
        if (err instanceof ApiError) {
          throw new Error(err.status === 0 ? "Internet aloqasi yo'q yoki serverga ulanib bo'lmadi." : err.message);
        }
        throw err;
      }
      await storeOfflineCredential(logged, password).catch(() => undefined);
      await completeLogin(logged, true);
    },
    [completeLogin]
  );

  const logout = useCallback(async () => {
    sessionGenRef.current += 1;
    if (navigator.onLine) {
      try {
        await api('/api/auth/logout', { method: 'POST' });
      } catch {
        // Serverga ulanmasa ham lokal sessiyani yopamiz.
      }
    }
    userRef.current = null;
    setUser(null);
    setSyncError(null);
    setSyncing(false);
    syncingRef.current = false;
    setPasswordDialogOpen(false);
    await deleteMeta('currentUserId').catch(() => undefined);
    setPendingCount(await countOutbox().catch(() => 0));
    setData(EMPTY_DATA);
  }, []);

  const updateCurrentUser = useCallback((patch: Partial<Employee>) => {
    const cur = userRef.current;
    if (!cur) return;
    const next = { ...cur, ...patch };
    userRef.current = next;
    setUser(next);
    void refreshOfflineCredentialUser(next);
  }, []);

  // ---------- MUTATIONS ----------

  const saveBranch = useCallback(
    async (branch: Branch) => {
      const now = new Date().toISOString();
      const existing = data.branches.find((b) => b.id === branch.id);
      const row: Branch = { ...branch, createdAt: existing?.createdAt ?? now, updatedAt: now, deletedAt: null };
      await putRecords('branches', [row as unknown as Record<string, unknown>]);
      await reloadLocal();
      await enqueue({ entity: 'branch', action: 'save', data: row });
    },
    [data.branches, enqueue, reloadLocal]
  );

  const deleteBranch = useCallback(
    async (id: string) => {
      const b = data.branches.find((x) => x.id === id);
      if (!b) throw new Error("Filial topilmadi.");
      if (userRef.current && id === mainBranchIdFor(userRef.current.storeId)) {
        throw new Error("Asosiy filialni o'chirish mumkin emas.");
      }
      const now = new Date().toISOString();
      const row: Branch = { ...b, isActive: false, deletedAt: now, updatedAt: now };
      await putRecords('branches', [row as unknown as Record<string, unknown>]);
      await reloadLocal();
      await enqueue({ entity: 'branch', action: 'delete', data: { id, deletedAt: now } });
    },
    [data.branches, enqueue, reloadLocal]
  );

  const saveProduct = useCallback(
    async (product: Product, initialStock?: number) => {
      const now = new Date().toISOString();
      const existing = data.products.find((p) => p.id === product.id);
      const stock = existing ? existing.stockQty : round3(Math.max(0, Number(initialStock) || 0));
      const row: Product = {
        ...product,
        stockQty: stock,
        createdAt: existing?.createdAt ?? product.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
      };
      await putRecords('products', [row as unknown as Record<string, unknown>]);
      await reloadLocal();
      await enqueue({ entity: 'product', action: 'save', data: row });
      if (!existing && stock > 0) {
        const actor = userRef.current;
        if (actor) {
          const movement: StockMovement = {
            id: uuid(),
            branchId: resolveBranchId(),
            productId: row.id,
            productName: row.name,
            type: 'in',
            quantity: stock,
            stockBefore: 0,
            stockAfter: stock,
            note: "Boshlang'ich qoldiq",
            reference: 'INIT',
            employeeId: actor.id,
            employeeName: actor.name,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          };
          await putRecords('stockMovements', [movement as unknown as Record<string, unknown>]);
          await reloadLocal();
          await enqueue({ entity: 'stock', action: 'create', data: { movement } });
        }
      }
    },
    [data.products, enqueue, reloadLocal]
  );

  const deleteProduct = useCallback(
    async (id: string) => {
      const p = data.products.find((x) => x.id === id);
      if (!p) throw new Error('Mahsulot topilmadi.');
      const now = new Date().toISOString();
      const row: Product = { ...p, deletedAt: now, updatedAt: now };
      await putRecords('products', [row as unknown as Record<string, unknown>]);
      await reloadLocal();
      await enqueue({ entity: 'product', action: 'delete', data: { id, deletedAt: now } });
    },
    [data.products, enqueue, reloadLocal]
  );

  const setProductBarcode = useCallback(
    async (id: string, barcode: string) => {
      const p = data.products.find((x) => x.id === id);
      if (!p) throw new Error('Mahsulot topilmadi.');
      const code = barcode.trim();
      if (!code) throw new Error('Shtrix-kod kiritilishi shart.');
      const dup = data.products.find((x) => x.id !== id && !x.deletedAt && x.barcode === code);
      if (dup) throw new Error(`Bu shtrix-kod "${dup.name}" mahsulotiga biriktirilgan.`);
      const now = new Date().toISOString();
      const row: Product = { ...p, barcode: code, updatedAt: now };
      await putRecords('products', [row as unknown as Record<string, unknown>]);
      await reloadLocal();
      await enqueue({ entity: 'product', action: 'barcode', data: { id, barcode: code } });
    },
    [data.products, enqueue, reloadLocal]
  );

  const saveCategory = useCallback(
    async (category: Category) => {
      const now = new Date().toISOString();
      const existing = data.categories.find((c) => c.id === category.id);
      const row: Category = { ...category, createdAt: existing?.createdAt ?? now, updatedAt: now, deletedAt: null };
      await putRecords('categories', [row as unknown as Record<string, unknown>]);
      await reloadLocal();
      await enqueue({ entity: 'category', action: 'save', data: row });
    },
    [data.categories, enqueue, reloadLocal]
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      const c = data.categories.find((x) => x.id === id);
      if (!c) throw new Error('Kategoriya topilmadi.');
      const now = new Date().toISOString();
      const row: Category = { ...c, deletedAt: now, updatedAt: now };
      await putRecords('categories', [row as unknown as Record<string, unknown>]);
      await reloadLocal();
      await enqueue({ entity: 'category', action: 'delete', data: { id, deletedAt: now } });
    },
    [data.categories, enqueue, reloadLocal]
  );

  const saveCustomer = useCallback(
    async (customer: Customer) => {
      const now = new Date().toISOString();
      const existing = data.customers.find((c) => c.id === customer.id);
      const row: Customer = { ...customer, createdAt: existing?.createdAt ?? now, updatedAt: now, deletedAt: null };
      await putRecords('customers', [row as unknown as Record<string, unknown>]);
      await reloadLocal();
      await enqueue({ entity: 'customer', action: 'save', data: row });
    },
    [data.customers, enqueue, reloadLocal]
  );

  const deleteCustomer = useCallback(
    async (id: string) => {
      const c = data.customers.find((x) => x.id === id);
      if (!c) throw new Error('Mijoz topilmadi.');
      const now = new Date().toISOString();
      const row: Customer = { ...c, deletedAt: now, updatedAt: now };
      await putRecords('customers', [row as unknown as Record<string, unknown>]);
      await reloadLocal();
      await enqueue({ entity: 'customer', action: 'delete', data: { id, deletedAt: now } });
    },
    [data.customers, enqueue, reloadLocal]
  );

  const createSale = useCallback(
    async (payload: SalePayload, updatedProducts: Product[]) => {
      const branchId = payload.sale.branchId || resolveBranchId();
      const normalized: SalePayload = {
        sale: { ...payload.sale, branchId },
        items: payload.items,
        payments: payload.payments.map((p) => ({ ...p, branchId: p.branchId || branchId })),
        movements: payload.movements.map((m) => ({ ...m, branchId: m.branchId || branchId })),
      };
      await saveSaleLocally(normalized.sale, normalized.items, normalized.payments, normalized.movements, updatedProducts);
      await reloadLocal();
      await enqueue({ entity: 'sale', action: 'create', data: normalized });
    },
    [enqueue, reloadLocal, resolveBranchId]
  );

  const createStockMovement = useCallback(
    async (input: StockMovementInput) => {
      const actor = userRef.current;
      if (!actor) throw new Error('Tizimga kirilmagan.');
      const { product, type, note, reference } = input;
      const now = new Date().toISOString();
      const before = round3(product.stockQty);
      let after = before;
      let delta = 0;
      if (type === 'in') {
        const qty = round3(Number(input.qty) || 0);
        if (qty <= 0) throw new Error("Miqdor noldan katta bo'lishi shart.");
        delta = qty;
        after = round3(before + qty);
      } else if (type === 'out') {
        const qty = round3(Number(input.qty) || 0);
        if (qty <= 0) throw new Error("Miqdor noldan katta bo'lishi shart.");
        if (qty > before + 0.0001) throw new Error(`Omborda yetarli mahsulot yo'q. Qoldiq: ${before}.`);
        delta = -qty;
        after = round3(before - qty);
        if (!note.trim()) throw new Error('Chiqim uchun sabab (izoh) kiriting.');
      } else {
        const target = round3(Number(input.targetStock));
        if (!Number.isFinite(target) || target < 0) throw new Error("Inventarizatsiya qoldig'i noto'g'ri.");
        after = target;
        delta = round3(after - before);
      }
      if (Math.abs(delta) < 0.0001) return;
      const movement: StockMovement = {
        id: uuid(),
        branchId: resolveBranchId(),
        productId: product.id,
        productName: product.name,
        type,
        quantity: delta,
        stockBefore: before,
        stockAfter: after,
        note: note.trim(),
        reference: (reference ?? '').trim(),
        employeeId: actor.id,
        employeeName: actor.name,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      const updatedProduct: Product = { ...product, stockQty: after, updatedAt: now, deletedAt: null };
      await putRecords('products', [updatedProduct as unknown as Record<string, unknown>]);
      await putRecords('stockMovements', [movement as unknown as Record<string, unknown>]);
      await reloadLocal();
      await enqueue({
        entity: 'stock',
        action: 'create',
        data: { movement, targetStock: type === 'adjustment' ? after : undefined },
      });
    },
    [enqueue, reloadLocal]
  );

  const saveExpense = useCallback(
    async (expense: Expense, payment: Payment) => {
      const now = new Date().toISOString();
      const existing = data.expenses.find((e) => e.id === expense.id);
      const branchId = expense.branchId || resolveBranchId();
      const eRow: Expense = { ...expense, branchId, createdAt: existing?.createdAt ?? now, updatedAt: now, deletedAt: null };
      const pRow: Payment = { ...payment, branchId: payment.branchId || branchId, createdAt: payment.createdAt || now, updatedAt: now, deletedAt: null };
      await saveExpenseLocally(eRow, pRow);
      await reloadLocal();
      await enqueue({ entity: 'expense', action: 'save', data: eRow });
      await enqueue({ entity: 'payment', action: 'save', data: pRow });
    },
    [data.expenses, enqueue, reloadLocal]
  );

  const deleteExpense = useCallback(
    async (expenseId: string, paymentId: string) => {
      const expense = data.expenses.find((e) => e.id === expenseId);
      const payment = data.payments.find((p) => p.id === paymentId);
      if (!expense) throw new Error('Xarajat topilmadi.');
      const now = new Date().toISOString();
      const eRow: Expense = { ...expense, deletedAt: now, updatedAt: now };
      const pRow: Payment = payment
        ? { ...payment, deletedAt: now, updatedAt: now }
        : {
            id: paymentId,
            branchId: expense.branchId || resolveBranchId(),
            saleId: null,
            type: 'expense',
            direction: 'out',
            method: expense.method,
            amount: expense.amount,
            reference: expense.id,
            note: expense.description,
            employeeId: expense.employeeId,
            createdAt: expense.createdAt,
            updatedAt: now,
            deletedAt: now,
          };
      await saveExpenseLocally(eRow, pRow);
      await reloadLocal();
      await enqueue({ entity: 'expense', action: 'delete', data: { id: expenseId, deletedAt: now } });
      await enqueue({ entity: 'payment', action: 'delete', data: { id: paymentId, deletedAt: now } });
    },
    [data.expenses, data.payments, enqueue, reloadLocal]
  );

  const saveManualPayment = useCallback(
    async (payment: Payment) => {
      const now = new Date().toISOString();
      const existing = data.payments.find((p) => p.id === payment.id);
      const row: Payment = { ...payment, branchId: payment.branchId || resolveBranchId(), createdAt: existing?.createdAt ?? now, updatedAt: now, deletedAt: null };
      await putRecords('payments', [row as unknown as Record<string, unknown>]);
      await reloadLocal();
      await enqueue({ entity: 'payment', action: 'save', data: row });
    },
    [data.payments, enqueue, reloadLocal]
  );

  const deleteManualPayment = useCallback(
    async (payment: Payment) => {
      const now = new Date().toISOString();
      const row: Payment = { ...payment, deletedAt: now, updatedAt: now };
      await putRecords('payments', [row as unknown as Record<string, unknown>]);
      await reloadLocal();
      await enqueue({ entity: 'payment', action: 'delete', data: { id: payment.id, deletedAt: now } });
    },
    [enqueue, reloadLocal]
  );

  const addProductToCart = useCallback((productId: string, qty = 1) => {
    const actor = userRef.current;
    if (!actor) return [];
    const lines = addToDraftCart(actor.id, productId, qty);
    scheduleSync();
    return lines;
  }, [scheduleSync]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      user,
      data,
      currentBranchId,
      setCurrentBranch,
      online,
      syncing,
      pendingCount,
      lastSync,
      syncError,
      login,
      register,
      logout,
      syncNow,
      reloadLocal,
      toast,
      confirm,
      passwordDialogOpen,
      setPasswordDialogOpen,
      updateCurrentUser,
      saveBranch,
      deleteBranch,
      saveProduct,
      deleteProduct,
      setProductBarcode,
      saveCategory,
      deleteCategory,
      saveCustomer,
      deleteCustomer,
      createSale,
      createStockMovement,
      saveExpense,
      deleteExpense,
      saveManualPayment,
      deleteManualPayment,
      addProductToCart,
    }),
    [
      ready, user, data, currentBranchId, setCurrentBranch, online, syncing, pendingCount, lastSync, syncError, login, register, logout, syncNow, reloadLocal,
      toast, confirm, passwordDialogOpen, updateCurrentUser, saveBranch, deleteBranch, saveProduct, deleteProduct, setProductBarcode,
      saveCategory, deleteCategory, saveCustomer, deleteCustomer, createSale, createStockMovement, saveExpense,
      deleteExpense, saveManualPayment, deleteManualPayment, addProductToCart,
    ]
  );

  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirmState) {
      const timer = window.setTimeout(() => cancelRef.current?.focus(), 40);
      return () => window.clearTimeout(timer);
    }
  }, [confirmState]);

  return (
    <AppContext.Provider value={value}>
      {children}

      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => {
          const Icon = t.type === 'success' ? CheckCircle2 : t.type === 'error' ? XCircle : t.type === 'warning' ? AlertTriangle : Info;
          return (
            <div key={t.id} className={`toast toast-${t.type}`} role="status">
              <Icon size={19} />
              <span>{t.message}</span>
              <button type="button" className="toast-close" aria-label="Yopish" onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))}>
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>

      {confirmState && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) closeConfirm(false); }}>
          <div className="modal-card confirm-card" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
            <div className={`confirm-icon ${confirmState.options.tone === 'danger' ? 'danger' : ''}`}>
              <AlertTriangle size={24} />
            </div>
            <h3 id="confirm-title">{confirmState.options.title}</h3>
            <p>{confirmState.options.message}</p>
            <div className="modal-actions">
              <button ref={cancelRef} type="button" className="btn btn-ghost" onClick={() => closeConfirm(false)}>
                {confirmState.options.cancelText || 'Bekor qilish'}
              </button>
              <button
                type="button"
                className={`btn ${confirmState.options.tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => closeConfirm(true)}
              >
                {confirmState.options.confirmText || 'Davom etish'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp faqat AppProvider ichida ishlatiladi.');
  return ctx;
}
