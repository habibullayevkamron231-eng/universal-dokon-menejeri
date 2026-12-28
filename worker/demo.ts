import { logStmt } from './db';
import { mainBranchId } from './schema';

interface DemoProduct {
  name: string;
  category: string;
  cost: number;
  price: number;
  stock: number;
  min: number;
  unit: string;
  emoji: string;
  bg: string;
}

const DEMO_CATEGORIES = [
  { id: 'demo-cat-food', name: 'Oziq-ovqat', color: '#ea580c', description: "Don, yog', shakar va boshqa asosiy oziq-ovqatlar" },
  { id: 'demo-cat-drinks', name: 'Ichimliklar', color: '#0891b2', description: 'Gazli ichimliklar, suv va sharbatlar' },
  { id: 'demo-cat-dairy', name: 'Sut mahsulotlari', color: '#2563eb', description: 'Sut, yogurt, pishloq va tvorog' },
  { id: 'demo-cat-sweets', name: 'Shirinliklar', color: '#db2777', description: 'Shokolad, pechenye va konfetlar' },
  { id: 'demo-cat-home', name: 'Maishiy kimyo', color: '#7c3aed', description: 'Kir yuvish va tozalash vositalari' },
  { id: 'demo-cat-bakery', name: 'Non mahsulotlari', color: '#ca8a04', description: 'Non va non mahsulotlari' },
  { id: 'demo-cat-tea', name: 'Choy va qahva', color: '#0f766e', description: 'Choy, qahva va kakao' },
  { id: 'demo-cat-kids', name: 'Bolalar mahsulotlari', color: '#475569', description: 'Taglik va bolalar gigiyenasi' },
];

const DEMO_PRODUCTS: DemoProduct[] = [
  { name: "Oq shakar 1 kg", category: 'demo-cat-food', cost: 11000, price: 14500, stock: 40, min: 10, unit: 'dona', emoji: '🧂', bg: '#fef3c7' },
  { name: "O'simlik yog'i 1 l", category: 'demo-cat-food', cost: 17000, price: 22500, stock: 24, min: 6, unit: 'litr', emoji: '🫗', bg: '#fef9c3' },
  { name: 'Guruch Lazer 1 kg', category: 'demo-cat-food', cost: 14000, price: 18500, stock: 18, min: 5, unit: 'dona', emoji: '🍚', bg: '#f1f5f9' },
  { name: 'Makaron 400 g', category: 'demo-cat-food', cost: 6500, price: 9000, stock: 30, min: 8, unit: 'paket', emoji: '🍝', bg: '#ffedd5' },
  { name: 'Coca-Cola 1.5 l', category: 'demo-cat-drinks', cost: 10500, price: 14000, stock: 36, min: 12, unit: 'dona', emoji: '🥤', bg: '#fee2e2' },
  { name: 'Mineral suv 1 l', category: 'demo-cat-drinks', cost: 3000, price: 4500, stock: 50, min: 15, unit: 'dona', emoji: '💧', bg: '#e0f2fe' },
  { name: 'Fanta 1 l', category: 'demo-cat-drinks', cost: 8500, price: 11500, stock: 0, min: 6, unit: 'dona', emoji: '🍊', bg: '#ffedd5' },
  { name: 'Sut 1 l', category: 'demo-cat-dairy', cost: 9000, price: 12000, stock: 15, min: 8, unit: 'dona', emoji: '🥛', bg: '#eff6ff' },
  { name: 'Yogurt 500 g', category: 'demo-cat-dairy', cost: 12000, price: 16000, stock: 10, min: 5, unit: 'dona', emoji: '🍦', bg: '#fce7f3' },
  { name: 'Pishloq 200 g', category: 'demo-cat-dairy', cost: 22000, price: 29000, stock: 6, min: 4, unit: 'dona', emoji: '🧀', bg: '#fef9c3' },
  { name: 'Shokolad 90 g', category: 'demo-cat-sweets', cost: 8000, price: 11000, stock: 42, min: 12, unit: 'dona', emoji: '🍫', bg: '#f5ebe0' },
  { name: 'Pechenye 300 g', category: 'demo-cat-sweets', cost: 9500, price: 13000, stock: 5, min: 8, unit: 'paket', emoji: '🍪', bg: '#fef3c7' },
  { name: 'Kir yuvish kukuni 3 kg', category: 'demo-cat-home', cost: 38000, price: 48000, stock: 9, min: 4, unit: 'paket', emoji: '🧺', bg: '#ede9fe' },
  { name: 'Idish yuvish vositasi 500 ml', category: 'demo-cat-home', cost: 11000, price: 15500, stock: 14, min: 5, unit: 'dona', emoji: '🧴', bg: '#e0e7ff' },
  { name: 'Non (bitta)', category: 'demo-cat-bakery', cost: 3500, price: 5000, stock: 20, min: 10, unit: 'dona', emoji: '🍞', bg: '#fef3c7' },
  { name: 'Qora choy 100 g', category: 'demo-cat-tea', cost: 18000, price: 24500, stock: 25, min: 8, unit: 'paket', emoji: '🍵', bg: '#d1fae5' },
  { name: 'Kofe 3-in-1 (20 paket)', category: 'demo-cat-tea', cost: 28000, price: 36000, stock: 16, min: 6, unit: 'paket', emoji: '☕', bg: '#f5ebe0' },
  { name: "Bolalar tagligi 4-o'lcham", category: 'demo-cat-kids', cost: 26000, price: 34000, stock: 3, min: 6, unit: 'paket', emoji: '🧷', bg: '#e2e8f0' },
];

