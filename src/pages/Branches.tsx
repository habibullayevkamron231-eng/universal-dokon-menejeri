import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Power,
  Star,
  Store,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Branch } from '../types';
import { formatMoney, uuid } from '../lib/utils';
import { Modal } from '../components/Modal';
import { EmptyState, PageHeader } from '../components/UI';

interface BranchFormProps {
  branch: Branch | null;
  onClose: () => void;
}

function BranchForm({ branch, onClose }: BranchFormProps) {
  const { saveBranch, user, toast } = useApp();
  const [name, setName] = useState(branch?.name ?? '');
  const [address, setAddress] = useState(branch?.address ?? '');
  const [phone, setPhone] = useState(branch?.phone ?? '');
  const [isActive, setIsActive] = useState(branch?.isActive ?? true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Filial nomini kiriting.');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const row: Branch = {
        id: branch?.id ?? uuid(),
        name: name.trim(),
        address: address.trim(),
        phone: phone.trim(),
        isActive,
        createdAt: branch?.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
      };
      await saveBranch(row);
      toast(branch ? "Filial ma'lumotlari yangilandi." : "Yangi filial qo'shildi.", 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Filialni saqlab bo'lmadi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={branch ? "Filialni tahrirlash" : "Yangi filial"}
      subtitle="Har bir filial uchun alohida savdo, xarajat va hisobot yuritiladi."
      onClose={onClose}
      size="sm"
    >
      <form onSubmit={submit} className="form-stack">
        <label className="field">
          <span>Filial nomi *</span>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Masalan: Chilonzor filiali"
            maxLength={100}
            autoFocus
          />
        </label>
        <label className="field">
          <span>Filial manzili</span>
          <input
            className="input"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Shahar, ko'cha, uy"
            maxLength={300}
          />
        </label>
        <label className="field">
          <span>Filial telefoni</span>
          <input
            className="input"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+998 90 123 45 67"
            maxLength={40}
          />
        </label>
        <label className="checkbox-inline">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          <span>Faol filial — kassada tanlash mumkin</span>
        </label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Bekor qilish</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saqlanmoqda...' : 'Saqlash'}
          </button>
        </div>
      </form>
      {user?.role !== 'admin' && <p className="field-hint">Filiallarni faqat administrator boshqaradi.</p>}
    </Modal>
  );
}

