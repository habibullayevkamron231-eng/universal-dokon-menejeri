import type { Employee, OpResult, QueuedOp, OutboxOp } from '../src/types';
import { auditStmt, getEmployeeById, logStmt, type EmployeeRow } from './db';
import { mainBranchId } from './schema';

class OpError extends Error {}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const round3 = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;
const str = (v: unknown, max = 500): string => String(v ?? '').trim().slice(0, max);
const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const isoOr = (v: unknown, fallback: string): string => {
  const s = String(v ?? '');
  return s && !Number.isNaN(Date.parse(s)) ? s : fallback;
};
const nowIso = () => new Date().toISOString();

function fail(message: string): never {
  throw new OpError(message);
}

function friendlyDbError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('UNIQUE constraint failed: products.barcode') || msg.includes('UNIQUE constraint failed: products.storeId, products.barcode')) {
    return 'Bu shtrix-kod allaqachon boshqa mahsulotga biriktirilgan.';
  }
  if (msg.includes('UNIQUE constraint failed: categories.name') || msg.includes('UNIQUE constraint failed: categories.storeId, categories.name')) {
    return 'Bu nomdagi kategoriya allaqachon mavjud.';
  }
  if (msg.includes('UNIQUE constraint failed: sales.receiptNo') || msg.includes('UNIQUE constraint failed: sales.storeId, sales.receiptNo')) {
    return 'Bu chek raqami allaqachon mavjud.';
  }
  if (msg.includes('UNIQUE constraint failed: employees.username')) return 'Bu login allaqachon band.';
  return 'Amalni saqlashda xatolik yuz berdi.';
}

function validPhoneOrEmpty(v: unknown): string {
  return str(v, 40);
}

function validBarcode(v: unknown): string {
  const code = str(v, 64);
  if (code.length < 1) fail('Shtrix-kod kiritilishi shart.');
  if (code.length > 64) fail('Shtrix-kod juda uzun.');
  return code;
}

// Amal uchun filialni tekshiradi. Bo'sh bo'lsa asosiy filialga biriktiradi.
async function resolveBranch(db: D1Database, storeId: string, raw: unknown): Promise<string> {
  const requested = String(raw ?? '').trim();
  if (!requested) return mainBranchId(storeId);
  const row = await db
    .prepare('SELECT id FROM branches WHERE id = ? AND storeId = ? AND deletedAt IS NULL')
    .bind(requested, storeId)
    .first<{ id: string }>();
  if (!row) fail("Tanlangan filial topilmadi yoki o'chirilgan.");
  return row.id;
}

function opEntityId(op: OutboxOp): string {
  switch (op.entity) {
    case 'sale':
      return String(op.data?.sale?.id ?? '');
    case 'stock':
      return String(op.data?.movement?.id ?? '');
    default:
      return String((op.data as { id?: string })?.id ?? '');
  }
}

function describeOp(op: OutboxOp): string {
  switch (op.entity) {
    case 'sale':
      return `Chek ${op.data?.sale?.receiptNo ?? ''}, summa ${op.data?.sale?.total ?? 0}`;
    case 'stock':
      return `${op.data?.movement?.productName ?? ''}: ${op.data?.movement?.type ?? ''} ${op.data?.movement?.quantity ?? ''}`;
    case 'product':
      return op.action === 'save' ? `${op.data?.name ?? ''} (narx ${op.data?.salePrice ?? 0})` : op.data?.id ?? '';
    case 'branch':
      return op.action === 'save' ? String(op.data?.name ?? '') : op.data?.id ?? '';
    case 'expense':
      return op.action === 'save' ? `${op.data?.category ?? ''}: ${op.data?.amount ?? 0}` : op.data?.id ?? '';
    case 'payment':
      return op.action === 'save' ? `${op.data?.type ?? ''}: ${op.data?.amount ?? 0}` : op.data?.id ?? '';
    case 'category':
    case 'customer':
      return op.action === 'save' ? String(op.data?.name ?? '') : op.data?.id ?? '';
    default:
      return '';
  }
}

async function productByBarcode(db: D1Database, storeId: string, barcode: string, excludeId = ''): Promise<{ id: string } | null> {
  return db
    .prepare('SELECT id FROM products WHERE storeId = ? AND barcode = ? AND deletedAt IS NULL AND id <> ?')
    .bind(storeId, barcode, excludeId)
    .first<{ id: string }>();
}

