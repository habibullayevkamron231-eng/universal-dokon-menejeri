import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  CreditCard,
  Minus,
  Plus,
  ReceiptText,
  ScanLine,
  Search,
  ShoppingCart,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Payment, Product, Sale, SaleItem, StockMovement } from '../types';
// Skaner kutubxonasi og'ir. Shuning uchun u faqat kamera oynasi ochilganda yuklanadi.
const BarcodeScanModal = lazy(() => import('../components/BarcodeScanner').then((m) => ({ default: m.BarcodeScanModal })));
import { ReceiptModal } from '../components/ReceiptModal';
import { EmptyState, ProductImage, SectionTitle } from '../components/UI';
import { clearDraftCart, loadCart, saveCart } from '../lib/cart';
import { findProductByCode } from '../lib/qr';
import { cx, formatMoney, formatQty, receiptNumber, round2, round3, uuid } from '../lib/utils';

interface CartItemRowProps {
  product: Product;
  qty: number;
  onChangeQty: (qty: number) => number;
  onRemove: () => void;
}

function CartItemRow({ product, qty, onChangeQty, onRemove }: CartItemRowProps) {
  const [text, setText] = useState(String(qty));
  useEffect(() => {
    setText(String(qty));
  }, [qty]);

  const commit = () => {
    const n = Number(text.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) {
      setText(String(qty));
      return;
    }
    const finalQty = onChangeQty(round3(n));
    if (finalQty > 0) setText(String(finalQty));
  };

  const atMax = qty >= product.stockQty - 0.0001;

  return (
    <div className="cart-item">
      <ProductImage product={product} size={44} />
      <div className="cart-item-info">
        <strong>{product.name}</strong>
        <span>{formatMoney(product.salePrice)} / {product.unit}</span>
      </div>
      <div className="qty-control">
        <button
          type="button"
          className="qty-btn"
          onClick={() => {
            if (qty <= 1) onRemove();
            else onChangeQty(round3(qty - 1));
          }}
          aria-label="Kamaytirish"
        >
          <Minus size={15} />
        </button>
        <input
          className="qty-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
              (e.target as HTMLInputElement).blur();
            }
          }}
          inputMode="decimal"
          aria-label={`${product.name} miqdori`}
        />
        <button
          type="button"
          className="qty-btn"
          onClick={() => onChangeQty(round3(qty + 1))}
          disabled={atMax}
          aria-label="Oshirish"
        >
          <Plus size={15} />
        </button>
      </div>
      <div className="cart-item-total">{formatMoney(round2(qty * product.salePrice))}</div>
      <button type="button" className="cart-remove" onClick={onRemove} aria-label="Savatchadan olib tashlash">
        <Trash2 size={16} />
      </button>
    </div>
  );
}

