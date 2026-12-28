import { useMemo, useState } from 'react';
import { Package, Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Category } from '../types';
import { CATEGORY_COLORS } from '../types';
import { cx, uuid } from '../lib/utils';
import { Modal } from '../components/Modal';
import { EmptyState, PageHeader } from '../components/UI';

function CategoryModal({
  category,
  allCategories,
  onClose,
}: {
  category: Category | null;
  allCategories: Category[];
  onClose: () => void;
}) {
  const { saveCategory, toast } = useApp();
  const [name, setName] = useState(category?.name ?? '');
  const [description, setDescription] = useState(category?.description ?? '');
  const [color, setColor] = useState(category?.color ?? CATEGORY_COLORS[0]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = name.trim();
    if (!trimmed) return setError('Kategoriya nomini kiriting.');
    const dup = allCategories.find(
      (c) => !c.deletedAt && c.id !== category?.id && c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (dup) return setError('Bu nomdagi kategoriya allaqachon mavjud.');
    const now = new Date().toISOString();
    const row: Category = {
      id: category?.id ?? uuid(),
      name: trimmed,
      description: description.trim(),
      color,
      createdAt: category?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    };
    setSaving(true);
    try {
      await saveCategory(row);
      toast(category ? "Kategoriya yangilandi." : "Yangi kategoriya qo'shildi.", 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kategoriyani saqlab bo'lmadi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={category ? 'Kategoriyani tahrirlash' : "Yangi kategoriya qo'shish"}
      subtitle="Mahsulotlarni guruhlash uchun nom va rang tanlang"
      onClose={onClose}
      size="sm"
    >
      <form onSubmit={submit} className="form-stack">
        <label className="field">
          <span>Kategoriya nomi *</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Masalan: Ichimliklar" maxLength={80} autoFocus />
        </label>
        <label className="field">
          <span>Izoh</span>
          <textarea className="input" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Qisqacha tavsif (ixtiyoriy)" maxLength={300} />
        </label>
        <div className="field">
          <span>Rang</span>
          <div className="color-swatches">
            {CATEGORY_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={cx('color-swatch', color.toLowerCase() === c.toLowerCase() && 'selected')}
                style={{ backgroundColor: c }}
                onClick={() => setColor(c)}
                aria-label={`Rang ${c}`}
              >
                {color.toLowerCase() === c.toLowerCase() && <span>✓</span>}
              </button>
            ))}
          </div>
        </div>
        {error && <div className="form-error">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Bekor qilish</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saqlanmoqda...' : category ? 'Saqlash' : "Qo'shish"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function CategoriesPage() {
  const { data, toast, confirm, deleteCategory } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);

  const categories = useMemo(
    () => data.categories.filter((c) => !c.deletedAt).sort((a, b) => a.name.localeCompare(b.name, 'uz')),
    [data.categories]
  );
  const activeProducts = useMemo(() => data.products.filter((p) => !p.deletedAt), [data.products]);
  const productCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of activeProducts) {
      if (p.categoryId) map.set(p.categoryId, (map.get(p.categoryId) ?? 0) + 1);
    }
    return map;
  }, [activeProducts]);

  const openNew = () => {
    setEditing(null);
    setModalOpen(true);
  };
  const openEdit = (c: Category) => {
    setEditing(c);
    setModalOpen(true);
  };

  const handleDelete = async (c: Category) => {
    const count = productCounts.get(c.id) ?? 0;
    if (count > 0) {
      toast(`"${c.name}" kategoriyasida ${count} ta mahsulot bor. Avval ularni boshqa kategoriyaga o'tkazing.`, 'error');
      return;
    }
    const ok = await confirm({
      title: "Kategoriyani o'chirish",
      message: `"${c.name}" kategoriyasi o'chiriladi. Bu amalni qaytarib bo'lmaydi.`,
      confirmText: "O'chirish",
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteCategory(c.id);
      toast("Kategoriya o'chirildi.", 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : "Kategoriyani o'chirib bo'lmadi.", 'error');
    }
  };

  return (
    <div className="page-stack">
      <PageHeader
        title="Mahsulot kategoriyalari"
        subtitle="Mahsulotlarni turkumlarga ajratib, oson boshqaring"
        actions={
          <button type="button" className="btn btn-primary" onClick={openNew}>
            <Plus size={18} /> Yangi kategoriya
          </button>
        }
      />

      {categories.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Tags size={30} />}
            title="Hali kategoriya yo'q"
            text="Masalan: Ichimliklar, Oziq-ovqat, Maishiy kimyo. Keyin mahsulot qo'shayotganda kategoriyani tanlaysiz."
            action={<button type="button" className="btn btn-primary" onClick={openNew}><Plus size={18} /> Birinchi kategoriyani qo'shish</button>}
          />
        </div>
      ) : (
        <div className="category-grid">
          {categories.map((c) => {
            const count = productCounts.get(c.id) ?? 0;
            return (
              <article key={c.id} className="category-card">
                <div className="category-card-top">
                  <div className="category-icon" style={{ backgroundColor: `${c.color}1f`, color: c.color }}>
                    <Tags size={24} />
                  </div>
                  <div className="category-card-actions">
                    <button type="button" className="icon-btn soft" onClick={() => openEdit(c)} aria-label="Tahrirlash" title="Tahrirlash">
                      <Pencil size={17} />
                    </button>
                    <button type="button" className="icon-btn soft danger" onClick={() => void handleDelete(c)} aria-label="O'chirish" title="O'chirish">
                      <Trash2 size={17} />
                    </button>
                  </div>
                </div>
                <div className="category-color-bar" style={{ backgroundColor: c.color }} />
                <h3>{c.name}</h3>
                <p>{c.description || "Qo'shimcha izoh yo'q"}</p>
                <div className="category-card-foot">
                  <span className="category-count"><Package size={16} /> {count} ta mahsulot</span>
                  <button type="button" className="link-btn" onClick={() => openEdit(c)}>Tahrirlash</button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <CategoryModal category={editing} allCategories={data.categories} onClose={() => setModalOpen(false)} />
      )}
    </div>
  );
}
