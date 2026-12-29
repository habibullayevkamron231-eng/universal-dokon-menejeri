import { blobToBase64, getAndroidBridge } from './native';
import type { Lang } from '../types';

let currentLang: Lang = 'uz';

export function setUtilLang(lang: Lang): void {
  currentLang = lang;
}

export function getUtilLang(): Lang {
  return currentLang;
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
export const round3 = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;

const intFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const numFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 });

export function formatNumber(n: number): string {
  return numFmt.format(Number(n) || 0);
}

export function formatMoney(n: number): string {
  const suffix = currentLang === 'ru' ? 'сум' : currentLang === 'en' ? 'UZS' : "so'm";
  return `${intFmt.format(Math.round(Number(n) || 0))} ${suffix}`;
}

export function formatMoneyShort(n: number): string {
  const v = Number(n) || 0;
  const abs = Math.abs(v);
  const [big, mid, small] =
    currentLang === 'ru' ? ['млрд', 'млн', 'тыс.'] : currentLang === 'en' ? ['B', 'M', 'k'] : ['mlrd', 'mln', 'ming'];
  if (abs >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(abs >= 10_000_000_000 ? 0 : 1)} ${big}`;
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)} ${mid}`;
  if (abs >= 10_000) return `${Math.round(v / 1000)} ${small}`;
  return intFmt.format(Math.round(v));
}

export function formatQty(n: number, unit = ''): string {
  const value = numFmt.format(Number(n) || 0);
  return unit ? `${value} ${unit}` : value;
}

