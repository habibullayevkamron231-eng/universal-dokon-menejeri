import { useEffect, useState } from 'react';
import { Printer, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import type { Product } from '../types';
import { productQrPayload } from '../lib/qr';
import { formatMoney } from '../lib/utils';
import { Modal } from './Modal';

export function QrModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const [dataUrl, setDataUrl] = useState('');
  const [error, setError] = useState('');
  const payload = productQrPayload(product.id);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(payload, { width: 480, margin: 1, errorCorrectionLevel: 'M' })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setError("QR-kodni yaratib bo'lmadi.");
      });
    return () => {
      cancelled = true;
    };
  }, [payload]);

  const print = () => {
    if (!dataUrl) return;
    const win = window.open('', '_blank', 'width=420,height=560');
    if (!win) return;
    win.document.write(
      `<!doctype html><html><head><title>${product.name}</title><style>body{font-family:Arial,sans-serif;text-align:center;padding:24px;color:#0b1f3a}img{width:240px;height:240px}h2{margin:8px 0 4px;font-size:18px}p{margin:2px 0;font-size:13px;color:#475569}</style></head><body>` +
        `<h2>${escapeHtml(product.name)}</h2><p>${escapeHtml(product.barcode)}</p><img src="${dataUrl}" alt="QR" /><p>${escapeHtml(formatMoney(product.salePrice))}</p>` +
        `<script>window.onload=function(){window.print();}<\/script></body></html>`
    );
    win.document.close();
  };

  return (
    <Modal title="Mahsulot QR kodi" subtitle="QR-kodni chop etib mahsulotga yopishtiring — skaner uni darhol topadi." onClose={onClose} size="sm">
      <div className="qr-box">
        {dataUrl ? (
          <img src={dataUrl} alt={`${product.name} QR kodi`} className="qr-image" />
        ) : (
          <div className="qr-placeholder"><QrCode size={42} /></div>
        )}
        <strong>{product.name}</strong>
        <span className="mono">{product.barcode}</span>
        <span>{formatMoney(product.salePrice)}</span>
        <small className="qr-payload mono">{payload}</small>
        {error && <div className="form-error">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Yopish</button>
          <button type="button" className="btn btn-primary" onClick={print} disabled={!dataUrl}>
            <Printer size={17} /> Chop etish
          </button>
        </div>
      </div>
    </Modal>
  );
}

function escapeHtml(value: string): string {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
