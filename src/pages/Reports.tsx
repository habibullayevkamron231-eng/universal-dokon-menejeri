import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  CircleDollarSign,
  Download,
  GitBranch,
  Package,
  ReceiptText,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Sale } from '../types';
import {
  addDays,
  cx,
  formatDateShort,
  formatMoney,
  formatMoneyShort,
  formatQty,
  formatTime,
  downloadBlob,
  getPeriodRange,
  inDateKeyPeriod,
  inPeriod,
  localDateKey,
  pad2,
  round2,
  shopMonthKey,
  shopParts,
  startOfDay,
  startOfMonth,
  type PeriodKey,
} from '../lib/utils';
import { netItemAmounts, summarizeSales, type SalesSummary } from '../lib/reporting';
import { EmptyState, PageHeader, PaymentMethodBadge, SectionTitle, StatCard } from '../components/UI';
import { ReceiptModal } from '../components/ReceiptModal';

const MONTH_SHORT = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];

const PERIOD_OPTIONS: Array<{ key: PeriodKey; label: string }> = [
  { key: 'today', label: 'Bugun' },
  { key: 'week', label: 'Bu hafta' },
  { key: 'month', label: 'Bu oy' },
  { key: '30d', label: 'Oxirgi 30 kun' },
  { key: 'all', label: 'Barchasi' },
  { key: 'custom', label: 'Boshqa davr' },
];

interface Bucket {
  key: string;
  label: string;
  value: number;
  sub?: string;
}

