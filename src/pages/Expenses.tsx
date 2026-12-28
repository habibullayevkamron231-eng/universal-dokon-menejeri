import { useMemo, useState } from 'react';
import { Banknote, CalendarDays, CreditCard, Pencil, Plus, ReceiptText, Search, Trash2, TrendingDown, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Expense, Payment } from '../types';
import {
  cx,
  formatDateShort,
  formatMoney,
  getPeriodRange,
  inDateKeyPeriod,
  localDateKey,
  round2,
  uuid,
  type PeriodKey,
} from '../lib/utils';
import { Modal } from '../components/Modal';
import { EmptyState, PageHeader, StatCard } from '../components/UI';

const SUGGESTED_CATEGORIES = [
  'Ijara',
  'Kommunal xizmatlar',
  'Xodimlar maoshi',
  'Yetkazib berish',
  'Soliq va yig\'imlar',
  'Reklama',
  "Ta'mirlash",
  'Boshqa',
];

function ExpenseModal({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const { user, data, saveExpense, toast } = useApp();
  const isEdit = Boolean(expense);
  const [category, setCategory] = useState(expense?.category ?? '');
  const [description, setDescription] = useState(expense?.description ?? '');
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
  const [method, setMethod] = useState<'cash' | 'card'>(expense?.method ?? 'cash');
  const [expenseDate, setExpenseDate] = useState(expense?.expenseDate ?? localDateKey(new Date()));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');
    const cat = category.trim();
    const desc = description.trim();
    const amt = round2(Number(amount.replace(',', '.')));
    if (!cat) return setError('Xarajat turini kiriting yoki ro\'yxatdan tanlang.');
    if (!desc) return setError('Xarajat izohini kiriting.');
    if (!Number.isFinite(amt) || amt <= 0) return setError("Summani kiriting (noldan katta bo'lishi kerak).");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) return setError("Xarajat sanasini tanlang.");

    const now = new Date().toISOString();
    const expenseId = expense?.id ?? uuid();
    const existingPayment = expense ? data.payments.find((p) => p.id === `exp-${expense.id}`) : undefined;
    const expenseRow: Expense = {
      id: expenseId,
      branchId: '',
      category: cat,
      description: desc,
      amount: amt,
      method,
      expenseDate,
      employeeId: user.id,
      employeeName: user.name,
      createdAt: expense?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    };
    const paymentRow: Payment = {
      id: `exp-${expenseId}`,
      branchId: '',
      saleId: null,
      type: 'expense',
      direction: 'out',
      method,
      amount: amt,
      reference: '',
      note: desc,
      employeeId: user.id,
      createdAt: existingPayment?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    };

    setSaving(true);
    try {
      await saveExpense(expenseRow, paymentRow);
      toast(isEdit ? "Xarajat ma'lumotlari yangilandi." : "Xarajat qo'shildi.", 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xarajatni saqlab bo'lmadi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? 'Xarajatni tahrirlash' : "Yangi xarajat qo'shish"}
      subtitle="Do'konning barcha xarajatlarini shu yerda qayd eting"
      onClose={onClose}
      size="md"
    >
      <form onSubmit={submit} className="form-stack">
        <div className="form-grid-2">
          <label className="field">
            <span>Xarajat turi *</span>
            <input
              className="input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Masalan: Ijara"
              list="expense-category-list"
              maxLength={80}
              autoFocus
            />
            <datalist id="expense-category-list">
              {SUGGESTED_CATEGORIES.map((c) => <option key={c} value={c} />)}
            </datalist>
          </label>
          <label className="field">
            <span>Sana *</span>
            <input className="input" type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} max={localDateKey(new Date())} />
          </label>
          <label className="field">
            <span>Summa (so'm) *</span>
            <input className="input" type="number" min="0" step="100" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" inputMode="decimal" />
          </label>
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
          <label className="field field-span-2">
            <span>Izoh *</span>
            <textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Masalan: Dekabr oyi uchun do'kon ijarasi" maxLength={400} />
          </label>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Bekor qilish</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saqlanmoqda...' : isEdit ? "O'zgarishlarni saqlash" : "Xarajatni qo'shish"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ExpensesPage() {
  const { data, toast, confirm, deleteExpense } = useApp();
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);

  const now = new Date();
  const todayKey = localDateKey(now);
  const monthKey = todayKey.slice(0, 7);

  const expenses = useMemo(
    () =>
      data.expenses
        .filter((e) => !e.deletedAt)
        .sort((a, b) => (a.expenseDate === b.expenseDate ? (a.createdAt < b.createdAt ? 1 : -1) : a.expenseDate < b.expenseDate ? 1 : -1)),
    [data.expenses]
  );

  const range = useMemo(() => getPeriodRange(period, now), [period, now.getDate(), now.getMonth(), now.getFullYear()]);
  const periodExpenses = useMemo(() => expenses.filter((e) => inDateKeyPeriod(e.expenseDate, range)), [expenses, range]);
  const periodTotal = periodExpenses.reduce((sum, e) => sum + e.amount, 0);
  const todayTotal = expenses.filter((e) => e.expenseDate === todayKey).reduce((sum, e) => sum + e.amount, 0);
  const monthTotal = expenses.filter((e) => e.expenseDate.startsWith(monthKey)).reduce((sum, e) => sum + e.amount, 0);

  const categories = useMemo(() => Array.from(new Set(expenses.map((e) => e.category))).sort((a, b) => a.localeCompare(b, 'uz')), [expenses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodExpenses.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return e.category.toLowerCase().includes(q) || e.description.toLowerCase().includes(q) || e.employeeName.toLowerCase().includes(q);
    });
  }, [periodExpenses, categoryFilter, search]);

  const filteredTotal = filtered.reduce((sum, e) => sum + e.amount, 0);

  const openNew = () => {
    setEditing(null);
    setModalOpen(true);
  };
  const openEdit = (e: Expense) => {
    setEditing(e);
    setModalOpen(true);
  };

  const handleDelete = async (e: Expense) => {
    const ok = await confirm({
      title: "Xarajatni o'chirish",
      message: `"${e.description}" xarajati (${formatMoney(e.amount)}) o'chiriladi. Uning to'lovlar daftaridagi yozuvi ham bekor qilinadi.`,
      confirmText: "O'chirish",
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteExpense(e.id, `exp-${e.id}`);
      toast("Xarajat o'chirildi.", 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : "Xarajatni o'chirib bo'lmadi.", 'error');
    }
  };

  return (
    <div className="page-stack">
      <PageHeader
        title="Xarajatlar"
        subtitle="Ijara, maosh, kommunal va boshqa xarajatlarni qayd eting"
        actions={
          <button type="button" className="btn btn-primary" onClick={openNew}>
            <Plus size={18} /> Yangi xarajat
          </button>
        }
      />

      <div className="stats-grid">
        <StatCard label={`Xarajat (${range.label.toLowerCase()})`} value={formatMoney(periodTotal)} hint={`${periodExpenses.length} ta yozuv`} icon={<TrendingDown size={22} />} tone="red" />
        <StatCard label="Bugungi xarajat" value={formatMoney(todayTotal)} hint="Bugungi sana bo'yicha" icon={<CalendarDays size={22} />} tone="amber" />
        <StatCard label="Bu oy jami" value={formatMoney(monthTotal)} hint="Joriy oy xarajatlari" icon={<ReceiptText size={22} />} tone="violet" />
        <StatCard label="Tanlangan natijalar" value={formatMoney(filteredTotal)} hint={`${filtered.length} ta xarajat`} icon={<Search size={22} />} tone="blue" />
      </div>

      <div className="card filter-card">
        <div className="search-box">
          <Search size={18} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Toifa, izoh yoki xodim bo'yicha qidirish..." aria-label="Xarajatlarni qidirish" />
          {search && (
            <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="Tozalash"><X size={16} /></button>
          )}
        </div>
        <select className="input filter-select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Toifa bo'yicha filtrlash">
          <option value="all">Barcha toifalar</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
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
            icon={<ReceiptText size={30} />}
            title={expenses.length === 0 ? "Hali xarajat qo'shilmagan" : "Bu filtrlar bo'yicha xarajat yo'q"}
            text={expenses.length === 0 ? "Do'kon ijarasi, xodimlar maoshi, kommunal to'lovlar va boshqa xarajatlarni kiritsangiz, sof foyda to'g'ri hisoblanadi." : "Davr, toifa yoki qidiruvni o'zgartirib ko'ring."}
            action={expenses.length === 0 ? <button type="button" className="btn btn-primary" onClick={openNew}><Plus size={18} /> Birinchi xarajatni qo'shish</button> : undefined}
          />
        </div>
      ) : (
        <div className="card table-card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Sana</th>
                  <th>Toifa</th>
                  <th>Izoh</th>
                  <th>To'lov</th>
                  <th>Xodim</th>
                  <th className="text-right">Summa</th>
                  <th className="text-right">Amallar</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <tr key={e.id}>
                    <td className="nowrap">{formatDateShort(`${e.expenseDate}T12:00:00`)}</td>
                    <td><span className="badge badge-slate">{e.category}</span></td>
                    <td className="cell-note">{e.description}</td>
                    <td>
                      <span className={`badge ${e.method === 'cash' ? 'badge-green' : 'badge-blue'}`}>
                        {e.method === 'cash' ? <><Banknote size={13} /> Naqd</> : <><CreditCard size={13} /> Karta</>}
                      </span>
                    </td>
                    <td>{e.employeeName}</td>
                    <td className="text-right strong nowrap">{formatMoney(e.amount)}</td>
                    <td className="text-right">
                      <div className="row-actions">
                        <button type="button" className="btn btn-sm btn-icon-soft" onClick={() => openEdit(e)} aria-label="Tahrirlash" title="Tahrirlash"><Pencil size={15} /></button>
                        <button type="button" className="btn btn-sm btn-icon-danger" onClick={() => void handleDelete(e)} aria-label="O'chirish" title="O'chirish"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-foot-total"><span>Jami ({filtered.length} ta):</span><strong>{formatMoney(filteredTotal)}</strong></div>
        </div>
      )}

      {modalOpen && <ExpenseModal expense={editing} onClose={() => setModalOpen(false)} />}
    </div>
  );
}
