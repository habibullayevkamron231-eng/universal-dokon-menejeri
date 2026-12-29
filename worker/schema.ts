export const ADMIN_ID = 'emp-admin';

// Asosiy (mavjud) do'kon identifikatori. Eski ma'lumotlar shu do'konga tegishli bo'ladi.
export const MAIN_STORE_ID = 'store-main';

// Har bir do'konning asosiy filiali shu formatda bo'ladi.
export function mainBranchId(storeId: string): string {
  return `br-main-${storeId}`;
}

export const DEFAULT_BRANCH_NAME = 'Asosiy filial';

// Boshlang'ich administrator: login "admin", parol "admin123".
// Parol PBKDF2-SHA256 (100 000 marta) bilan xeshlangan.
export const DEFAULT_ADMIN_HASH =
  'pbkdf2$100000$lsEFrbinNmzO1qcZUParwQ==$tSf4mGkLNs0PjaBBiZqadoikH7clA1CgryPE4+f0pR4=';

export const DEFAULT_SETTINGS = {
  storeName: "Mening do'konim",
  address: '',
  phone: '',
  receiptFooter: 'Xaridingiz uchun rahmat! Yana kelib turing.',
  adminContact: '@HABIBULLAYEW_K',
};

// sales jadvali chek raqamini do'kon ichida takrorlanmasligi uchun (storeId, receiptNo) indeksi ishlatiladi.
// Shuning uchun receiptNo ustunida UNIQUE cheklovi yo'q.
const SALES_COLUMNS = `
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  branchId TEXT NOT NULL DEFAULT '',
  receiptNo TEXT NOT NULL,
  cashierId TEXT NOT NULL,
  cashierName TEXT NOT NULL,
  customerId TEXT,
  customerName TEXT NOT NULL DEFAULT 'Xaridor',
  subtotal REAL NOT NULL,
  discountPercent REAL NOT NULL DEFAULT 0,
  discountAmount REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL,
  cashAmount REAL NOT NULL DEFAULT 0,
  cardAmount REAL NOT NULL DEFAULT 0,
  changeAmount REAL NOT NULL DEFAULT 0,
  paymentMethod TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  deletedAt TEXT
`;

export function salesTableSql(name: string, ifNotExists = true): string {
  return `CREATE TABLE ${ifNotExists ? 'IF NOT EXISTS ' : ''}${name} (${SALES_COLUMNS})`;
}

