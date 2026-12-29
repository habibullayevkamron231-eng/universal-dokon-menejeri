import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Employee, QueuedOp, Role, Settings } from '../src/types';
import {
  clearSessionCookie,
  createSession,
  destroySession,
  getSessionEmployee,
  getSessionHash,
  hashPassword,
  setSessionCookie,
  verifyPassword,
  type AppEnv,
} from './auth';
import { exportBackup, restoreBackup } from './backup';
import {
  auditStmt,
  ensureDb,
  epochStmt,
  fullDataset,
  getEmployeeById,
  getEpoch,
  logAudit,
  logStmt,
  maxChangeSeq,
  parseSettingsRow,
  pullChanges,
  toPublicEmployee,
  type EmployeeRow,
  type Env,
} from './db';
import { seedDemoData } from './demo';
import { applyQueuedOp } from './ops';
import { DEFAULT_ADMIN_HASH, DEFAULT_BRANCH_NAME, DEFAULT_SETTINGS, mainBranchId } from './schema';
import {
  deleteTelegramConfig,
  getTelegramConfig,
  publicTelegramStatus,
  runDueTelegramReports,
  saveTelegramConfig,
  sendTelegramMessage,
  testTelegramBot,
  type TelegramConfig,
} from './telegram';

const app = new Hono<AppEnv>();
const nowIso = () => new Date().toISOString();
const PUBLIC_PATHS = new Set(['/api/health', '/api/public/contact', '/api/auth/login', '/api/auth/logout', '/api/auth/register']);

// Xavfsizlik sarlavhalari: saytni boshqa sayt ichida ochish, skript qo'shish va ma'lumotni tashqariga chiqarishni cheklaydi.
const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': [
    "default-src 'self'",
    // Sayt xostingi o'zi qo'shadigan analitika skriptiga ruxsat beriladi.
    "script-src 'self' https://static.cloudflareinsights.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' https://cloudflareinsights.com",
    "worker-src 'self' blob:",
    "frame-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

// Barcha javoblarga (API va sahifalar) xavfsizlik sarlavhalarini qo'shamiz.
app.use('*', async (c, next) => {
  await next();
  const res = c.res;
  if (!res) return;
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  const path = new URL(c.req.url).pathname;
  if (path.startsWith('/api/')) {
    headers.set('Cache-Control', 'no-store');
  } else if (path.startsWith('/assets/')) {
    // Fayl nomida versiya (hash) bor, shuning uchun uni uzoq muddat keshlash mumkin.
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  }
  try {
    const body = res.status === 204 || res.status === 304 ? null : res.body;
    c.res = new Response(body, { status: res.status, statusText: res.statusText, headers });
  } catch {
    // Javob sarlavhalarini o'zgartirib bo'lmasa, asl javob qaytadi.
  }
});

function publicEmployee(emp: EmployeeRow): Employee {
  const { passwordHash: _passwordHash, ...pub } = emp;
  return pub;
}

app.use('/api/*', async (c, next) => {
  await ensureDb(c.env.DB);
  const method = c.req.method.toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    // Brauzerlar yozuv so'rovlarida Sec-Fetch-Site yuboradi. Proksi orqasida Origin hosti
    // tashqi domenga, so'rov URL hosti esa ichki manzilga teng bo'lishi mumkin, shuning uchun
    // faqat boshqa saytdan kelgan so'rovlarni rad etamiz (SameSite=Lax cookie bilan birga).
    if (c.req.header('sec-fetch-site') === 'cross-site') {
      return c.json({ error: "Ruxsat etilmagan manbadan so'rov." }, 403);
    }
  }
  await next();
});

app.use('/api/*', async (c, next) => {
  const path = new URL(c.req.url).pathname;
  if (c.req.method.toUpperCase() === 'OPTIONS' || PUBLIC_PATHS.has(path)) return next();
  const me = await getSessionEmployee(c, c.env.DB);
  if (!me) return c.json({ error: 'Sessiya tugagan yoki tizimga kirilmagan. Qayta kiring.' }, 401);
  c.set('employee', me);
  await next();
});

app.get('/api/health', (c) => c.json({ ok: true, time: nowIso(), app: 'universal-dokon-menejeri' }));

