import type { TelegramStatus } from '../src/types';
import { parseSettingsRow } from './db';

export interface TelegramConfig {
  botToken: string;
  chatId: string;
  enabled: boolean;
  sendHour: number;
  language: 'uz' | 'ru' | 'en';
  lastSentDate: string;
}

const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

export function tashkentNow(now = new Date()): { dateKey: string; hour: number; time: string } {
  const shifted = new Date(now.getTime() + TASHKENT_OFFSET_MS);
  const iso = shifted.toISOString();
  return { dateKey: iso.slice(0, 10), hour: shifted.getUTCHours(), time: `${iso.slice(11, 16)}` };
}

export function dayRangeUtc(dateKey: string): { startIso: string; endIso: string } {
  const start = new Date(`${dateKey}T00:00:00+05:00`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

export async function getTelegramConfig(db: D1Database, storeId: string): Promise<TelegramConfig | null> {
  const row = await db
    .prepare("SELECT config FROM integrations WHERE storeId = ? AND provider = 'telegram'")
    .bind(storeId)
    .first<{ config: string }>();
  if (!row) return null;
  try {
    const raw = JSON.parse(row.config) as Partial<TelegramConfig>;
    return {
      botToken: String(raw.botToken ?? ''),
      chatId: String(raw.chatId ?? ''),
      enabled: Boolean(raw.enabled),
      sendHour: Number.isFinite(Number(raw.sendHour)) ? Math.min(23, Math.max(0, Math.floor(Number(raw.sendHour)))) : 21,
      language: raw.language === 'ru' || raw.language === 'en' ? raw.language : 'uz',
      lastSentDate: String(raw.lastSentDate ?? ''),
    };
  } catch {
    return null;
  }
}

export async function saveTelegramConfig(db: D1Database, storeId: string, config: TelegramConfig): Promise<void> {
  await db
    .prepare(
      `INSERT INTO integrations (storeId, provider, config, updatedAt) VALUES (?, 'telegram', ?, ?)
       ON CONFLICT(storeId, provider) DO UPDATE SET config = excluded.config, updatedAt = excluded.updatedAt`
    )
    .bind(storeId, JSON.stringify(config), new Date().toISOString())
    .run();
}

export async function deleteTelegramConfig(db: D1Database, storeId: string): Promise<void> {
  await db.prepare("DELETE FROM integrations WHERE storeId = ? AND provider = 'telegram'").bind(storeId).run();
}

export function publicTelegramStatus(config: TelegramConfig | null): TelegramStatus {
  return {
    enabled: Boolean(config?.enabled),
    chatId: config?.chatId ?? '',
    sendHour: config?.sendHour ?? 21,
    hasToken: Boolean(config?.botToken),
    lastSentDate: config?.lastSentDate ?? '',
  };
}

const HOUR_MS = 60 * 60 * 1000;

async function apiCall(token: string, method: string, body: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token)) {
    return { ok: false, error: "Bot token formati noto'g'ri. BotFather bergan tokenni kiriting." };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.description || `Telegram xatosi (${res.status}).` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Telegramga ulanib bo'lmadi." };
  }
}

export async function sendTelegramMessage(token: string, chatId: string, text: string): Promise<{ ok: boolean; error?: string }> {
  if (!chatId.trim()) return { ok: false, error: 'Chat ID kiritilmagan.' };
  const res = await apiCall(token, 'sendMessage', {
    chat_id: chatId.trim(),
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  });
  if (res.ok) return res;
  // Ba'zi chatlarda HTML teglar muammo bo'lsa, oddiy matn ko'rinishida qayta yuboramiz.
  const plain = await apiCall(token, 'sendMessage', { chat_id: chatId.trim(), text: text.replace(/<[^>]+>/g, '') });
  return plain.ok ? plain : res;
}

export async function testTelegramBot(token: string): Promise<{ ok: boolean; error?: string; username?: string }> {
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token)) {
    return { ok: false, error: "Bot token formati noto'g'ri. BotFather bergan tokenni kiriting." };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; description?: string; result?: { username?: string } }
      | null;
    if (!res.ok || !data?.ok) return { ok: false, error: data?.description || `Telegram xatosi (${res.status}).` };
    return { ok: true, username: data.result?.username };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Telegramga ulanib bo'lmadi." };
  }
}

function money(n: number, lang: string): string {
  const value = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0));
  return `${value} ${lang === 'ru' ? 'сум' : lang === 'en' ? "so'm" : "so'm"}`;
}

