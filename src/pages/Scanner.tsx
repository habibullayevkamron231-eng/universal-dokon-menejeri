import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  PackageMinus,
  QrCode,
  PackagePlus,
  Search,
  ShoppingCart,
  ScanLine,
  Warehouse,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Product } from '../types';
import { findProductByCode } from '../lib/qr';
import { formatMoney, formatQty, formatTime } from '../lib/utils';
// Skaner kutubxonasi og'ir. Shuning uchun u faqat skaner sahifasi ochilganda yuklanadi.
const CameraScanner = lazy(() => import('../components/BarcodeScanner').then((m) => ({ default: m.CameraScanner })));
import { PageHeader, ProductImage, StockBadge } from '../components/UI';

interface RecentScan {
  code: string;
  name: string;
  at: number;
  found: boolean;
}

export function ScannerPage() {
  const { user, data, addProductToCart, toast } = useApp();
  const navigate = useNavigate();
  const [manual, setManual] = useState('');
  const [resultProduct, setResultProduct] = useState<Product | null>(null);
  const [notFoundCode, setNotFoundCode] = useState('');
  const [recent, setRecent] = useState<RecentScan[]>([]);
  const resultRef = useRef<HTMLDivElement>(null);

  const activeCategories = useMemo(() => data.categories.filter((c) => !c.deletedAt), [data.categories]);
  const categoryMap = useMemo(() => new Map(activeCategories.map((c) => [c.id, c])), [activeCategories]);
  const role = user?.role ?? 'cashier';
  const canSell = role === 'admin' || role === 'cashier';
  const canStock = role === 'admin' || role === 'storekeeper';

  const lookup = (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;
    const product = findProductByCode(data.products, code);
    setResultProduct(product);
    setNotFoundCode(product ? '' : code);
    setRecent((prev) => [
      { code, name: product ? product.name : 'Topilmadi', at: Date.now(), found: Boolean(product) },
      ...prev.filter((r) => r.code !== code),
    ].slice(0, 6));
    window.setTimeout(() => {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 80);
  };

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manual.trim()) {
      toast('Shtrix-kodni kiriting yoki kamera orqali skanerlang.', 'warning');
      return;
    }
    lookup(manual);
    setManual('');
  };

  const addToCart = (p: Product) => {
    if (p.stockQty <= 0) {
      toast(`"${p.name}" omborda tugagan.`, 'error');
      return;
    }
    addProductToCart(p.id, 1);
    toast(`"${p.name}" savatchaga qo'shildi.`, 'success');
    navigate('/pos');
  };

  const goStock = (p: Product, action: 'in' | 'out') => {
    navigate(`/inventory?productId=${encodeURIComponent(p.id)}&action=${action}`);
  };

  const category = resultProduct?.categoryId ? categoryMap.get(resultProduct.categoryId) : undefined;

  return (
    <div className="page-stack">
      <PageHeader title="Shtrix-kod skaneri" subtitle="Shtrix-kod yoki QR-kodni kamera orqali skanerlang yoxud kodni qo'lda kiriting" />

      <div className="scanner-layout">
        <div className="card scanner-card">
          <Suspense fallback={<div className="camera-placeholder"><div className="spinner" /><span>Kamera yuklanmoqda...</span></div>}>
            <CameraScanner onDetected={lookup} />
          </Suspense>
          <div className="scan-divider">
            <span>yoki kodni (QR yoki shtrix-kod) qo'lda kiriting</span>
          </div>
          <form className="scan-manual" onSubmit={submitManual}>
            <input
              className="input"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="Shtrix-kod, QR-kod yoki UDM:..."
              autoComplete="off"
              aria-label="Shtrix-kod yoki QR-kod"
            />
            <button type="submit" className="btn btn-primary">
              <Search size={18} /> Qidirish
            </button>
          </form>
          <div className="scanner-tips">
            <strong>Qanday skanerlash kerak?</strong>
            <ul>
              <li><QrCode size={14} /> Mahsulot QR-kodini ham skanerlash mumkin: «Mahsulotlar» bo'limidagi QR-kod tugmasi orqali kodni chop etib mahsulotga yopishtiring.</li>
              <li>Kamerani yoqing va telefoningizni shtrix-kod yoki QR-kodga to'g'rilab tuting.</li>
              <li>Kod ramka ichiga to'liq tushganda qurilma qisqa ovoz chiqaradi.</li>
              <li>Agar kamera ishlamasa, kodni qo'lda kiritib «Qidirish» tugmasini bosing.</li>
              <li>Kamera telefonda ham ishlashi uchun sayt HTTPS orqali ochilgan bo'lishi kerak.</li>
            </ul>
          </div>
        </div>

        <div className="scanner-side">
          <div ref={resultRef} className="card scan-result-card">
            {resultProduct ? (
              <>
                <div className="scan-result-head">
                  <span className="scan-success-badge"><CheckCircle2 size={16} /> Mahsulot topildi</span>
                  {!resultProduct.isActive && <span className="badge badge-slate">Nofaol</span>}
                </div>
                <div className="scan-result-product">
                  <ProductImage product={resultProduct} size={86} />
                  <div>
                    <span className="category-chip" style={{ backgroundColor: `${category?.color ?? '#64748b'}1a`, color: category?.color ?? '#475569' }}>
                      {category?.name ?? 'Kategoriyasiz'}
                    </span>
                    <h2>{resultProduct.name}</h2>
                    <div className="barcode-line"><Barcode size={15} /> {resultProduct.barcode}</div>
                  </div>
                </div>
                <div className="scan-result-stats">
                  <div>
                    <span>Sotish narxi</span>
                    <strong>{formatMoney(resultProduct.salePrice)}</strong>
                  </div>
                  <div>
                    <span>Ombordagi qoldiq</span>
                    <strong>{formatQty(resultProduct.stockQty, resultProduct.unit)}</strong>
                  </div>
                  <div>
                    <span>Holati</span>
                    <StockBadge product={resultProduct} />
                  </div>
                </div>
                <div className="scan-actions">
                  {canSell && resultProduct.isActive && (
                    <button type="button" className="btn btn-primary btn-lg" onClick={() => addToCart(resultProduct)} disabled={resultProduct.stockQty <= 0}>
                      <ShoppingCart size={20} /> {resultProduct.stockQty > 0 ? "Savatchaga qo'shish" : "Omborda tugagan"}
                    </button>
                  )}
                  {canSell && !resultProduct.isActive && (
                    <div className="notice notice-info">Bu mahsulot nofaol. Uni kassada sotish uchun administrator uni faollashtirishi kerak.</div>
                  )}
                  {canStock && (
                    <div className="scan-stock-actions">
                      <button type="button" className="btn btn-outline" onClick={() => goStock(resultProduct, 'in')}>
                        <PackagePlus size={18} /> Omborga kirim
                      </button>
                      <button type="button" className="btn btn-outline" onClick={() => goStock(resultProduct, 'out')}>
                        <PackageMinus size={18} /> Ombordan chiqim
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : notFoundCode ? (
              <div className="scan-not-found">
                <div className="scan-not-found-icon"><AlertTriangle size={30} /></div>
                <h3>Mahsulot topilmadi</h3>
                <p>
                  <strong className="mono">{notFoundCode}</strong> kodi bilan mahsulot ro'yxatda yo'q.
                </p>
                <ul>
                  {role === 'admin' && <li>Mahsulotlar bo'limida yangi mahsulot qo'shib, unga shu kodni biriktiring.</li>}
                  {role === 'storekeeper' && <li>Mahsulotlar bo'limida mavjud mahsulotga shu shtrix-kodni biriktiring.</li>}
                  {role === 'cashier' && <li>Kodni qayta tekshirib ko'ring yoki administratorga xabar bering.</li>}
                </ul>
                <div className="scan-actions">
                  {role === 'admin' && (
                    <button type="button" className="btn btn-primary" onClick={() => navigate('/products')}>
                      Mahsulotlarga o'tish
                    </button>
                  )}
                  {(role === 'admin' || role === 'storekeeper') && (
                    <button type="button" className="btn btn-outline" onClick={() => navigate('/products')}>
                      <Barcode size={17} /> Shtrix-kod biriktirish
                    </button>
                  )}
                  {role === 'storekeeper' && (
                    <button type="button" className="btn btn-outline" onClick={() => navigate('/inventory')}>
                      <Warehouse size={17} /> Ombor bo'limi
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="scan-idle">
                <div className="scan-idle-icon"><ScanLine size={36} /></div>
                <h3>Skanerlash natijasi shu yerda chiqadi</h3>
                <p>Mahsulot shtrix-kodini skanerlang yoki yuqoridagi maydonga kodni kiritib «Qidirish» tugmasini bosing.</p>
              </div>
            )}
          </div>

          <div className="card">
            <div className="section-title">
              <div>
                <h3>Oxirgi skanerlashlar</h3>
                <p>Shu sessiyada topilgan kodlar</p>
              </div>
            </div>
            {recent.length === 0 ? (
              <div className="mini-empty">Hali hech narsa skanerlanmagan.</div>
            ) : (
              <ul className="recent-scan-list">
                {recent.map((r) => (
                  <li key={r.code}>
                    <span className={`recent-scan-dot ${r.found ? 'found' : 'missing'}`} />
                    <div>
                      <strong>{r.name}</strong>
                      <span className="mono">{r.code}</span>
                    </div>
                    <span className="recent-scan-time">{formatTime(r.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