function RevenueChart({ buckets, totalForChart }: { buckets: Bucket[]; totalForChart: number }) {
  const max = Math.max(...buckets.map((b) => b.value), 1);
  const hasData = totalForChart > 0;
  if (buckets.length === 0) {
    return <div className="chart-empty-box">Bu davrda savdo ma'lumotlari yo'q. Savdo yakunlangach, grafik shu yerda paydo bo'ladi.</div>;
  }
  const dense = buckets.length > 14;
  return (
    <div className="bar-chart-wrap reports-chart">
      <div className="bar-chart" role="img" aria-label="Savdo dinamikasi">
        {buckets.map((b, i) => {
          const height = b.value > 0 ? Math.max(8, Math.round((b.value / max) * 100)) : 2;
          const showLabel = !dense || i === 0 || i === buckets.length - 1 || i % Math.ceil(buckets.length / 8) === 0;
          return (
            <div className="bar-col" key={b.key} title={`${b.sub ?? b.label}: ${formatMoney(b.value)}`}>
              {!dense && <span className="bar-value">{b.value > 0 ? formatMoneyShort(b.value) : ''}</span>}
              <div className="bar-track">
                <div className={cx('bar-fill', i === buckets.length - 1 && 'today')} style={{ height: `${height}%` }} />
              </div>
              <span className={cx('bar-label', i === buckets.length - 1 && 'today', !showLabel && 'bar-label-hidden')}>
                {b.label}
              </span>
            </div>
          );
        })}
      </div>
      {!hasData && <div className="chart-empty-note">Tanlangan davrda savdo bo'lmagan.</div>}
    </div>
  );
}

export function ReportsPage() {
  const now = new Date();
  const todayKey = localDateKey(now);
  const { data, currentBranchId } = useApp();
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [customFrom, setCustomFrom] = useState(localDateKey(startOfMonth(now)));
  const [customTo, setCustomTo] = useState(todayKey);
  const [branchFilter, setBranchFilter] = useState<string>(currentBranchId || 'all');
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const branches = useMemo(() => data.branches.filter((b) => !b.deletedAt), [data.branches]);
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? '—';

  const range = useMemo(
    () => getPeriodRange(period, now, customFrom, customTo),
    [period, customFrom, customTo, todayKey]
  );

  const allSales = useMemo(
    () => data.sales.filter((s) => !s.deletedAt && (branchFilter === 'all' || s.branchId === branchFilter)),
    [data.sales, branchFilter]
  );
  const allExpenses = useMemo(
    () => data.expenses.filter((e) => !e.deletedAt && (branchFilter === 'all' || e.branchId === branchFilter)),
    [data.expenses, branchFilter]
  );

  const periodSales = useMemo(
    () => allSales.filter((s) => inPeriod(s.createdAt, range)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    [allSales, range]
  );
  const periodExpenses = useMemo(
    () => allExpenses.filter((e) => inDateKeyPeriod(e.expenseDate, range)),
    [allExpenses, range]
  );
  const summary = useMemo(() => summarizeSales(periodSales, data.saleItems), [periodSales, data.saleItems]);
  const expensesTotal = round2(periodExpenses.reduce((s, e) => s + e.amount, 0));
  const netProfit = round2(summary.grossProfit - expensesTotal);
  const periodIds = useMemo(() => new Set(periodSales.map((s) => s.id)), [periodSales]);

  // Bugun / hafta / oy qisqacha ko'rsatkichlari.
  const quickSummaries = useMemo(() => {
    const make = (preset: PeriodKey) => {
      const r = getPeriodRange(preset, now);
      const sales = allSales.filter((s) => inPeriod(s.createdAt, r));
      const sum = summarizeSales(sales, data.saleItems);
      const exp = allExpenses.filter((e) => inDateKeyPeriod(e.expenseDate, r)).reduce((s, e) => s + e.amount, 0);
      return { revenue: sum.revenue, expenses: exp, net: round2(sum.grossProfit - exp), count: sum.count };
    };
    return [
      { label: 'Bugun', ...make('today') },
      { label: 'Bu hafta', ...make('week') },
      { label: 'Bu oy', ...make('month') },
    ];
  }, [allSales, allExpenses, data.saleItems, todayKey]);

  // Grafik uchun kunlik yoki oylik bo'laklar (do'kon vaqti, Toshkent bo'yicha).
  const buckets = useMemo<Bucket[]>(() => {
    const end = startOfDay(range.to);
    const start = startOfDay(range.from);
    const days = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
    if (days <= 31) {
      const out: Bucket[] = [];
      for (let i = 0; i < days; i++) {
        const d = addDays(start, i);
        const key = localDateKey(d);
        const p = shopParts(d);
        const value = allSales.filter((s) => localDateKey(s.createdAt) === key).reduce((sum, s) => sum + s.total, 0);
        out.push({ key, label: days > 14 ? String(p.d) : `${pad2(p.d)}.${pad2(p.m)}`, sub: formatDateShort(d), value: round2(value) });
      }
      return out;
    }
    // Oylik ko'rinish (uzoq davr yoki "Barchasi").
    const endMonth = shopMonthKey(range.to);
    const [endY, endM] = endMonth.split('-').map(Number);
    let firstY: number;
    let firstM: number;
    if (period === 'all') {
      if (allSales.length === 0) return [];
      const earliest = allSales.reduce((min, s) => (s.createdAt < min ? s.createdAt : min), allSales[0].createdAt);
      const ep = shopParts(earliest);
      firstY = ep.y;
      firstM = ep.m;
    } else {
      const sp = shopParts(range.from);
      firstY = sp.y;
      firstM = sp.m;
    }
    const monthsBetween = (endY - firstY) * 12 + (endM - firstM) + 1;
    if (monthsBetween > 24) {
      firstY = endY;
      firstM = endM - 23;
      while (firstM <= 0) {
        firstM += 12;
        firstY -= 1;
      }
    }
    const out: Bucket[] = [];
    let y = firstY;
    let m = firstM;
    while (y < endY || (y === endY && m <= endM)) {
      const key = `${y}-${pad2(m)}`;
      const value = allSales
        .filter((s) => shopMonthKey(s.createdAt) === key)
        .reduce((sum, s) => sum + s.total, 0);
      out.push({ key, label: `${MONTH_SHORT[m - 1]}${y !== endY ? ` ${String(y).slice(2)}` : ''}`, sub: `${MONTH_SHORT[m - 1]} ${y}`, value: round2(value) });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    return out;
  }, [range, allSales, period]);

  // Chegirma mahsulotlarga taqsimlanadi: tushum va foyda sof (chegirmadan keyingi) summadan hisoblanadi.
  const netItemMap = useMemo(() => netItemAmounts(periodSales, data.saleItems), [periodSales, data.saleItems]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { productId: string; name: string; qty: number; revenue: number; cost: number }>();
    for (const it of data.saleItems) {
      if (!periodIds.has(it.saleId)) continue;
      const cur = map.get(it.productId) ?? { productId: it.productId, name: it.productName, qty: 0, revenue: 0, cost: 0 };
      cur.qty += it.quantity;
      cur.revenue += netItemMap.get(it.id) ?? it.lineTotal;
      cur.cost += it.unitCost * it.quantity;
      cur.name = it.productName;
      map.set(it.productId, cur);
    }
    return [...map.values()]
      .map((p) => ({ ...p, profit: round2(p.revenue - p.cost), revenue: round2(p.revenue), cost: round2(p.cost) }))
      .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
      .slice(0, 8);
  }, [data.saleItems, periodIds, netItemMap]);

  const paymentBreakdown = useMemo(() => {
    const totals: Record<string, number> = { cash: 0, card: 0, mixed: 0 };
    for (const s of periodSales) totals[s.paymentMethod] = (totals[s.paymentMethod] ?? 0) + s.total;
    const total = totals.cash + totals.card + totals.mixed;
    return [
      { key: 'cash', label: 'Naqd', value: round2(totals.cash), percent: total > 0 ? (totals.cash / total) * 100 : 0 },
      { key: 'card', label: 'Karta', value: round2(totals.card), percent: total > 0 ? (totals.card / total) * 100 : 0 },
      { key: 'mixed', label: 'Aralash', value: round2(totals.mixed), percent: total > 0 ? (totals.mixed / total) * 100 : 0 },
    ];
  }, [periodSales]);

  const expenseBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of periodExpenses) map.set(e.category, (map.get(e.category) ?? 0) + e.amount);
    return [...map.entries()]
      .map(([category, value]) => ({ category, value: round2(value), percent: expensesTotal > 0 ? (value / expensesTotal) * 100 : 0 }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [periodExpenses, expensesTotal]);

  const chartTotal = buckets.reduce((s, b) => s + b.value, 0);
  const profitMargin = summary.revenue > 0 ? round2((netProfit / summary.revenue) * 100) : 0;

  const exportCsv = () => {
    const header = ['Sana', 'Chek', 'Kassir', 'Xaridor', 'Filial', 'To\'lov', 'Chegirma', 'Summa'];
    const esc = (v: string | number) => {
      const s = String(v ?? '').replace(/"/g, '""');
      return /[",;\n]/.test(s) ? `"${s}"` : s;
    };
    const rows = periodSales.map((s) => [
      formatDateShort(s.createdAt),
      s.receiptNo,
      s.cashierName,
      s.customerName || 'Xaridor',
      branchName(s.branchId),
      s.paymentMethod,
      s.discountAmount,
      s.total,
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(';')).join('\n');
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `hisobot-${range.fromKey}_${range.toKey}.csv`);
  };

  return (
    <div className="page-stack">
      <PageHeader
        title="Hisobotlar"
        subtitle="Savdo, tannarx, xarajat va sof foyda avtomatik hisoblanadi"
        actions={
          <button type="button" className="btn btn-outline" onClick={exportCsv} disabled={periodSales.length === 0}>
            <Download size={17} /> CSV yuklab olish
          </button>
        }
      />

      <div className="card report-toolbar">
        <div className="report-branch-filter">
          <GitBranch size={16} />
          <select className="input filter-select" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} aria-label="Filial">
            <option value="all">Barcha filiallar</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
        <div className="period-pills">
          {PERIOD_OPTIONS.map((o) => (
            <button key={o.key} type="button" className={cx('chip', period === o.key && 'active')} onClick={() => setPeriod(o.key)}>
              {o.label}
            </button>
          ))}
        </div>
        {period === 'custom' && (
          <div className="custom-range">
            <label className="field field-inline">
              <span>Dan</span>
              <input className="input" type="date" value={customFrom} max={customTo || undefined} onChange={(e) => setCustomFrom(e.target.value)} />
            </label>
            <label className="field field-inline">
              <span>Gacha</span>
              <input className="input" type="date" value={customTo} min={customFrom || undefined} max={todayKey} onChange={(e) => setCustomTo(e.target.value)} />
            </label>
          </div>
        )}
        <div className="report-range-label">
          <span>Tanlangan davr:</span>
          <strong>{formatDateShort(range.from)} — {formatDateShort(range.to)}</strong>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard label="Jami tushum" value={formatMoney(summary.revenue)} hint={`${summary.count} ta savdo`} icon={<CircleDollarSign size={22} />} tone="blue" />
        <StatCard label="Mahsulot tannarxi" value={formatMoney(summary.cost)} hint="Sotilgan mahsulotlarning kelish narxi" icon={<Package size={22} />} tone="slate" />
        <StatCard label="Xarajatlar" value={formatMoney(expensesTotal)} hint={`${periodExpenses.length} ta xarajat yozuvi`} icon={<TrendingDown size={22} />} tone="red" />
        <StatCard label="Sof foyda" value={formatMoney(netProfit)} hint="Yalpi foyda minus xarajatlar" icon={<TrendingUp size={22} />} tone={netProfit >= 0 ? 'green' : 'red'} />
      </div>

      <div className="stats-grid stats-grid-sm">
        <StatCard label="Yalpi foyda" value={formatMoney(summary.grossProfit)} hint="Tushum minus tannarx" icon={<Wallet size={22} />} tone="green" />
        <StatCard label="O'rtacha chek" value={formatMoney(summary.averageCheck)} hint="Jami tushum / savdolar soni" icon={<ReceiptText size={22} />} tone="violet" />
        <StatCard label="Jami chegirma" value={formatMoney(summary.discount)} hint={`${formatQty(summary.itemsSold)} ta mahsulot sotilgan`} icon={<ArrowLeftRight size={22} />} tone="amber" />
        <StatCard label="Savdolar soni" value={`${summary.count} ta`} hint="Tanlangan davrda" icon={<ShoppingBag size={22} />} tone="blue" />
      </div>

      <div className="card pl-card">
        <SectionTitle
          title="Foyda va zarar tahlili"
          hint={`${formatDateShort(range.from)} — ${formatDateShort(range.to)}${branchFilter !== 'all' ? ` · ${branchName(branchFilter)}` : ''}`}
        />
        <div className="pl-grid">
          <div className="pl-row"><span>Tushum</span><strong>{formatMoney(summary.revenue)}</strong></div>
          <div className="pl-row minus"><span>Mahsulot tannarxi</span><strong>− {formatMoney(summary.cost)}</strong></div>
          <div className="pl-row total"><span>Yalpi foyda</span><strong>{formatMoney(summary.grossProfit)}</strong></div>
          <div className="pl-row minus"><span>Xarajatlar</span><strong>− {formatMoney(expensesTotal)}</strong></div>
          <div className={cx('pl-row final', netProfit >= 0 ? 'positive' : 'negative')}>
            <span>Sof foyda</span><strong>{formatMoney(netProfit)}</strong>
          </div>
          <div className="pl-row"><span>Foyda marjasi</span><strong>{profitMargin}%</strong></div>
        </div>
        <div className="pl-bar" aria-hidden="true">
          <div className="pl-bar-fill" style={{ width: `${Math.max(0, Math.min(100, summary.revenue > 0 ? (Math.max(0, netProfit) / summary.revenue) * 100 : 0))}%` }} />
        </div>
        <p className="pl-note">Sof foyda = tushum − tannarx − xarajatlar. Foyda marjasi sof foydaning tushumdagi ulushi.</p>
      </div>

      <div className="period-summary-grid">
        {quickSummaries.map((q) => (
          <div key={q.label} className="card period-summary-card">
            <div className="period-summary-head">
              <h3>{q.label}</h3>
              <span>{q.count} ta savdo</span>
            </div>
            <div className="period-summary-main">
              <span>Tushum</span>
              <strong>{formatMoney(q.revenue)}</strong>
            </div>
            <div className="period-summary-rows">
              <div><span>Xarajat</span><strong>{formatMoney(q.expenses)}</strong></div>
              <div><span>Sof foyda</span><strong className={q.net >= 0 ? 'amount-in' : 'amount-out'}>{formatMoney(q.net)}</strong></div>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <SectionTitle
          title="Savdo dinamikasi"
          hint={period === 'all' || buckets.length > 31 ? "Oylik tushum (so'nggi 24 oy)" : "Kunlik tushum"}
        />
        <RevenueChart buckets={buckets} totalForChart={chartTotal} />
      </div>

      <div className="reports-grid">
        <div className="card">
          <SectionTitle title="Eng ko'p sotilgan mahsulotlar" hint="Sotilgan miqdor bo'yicha saralangan" />
          {topProducts.length === 0 ? (
            <div className="mini-empty">Tanlangan davrda sotilgan mahsulot yo'q.</div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Mahsulot</th>
                    <th className="text-right">Sotilgan</th>
                    <th className="text-right">Tushum</th>
                    <th className="text-right">Foyda</th>
                  </tr>
                </thead>
                <tbody>
                  {topProducts.map((p, idx) => (
                    <tr key={p.productId}>
                      <td><span className={`rank rank-${idx + 1}`}>{idx + 1}</span></td>
                      <td><div className="cell-main">{p.name}</div></td>
                      <td className="text-right strong">{formatQty(p.qty)}</td>
                      <td className="text-right">{formatMoney(p.revenue)}</td>
                      <td className={cx('text-right strong', p.profit >= 0 ? 'amount-in' : 'amount-out')}>{formatMoney(p.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="reports-side">
          <div className="card">
            <SectionTitle title="To'lov usullari" hint="Savdo summasi bo'yicha taqsimot" />
            {summary.revenue === 0 ? (
              <div className="mini-empty">Ma'lumot yo'q.</div>
            ) : (
              <div className="breakdown-list">
                {paymentBreakdown.map((p) => (
                  <div key={p.key} className="breakdown-item">
                    <div className="breakdown-head">
                      <span><PaymentMethodBadge method={p.key} /></span>
                      <strong>{formatMoney(p.value)}</strong>
                    </div>
                    <div className="progress"><div className={`progress-fill method-${p.key}`} style={{ width: `${p.percent}%` }} /></div>
                    <span className="breakdown-percent">{formatQty(Math.round(p.percent))}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="card">
            <SectionTitle title="Xarajatlar tarkibi" hint="Toifalar bo'yicha" />
            {expenseBreakdown.length === 0 ? (
              <div className="mini-empty">Tanlangan davrda xarajat yo'q.</div>
            ) : (
              <div className="breakdown-list">
                {expenseBreakdown.map((e, i) => (
                  <div key={e.category} className="breakdown-item">
                    <div className="breakdown-head">
                      <span className="breakdown-label">{e.category}</span>
                      <strong>{formatMoney(e.value)}</strong>
                    </div>
                    <div className="progress"><div className={`progress-fill expense-${i % 3}`} style={{ width: `${e.percent}%` }} /></div>
                    <span className="breakdown-percent">{formatQty(Math.round(e.percent))}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <SectionTitle title="Davr savdolari" hint={`${periodSales.length} ta savdo · ${formatDateShort(range.from)} — ${formatDateShort(range.to)}`} />
        {periodSales.length === 0 ? (
          <EmptyState icon={<BarChart3 size={30} />} title="Bu davrda savdo bo'lmagan" text="Boshqa davrni tanlang yoki savdo kassasida yangi savdo yakunlang." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Sana</th>
                  <th>Chek</th>
                  <th>Kassir</th>
                  <th>Xaridor</th>
                  <th>Filial</th>
                  <th>To'lov</th>
                  <th className="text-right">Chegirma</th>
                  <th className="text-right">Summa</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {periodSales.slice(0, 15).map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="cell-main">{formatDateShort(s.createdAt)}</div>
                      <div className="cell-sub">{formatTime(s.createdAt)}</div>
                    </td>
                    <td className="mono">{s.receiptNo}</td>
                    <td>{s.cashierName}</td>
                    <td>{s.customerName || 'Xaridor'}</td>
                    <td>{branchName(s.branchId)}</td>
                    <td><PaymentMethodBadge method={s.paymentMethod} /></td>
                    <td className="text-right">{s.discountAmount > 0 ? `-${formatMoney(s.discountAmount)}` : '—'}</td>
                    <td className="text-right strong">{formatMoney(s.total)}</td>
                    <td className="text-right">
                      <button type="button" className="btn btn-sm btn-outline" onClick={() => setReceiptSale(s)}>Chek</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {periodSales.length > 15 && <div className="card-foot-note">Eng yangi 15 ta savdo ko'rsatildi. Jami {periodSales.length} ta savdo.</div>}
      </div>

      {receiptSale && <ReceiptModal sale={receiptSale} onClose={() => setReceiptSale(null)} />}
    </div>
  );
}
