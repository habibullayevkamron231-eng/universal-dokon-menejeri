// Universal do'kon menejeri 2.0 — API integratsiya sinovlari.
// Ishlatish: BASE_URL=http://127.0.0.1:3100 node scripts/api-test.mjs
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3100';
let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, extra = '') {
  if (cond) {
    passed += 1;
    console.log('  ok  ' + name);
  } else {
    failed += 1;
    failures.push(name + (extra ? ' — ' + extra : ''));
    console.log('FAIL  ' + name + (extra ? ' — ' + extra : ''));
  }
}

async function req(path, { method = 'GET', body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data, cookie: res.headers.getSetCookie?.().map((c) => c.split(';')[0]).join('; ') || '' };
}

const uid = Date.now().toString(36) + Math.floor(Math.random() * 1e4);
const adminUser = 'adm_' + uid;
const cashierUser = 'csh_' + uid;
let adminCookie = '';
let admin;
let branchMainId;
let epoch = 0;
let cursor = 0;

async function sync(ops = [], cookie = adminCookie) {
  const res = await req('/api/sync', { method: 'POST', cookie, body: { cursor, epoch, ops } });
  if (res.status === 200 && res.data) {
    if (res.data.epoch !== undefined) epoch = res.data.epoch;
    if (res.data.cursor !== undefined) cursor = res.data.cursor;
  }
  return res;
}

function opId(tag) {
  return 'test-' + tag + '-' + Math.random().toString(36).slice(2, 10);
}

const now = new Date().toISOString();
const branchId = 'br-test-' + uid;
const productId = 'prod-test-' + uid;
const saleId = 'sale-test-' + uid;

console.log('1) Yangi do\'kon ro\'yxatdan o\'tkazish va asosiy filial');
{
  const r = await req('/api/auth/register', {
    method: 'POST',
    body: { storeName: "Test Do'kon", name: 'Admin Test', username: adminUser, password: 'secret123' },
  });
  check('register 201', r.status === 201, `status ${r.status}`);
  check('register admin roli', r.data?.user?.role === 'admin');
  admin = r.data.user;
  adminCookie = r.cookie;
  check('session cookie berildi', adminCookie.includes('udm_session='));

  const s = await sync([]);
  check('birinchi sync reset', s.status === 200 && s.data?.reset === true, JSON.stringify(s.data).slice(0, 120));
  const branches = s.data?.changes?.branches ?? [];
  check('asosiy filial yaratildi', branches.length === 1 && branches[0].name === 'Asosiy filial', JSON.stringify(branches));
  branchMainId = branches[0]?.id;
  check('main branchId formati', branchMainId === `br-main-${admin.storeId}`, String(branchMainId));

  const me = await req('/api/auth/me', { cookie: adminCookie });
  check('me admin', me.data?.user?.username === adminUser);
}