// Parolni unutgan xodim uchun administrator aloqasi (ochiq, faqat aloqa va do'kon nomi).
app.get('/api/public/contact', async (c) => {
  const db = c.env.DB;
  const username = String(c.req.query('username') ?? '').trim().toLowerCase();
  let contact = '';
  let storeName = '';

  if (username) {
    const emp = await db
      .prepare('SELECT storeId FROM employees WHERE username = ? COLLATE NOCASE AND deletedAt IS NULL')
      .bind(username)
      .first<{ storeId: string }>();
    if (emp) {
      const row = await db.prepare('SELECT * FROM settings WHERE storeId = ?').bind(emp.storeId).first<Record<string, unknown>>();
      const s = parseSettingsRow(row);
      contact = (s.adminContact || s.phone || '').trim();
      storeName = s.storeName;
    }
  }

  if (!contact) {
    // Login hali kiritilmagan bo'lsa: administrator aloqasi kiritilgan do'konni ko'rsatamiz.
    const rows = await db.prepare('SELECT * FROM settings').all<Record<string, unknown>>();
    const settingsRows = rows.results ?? [];
    const stores = await db.prepare('SELECT COUNT(*) AS n FROM stores').first<{ n: number }>();
    const storeCount = Number(stores?.n ?? 0);
    for (const row of settingsRows) {
      const s = parseSettingsRow(row);
      if ((s.adminContact || '').trim()) {
        contact = s.adminContact!.trim();
        storeName = s.storeName;
        break;
      }
    }
    if (!contact && storeCount === 1 && settingsRows.length === 1) {
      const s = parseSettingsRow(settingsRows[0]);
      contact = (s.phone || '').trim();
      storeName = s.storeName;
    }
  }

  // Hech qanday aloqa sozlanmagan bo'lsa, ilova qo'llab-quvvatlash aloqasini ko'rsatamiz.
  if (!contact) contact = '@HABIBULLAYEW_K';
  return c.json({ contact, storeName });
});

// ---------- AUTH ----------

app.post('/api/auth/login', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { username?: unknown; password?: unknown };
  const username = String(body.username ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (!username || !password) return c.json({ error: 'Login va parolni kiriting.' }, 400);

  const db = c.env.DB;
  const ip = c.req.header('cf-connecting-ip') || 'local';
  const attemptKey = `${ip}:${username}`;
  const ipKey = `ip:${ip}`;
  const now = new Date();
  const attempt = await db
    .prepare('SELECT count, resetAt FROM loginAttempts WHERE key = ?')
    .bind(attemptKey)
    .first<{ count: number; resetAt: string }>();
  if (attempt && attempt.resetAt > now.toISOString() && attempt.count >= 10) {
    return c.json({ error: "Juda ko'p noto'g'ri urinish. 15 daqiqadan so'ng qayta urinib ko'ring." }, 429);
  }
  // Bitta manzildan turli loginlar bilan urinishlarni ham cheklaymiz.
  const ipAttempt = await db
    .prepare('SELECT count, resetAt FROM loginAttempts WHERE key = ?')
    .bind(ipKey)
    .first<{ count: number; resetAt: string }>();
  if (ipAttempt && ipAttempt.resetAt > now.toISOString() && ipAttempt.count >= 40) {
    return c.json({ error: "Juda ko'p urinish. 15 daqiqadan so'ng qayta urinib ko'ring." }, 429);
  }

  const row = await db
    .prepare('SELECT * FROM employees WHERE username = ? COLLATE NOCASE AND deletedAt IS NULL')
    .bind(username)
    .first<Record<string, unknown>>();
  const storedHash = row ? String(row.passwordHash ?? '') : DEFAULT_ADMIN_HASH;
  const passwordOk = await verifyPassword(password, storedHash);
  const active = row ? Boolean(row.isActive) : false;

  if (!row || !passwordOk || !active) {
    const resetAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const currentCount = attempt && attempt.resetAt > now.toISOString() ? attempt.count : 0;
    await db.batch([
      db
        .prepare(
          `INSERT INTO loginAttempts (key, count, resetAt) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET count = excluded.count, resetAt = excluded.resetAt`
        )
        .bind(attemptKey, currentCount + 1, resetAt),
      db
        .prepare(
          `INSERT INTO loginAttempts (key, count, resetAt) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET count = excluded.count, resetAt = excluded.resetAt`
        )
        .bind(ipKey, (ipAttempt && ipAttempt.resetAt > now.toISOString() ? ipAttempt.count : 0) + 1, resetAt),
    ]);
    return c.json({ error: "Login yoki parol noto'g'ri." }, 401);
  }

  await db.batch([
    db.prepare('DELETE FROM loginAttempts WHERE key = ?').bind(attemptKey),
    db.prepare('DELETE FROM loginAttempts WHERE key = ?').bind(ipKey),
  ]);
  const token = await createSession(db, String(row.id));
  setSessionCookie(c, token);
  const emp: EmployeeRow = {
    ...(row as unknown as EmployeeRow),
    isActive: Boolean(row.isActive),
    mustChangePassword: Boolean(row.mustChangePassword),
  };
  await logAudit(db, String(row.storeId), { id: String(row.id), name: String(row.name) }, 'auth.login', 'employees', String(row.id), 'Tizimga kirdi');
  return c.json({ user: publicEmployee(emp) });
});

