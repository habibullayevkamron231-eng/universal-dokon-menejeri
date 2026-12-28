import { openDB, type IDBPDatabase } from 'idb';
import type {
  Branch,
  Category,
  Customer,
  Dataset,
  Employee,
  Expense,
  OfflineCredential,
  Payment,
  Product,
  QueuedOp,
  Sale,
  SaleItem,
  Settings,
  StockMovement,
} from '../types';

const DB_NAME = 'udm-local';
const DB_VERSION = 2;

export const DATA_STORES = [
  'branches',
  'categories',
  'products',
  'customers',
  'employees',
  'sales',
  'saleItems',
  'expenses',
  'payments',
  'stockMovements',
] as const;

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'id' });
        for (const name of DATA_STORES) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
        if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'opId' });
        if (!db.objectStoreNames.contains('offlineCreds')) db.createObjectStore('offlineCreds', { keyPath: 'username' });
        if (!db.objectStoreNames.contains('backups')) db.createObjectStore('backups', { keyPath: 'id' });
      },
    });
  }
  return dbPromise;
}

const DEFAULT_SETTINGS: Settings = {
  id: 'main',
  storeName: "Mening do'konim",
  address: '',
  phone: '',
  receiptFooter: 'Xaridingiz uchun rahmat! Yana kelib turing.',
  updatedAt: new Date(0).toISOString(),
};

export async function loadMirror(): Promise<Dataset> {
  const db = await getDb();
  const [
    settingsRows, branches, categories, products, customers, employees, sales, saleItems, expenses, payments, stockMovements,
  ] = await Promise.all([
    db.getAll('settings') as Promise<Settings[]>,
    db.getAll('branches') as Promise<Branch[]>,
    db.getAll('categories') as Promise<Category[]>,
    db.getAll('products') as Promise<Product[]>,
    db.getAll('customers') as Promise<Customer[]>,
    db.getAll('employees') as Promise<Employee[]>,
    db.getAll('sales') as Promise<Sale[]>,
    db.getAll('saleItems') as Promise<SaleItem[]>,
    db.getAll('expenses') as Promise<Expense[]>,
    db.getAll('payments') as Promise<Payment[]>,
    db.getAll('stockMovements') as Promise<StockMovement[]>,
  ]);
  return {
    settings: settingsRows[0] ?? { ...DEFAULT_SETTINGS },
    branches,
    categories,
    products,
    customers,
    employees,
    sales,
    saleItems,
    expenses,
    payments,
    stockMovements,
  };
}

export async function putRecords(entity: string, rows: Record<string, unknown>[]): Promise<void> {
  if (rows.length === 0) return;
  const db = await getDb();
  const tx = db.transaction(entity, 'readwrite');
  const store = tx.objectStore(entity);
  // Sozlamalar bitta yozuvdan iborat: boshqa do'kon sozlamasi qolib ketmasin.
  if (entity === 'settings') await store.clear();
  for (const row of rows) {
    await store.put(row);
  }
  await tx.done;
}

export async function saveSaleLocally(
  sale: Sale,
  items: SaleItem[],
  payments: Payment[],
  movements: StockMovement[],
  products: Product[]
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['sales', 'saleItems', 'payments', 'stockMovements', 'products'], 'readwrite');
  await tx.objectStore('sales').put(sale);
  for (const item of items) await tx.objectStore('saleItems').put(item);
  for (const p of payments) await tx.objectStore('payments').put(p);
  for (const m of movements) await tx.objectStore('stockMovements').put(m);
  for (const p of products) await tx.objectStore('products').put(p);
  await tx.done;
}

export async function saveExpenseLocally(expense: Expense, payment: Payment): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['expenses', 'payments'], 'readwrite');
  await tx.objectStore('expenses').put(expense);
  await tx.objectStore('payments').put(payment);
  await tx.done;
}

export async function clearMirror(): Promise<void> {
  const db = await getDb();
  const stores = ['settings', ...DATA_STORES] as string[];
  const tx = db.transaction(stores, 'readwrite');
  for (const s of stores) await tx.objectStore(s).clear();
  await tx.done;
}

export async function hardResetLocal(): Promise<void> {
  const db = await getDb();
  // Navbatdagi (yuborilmagan) amallar saqlanadi: ular keyingi sinxronlashda yuboriladi.
  const stores = ['settings', ...DATA_STORES] as string[];
  const tx = db.transaction(stores, 'readwrite');
  for (const s of stores) await tx.objectStore(s).clear();
  await tx.done;
  await setMeta('cursor', 0);
  await setMeta('epoch', 0);
}

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const db = await getDb();
  const value = await db.get('meta', key);
  return (value === undefined ? fallback : value) as T;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db.put('meta', value, key);
}