export function PosPage() {
  const { user, data, toast, createSale, addProductToCart } = useApp();
  const userId = user?.id ?? '';

  const [lines, setLines] = useState<Array<{ productId: string; qty: number }>>(() => (userId ? loadCart(userId) : []));
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [scanOpen, setScanOpen] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [discountPercent, setDiscountPercent] = useState('0');
  const [payMethod, setPayMethod] = useState<'cash' | 'card' | 'mixed'>('cash');
  const [cashInput, setCashInput] = useState('');
  const [cardInput, setCardInput] = useState('');
  const [note, setNote] = useState('');
  const [processing, setProcessing] = useState(false);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const cartRef = useRef<HTMLDivElement>(null);

  const activeCategories = useMemo(() => data.categories.filter((c) => !c.deletedAt), [data.categories]);
  const categoryMap = useMemo(() => new Map(activeCategories.map((c) => [c.id, c])), [activeCategories]);
  const activeProducts = useMemo(
    () => data.products.filter((p) => !p.deletedAt && p.isActive).sort((a, b) => a.name.localeCompare(b.name, 'uz')),
    [data.products]
  );
  const productMap = useMemo(() => new Map(activeProducts.map((p) => [p.id, p])), [activeProducts]);
  const customers = useMemo(
    () => data.customers.filter((c) => !c.deletedAt).sort((a, b) => a.name.localeCompare(b.name, 'uz')),
    [data.customers]
  );

  // Savatchadagi o'chirilgan yoki nofaol mahsulotlarni olib tashlaymiz.
  useEffect(() => {
    setLines((prev) => {
      const next = prev.filter((l) => productMap.has(l.productId));
      return next.length === prev.length ? prev : next;
    });
  }, [productMap]);

  useEffect(() => {
    if (user) saveCart(user.id, lines);
  }, [lines, user]);

  useEffect(() => {
    if (customerId && !customers.some((c) => c.id === customerId)) setCustomerId('');
  }, [customers, customerId]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (categoryFilter !== 'all' && (p.categoryId ?? 'none') !== categoryFilter) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q);
    });
  }, [activeProducts, search, categoryFilter]);

  const cartDetails = useMemo(
    () =>
      lines
        .map((line) => ({ line, product: productMap.get(line.productId) }))
        .filter((x): x is { line: { productId: string; qty: number }; product: Product } => Boolean(x.product)),
    [lines, productMap]
  );

  const subtotal = round2(cartDetails.reduce((sum, { line, product }) => sum + round2(line.qty * product.salePrice), 0));
  const maxDiscount = user?.role === 'admin' ? 100 : user?.allowedDiscountPercent ?? 0;
  const discountNum = discountPercent.trim() === '' ? 0 : Number(discountPercent.replace(',', '.'));
  const discountValid = Number.isFinite(discountNum) && discountNum >= 0 && discountNum <= maxDiscount + 0.0001;
  const effectiveDiscount = discountValid ? Math.min(100, discountNum) : 0;
  const discountAmount = round2((subtotal * effectiveDiscount) / 100);
  const total = round2(subtotal - discountAmount);
  const totalCount = cartDetails.reduce((sum, { line }) => sum + line.qty, 0);

  useEffect(() => {
    if (payMethod === 'cash') {
      setCashInput(String(Math.ceil(total)));
      setCardInput('');
    } else if (payMethod === 'card') {
      setCashInput('');
      setCardInput(String(Math.ceil(total)));
    } else {
      setCashInput('');
      setCardInput('');
    }
  }, [payMethod, total]);

  if (!user) return null;

  const addProduct = (p: Product) => {
    if (p.stockQty <= 0) {
      toast(`"${p.name}" omborda tugagan.`, 'error');
      return;
    }
    const existing = lines.find((l) => l.productId === p.id);
    const nextQty = round3((existing?.qty ?? 0) + 1);
    if (nextQty > p.stockQty + 0.0001) {
      toast(`Omborda faqat ${formatQty(p.stockQty, p.unit)} "${p.name}" qoldi.`, 'warning');
      return;
    }
    if (existing) {
      setLines((prev) => prev.map((l) => (l.productId === p.id ? { ...l, qty: nextQty } : l)));
    } else {
      setLines((prev) => [...prev, { productId: p.id, qty: 1 }]);
    }
  };

  const updateQty = (productId: string, requested: number): number => {
    const product = productMap.get(productId);
    if (!product) return 0;
    let q = round3(requested);
    if (!Number.isFinite(q) || q <= 0) {
      setLines((prev) => prev.filter((l) => l.productId !== productId));
      return 0;
    }
    if (q > product.stockQty + 0.0001) {
      q = round3(Math.max(0, product.stockQty));
      toast(`Omborda faqat ${formatQty(product.stockQty, product.unit)} "${product.name}" qoldi.`, 'warning');
    }
    setLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, qty: q } : l)));
    return q;
  };

  const removeLine = (productId: string) => {
    setLines((prev) => prev.filter((l) => l.productId !== productId));
  };

  const clearCart = () => {
    setLines([]);
    setDiscountPercent('0');
    setCustomerId('');
    setNote('');
    setPayMethod('cash');
    clearDraftCart(user.id);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = search.trim();
    if (!q) return;
    const found = activeProducts.find((p) => p.barcode === q);
    if (found) {
      addProduct(found);
      setSearch('');
    }
  };

  const handleScanDetected = (code: string) => {
    setScanOpen(false);
    const found = findProductByCode(data.products, code, true);
    if (found) {
      addProduct(found);
    } else {
      toast(`"${code}" shtrix-kodi bo'yicha faol mahsulot topilmadi.`, 'error');
      setSearch(code);
    }
  };

  // ---------- To'lov hisob-kitobi ----------
  const cashNum = payMethod === 'cash' || payMethod === 'mixed' ? round2(Number(cashInput.replace(',', '.')) || 0) : 0;
  const cardNum = payMethod === 'card' ? total : payMethod === 'mixed' ? round2(Number(cardInput.replace(',', '.')) || 0) : 0;
  let paymentError = '';
  if (cartDetails.length > 0) {
    if (cashNum < 0 || cardNum < 0) {
      paymentError = "To'lov summasi manfiy bo'lishi mumkin emas.";
    } else if (payMethod === 'cash' && cashNum + 0.001 < total) {
      paymentError = `Naqd pul yetarli emas. Kamida ${formatMoney(total)} kiriting.`;
    } else if (payMethod === 'mixed') {
      if (cardNum > total + 0.001) {
        paymentError = `Karta to'lovi chek summasidan (${formatMoney(total)}) oshmasligi kerak.`;
      } else if (cashNum + cardNum + 0.001 < total) {
        paymentError = `To'lov yetarli emas. Yana ${formatMoney(Math.max(0, total - cashNum - cardNum))} kerak.`;
      }
    }
  }
  const cardApplied = round2(Math.min(cardNum, total));
  const cashApplied = round2(total - cardApplied);
  const changeAmount = round2(Math.max(0, payMethod === 'mixed' ? cashNum + cardNum - total : payMethod === 'cash' ? cashNum - total : 0));
  const checkoutDisabled = processing || cartDetails.length === 0 || !discountValid || Boolean(paymentError);
  const discountError = !discountValid ? `Chegirma 0% dan ${formatQty(maxDiscount)}% gacha bo'lishi kerak.` : '';
  const formError = cartDetails.length > 0 ? discountError || paymentError : '';

  const completeSale = async () => {
    if (checkoutDisabled) return;
    const now = new Date().toISOString();
    const saleId = uuid();

    // Barcha mahsulotlar qoldig'ini tekshiramiz.
    for (const { product, line } of cartDetails) {
      if (line.qty > product.stockQty + 0.0001) {
        toast(`"${product.name}" uchun omborda yetarli mahsulot yo'q (qoldiq: ${formatQty(product.stockQty, product.unit)}).`, 'error');
        return;
      }
    }

    let receiptNo = receiptNumber();
    for (let i = 0; i < 8 && data.sales.some((s) => s.receiptNo === receiptNo); i++) receiptNo = receiptNumber();
    const customer = customers.find((c) => c.id === customerId) ?? null;
    const method = cashNum > 0 && cardNum > 0 ? 'mixed' : cardNum > 0 ? 'card' : 'cash';

    const items: SaleItem[] = cartDetails.map(({ product, line }) => ({
      id: uuid(),
      saleId,
      productId: product.id,
      productName: product.name,
      barcode: product.barcode,
      quantity: round3(line.qty),
      unitCost: round2(product.costPrice),
      unitPrice: round2(product.salePrice),
      lineTotal: round2(line.qty * product.salePrice),
      createdAt: now,
    }));

    const payments: Payment[] = [];
    if (cashApplied > 0) {
      payments.push({
        id: `pay-${saleId}-cash`,
        branchId: '',
        saleId,
        type: 'sale',
        direction: 'in',
        method: 'cash',
        amount: cashApplied,
        reference: receiptNo,
        note: `Savdo ${receiptNo}`,
        employeeId: user.id,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
    }
    if (cardApplied > 0) {
      payments.push({
        id: `pay-${saleId}-card`,
        branchId: '',
        saleId,
        type: 'sale',
        direction: 'in',
        method: 'card',
        amount: cardApplied,
        reference: receiptNo,
        note: `Savdo ${receiptNo}`,
        employeeId: user.id,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
    }

    const movements: StockMovement[] = items.map((item, idx) => {
      const product = cartDetails[idx].product;
      return {
        id: `sale-stock-${item.id}`,
        branchId: '',
        productId: item.productId,
        productName: item.productName,
        type: 'sale',
        quantity: -item.quantity,
        stockBefore: round3(product.stockQty),
        stockAfter: round3(product.stockQty - item.quantity),
        note: `Savdo ${receiptNo}`,
        reference: receiptNo,
        employeeId: user.id,
        employeeName: user.name,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
    });

    const updatedProducts: Product[] = cartDetails.map(({ product, line }) => ({
      ...product,
      stockQty: round3(product.stockQty - line.qty),
      updatedAt: now,
      deletedAt: null,
    }));

    const sale: Sale = {
      id: saleId,
      branchId: '',
      receiptNo,
      cashierId: user.id,
      cashierName: user.name,
      customerId: customer?.id ?? null,
      customerName: customer?.name ?? 'Xaridor',
      subtotal,
      discountPercent: round2(effectiveDiscount),
      discountAmount,
      total,
      cashAmount: cashNum,
      cardAmount: cardNum,
      changeAmount,
      paymentMethod: method,
      note: note.trim(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    setProcessing(true);
    try {
      await createSale({ sale, items, payments, movements }, updatedProducts);
      setLines([]);
      setDiscountPercent('0');
      setCustomerId('');
      setNote('');
      setPayMethod('cash');
      setCashInput('');
      setCardInput('');
      clearDraftCart(user.id);
      setReceiptSale(sale);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Savdoni yakunlab bo'lmadi.", 'error');
    } finally {
      setProcessing(false);
    }
  };

  const scrollToCart = () => {
    cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const discountPresets = Array.from(new Set([0, 5, 10, ...(maxDiscount > 0 && ![0, 5, 10].includes(maxDiscount) ? [maxDiscount] : [])])).filter((v) => v <= maxDiscount);

  return (
    <div className="page-stack pos-page">
      <h1 className="sr-only">Savdo kassasi</h1>
      <div className="pos-layout">
        {/* Mahsulotlar paneli */}
        <div className="card pos-products">
          <div className="pos-search-row">
            <form className="search-box pos-search" onSubmit={handleSearchSubmit}>
              <Search size={18} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Mahsulot nomi yoki shtrix-kodini kiriting..."
                aria-label="Mahsulot qidirish"
                autoComplete="off"
              />
              {search && (
                <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="Tozalash">
                  <X size={16} />
                </button>
              )}
            </form>
            <button
              type="button"
              className="btn btn-primary pos-scan-btn"
              onClick={() => setScanOpen(true)}
              aria-label="Shtrix-kodni skanerlash"
              title="Shtrix-kodni skanerlash"
            >
              <ScanLine size={19} aria-hidden="true" /> <span>Skanerlash</span>
            </button>
          </div>
          <p className="pos-search-hint">Shtrix-kodni kiritib Enter tugmasini bossangiz ham mahsulot savatchaga qo'shiladi.</p>

          <div className="category-chips">
            <button type="button" className={cx('chip', categoryFilter === 'all' && 'active')} onClick={() => setCategoryFilter('all')}>
              Barchasi
            </button>
            {activeCategories.map((c) => (
              <button key={c.id} type="button" className={cx('chip', categoryFilter === c.id && 'active')} onClick={() => setCategoryFilter(c.id)}>
                {c.name}
              </button>
            ))}
            <button type="button" className={cx('chip', categoryFilter === 'none' && 'active')} onClick={() => setCategoryFilter('none')}>
              Kategoriyasiz
            </button>
          </div>

          {filteredProducts.length === 0 ? (
            <EmptyState
              icon={<Search size={30} />}
              title={activeProducts.length === 0 ? "Sotuvdagi mahsulotlar yo'q" : 'Mahsulot topilmadi'}
              text={activeProducts.length === 0 ? "Administrator mahsulot qo'shgach, ular shu yerda ko'rinadi." : "Qidiruvni o'zgartiring yoki boshqa kategoriyani tanlang."}
            />
          ) : (
            <div className="pos-product-grid">
              {filteredProducts.map((p) => {
                const inCart = lines.find((l) => l.productId === p.id)?.qty ?? 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={cx('pos-product', p.stockQty <= 0 && 'is-out', inCart > 0 && 'in-cart')}
                    onClick={() => addProduct(p)}
                    disabled={p.stockQty <= 0}
                  >
                    <ProductImage product={p} size={52} />
                    <div className="pos-product-info">
                      <strong>{p.name}</strong>
                      <span className="pos-product-price">{formatMoney(p.salePrice)}</span>
                      <span className={cx('pos-product-stock', p.stockQty <= p.minStock && 'low')}>
                        {p.stockQty <= 0 ? 'Tugagan' : `Qoldiq: ${formatQty(p.stockQty, p.unit)}`}
                      </span>
                    </div>
                    {inCart > 0 && <span className="pos-in-cart">{formatQty(inCart)}</span>}
                    <span className="pos-add-icon"><Plus size={18} /></span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Savatcha paneli */}
        <div className="card cart-panel" ref={cartRef}>
          <div className="cart-head">
            <div className="section-title">
              <div>
                <h3><ShoppingCart size={20} /> Savatcha</h3>
                <p>{cartDetails.length} xil mahsulot · {formatQty(totalCount)} ta</p>
              </div>
            </div>
            {cartDetails.length > 0 && (
              <button type="button" className="link-btn danger" onClick={clearCart}>Tozalash</button>
            )}
          </div>

          {cartDetails.length === 0 ? (
            <div className="cart-empty">
              <div className="cart-empty-icon"><ShoppingCart size={32} /></div>
              <h3>Savatcha bo'sh</h3>
              <p>Chapdagi mahsulotlardan birini bosing, shtrix-kodni skanerlang yoki kodni kiriting.</p>
            </div>
          ) : (
            <>
              <div className="cart-items">
                {cartDetails.map(({ product, line }) => (
                  <CartItemRow
                    key={product.id}
                    product={product}
                    qty={line.qty}
                    onChangeQty={(q) => updateQty(product.id, q)}
                    onRemove={() => removeLine(product.id)}
                  />
                ))}
              </div>

              <div className="cart-form">
                <label className="field">
                  <span><User size={15} /> Mijoz (ixtiyoriy)</span>
                  <select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                    <option value="">Xaridor (tanlanmagan)</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}{c.phone ? ` — ${c.phone}` : ''}</option>
                    ))}
                  </select>
                </label>

                <div className="discount-row">
                  <label className="field">
                    <span>Chegirma (%)</span>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      max={maxDiscount}
                      step="1"
                      value={discountPercent}
                      onChange={(e) => setDiscountPercent(e.target.value)}
                    />
                  </label>
                  <div className="discount-presets">
                    {discountPresets.map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={cx('chip chip-sm', discountValid && discountNum === v && 'active')}
                        onClick={() => setDiscountPercent(String(v))}
                      >
                        {v}%
                      </button>
                    ))}
                  </div>
                </div>
                <p className="field-hint discount-hint">Sizga ruxsat etilgan eng katta chegirma: {formatQty(maxDiscount)}%</p>

                <div className="cart-summary">
                  <div className="summary-row"><span>Oraliq summa</span><strong>{formatMoney(subtotal)}</strong></div>
                  {discountAmount > 0 && <div className="summary-row discount"><span>Chegirma ({formatQty(effectiveDiscount)}%)</span><strong>-{formatMoney(discountAmount)}</strong></div>}
                  <div className="summary-total"><span>Jami to'lov</span><strong>{formatMoney(total)}</strong></div>
                </div>

                <div className="field">
                  <span>To'lov usuli</span>
                  <div className="pay-methods">
                    <button type="button" className={cx('pay-method', payMethod === 'cash' && 'active')} onClick={() => setPayMethod('cash')}>
                      <Banknote size={18} /> Naqd
                    </button>
                    <button type="button" className={cx('pay-method', payMethod === 'card' && 'active')} onClick={() => setPayMethod('card')}>
                      <CreditCard size={18} /> Karta
                    </button>
                    <button type="button" className={cx('pay-method', payMethod === 'mixed' && 'active')} onClick={() => setPayMethod('mixed')}>
                      <ArrowLeftRight size={18} /> Aralash
                    </button>
                  </div>
                </div>

                {payMethod === 'cash' && (
                  <div className="pay-fields">
                    <label className="field">
                      <span>Naqd olingan pul (so'm)</span>
                      <input
                        className="input input-lg"
                        type="number"
                        min="0"
                        step="500"
                        value={cashInput}
                        onChange={(e) => setCashInput(e.target.value)}
                        inputMode="decimal"
                      />
                    </label>
                    <div className={cx('change-box', changeAmount > 0 && 'has-change')}>
                      <span>Qaytim</span>
                      <strong>{formatMoney(changeAmount)}</strong>
                    </div>
                  </div>
                )}
                {payMethod === 'card' && (
                  <div className="pay-card-note">
                    <CreditCard size={20} />
                    <div>
                      <strong>Karta orqali to'liq to'lov</strong>
                      <span>Terminalda {formatMoney(total)} summani undiring.</span>
                    </div>
                  </div>
                )}
                {payMethod === 'mixed' && (
                  <div className="pay-fields mixed">
                    <div className="form-grid-2">
                      <label className="field">
                        <span>Naqd qismi (so'm)</span>
                        <input className="input" type="number" min="0" step="500" value={cashInput} onChange={(e) => setCashInput(e.target.value)} inputMode="decimal" />
                      </label>
                      <label className="field">
                        <span>Karta qismi (so'm)</span>
                        <input className="input" type="number" min="0" step="500" value={cardInput} onChange={(e) => setCardInput(e.target.value)} inputMode="decimal" />
                      </label>
                    </div>
                    <div className="mixed-hint">
                      <span>Karta: <strong>{formatMoney(cardApplied)}</strong></span>
                      <span>Naqd: <strong>{formatMoney(cashApplied)}</strong></span>
                      {changeAmount > 0 && <span>Qaytim: <strong>{formatMoney(changeAmount)}</strong></span>}
                    </div>
                  </div>
                )}

                <label className="field">
                  <span>Izoh (ixtiyoriy)</span>
                  <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Chek uchun qo'shimcha izoh" maxLength={500} />
                </label>

                {formError && <div className="form-error" role="alert">{formError}</div>}

                <button type="button" className="btn btn-primary btn-lg checkout-btn" onClick={() => void completeSale()} disabled={checkoutDisabled}>
                  <ReceiptText size={20} /> {processing ? 'Saqlanmoqda...' : `Savdoni yakunlash · ${formatMoney(total)}`}
                </button>
                <p className="offline-note">Savdo avval qurilmada saqlanadi. Internet bo'lmasa ham yakunlash mumkin.</p>
              </div>
            </>
          )}
        </div>
      </div>

      {cartDetails.length > 0 && (
        <div className="pos-mobile-bar">
          <div>
            <span>Savatcha · {cartDetails.length} xil</span>
            <strong>{formatMoney(total)}</strong>
          </div>
          <button type="button" className="btn btn-primary" onClick={scrollToCart}>
            To'lovga o'tish
          </button>
        </div>
      )}

      {scanOpen && (
        <Suspense fallback={null}>
          <BarcodeScanModal
            title="Mahsulotni skanerlash"
            hint="Shtrix-kod yoki QR-kod topilsa, mahsulot darhol savatchaga qo'shiladi"
            onClose={() => setScanOpen(false)}
            onDetected={handleScanDetected}
          />
        </Suspense>
      )}
      {receiptSale && <ReceiptModal sale={receiptSale} onClose={() => setReceiptSale(null)} />}
    </div>
  );
}