console.log('2) Filial qo\'shish, mahsulot va savdo (offline navbat orqali)');
{
  const saveBranch = await sync([
    {
      opId: opId('branch'),
      actorId: admin.id,
      createdAt: now,
      op: {
        entity: 'branch',
        action: 'save',
        data: { id: branchId, name: 'Chilonzor filiali', address: 'Chilonzor, 1-uy', phone: '+998901112233', isActive: true, createdAt: now, updatedAt: now, deletedAt: null },
      },
    },
  ]);
  check('filial saqlandi', saveBranch.data?.results?.[0]?.ok === true, JSON.stringify(saveBranch.data?.results));
  check('javobda yangi filial keladi', (saveBranch.data?.changes?.branches ?? []).some((b) => b.id === branchId));

  const saveProduct = await sync([
    {
      opId: opId('product'),
      actorId: admin.id,
      createdAt: now,
      op: {
        entity: 'product',
        action: 'save',
        data: { id: productId, name: 'Test shakar 1 kg', barcode: '200' + Date.now().toString().slice(-10), categoryId: null, costPrice: 10000, salePrice: 15000, stockQty: 0, minStock: 2, image: '', unit: 'dona', isActive: true, createdAt: now, updatedAt: now, deletedAt: null },
      },
    },
    {
      opId: opId('stock'),
      actorId: admin.id,
      createdAt: now,
      op: {
        entity: 'stock',
        action: 'create',
        data: {
          movement: { id: 'mov-test-' + uid, branchId, productId, productName: 'Test shakar 1 kg', type: 'in', quantity: 20, stockBefore: 0, stockAfter: 20, note: 'Boshlang\'ich', reference: 'TEST', employeeId: admin.id, employeeName: admin.name, createdAt: now, updatedAt: now, deletedAt: null },
          targetStock: undefined,
        },
      },
    },
  ]);
  check('mahsulot va kirim saqlandi', saveProduct.data?.results?.every((r) => r.ok), JSON.stringify(saveProduct.data?.results));

  const salePayload = {
    sale: {
      id: saleId, branchId, receiptNo: 'CHK-TEST-' + uid, cashierId: admin.id, cashierName: admin.name, customerId: null, customerName: 'Xaridor',
      subtotal: 30000, discountPercent: 0, discountAmount: 0, total: 30000, cashAmount: 30000, cardAmount: 0, changeAmount: 0,
      paymentMethod: 'cash', note: '', createdAt: now, updatedAt: now, deletedAt: null,
    },
    items: [{ id: 'item-test-' + uid, saleId, productId, productName: 'Test shakar 1 kg', barcode: 'X', quantity: 2, unitCost: 10000, unitPrice: 15000, lineTotal: 30000, createdAt: now }],
    payments: [{ id: 'pay-' + saleId + '-cash', branchId, saleId, type: 'sale', direction: 'in', method: 'cash', amount: 30000, reference: 'CHK-TEST', note: 'Savdo', employeeId: admin.id, createdAt: now, updatedAt: now, deletedAt: null }],
    movements: [{ id: 'sale-stock-item-test-' + uid, branchId, productId, productName: 'Test shakar 1 kg', type: 'sale', quantity: -2, stockBefore: 20, stockAfter: 18, note: 'Savdo', reference: 'CHK-TEST', employeeId: admin.id, employeeName: admin.name, createdAt: now, updatedAt: now, deletedAt: null }],
  };
  const saveSale = await sync([
    { opId: opId('sale'), actorId: admin.id, createdAt: now, op: { entity: 'sale', action: 'create', data: salePayload } },
  ]);
  check('savdo filial bilan saqlandi', saveSale.data?.results?.[0]?.ok === true, JSON.stringify(saveSale.data?.results));
  check('javobda savdo branchId bilan keladi', (saveSale.data?.changes?.sales ?? []).some((s) => s.id === saleId && s.branchId === branchId));

  // To'liq tortish (cursor = 0) filial va branchId ni qaytarishini tekshiramiz.
  const full = await req('/api/sync', { method: 'POST', cookie: adminCookie, body: { cursor: 0, epoch, ops: [] } });
  check('to\'liq tortishda filiallar keladi', (full.data?.changes?.branches ?? []).some((b) => b.id === branchId));
  check('to\'liq tortishda savdo branchId bilan keladi', (full.data?.changes?.sales ?? []).some((s) => s.id === saleId && s.branchId === branchId));
}

console.log('3) Zaxira nusxasi va tiklash');
{
  const backupRes = await req('/api/backup', { cookie: adminCookie });
  const b = backupRes.data;
  check('backup 200 va version 1', backupRes.status === 200 && b?.version === 1);
  check('backup filiallarni o\'z ichiga oladi', (b?.data?.branches ?? []).length === 2, String((b?.data?.branches ?? []).length));
  check('backup savdoda branchId bor', b?.data?.sales?.find((s) => s.id === saleId)?.branchId === branchId);

  const restore = await req('/api/backup/restore', { method: 'POST', cookie: adminCookie, body: { backup: b } });
  check('restore 200', restore.status === 200 && restore.data?.ok === true, JSON.stringify(restore.data).slice(0, 120));
  const after = await req('/api/backup', { cookie: adminCookie });
  check('restore dan keyin savdo saqlangan', (after.data?.data?.sales ?? []).some((s) => s.id === saleId));
  check('restore dan keyin filiallar saqlangan', (after.data?.data?.branches ?? []).length === 2);
}

