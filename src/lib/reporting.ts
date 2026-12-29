import type { Sale, SaleItem } from '../types';
import { round2 } from './utils';

export interface SalesSummary {
  count: number;
  revenue: number;
  cost: number;
  grossProfit: number;
  discount: number;
  averageCheck: number;
  itemsSold: number;
}

export function summarizeSales(sales: Sale[], allItems: SaleItem[]): SalesSummary {
  const ids = new Set(sales.map((s) => s.id));
  let revenue = 0;
  let cost = 0;
  let discount = 0;
  let itemsSold = 0;
  for (const s of sales) {
    revenue += Number(s.total) || 0;
    discount += Number(s.discountAmount) || 0;
  }
  for (const it of allItems) {
    if (!ids.has(it.saleId)) continue;
    cost += (Number(it.unitCost) || 0) * (Number(it.quantity) || 0);
    itemsSold += Number(it.quantity) || 0;
  }
  revenue = round2(revenue);
  cost = round2(cost);
  discount = round2(discount);
  const count = sales.length;
  return {
    count,
    revenue,
    cost,
    grossProfit: round2(revenue - cost),
    discount,
    averageCheck: count > 0 ? round2(revenue / count) : 0,
    itemsSold,
  };
}

/**
 * Chegirmani savdo mahsulotlari orasida ularning summasiga mutanosib taqsimlaydi.
 * Qaytaradi: saleItem.id -> chegirmadan keyingi sof tushum. Yaxlitlash qoldig'i oxirgi mahsulotga qo'shiladi,
 * shuning uchun yig'indi savdo.total ga teng bo'ladi.
 */
export function netItemAmounts(sales: Sale[], allItems: SaleItem[]): Map<string, number> {
  const saleMap = new Map(sales.map((s) => [s.id, s]));
  const grouped = new Map<string, SaleItem[]>();
  for (const it of allItems) {
    if (!saleMap.has(it.saleId)) continue;
    const list = grouped.get(it.saleId);
    if (list) list.push(it);
    else grouped.set(it.saleId, [it]);
  }
  const out = new Map<string, number>();
  for (const [saleId, items] of grouped) {
    const sale = saleMap.get(saleId);
    if (!sale) continue;
    const subtotal = round2(items.reduce((s, i) => s + (Number(i.lineTotal) || 0), 0));
    const total = Number(sale.total) || 0;
    if (items.length === 0) continue;
    if (subtotal <= 0 || total >= subtotal) {
      for (const it of items) out.set(it.id, round2(Number(it.lineTotal) || 0));
      continue;
    }
    let allocated = 0;
    items.forEach((it, idx) => {
      let net: number;
      if (idx === items.length - 1) {
        net = round2(total - allocated);
      } else {
        net = round2(((Number(it.lineTotal) || 0) * total) / subtotal);
        allocated = round2(allocated + net);
      }
      out.set(it.id, net);
    });
  }
  return out;
}

export function itemsCostForSale(saleId: string, allItems: SaleItem[]): number {
  return round2(allItems.filter((i) => i.saleId === saleId).reduce((s, i) => s + i.unitCost * i.quantity, 0));
}
