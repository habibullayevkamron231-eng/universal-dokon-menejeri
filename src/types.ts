export type Role = 'admin' | 'cashier' | 'storekeeper';
export type Lang = 'uz' | 'ru' | 'en';

export interface Branch {
  id: string;
  name: string;
  address: string;
  phone: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export type PaymentMethod = 'cash' | 'card' | 'mixed';
export type MovementType = 'in' | 'out' | 'sale' | 'adjustment';
export type PaymentType = 'sale' | 'expense' | 'manual';

export interface Employee {
  id: string;
  storeId: string;
  name: string;
  username: string;
  role: Role;
  phone: string;
  isActive: boolean;
  allowedDiscountPercent: number;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  color: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Product {
  id: string;
  name: string;
  barcode: string;
  categoryId: string | null;
  costPrice: number;
  salePrice: number;
  stockQty: number;
  minStock: number;
  image: string;
  unit: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Sale {
  id: string;
  branchId: string;
  receiptNo: string;
  cashierId: string;
  cashierName: string;
  customerId: string | null;
  customerName: string;
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  total: number;
  cashAmount: number;
  cardAmount: number;
  changeAmount: number;
  paymentMethod: PaymentMethod;
  note: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface SaleItem {
  id: string;
  saleId: string;
  productId: string;
  productName: string;
  barcode: string;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  lineTotal: number;
  createdAt: string;
}

export interface Expense {
  id: string;
  branchId: string;
  category: string;
  description: string;
  amount: number;
  method: 'cash' | 'card';
  expenseDate: string;
  employeeId: string;
  employeeName: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Payment {
  id: string;
  branchId: string;
  saleId: string | null;
  type: PaymentType;
  direction: 'in' | 'out';
  method: 'cash' | 'card';
  amount: number;
  reference: string;
  note: string;
  employeeId: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface StockMovement {
  id: string;
  branchId: string;
  productId: string;
  productName: string;
  type: MovementType;
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  note: string;
  reference: string;
  employeeId: string;
  employeeName: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Settings {
  id: string;
  storeName: string;
  address: string;
  phone: string;
  receiptFooter: string;
  /** Parolni unutgan xodimlar kirish sahifasida ko'radigan administrator aloqasi (telefon yoki Telegram). */
  adminContact?: string;
  updatedAt: string;
}

export interface Dataset {
  settings: Settings;
  branches: Branch[];
  categories: Category[];
  products: Product[];
  customers: Customer[];
  employees: Employee[];
  sales: Sale[];
  saleItems: SaleItem[];
  expenses: Expense[];
  payments: Payment[];
  stockMovements: StockMovement[];
}

export type EntityName = keyof Dataset;

export interface TelegramStatus {
  enabled: boolean;
  chatId: string;
  sendHour: number;
  hasToken: boolean;
  lastSentDate: string;
}

export interface AuditEntry {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  entity: string;
  entityId: string;
  detail: string;
  createdAt: string;
}

export interface SalePayload {
  sale: Sale;
  items: SaleItem[];
  payments: Payment[];
  movements: StockMovement[];
}

export type OutboxOp =
  | { entity: 'branch'; action: 'save'; data: Branch }
  | { entity: 'branch'; action: 'delete'; data: { id: string; deletedAt: string } }
  | { entity: 'product'; action: 'save'; data: Product }
  | { entity: 'product'; action: 'delete'; data: { id: string; deletedAt: string } }
  | { entity: 'product'; action: 'barcode'; data: { id: string; barcode: string } }
  | { entity: 'category'; action: 'save'; data: Category }
  | { entity: 'category'; action: 'delete'; data: { id: string; deletedAt: string } }
  | { entity: 'customer'; action: 'save'; data: Customer }
  | { entity: 'customer'; action: 'delete'; data: { id: string; deletedAt: string } }
  | { entity: 'sale'; action: 'create'; data: SalePayload }
  | { entity: 'stock'; action: 'create'; data: { movement: StockMovement; targetStock?: number } }
  | { entity: 'expense'; action: 'save'; data: Expense }
  | { entity: 'expense'; action: 'delete'; data: { id: string; deletedAt: string } }
  | { entity: 'payment'; action: 'save'; data: Payment }
  | { entity: 'payment'; action: 'delete'; data: { id: string; deletedAt: string } };

export interface QueuedOp {
  opId: string;
  actorId: string;
  createdAt: string;
  op: OutboxOp;
}

export interface SyncChangeRow {
  [key: string]: unknown;
}

export type SyncChanges = Partial<Record<EntityName | 'saleItems', SyncChangeRow[]>> & {
  saleItems?: SaleItem[];
};

export interface OpResult {
  opId: string;
  ok: boolean;
  retry?: boolean;
  error?: string;
}

export interface SyncResponse {
  ok: true;
  reset?: boolean;
  epoch: number;
  cursor: number;
  hasMore: boolean;
  changes: SyncChanges;
  results: OpResult[];
  serverTime: string;
}

export interface OfflineCredential {
  username: string;
  userId: string;
  salt: string;
  verifier: string;
  iterations: number;
  user: Employee;
}

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrator',
  cashier: 'Kassir',
  storekeeper: 'Omborchi',
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  admin: "Barcha bo'limlarga kirish, xodimlar, narxlar, hisobotlar va sozlamalar.",
  cashier: "Savdo kassasi, shtrix-kod orqali qidirish, o'z savdolari va ruxsat etilgan chegirma.",
  storekeeper: "Omborga kirim/chiqim, qoldiqlar, inventarizatsiya va shtrix-kod biriktirish.",
};

export const CATEGORY_COLORS = ['#0f766e', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#ca8a04', '#0891b2', '#475569'];