// Yangi do'kon (xaridor) uchun ro'yxatdan o'tish: do'kon, sozlamalar va admin yaratiladi.
app.post('/api/auth/register', async (c) => {
  const db = c.env.DB;
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const ip = c.req.header('cf-connecting-ip') || 'local';
  const now = new Date();
  const regKey = `reg:${ip}`;
  const attempt = await db
    .prepare('SELECT count, resetAt FROM loginAttempts WHERE key = ?')
    .bind(regKey)
    .first<{ count: number; resetAt: string }>();
  if (attempt && attempt.resetAt > now.toISOString() && attempt.count >= 10) {
    return c.json({ error: "Juda ko'p ro'yxatdan o'tish urinishi. Birozdan so'ng qayta urinib ko'ring." }, 429);
  }

  const storeName = String(body.storeName ?? '').trim().slice(0, 100);
  const name = String(body.name ?? '').trim().slice(0, 100);
  const username = String(body.username ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (storeName.length < 2) return c.json({ error: "Do'kon nomini kiriting (kamida 2 ta belgi)." }, 400);
  if (name.length < 2) return c.json({ error: "Ismni kiriting (kamida 2 ta belgi)." }, 400);
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return c.json({ error: 'Login 3-32 belgi: faqat lotin harflari, raqamlar, nuqta, chiziqcha.' }, 400);
  }
  if (password.length < 6) return c.json({ error: "Parol kamida 6 belgidan iborat bo'lishi kerak." }, 400);
  if (password.length > 128) return c.json({ error: 'Parol juda uzun.' }, 400);
  const existing = await db
    .prepare('SELECT id FROM employees WHERE username = ? COLLATE NOCASE')
    .bind(username)
    .first();
  if (existing) return c.json({ error: 'Bu login allaqachon band. Boshqa login tanlang.' }, 400);

  const ts = nowIso();
  const storeId = `store-${crypto.randomUUID()}`;
  const empId = `emp-${crypto.randomUUID()}`;
  const settingsData = JSON.stringify({ ...DEFAULT_SETTINGS, storeName });
  const hash = await hashPassword(password);
  const prevCount = attempt && attempt.resetAt > now.toISOString() ? attempt.count : 0;
  const branchId = mainBranchId(storeId);
  await db.batch([
    db.prepare('INSERT INTO stores (id, name, createdAt) VALUES (?, ?, ?)').bind(storeId, storeName, ts),
    db
      .prepare('INSERT INTO settings (id, storeId, data, updatedAt) VALUES (?, ?, ?, ?)')
      .bind(storeId, storeId, settingsData, ts),
    db
      .prepare(
        `INSERT INTO branches (id, storeId, name, address, phone, isActive, createdAt, updatedAt, deletedAt)
         VALUES (?, ?, ?, '', '', 1, ?, ?, NULL)`
      )
      .bind(branchId, storeId, DEFAULT_BRANCH_NAME, ts, ts),
    db
      .prepare(
        `INSERT INTO employees
         (id, storeId, name, username, passwordHash, role, phone, isActive, allowedDiscountPercent, mustChangePassword, createdAt, updatedAt, deletedAt)
         VALUES (?, ?, ?, ?, ?, 'admin', '', 1, 100, 0, ?, ?, NULL)`
      )
      .bind(empId, storeId, name, username, hash, ts, ts),
    db.prepare("INSERT INTO meta (key, value) VALUES (?, '1')").bind(`epoch:${storeId}`),
    logStmt(db, storeId, 'employees', empId, ts),
    logStmt(db, storeId, 'settings', storeId, ts),
    logStmt(db, storeId, 'branches', branchId, ts),
    db
      .prepare(
        `INSERT INTO loginAttempts (key, count, resetAt) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET count = excluded.count, resetAt = excluded.resetAt`
      )
      .bind(regKey, prevCount + 1, new Date(now.getTime() + 60 * 60 * 1000).toISOString()),
  ]);

  const token = await createSession(db, empId);
  setSessionCookie(c, token);
  const created = await getEmployeeById(db, empId, storeId);
  return c.json({ user: created ? publicEmployee(created) : null }, 201);
});

