import { useMemo, useState } from 'react';
import { CircleDollarSign, History, ReceiptText, Search, ShoppingBag, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Sale } from '../types';
import {
  formatDateShort,
  formatMoney,
  formatQty,
  formatTime,
  getPeriodRange,
  inPeriod,
  localDateKey,
  type PeriodKey,
} from '../lib/utils';
import { EmptyState, PageHeader, PaymentMethodBadge, StatCard } from '../components/UI';
import { ReceiptModal } from '../components/ReceiptModal';

export function MySalesPage() {
  const { user, data } = useApp();
  const [period, setPeriod] = useState<PeriodKey>('all');
  const [search, setSearch] = useState('');
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const now = new Date();
  const todayKey = localDateKey(now);

  const mySales = useMemo(
    () =>
      data.sales
        .filter((s) => !s.deletedAt && s.cashierId === user?.id)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    [data.sales, user?.id]
  );

  const range = useMemo(() => getPeriodRange(period, now), [period, now.getDate(), now.getMonth(), now.getFullYear()]);
  const todaySales = mySales.filter((s) => localDateKey(s.createdAt) === todayKey);
  const todayTotal = todaySales.reduce((sum, s) => sum + s.total, 0);
  const allTotal = mySales.reduce((sum, s) => sum + s.total, 0);
  const allDiscount = mySales.reduce((sum, s) => sum + s.discountAmount, 0);
  const averageCheck = mySales.length > 0 ? allTotal / mySales.length : 0;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mySales.filter((s) => {
      if (period !== 'all' && !inPeriod(s.createdAt, range)) return false;
      if (!q) return true;
      return (
        s.receiptNo.toLowerCase().includes(q) ||
        (s.customerName ?? '').toLowerCase().includes(q) ||
        (s.note ?? '').toLowerCase().includes(q)
      );
    });
  }, [mySales, period, range, search]);

  return (
    <div className="page-stack">
      <PageHeader title="Mening savdolarim" subtitle="Siz yakunlagan barcha cheklar va ularning nusxasi" />

      <div className="stats-grid">
        <StatCard label="Bugungi savdolarim" value={formatMoney(todayTotal)} hint={`${todaySales.length} ta chek`} icon={<CircleDollarSign size={22} />} tone="blue" />
        <StatCard label="Jami savdolarim" value={`${mySales.length} ta`} hint={`Jami tushum: ${formatMoney(allTotal)}`} icon={<ShoppingBag size={22} />} tone="green" />
        <StatCard label="O'rtacha chek" value={formatMoney(averageCheck)} hint="Barcha savdolarim bo'yicha" icon={<ReceiptText size={22} />} tone="violet" />
        <StatCard label="Jami chegirmalar" value={formatMoney(allDiscount)} hint="Siz qo'llagan chegirmalar" icon={<History size={22} />} tone="amber" />
      </div>

      <div className="card filter-card">
        <div className="search-box">
          <Search size={18} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Chek raqami yoki xaridor bo'yicha qidirish..." aria-label="Savdolarni qidirish" />
          {search && (
            <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="Tozalash"><X size={16} /></button>
          )}
        </div>
        <select className="input filter-select" value={period} onChange={(e) => setPeriod(e.target.value as PeriodKey)} aria-label="Davr">
          <option value="all">Barcha davr</option>
          <option value="today">Bugun</option>
          <option value="week">Bu hafta</option>
          <option value="month">Bu oy</option>
        </select>
      </div>

      <div className="result-info"><span><strong>{filtered.length}</strong> ta savdo topildi</span></div>

      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<ReceiptText size={30} />}
            title={mySales.length === 0 ? "Hali savdolaringiz yo'q" : "Bu filtrlar bo'yicha savdo topilmadi"}
            text={mySales.length === 0 ? "Savdo kassasida birinchi savdoni yakunlang — chek shu ro'yxatda paydo bo'ladi." : "Davr yoki qidiruvni o'zgartirib ko'ring."}
          />
        </div>
      ) : (
        <div className="card table-card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Sana</th>
                  <th>Chek raqami</th>
                  <th>Xaridor</th>
                  <th className="text-right">Mahsulotlar</th>
                  <th>To'lov</th>
                  <th className="text-right">Chegirma</th>
                  <th className="text-right">Summa</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => {
                  const count = data.saleItems.filter((i) => i.saleId === s.id).length;
                  return (
                    <tr key={s.id}>
                      <td>
                        <div className="cell-main">{formatDateShort(s.createdAt)}</div>
                        <div className="cell-sub">{formatTime(s.createdAt)}</div>
                      </td>
                      <td className="mono">{s.receiptNo}</td>
                      <td>{s.customerName || 'Xaridor'}</td>
                      <td className="text-right">{count} xil</td>
                      <td><PaymentMethodBadge method={s.paymentMethod} /></td>
                      <td className="text-right">{s.discountAmount > 0 ? `-${formatMoney(s.discountAmount)} (${formatQty(s.discountPercent)}%)` : '—'}</td>
                      <td className="text-right strong">{formatMoney(s.total)}</td>
                      <td className="text-right">
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => setReceiptSale(s)}>
                          <ReceiptText size={15} /> Chek
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-foot-total">
            <span>Jami ({filtered.length} ta):</span>
            <strong>{formatMoney(filtered.reduce((sum, s) => sum + s.total, 0))}</strong>
          </div>
        </div>
      )}

      {receiptSale && <ReceiptModal sale={receiptSale} onClose={() => setReceiptSale(null)} />}
    </div>
  );
}
