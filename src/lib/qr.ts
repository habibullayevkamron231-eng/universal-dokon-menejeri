import type { Product } from '../types';

// Mahsulot QR kodi formati: UDM:<mahsulotId>. Skaner buni mahsulot sifatida taniydi.
export function productQrPayload(productId: string): string {
  return `UDM:${productId}`;
}

export function parseProductCode(raw: string): { kind: 'id' | 'barcode'; value: string } {
  const code = raw.trim();
  if (!code) return { kind: 'barcode', value: '' };
  if (code.startsWith('UDM:')) return { kind: 'id', value: code.slice(4).trim() };
  // Havola ko'rinishidagi QR: ...?product=<id> yoki .../p/<id>
  if (/^https?:\/\//i.test(code)) {
    try {
      const url = new URL(code);
      const p = url.searchParams.get('product') || url.searchParams.get('id');
      if (p) return { kind: 'id', value: p };
      const m = /\/p\/([^/?#]+)/.exec(url.pathname);
      if (m) return { kind: 'id', value: decodeURIComponent(m[1]) };
    } catch {
      // oddiy kod sifatida davom etadi
    }
  }
  return { kind: 'barcode', value: code };
}

export function findProductByCode(products: Product[], raw: string, onlyActive = false): Product | null {
  const { kind, value } = parseProductCode(raw);
  if (!value) return null;
  const pool = products.filter((p) => !p.deletedAt && (!onlyActive || p.isActive));
  if (kind === 'id') return pool.find((p) => p.id === value) ?? null;
  return pool.find((p) => p.barcode === value) ?? null;
}