console.log('4) Xodim, rollar va ruxsatlar');
{
  const emp = await req('/api/employees', {
    method: 'POST',
    cookie: adminCookie,
    body: { name: 'Kassir Test', username: cashierUser, password: 'secret123', role: 'cashier', phone: '', allowedDiscountPercent: 5 },
  });
  check('kassir yaratildi', emp.status === 201 && emp.data?.employee?.role === 'cashier', JSON.stringify(emp.data).slice(0, 120));

  const login = await req('/api/auth/login', { method: 'POST', body: { username: cashierUser, password: 'secret123' } });
  check('kassir kirdi', login.status === 200 && login.data?.user?.role === 'cashier');
  const cashierCookie = login.cookie;
  const cashier = login.data.user;

  const auditForbidden = await req('/api/audit', { cookie: cashierCookie });
  check('kassir audit tarixini ko\'rmaydi (403)', auditForbidden.status === 403);

  const tgForbidden = await req('/api/integrations/telegram', { cookie: cashierCookie });
  check('kassir telegram sozlamalarini ko\'rmaydi (403)', tgForbidden.status === 403);

  // Kassir sessiyasi uchun epoch ni olamiz (yangi qurilma kabi reset).
  const cReset = await req('/api/sync', { method: 'POST', cookie: cashierCookie, body: { cursor: 0, epoch: 0, ops: [] } });
  const cashierEpoch = cReset.data?.epoch ?? 0;
  const syncCashier = (ops) =>
    req('/api/sync', { method: 'POST', cookie: cashierCookie, body: { cursor: 0, epoch: cashierEpoch, ops } });

  const forbiddenProduct = await syncCashier([
    {
      opId: opId('cashier-product'),
      actorId: cashier.id,
      createdAt: now,
      op: { entity: 'product', action: 'save', data: { id: 'prod-hack-' + uid, name: 'Hack', barcode: '999' + uid, categoryId: null, costPrice: 1, salePrice: 2, stockQty: 0, minStock: 0, image: '', unit: 'dona', isActive: true, createdAt: now, updatedAt: now, deletedAt: null } },
    },
  ]);
  check('kassir mahsulot qo\'sha olmaydi', forbiddenProduct.data?.results?.[0]?.ok === false, JSON.stringify(forbiddenProduct.data?.results));

  const tooMuchDiscount = await syncCashier([
    {
      opId: opId('cashier-sale'),
      actorId: cashier.id,
      createdAt: now,
      op: {
        entity: 'sale',
        action: 'create',
        data: {
          sale: { id: 'sale-hack-' + uid, branchId: branchId, receiptNo: 'CHK-HACK-' + uid, cashierId: cashier.id, cashierName: cashier.name, customerId: null, customerName: 'Xaridor', subtotal: 15000, discountPercent: 50, discountAmount: 7500, total: 7500, cashAmount: 7500, cardAmount: 0, changeAmount: 0, paymentMethod: 'cash', note: '', createdAt: now, updatedAt: now, deletedAt: null },
          items: [{ id: 'item-hack-' + uid, saleId: 'sale-hack-' + uid, productId, productName: 'Test shakar 1 kg', barcode: 'X', quantity: 1, unitCost: 10000, unitPrice: 15000, lineTotal: 15000, createdAt: now }],
          payments: [],
          movements: [],
        },
      },
    },
  ]);
  check('kassir ruxsatdan ortiq chegirma qila olmaydi', tooMuchDiscount.data?.results?.[0]?.ok === false, JSON.stringify(tooMuchDiscount.data?.results));

  const b2 = await syncCashier([
    {
      opId: opId('cashier-branch'),
      actorId: cashier.id,
      createdAt: now,
      op: { entity: 'branch', action: 'save', data: { id: 'br-hack-' + uid, name: 'Hack branch', address: '', phone: '', isActive: true, createdAt: now, updatedAt: now, deletedAt: null } },
    },
  ]);
  check('kassir filial qo\'sha olmaydi', b2.data?.results?.[0]?.ok === false);
}

console.log('5) Audit tarixi');
{
  const audit = await req('/api/audit?limit=100', { cookie: adminCookie });
  const entries = audit.data?.entries ?? [];
  check('audit 200 va yozuvlar bor', audit.status === 200 && entries.length > 0, `entries=${entries.length}`);
  const actions = new Set(entries.map((e) => e.action));
  check('audit auth.login yozilgan', actions.has('auth.login'));
  check('audit sale.create yozilgan', actions.has('sale.create'));
  check('audit branch.save yozilgan', actions.has('branch.save'));
  check('audit employee.create yozilgan', actions.has('employee.create'));
}

