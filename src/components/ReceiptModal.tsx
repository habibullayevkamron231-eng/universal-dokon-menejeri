import { Download, Printer } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Sale, SaleItem } from '../types';
import { downloadReceiptPdf, openReceiptPdfForPrint } from '../lib/receipt';
import { isNativeApp } from '../lib/native';
import { formatDateTime, formatMoney, formatQty, PAYMENT_METHOD_LABELS } from '../lib/utils';
import { Modal } from './Modal';

interface ReceiptModalProps {
  sale: Sale;
  onClose: () => void;
}

export function ReceiptModal({ sale, onClose }: ReceiptModalProps) {
  const { data, toast } = useApp();
  const items: SaleItem[] = data.saleItems.filter((i) => i.saleId === sale.id);
  const settings = data.settings;

  const handleDownload = async () => {
    try {
      const nativeResult = await downloadReceiptPdf(sale, items, settings);
      toast(nativeResult ?? 'Chek PDF fayl sifatida yuklab olindi.', 'success');
    } catch {
      toast("PDF yaratishda xatolik yuz berdi.", 'error');
    }
  };

  const handlePrint = async () => {
    try {
      const opened = await openReceiptPdfForPrint(sale, items, settings);
      if (opened && isNativeApp()) toast("Chek PDF ochildi. Chop etish uchun printer belgisini bosing.", 'info');
      else if (opened) toast("Chek PDF yangi oynada ochildi. Chop etish tugmasini bosing.", 'info');
      else toast("Brauzer yangi oynani blokladi. PDF yuklab olindi — uni ochib chop eting.", 'warning');
    } catch {
      toast("Chekni chop etish uchun PDF yaratishda xatolik yuz berdi.", 'error');
    }
  };

  return (
    <Modal
      title={`Chek ${sale.receiptNo}`}
      subtitle={formatDateTime(sale.createdAt)}
      onClose={onClose}
      size="sm"
      footer={
        <div className="modal-actions modal-actions-wide">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Yopish
          </button>
          <button type="button" className="btn btn-outline" onClick={() => void handleDownload()}>
            <Download size={18} /> PDF yuklab olish
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void handlePrint()}>
            <Printer size={18} /> Chop etish
          </button>
        </div>
      }
    >
      <div className="receipt-preview">
        <div className="receipt-center">
          <strong className="receipt-store">{settings.storeName}</strong>
          {settings.address && <span>{settings.address}</span>}
          {settings.phone && <span>Tel: {settings.phone}</span>}
        </div>
        <div className="receipt-dash" />
        <div className="receipt-row">
          <span>Chek raqami:</span>
          <strong>{sale.receiptNo}</strong>
        </div>
        <div className="receipt-row">
          <span>Kassir:</span>
          <span>{sale.cashierName}</span>
        </div>
        {sale.customerName && sale.customerName !== 'Xaridor' && (
          <div className="receipt-row">
            <span>Xaridor:</span>
            <span>{sale.customerName}</span>
          </div>
        )}
        <div className="receipt-dash" />
        {items.map((item) => (
          <div key={item.id} className="receipt-item">
            <div className="receipt-item-name">{item.productName}</div>
            <div className="receipt-row">
              <span>
                {formatQty(item.quantity)} x {formatMoney(item.unitPrice)}
              </span>
              <strong>{formatMoney(item.lineTotal)}</strong>
            </div>
          </div>
        ))}
        <div className="receipt-dash" />
        <div className="receipt-row">
          <span>Oraliq summa:</span>
          <span>{formatMoney(sale.subtotal)}</span>
        </div>
        {sale.discountAmount > 0 && (
          <div className="receipt-row">
            <span>Chegirma ({formatQty(sale.discountPercent)}%):</span>
            <span>-{formatMoney(sale.discountAmount)}</span>
          </div>
        )}
        <div className="receipt-row receipt-total">
          <span>JAMI:</span>
          <strong>{formatMoney(sale.total)}</strong>
        </div>
        {sale.cashAmount > 0 && (
          <div className="receipt-row">
            <span>Naqd olindi:</span>
            <span>{formatMoney(sale.cashAmount)}</span>
          </div>
        )}
        {sale.cardAmount > 0 && (
          <div className="receipt-row">
            <span>Karta orqali:</span>
            <span>{formatMoney(sale.cardAmount)}</span>
          </div>
        )}
        {sale.changeAmount > 0 && (
          <div className="receipt-row">
            <span>Qaytim:</span>
            <strong>{formatMoney(sale.changeAmount)}</strong>
          </div>
        )}
        <div className="receipt-row">
          <span>To'lov usuli:</span>
          <span>{PAYMENT_METHOD_LABELS[sale.paymentMethod] ?? sale.paymentMethod}</span>
        </div>
        {sale.note && (
          <div className="receipt-note">
            <span>Izoh:</span> {sale.note}
          </div>
        )}
        <div className="receipt-dash" />
        {settings.receiptFooter && <div className="receipt-center receipt-footer">{settings.receiptFooter}</div>}
        {!settings.receiptFooter?.toLowerCase().includes('rahmat') && (
          <div className="receipt-center receipt-thanks">Xaridingiz uchun rahmat!</div>
        )}
      </div>
    </Modal>
  );
}
