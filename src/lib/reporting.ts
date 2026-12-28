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

export function itemsCostForSale(saleId: string, allItems: SaleItem[]): number {
  return round2(allItems.filter((i) => i.saleId === saleId).reduce((s, i) => s + i.unitCost * i.quantity, 0));
}