app.post('/api/auth/logout', async (c) => {
  const me = await getSessionEmployee(c, c.env.DB);
  await destroySession(c, c.env.DB);
  if (me) {
    await logAudit(c.env.DB, me.storeId, me, 'auth.logout', 'employees', me.id, 'Tizimdan chiqdi').catch(() => undefined);
  }
  return c.json({ ok: true });
});

app.get('/api/auth/me', (c) => c.json({ user: c.get('employee') }));

app.post('/api/auth/change-password', async (c) => {
  const me = c.get('employee');
  const body = (await c.req.json().catch(() => ({}))) as { currentPassword?: unknown; newPassword?: unknown };
  const currentPassword = String(body.currentPassword ?? '');
  const newPassword = String(body.newPassword ?? '');
  if (!currentPassword || !newPassword) return c.json({ error: 'Barcha maydonlarni to\'ldiring.' }, 400);
  if (newPassword.length < 6) return c.json({ error: "Yangi parol kamida 6 belgidan iborat bo'lishi kerak." }, 400);
  if (newPassword.length > 128) return c.json({ error: 'Yangi parol juda uzun.' }, 400);
  if (newPassword === currentPassword) return c.json({ error: 'Yangi parol eskisidan farq qilishi kerak.' }, 400);

  const row = await c.env.DB.prepare('SELECT passwordHash FROM employees WHERE id = ? AND storeId = ?')
    .bind(me.id, me.storeId)
    .first<{ passwordHash: string }>();
  if (!row || !(await verifyPassword(currentPassword, row.passwordHash))) {
    return c.json({ error: "Hozirgi parol noto'g'ri." }, 400);
  }
  const now = nowIso();
  const newHash = await hashPassword(newPassword);
  const tokenHash = await getSessionHash(c);
  const stmts = [
    c.env.DB.prepare(
      'UPDATE employees SET passwordHash = ?, mustChangePassword = 0, updatedAt = ? WHERE id = ? AND storeId = ?'
    ).bind(newHash, now, me.id, me.storeId),
    logStmt(c.env.DB, me.storeId, 'employees', me.id, now),
    auditStmt(c.env.DB, me.storeId, me, 'auth.change-password', 'employees', me.id, 'Parolni o\'zgartirdi', now),
  ];
  if (tokenHash) {
    stmts.push(c.env.DB.prepare('DELETE FROM sessions WHERE employeeId = ? AND tokenHash <> ?').bind(me.id, tokenHash));
  }
  await c.env.DB.batch(stmts);
  return c.json({ ok: true });
});

// ---------- SYNC ----------

app.post('/api/sync', async (c) => {
  const db = c.env.DB;
  const me = c.get('employee');
  const storeId = me.storeId;
  const body = (await c.req.json().catch(() => ({}))) as {
    cursor?: unknown;
    epoch?: unknown;
    ops?: unknown;
  };
  const cursor = Math.max(0, Math.floor(Number(body.cursor) || 0));
  const epoch = Math.floor(Number(body.epoch) || 0);
  const rawOps = Array.isArray(body.ops) ? body.ops.slice(0, 100) : [];
  const serverTime = nowIso();
  const currentEpoch = await getEpoch(db, storeId);

  if (epoch !== currentEpoch) {
    const changes = await fullDataset(db, storeId);
    const maxSeq = await maxChangeSeq(db, storeId);
    return c.json({
      ok: true,
      reset: true,
      epoch: currentEpoch,
      cursor: maxSeq,
      hasMore: false,
      changes,
      results: [],
      serverTime,
    });
  }

  const results = [];
  for (const raw of rawOps) {
    if (!raw || typeof raw !== 'object') {
      results.push({ opId: '', ok: false, error: "Amal formati noto'g'ri." });
      continue;
    }
    results.push(await applyQueuedOp(db, raw as QueuedOp, me));
  }
  const pulled = await pullChanges(db, storeId, cursor);
  return c.json({
    ok: true,
    epoch: currentEpoch,
    cursor: pulled.cursor,
    hasMore: pulled.hasMore,
    changes: pulled.changes,
    results,
    serverTime,
  });
});

// ---------- EMPLOYEES ----------

function validRole(v: unknown): v is Role {
  return v === 'admin' || v === 'cashier' || v === 'storekeeper';
}

function discountForRole(role: Role, value: unknown, fallback = 0): number {
  if (role === 'admin') return 100;
  if (role === 'storekeeper') return 0;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(0, Math.round(n * 100) / 100));
}