export function BranchesPage() {
  const { user, data, currentBranchId, setCurrentBranch, saveBranch, deleteBranch, confirm, toast } = useApp();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);

  const branches = useMemo(
    () => data.branches.filter((b) => !b.deletedAt).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)),
    [data.branches]
  );
  const mainId = user ? `br-main-${user.storeId}` : '';
  const stats = useMemo(() => {
    const map = new Map<string, { count: number; revenue: number }>();
    for (const s of data.sales) {
      if (s.deletedAt) continue;
      const cur = map.get(s.branchId) ?? { count: 0, revenue: 0 };
      cur.count += 1;
      cur.revenue += Number(s.total) || 0;
      map.set(s.branchId, cur);
    }
    return map;
  }, [data.sales]);

  const removeBranch = async (b: Branch) => {
    const activeCount = branches.filter((x) => x.isActive).length;
    if (b.isActive && activeCount <= 1) {
      toast("Kamida bitta faol filial qolishi kerak.", 'warning');
      return;
    }
    const ok = await confirm({
      title: "Filialni o'chirish",
      message: `"${b.name}" filiali o'chiriladi. Uning savdo tarixi saqlanib qoladi, lekin yangi savdolar uchun tanlanmaydi. Davom etasizmi?`,
      confirmText: "O'chirish",
      cancelText: 'Bekor qilish',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteBranch(b.id);
      if (currentBranchId === b.id) {
        const next = branches.find((x) => x.id !== b.id && x.isActive && !x.deletedAt);
        if (next) setCurrentBranch(next.id);
      }
      toast("Filial o'chirildi.", 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : "Filialni o'chirib bo'lmadi.", 'error');
    }
  };

  const toggleActive = async (b: Branch) => {
    if (b.id === mainId && b.isActive) {
      toast("Asosiy filialni o'chirib bo'lmagani kabi nofaol ham qilib bo'lmaydi.", 'warning');
      return;
    }
    try {
      await saveBranch({ ...b, isActive: !b.isActive, updatedAt: new Date().toISOString() });
      toast(b.isActive ? "Filial nofaol qilindi." : 'Filial faollashtirildi.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : "Filialni saqlab bo'lmadi.", 'error');
    }
  };

  return (
    <div className="page-stack">
      <PageHeader
        title="Filiallar"
        subtitle="Bir nechta do'kon filialini boshqaring. Har bir filial uchun alohida savdo va hisobot yuritiladi."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => { setEditing(null); setFormOpen(true); }}>
            <Plus size={18} /> Filial qo'shish
          </button>
        }
      />

      {branches.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Store size={30} />}
            title="Hali filiallar yo'q"
            text="Birinchi filialni qo'shing yoki sinxronlashni kuting."
          />
        </div>
      ) : (
        <div className="branches-grid">
          {branches.map((b) => {
            const st = stats.get(b.id) ?? { count: 0, revenue: 0 };
            const isMain = b.id === mainId;
            return (
              <div key={b.id} className={`card branch-card${b.id === currentBranchId ? ' active' : ''}`}>
                <div className="branch-card-head">
                  <div className="branch-icon"><Store size={22} /></div>
                  <div className="branch-title">
                    <strong>{b.name}</strong>
                    <div className="branch-tags">
                      {isMain && <span className="badge badge-blue"><Star size={12} /> Asosiy filial</span>}
                      <span className={`badge ${b.isActive ? 'badge-green' : 'badge-slate'}`}>
                        {b.isActive ? 'Faol' : "O'chirilgan"}
                      </span>
                      {b.id === currentBranchId && <span className="badge badge-violet"><CheckCircle2 size={12} /> Tanlangan</span>}
                    </div>
                  </div>
                </div>
                <div className="branch-details">
                  {b.address && <span><MapPin size={14} /> {b.address}</span>}
                  {b.phone && <span><Phone size={14} /> {b.phone}</span>}
                </div>
                <div className="branch-stats">
                  <div><span>Savdolar</span><strong>{st.count} ta</strong></div>
                  <div><span>Tushum</span><strong>{formatMoney(st.revenue)}</strong></div>
                </div>
                <div className="branch-actions">
                  {b.isActive && b.id !== currentBranchId && (
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => { setCurrentBranch(b.id); toast(`Faol filial: ${b.name}`, 'info'); }}>
                      Tanlash
                    </button>
                  )}
                  <button type="button" className="btn btn-sm btn-outline" onClick={() => { setEditing(b); setFormOpen(true); }}>
                    <Pencil size={15} /> Tahrirlash
                  </button>
                  {!isMain && (
                    <>
                      <button type="button" className="btn btn-sm btn-outline" onClick={() => void toggleActive(b)}>
                        <Power size={15} /> {b.isActive ? "Nofaol qilish" : 'Faollashtirish'}
                      </button>
                      <button type="button" className="btn btn-sm btn-icon-danger" onClick={() => void removeBranch(b)} title="Filialni o'chirish" aria-label="Filialni o'chirish">
                        <Trash2 size={16} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="notice notice-info compact">
        <Store size={17} />
        <span>Sotuvlar, xarajatlar va ombor harakatlari joriy tanlangan filialga yoziladi. Yuqoridagi menyudan filialni almashtirishingiz mumkin.</span>
      </div>

      {formOpen && <BranchForm branch={editing} onClose={() => { setFormOpen(false); setEditing(null); }} />}
    </div>
  );
}

