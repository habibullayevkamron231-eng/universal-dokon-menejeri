import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  CreditCard,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Payment } from '../types';
import {
  cx,
  formatDateTime,
  formatMoney,
  getPeriodRange,
  inPeriod,
  localDateKey,
  round2,
  uuid,
  type PeriodKey,
} from '../lib/utils';
import { Modal } from '../components/Modal';
import { EmptyState, PageHeader, StatCard } from '../components/UI';

const TYPE_LABELS: Record<string, string> = { sale: 'Savdo', expense: 'Xarajat', manual: "Qo'lda" };
const TYPE_CLASSES: Record<string, string> = { sale: 'badge-blue', expense: 'badge-amber', manual: 'badge-violet' };

function ManualPaymentModal({ onClose }: { onClose: () => void }) {
  const { user, saveManualPayment, toast } = useApp();
  const [direction, setDirection] = useState<'in' | 'out'>('in');
  const [method, setMethod] = useState<'cash' | 'card'>('cash');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');
    const amt = round2(Number(amount.replace(',', '.')));
    if (!Number.isFinite(amt) || amt <= 0) return setError("Summani kiriting (noldan katta bo'lishi kerak).");
    if (!note.trim()) return setError('Izoh kiriting (masalan: egasining qo\'shgan puli).');
    const now = new Date().toISOString();
    const row: Payment = {
      id: uuid(),
      branchId: '',
      saleId: null,
      type: 'manual',
      direction,
      method,
      amount: amt,
      reference: direction === 'in' ? "QO'LDA KIRIM" : "QO'LDA CHIQIM",
      note: note.trim(),
      employeeId: user.id,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    setSaving(true);
    try {
      await saveManualPayment(row);
      toast("Qo'lda to'lov qayd etildi.", 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "To'lovni saqlab bo'lmadi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Qo'lda to'lov qo'shish" subtitle="Savdo va xarajatlardan tashqari pul kirim-chiqimlarini qayd eting" onClose={onClose} size="sm">
      <form onSubmit={submit} className="form-stack">
        <div className="field">
          <span>Yo'nalish *</span>
          <div className="pay-methods">
            <button type="button" className={cx('pay-method', direction === 'in' && 'active')} onClick={() => setDirection('in')}>
              <ArrowDownRight size={18} /> Kirim (+)
            </button>
            <button type="button" className={cx('pay-method', direction === 'out' && 'active')} onClick={() => setDirection('out')}>
              <ArrowUpRight size={18} /> Chiqim (−)
            </button>
          </div>
        </div>
        <div className="field">
          <span>To'lov usuli *</span>
          <div className="pay-methods">
            <button type="button" className={cx('pay-method', method === 'cash' && 'active')} onClick={() => setMethod('cash')}>
              <Banknote size={18} /> Naqd
            </button>
            <button type="button" className={cx('pay-method', method === 'card' && 'active')} onClick={() => setMethod('card')}>
              <CreditCard size={18} /> Karta
            </button>
          </div>
        </div>
        <label className="field">
          <span>Summa (so'm) *</span>
          <input className="input" type="number" min="0" step="100" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" inputMode="decimal" autoFocus />
        </label>
        <label className="field">
          <span>Izoh *</span>
          <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Masalan: Do'kon egasi tomonidan qo'shilgan mablag'" maxLength={400} />
        </label>
        {error && <div className="form-error">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Bekor qilish</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saqlanmoqda...' : "Qo'shish"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function PaymentsPage() {
  const { data, toast, confirm, deleteManualPayment } = useApp();
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [directionFilter, setDirectionFilter] = useState<'all' | 'in' | 'out'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'cash' | 'card'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'sale' | 'expense' | 'manual'>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const now = new Date();
  const todayKey = localDateKey(now);
  const range = useMemo(() => getPeriodRange(period, now), [period, now.getDate(), now.getMonth(), now.getFullYear()]);

  const payments = useMemo(
    () => data.payments.filter((p) => !p.deletedAt).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    [data.payments]
  );
  const periodPayments = useMemo(() => payments.filter((p) => inPeriod(p.createdAt, range)), [payments, range]);
  const totalIn = periodPayments.filter((p) => p.direction === 'in').reduce((s, p) => s + p.amount, 0);
  const totalOut = periodPayments.filter((p) => p.direction === 'out').reduce((s, p) => s + p.amount, 0);
  const todayIn = payments.filter((p) => p.direction === 'in' && localDateKey(p.createdAt) === todayKey).reduce((s, p) => s + p.amount, 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodPayments.filter((p) => {
      if (directionFilter !== 'all' && p.direction !== directionFilter) return false;
      if (methodFilter !== 'all' && p.method !== methodFilter) return false;
      if (typeFilter !== 'all' && p.type !== typeFilter) return false;
      if (!q) return true;
      return (
        p.note.toLowerCase().includes(q) ||
        (p.reference ?? '').toLowerCase().includes(q) ||
        (TYPE_LABELS[p.type] ?? '').toLowerCase().includes(q)
      );
    });
  }, [periodPayments, directionFilter, methodFilter, typeFilter, search]);

  const filteredIn = filtered.filter((p) => p.direction === 'in').reduce((s, p) => s + p.amount, 0);
  const filteredOut = filtered.filter((p) => p.direction === 'out').reduce((s, p) => s + p.amount, 0);

  const handleDelete = async (p: Payment) => {
    const ok = await confirm({
      title: "Qo'lda to'lovni o'chirish",
      message: `"${p.note}" (${formatMoney(p.amount)}) yozuvi o'chiriladi.`,
      confirmText: "O'chirish",
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteManualPayment(p);
      toast("To'lov yozuvi o'chirildi.", 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : "To'lovni o'chirib bo'lmadi.", 'error');
    }
  };

  return (
    <div className="page-stack">
      <PageHeader
        title="To'lovlar"
        subtitle="Barcha pul tushumlari va chiqimlari yagona daftarda"
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
            <Plus size={18} /> Qo'lda to'lov
          </button>
        }
      />

      <div className="stats-grid">
        <StatCard label={`Kirim (${range.label.toLowerCase()})`} value={formatMoney(totalIn)} hint="Savdo + qo'lda kirimlar" icon={<ArrowDownRight size={22} />} tone="green" />
        <StatCard label={`Chiqim (${range.label.toLowerCase()})`} value={formatMoney(totalOut)} hint="Xarajatlar + qo'lda chiqimlar" icon={<ArrowUpRight size={22} />} tone="red" />
        <StatCard label="Sof pul oqimi" value={formatMoney(totalIn - totalOut)} hint="Kirim minus chiqim" icon={<ArrowLeftRight size={22} />} tone={totalIn - totalOut >= 0 ? 'blue' : 'amber'} />
        <StatCard label="Bugungi kirim" value={formatMoney(todayIn)} hint="Bugun tushgan barcha pullar" icon={<Wallet size={22} />} tone="violet" />
      </div>

      <div className="card filter-card">
        <div className="search-box">
          <Search size={18} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Izoh yoki hujjat raqami bo'yicha qidirish..." aria-label="To'lovlarni qidirish" />
          {search && (
            <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="Tozalash"><X size={16} /></button>
          )}
        </div>
        <select className="input filter-select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)} aria-label="Tur bo'yicha">
          <option value="all">Barcha turlar</option>
          <option value="sale">Savdo</option>
          <option value="expense">Xarajat</option>
          <option value="manual">Qo'lda</option>
        </select>
        <select className="input filter-select" value={directionFilter} onChange={(e) => setDirectionFilter(e.target.value as typeof directionFilter)} aria-label="Yo'nalish bo'yicha">
          <option value="all">Kirim va chiqim</option>
          <option value="in">Faqat kirim</option>
          <option value="out">Faqat chiqim</option>
        </select>
        <select className="input filter-select" value={methodFilter} onChange={(e) => setMethodFilter(e.target.value as typeof methodFilter)} aria-label="Usul bo'yicha">
          <option value="all">Barcha usullar</option>
          <option value="cash">Naqd</option>
          <option value="card">Karta</option>
        </select>
        <select className="input filter-select" value={period} onChange={(e) => setPeriod(e.target.value as PeriodKey)} aria-label="Davr">
          <option value="today">Bugun</option>
          <option value="week">Bu hafta</option>
          <option value="month">Bu oy</option>
          <option value="all">Barchasi</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Wallet size={30} />}
            title={payments.length === 0 ? "Hali to'lovlar yo'q" : "Bu filtrlar bo'yicha to'lov topilmadi"}
            text={payments.length === 0 ? "Savdo yakunlaganingizda yoki xarajat qo'shganingizda to'lovlar shu yerda avtomatik paydo bo'ladi." : "Davr yoki filtrlarni o'zgartirib ko'ring."}
          />
        </div>
      ) : (
        <div className="card table-card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Sana</th>
                  <th>Turi</th>
                  <th>Yo'nalish</th>
                  <th>Usul</th>
                  <th>Izoh / manba</th>
                  <th className="text-right">Summa</th>
                  <th className="text-right">Amal</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id}>
                    <td className="nowrap">{formatDateTime(p.createdAt)}</td>
                    <td><span className={`badge ${TYPE_CLASSES[p.type] ?? 'badge-slate'}`}>{TYPE_LABELS[p.type] ?? p.type}</span></td>
                    <td>
                      <span className={cx('direction-pill', p.direction === 'in' ? 'in' : 'out')}>
                        {p.direction === 'in' ? <ArrowDownRight size={14} /> : <ArrowUpRight size={14} />}
                        {p.direction === 'in' ? 'Kirim' : 'Chiqim'}
                      </span>
                    </td>
                    <td>{p.method === 'cash' ? 'Naqd' : 'Karta'}</td>
                    <td>
                      <div className="cell-main">{p.note || '—'}</div>
                      {p.reference && !(p.type === 'expense' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.reference)) && (
                        <div className="cell-sub mono">{p.reference}</div>
                      )}
                    </td>
                    <td className={cx('text-right strong nowrap', p.direction === 'in' ? 'amount-in' : 'amount-out')}>
                      {p.direction === 'in' ? '+' : '−'}{formatMoney(p.amount)}
                    </td>
                    <td className="text-right">
                      {p.type === 'manual' ? (
                        <button type="button" className="btn btn-sm btn-icon-danger" onClick={() => void handleDelete(p)} aria-label="O'chirish" title="O'chirish">
                          <Trash2 size={15} />
                        </button>
                      ) : (
                        <span className="cell-sub">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-foot-total">
            <span>Natijalar ({filtered.length} ta):</span>
            <div>
              <span className="amount-in">+{formatMoney(filteredIn)}</span>
              <span className="amount-out">−{formatMoney(filteredOut)}</span>
              <strong>Sof: {formatMoney(filteredIn - filteredOut)}</strong>
            </div>
          </div>
        </div>
      )}

      {modalOpen && <ManualPaymentModal onClose={() => setModalOpen(false)} />}
    </div>
  );
}