app.post('/api/employees', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Xodimlarni faqat administrator boshqaradi." }, 403);
  const db = c.env.DB;
  const storeId = me.storeId;
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = String(body.name ?? '').trim().slice(0, 100);
  const username = String(body.username ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  const role = body.role;
  const phone = String(body.phone ?? '').trim().slice(0, 40);
  if (name.length < 2) return c.json({ error: "Xodim ismini kiriting (kamida 2 ta belgi)." }, 400);
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return c.json({ error: "Login 3-32 belgi: faqat lotin harflari, raqamlar, nuqta, chiziqcha." }, 400);
  }
  if (password.length < 6) return c.json({ error: "Parol kamida 6 belgidan iborat bo'lishi kerak." }, 400);
  if (password.length > 128) return c.json({ error: 'Parol juda uzun.' }, 400);
  if (!validRole(role)) return c.json({ error: "Lavozimni tanlang." }, 400);
  const existing = await db.prepare('SELECT id FROM employees WHERE username = ? COLLATE NOCASE').bind(username).first();
  if (existing) return c.json({ error: 'Bu login allaqachon band. Boshqa login tanlang.' }, 400);

  const now = nowIso();
  const id = `emp-${crypto.randomUUID()}`;
  const allowed = discountForRole(role, body.allowedDiscountPercent, 10);
  const isActive = body.isActive === false || body.isActive === 0 ? 0 : 1;
  const hash = await hashPassword(password);
  await db.batch([
    db
      .prepare(
        `INSERT INTO employees (id, storeId, name, username, passwordHash, role, phone, isActive, allowedDiscountPercent, mustChangePassword, createdAt, updatedAt, deletedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL)`
      )
      .bind(id, storeId, name, username, hash, role, phone, isActive, allowed, now, now),
    logStmt(db, storeId, 'employees', id, now),
    auditStmt(db, storeId, me, 'employee.create', 'employees', id, `${name} (${username}), rol: ${role}`, now),
  ]);
  const created = await getEmployeeById(db, id, storeId);
  return c.json({ employee: created ? publicEmployee(created) : null }, 201);
});

app.put('/api/employees/:id', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Xodimlarni faqat administrator tahrirlaydi." }, 403);
  const db = c.env.DB;
  const storeId = me.storeId;
  const id = c.req.param('id');
  const target = await getEmployeeById(db, id, storeId);
  if (!target || target.deletedAt) return c.json({ error: 'Xodim topilmadi.' }, 404);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const self = target.id === me.id;

  const name = String(body.name ?? target.name).trim().slice(0, 100);
  const username = String(body.username ?? target.username).trim().toLowerCase();
  const role = body.role ?? target.role;
  const phone = String(body.phone ?? target.phone).trim().slice(0, 40);
  const isActive = body.isActive === undefined ? target.isActive : !(body.isActive === false || body.isActive === 0);
  const password = typeof body.password === 'string' ? body.password : '';

  if (name.length < 2) return c.json({ error: "Xodim ismini kiriting (kamida 2 ta belgi)." }, 400);
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return c.json({ error: "Login 3-32 belgi: faqat lotin harflari, raqamlar, nuqta, chiziqcha." }, 400);
  }
  if (!validRole(role)) return c.json({ error: "Lavozim noto'g'ri." }, 400);
  if (self) {
    if (role !== target.role) return c.json({ error: "O'z lavozimingizni o'zgartira olmaysiz." }, 400);
    if (!isActive) return c.json({ error: "O'zingizni faolsizlantira olmaysiz." }, 400);
    if (password) return c.json({ error: "O'z parolingizni profil bo'limida o'zgartiring." }, 400);
  }
  if (password && password.length < 6) return c.json({ error: "Parol kamida 6 belgidan iborat bo'lishi kerak." }, 400);
  if (password.length > 128) return c.json({ error: 'Parol juda uzun.' }, 400);

  const activeAdmins = await db
    .prepare("SELECT COUNT(*) AS n FROM employees WHERE storeId = ? AND role = 'admin' AND isActive = 1 AND deletedAt IS NULL AND id <> ?")
    .bind(storeId, target.id)
    .first<{ n: number }>();
  if (target.role === 'admin' && target.isActive && !target.deletedAt && (role !== 'admin' || !isActive) && (activeAdmins?.n ?? 0) === 0) {
    return c.json({ error: "Kamida bitta faol administrator qolishi kerak." }, 400);
  }
  const dup = await db.prepare('SELECT id FROM employees WHERE username = ? COLLATE NOCASE AND id <> ?').bind(username, id).first();
  if (dup) return c.json({ error: 'Bu login allaqachon band. Boshqa login tanlang.' }, 400);

  const allowed = discountForRole(role, body.allowedDiscountPercent ?? target.allowedDiscountPercent, target.allowedDiscountPercent);
  const now = nowIso();
  const stmts: D1PreparedStatement[] = [];
  if (password) {
    const hash = await hashPassword(password);
    stmts.push(
      db
        .prepare(
          `UPDATE employees SET name = ?, username = ?, role = ?, phone = ?, isActive = ?, allowedDiscountPercent = ?,
             passwordHash = ?, mustChangePassword = 1, updatedAt = ? WHERE id = ? AND storeId = ?`
        )
        .bind(name, username, role, phone, isActive ? 1 : 0, allowed, hash, now, id, storeId)
    );
  } else {
    stmts.push(
      db
        .prepare(
          `UPDATE employees SET name = ?, username = ?, role = ?, phone = ?, isActive = ?, allowedDiscountPercent = ?, updatedAt = ? WHERE id = ? AND storeId = ?`
        )
        .bind(name, username, role, phone, isActive ? 1 : 0, allowed, now, id, storeId)
    );
  }
  if (!self && (!isActive || password || role !== target.role)) {
    stmts.push(db.prepare('DELETE FROM sessions WHERE employeeId = ?').bind(id));
  }
  stmts.push(logStmt(db, storeId, 'employees', id, now));
  stmts.push(
    auditStmt(db, storeId, me, 'employee.update', 'employees', id, `${name} (${username}), rol: ${role}, faol: ${isActive ? 'ha' : 'yo\'q'}${password ? ', parol yangilandi' : ''}`, now)
  );
  await db.batch(stmts);
  const updated = await getEmployeeById(db, id, storeId);
  return c.json({ employee: updated ? publicEmployee(updated) : null });
});

