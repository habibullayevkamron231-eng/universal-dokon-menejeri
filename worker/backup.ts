import { getEmployeeById, epochStmt, type EmployeeRow } from './db';
import { BRANCH_SCOPED_TABLES, DEFAULT_BRANCH_NAME, DEFAULT_SETTINGS, mainBranchId } from './schema';

const TABLE_COLUMNS: Record<string, string[]> = {
  settings: ['id', 'storeId', 'data', 'updatedAt'],
  branches: ['id', 'storeId', 'name', 'address', 'phone', 'isActive', 'createdAt', 'updatedAt', 'deletedAt'],
  employees: [
    'id', 'storeId', 'name', 'username', 'passwordHash', 'role', 'phone', 'isActive',
    'allowedDiscountPercent', 'mustChangePassword', 'createdAt', 'updatedAt', 'deletedAt',
  ],
  categories: ['id', 'storeId', 'name', 'description', 'color', 'createdAt', 'updatedAt', 'deletedAt'],
  products: [
    'id', 'storeId', 'name', 'barcode', 'categoryId', 'costPrice', 'salePrice', 'stockQty', 'minStock',
    'image', 'unit', 'isActive', 'createdAt', 'updatedAt', 'deletedAt',
  ],
  customers: ['id', 'storeId', 'name', 'phone', 'address', 'note', 'createdAt', 'updatedAt', 'deletedAt'],
  sales: [
    'id', 'storeId', 'branchId', 'receiptNo', 'cashierId', 'cashierName', 'customerId', 'customerName', 'subtotal',
    'discountPercent', 'discountAmount', 'total', 'cashAmount', 'cardAmount', 'changeAmount',
    'paymentMethod', 'note', 'createdAt', 'updatedAt', 'deletedAt',
  ],
  saleItems: ['id', 'storeId', 'saleId', 'productId', 'productName', 'barcode', 'quantity', 'unitCost', 'unitPrice', 'lineTotal', 'createdAt'],
  expenses: [
    'id', 'storeId', 'branchId', 'category', 'description', 'amount', 'method', 'expenseDate', 'employeeId', 'employeeName',
    'createdAt', 'updatedAt', 'deletedAt',
  ],
  payments: [
    'id', 'storeId', 'branchId', 'saleId', 'type', 'direction', 'method', 'amount', 'reference', 'note', 'employeeId',
    'createdAt', 'updatedAt', 'deletedAt',
  ],
  stockMovements: [
    'id', 'storeId', 'branchId', 'productId', 'productName', 'type', 'quantity', 'stockBefore', 'stockAfter', 'note', 'reference',
    'employeeId', 'employeeName', 'createdAt', 'updatedAt', 'deletedAt',
  ],
};

const DELETE_ORDER = [
  'saleItems', 'sales', 'payments', 'stockMovements', 'expenses', 'customers',
  'products', 'categories', 'branches', 'employees', 'settings',
];

// Zaxira nusxa faqat bitta do'kon ma'lumotlarini oladi.
export async function exportBackup(db: D1Database, storeId: string): Promise<Record<string, unknown>> {
  const data: Record<string, unknown[]> = {};
  for (const table of Object.keys(TABLE_COLUMNS)) {
    const res = await db.prepare(`SELECT * FROM ${table} WHERE storeId = ?`).bind(storeId).all<Record<string, unknown>>();
    data[table] = res.results ?? [];
  }
  return {
    app: 'universal-dokon-menejeri',
    version: 1,
    exportedAt: new Date().toISOString(),
    data,
  };
}

function asRows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object');
}

function cellValue(v: unknown): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') return v;
  return JSON.stringify(v);
}

