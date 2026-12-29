import { useMemo, useState } from 'react';
import { MapPin, Pencil, Phone, Plus, Search, Trash2, UserPlus, Users, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Customer } from '../types';
import { formatDateShort, formatMoney, initials, uuid } from '../lib/utils';
import { Modal } from '../components/Modal';
import { EmptyState, PageHeader } from '../components/UI';

const AVATAR_COLORS = ['#0f766e', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#ca8a04', '#0891b2', '#475569'];

function colorFor(name: string): string {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

function CustomerModal({ customer, onClose }: { customer: Customer | null; onClose: () => void }) {
  const { saveCustomer, toast } = useApp();
  const [name, setName] = useState(customer?.name ?? '');
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [address, setAddress] = useState(customer?.address ?? '');
  const [note, setNote] = useState(customer?.note ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = name.trim();
    if (trimmed.length < 2) return setError("Mijoz ismini kiriting (kamida 2 ta belgi).");
    const now = new Date().toISOString();
    const row: Customer = {
      id: customer?.id ?? uuid(),
      name: trimmed,
      phone: phone.trim(),
      address: address.trim(),
      note: note.trim(),
      createdAt: customer?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    };
    setSaving(true);
    try {
      await saveCustomer(row);
      toast(customer ? "Mijoz ma'lumotlari yangilandi." : "Yangi mijoz qo'shildi.", 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mijozni saqlab bo'lmadi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={customer ? 'Mijozni tahrirlash' : "Yangi mijoz qo'shish"}
      subtitle="Xaridor haqida ma'lumot kiriting"
      onClose={onClose}
      size="sm"
    >
      <form onSubmit={submit} className="form-stack">
        <label className="field">
          <span>Mijoz ismi *</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Masalan: Aziz Karimov" maxLength={120} autoFocus />
        </label>
        <label className="field">
          <span>Telefon raqami</span>
          <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+998 90 123 45 67" maxLength={40} inputMode="tel" />
        </label>
        <label className="field">
          <span>Manzil</span>
          <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Tuman, ko'cha, uy" maxLength={300} />
        </label>
        <label className="field">
          <span>Izoh</span>
          <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Qo'shimcha ma'lumot (ixtiyoriy)" maxLength={500} />
        </label>
        {error && <div className="form-error">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Bekor qilish</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saqlanmoqda...' : customer ? 'Saqlash' : "Qo'shish"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function CustomersPage() {
  const { user, data, toast, confirm, deleteCustomer } = useApp();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const isAdmin = user?.role === 'admin';

  const customers = useMemo(
    () => data.customers.filter((c) => !c.deletedAt).sort((a, b) => a.name.localeCompare(b.name, 'uz')),
    [data.customers]
  );

  const stats = useMemo(() => {
    const map = new Map<string, { count: number; total: number; last: string }>();
    for (const s of data.sales) {
      if (s.deletedAt || !s.customerId) continue;
      const cur = map.get(s.customerId) ?? { count: 0, total: 0, last: '' };
      cur.count += 1;
      cur.total += s.total;
      if (!cur.last || s.createdAt > cur.last) cur.last = s.createdAt;
      map.set(s.customerId, cur);
    }
    return map;
  }, [data.sales]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q) || c.address.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const openNew = () => {
    setEditing(null);
    setModalOpen(true);
  };
  const openEdit = (c: Customer) => {
    setEditing(c);
    setModalOpen(true);
  };

  const handleDelete = async (c: Customer) => {
    const ok = await confirm({
      title: "Mijozni o'chirish",
      message: `"${c.name}" mijozi ro'yxatdan olib tashlanadi. Uning avvalgi xaridlari savdo tarixida saqlanib qoladi.`,
      confirmText: "O'chirish",
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteCustomer(c.id);
      toast("Mijoz o'chirildi.", 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : "Mijozni o'chirib bo'lmadi.", 'error');
    }
  };

  return (
    <div className="page-stack">
      <PageHeader
        title="Mijozlar"
        subtitle="Doimiy xaridorlar va ularning xaridlari tarixi"
        actions={
          <button type="button" className="btn btn-primary" onClick={openNew}>
            <Plus size={18} /> Yangi mijoz
          </button>
        }
      />

      <div className="card filter-card">
        <div className="search-box">
          <Search size={18} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ismi, telefoni yoki manzili bo'yicha qidirish..." aria-label="Mijoz qidirish" />
          {search && (
            <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="Tozalash"><X size={16} /></button>
          )}
        </div>
      </div>

      <div className="result-info"><span><strong>{`${filtered.length} ta mijoz`}</strong></span></div>

      {customers.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Users size={30} />}
            title="Hali mijoz qo'shilmagan"
            text="Doimiy xaridorlarni qo'shsangiz, ularning xaridlari tarixini kuzatib borishingiz mumkin. Kassada ham mijozni tanlash imkoniyati bor."
            action={<button type="button" className="btn btn-primary" onClick={openNew}><UserPlus size={18} /> Birinchi mijozni qo'shish</button>}
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState icon={<Search size={30} />} title="Mijoz topilmadi" text="Qidiruvni o'zgartirib qayta urinib ko'ring." action={<button type="button" className="btn btn-outline" onClick={() => setSearch('')}>Qidiruvni tozalash</button>} />
        </div>
      ) : (
        <div className="customer-grid">
          {filtered.map((c) => {
            const st = stats.get(c.id);
            return (
              <article key={c.id} className="customer-card">
                <div className="customer-head">
                  <div className="customer-avatar" style={{ backgroundColor: colorFor(c.name) }}>{initials(c.name)}</div>
                  <div className="customer-name">
                    <h3>{c.name}</h3>
                    {c.phone ? <span><Phone size={14} /> {c.phone}</span> : <span className="muted">Telefon ko'rsatilmagan</span>}
                  </div>
                  <div className="customer-actions">
                    <button type="button" className="icon-btn soft" onClick={() => openEdit(c)} aria-label="Tahrirlash" title="Tahrirlash"><Pencil size={17} /></button>
                    {isAdmin && (
                      <button type="button" className="icon-btn soft danger" onClick={() => void handleDelete(c)} aria-label="O'chirish" title="O'chirish"><Trash2 size={17} /></button>
                    )}
                  </div>
                </div>
                {c.address && <div className="customer-address"><MapPin size={15} /> {c.address}</div>}
                {c.note && <p className="customer-note">{c.note}</p>}
                <div className="customer-stats">
                  <div><span>Xaridlar</span><strong>{st?.count ?? 0} ta</strong></div>
                  <div><span>Jami summa</span><strong>{formatMoney(st?.total ?? 0)}</strong></div>
                  <div><span>Oxirgi xarid</span><strong>{st?.last ? formatDateShort(st.last) : '—'}</strong></div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {modalOpen && <CustomerModal customer={editing} onClose={() => setModalOpen(false)} />}
    </div>
  );
}