app.delete('/api/employees/:id', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Xodimlarni faqat administrator o'chiradi." }, 403);
  if (c.req.param('id') === me.id) return c.json({ error: "O'zingizni o'chira olmaysiz." }, 400);
  const db = c.env.DB;
  const storeId = me.storeId;
  const target = await getEmployeeById(db, c.req.param('id'), storeId);
  if (!target || target.deletedAt) return c.json({ error: 'Xodim topilmadi.' }, 404);
  if (target.role === 'admin' && target.isActive) {
    const others = await db
      .prepare("SELECT COUNT(*) AS n FROM employees WHERE storeId = ? AND role = 'admin' AND isActive = 1 AND deletedAt IS NULL AND id <> ?")
      .bind(storeId, target.id)
      .first<{ n: number }>();
    if ((others?.n ?? 0) === 0) return c.json({ error: "Kamida bitta faol administrator qolishi kerak." }, 400);
  }
  const now = nowIso();
  await db.batch([
    db
      .prepare('UPDATE employees SET deletedAt = ?, isActive = 0, updatedAt = ? WHERE id = ? AND storeId = ?')
      .bind(now, now, target.id, storeId),
    db.prepare('DELETE FROM sessions WHERE employeeId = ?').bind(target.id),
    logStmt(db, storeId, 'employees', target.id, now),
    auditStmt(db, storeId, me, 'employee.delete', 'employees', target.id, `${target.name} (${target.username})`, now),
  ]);
  return c.json({ ok: true });
});

// ---------- SETTINGS ----------

app.put('/api/settings', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Sozlamalarni faqat administrator o'zgartiradi." }, 403);
  const db = c.env.DB;
  const storeId = me.storeId;
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const storeName = String(body.storeName ?? '').trim().slice(0, 100);
  if (!storeName) return c.json({ error: "Do'kon nomini kiriting." }, 400);
  const currentRow = await db.prepare('SELECT * FROM settings WHERE storeId = ?').bind(storeId).first<Record<string, unknown>>();
  const current = parseSettingsRow(currentRow);
  const now = nowIso();
  const next: Settings = {
    id: storeId,
    storeName,
    address: String(body.address ?? '').trim().slice(0, 300),
    phone: String(body.phone ?? '').trim().slice(0, 40),
    receiptFooter: String(body.receiptFooter ?? '').trim().slice(0, 300),
    adminContact: String(body.adminContact ?? current.adminContact ?? '').trim().slice(0, 80),
    updatedAt: now,
  };
  const data = JSON.stringify({
    storeName: next.storeName,
    address: next.address,
    phone: next.phone,
    receiptFooter: next.receiptFooter,
    adminContact: next.adminContact ?? '',
  });
  await db.batch([
    db
      .prepare(
        `INSERT INTO settings (id, storeId, data, updatedAt) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET data = excluded.data, updatedAt = excluded.updatedAt`
      )
      .bind(storeId, storeId, data, now),
    db.prepare('UPDATE stores SET name = ? WHERE id = ?').bind(storeName, storeId),
    logStmt(db, storeId, 'settings', storeId, now),
    auditStmt(db, storeId, me, 'settings.update', 'settings', storeId, `Do'kon nomi: ${storeName}`, now),
  ]);
  void current;
  return c.json({ settings: next });
});