function ean13(prefix12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(prefix12[i]) * (i % 2 === 0 ? 1 : 3);
  return prefix12 + String((10 - (sum % 10)) % 10);
}

function svgImage(emoji: string, bg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><rect width="320" height="320" rx="36" fill="${bg}"/><circle cx="160" cy="160" r="120" fill="#ffffff" fill-opacity="0.55"/><text x="160" y="212" font-size="150" text-anchor="middle">${emoji}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function seedDemoData(
  db: D1Database,
  storeId: string,
  actor: { id: string; name: string }
): Promise<{ categories: number; products: number }> {
  const active = await db
    .prepare('SELECT COUNT(*) AS n FROM products WHERE storeId = ? AND deletedAt IS NULL')
    .bind(storeId)
    .first<{ n: number }>();
  if ((active?.n ?? 0) > 0) {
    throw new Error("Namuna ma'lumotlarni faqat bo'sh bazaga yuklash mumkin. Avval mavjud mahsulotlarni o'chiring.");
  }
  const now = new Date().toISOString();
  const stmts: D1PreparedStatement[] = [];
  // Namuna ID lari do'konlar to'qnashmasligi uchun do'kon id si bilan boshlanadi.
  const catIdOf = (baseId: string) => `${storeId}-${baseId}`;

  for (const c of DEMO_CATEGORIES) {
    const catId = catIdOf(c.id);
    stmts.push(
      db
        .prepare(
          `INSERT INTO categories (id, storeId, name, description, color, createdAt, updatedAt, deletedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
           ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description,
             color = excluded.color, updatedAt = excluded.updatedAt, deletedAt = NULL
           WHERE categories.storeId = excluded.storeId`
        )
        .bind(catId, storeId, c.name, c.description, c.color, now, now),
      logStmt(db, storeId, 'categories', catId, now)
    );
  }

  DEMO_PRODUCTS.forEach((p, idx) => {
    const id = `${storeId}-demo-prod-${String(idx + 1).padStart(2, '0')}`;
    const movementId = `demo-stock-${id}`;
    const barcode = ean13(`4780001000${String(idx + 1).padStart(2, '0')}`);
    const image = svgImage(p.emoji, p.bg);
    stmts.push(
      db
        .prepare(
          `INSERT INTO products
           (id, storeId, name, barcode, categoryId, costPrice, salePrice, stockQty, minStock, image, unit, isActive, createdAt, updatedAt, deletedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL)
           ON CONFLICT(id) DO UPDATE SET name = excluded.name, barcode = excluded.barcode,
             categoryId = excluded.categoryId, costPrice = excluded.costPrice, salePrice = excluded.salePrice,
             stockQty = excluded.stockQty, minStock = excluded.minStock, image = excluded.image,
             unit = excluded.unit, isActive = 1, updatedAt = excluded.updatedAt, deletedAt = NULL
           WHERE products.storeId = excluded.storeId`
        )
        .bind(id, storeId, p.name, barcode, catIdOf(p.category), p.cost, p.price, p.stock, p.min, image, p.unit, now, now),
      db
        .prepare(
          `INSERT INTO stockMovements
           (id, storeId, branchId, productId, productName, type, quantity, stockBefore, stockAfter, note, reference, employeeId, employeeName, createdAt, updatedAt, deletedAt)
           VALUES (?, ?, ?, ?, ?, 'in', ?, 0, ?, ?, 'DEMO', ?, ?, ?, ?, NULL)
           ON CONFLICT(id) DO UPDATE SET quantity = excluded.quantity, stockAfter = excluded.stockAfter, updatedAt = excluded.updatedAt`
        )
        .bind(movementId, storeId, mainBranchId(storeId), id, p.name, p.stock, p.stock, "Namuna boshlang'ich qoldiq", actor.id, actor.name, now, now),
      logStmt(db, storeId, 'products', id, now),
      logStmt(db, storeId, 'stockMovements', movementId, now)
    );
  });

  await db.batch(stmts);
  return { categories: DEMO_CATEGORIES.length, products: DEMO_PRODUCTS.length };
}