console.log('6) Telegram integratsiyasi');
{
  const st = await req('/api/integrations/telegram', { cookie: adminCookie });
  check('telegram boshlang\'ich holat', st.status === 200 && st.data?.telegram?.hasToken === false);
  const bad = await req('/api/integrations/telegram', { method: 'PUT', cookie: adminCookie, body: { botToken: 'not-a-token', chatId: '123456789', enabled: true, sendHour: 21, language: 'uz' } });
  check('noto\'g\'ri token rad etildi', bad.status === 400, `status ${bad.status}`);
  const badChat = await req('/api/integrations/telegram', { method: 'PUT', cookie: adminCookie, body: { chatId: 'salom dunyo', enabled: false, sendHour: 21, language: 'uz' } });
  check('noto\'g\'ri chat ID rad etildi', badChat.status === 400, `status ${badChat.status}`);
  const save = await req('/api/integrations/telegram', { method: 'PUT', cookie: adminCookie, body: { chatId: '123456789', enabled: false, sendHour: 21, language: 'en' } });
  check('telegram sozlamalari saqlandi', save.status === 200 && save.data?.telegram?.chatId === '123456789' && save.data?.telegram?.sendHour === 21, JSON.stringify(save.data));
  await sync([]);
  const runDue = await req('/api/integrations/telegram/run-due', { method: 'POST', cookie: adminCookie });
  check('run-due o\'chirilgan holatda xatosiz', runDue.status === 200 && runDue.data?.ok === true);
  const del = await req('/api/integrations/telegram', { method: 'DELETE', cookie: adminCookie });
  check('telegram o\'chirildi', del.status === 200 && del.data?.telegram?.chatId === '');
  const testNoCfg = await req('/api/integrations/telegram/test', { method: 'POST', cookie: adminCookie });
  check('sozlamasiz sinov xabari 400', testNoCfg.status === 400);
}

console.log('7) Offline amallar ketma-ketligi va takroriy opId');
{
  const op = { opId: opId('dup'), actorId: admin.id, createdAt: new Date().toISOString(), op: { entity: 'branch', action: 'save', data: { id: 'br-dup-' + uid, name: 'Takror test', address: '', phone: '', isActive: true, createdAt: now, updatedAt: now, deletedAt: null } } };
  const first = await sync([op]);
  check('amal birinchi marta bajarildi', first.data?.results?.[0]?.ok === true);
  const second = await sync([op]);
  check('takroriy opId idempotent', second.data?.results?.[0]?.ok === true);
  const bk = await req('/api/backup', { cookie: adminCookie });
  check('takroriy filial bitta', (bk.data?.data?.branches ?? []).filter((b) => b.id === 'br-dup-' + uid).length === 1);
}

console.log('8) Ikkinchi do\'kon izolyatsiyasi');
{
  const user2 = 'adm2_' + uid;
  const r = await req('/api/auth/register', { method: 'POST', body: { storeName: "Ikkinchi Do'kon", name: 'Admin Ikki', username: user2, password: 'secret123' } });
  check('ikkinchi do\'kon yaratildi', r.status === 201);
  const cookie2 = r.cookie;
  const bk = await req('/api/backup', { cookie: cookie2 });
  check('ikkinchi do\'konda faqat o\'z filiali', (bk.data?.data?.branches ?? []).length === 1);
  check('ikkinchi do\'konda boshqa savdo ko\'rinmaydi', (bk.data?.data?.sales ?? []).length === 0);
  const branches = (bk.data?.data?.branches ?? []);
  check('ikkinchi do\'kon asosiy filiali boshqa id', branches[0]?.id === `br-main-${r.data.user.storeId}`);
  const audit2 = await req('/api/audit', { cookie: cookie2 });
  check('ikkinchi do\'kon auditida boshqa do\'kon yozuvi yo\'q', (audit2.data?.entries ?? []).every((e) => !String(e.detail).includes('Test shakar')));
}

console.log('9) Sog\'liq va xavfsizlik');
{
  const health = await req('/api/health');
  check('health ok', health.status === 200 && health.data?.ok === true);
  const unauth = await req('/api/audit');
  check('cookie siz audit 401', unauth.status === 401);
  const csrf = await fetch(BASE + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: adminCookie, 'Sec-Fetch-Site': 'cross-site' }, body: JSON.stringify({ cursor: 0, epoch: 0, ops: [] }) });
  check('cross-site so\'rov 403', csrf.status === 403);
  const loginFail = await req('/api/auth/login', { method: 'POST', body: { username: adminUser, password: 'wrong-password' } });
  check('noto\'g\'ri parol 401', loginFail.status === 401);
}

console.log(`\nNatija: ${passed} o'tdi, ${failed} xato`);
if (failed > 0) {
  console.log('Xatolar:\n' + failures.map((f) => ' - ' + f).join('\n'));
  process.exit(1);
}
