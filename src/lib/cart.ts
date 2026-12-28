export interface CartLine {
  productId: string;
  qty: number;
}

const keyFor = (userId: string) => `udm_cart_${userId}`;

export function loadCart(userId: string): CartLine[] {
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((l): l is CartLine => Boolean(l) && typeof l === 'object' && typeof (l as CartLine).productId === 'string' && Number((l as CartLine).qty) > 0)
      .map((l) => ({ productId: l.productId, qty: Number(l.qty) }));
  } catch {
    return [];
  }
}

export function saveCart(userId: string, lines: CartLine[]): void {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(lines));
  } catch {
    // localStorage mavjud bo'lmasa, savatcha faqat xotirada saqlanadi.
  }
}

export function addToDraftCart(userId: string, productId: string, qty = 1): CartLine[] {
  const lines = loadCart(userId);
  const existing = lines.find((l) => l.productId === productId);
  if (existing) existing.qty = Math.round((existing.qty + qty) * 1000) / 1000;
  else lines.push({ productId, qty });
  saveCart(userId, lines);
  return lines;
}

export function clearDraftCart(userId: string): void {
  saveCart(userId, []);
}