export async function deleteMeta(key: string): Promise<void> {
  const db = await getDb();
  await db.delete('meta', key);
}

export async function getOutbox(): Promise<QueuedOp[]> {
  const db = await getDb();
  const all = (await db.getAll('outbox')) as QueuedOp[];
  return all.sort((a, b) => (a.opId < b.opId ? -1 : a.opId > b.opId ? 1 : 0));
}

export async function putOutbox(queued: QueuedOp): Promise<void> {
  const db = await getDb();
  await db.put('outbox', queued);
}

export async function deleteOutbox(opIds: string[]): Promise<void> {
  if (opIds.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('outbox', 'readwrite');
  for (const id of opIds) await tx.objectStore('outbox').delete(id);
  await tx.done;
}

export async function clearOutbox(): Promise<void> {
  const db = await getDb();
  await db.clear('outbox');
}

export async function countOutbox(): Promise<number> {
  const db = await getDb();
  return db.count('outbox');
}

export async function getOfflineCredential(username: string): Promise<OfflineCredential | undefined> {
  const db = await getDb();
  return (await db.get('offlineCreds', username.trim().toLowerCase())) as OfflineCredential | undefined;
}

export async function getOfflineCredentialByUserId(userId: string): Promise<OfflineCredential | undefined> {
  const db = await getDb();
  const all = (await db.getAll('offlineCreds')) as OfflineCredential[];
  return all.find((c) => c.userId === userId);
}

export async function putOfflineCredential(cred: OfflineCredential): Promise<void> {
  const db = await getDb();
  await db.put('offlineCreds', cred);
}

export async function getAllOfflineCredentials(): Promise<OfflineCredential[]> {
  const db = await getDb();
  return (await db.getAll('offlineCreds')) as OfflineCredential[];
}

// ---------- QURILMADAGI AVTOMATIK ZAXIRA NUSXALAR ----------

export interface LocalBackup {
  id: string;
  createdAt: string;
  label: string;
  data: Dataset;
}

export async function saveLocalBackup(data: Dataset): Promise<LocalBackup | null> {
  try {
    const db = await getDb();
    const snapshot: Dataset = JSON.parse(JSON.stringify({ ...data, employees: data.employees.map((e) => ({ ...e })) })) as Dataset;
    const now = new Date();
    const backup: LocalBackup = {
      id: `bk-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: now.toISOString(),
      label: `${now.toISOString().slice(0, 10)} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      data: snapshot,
    };
    await db.put('backups', backup);
    // Oxirgi 5 ta nusxani saqlaymiz.
    const all = (await db.getAll('backups')) as LocalBackup[];
    const sorted = all.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    for (const old of sorted.slice(5)) await db.delete('backups', old.id);
    return backup;
  } catch {
    return null;
  }
}

export async function listLocalBackups(): Promise<Array<Pick<LocalBackup, 'id' | 'createdAt' | 'label'>>> {
  try {
    const db = await getDb();
    const all = (await db.getAll('backups')) as LocalBackup[];
    return all
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .map((b) => ({ id: b.id, createdAt: b.createdAt, label: b.label }));
  } catch {
    return [];
  }
}

export async function getLocalBackup(id: string): Promise<LocalBackup | undefined> {
  try {
    const db = await getDb();
    return (await db.get('backups', id)) as LocalBackup | undefined;
  } catch {
    return undefined;
  }
}

export async function applyLocalBackupSnapshot(snapshot: Partial<Dataset>): Promise<void> {
  const db = await getDb();
  const stores = ['settings', ...DATA_STORES] as string[];
  const tx = db.transaction(stores, 'readwrite');
  for (const s of stores) await tx.objectStore(s).clear();
  await tx.done;
  const putAll = async (entity: string, rows: unknown[] | undefined) => {
    if (!Array.isArray(rows) || rows.length === 0) return;
    await putRecords(entity, rows as Record<string, unknown>[]);
  };
  await putAll('settings', snapshot.settings ? [snapshot.settings] : []);
  await putAll('branches', snapshot.branches);
  await putAll('categories', snapshot.categories);
  await putAll('products', snapshot.products);
  await putAll('customers', snapshot.customers);
  await putAll('employees', snapshot.employees);
  await putAll('sales', snapshot.sales);
  await putAll('saleItems', snapshot.saleItems);
  await putAll('expenses', snapshot.expenses);
  await putAll('payments', snapshot.payments);
  await putAll('stockMovements', snapshot.stockMovements);
}
