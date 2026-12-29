import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  ClipboardCheck,
  History,
  Package,
  PackageMinus,
  PackagePlus,
  Search,
  ShieldCheck,
  Warehouse,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Product, StockMovement } from '../types';
import { MOVEMENT_TYPE_LABELS } from '../lib/utils';
import {
  cx,
  formatDateTime,
  formatMoney,
  formatQty,
  getPeriodRange,
  inPeriod,
  localDateKey,
  round3,
  uuid,
  type PeriodKey,
} from '../lib/utils';
import { Modal } from '../components/Modal';
import { EmptyState, PageHeader, ProductImage, SectionTitle, StatCard, StockBadge } from '../components/UI';

type TabKey = 'stock' | 'history' | 'inventory';

function MovementTypeBadge({ type }: { type: string }) {
  const cls =
    type === 'in' ? 'badge-green' : type === 'out' ? 'badge-amber' : type === 'sale' ? 'badge-blue' : 'badge-violet';
  return <span className={`badge ${cls}`}>{MOVEMENT_TYPE_LABELS[type] ?? type}</span>;
}

export function InventoryPage() {
  const { data, toast, confirm, createStockMovement } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<TabKey>('stock');

  const [stockSearch, setStockSearch] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);

  const [historySearch, setHistorySearch] = useState('');
  const [historyType, setHistoryType] = useState('all');
  const [historyPeriod, setHistoryPeriod] = useState<PeriodKey>('all');

  const [inventoryCounts, setInventoryCounts] = useState<Record<string, string>>({});
  const [inventorySaving, setInventorySaving] = useState(false);

  const [movementOpen, setMovementOpen] = useState(false);
  const [movementType, setMovementType] = useState<'in' | 'out'>('in');
  const [movementProductId, setMovementProductId] = useState('');
  const [movementQty, setMovementQty] = useState('');
  const [movementNote, setMovementNote] = useState('');
  const [movementRef, setMovementRef] = useState('');
  const [movementError, setMovementError] = useState('');
  const [movementSaving, setMovementSaving] = useState(false);

  const products = useMemo(
    () => data.products.filter((p) => !p.deletedAt).sort((a, b) => a.name.localeCompare(b.name, 'uz')),
    [data.products]
  );
  const lowStock = useMemo(() => products.filter((p) => p.stockQty <= p.minStock).sort((a, b) => a.stockQty - b.stockQty), [products]);
  const todayKey = localDateKey(new Date());
  const todayMovements = useMemo(
    () => data.stockMovements.filter((m) => !m.deletedAt && localDateKey(m.createdAt) === todayKey),
    [data.stockMovements, todayKey]
  );
  const stockValue = products.reduce((sum, p) => sum + Math.max(0, p.stockQty) * p.costPrice, 0);
  const outCount = products.filter((p) => p.stockQty <= 0).length;

  // Skanerdan "Kirim/Chiqim" tugmasi orqali kelganda oynani avtomatik ochamiz.
  useEffect(() => {
    const pid = searchParams.get('productId');
    const action = searchParams.get('action');
    if (!pid || (action !== 'in' && action !== 'out')) return;
    const product = data.products.find((p) => p.id === pid && !p.deletedAt);
    if (product) {
      setMovementType(action);
      setMovementProductId(product.id);
      setMovementQty('');
      setMovementNote('');
      setMovementRef('');
      setMovementError('');
      setMovementOpen(true);
    }
    setSearchParams({}, { replace: true });
  }, [searchParams, data.products, setSearchParams]);

  const openMovement = (type: 'in' | 'out', productId = '') => {
    setMovementType(type);
    setMovementProductId(productId);
    setMovementQty('');
    setMovementNote('');
    setMovementRef('');
    setMovementError('');
    setMovementOpen(true);
  };

  const selectedMovementProduct = products.find((p) => p.id === movementProductId) ?? null;

  const submitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    setMovementError('');
    if (!selectedMovementProduct) return setMovementError('Mahsulotni tanlang.');
    const qty = round3(Number(movementQty.replace(',', '.')));
    if (!Number.isFinite(qty) || qty <= 0) return setMovementError("Miqdorni kiriting (noldan katta).");
    if (movementType === 'out' && qty > selectedMovementProduct.stockQty + 0.0001) {
      return setMovementError(`Omborda yetarli mahsulot yo'q. Mavjud qoldiq: ${formatQty(selectedMovementProduct.stockQty, selectedMovementProduct.unit)}.`);
    }
    if (movementType === 'out' && !movementNote.trim()) {
      return setMovementError('Chiqim sababini (izohni) kiriting.');
    }
    setMovementSaving(true);
    try {
      await createStockMovement({
        product: selectedMovementProduct,
        type: movementType,
        qty,
        note: movementNote,
        reference: movementRef,
      });
      toast(
        movementType === 'in'
          ? `Kirim saqlandi: ${selectedMovementProduct.name} +${formatQty(qty, selectedMovementProduct.unit)}.`
          : `Chiqim saqlandi: ${selectedMovementProduct.name} -${formatQty(qty, selectedMovementProduct.unit)}.`,
        'success'
      );
      setMovementOpen(false);
    } catch (err) {
      setMovementError(err instanceof Error ? err.message : "Amalni saqlab bo'lmadi.");
    } finally {
      setMovementSaving(false);
    }
  };

  const filteredStock = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (onlyLow && !(p.stockQty <= p.minStock)) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q);
    });
  }, [products, stockSearch, onlyLow]);

  const historyRange = useMemo(() => getPeriodRange(historyPeriod), [historyPeriod]);
  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return data.stockMovements
      .filter((m) => !m.deletedAt)
      .filter((m) => {
        if (historyType !== 'all' && m.type !== historyType) return false;
        if (historyPeriod !== 'all' && !inPeriod(m.createdAt, historyRange)) return false;
        if (!q) return true;
        return (
          m.productName.toLowerCase().includes(q) ||
          m.note.toLowerCase().includes(q) ||
          m.reference.toLowerCase().includes(q) ||
          m.employeeName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [data.stockMovements, historySearch, historyType, historyPeriod, historyRange]);

  const inventoryRows = useMemo(
    () =>
      products
        .map((p) => {
          const raw = inventoryCounts[p.id];
          const entered = raw !== undefined && raw.trim() !== '';
          const actual = entered ? Number(raw.replace(',', '.')) : NaN;
          const valid = entered && Number.isFinite(actual) && actual >= 0;
          const diff = valid ? round3(actual - p.stockQty) : 0;
          return { product: p, entered, valid, actual, diff };
        })
        .filter((r) => r.entered),
    [products, inventoryCounts]
  );

  const saveInventory = async () => {
    const invalid = inventoryRows.find((r) => !r.valid);
    if (invalid) {
      toast(`"${invalid.product.name}" uchun haqiqiy qoldiqni to'g'ri kiriting (0 yoki undan katta son).`, 'error');
      return;
    }
    const changed = inventoryRows.filter((r) => Math.abs(r.diff) >= 0.0001);
    if (changed.length === 0) {
      toast("Hech qanday farq yo'q. Haqiqiy qoldiqlarni kiriting.", 'warning');
      return;
    }
    const ok = await confirm({
      title: 'Inventarizatsiyani saqlash',
      message: `${changed.length} ta mahsulot bo'yicha ombor qoldig'i haqiqiy sanov natijasiga o'zgartiriladi va tarixga yoziladi. Davom etasizmi?`,
      confirmText: 'Saqlash',
      tone: 'primary',
    });
    if (!ok) return;
    setInventorySaving(true);
    const ref = `INV-${todayKey.replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    try {
      for (const row of changed) {
        await createStockMovement({
          product: row.product,
          type: 'adjustment',
          targetStock: row.actual,
          note: `Inventarizatsiya: hisob ${formatQty(row.product.stockQty)}, haqiqiy ${formatQty(row.actual)}`,
          reference: ref,
        });
      }
      setInventoryCounts({});
      setTab('stock');
      toast(`Inventarizatsiya saqlandi: ${changed.length} ta mahsulot qoldig'i yangilandi.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : "Inventarizatsiyani saqlab bo'lmadi.", 'error');
    } finally {
      setInventorySaving(false);
    }
  };

  return (
    <div className="page-stack">
      <PageHeader
        title="Ombor boshqaruvi"
        subtitle="Kirim, chiqim, qoldiqlar nazorati va inventarizatsiya"
        actions={
          <>
            <button type="button" className="btn btn-outline" onClick={() => openMovement('out')}>
              <PackageMinus size={18} /> Chiqim
            </button>
            <button type="button" className="btn btn-primary" onClick={() => openMovement('in')}>
              <PackagePlus size={18} /> Kirim qo'shish
            </button>
          </>
        }
      />

      {lowStock.length > 0 && (
        <div className="notice notice-warning">
          <AlertTriangle size={18} />
          <span><strong>{lowStock.length} ta mahsulot</strong> kam qolgan ({outCount} ta tugagan). Ombordagi zaxirani to'ldirishni unutmang.</span>
          <button
            type="button"
            className="btn btn-sm btn-dark"
            onClick={() => {
              setTab('stock');
              setOnlyLow(true);
            }}
          >
            Ko'rsatish
          </button>
        </div>
      )}

      <div className="stats-grid">
        <StatCard label="Mahsulot turlari" value={`${products.length} ta`} hint={`${outCount} ta tugagan`} icon={<Package size={22} />} tone="blue" />
        <StatCard label="Ombor qiymati (tannarx)" value={formatMoney(stockValue)} hint="Qoldiq × kelish narxi" icon={<Warehouse size={22} />} tone="green" />
        <StatCard label="Kam qolganlar" value={`${lowStock.length} ta`} hint="Minimal qoldiqdan past" icon={<AlertTriangle size={22} />} tone={lowStock.length > 0 ? 'amber' : 'green'} />
        <StatCard label="Bugungi harakatlar" value={`${todayMovements.length} ta`} hint="Kirim, chiqim va savdo" icon={<Boxes size={22} />} tone="violet" />
      </div>

      <div className="tabs" role="tablist" aria-label="Ombor bo'limlari">
        <button type="button" role="tab" aria-selected={tab === 'stock'} className={cx('tab', tab === 'stock' && 'active')} onClick={() => setTab('stock')}>
          <Boxes size={17} /> Qoldiqlar
        </button>
        <button type="button" role="tab" aria-selected={tab === 'history'} className={cx('tab', tab === 'history' && 'active')} onClick={() => setTab('history')}>
          <History size={17} /> Harakatlar tarixi
        </button>
        <button type="button" role="tab" aria-selected={tab === 'inventory'} className={cx('tab', tab === 'inventory' && 'active')} onClick={() => setTab('inventory')}>
          <ClipboardCheck size={17} /> Inventarizatsiya
        </button>
      </div>

      {tab === 'stock' && (
        <>
          <div className="card filter-card">
            <div className="search-box">
              <Search size={18} />
              <input value={stockSearch} onChange={(e) => setStockSearch(e.target.value)} placeholder="Mahsulot nomi yoki shtrix-kodi bo'yicha qidirish..." aria-label="Qoldiqlarni qidirish" />
              {stockSearch && (
                <button type="button" className="search-clear" onClick={() => setStockSearch('')} aria-label="Tozalash"><X size={16} /></button>
              )}
            </div>
            <label className="checkbox-inline">
              <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} />
              <span>Faqat kam qolganlar</span>
            </label>
          </div>

          <div className="result-info">
            <span><strong>{`${filteredStock.length} ta mahsulot`}</strong></span>
          </div>

          {products.length === 0 ? (
            <div className="card">
              <EmptyState icon={<Warehouse size={30} />} title="Omborda mahsulot yo'q" text="Mahsulotlar bo'limida mahsulot qo'shgach, ularning qoldig'i shu yerda ko'rinadi." />
            </div>
          ) : filteredStock.length === 0 ? (
            <div className="card">
              <EmptyState icon={<Search size={30} />} title="Mahsulot topilmadi" text="Qidiruvni o'zgartiring yoki «Faqat kam qolganlar» belgisini olib tashlang." />
            </div>
          ) : (
            <div className="card table-card">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Mahsulot</th>
                      <th>Ombordagi qoldiq</th>
                      <th>Minimal</th>
                      <th>Holati</th>
                      <th className="text-right">Ombor qiymati</th>
                      <th className="text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStock.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <div className="table-product">
                            <ProductImage product={p} size={42} />
                            <div>
                              <div className="cell-main">{p.name}</div>
                              <div className="cell-sub mono">{p.barcode}</div>
                            </div>
                          </div>
                        </td>
                        <td><strong className={cx('stock-number', p.stockQty <= 0 && 'zero', p.stockQty > 0 && p.stockQty <= p.minStock && 'low')}>{formatQty(p.stockQty, p.unit)}</strong></td>
                        <td>{formatQty(p.minStock, p.unit)}</td>
                        <td><StockBadge product={p} /></td>
                        <td className="text-right">{formatMoney(Math.max(0, p.stockQty) * p.costPrice)}</td>
                        <td className="text-right">
                          <div className="row-actions">
                            <button type="button" className="btn btn-sm btn-outline-green" onClick={() => openMovement('in', p.id)}>
                              <PackagePlus size={15} /> Kirim
                            </button>
                            <button type="button" className="btn btn-sm btn-outline" onClick={() => openMovement('out', p.id)} disabled={p.stockQty <= 0}>
                              <PackageMinus size={15} /> Chiqim
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'history' && (
        <>
          <div className="card filter-card">
            <div className="search-box">
              <Search size={18} />
              <input value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} placeholder="Mahsulot, izoh, hujjat yoki xodim..." aria-label="Harakatlarni qidirish" />
              {historySearch && (
                <button type="button" className="search-clear" onClick={() => setHistorySearch('')} aria-label="Tozalash"><X size={16} /></button>
              )}
            </div>
            <select className="input filter-select" value={historyType} onChange={(e) => setHistoryType(e.target.value)} aria-label="Harakat turi">
              <option value="all">Barcha turlar</option>
              <option value="in">Kirim</option>
              <option value="out">Chiqim</option>
              <option value="sale">Savdo</option>
              <option value="adjustment">Tuzatish</option>
            </select>
            <select className="input filter-select" value={historyPeriod} onChange={(e) => setHistoryPeriod(e.target.value as PeriodKey)} aria-label="Davr">
              <option value="all">Barcha davr</option>
              <option value="today">Bugun</option>
              <option value="week">Bu hafta</option>
              <option value="month">Bu oy</option>
            </select>
          </div>

          <div className="result-info"><span><strong>{`${filteredHistory.length} ta harakat topildi`}</strong></span></div>

          {filteredHistory.length === 0 ? (
            <div className="card">
              <EmptyState icon={<ArrowLeftRight size={30} />} title="Harakatlar topilmadi" text="Kirim, chiqim yoki savdo qilingach, barcha ombor harakatlari shu yerda qayd etiladi." />
            </div>
          ) : (
            <div className="card table-card">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Sana</th>
                      <th>Mahsulot</th>
                      <th>Turi</th>
                      <th className="text-right">Miqdor</th>
                      <th>Oldin → Keyin</th>
                      <th>Xodim</th>
                      <th>Izoh</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHistory.slice(0, 300).map((m: StockMovement) => (
                      <tr key={m.id}>
                        <td className="nowrap">{formatDateTime(m.createdAt)}</td>
                        <td><div className="cell-main">{m.productName}</div>{m.reference && <div className="cell-sub mono">{m.reference}</div>}</td>
                        <td><MovementTypeBadge type={m.type} /></td>
                        <td className={cx('text-right strong nowrap', m.quantity >= 0 ? 'qty-plus' : 'qty-minus')}>
                          {m.quantity >= 0 ? '+' : ''}{formatQty(m.quantity)}
                        </td>
                        <td className="nowrap">{formatQty(m.stockBefore)} → <strong>{formatQty(m.stockAfter)}</strong></td>
                        <td>{m.employeeName}</td>
                        <td className="cell-note">{m.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredHistory.length > 300 && <div className="card-foot-note">Eng yangi 300 ta harakat ko'rsatildi. Aniqroq natija uchun filtrlardan foydalaning.</div>}
            </div>
          )}
        </>
      )}

      {tab === 'inventory' && (
        <>
          <div className="notice notice-info">
            <ShieldCheck size={19} />
            <span>
              Inventarizatsiya — ombordagi haqiqiy sanov natijasini tizimdagi qoldiq bilan solishtirish. Har bir mahsulot uchun haqiqiy miqdorni kiriting; farq bo'lsa, saqlaganda qoldiq avtomatik tuzatiladi va tarixga yoziladi.
            </span>
          </div>
          {products.length === 0 ? (
            <div className="card">
              <EmptyState icon={<ClipboardCheck size={30} />} title="Inventarizatsiya uchun mahsulot yo'q" text="Avval omborga mahsulot kirim qiling." />
            </div>
          ) : (
            <div className="card table-card">
              <div className="inventory-head">
                <div>
                  <h3>Haqiqiy qoldiqlarni kiritish</h3>
                  <p>Faqat sanab chiqilgan mahsulotlar uchun miqdorni yozing. Bo'sh maydonlar o'zgartirilmaydi.</p>
                </div>
                <div className="inventory-head-actions">
                  {Object.keys(inventoryCounts).length > 0 && (
                    <button type="button" className="btn btn-ghost" onClick={() => setInventoryCounts({})} disabled={inventorySaving}>Tozalash</button>
                  )}
                  <button type="button" className="btn btn-primary" onClick={() => void saveInventory()} disabled={inventorySaving || inventoryRows.length === 0}>
                    <ClipboardCheck size={18} /> {inventorySaving ? 'Saqlanmoqda...' : `Inventarizatsiyani saqlash${inventoryRows.length > 0 ? ` (${inventoryRows.length})` : ''}`}
                  </button>
                </div>
              </div>
              <div className="table-wrap">
                <table className="table inventory-table">
                  <thead>
                    <tr>
                      <th>Mahsulot</th>
                      <th>Hisobdagi qoldiq</th>
                      <th>Haqiqiy qoldiq</th>
                      <th>Farq</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => {
                      const raw = inventoryCounts[p.id] ?? '';
                      const entered = raw.trim() !== '';
                      const actual = Number(raw.replace(',', '.'));
                      const valid = entered && Number.isFinite(actual) && actual >= 0;
                      const diff = valid ? round3(actual - p.stockQty) : 0;
                      return (
                        <tr key={p.id}>
                          <td>
                            <div className="table-product">
                              <ProductImage product={p} size={40} />
                              <div>
                                <div className="cell-main">{p.name}</div>
                                <div className="cell-sub">O'lchov: {p.unit}</div>
                              </div>
                            </div>
                          </td>
                          <td><strong>{formatQty(p.stockQty, p.unit)}</strong></td>
                          <td>
                            <div className="inventory-input-wrap">
                              <input
                                className="input inventory-input"
                                value={raw}
                                onChange={(e) => setInventoryCounts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                                placeholder={String(p.stockQty)}
                                inputMode="decimal"
                                aria-label={`${p.name} haqiqiy qoldig'i`}
                              />
                              <span>{p.unit}</span>
                            </div>
                          </td>
                          <td>
                            {!entered ? (
                              <span className="cell-sub">—</span>
                            ) : !valid ? (
                              <span className="badge badge-red">Noto'g'ri</span>
                            ) : Math.abs(diff) < 0.0001 ? (
                              <span className="badge badge-green">Farq yo'q</span>
                            ) : (
                              <span className={cx('badge', diff > 0 ? 'badge-blue' : 'badge-amber')}>
                                {diff > 0 ? '+' : ''}{formatQty(diff, p.unit)}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {movementOpen && (
        <Modal
          title={movementType === 'in' ? "Omborga kirim qilish" : "Ombordan chiqim qilish"}
          subtitle={movementType === 'in' ? "Yetkazib berilgan mahsulot miqdorini kiriting" : "Ishlatilgan, qaytarilgan yoki boshqa sabab bilan chiqarilgan miqdorni kiriting"}
          onClose={() => setMovementOpen(false)}
          size="sm"
        >
          <form onSubmit={submitMovement} className="form-stack">
            <label className="field">
              <span>Mahsulot *</span>
              <select className="input" value={movementProductId} onChange={(e) => setMovementProductId(e.target.value)} disabled={Boolean(searchParams.get('productId')) && movementProductId !== '' ? false : false}>
                <option value="">Mahsulotni tanlang</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} — qoldiq: {formatQty(p.stockQty, p.unit)}</option>
                ))}
              </select>
            </label>

            {selectedMovementProduct && (
              <div className="movement-product-box">
                <ProductImage product={selectedMovementProduct} size={40} />
                <div>
                  <strong>{selectedMovementProduct.name}</strong>
                  <span>Hozirgi qoldiq: {formatQty(selectedMovementProduct.stockQty, selectedMovementProduct.unit)}</span>
                </div>
                <StockBadge product={selectedMovementProduct} />
              </div>
            )}

            <label className="field">
              <span>Miqdor ({selectedMovementProduct?.unit ?? 'birlik'}) *</span>
              <div className="input-with-actions">
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.001"
                  value={movementQty}
                  onChange={(e) => setMovementQty(e.target.value)}
                  placeholder="0"
                  inputMode="decimal"
                  autoFocus
                />
                {movementType === 'out' && selectedMovementProduct && selectedMovementProduct.stockQty > 0 && (
                  <button type="button" className="btn btn-sm btn-outline input-inline-btn" onClick={() => setMovementQty(String(selectedMovementProduct.stockQty))}>
                    Barchasi
                  </button>
                )}
              </div>
              {movementType === 'out' && selectedMovementProduct && (
                <small className="field-hint">Eng ko'pi: {formatQty(selectedMovementProduct.stockQty, selectedMovementProduct.unit)}</small>
              )}
            </label>

            <label className="field">
              <span>{movementType === 'out' ? 'Sabab / izoh *' : 'Izoh (ixtiyoriy)'}</span>
              <input
                className="input"
                value={movementNote}
                onChange={(e) => setMovementNote(e.target.value)}
                placeholder={movementType === 'in' ? "Masalan: Yetkazib beruvchi, hujjat raqami" : "Masalan: Buzilgan mahsulot, qaytarish"}
                maxLength={400}
              />
            </label>

            <label className="field">
              <span>Hujjat / yetkazib beruvchi (ixtiyoriy)</span>
              <input
                className="input"
                value={movementRef}
                onChange={(e) => setMovementRef(e.target.value)}
                placeholder="Masalan: YB-2026-12"
                maxLength={80}
              />
            </label>

            {movementError && <div className="form-error" role="alert">{movementError}</div>}

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setMovementOpen(false)} disabled={movementSaving}>Bekor qilish</button>
              <button type="submit" className={cx('btn', movementType === 'in' ? 'btn-primary' : 'btn-dark')} disabled={movementSaving}>
                {movementSaving ? 'Saqlanmoqda...' : movementType === 'in' ? 'Kirimni saqlash' : 'Chiqimni saqlash'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