function insertStmts(
  db: D1Database,
  table: string,
  rows: Record<string, unknown>[],
  storeId: string
): D1PreparedStatement[] {
  const cols = TABLE_COLUMNS[table];
  if (!cols || rows.length === 0) return [];
  const placeholders = `(${cols.map(() => '?').join(',')})`;
  return rows.map((row) => {
    // Tiklangan barcha yozuvlar joriy do'konga tegishli bo'ladi (eski boshqa do'kon zaxirasi ham).
    const forced: Record<string, unknown> = table === 'settings' ? { ...row, id: storeId, storeId } : { ...row, storeId };
    return db
      .prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES ${placeholders}`)
      .bind(...cols.map((c) => cellValue(forced[c])));
  });
}

export async function restoreBackup(
  db: D1Database,
  backup: unknown,
  currentAdmin: EmployeeRow,
  storeId: string
): Promise<{ counts: Record<string, number> }> {
  if (!backup || typeof backup !== 'object') throw new Error("Zaxira fayli noto'g'ri.");
  const obj = backup as { version?: unknown; data?: unknown };
  if (Number(obj.version) !== 1 || !obj.data || typeof obj.data !== 'object') {
    throw new Error("Zaxira fayli formati mos emas.");
  }
  const rawData = obj.data as Record<string, unknown>;
  // Boshqa do'konga tegishli eski xodim yozuvlari (agar mavjud bo'lsa) tashlab yuboriladi.
  const backupEmployees = asRows(rawData.employees).filter((e) => {
    const rowStore = e.storeId === undefined || e.storeId === null ? storeId : String(e.storeId);
    return rowStore === storeId;
  });
  const employees = backupEmployees.filter((e) => String(e.id ?? '') !== currentAdmin.id);
  const hasAdmin = employees.some(
    (e) => e.role === 'admin' && !e.deletedAt && Number(e.isActive) === 1
  );
  if (!hasAdmin) {
    // Hozirgi administrator zaxirada bo'lmasa ham, zaxirada boshqa administrator bo'lishi kerak.
    const adminInBackup = backupEmployees.find((e) => e.role === 'admin' && !e.deletedAt);
    if (!adminInBackup) {
      throw new Error("Zaxira nusxada faol administrator topilmadi. Tiklash bekor qilindi.");
    }
    // Hozirgi administratorni har holda saqlab qolamiz.
  }

  const adminRaw = await db
    .prepare('SELECT * FROM employees WHERE id = ? AND storeId = ?')
    .bind(currentAdmin.id, storeId)
    .first<Record<string, unknown>>();
  if (!adminRaw) throw new Error('Joriy administrator topilmadi.');
  employees.push(adminRaw);

  let settings = asRows(rawData.settings);
  if (settings.length === 0) {
    settings = [
      {
        id: storeId,
        storeId,
        data: JSON.stringify(DEFAULT_SETTINGS),
        updatedAt: new Date().toISOString(),
      },
    ];
  }
  // Faqat bitta asosiy sozlamalar yozuvi bo'ladi.
  settings = [settings[0]];

  let branches = asRows(rawData.branches);
  if (branches.length === 0) {
    branches = [
      {
        id: mainBranchId(storeId),
        storeId,
        name: DEFAULT_BRANCH_NAME,
        address: '',
        phone: '',
        isActive: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        deletedAt: null,
      },
    ];
  }
  if (!branches.some((b) => b.id === mainBranchId(storeId))) {
    branches.unshift({
      id: mainBranchId(storeId),
      storeId,
      name: DEFAULT_BRANCH_NAME,
      address: '',
      phone: '',
      isActive: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      deletedAt: null,
    });
  }
  // Zaxiradagi filial ID larini to'g'rilaymiz: filiallar jadvalida yo'q branchId asosiy filialga tushadi.
  const branchIds = new Set(branches.map((b) => String(b.id ?? '')));
  const data: Record<string, Record<string, unknown>[]> = {
    settings,
    branches,
    employees,
    categories: asRows(rawData.categories),
    products: asRows(rawData.products),
    customers: asRows(rawData.customers),
    sales: asRows(rawData.sales),
    saleItems: asRows(rawData.saleItems),
    expenses: asRows(rawData.expenses),
    payments: asRows(rawData.payments),
    stockMovements: asRows(rawData.stockMovements),
  };

  for (const table of BRANCH_SCOPED_TABLES) {
    for (const row of data[table]) {
      const raw = row.branchId;
      if (typeof raw !== 'string' || !raw || !branchIds.has(raw)) row.branchId = mainBranchId(storeId);
    }
  }

  // Faqat shu do'kon xodimlarining sessiyalari yopiladi; boshqa do'konlar sessiyasi tegilmaydi.
  await db
    .prepare(
      'DELETE FROM sessions WHERE employeeId <> ? AND employeeId IN (SELECT id FROM employees WHERE storeId = ?)'
    )
    .bind(currentAdmin.id, storeId)
    .run();

  const stmts: D1PreparedStatement[] = [];
  for (const table of DELETE_ORDER) {
    stmts.push(db.prepare(`DELETE FROM ${table} WHERE storeId = ?`).bind(storeId));
  }
  stmts.push(
    db.prepare('DELETE FROM processedOps WHERE storeId = ?').bind(storeId),
    db.prepare('DELETE FROM changeLog WHERE storeId = ?').bind(storeId),
    db.prepare('DELETE FROM loginAttempts')
  );
  for (const table of Object.keys(TABLE_COLUMNS)) {
    stmts.push(...insertStmts(db, table, data[table], storeId));
  }
  stmts.push(epochStmt(db, storeId));

  await db.batch(stmts);
  const counts: Record<string, number> = {};
  for (const [table, rows] of Object.entries(data)) counts[table] = rows.length;
  return { counts };
}

export async function getCurrentAdminRow(db: D1Database, id: string, storeId: string): Promise<EmployeeRow | null> {
  return getEmployeeById(db, id, storeId);
}