// ---------- ADMIN: DEMO / CLEAR / BACKUP ----------

app.post('/api/admin/demo', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Namuna ma'lumotlarni faqat administrator yuklaydi." }, 403);
  try {
    const result = await seedDemoData(c.env.DB, me.storeId, me);
    await logAudit(c.env.DB, me.storeId, me, 'demo.load', 'products', '', `${result.categories} kategoriya, ${result.products} mahsulot`);
    return c.json({ ok: true, ...result });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Namuna ma'lumotlarni yuklab bo'lmadi." }, 400);
  }
});

app.post('/api/admin/clear', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Biznes ma'lumotlarini faqat administrator tozalaydi." }, 403);
  const db = c.env.DB;
  const storeId = me.storeId;
  const stmts: D1PreparedStatement[] = [
    'saleItems', 'sales', 'payments', 'stockMovements', 'expenses', 'customers', 'products', 'categories',
  ].map((table) => db.prepare(`DELETE FROM ${table} WHERE storeId = ?`).bind(storeId));
  stmts.push(
    db.prepare('DELETE FROM processedOps WHERE storeId = ?').bind(storeId),
    db.prepare('DELETE FROM changeLog WHERE storeId = ?').bind(storeId),
    epochStmt(db, storeId),
    auditStmt(db, storeId, me, 'data.clear', 'business', '', 'Biznes ma\'lumotlari tozalandi', nowIso())
  );
  await db.batch(stmts);
  return c.json({ ok: true });
});

app.get('/api/backup', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Zaxira nusxasini faqat administrator oladi." }, 403);
  const backup = await exportBackup(c.env.DB, me.storeId);
  const stamp = new Date().toISOString().slice(0, 10);
  c.header('Content-Disposition', `attachment; filename="universal-dokon-zaxira-${stamp}.json"`);
  c.header('Cache-Control', 'no-store');
  return c.json(backup);
});

app.post('/api/backup/restore', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Zaxira nusxasini faqat administrator tiklaydi." }, 403);
  const db = c.env.DB;
  const body = await c.req.json().catch(() => null);
  const backup = body && typeof body === 'object' && 'backup' in (body as Record<string, unknown>)
    ? (body as Record<string, unknown>).backup
    : body;
  const adminRow = await getEmployeeById(db, me.id, me.storeId);
  if (!adminRow) return c.json({ error: 'Administrator topilmadi.' }, 400);
  try {
    const result = await restoreBackup(db, backup, adminRow, me.storeId);
    await logAudit(db, me.storeId, me, 'backup.restore', 'backup', '', `Tiklandi: ${Object.entries(result.counts).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    return c.json({ ok: true, counts: result.counts });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Zaxira nusxasini tiklab bo'lmadi." }, 400);
  }
});

// ---------- AUDIT LOG ----------

app.get('/api/audit', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Amallar tarixini faqat administrator ko'radi." }, 403);
  const limit = Math.min(300, Math.max(1, Math.floor(Number(c.req.query('limit')) || 100)));
  const rows = await c.env.DB.prepare(
    'SELECT id, actorId, actorName, action, entity, entityId, detail, createdAt FROM auditLog WHERE storeId = ? ORDER BY createdAt DESC, id DESC LIMIT ?'
  )
    .bind(me.storeId, limit)
    .all<Record<string, unknown>>();
  return c.json({ entries: rows.results ?? [] });
});

// ---------- TELEGRAM INTEGRATION ----------

app.get('/api/integrations/telegram', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Telegram sozlamalarini faqat administrator ko'radi." }, 403);
  const config = await getTelegramConfig(c.env.DB, me.storeId);
  return c.json({ telegram: publicTelegramStatus(config) });
});

app.put('/api/integrations/telegram', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Telegram sozlamalarini faqat administrator o'zgartiradi." }, 403);
  const db = c.env.DB;
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const existing = await getTelegramConfig(db, me.storeId);
  const newToken = typeof body.botToken === 'string' ? body.botToken.trim() : '';
  const botToken = newToken || existing?.botToken || '';
  const chatId = String(body.chatId ?? existing?.chatId ?? '').trim().slice(0, 80);
  const enabled = body.enabled === true || body.enabled === 1 || body.enabled === 'true';
  const sendHourRaw = Number(body.sendHour ?? existing?.sendHour ?? 21);
  const sendHour = Number.isFinite(sendHourRaw) ? Math.min(23, Math.max(0, Math.floor(sendHourRaw))) : 21;
  const language = body.language === 'ru' || body.language === 'en' ? body.language : body.language === 'uz' ? 'uz' : existing?.language ?? 'uz';
  if (enabled && (!botToken || !chatId)) {
    return c.json({ error: 'Bot token va chat ID kiritilishi shart.' }, 400);
  }
  if (chatId && !/^-?\d{3,20}$|^@[A-Za-z0-9_]{4,32}$/.test(chatId)) {
    return c.json({ error: "Chat ID noto'g'ri. Masalan: 123456789 yoki @kanal_nomi." }, 400);
  }
  if (newToken) {
    const check = await testTelegramBot(newToken);
    if (!check.ok) return c.json({ error: `Bot token tekshiruvdan o'tmadi: ${check.error ?? 'xatolik'}` }, 400);
  }
  const config: TelegramConfig = {
    botToken,
    chatId,
    enabled,
    sendHour,
    language: language as TelegramConfig['language'],
    lastSentDate: existing?.lastSentDate ?? '',
  };
  await saveTelegramConfig(db, me.storeId, config);
  await logAudit(db, me.storeId, me, 'telegram.update', 'integrations', 'telegram', `Yoqilgan: ${enabled ? 'ha' : 'yo\'q'}, soat: ${sendHour}, chat: ${chatId}`);
  return c.json({ telegram: publicTelegramStatus(config) });
});

