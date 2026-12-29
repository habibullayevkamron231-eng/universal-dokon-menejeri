import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  QrCode,
  ImagePlus,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  ScanLine,
  Search,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Category, Product } from '../types';
import { compressImage, cx, formatMoney, formatQty, generateEan13, round2, round3, uuid } from '../lib/utils';
// Skaner kutubxonasi og'ir. Shuning uchun u faqat kamera oynasi ochilganda yuklanadi.
const BarcodeScanModal = lazy(() => import('../components/BarcodeScanner').then((m) => ({ default: m.BarcodeScanModal })));
import { Modal } from '../components/Modal';
import { QrModal } from '../components/QrModal';
import { EmptyState, PageHeader, ProductImage, StockBadge } from '../components/UI';

const UNITS = ['dona', 'kg', 'litr', 'paket', 'quti', 'metr'];

interface ProductFormProps {
  product: Product | null;
  categories: Category[];
  allProducts: Product[];
  onClose: () => void;
  onSaved: () => void;
}

function ProductFormModal({ product, categories, allProducts, onClose, onSaved }: ProductFormProps) {
  const { saveProduct, toast } = useApp();
  const isEdit = Boolean(product);
  const [name, setName] = useState(product?.name ?? '');
  const [barcode, setBarcode] = useState(product?.barcode ?? '');
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? '');
  const [unit, setUnit] = useState(product?.unit ?? 'dona');
  const [costPrice, setCostPrice] = useState(product ? String(product.costPrice) : '');
  const [salePrice, setSalePrice] = useState(product ? String(product.salePrice) : '');
  const [initialStock, setInitialStock] = useState('');
  const [minStock, setMinStock] = useState(product ? String(product.minStock) : '0');
  const [isActive, setIsActive] = useState(product?.isActive ?? true);
  const [image, setImage] = useState(product?.image ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickImage = async (file: File | null) => {
    if (!file) return;
    setImageBusy(true);
    setError('');
    try {
      setImage(await compressImage(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rasmni yuklab bo'lmadi.");
    } finally {
      setImageBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedName = name.trim();
    const code = barcode.trim();
    const cost = Number(costPrice);
    const sale = Number(salePrice);
    const min = Number(minStock);
    const initial = Number(initialStock || 0);
    if (!trimmedName) return setError('Mahsulot nomini kiriting.');
    if (!code) return setError("Shtrix-kodni kiriting, skanerlang yoki «Kod yaratish» tugmasini bosing.");
    const dup = allProducts.find((p) => !p.deletedAt && p.id !== product?.id && p.barcode === code);
    if (dup) return setError(`Bu shtrix-kod "${dup.name}" mahsulotiga biriktirilgan. Boshqa kod kiriting.`);
    if (!Number.isFinite(cost) || cost < 0) return setError("Kelish narxini to'g'ri kiriting (0 yoki undan katta).");
    if (!Number.isFinite(sale) || sale <= 0) return setError("Sotish narxini kiriting (noldan katta).");
    if (!Number.isFinite(min) || min < 0) return setError("Minimal qoldiqni to'g'ri kiriting.");
    if (!isEdit && (!Number.isFinite(initial) || initial < 0)) return setError("Boshlang'ich qoldiqni to'g'ri kiriting.");
    if (image.length > 1_500_000) return setError('Rasm juda katta. Boshqa, kichikroq rasm tanlang.');

    const now = new Date().toISOString();
    const row: Product = {
      id: product?.id ?? uuid(),
      name: trimmedName,
      barcode: code,
      categoryId: categoryId || null,
      costPrice: round2(cost),
      salePrice: round2(sale),
      stockQty: product?.stockQty ?? 0,
      minStock: round3(min),
      image,
      unit,
      isActive,
      createdAt: product?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    };
    setSaving(true);
    try {
      await saveProduct(row, isEdit ? undefined : initial);
      toast(isEdit ? "Mahsulot ma'lumotlari yangilandi." : "Yangi mahsulot qo'shildi.", 'success');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mahsulotni saqlab bo'lmadi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        title={isEdit ? 'Mahsulotni tahrirlash' : "Yangi mahsulot qo'shish"}
        subtitle={isEdit ? product?.name : "Nomi, narxi va shtrix-kodini kiriting"}
        onClose={onClose}
        size="lg"
      >
        <form onSubmit={submit} className="form-stack">
          <div className="form-grid-2">
            <label className="field field-span-2">
              <span>Mahsulot nomi *</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Masalan: Oq shakar 1 kg" maxLength={120} />
            </label>

            <label className="field">
              <span>Shtrix-kod *</span>
              <div className="input-with-actions">
                <input className="input" value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="Skanerlang yoki kiriting" maxLength={64} />
                <button type="button" className="input-action-btn" title="Skanerlash" onClick={() => setScanOpen(true)}>
                  <ScanLine size={18} />
                </button>
                <button type="button" className="input-action-btn" title="Kod yaratish" onClick={() => setBarcode(generateEan13())}>
                  <Wand2 size={18} />
                </button>
              </div>
              <small className="field-hint">Kodni qo'lda kiritish, kamera bilan skanerlash yoki avtomatik yaratish mumkin.</small>
            </label>

            <label className="field">
              <span>Kategoriya</span>
              <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Kategoriyasiz</option>
                {categories.filter((c) => !c.deletedAt).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Kelish narxi (so'm) *</span>
              <input className="input" type="number" min="0" step="1" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} placeholder="0" />
            </label>
            <label className="field">
              <span>Sotish narxi (so'm) *</span>
              <input className="input" type="number" min="0" step="1" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} placeholder="0" />
            </label>

            {!isEdit ? (
              <label className="field">
                <span>Boshlang'ich qoldiq</span>
                <input className="input" type="number" min="0" step="0.001" value={initialStock} onChange={(e) => setInitialStock(e.target.value)} placeholder="0" />
                <small className="field-hint">Omborga qabul qilingan dastlabki miqdor.</small>
              </label>
            ) : (
              <div className="field">
                <span>Ombordagi qoldiq</span>
                <div className="readonly-box">{formatQty(product?.stockQty ?? 0, unit)}</div>
                <small className="field-hint">Qoldiq faqat Ombor bo'limi orqali o'zgaradi.</small>
              </div>
            )}
            <label className="field">
              <span>Minimal qoldiq</span>
              <input className="input" type="number" min="0" step="0.001" value={minStock} onChange={(e) => setMinStock(e.target.value)} placeholder="0" />
              <small className="field-hint">Shu miqdordan kam qolganda ogohlantirish chiqadi.</small>
            </label>

            <label className="field">
              <span>O'lchov birligi</span>
              <select className="input" value={unit} onChange={(e) => setUnit(e.target.value)}>
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </label>

            <div className="field">
              <span>Holati</span>
              <label className="toggle-row">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                <span className="toggle-ui" aria-hidden="true" />
                <span>{isActive ? "Faol — kassada sotiladi" : "Nofaol — kassada ko'rinmaydi"}</span>
              </label>
            </div>

            <div className="field field-span-2">
              <span>Mahsulot rasmi</span>
              <div className="image-picker">
                {image ? (
                  <div className="image-preview">
                    <img src={image} alt="Mahsulot rasmi" />
                    <button type="button" className="image-remove" onClick={() => setImage('')} aria-label="Rasmni olib tashlash">
                      <X size={16} />
                    </button>
                  </div>
                ) : (
                  <div className="image-preview image-preview-empty">
                    <Package size={28} />
                  </div>
                )}
                <div className="image-picker-actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => fileRef.current?.click()} disabled={imageBusy}>
                    <ImagePlus size={17} /> {imageBusy ? 'Yuklanmoqda...' : image ? "Rasmni almashtirish" : "Rasm tanlash"}
                  </button>
                  <small className="field-hint">JPG, PNG yoki WEBP. Rasm avtomatik kichraytiriladi.</small>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      void pickImage(e.target.files?.[0] ?? null);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Bekor qilish</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saqlanmoqda...' : isEdit ? "O'zgarishlarni saqlash" : "Mahsulotni qo'shish"}
            </button>
          </div>
        </form>
      </Modal>

      {scanOpen && (
        <Suspense fallback={null}>
          <BarcodeScanModal
            title="Mahsulot shtrix-kodini skanerlash"
            hint="Kamera orqali skanerlang yoki kodni qo'lda kiriting"
            onClose={() => setScanOpen(false)}
            onDetected={(code) => {
              setBarcode(code.trim());
              setScanOpen(false);
            }}
          />
        </Suspense>
      )}
    </>
  );
}

function BarcodeAssignModal({ product, allProducts, onClose }: { product: Product; allProducts: Product[]; onClose: () => void }) {
  const { setProductBarcode, toast } = useApp();
  const [code, setCode] = useState(product.barcode);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = code.trim();
    if (!trimmed) return setError('Shtrix-kodni kiriting yoki skanerlang.');
    const dup = allProducts.find((p) => !p.deletedAt && p.id !== product.id && p.barcode === trimmed);
    if (dup) return setError(`Bu kod "${dup.name}" mahsulotiga biriktirilgan.`);
    setSaving(true);
    try {
      await setProductBarcode(product.id, trimmed);
      toast("Shtrix-kod yangilandi.", 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Shtrix-kodni saqlab bo'lmadi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal title="Shtrix-kod biriktirish" subtitle={product.name} onClose={onClose} size="sm">
        <form onSubmit={save} className="form-stack">
          <div className="barcode-preview">
            <Barcode size={26} />
            <div>
              <strong>{product.barcode}</strong>
              <span>Hozirgi shtrix-kod</span>
            </div>
          </div>
          <label className="field">
            <span>Yangi shtrix-kod</span>
            <div className="input-with-actions">
              <input className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Kodni kiriting" maxLength={64} autoFocus />
              <button type="button" className="input-action-btn" title="Skanerlash" onClick={() => setScanOpen(true)}>
                <ScanLine size={18} />
              </button>
              <button type="button" className="input-action-btn" title="Kod yaratish" onClick={() => setCode(generateEan13())}>
                <Wand2 size={18} />
              </button>
            </div>
          </label>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Bekor qilish</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</button>
          </div>
        </form>
      </Modal>
      {scanOpen && (
        <Suspense fallback={null}>
          <BarcodeScanModal
            title="Yangi shtrix-kodni skanerlash"
            onClose={() => setScanOpen(false)}
            onDetected={(scanned) => {
              setCode(scanned.trim());
              setScanOpen(false);
            }}
          />
        </Suspense>
      )}
    </>
  );
}

export function ProductsPage() {
  const { user, data, toast, confirm, deleteProduct } = useApp();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [barcodeProduct, setBarcodeProduct] = useState<Product | null>(null);
  const [qrProduct, setQrProduct] = useState<Product | null>(null);

  const isAdmin = user?.role === 'admin';
  const canAssignBarcode = user?.role === 'admin' || user?.role === 'storekeeper';
  const activeCategories = useMemo(() => data.categories.filter((c) => !c.deletedAt), [data.categories]);
  const categoryMap = useMemo(() => new Map(activeCategories.map((c) => [c.id, c])), [activeCategories]);
  const products = useMemo(
    () =>
      data.products
        .filter((p) => !p.deletedAt)
        .sort((a, b) => a.name.localeCompare(b.name, 'uz')),
    [data.products]
  );
  const lowCount = products.filter((p) => p.stockQty <= p.minStock).length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && (p.categoryId ?? 'none') !== categoryFilter) return false;
      if (stockFilter === 'low' && !(p.stockQty <= p.minStock)) return false;
      if (stockFilter === 'out' && p.stockQty > 0) return false;
      if (!q) return true;
      const cat = p.categoryId ? categoryMap.get(p.categoryId)?.name ?? '' : '';
      return p.name.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q) || cat.toLowerCase().includes(q);
    });
  }, [products, search, categoryFilter, stockFilter, categoryMap]);

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (p: Product) => {
    setEditing(p);
    setFormOpen(true);
  };

  const handleDelete = async (p: Product) => {
    const ok = await confirm({
      title: "Mahsulotni o'chirish",
      message: `"${p.name}" mahsuloti ro'yxatdan olib tashlanadi. Uning eski savdo cheklari tarixda saqlanib qoladi.`,
      confirmText: "O'chirish",
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteProduct(p.id);
      toast("Mahsulot o'chirildi.", 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : "Mahsulotni o'chirib bo'lmadi.", 'error');
    }
  };

  return (
    <div className="page-stack">
      <PageHeader
        title="Mahsulotlar"
        subtitle="Nomi, shtrix-kodi, narxi va ombordagi qoldig'i"
        actions={
          isAdmin ? (
            <button type="button" className="btn btn-primary" onClick={openNew}>
              <Plus size={18} /> Yangi mahsulot
            </button>
          ) : undefined
        }
      />

      {lowCount > 0 && (
        <div className="notice notice-warning">
          <Package size={18} />
          <span><strong>{lowCount} ta mahsulot</strong> minimal qoldiqdan kam yoki tugagan.</span>
          <button type="button" className="btn btn-sm btn-dark" onClick={() => setStockFilter('low')}>Ko'rsatish</button>
        </div>
      )}

      <div className="card filter-card">
        <div className="search-box">
          <Search size={18} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nomi, shtrix-kodi yoki kategoriyasi bo'yicha qidirish..."
            aria-label="Mahsulot qidirish"
          />
          {search && (
            <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="Qidiruvni tozalash">
              <X size={16} />
            </button>
          )}
        </div>
        <select className="input filter-select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Kategoriya bo'yicha filtrlash">
          <option value="all">Barcha kategoriyalar</option>
          {activeCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value="none">Kategoriyasiz</option>
        </select>
        <select className="input filter-select" value={stockFilter} onChange={(e) => setStockFilter(e.target.value as 'all' | 'low' | 'out')} aria-label="Qoldiq bo'yicha filtrlash">
          <option value="all">Barcha qoldiqlar</option>
          <option value="low">Kam qolganlar</option>
          <option value="out">Tugaganlar</option>
        </select>
      </div>

      <div className="result-info">
        <span><strong>{`${filtered.length} ta mahsulot topildi`}</strong></span>
        {(search || categoryFilter !== 'all' || stockFilter !== 'all') && (
          <button type="button" className="link-btn" onClick={() => { setSearch(''); setCategoryFilter('all'); setStockFilter('all'); }}>
            Filtrlarni tozalash
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        products.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={<PackagePlus size={30} />}
              title="Hali mahsulot qo'shilmagan"
              text={isAdmin ? "Birinchi mahsulotni qo'shing yoki Boshqaruv panelidan namuna ma'lumotlarni yuklang." : "Administrator mahsulot qo'shgach, ular shu yerda ko'rinadi."}
              action={isAdmin ? <button type="button" className="btn btn-primary" onClick={openNew}><Plus size={18} /> Birinchi mahsulotni qo'shish</button> : undefined}
            />
          </div>
        ) : (
          <div className="card">
            <EmptyState
              icon={<Search size={30} />}
              title="Hech narsa topilmadi"
              text="Qidiruv so'zini o'zgartiring yoki filtrlarni tozalang."
              action={<button type="button" className="btn btn-outline" onClick={() => { setSearch(''); setCategoryFilter('all'); setStockFilter('all'); }}>Filtrlarni tozalash</button>}
            />
          </div>
        )
      ) : (
        <div className="product-grid">
          {filtered.map((p) => {
            const cat = p.categoryId ? categoryMap.get(p.categoryId) : undefined;
            return (
              <article key={p.id} className={cx('product-card', !p.isActive && 'is-inactive')}>
                <div className="product-card-top">
                  <ProductImage product={p} size={68} />
                  <div className="product-card-info">
                    <div className="product-tags">
                      <span className="category-chip" style={{ backgroundColor: `${cat?.color ?? '#64748b'}1a`, color: cat?.color ?? '#475569' }}>
                        {cat?.name ?? 'Kategoriyasiz'}
                      </span>
                      {!p.isActive && <span className="badge badge-slate">Nofaol</span>}
                    </div>
                    <h3>{p.name}</h3>
                    <div className="barcode-line"><Barcode size={14} /> <span>{p.barcode}</span></div>
                  </div>
                </div>
                <div className="product-card-prices">
                  <div>
                    <span>Sotish narxi</span>
                    <strong>{formatMoney(p.salePrice)}</strong>
                  </div>
                  {isAdmin && (
                    <div className="cost-price">
                      <span>Kelish narxi</span>
                      <strong>{formatMoney(p.costPrice)}</strong>
                    </div>
                  )}
                </div>
                <div className="product-card-stock">
                  <StockBadge product={p} />
                  <span className="stock-min">Min: {formatQty(p.minStock, p.unit)}</span>
                </div>
                <div className="product-card-actions">
                  <button type="button" className="btn btn-sm btn-outline" onClick={() => setQrProduct(p)}>
                    <QrCode size={15} /> QR-kod
                  </button>
                  {isAdmin && (
                    <button type="button" className="btn btn-sm btn-outline" onClick={() => openEdit(p)}>
                      <Pencil size={15} /> Tahrirlash
                    </button>
                  )}
                  {canAssignBarcode && (
                    <button type="button" className="btn btn-sm btn-outline" onClick={() => setBarcodeProduct(p)}>
                      <Barcode size={15} /> Shtrix-kod
                    </button>
                  )}
                  {isAdmin && (
                    <button type="button" className="btn btn-sm btn-icon-danger" onClick={() => void handleDelete(p)} aria-label="O'chirish" title="O'chirish">
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {formOpen && (
        <ProductFormModal
          product={editing}
          categories={data.categories}
          allProducts={data.products}
          onClose={() => setFormOpen(false)}
          onSaved={() => setFormOpen(false)}
        />
      )}
      {barcodeProduct && (
        <BarcodeAssignModal product={barcodeProduct} allProducts={data.products} onClose={() => setBarcodeProduct(null)} />
      )}
      {qrProduct && <QrModal product={qrProduct} onClose={() => setQrProduct(null)} />}
    </div>
  );
}