export async function applyQueuedOp(db: D1Database, queued: QueuedOp, sessionEmployee: Employee): Promise<OpResult> {
  const opId = String(queued?.opId ?? '');
  if (!opId) return { opId: '', ok: false, error: "Amal identifikatori yo'q." };
  try {
    const already = await db.prepare('SELECT opId FROM processedOps WHERE opId = ?').bind(opId).first();
    if (already) return { opId, ok: true };

    // Xavfsizlik: amal faqat uni yaratgan (hozir tizimga kirgan) xodim nomidan bajariladi.
    // Boshqa xodim ID sini yuborib, uning huquqlarini olishning oldi olinadi.
    const queuedActorId = String(queued.actorId ?? '');
    if (queuedActorId !== sessionEmployee.id) {
      return {
        opId,
        ok: false,
        retry: true,
        error: "Bu amal boshqa xodim tomonidan yaratilgan. U tizimga kirganda yuboriladi.",
      };
    }

    // Barcha amallar faqat sessiya egasining do'koni ichida bajariladi.
    const storeId = sessionEmployee.storeId;
    const actor = await getEmployeeById(db, sessionEmployee.id, storeId);
    if (!actor || !actor.isActive || actor.deletedAt) {
      fail("Amalni yaratgan xodim topilmadi yoki faolsizlantirilgan.");
    }
    const op = queued.op as OutboxOp;
    if (!op || typeof op !== 'object') fail("Amal formati noto'g'ri.");

    const now = nowIso();
    const stmts: D1PreparedStatement[] = [
      db.prepare('INSERT INTO processedOps (opId, storeId, actorId, createdAt) VALUES (?, ?, ?, ?)').bind(opId, storeId, actor.id, now),
    ];
    const logs: D1PreparedStatement[] = [];

    const switchRole = (roles: string[], message: string) => {
      if (!roles.includes(actor.role)) fail(message);
    };

    switch (op.entity) {
      case 'branch': {
        switchRole(['admin'], "Filiallarni faqat administrator boshqaradi.");
        if (op.action === 'save') {
          const b = op.data;
          const id = str(b?.id, 80);
          const name = str(b.name, 100);
          if (!id) fail("Filial identifikatori yo'q.");
          if (!name) fail('Filial nomi kiritilishi shart.');
          const createdAt = isoOr(b.createdAt, now);
          const isActive = b.isActive === false ? 0 : 1;
          stmts.push(
            db
              .prepare(
                `INSERT INTO branches (id, storeId, name, address, phone, isActive, createdAt, updatedAt, deletedAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
                 ON CONFLICT(id) DO UPDATE SET name = excluded.name, address = excluded.address,
                   phone = excluded.phone, isActive = excluded.isActive, updatedAt = excluded.updatedAt, deletedAt = NULL
                 WHERE branches.storeId = excluded.storeId`
              )
              .bind(id, storeId, name, str(b.address, 300), validPhoneOrEmpty(b.phone), isActive, createdAt, now)
          );
          logs.push(logStmt(db, storeId, 'branches', id, now));
        } else if (op.action === 'delete') {
          const id = str(op.data?.id, 80);
          if (!id) fail("Filial identifikatori yo'q.");
          if (id === mainBranchId(storeId)) fail("Asosiy filialni o'chirish mumkin emas.");
          const total = await db
            .prepare('SELECT COUNT(*) AS n FROM branches WHERE storeId = ? AND deletedAt IS NULL AND id <> ?')
            .bind(storeId, id)
            .first<{ n: number }>();
          if ((total?.n ?? 0) === 0) fail("Kamida bitta filial qolishi kerak.");
          const activeOthers = await db
            .prepare('SELECT COUNT(*) AS n FROM branches WHERE storeId = ? AND deletedAt IS NULL AND isActive = 1 AND id <> ?')
            .bind(storeId, id)
            .first<{ n: number }>();
          const target = await db
            .prepare('SELECT isActive FROM branches WHERE id = ? AND storeId = ? AND deletedAt IS NULL')
            .bind(id, storeId)
            .first<{ isActive: number }>();
          if (target?.isActive && (activeOthers?.n ?? 0) === 0) {
            fail("Kamida bitta faol filial qolishi kerak.");
          }
          stmts.push(
            db
              .prepare('UPDATE branches SET deletedAt = COALESCE(deletedAt, ?), isActive = 0, updatedAt = ? WHERE id = ? AND storeId = ?')
              .bind(now, now, id, storeId)
          );
          logs.push(logStmt(db, storeId, 'branches', id, now));
        } else fail("Noma'lum amal.");
        break;
      }

      case 'product': {
        if (op.action === 'save') {
          switchRole(['admin'], "Mahsulotni faqat administrator o'zgartira oladi.");
          const p = op.data;
          const id = str(p?.id, 80);
          if (!id) fail("Mahsulot identifikatori yo'q.");
          const name = str(p.name, 120);
          if (!name) fail('Mahsulot nomi kiritilishi shart.');
          const barcode = validBarcode(p.barcode);
          const dup = await productByBarcode(db, storeId, barcode, id);
          if (dup) fail('Bu shtrix-kod allaqachon boshqa mahsulotga biriktirilgan.');
          const costPrice = round2(num(p.costPrice));
          const salePrice = round2(num(p.salePrice));
          const minStock = round3(num(p.minStock));
          if (costPrice < 0) fail("Kelish narxi manfiy bo'lishi mumkin emas.");
          if (salePrice <= 0) fail("Sotish narxi noldan katta bo'lishi shart.");
          if (minStock < 0) fail("Minimal qoldiq manfiy bo'lishi mumkin emas.");
          const unit = str(p.unit, 20) || 'dona';
          const image = typeof p.image === 'string' ? p.image : '';
          if (image && !image.startsWith('data:image/')) fail("Mahsulot rasmi noto'g'ri formatda.");
          if (image.length > 1_500_000) fail('Mahsulot rasmi juda katta. Kichikroq rasm tanlang.');
          let categoryId: string | null = p.categoryId ? str(p.categoryId, 80) : null;
          if (categoryId) {
            const cat = await db
              .prepare('SELECT id FROM categories WHERE id = ? AND storeId = ? AND deletedAt IS NULL')
              .bind(categoryId, storeId)
              .first();
            if (!cat) fail('Tanlangan kategoriya topilmadi.');
          } else {
            categoryId = null;
          }
          const createdAt = isoOr(p.createdAt, now);
          const isActive = p.isActive === false ? 0 : 1;
          stmts.push(
            db
              .prepare(
                `INSERT INTO products
                 (id, storeId, name, barcode, categoryId, costPrice, salePrice, stockQty, minStock, image, unit, isActive, createdAt, updatedAt, deletedAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, NULL)
                 ON CONFLICT(id) DO UPDATE SET
                   name = excluded.name, barcode = excluded.barcode, categoryId = excluded.categoryId,
                   costPrice = excluded.costPrice, salePrice = excluded.salePrice, minStock = excluded.minStock,
                   image = excluded.image, unit = excluded.unit, isActive = excluded.isActive,
                   updatedAt = excluded.updatedAt, deletedAt = NULL
                 WHERE products.storeId = excluded.storeId`
              )
              .bind(id, storeId, name, barcode, categoryId, costPrice, salePrice, minStock, image, unit, isActive, createdAt, now)
          );
          logs.push(logStmt(db, storeId, 'products', id, now));
        } else if (op.action === 'delete') {
          switchRole(['admin'], "Mahsulotni faqat administrator o'chira oladi.");
          const id = str(op.data?.id, 80);
          if (!id) fail("Mahsulot identifikatori yo'q.");
          stmts.push(
            db
              .prepare('UPDATE products SET deletedAt = COALESCE(deletedAt, ?), updatedAt = ? WHERE id = ? AND storeId = ?')
              .bind(now, now, id, storeId)
          );
          logs.push(logStmt(db, storeId, 'products', id, now));
        } else if (op.action === 'barcode') {
          switchRole(['admin', 'storekeeper'], "Shtrix-kodni faqat administrator yoki omborchi biriktira oladi.");
          const id = str(op.data?.id, 80);
          const barcode = validBarcode(op.data?.barcode);
          const dup = await productByBarcode(db, storeId, barcode, id);
          if (dup) fail('Bu shtrix-kod allaqachon boshqa mahsulotga biriktirilgan.');
          const prod = await db
            .prepare('SELECT id FROM products WHERE id = ? AND storeId = ? AND deletedAt IS NULL')
            .bind(id, storeId)
            .first();
          if (!prod) fail('Mahsulot topilmadi.');
          stmts.push(
            db.prepare('UPDATE products SET barcode = ?, updatedAt = ? WHERE id = ? AND storeId = ?').bind(barcode, now, id, storeId)
          );
          logs.push(logStmt(db, storeId, 'products', id, now));
        } else fail("Noma'lum amal.");
        break;
      }

      case 'category': {
        switchRole(['admin'], "Kategoriyalarni faqat administrator boshqaradi.");
        if (op.action === 'save') {
          const c = op.data;
          const id = str(c?.id, 80);
          const name = str(c.name, 80);
          if (!id) fail("Kategoriya identifikatori yo'q.");
          if (!name) fail('Kategoriya nomi kiritilishi shart.');
          const dup = await db
            .prepare('SELECT id FROM categories WHERE storeId = ? AND name = ? COLLATE NOCASE AND deletedAt IS NULL AND id <> ?')
            .bind(storeId, name, id)
            .first();
          if (dup) fail('Bu nomdagi kategoriya allaqachon mavjud.');
          const color = /^#[0-9a-fA-F]{6}$/.test(String(c.color ?? '')) ? String(c.color) : '#0f766e';
          const description = str(c.description, 300);
          const createdAt = isoOr(c.createdAt, now);
          stmts.push(
            db
              .prepare(
                `INSERT INTO categories (id, storeId, name, description, color, createdAt, updatedAt, deletedAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
                 ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description,
                   color = excluded.color, updatedAt = excluded.updatedAt, deletedAt = NULL
                 WHERE categories.storeId = excluded.storeId`
              )
              .bind(id, storeId, name, description, color, createdAt, now)
          );
          logs.push(logStmt(db, storeId, 'categories', id, now));
        } else if (op.action === 'delete') {
          const id = str(op.data?.id, 80);
          const used = await db
            .prepare('SELECT COUNT(*) AS n FROM products WHERE categoryId = ? AND storeId = ? AND deletedAt IS NULL')
            .bind(id, storeId)
            .first<{ n: number }>();
          if ((used?.n ?? 0) > 0) fail("Bu kategoriyada mahsulotlar bor. Avval ularni boshqa kategoriyaga o'tkazing.");
          stmts.push(
            db
              .prepare('UPDATE categories SET deletedAt = COALESCE(deletedAt, ?), updatedAt = ? WHERE id = ? AND storeId = ?')
              .bind(now, now, id, storeId)
          );
          logs.push(logStmt(db, storeId, 'categories', id, now));
        } else fail("Noma'lum amal.");
        break;
      }

      case 'customer': {
        if (op.action === 'save') {
          switchRole(['admin', 'cashier'], "Mijozni faqat administrator yoki kassir saqlay oladi.");
          const c = op.data;
          const id = str(c?.id, 80);
          const name = str(c.name, 120);
          if (!id) fail("Mijoz identifikatori yo'q.");
          if (!name) fail('Mijoz ismi kiritilishi shart.');
          const createdAt = isoOr(c.createdAt, now);
          stmts.push(
            db
              .prepare(
                `INSERT INTO customers (id, storeId, name, phone, address, note, createdAt, updatedAt, deletedAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
                 ON CONFLICT(id) DO UPDATE SET name = excluded.name, phone = excluded.phone,
                   address = excluded.address, note = excluded.note, updatedAt = excluded.updatedAt, deletedAt = NULL
                 WHERE customers.storeId = excluded.storeId`
              )
              .bind(id, storeId, name, validPhoneOrEmpty(c.phone), str(c.address, 300), str(c.note, 500), createdAt, now)
          );
          logs.push(logStmt(db, storeId, 'customers', id, now));
        } else if (op.action === 'delete') {
          switchRole(['admin'], "Mijozni faqat administrator o'chira oladi.");
          const id = str(op.data?.id, 80);
          stmts.push(
            db
              .prepare('UPDATE customers SET deletedAt = COALESCE(deletedAt, ?), updatedAt = ? WHERE id = ? AND storeId = ?')
              .bind(now, now, id, storeId)
          );
          logs.push(logStmt(db, storeId, 'customers', id, now));
        } else fail("Noma'lum amal.");
        break;
      }

      case 'stock': {
        if (op.action !== 'create') fail("Noma'lum amal.");
        switchRole(['admin', 'storekeeper'], "Ombor amallarini faqat administrator yoki omborchi bajaradi.");
        const m = op.data?.movement;
        const id = str(m?.id, 80);
        const productId = str(m?.productId, 80);
        if (!id || !productId) fail("Ombor harakati ma'lumotlari to'liq emas.");
        if (!['in', 'out', 'adjustment'].includes(String(m.type))) fail("Ombor harakati turi noto'g'ri.");
        const product = await db
          .prepare('SELECT id, name, stockQty FROM products WHERE id = ? AND storeId = ? AND deletedAt IS NULL')
          .bind(productId, storeId)
          .first<{ id: string; name: string; stockQty: number }>();
        if (!product) fail('Mahsulot topilmadi yoki o\'chirilgan.');
        const before = round3(num(product.stockQty));
        let after = before;
        let delta = 0;
        if (m.type === 'in' || m.type === 'out') {
          // Mijoz harakat miqdorini ishorali yuboradi: kirim +, chiqim -. Shuning uchun
          // kirimda musbat, chiqimda manfiy qiymatni qabul qilamiz.
          delta = round3(num(m.quantity));
          if (m.type === 'in' && delta <= 0) fail("Miqdor noldan katta bo'lishi shart.");
          if (m.type === 'out' && delta >= 0) fail("Chiqim miqdori manfiy bo'lishi shart.");
          after = round3(before + delta);
          if (m.type === 'out' && after < -0.0001) {
            fail(`Omborda yetarli mahsulot yo'q: "${product.name}" (qoldiq: ${before}).`);
          }
        } else {
          const target = round3(num(op.data.targetStock, NaN));
          if (!Number.isFinite(target) || target < 0) fail("Inventarizatsiya qoldig'i noto'g'ri.");
          after = target;
          delta = round3(after - before);
        }
        const createdAt = isoOr(m.createdAt, now);
        const note = str(m.note, 400);
        const reference = str(m.reference, 80);
        if (m.type === 'out' && !note) fail("Chiqim uchun sabab (izoh) kiritilishi shart.");
        const branchId = await resolveBranch(db, storeId, m.branchId);
        stmts.push(
          db.prepare('UPDATE products SET stockQty = ?, updatedAt = ? WHERE id = ? AND storeId = ?').bind(after, now, productId, storeId),
          db
            .prepare(
              `INSERT INTO stockMovements
               (id, storeId, branchId, productId, productName, type, quantity, stockBefore, stockAfter, note, reference, employeeId, employeeName, createdAt, updatedAt, deletedAt)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
            )
            .bind(id, storeId, branchId, productId, product.name, m.type, delta, before, after, note, reference, actor.id, actor.name, createdAt, now)
        );
        logs.push(logStmt(db, storeId, 'stockMovements', id, now), logStmt(db, storeId, 'products', productId, now));
        break;
      }

      case 'expense': {
        switchRole(['admin'], "Xarajatlarni faqat administrator boshqaradi.");
        if (op.action === 'save') {
          const e = op.data;
          const id = str(e?.id, 80);
          const category = str(e.category, 80);
          const description = str(e.description, 400);
          const amount = round2(num(e.amount));
          const method = String(e.method);
          const expenseDate = str(e.expenseDate, 10);
          if (!id) fail("Xarajat identifikatori yo'q.");
          if (!category) fail('Xarajat turi kiritilishi shart.');
          if (!description) fail('Xarajat izohi kiritilishi shart.');
          if (amount <= 0) fail("Xarajat summasi noldan katta bo'lishi shart.");
          if (!['cash', 'card'].includes(method)) fail("To'lov usuli noto'g'ri.");
          if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) fail('Xarajat sanasi noto\'g\'ri.');
          const createdAt = isoOr(e.createdAt, now);
          const branchId = await resolveBranch(db, storeId, e.branchId);
          stmts.push(
            db
              .prepare(
                `INSERT INTO expenses (id, storeId, branchId, category, description, amount, method, expenseDate, employeeId, employeeName, createdAt, updatedAt, deletedAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
                 ON CONFLICT(id) DO UPDATE SET branchId = excluded.branchId, category = excluded.category, description = excluded.description,
                   amount = excluded.amount, method = excluded.method, expenseDate = excluded.expenseDate,
                   employeeId = excluded.employeeId, employeeName = excluded.employeeName,
                   updatedAt = excluded.updatedAt, deletedAt = NULL
                 WHERE expenses.storeId = excluded.storeId`
              )
              .bind(id, storeId, branchId, category, description, amount, method, expenseDate, actor.id, actor.name, createdAt, now)
          );
          logs.push(logStmt(db, storeId, 'expenses', id, now));
        } else if (op.action === 'delete') {
          const id = str(op.data?.id, 80);
          stmts.push(
            db
              .prepare('UPDATE expenses SET deletedAt = COALESCE(deletedAt, ?), updatedAt = ? WHERE id = ? AND storeId = ?')
              .bind(now, now, id, storeId)
          );
          logs.push(logStmt(db, storeId, 'expenses', id, now));
        } else fail("Noma'lum amal.");
        break;
      }

      case 'payment': {
        switchRole(['admin'], "To'lovlarni qo'lda faqat administrator kiritadi.");
        if (op.action === 'save') {
          const p = op.data;
          const id = str(p?.id, 80);
          const type = String(p.type);
          const direction = String(p.direction);
          const method = String(p.method);
          const amount = round2(num(p.amount));
          if (!id) fail("To'lov identifikatori yo'q.");
          if (!['manual', 'expense'].includes(type)) fail("To'lov turi noto'g'ri.");
          if (!['in', 'out'].includes(direction)) fail("To'lov yo'nalishi noto'g'ri.");
          if (!['cash', 'card'].includes(method)) fail("To'lov usuli noto'g'ri.");
          if (amount <= 0) fail("To'lov summasi noldan katta bo'lishi shart.");
          const createdAt = isoOr(p.createdAt, now);
          const branchId = await resolveBranch(db, storeId, p.branchId);
          stmts.push(
            db
              .prepare(
                `INSERT INTO payments (id, storeId, branchId, saleId, type, direction, method, amount, reference, note, employeeId, createdAt, updatedAt, deletedAt)
                 VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
                 ON CONFLICT(id) DO UPDATE SET branchId = excluded.branchId, type = excluded.type, direction = excluded.direction,
                   method = excluded.method, amount = excluded.amount, reference = excluded.reference,
                   note = excluded.note, employeeId = excluded.employeeId,
                   updatedAt = excluded.updatedAt, deletedAt = NULL
                 WHERE payments.storeId = excluded.storeId`
              )
              .bind(id, storeId, branchId, type, direction, method, amount, str(p.reference, 80), str(p.note, 400), actor.id, createdAt, now)
          );
          logs.push(logStmt(db, storeId, 'payments', id, now));
        } else if (op.action === 'delete') {
          const id = str(op.data?.id, 80);
          stmts.push(
            db
              .prepare('UPDATE payments SET deletedAt = COALESCE(deletedAt, ?), updatedAt = ? WHERE id = ? AND storeId = ?')
              .bind(now, now, id, storeId)
          );
          logs.push(logStmt(db, storeId, 'payments', id, now));
        } else fail("Noma'lum amal.");
        break;
      }

      case 'sale': {
        if (op.action !== 'create') fail("Noma'lum amal.");
        switchRole(['admin', 'cashier'], "Savdoni faqat administrator yoki kassir yakunlay oladi.");
        await buildSaleStatements(db, actor, storeId, op.data, now, stmts, logs);
        break;
      }

      default:
        fail("Noma'lum amal turi.");
    }

    logs.push(
      auditStmt(db, storeId, actor, `${op.entity}.${op.action}`, op.entity, opEntityId(op), describeOp(op), now)
    );
    stmts.push(...logs);
    await db.batch(stmts);
    return { opId, ok: true };
  } catch (err) {
    try {
      const done = await db.prepare('SELECT opId FROM processedOps WHERE opId = ?').bind(opId).first();
      if (done) return { opId, ok: true };
    } catch {
      // ignore
    }
    if (err instanceof OpError) return { opId, ok: false, error: err.message };
    return { opId, ok: false, error: friendlyDbError(err) };
  }
}

async function buildSaleStatements(
  db: D1Database,
  actor: EmployeeRow,
  storeId: string,
  data: Extract<OutboxOp, { entity: 'sale' }>['data'],
  now: string,
  stmts: D1PreparedStatement[],
  logs: D1PreparedStatement[]
): Promise<void> {
  const sale = data?.sale;
  const items = Array.isArray(data?.items) ? data.items : [];
  if (!sale || items.length === 0) fail("Savatcha bo'sh.");
  if (items.length > 300) fail('Bir chekda juda ko\'p mahsulot bor.');
  const saleId = str(sale.id, 80);
  const receiptNo = str(sale.receiptNo, 40);
  if (!saleId) fail("Savdo identifikatori yo'q.");
  if (!receiptNo) fail('Chek raqami yo\'q.');
  const dupSale = await db
    .prepare('SELECT id FROM sales WHERE (id = ?) OR (storeId = ? AND receiptNo = ?)')
    .bind(saleId, storeId, receiptNo)
    .first();
  if (dupSale) fail('Bu savdo yoki chek raqami allaqachon mavjud.');

  const discountPercent = round2(num(sale.discountPercent, 0));
  if (discountPercent < 0 || discountPercent > 100) fail("Chegirma 0% dan 100% gacha bo'lishi kerak.");
  if (actor.role === 'cashier') {
    const limit = round2(num(actor.allowedDiscountPercent, 0));
    if (discountPercent > limit + 0.0001) {
      fail(`Sizga ruxsat etilgan chegirma ${limit}% dan oshib ketdi.`);
    }
  }

  const productIds = [...new Set(items.map((i) => str(i.productId, 80)))];
  const placeholders = productIds.map(() => '?').join(',');
  const prodRes = await db
    .prepare(`SELECT id, name FROM products WHERE storeId = ? AND id IN (${placeholders})`)
    .bind(storeId, ...productIds)
    .all<{ id: string; name: string }>();
  const prodMap = new Map((prodRes.results ?? []).map((p) => [p.id, p.id]));

  const preparedItems = items.map((it) => {
    const id = str(it.id, 80);
    const productId = str(it.productId, 80);
    if (!id) fail("Savatcha elementida identifikator yo'q.");
    if (!productId || !prodMap.has(productId)) fail("Savatchadagi mahsulot topilmadi.");
    const quantity = round3(num(it.quantity));
    const unitPrice = round2(num(it.unitPrice));
    const unitCost = round2(num(it.unitCost));
    if (quantity <= 0) fail("Mahsulot miqdori noldan katta bo'lishi shart.");
    if (unitPrice <= 0) fail("Mahsulot narxi noto'g'ri.");
    if (unitCost < 0) fail("Mahsulot tannarxi noto'g'ri.");
    const lineTotal = round2(quantity * unitPrice);
    return {
      id,
      productId,
      productName: str(it.productName, 120) || 'Mahsulot',
      barcode: str(it.barcode, 64),
      quantity,
      unitCost,
      unitPrice,
      lineTotal,
      createdAt: isoOr(it.createdAt, isoOr(sale.createdAt, now)),
    };
  });

  const subtotal = round2(preparedItems.reduce((s, i) => s + i.lineTotal, 0));
  const discountAmount = round2((subtotal * discountPercent) / 100);
  const total = round2(subtotal - discountAmount);
  if (Math.abs(num(sale.total, total) - total) > 0.01) fail("Chek summasi noto'g'ri hisoblangan.");
  if (Math.abs(num(sale.subtotal, subtotal) - subtotal) > 0.01) fail("Chek oralig'i noto'g'ri hisoblangan.");
  if (Math.abs(num(sale.discountAmount, discountAmount) - discountAmount) > 0.01) fail("Chegirma summasi noto'g'ri hisoblangan.");

  const cashAmount = round2(num(sale.cashAmount));
  const cardAmount = round2(num(sale.cardAmount));
  if (cashAmount < 0 || cardAmount < 0) fail("To'lov summasi manfiy bo'lishi mumkin emas.");
  if (cardAmount > total + 0.001) fail("Karta to'lovi chek summasidan oshmasligi kerak.");
  const paid = round2(cashAmount + cardAmount);
  if (paid + 0.001 < total) fail("To'lov summasi chek summasidan kam.");
  const cardApplied = round2(Math.min(cardAmount, total));
  const cashApplied = round2(total - cardApplied);
  if (cashApplied > cashAmount + 0.001) fail("Naqd pul summasi yetarli emas.");
  const changeAmount = round2(Math.max(0, paid - total));
  const paymentMethod = cashAmount > 0 && cardAmount > 0 ? 'mixed' : cardAmount > 0 ? 'card' : 'cash';
  const createdAt = isoOr(sale.createdAt, now);
  const branchId = await resolveBranch(db, storeId, sale.branchId);
  const customerId = sale.customerId ? str(sale.customerId, 80) : null;
  const customerName = str(sale.customerName, 120) || 'Xaridor';
  const note = str(sale.note, 500);

  stmts.push(
    db
      .prepare(
        `INSERT INTO sales
         (id, storeId, branchId, receiptNo, cashierId, cashierName, customerId, customerName, subtotal, discountPercent, discountAmount,
          total, cashAmount, cardAmount, changeAmount, paymentMethod, note, createdAt, updatedAt, deletedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
      )
      .bind(
        saleId,
        storeId,
        branchId,
        receiptNo,
        actor.id,
        actor.name,
        customerId,
        customerName,
        subtotal,
        discountPercent,
        discountAmount,
        total,
        cashAmount,
        cardAmount,
        changeAmount,
        paymentMethod,
        note,
        createdAt,
        now
      )
  );
  logs.push(logStmt(db, storeId, 'sales', saleId, now));

  for (const it of preparedItems) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO saleItems (id, storeId, saleId, productId, productName, barcode, quantity, unitCost, unitPrice, lineTotal, createdAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(it.id, storeId, saleId, it.productId, it.productName, it.barcode, it.quantity, it.unitCost, it.unitPrice, it.lineTotal, it.createdAt)
    );
    logs.push(logStmt(db, storeId, 'saleItems', it.id, now));
  }

  const addPayment = (method: 'cash' | 'card', amount: number) => {
    if (amount <= 0) return;
    const payId = `pay-${saleId}-${method}`;
    stmts.push(
      db
        .prepare(
          `INSERT INTO payments (id, storeId, branchId, saleId, type, direction, method, amount, reference, note, employeeId, createdAt, updatedAt, deletedAt)
           VALUES (?, ?, ?, ?, 'sale', 'in', ?, ?, ?, ?, ?, ?, ?, NULL)`
        )
        .bind(payId, storeId, branchId, saleId, method, amount, receiptNo, `Savdo ${receiptNo}`, actor.id, createdAt, now)
    );
    logs.push(logStmt(db, storeId, 'payments', payId, now));
  };
  addPayment('cash', cashApplied);
  addPayment('card', cardApplied);

  for (const it of preparedItems) {
    const movementId = `sale-stock-${it.id}`;
    stmts.push(
      db
        .prepare('UPDATE products SET stockQty = ROUND(stockQty - ?, 3), updatedAt = ? WHERE id = ? AND storeId = ?')
        .bind(it.quantity, now, it.productId, storeId),
      db
        .prepare(
          `INSERT INTO stockMovements
           (id, storeId, branchId, productId, productName, type, quantity, stockBefore, stockAfter, note, reference, employeeId, employeeName, createdAt, updatedAt, deletedAt)
           SELECT ?, storeId, ?, id, ?, 'sale', ?, ROUND(stockQty + ?, 3), stockQty, ?, ?, ?, ?, ?, ?, NULL
           FROM products WHERE id = ? AND storeId = ?`
        )
        .bind(
          movementId,
          branchId,
          it.productName,
          -it.quantity,
          it.quantity,
          `Savdo ${receiptNo}`,
          receiptNo,
          actor.id,
          actor.name,
          createdAt,
          now,
          it.productId,
          storeId
        )
    );
    logs.push(logStmt(db, storeId, 'stockMovements', movementId, now), logStmt(db, storeId, 'products', it.productId, now));
  }
}