const REPORT_TEXT = {
  uz: {
    title: "Kunlik hisobot",
    date: 'Sana',
    revenue: 'Tushum',
    sales: 'Savdolar',
    cogs: 'Tannarx',
    gross: 'Yalpi foyda',
    expenses: 'Xarajatlar',
    net: 'Sof foyda',
    cash: 'Naqd',
    card: 'Karta',
    top: "Eng ko'p sotilganlar",
    branches: 'Filiallar',
    noSales: 'Bugun savdo bo\'lmadi.',
    footer: "Universal do'kon menejeri 2.0",
  },
  ru: {
    title: 'Ежедневный отчёт',
    date: 'Дата',
    revenue: 'Выручка',
    sales: 'Продажи',
    cogs: 'Себестоимость',
    gross: 'Валовая прибыль',
    expenses: 'Расходы',
    net: 'Чистая прибыль',
    cash: 'Наличные',
    card: 'Карта',
    top: 'Топ товаров',
    branches: 'Филиалы',
    noSales: 'Сегодня продаж не было.',
    footer: 'Universal do\'kon menejeri 2.0',
  },
  en: {
    title: 'Daily report',
    date: 'Date',
    revenue: 'Revenue',
    sales: 'Sales',
    cogs: 'Cost of goods',
    gross: 'Gross profit',
    expenses: 'Expenses',
    net: 'Net profit',
    cash: 'Cash',
    card: 'Card',
    top: 'Top products',
    branches: 'Branches',
    noSales: 'No sales today.',
    footer: "Universal do'kon menejeri 2.0",
  },
} as const;

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function buildDailyReport(
  db: D1Database,
  storeId: string,
  lang: 'uz' | 'ru' | 'en',
  dateKeyInput?: string
): Promise<string> {
  const t = REPORT_TEXT[lang] ?? REPORT_TEXT.uz;
  const dateKey = dateKeyInput || tashkentNow().dateKey;
  const { startIso, endIso } = dayRangeUtc(dateKey);

  const settingsRow = await db.prepare('SELECT * FROM settings WHERE storeId = ?').bind(storeId).first<Record<string, unknown>>();
  const settings = parseSettingsRow(settingsRow);
  const storeRow = await db.prepare('SELECT name FROM stores WHERE id = ?').bind(storeId).first<{ name: string }>();
  const storeName = settings.storeName || storeRow?.name || "Do'kon";

  const sales = await db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS revenue, COALESCE(SUM(cashAmount), 0) AS cash,
              COALESCE(SUM(cardAmount), 0) AS card, COALESCE(SUM(discountAmount), 0) AS discount
       FROM sales WHERE storeId = ? AND deletedAt IS NULL AND createdAt >= ? AND createdAt < ?`
    )
    .bind(storeId, startIso, endIso)
    .first<{ count: number; revenue: number; cash: number; card: number; discount: number }>();

  const cogsRow = await db
    .prepare(
      `SELECT COALESCE(SUM(si.unitCost * si.quantity), 0) AS cost, COALESCE(SUM(si.quantity), 0) AS qty
       FROM saleItems si JOIN sales s ON s.id = si.saleId
       WHERE s.storeId = ? AND s.deletedAt IS NULL AND s.createdAt >= ? AND s.createdAt < ?`
    )
    .bind(storeId, startIso, endIso)
    .first<{ cost: number; qty: number }>();

  const expRow = await db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE storeId = ? AND deletedAt IS NULL AND expenseDate = ?')
    .bind(storeId, dateKey)
    .first<{ total: number }>();

  const revenue = Number(sales?.revenue) || 0;
  const cost = Number(cogsRow?.cost) || 0;
  const expenses = Number(expRow?.total) || 0;
  const gross = Math.round((revenue - cost) * 100) / 100;
  const net = Math.round((gross - expenses) * 100) / 100;
  const count = Number(sales?.count) || 0;

  const top = await db
    .prepare(
      `SELECT si.productName AS name, COALESCE(SUM(si.quantity), 0) AS qty
       FROM saleItems si JOIN sales s ON s.id = si.saleId
       WHERE s.storeId = ? AND s.deletedAt IS NULL AND s.createdAt >= ? AND s.createdAt < ?
       GROUP BY si.productName ORDER BY qty DESC LIMIT 3`
    )
    .bind(storeId, startIso, endIso)
    .all<{ name: string; qty: number }>();

  const byBranch = await db
    .prepare(
      `SELECT s.branchId AS branchId, COALESCE(b.name, '') AS branchName, COUNT(*) AS count,
              COALESCE(SUM(s.total), 0) AS revenue
       FROM sales s LEFT JOIN branches b ON b.id = s.branchId
       WHERE s.storeId = ? AND s.deletedAt IS NULL AND s.createdAt >= ? AND s.createdAt < ?
       GROUP BY s.branchId, b.name ORDER BY revenue DESC`
    )
    .bind(storeId, startIso, endIso)
    .all<{ branchId: string; branchName: string; count: number; revenue: number }>();

  const lines: string[] = [];
  lines.push(`<b>${escapeHtml(storeName)}</b>`);
  lines.push(`📊 <b>${t.title}</b>`);
  lines.push(`📅 ${t.date}: ${dateKey}`);
  lines.push('');
  if (count === 0) {
    lines.push(t.noSales);
  } else {
    lines.push(`💰 ${t.revenue}: <b>${money(revenue, lang)}</b>`);
    lines.push(`🧾 ${t.sales}: ${count}`);
    lines.push(`📦 ${t.cogs}: ${money(cost, lang)}`);
    lines.push(`📈 ${t.gross}: ${money(gross, lang)}`);
    lines.push(`📉 ${t.expenses}: ${money(expenses, lang)}`);
    lines.push(`${net >= 0 ? '🟢' : '🔴'} ${t.net}: <b>${money(net, lang)}</b>`);
    lines.push('');
    lines.push(`💵 ${t.cash}: ${money(Number(sales?.cash) || 0, lang)} · 💳 ${t.card}: ${money(Number(sales?.card) || 0, lang)}`);
    const topRows = top.results ?? [];
    if (topRows.length > 0) {
      lines.push('');
      lines.push(`<b>${t.top}:</b>`);
      topRows.forEach((row, i) => {
        lines.push(`${i + 1}. ${escapeHtml(String(row.name))} — ${Math.round(Number(row.qty) * 1000) / 1000}`);
      });
    }
    const branchRows = byBranch.results ?? [];
    if (branchRows.length > 0) {
      lines.push('');
      lines.push(`<b>${t.branches}:</b>`);
      for (const row of branchRows) {
        lines.push(`• ${escapeHtml(String(row.branchName || '—'))}: ${money(Number(row.revenue) || 0, lang)} (${row.count})`);
      }
    }
  }
  lines.push('');
  lines.push(`— ${t.footer}`);
  return lines.join('\n');
}

// Vaqti kelgan do'konlarga kunlik hisobot yuboradi. Cron va qo'lda chaqirish uchun.
export async function runDueTelegramReports(
  db: D1Database,
  options: { storeId?: string; force?: boolean; dateKey?: string } = {}
): Promise<{ sent: number; skipped: number; errors: string[] }> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS integrations (
        storeId TEXT NOT NULL, provider TEXT NOT NULL, config TEXT NOT NULL, updatedAt TEXT NOT NULL,
        PRIMARY KEY (storeId, provider)
      )`
    )
    .run();
  const rows = options.storeId
    ? await db.prepare("SELECT storeId, config FROM integrations WHERE provider = 'telegram' AND storeId = ?").bind(options.storeId).all<{ storeId: string; config: string }>()
    : await db.prepare("SELECT storeId, config FROM integrations WHERE provider = 'telegram'").all<{ storeId: string; config: string }>();
  const now = tashkentNow();
  const dateKey = options.dateKey ?? now.dateKey;
  const result = { sent: 0, skipped: 0, errors: [] as string[] };
  for (const row of rows.results ?? []) {
    let config: TelegramConfig | null = null;
    try {
      config = await getTelegramConfig(db, row.storeId);
    } catch {
      config = null;
    }
    if (!config || !config.enabled || !config.botToken || !config.chatId) {
      result.skipped += 1;
      continue;
    }
    if (!options.force) {
      if (config.lastSentDate === dateKey) {
        result.skipped += 1;
        continue;
      }
      if (now.hour < config.sendHour) {
        result.skipped += 1;
        continue;
      }
    }
    try {
      const text = await buildDailyReport(db, row.storeId, config.language, dateKey);
      const send = await sendTelegramMessage(config.botToken, config.chatId, text);
      if (!send.ok) {
        result.errors.push(send.error || "Telegramga yuborib bo'lmadi.");
        continue;
      }
      await saveTelegramConfig(db, row.storeId, { ...config, lastSentDate: dateKey });
      result.sent += 1;
    } catch (err) {
      result.errors.push(err instanceof Error ? err.message : "Hisobotni yuborib bo'lmadi.");
    }
  }
  return result;
}

export const TELEGRAM_HOUR_MS = HOUR_MS;