const MONTHS_BY_LANG: Record<Lang, string[]> = {
  uz: ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'],
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const WEEKDAYS_BY_LANG: Record<Lang, string[]> = {
  uz: ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'],
  ru: ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};
const WEEKDAYS_SHORT_BY_LANG: Record<Lang, string[]> = {
  uz: ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'],
  ru: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
  en: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'],
};

export function toDate(value: string | number | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

// Do'kon vaqt mintaqasi: Toshkent (UTC+5, yozgi vaqt o'tkazilmaydi).
// Brauzer qaysi mintaqada bo'lishidan qat'i nazar, "bugun", chek sanasi va hisobot davrlari bir xil bo'ladi.
export const SHOP_TZ_OFFSET_MS = 5 * 60 * 60 * 1000;

export interface ShopDateParts {
  y: number;
  m: number; // 1..12
  d: number;
  weekday: number; // 0 = yakshanba
  hours: number;
  minutes: number;
}

/** Berilgan damni do'kon (Toshkent) vaqtida yil/oy/kun/soatga ajratadi. */
export function shopParts(value: string | number | Date): ShopDateParts {
  const d = new Date(toDate(value).getTime() + SHOP_TZ_OFFSET_MS);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    weekday: d.getUTCDay(),
    hours: d.getUTCHours(),
    minutes: d.getUTCMinutes(),
  };
}

function shopDate(y: number, m: number, d: number, hours = 0, minutes = 0, seconds = 0, ms = 0): Date {
  return new Date(Date.UTC(y, m - 1, d, hours, minutes, seconds, ms) - SHOP_TZ_OFFSET_MS);
}

// "YYYY-MM-DD" yoki "YYYY-MM-DDT12:00:00" — kalendar sana (vaqt mintaqasiga bog'liq emas).
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]12:00:00(?:\.\d+)?)?$/;
function dateOnlyParts(value: string | number | Date): { y: number; m: number; d: number } | null {
  if (typeof value !== 'string') return null;
  const m = DATE_ONLY_RE.exec(value.trim());
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

function displayParts(value: string | number | Date): ShopDateParts | null {
  const only = dateOnlyParts(value);
  if (only) {
    return {
      ...only,
      weekday: new Date(Date.UTC(only.y, only.m - 1, only.d)).getUTCDay(),
      hours: 0,
      minutes: 0,
    };
  }
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return null;
  return shopParts(d);
}

export function localDateKey(value: string | number | Date): string {
  const p = displayParts(value);
  if (!p) return '';
  return `${p.y}-${pad2(p.m)}-${pad2(p.d)}`;
}

/** Do'kon vaqti bo'yicha oy kaliti: "YYYY-MM". */
export function shopMonthKey(value: string | number | Date): string {
  const p = displayParts(value);
  if (!p) return '';
  return `${p.y}-${pad2(p.m)}`;
}

export function formatDate(value: string | number | Date): string {
  const p = displayParts(value);
  if (!p) return '—';
  return `${p.d} ${MONTHS_BY_LANG[currentLang][p.m - 1]} ${p.y}`;
}

export function formatDateShort(value: string | number | Date): string {
  const p = displayParts(value);
  if (!p) return '—';
  return `${pad2(p.d)}.${pad2(p.m)}.${p.y}`;
}

export function formatDateTime(value: string | number | Date): string {
  const p = displayParts(value);
  if (!p) return '—';
  return `${pad2(p.d)}.${pad2(p.m)}.${p.y} ${pad2(p.hours)}:${pad2(p.minutes)}`;
}

export function formatTime(value: string | number | Date): string {
  const p = displayParts(value);
  if (!p) return '—';
  return `${pad2(p.hours)}:${pad2(p.minutes)}`;
}

export function formatLongDate(value: string | number | Date): string {
  const p = displayParts(value);
  if (!p) return '—';
  const wd = WEEKDAYS_BY_LANG[currentLang][p.weekday].toLowerCase();
  return `${wd}, ${p.d} ${MONTHS_BY_LANG[currentLang][p.m - 1]} ${p.y}`;
}

export function weekdayShort(value: string | number | Date): string {
  const p = displayParts(value);
  if (!p) return '';
  return WEEKDAYS_SHORT_BY_LANG[currentLang][p.weekday];
}

export function startOfDay(value: string | number | Date): Date {
  const p = displayParts(value);
  if (!p) return new Date(NaN);
  return shopDate(p.y, p.m, p.d);
}

export function endOfDay(value: string | number | Date): Date {
  const p = displayParts(value);
  if (!p) return new Date(NaN);
  return shopDate(p.y, p.m, p.d, 23, 59, 59, 999);
}

export function addDays(value: string | number | Date, days: number): Date {
  return new Date(toDate(value).getTime() + days * 86400000);
}

export function startOfWeek(value: string | number | Date): Date {
  const p = displayParts(value);
  if (!p) return new Date(NaN);
  const diff = p.weekday === 0 ? -6 : 1 - p.weekday;
  return shopDate(p.y, p.m, p.d + diff);
}

export function startOfMonth(value: string | number | Date): Date {
  const p = displayParts(value);
  if (!p) return new Date(NaN);
  return shopDate(p.y, p.m, 1);
}

export type PeriodKey = 'today' | 'week' | 'month' | '30d' | 'all' | 'custom';

export interface PeriodRange {
  from: Date;
  to: Date;
  fromKey: string;
  toKey: string;
  fromIso: string;
  toIso: string;
  label: string;
}

export function getPeriodRange(period: PeriodKey, now = new Date(), customFrom?: string, customTo?: string): PeriodRange {
  let from: Date;
  let to: Date = endOfDay(now);
  let label = '';
  switch (period) {
    case 'today':
      from = startOfDay(now);
      label = currentLang === 'ru' ? 'Сегодня' : currentLang === 'en' ? 'Today' : 'Bugun';
      break;
    case 'week':
      from = startOfWeek(now);
      label = currentLang === 'ru' ? 'Эта неделя' : currentLang === 'en' ? 'This week' : 'Bu hafta';
      break;
    case 'month':
      from = startOfMonth(now);
      label = currentLang === 'ru' ? 'Этот месяц' : currentLang === 'en' ? 'This month' : 'Bu oy';
      break;
    case '30d':
      from = startOfDay(addDays(now, -29));
      label = currentLang === 'ru' ? 'Последние 30 дней' : currentLang === 'en' ? 'Last 30 days' : 'Oxirgi 30 kun';
      break;
    case 'custom': {
      from = customFrom ? startOfDay(customFrom) : startOfMonth(now);
      to = customTo ? endOfDay(customTo) : endOfDay(now);
      if (from.getTime() > to.getTime()) {
        const tmp = from;
        from = startOfDay(to);
        to = endOfDay(tmp);
      }
      label = currentLang === 'ru' ? 'Выбранный период' : currentLang === 'en' ? 'Selected period' : 'Tanlangan davr';
      break;
    }
    case 'all':
    default:
      from = new Date('2000-01-01T00:00:00+05:00');
      label = currentLang === 'ru' ? 'Всё' : currentLang === 'en' ? 'All' : 'Barchasi';
      break;
  }
  const fromKey = localDateKey(from);
  const toKey = localDateKey(to);
  return { from, to, fromKey, toKey, fromIso: from.toISOString(), toIso: to.toISOString(), label };
}

export function inPeriod(iso: string, range: PeriodRange): boolean {
  const t = new Date(iso).getTime();
  return t >= range.from.getTime() && t <= range.to.getTime();
}

export function inDateKeyPeriod(dateKey: string, range: PeriodRange): boolean {
  return dateKey >= range.fromKey && dateKey <= range.toKey;
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Naqd',
  card: 'Karta',
  mixed: 'Aralash',
};

export const MOVEMENT_TYPE_LABELS: Record<string, string> = {
  in: 'Kirim',
  out: 'Chiqim',
  sale: 'Savdo',
  adjustment: 'Tuzatish',
};

export function generateEan13(): string {
  let prefix = '200';
  // Ichki (in-store) kodlar uchun 200 prefiksi ishlatiladi.
  for (let i = 0; i < 9; i++) prefix += Math.floor(Math.random() * 10);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(prefix[i]) * (i % 2 === 0 ? 1 : 3);
  return prefix + String((10 - (sum % 10)) % 10);
}

export function receiptNumber(): string {
  const datePart = localDateKey(new Date()).slice(2).replace(/-/g, '');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 5; i++) rand += chars[Math.floor(Math.random() * chars.length)];
  return `CHK-${datePart}-${rand}`;
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function downloadBlob(blob: Blob, filename: string): void {
  const bridge = getAndroidBridge();
  if (bridge) {
    // Android ilovada faylni "Yuklamalar" papkasiga saqlaymiz.
    void blobToBase64(blob)
      .then((base64) => {
        try {
          bridge.saveFile(filename, blob.type || 'application/octet-stream', base64);
        } catch {
          // xatolik ilovada ko'rsatiladi
        }
      })
      .catch(() => undefined);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function compressImage(file: File, maxSize = 640, quality = 0.8): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error("Faqat rasm faylini tanlang (JPG, PNG, WEBP).");
  if (file.size > 12 * 1024 * 1024) throw new Error('Rasm juda katta (12 MB dan oshmasin).');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Rasmni o'qib bo'lmadi."));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Rasmni ochib bo'lmadi."));
    image.src = dataUrl;
  });
  let { width, height } = img;
  const scale = Math.min(1, maxSize / Math.max(width, height));
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error("Rasmni qayta ishlab bo'lmadi.");
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  let out = canvas.toDataURL('image/jpeg', quality);
  if (out.length > 900_000) out = canvas.toDataURL('image/jpeg', 0.6);
  return out;
}

export function safeJsonParse<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
