import type { jsPDF } from 'jspdf';
import type { Sale, SaleItem, Settings } from '../types';
import { formatDateTime, formatMoney, formatQty, PAYMENT_METHOD_LABELS } from './utils';
import { getAndroidBridge } from './native';

const PAGE_W = 226.77; // 80 mm
const MARGIN = 12;
const CONTENT_W = PAGE_W - MARGIN * 2;

function ascii(text: string): string {
  return String(text ?? '')
    .replace(/[ʻʼ‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/\u00a0/g, ' ');
}

function safeFilename(text: string): string {
  return text.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export async function generateReceiptDoc(sale: Sale, items: SaleItem[], settings: Settings): Promise<jsPDF> {
  // PDF kutubxonasi og'ir. Shuning uchun u faqat chek kerak bo'lganda yuklanadi.
  const { jsPDF: JsPDF } = await import('jspdf');
  const draw = (doc: jsPDF): number => {
    let y = 18;
    const lineGap = 3;

    const center = (text: string, size: number, bold = false, fontStyle: 'normal' | 'bold' = 'normal', gapAfter = 2) => {
      doc.setFont('helvetica', bold ? 'bold' : fontStyle);
      doc.setFontSize(size);
      const lines = doc.splitTextToSize(ascii(text), CONTENT_W) as string[];
      for (const line of lines) {
        doc.text(line, PAGE_W / 2, y, { align: 'center' });
        y += size * 1.28;
      }
      y += gapAfter;
    };

    const dashed = () => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text('- - - - - - - - - - - - - - - - - - - - - - - - - - -', PAGE_W / 2, y, { align: 'center' });
      y += 10;
    };

    const row = (left: string, right: string, size = 9, bold = false, leftWidth = CONTENT_W - 72) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(size);
      const leftLines = doc.splitTextToSize(ascii(left), leftWidth) as string[];
      doc.text(leftLines, MARGIN, y);
      doc.text(ascii(right), PAGE_W - MARGIN, y, { align: 'right' });
      const rows = Math.max(1, leftLines.length);
      y += rows * size * 1.32;
    };

    center(settings.storeName || "Do'kon", 13, true, 'bold', 2);
    if (settings.address) center(settings.address, 8.2, false, 'normal', 1);
    if (settings.phone) center(`Tel: ${settings.phone}`, 8.2, false, 'normal', 1);
    y += 2;
    dashed();

    center('SAVDO CHEKI', 10.5, true, 'bold', 2);
    row('Chek raqami:', sale.receiptNo, 9, true);
    row('Sana:', formatDateTime(sale.createdAt), 8.6);
    row('Kassir:', sale.cashierName, 8.6);
    if (sale.customerName && sale.customerName !== 'Xaridor') row('Xaridor:', sale.customerName, 8.6);
    row("To'lov usuli:", PAYMENT_METHOD_LABELS[sale.paymentMethod] ?? sale.paymentMethod, 8.6);
    y += 1;
    dashed();

    for (const item of items) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      const nameLines = doc.splitTextToSize(ascii(item.productName), CONTENT_W) as string[];
      for (const line of nameLines) {
        doc.text(line, MARGIN, y);
        y += 11.6;
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.7);
      const left = `  ${formatQty(item.quantity)} x ${formatMoney(item.unitPrice)}`;
      doc.text(ascii(left), MARGIN, y);
      doc.setFont('helvetica', 'bold');
      doc.text(ascii(formatMoney(item.lineTotal)), PAGE_W - MARGIN, y, { align: 'right' });
      y += 14;
    }

    dashed();
    row('Oraliq summa:', formatMoney(sale.subtotal), 9);
    if (sale.discountAmount > 0) {
      row(`Chegirma (${formatQty(sale.discountPercent)}%):`, `-${formatMoney(sale.discountAmount)}`, 9);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.text('JAMI:', MARGIN, y + 2);
    doc.text(ascii(formatMoney(sale.total)), PAGE_W - MARGIN, y + 2, { align: 'right' });
    y += 20;

    if (sale.cashAmount > 0) row('Naqd olindi:', formatMoney(sale.cashAmount), 9);
    if (sale.cardAmount > 0) row('Karta orqali:', formatMoney(sale.cardAmount), 9);
    if (sale.changeAmount > 0) row('Qaytim:', formatMoney(sale.changeAmount), 9, true);
    if (sale.note) {
      y += 2;
      row('Izoh:', sale.note, 8.4);
    }

    y += 1;
    dashed();
    if (settings.receiptFooter) center(settings.receiptFooter, 8.4, false, 'normal', 4);
    if (!settings.receiptFooter?.toLowerCase().includes('rahmat')) {
      center("Xaridingiz uchun rahmat!", 9, true, 'bold', 2);
    }
    void lineGap;
    return y + 6;
  };

  const scratch = new JsPDF({ unit: 'pt', format: [PAGE_W, 2200], compress: true });
  const finalHeight = Math.max(260, Math.ceil(draw(scratch)));
  const doc = new JsPDF({ unit: 'pt', format: [PAGE_W, finalHeight], compress: true });
  draw(doc);
  doc.setProperties({
    title: `Chek ${sale.receiptNo}`,
    subject: `${settings.storeName} savdo cheki`,
    creator: "Universal do'kon menejeri",
  });
  return doc;
}

export async function downloadReceiptPdf(sale: Sale, items: SaleItem[], settings: Settings): Promise<string | null> {
  const filename = `chek-${safeFilename(sale.receiptNo)}.pdf`;
  const doc = await generateReceiptDoc(sale, items, settings);
  const bridge = getAndroidBridge();
  if (bridge) {
    const dataUri = doc.output('datauristring') as string;
    const base64 = dataUri.slice(dataUri.indexOf(',') + 1);
    return bridge.savePdf(filename, base64);
  }
  doc.save(filename);
  return null;
}

export async function openReceiptPdfForPrint(sale: Sale, items: SaleItem[], settings: Settings): Promise<boolean> {
  const filename = `chek-${safeFilename(sale.receiptNo)}.pdf`;
  const bridge = getAndroidBridge();
  // Yangi oynani kutubxona yuklanishidan oldin ochamiz, aks holda brauzer uni bloklashi mumkin.
  let win: Window | null = null;
  if (!bridge) {
    win = window.open('', '_blank');
    if (!win) {
      await downloadReceiptPdf(sale, items, settings);
      return false;
    }
    try {
      win.document.write(
        '<!doctype html><html lang="uz"><head><meta charset="utf-8"><title>Chek</title></head><body style="font-family:Arial,sans-serif;padding:24px;color:#0b1f3a">Chek PDF tayyorlanmoqda...</body></html>'
      );
      win.document.close();
    } catch {
      // ignore
    }
  }
  const doc = await generateReceiptDoc(sale, items, settings);
  if (bridge) {
    const dataUri = doc.output('datauristring') as string;
    const base64 = dataUri.slice(dataUri.indexOf(',') + 1);
    bridge.openPdf(filename, base64);
    return true;
  }
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  win!.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