// 1-qadam: faqat jadvallar (eski bazada ham xavfsiz bajariladi).
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS stores (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  isActive INTEGER NOT NULL DEFAULT 1,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  deletedAt TEXT
);
CREATE TABLE IF NOT EXISTS settings (
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  data TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  passwordHash TEXT NOT NULL,
  role TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  isActive INTEGER NOT NULL DEFAULT 1,
  allowedDiscountPercent REAL NOT NULL DEFAULT 0,
  mustChangePassword INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  deletedAt TEXT
);
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#0f766e',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  deletedAt TEXT
);
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  name TEXT NOT NULL,
  barcode TEXT NOT NULL,
  categoryId TEXT,
  costPrice REAL NOT NULL DEFAULT 0,
  salePrice REAL NOT NULL DEFAULT 0,
  stockQty REAL NOT NULL DEFAULT 0,
  minStock REAL NOT NULL DEFAULT 0,
  image TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT 'dona',
  isActive INTEGER NOT NULL DEFAULT 1,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  deletedAt TEXT
);
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  deletedAt TEXT
);
${salesTableSql('sales')};
CREATE TABLE IF NOT EXISTS saleItems (
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  saleId TEXT NOT NULL,
  productId TEXT NOT NULL,
  productName TEXT NOT NULL,
  barcode TEXT NOT NULL DEFAULT '',
  quantity REAL NOT NULL,
  unitCost REAL NOT NULL DEFAULT 0,
  unitPrice REAL NOT NULL,
  lineTotal REAL NOT NULL,
  createdAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON saleItems(saleId);
CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  branchId TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount REAL NOT NULL,
  method TEXT NOT NULL,
  expenseDate TEXT NOT NULL,
  employeeId TEXT NOT NULL,
  employeeName TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  deletedAt TEXT
);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  branchId TEXT NOT NULL DEFAULT '',
  saleId TEXT,
  type TEXT NOT NULL,
  direction TEXT NOT NULL,
  method TEXT NOT NULL,
  amount REAL NOT NULL,
  reference TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  employeeId TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  deletedAt TEXT
);
CREATE TABLE IF NOT EXISTS stockMovements (
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  branchId TEXT NOT NULL DEFAULT '',
  productId TEXT NOT NULL,
  productName TEXT NOT NULL,
  type TEXT NOT NULL,
  quantity REAL NOT NULL,
  stockBefore REAL NOT NULL,
  stockAfter REAL NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  employeeId TEXT NOT NULL,
  employeeName TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  deletedAt TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  tokenHash TEXT PRIMARY KEY,
  employeeId TEXT NOT NULL,
  expiresAt TEXT NOT NULL,
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS processedOps (
  opId TEXT PRIMARY KEY,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  actorId TEXT NOT NULL,
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS changeLog (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  storeId TEXT NOT NULL DEFAULT 'store-main',
  entity TEXT NOT NULL,
  entityId TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS loginAttempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  resetAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS auditLog (
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL,
  actorId TEXT NOT NULL,
  actorName TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL DEFAULT '',
  entityId TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS integrations (
  storeId TEXT NOT NULL,
  provider TEXT NOT NULL,
  config TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  PRIMARY KEY (storeId, provider)
);
`;

// 2-qadam: storeId ustunlari qo'shilgandan keyin yaratiladigan indekslar.
export const INDEX_SQL = `
CREATE INDEX IF NOT EXISTS idx_employees_store ON employees(storeId);
CREATE INDEX IF NOT EXISTS idx_branches_store ON branches(storeId);
CREATE INDEX IF NOT EXISTS idx_sales_branch ON sales(storeId, branchId, createdAt);
CREATE INDEX IF NOT EXISTS idx_expenses_branch ON expenses(storeId, branchId, expenseDate);
CREATE INDEX IF NOT EXISTS idx_audit_store_time ON auditLog(storeId, createdAt);
CREATE INDEX IF NOT EXISTS idx_products_store ON products(storeId);
CREATE INDEX IF NOT EXISTS idx_customers_store ON customers(storeId);
CREATE INDEX IF NOT EXISTS idx_sales_createdAt ON sales(createdAt);
CREATE INDEX IF NOT EXISTS idx_sales_store_receipt ON sales(storeId, receiptNo);
CREATE INDEX IF NOT EXISTS idx_payments_createdAt ON payments(createdAt);
CREATE INDEX IF NOT EXISTS idx_stock_movements_createdAt ON stockMovements(createdAt);
CREATE INDEX IF NOT EXISTS idx_change_log_store_seq ON changeLog(storeId, seq);
CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_name_active
  ON categories(storeId, name COLLATE NOCASE) WHERE deletedAt IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_barcode_active
  ON products(storeId, barcode) WHERE deletedAt IS NULL;
`;

export const SEED_TIME = '2026-12-25T00:00:00.000Z';

// Eski (bir do'konli) bazaga storeId ustunlarini qo'shish uchun jadvallar ro'yxati.
export const STORE_SCOPED_TABLES = [
  'settings',
  'branches',
  'employees',
  'categories',
  'products',
  'customers',
  'sales',
  'saleItems',
  'expenses',
  'payments',
  'stockMovements',
  'processedOps',
  'changeLog',
  'auditLog',
];

// Filial ustuni keyinroq qo'shilgan jadvallar.
export const BRANCH_SCOPED_TABLES = ['sales', 'expenses', 'payments', 'stockMovements'];
