import type { Employee, Settings } from '../src/types';
import {
  ADMIN_ID,
  BRANCH_SCOPED_TABLES,
  DEFAULT_ADMIN_HASH,
  DEFAULT_BRANCH_NAME,
  DEFAULT_SETTINGS,
  INDEX_SQL,
  MAIN_STORE_ID,
  SCHEMA_SQL,
  SEED_TIME,
  STORE_SCOPED_TABLES,
  mainBranchId,
  salesTableSql,
} from './schema';

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  FILES?: R2Bucket;
}

export type EmployeeRow = Employee & { passwordHash: string };

export const PUBLIC_EMPLOYEE_COLS =
  'id,storeId,name,username,role,phone,isActive,allowedDiscountPercent,mustChangePassword,createdAt,updatedAt,deletedAt';

const BOOL_FIELDS: Record<string, string[]> = {
  employees: ['isActive', 'mustChangePassword'],
  products: ['isActive'],
  branches: ['isActive'],
};

let ready = false;

function splitStatements(sql: string): string[] {
  return sql
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

// Eski bir do'konli bazani ko'p do'konli tuzilishga o'tkazadi.
async function migrateOldSchema(db: D1Database): Promise<void> {
  for (const table of STORE_SCOPED_TABLES) {
    const info = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
    const cols = info.results ?? [];
    if (cols.length === 0) continue;
    if (!cols.some((c) => c.name === 'storeId')) {
      await db
        .prepare(`ALTER TABLE ${table} ADD COLUMN storeId TEXT NOT NULL DEFAULT '${MAIN_STORE_ID}'`)
        .run();
    }
  }

  // Filial ustuni bo'lmagan eski jadvallarga branchId qo'shamiz.
  for (const table of BRANCH_SCOPED_TABLES) {
    const info = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
    const cols = info.results ?? [];
    if (cols.length === 0) continue;
    if (!cols.some((c) => c.name === 'branchId')) {
      await db.prepare(`ALTER TABLE ${table} ADD COLUMN branchId TEXT NOT NULL DEFAULT ''`).run();
    }
  }

  // sales.receiptNo ustunidagi global UNIQUE cheklovini olib tashlaymiz:
  // endi chek raqami faqat bitta do'kon ichida takrorlanmasligi kerak.
  const salesSql = await db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'sales'")
    .first<{ sql: string }>();
  if (salesSql && /receiptNo\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i.test(salesSql.sql)) {
    await db.batch([
      db.prepare('DROP TABLE IF EXISTS sales_new'),
      db.prepare(salesTableSql('sales_new', false)),
      db.prepare(
        `INSERT INTO sales_new
         (id, storeId, branchId, receiptNo, cashierId, cashierName, customerId, customerName, subtotal, discountPercent,
          discountAmount, total, cashAmount, cardAmount, changeAmount, paymentMethod, note, createdAt, updatedAt, deletedAt)
         SELECT id, storeId, COALESCE(branchId, ''), receiptNo, cashierId, cashierName, customerId, customerName, subtotal, discountPercent,
          discountAmount, total, cashAmount, cardAmount, changeAmount, paymentMethod, note, createdAt, updatedAt, deletedAt
         FROM sales`
      ),
      db.prepare('DROP TABLE sales'),
      db.prepare('ALTER TABLE sales_new RENAME TO sales'),
    ]);
  }

  // Eski, global unikal indekslarni (storeId siz) olib tashlaymiz; yangilari INDEX_SQL da yaratiladi.
  for (const idx of ['idx_categories_name_active', 'idx_products_barcode_active']) {
    const row = await db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?")
      .bind(idx)
      .first<{ sql: string | null }>();
    if (row && row.sql && !row.sql.includes('storeId')) {
      await db.prepare(`DROP INDEX IF EXISTS ${idx}`).run();
    }
  }
}

export async function ensureDb(db: D1Database): Promise<void> {
  if (ready) return;
  await db.batch(splitStatements(SCHEMA_SQL).map((s) => db.prepare(s)));
  await migrateOldSchema(db);
  await db.batch(splitStatements(INDEX_SQL).map((s) => db.prepare(s)));

  const settingsJson = JSON.stringify(DEFAULT_SETTINGS);
  // Har bir do'kon uchun asosiy filial mavjud bo'lishini ta'minlaymiz.
  await db
    .prepare(
      `INSERT OR IGNORE INTO branches (id, storeId, name, address, phone, isActive, createdAt, updatedAt, deletedAt)
       SELECT 'br-main-' || id, id, ?, '', '', 1, createdAt, createdAt, NULL FROM stores`
    )
    .bind(DEFAULT_BRANCH_NAME)
    .run();
  for (const table of BRANCH_SCOPED_TABLES) {
    await db
      .prepare(`UPDATE ${table} SET branchId = 'br-main-' || storeId WHERE branchId IS NULL OR branchId = ''`)
      .run();
  }
  await db.batch([
    db
      .prepare('INSERT OR IGNORE INTO stores (id, name, createdAt) VALUES (?, ?, ?)')
      .bind(MAIN_STORE_ID, DEFAULT_SETTINGS.storeName, SEED_TIME),
    // Eski sozlamalar yozuvi id = 'main' edi; endi id do'kon id ga teng.
    db.prepare('UPDATE settings SET id = storeId WHERE id = ? AND storeId <> ?').bind('main', 'main'),
    db
      .prepare('INSERT OR IGNORE INTO settings (id, storeId, data, updatedAt) VALUES (?, ?, ?, ?)')
      .bind(MAIN_STORE_ID, MAIN_STORE_ID, settingsJson, SEED_TIME),
    db
      .prepare(
        `INSERT OR IGNORE INTO employees
         (id, storeId, name, username, passwordHash, role, phone, isActive, allowedDiscountPercent, mustChangePassword, createdAt, updatedAt, deletedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        ADMIN_ID,
        MAIN_STORE_ID,
        'Bosh administrator',
        'admin',
        DEFAULT_ADMIN_HASH,
        'admin',
        '',
        1,
        100,
        1,
        SEED_TIME,
        SEED_TIME,
        null
      ),
    db
      .prepare(
        `INSERT INTO changeLog (storeId, entity, entityId, updatedAt)
         SELECT ?, 'employees', ?, ? WHERE NOT EXISTS
         (SELECT 1 FROM changeLog WHERE storeId = ? AND entity = 'employees' AND entityId = ?)`
      )
      .bind(MAIN_STORE_ID, ADMIN_ID, SEED_TIME, MAIN_STORE_ID, ADMIN_ID),
    db
      .prepare(
        `INSERT INTO changeLog (storeId, entity, entityId, updatedAt)
         SELECT ?, 'settings', ?, ? WHERE NOT EXISTS
         (SELECT 1 FROM changeLog WHERE storeId = ? AND entity = 'settings' AND entityId = ?)`
      )
      .bind(MAIN_STORE_ID, MAIN_STORE_ID, SEED_TIME, MAIN_STORE_ID, MAIN_STORE_ID),
  ]);
  // Filiallar o'zgarishlar jurnaliga ham yoziladi (mijozlar sinxronlab olishi uchun).
  await db
    .prepare(
      `INSERT INTO changeLog (storeId, entity, entityId, updatedAt)
       SELECT b.storeId, 'branches', b.id, b.updatedAt FROM branches b
       WHERE NOT EXISTS (SELECT 1 FROM changeLog c WHERE c.storeId = b.storeId AND c.entity = 'branches' AND c.entityId = b.id)`
    )
    .run();

  // 2.0 sxemasi: eski mijozlar filial va branchId ma'lumotlarini to'liq qayta olsin.
  const schemaVer = await db.prepare("SELECT value FROM meta WHERE key = 'schemaVersion'").first<{ value: string }>();
  if (schemaVer?.value !== '2') {
    const storeRows = await db.prepare('SELECT id FROM stores').all<{ id: string }>();
    const bump = (storeRows.results ?? []).map((s) => epochStmt(db, s.id));
    bump.push(db.prepare("INSERT INTO meta (key, value) VALUES ('schemaVersion', '2') ON CONFLICT(key) DO UPDATE SET value = '2'"));
    await db.batch(bump);
  }
  ready = true;
}

export function normalizeRow(entity: string, raw: Record<string, unknown>): Record<string, unknown> {
  const row = { ...raw };
  const bools = BOOL_FIELDS[entity];
  if (bools) {
    for (const f of bools) row[f] = Boolean(row[f]);
  }
  if (entity === 'employees') {
    delete row.passwordHash;
  }
  if (BRANCH_SCOPED_TABLES.includes(entity) && !row.branchId) {
    row.branchId = mainBranchId(String(row.storeId ?? MAIN_STORE_ID));
  }
  return row;
}

export function parseSettingsRow(row: Record<string, unknown> | null | undefined): Settings {
  if (!row) {
    return { id: MAIN_STORE_ID, ...DEFAULT_SETTINGS, updatedAt: SEED_TIME };
  }
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(String(row.data ?? '{}')) as Record<string, unknown>;
  } catch {
    data = {};
  }
  return {
    id: String(row.id ?? MAIN_STORE_ID),
    storeName: String(data.storeName ?? DEFAULT_SETTINGS.storeName),
    address: String(data.address ?? ''),
    phone: String(data.phone ?? ''),
    receiptFooter: String(data.receiptFooter ?? DEFAULT_SETTINGS.receiptFooter),
    adminContact: String(data.adminContact ?? DEFAULT_SETTINGS.adminContact),
    updatedAt: String(row.updatedAt ?? SEED_TIME),
  };
}

// Har bir do'konning o'z sinxronlash davri (epoch) bor.
export async function getEpoch(db: D1Database, storeId: string): Promise<number> {
  const row = await db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .bind(`epoch:${storeId}`)
    .first<{ value: string }>();
  return row ? Number(row.value) || 0 : 0;
}

export function epochStmt(db: D1Database, storeId: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO meta (key, value) VALUES (?, '1')
       ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT)`
    )
    .bind(`epoch:${storeId}`);
}

export function logStmt(db: D1Database, storeId: string, entity: string, entityId: string, ts: string): D1PreparedStatement {
  return db
    .prepare('INSERT INTO changeLog (storeId, entity, entityId, updatedAt) VALUES (?, ?, ?, ?)')
    .bind(storeId, entity, entityId, ts);
}

// Muhim amallar tarixi (audit log) uchun yozuv.
export function auditStmt(
  db: D1Database,
  storeId: string,
  actor: { id: string; name: string },
  action: string,
  entity: string,
  entityId: string,
  detail: string,
  ts: string
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO auditLog (id, storeId, actorId, actorName, action, entity, entityId, detail, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(`aud-${crypto.randomUUID()}`, storeId, actor.id, actor.name, action, entity, entityId, detail.slice(0, 500), ts);
}

export async function logAudit(
  db: D1Database,
  storeId: string,
  actor: { id: string; name: string },
  action: string,
  entity: string,
  entityId: string,
  detail: string
): Promise<void> {
  await auditStmt(db, storeId, actor, action, entity, entityId, detail, new Date().toISOString()).run();
}

export async function touch(db: D1Database, storeId: string, entity: string, entityId: string, ts: string): Promise<void> {
  await logStmt(db, storeId, entity, entityId, ts).run();
}

export async function getEmployeeById(db: D1Database, id: string, storeId: string): Promise<EmployeeRow | null> {
  const row = await db
    .prepare('SELECT * FROM employees WHERE id = ? AND storeId = ?')
    .bind(id, storeId)
    .first<Record<string, unknown>>();
  if (!row) return null;
  return {
    ...(row as unknown as EmployeeRow),
    isActive: Boolean(row.isActive),
    mustChangePassword: Boolean(row.mustChangePassword),
  };
}

export function toPublicEmployee(row: Record<string, unknown>): Employee {
  return normalizeRow('employees', row) as unknown as Employee;
}

const ENTITY_TABLES: Record<string, string> = {
  settings: 'settings',
  branches: 'branches',
  categories: 'categories',
  products: 'products',
  customers: 'customers',
  employees: 'employees',
  sales: 'sales',
  saleItems: 'saleItems',
  expenses: 'expenses',
  payments: 'payments',
  stockMovements: 'stockMovements',
};

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function fetchRowsByIds(
  db: D1Database,
  entity: string,
  ids: string[],
  storeId: string
): Promise<Record<string, unknown>[]> {
  const table = ENTITY_TABLES[entity];
  if (!table || ids.length === 0) return [];
  const cols = entity === 'employees' ? PUBLIC_EMPLOYEE_COLS : '*';
  const out: Record<string, unknown>[] = [];
  for (const part of chunk(ids, 70)) {
    const placeholders = part.map(() => '?').join(',');
    const res = await db
      .prepare(`SELECT ${cols} FROM ${table} WHERE storeId = ? AND id IN (${placeholders})`)
      .bind(storeId, ...part)
      .all<Record<string, unknown>>();
    for (const raw of res.results ?? []) {
      out.push(entity === 'settings' ? (parseSettingsRow(raw) as unknown as Record<string, unknown>) : normalizeRow(entity, raw));
    }
  }
  return out;
}

export async function pullChanges(
  db: D1Database,
  storeId: string,
  cursor: number
): Promise<{ changes: Record<string, unknown[]>; cursor: number; hasMore: boolean }> {
  const LIMIT = 500;
  const log = await db
    .prepare('SELECT seq, entity, entityId FROM changeLog WHERE storeId = ? AND seq > ? ORDER BY seq LIMIT ?')
    .bind(storeId, cursor, LIMIT)
    .all<{ seq: number; entity: string; entityId: string }>();
  const rows = log.results ?? [];
  if (rows.length === 0) {
    return { changes: {}, cursor, hasMore: false };
  }
  const nextCursor = Math.max(...rows.map((r) => r.seq));
  const grouped = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!ENTITY_TABLES[row.entity]) continue;
    if (!grouped.has(row.entity)) grouped.set(row.entity, new Set());
    grouped.get(row.entity)!.add(row.entityId);
  }
  const changes: Record<string, unknown[]> = {};
  for (const [entity, idSet] of grouped) {
    const fetched = await fetchRowsByIds(db, entity, [...idSet], storeId);
    if (fetched.length > 0) changes[entity] = fetched;
  }
  return { changes, cursor: nextCursor, hasMore: rows.length === LIMIT };
}

export async function fullDataset(db: D1Database, storeId: string): Promise<Record<string, unknown[]>> {
  const entities = Object.keys(ENTITY_TABLES);
  const entries = await Promise.all(
    entities.map(async (entity) => {
      const table = ENTITY_TABLES[entity];
      const cols = entity === 'employees' ? PUBLIC_EMPLOYEE_COLS : '*';
      const res = await db
        .prepare(`SELECT ${cols} FROM ${table} WHERE storeId = ?`)
        .bind(storeId)
        .all<Record<string, unknown>>();
      const rows = (res.results ?? []).map((raw) =>
        entity === 'settings' ? (parseSettingsRow(raw) as unknown as Record<string, unknown>) : normalizeRow(entity, raw)
      );
      return [entity, rows] as const;
    })
  );
  return Object.fromEntries(entries);
}

export async function maxChangeSeq(db: D1Database, storeId: string): Promise<number> {
  const row = await db
    .prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM changeLog WHERE storeId = ?')
    .bind(storeId)
    .first<{ seq: number }>();
  return row?.seq ?? 0;
}
