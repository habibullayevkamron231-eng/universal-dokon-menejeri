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
  const suffix = currentLang === 'ru' ? 'сум' : currentLang === 'en' ? "so'm" : "so'm";
  return `${intFmt.format(Math.round(Number(n) || 0))} ${suffix}`;
}

export function formatMoneyShort(n: number): string {
  const v = Number(n) || 0;
  const abs = Math.abs(v);
  if (abs >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(abs >= 10_000_000_000 ? 0 : 1)} mlrd`;
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)} mln`;
  if (abs >= 10_000) return `${Math.round(v / 1000)} ming`;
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

export function localDateKey(value: string | number | Date): string {
  const d = toDate(value);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function formatDate(value: string | number | Date): string {
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${MONTHS_BY_LANG[currentLang][d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateShort(value: string | number | Date): string {
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
}

export function formatDateTime(value: string | number | Date): string {
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatTime(value: string | number | Date): string {
  const d = toDate(value);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatLongDate(value: string | number | Date): string {
  const d = toDate(value);
  const wd = WEEKDAYS_BY_LANG[currentLang][d.getDay()].toLowerCase();
  return `${wd}, ${d.getDate()} ${MONTHS_BY_LANG[currentLang][d.getMonth()]} ${d.getFullYear()}`;
}

export function weekdayShort(value: string | number | Date): string {
  return WEEKDAYS_SHORT_BY_LANG[currentLang][toDate(value).getDay()];
}

export function startOfDay(value: string | number | Date): Date {
  const d = new Date(toDate(value));
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(value: string | number | Date): Date {
  const d = new Date(toDate(value));
  d.setHours(23, 59, 59, 999);
  return d;
}

export function addDays(value: string | number | Date, days: number): Date {
  const d = new Date(toDate(value));
  d.setDate(d.getDate() + days);
  return d;
}

export function startOfWeek(value: string | number | Date): Date {
  const d = startOfDay(value);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function startOfMonth(value: string | number | Date): Date {
  const d = startOfDay(value);
  d.setDate(1);
  return d;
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
      from = customFrom ? startOfDay(new Date(`${customFrom}T00:00:00`)) : startOfMonth(now);
      to = customTo ? endOfDay(new Date(`${customTo}T00:00:00`)) : endOfDay(now);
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
      from = new Date(2000, 0, 1, 0, 0, 0, 0);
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
  const d = new Date();
  const datePart = `${String(d.getFullYear()).slice(2)}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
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