app.delete('/api/integrations/telegram', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Telegram sozlamalarini faqat administrator o'chiradi." }, 403);
  await deleteTelegramConfig(c.env.DB, me.storeId);
  await logAudit(c.env.DB, me.storeId, me, 'telegram.delete', 'integrations', 'telegram', 'Telegram integratsiyasi o\'chirildi');
  return c.json({ ok: true, telegram: publicTelegramStatus(null) });
});

app.post('/api/integrations/telegram/test', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Sinov xabarini faqat administrator yuboradi." }, 403);
  const config = await getTelegramConfig(c.env.DB, me.storeId);
  if (!config || !config.botToken || !config.chatId) {
    return c.json({ error: "Avval bot token va chat ID ni saqlang." }, 400);
  }
  const text = "✅ <b>Universal do'kon menejeri</b>\nTelegram integratsiyasi muvaffaqiyatli ulandi. Kunlik hisobotlar belgilangan vaqtda shu chatga yuboriladi.";
  const sent = await sendTelegramMessage(config.botToken, config.chatId, text);
  if (!sent.ok) return c.json({ error: sent.error || "Sinov xabarini yuborib bo'lmadi." }, 400);
  return c.json({ ok: true });
});

app.post('/api/integrations/telegram/send-now', async (c) => {
  const me = c.get('employee');
  if (me.role !== 'admin') return c.json({ error: "Hisobotni faqat administrator yuboradi." }, 403);
  const config = await getTelegramConfig(c.env.DB, me.storeId);
  if (!config || !config.botToken || !config.chatId) {
    return c.json({ error: "Avval bot token va chat ID ni saqlang." }, 400);
  }
  const res = await runDueTelegramReports(c.env.DB, { storeId: me.storeId, force: true });
  if (res.errors.length > 0) return c.json({ error: res.errors[0] }, 400);
  await logAudit(c.env.DB, me.storeId, me, 'telegram.report-sent', 'integrations', 'telegram', 'Kunlik hisobot qo\'lda yuborildi');
  return c.json({ ok: true, sent: res.sent });
});

// Vaqti kelgan hisobotlarni tekshirish (cron yoki mijoz chaqiruvi).
app.post('/api/integrations/telegram/run-due', async (c) => {
  await runDueTelegramReports(c.env.DB).catch(() => undefined);
  return c.json({ ok: true });
});

app.notFound((c) => {
  const path = c.req.path;
  if (!path.startsWith('/api/') && (c.req.method === 'GET' || c.req.method === 'HEAD') && c.env.ASSETS) {
    // Freebuff Sites muhitida statik fayllar va SPA yo'nalishlari ASSETS orqali beriladi.
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.json({ error: "So'ralgan yo'l topilmadi." }, 404);
});
app.onError((err, c) => {
  console.error('API error:', err);
  return c.json({ error: "Serverda kutilmagan xatolik yuz berdi. Birozdan so'ng qayta urinib ko'ring." }, 500);
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      (async () => {
        await ensureDb(env.DB);
        await runDueTelegramReports(env.DB);
      })().catch((err) => console.error('Scheduled telegram report error:', err))
    );
  },
} satisfies ExportedHandler<Env>;
