import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Boxes,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  KeyRound,
  Package,
  PackagePlus,
  ReceiptText,
  ScanLine,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  Warehouse,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ApiError, api } from '../lib/auth';
import { getMeta, setMeta } from '../lib/localDb';
import type { Sale, SaleItem, StockMovement } from '../types';
import {
  addDays,
  endOfDay,
  formatDateShort,
  formatDateTime,
  formatLongDate,
  formatMoney,
  formatMoneyShort,
  formatQty,
  formatTime,
  inPeriod,
  localDateKey,
  shopParts,
  startOfDay,
  startOfMonth,
  weekdayShort,
} from '../lib/utils';
import { netItemAmounts, summarizeSales } from '../lib/reporting';
import { EmptyState, PageHeader, PaymentMethodBadge, ProductImage, SectionTitle, StatCard, StockBadge } from '../components/UI';
import { ReceiptModal } from '../components/ReceiptModal';

function SevenDayChart({ sales }: { sales: Sale[] }) {
  const days = useMemo(() => {
    const today = startOfDay(new Date());
    return Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  }, []);
  const totals = useMemo(
    () =>
      days.map((d) => {
        const key = localDateKey(d);
        return sales.filter((s) => localDateKey(s.createdAt) === key).reduce((sum, s) => sum + s.total, 0);
      }),
    [days, sales]
  );
  const max = Math.max(...totals, 1);
  const hasData = totals.some((t) => t > 0);

  return (
    <div className="bar-chart-wrap">
      <div className="bar-chart" role="img" aria-label="Oxirgi 7 kun savdo summasi">
        {days.map((d, i) => {
          const total = totals[i];
          const height = total > 0 ? Math.max(8, Math.round((total / max) * 100)) : 2;
          const isToday = i === days.length - 1;
          return (
            <div className="bar-col" key={localDateKey(d)} title={`${formatDateShort(d)}: ${formatMoney(total)}`}>
              <span className="bar-value">{total > 0 ? formatMoneyShort(total) : ''}</span>
              <div className="bar-track">
                <div className={`bar-fill ${isToday ? 'today' : ''}`} style={{ height: `${height}%` }} />
              </div>
              <span className={`bar-label ${isToday ? 'today' : ''}`}>
                {weekdayShort(d)}
                <small>{shopParts(d).d}</small>
              </span>
            </div>
          );
        })}
      </div>
      {!hasData && <div className="chart-empty-note">Hali savdo bo'lmagan. Birinchi savdodan so'ng grafik to'ladi.</div>}
    </div>
  );
}

function RecentSalesTable({
  sales,
  allItems,
  showCashier,
  onReceipt,
}: {
  sales: Sale[];
  allItems: SaleItem[];
  showCashier: boolean;
  onReceipt: (sale: Sale) => void;
}) {
  if (sales.length === 0) {
    return <EmptyState title="Hali savdolar yo'q" text="Birinchi savdo yakunlangach, u shu ro'yxatda paydo bo'ladi." icon={<ReceiptText size={28} />} />;
  }
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Sana</th>
            <th>Chek</th>
            <th>Xaridor</th>
            {showCashier && <th>Kassir</th>}
            <th>To'lov</th>
            <th className="text-right">Summa</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {sales.map((s) => {
            const count = allItems.filter((i) => i.saleId === s.id).length;
            return (
              <tr key={s.id}>
                <td>
                  <div className="cell-main">{formatDateShort(s.createdAt)}</div>
                  <div className="cell-sub">{formatTime(s.createdAt)}</div>
                </td>
                <td>
                  <div className="cell-main mono">{s.receiptNo}</div>
                  <div className="cell-sub">{count} ta mahsulot</div>
                </td>
                <td>{s.customerName || 'Xaridor'}</td>
                {showCashier && <td>{s.cashierName}</td>}
                <td><PaymentMethodBadge method={s.paymentMethod} /></td>
                <td className="text-right"><strong>{formatMoney(s.total)}</strong></td>
                <td className="text-right">
                  <button type="button" className="btn btn-sm btn-outline" onClick={() => onReceipt(s)}>
                    Chek
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function LowStockList({ products }: { products: Array<{ id: string; name: string; image: string; stockQty: number; minStock: number; unit: string; salePrice: number }> }) {
  if (products.length === 0) {
    return (
      <div className="all-good">
        <div className="all-good-icon"><Sparkles size={22} /></div>
        <div>
          <strong>Barcha mahsulotlar yetarli</strong>
          <span>Hozir kam qolgan mahsulot yo'q.</span>
        </div>
      </div>
    );
  }
  return (
    <ul className="low-stock-list">
      {products.map((p) => (
        <li key={p.id}>
          <ProductImage product={p} size={42} />
          <div className="low-stock-info">
            <strong>{p.name}</strong>
            <span>Minimal: {formatQty(p.minStock, p.unit)} · Narxi: {formatMoney(p.salePrice)}</span>
          </div>
          <StockBadge product={p} />
        </li>
      ))}
    </ul>
  );
}

function MovementList({ movements }: { movements: StockMovement[] }) {
  if (movements.length === 0) {
    return <EmptyState title="Hali ombor harakati yo'q" text="Kirim yoki chiqim qilingach, tarix shu yerda ko'rinadi." icon={<Warehouse size={28} />} />;
  }
  return (
    <ul className="movement-list">
      {movements.map((m) => (
        <li key={m.id}>
          <span className={`movement-icon movement-${m.type}`}>
            {m.type === 'in' ? <PackagePlus size={17} /> : m.type === 'sale' ? <ShoppingCart size={17} /> : <Boxes size={17} />}
          </span>
          <div className="low-stock-info">
            <strong>{m.productName}</strong>
            <span>{formatDateTime(m.createdAt)} · {m.employeeName}</span>
          </div>
          <span className={`qty-change ${m.quantity >= 0 ? 'plus' : 'minus'}`}>
            {m.quantity >= 0 ? '+' : ''}{formatQty(m.quantity)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function DashboardPage() {
  const { user, data, syncNow, reloadLocal, toast, setPasswordDialogOpen, online } = useApp();
  const navigate = useNavigate();
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(true);

  useEffect(() => {
    void getMeta<boolean>('onboardingDismissed', false).then((v) => setOnboardingDismissed(Boolean(v)));
  }, []);

  const now = new Date();
  const todayStr = localDateKey(now);
  const todayRange = useMemo(() => ({ from: startOfDay(now), to: endOfDay(now), fromKey: '', toKey: '', fromIso: '', toIso: '', label: 'Bugun' }), [todayStr]);

  const activeProducts = useMemo(() => data.products.filter((p) => !p.deletedAt), [data.products]);
  const sales = useMemo(() => data.sales.filter((s) => !s.deletedAt).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)), [data.sales]);
  const lowStock = useMemo(
    () => activeProducts.filter((p) => p.stockQty <= p.minStock).sort((a, b) => a.stockQty - b.stockQty),
    [activeProducts]
  );
  const mySales = useMemo(() => (user ? sales.filter((s) => s.cashierId === user.id) : []), [sales, user]);

  const todaySalesAll = sales.filter((s) => localDateKey(s.createdAt) === todayStr);
  const todaySalesMine = mySales.filter((s) => localDateKey(s.createdAt) === todayStr);
  const todayExpenses = data.expenses.filter((e) => !e.deletedAt && e.expenseDate === todayStr).reduce((sum, e) => sum + e.amount, 0);
  const sumAllToday = summarizeSales(todaySalesAll, data.saleItems);
  const todayNet = Math.round(sumAllToday.grossProfit - todayExpenses);
  const stockValue = activeProducts.reduce((sum, p) => sum + Math.max(0, p.stockQty) * p.costPrice, 0);
  const stockSaleValue = activeProducts.reduce((sum, p) => sum + Math.max(0, p.stockQty) * p.salePrice, 0);
  const outOfStock = activeProducts.filter((p) => p.stockQty <= 0).length;
  const activeCustomers = data.customers.filter((c) => !c.deletedAt).length;
  const activeEmployees = data.employees.filter((e) => !e.deletedAt && e.isActive).length;
  const monthRange = useMemo(() => {
    const from = startOfMonth(now);
    const to = endOfDay(now);
    return { from, to, fromKey: '', toKey: '', fromIso: '', toIso: '', label: 'Bu oy' };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayStr]);
  const monthSales = sales.filter((s) => inPeriod(s.createdAt, monthRange));
  const monthIds = useMemo(() => new Set(monthSales.map((s) => s.id)), [monthSales]);
  // Chegirma mahsulotlarga taqsimlanadi: tushum sof summadan hisoblanadi.
  const netItemMap = useMemo(() => netItemAmounts(monthSales, data.saleItems), [monthSales, data.saleItems]);
  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const it of data.saleItems) {
      if (!monthIds.has(it.saleId)) continue;
      const cur = map.get(it.productId) ?? { name: it.productName, qty: 0, revenue: 0 };
      cur.qty += it.quantity;
      cur.revenue += netItemMap.get(it.id) ?? it.lineTotal;
      cur.name = it.productName;
      map.set(it.productId, cur);
    }
    return [...map.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, 5);
  }, [data.saleItems, monthIds, netItemMap]);

  if (!user) return null;

  const todayMovements = data.stockMovements.filter((m) => !m.deletedAt && localDateKey(m.createdAt) === todayStr);
  const recentMovements = data.stockMovements
    .filter((m) => !m.deletedAt)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 6);

  const showOnboarding = user.role === 'admin' && activeProducts.length === 0 && sales.length === 0 && !onboardingDismissed;

  const loadDemo = async () => {
    setDemoLoading(true);
    try {
      await api('/api/admin/demo', { method: 'POST' });
      await syncNow(false);
      await reloadLocal();
      toast("Namuna kategoriyalar va mahsulotlar yuklandi.", 'success');
    } catch (err) {
      toast(err instanceof ApiError || err instanceof Error ? err.message : "Namuna ma'lumotlarni yuklab bo'lmadi.", 'error');
    } finally {
      setDemoLoading(false);
    }
  };

  const startEmpty = async () => {
    await setMeta('onboardingDismissed', true);
    setOnboardingDismissed(true);
    navigate('/products');
  };

  const passwordBanner = user.mustChangePassword ? (
    <div className="notice notice-warning password-banner">
      <KeyRound size={19} />
      <div>
        <strong>Boshlang'ich paroldan foydalanyapsiz.</strong>
        <span>Xavfsizlik uchun vaqtinchalik parolni o'zgartiring.</span>
      </div>
      <button type="button" className="btn btn-sm btn-dark" onClick={() => setPasswordDialogOpen(true)}>
        Parolni o'zgartirish
      </button>
    </div>
  ) : null;

  // ---------- ADMIN ----------
  if (user.role === 'admin') {
    return (
      <div className="page-stack">
        <PageHeader
          title={`Salom, ${user.name}!`}
          subtitle={formatLongDate(now)}
          actions={
            <Link to="/pos" className="btn btn-primary">
              <ShoppingCart size={18} /> Yangi savdo
            </Link>
          }
        />
        {passwordBanner}

        {showOnboarding && (
          <div className="onboarding-card">
            <div className="onboarding-icon"><Sparkles size={28} /></div>
            <div className="onboarding-text">
              <h3>Xush kelibsiz! Do'koningizni qanday boshlaymiz?</h3>
              <p>
                Baza hozircha bo'sh. Tizimni sinab ko'rish uchun tayyor o'zbekcha kategoriya va mahsulotlarni yuklashingiz
                yoki bo'sh bazadan o'zingiz mahsulot qo'shishni boshlashingiz mumkin.
              </p>
              {!online && <div className="form-hint">Namuna ma'lumotlarni yuklash uchun internet kerak.</div>}
            </div>
            <div className="onboarding-actions">
              <button type="button" className="btn btn-primary" onClick={() => void loadDemo()} disabled={demoLoading || !online}>
                <PackagePlus size={18} /> {demoLoading ? 'Yuklanmoqda...' : "Namuna ma'lumotlarni yuklash"}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => void startEmpty()}>
                Bo'sh bazadan boshlash
              </button>
            </div>
          </div>
        )}

        <div className="stats-grid">
          <StatCard label="Bugungi savdo" value={formatMoney(sumAllToday.revenue)} hint={`${sumAllToday.count} ta savdo · ${formatQty(sumAllToday.itemsSold)} ta mahsulot`} icon={<CircleDollarSign size={22} />} tone="blue" />
          <StatCard label="Bugungi sof foyda" value={formatMoney(todayNet)} hint={`Yalpi foyda: ${formatMoney(sumAllToday.grossProfit)} · Xarajat: ${formatMoney(todayExpenses)}`} icon={<TrendingUp size={22} />} tone={todayNet >= 0 ? 'green' : 'red'} />
          <StatCard label="O'rtacha chek" value={formatMoney(sumAllToday.averageCheck)} hint={`Bugungi chegirma: ${formatMoney(sumAllToday.discount)}`} icon={<ReceiptText size={22} />} tone="violet" />
          <StatCard label="Kam qolgan mahsulotlar" value={`${lowStock.length} ta`} hint={`${outOfStock} ta mahsulot tugagan`} icon={<AlertTriangle size={22} />} tone={lowStock.length > 0 ? 'amber' : 'green'} />
        </div>

        <div className="mini-stats">
          <div><Package size={18} /><span>Mahsulotlar</span><strong>{activeProducts.length} ta</strong></div>
          <div><Wallet size={18} /><span>Ombor qiymati (tannarx)</span><strong>{formatMoney(stockValue)}</strong></div>
          <div><Users size={18} /><span>Mijozlar</span><strong>{activeCustomers} ta</strong></div>
          <div><ClipboardList size={18} /><span>Faol xodimlar</span><strong>{activeEmployees} ta</strong></div>
        </div>

        <div className="dash-grid">
          <div className="dash-main">
            <div className="card">
              <SectionTitle title="Oxirgi 7 kun savdosi" hint="Kunlik tushum dinamikasi" />
              <SevenDayChart sales={sales} />
            </div>
            <div className="card">
              <SectionTitle
                title="Oxirgi savdolar"
                hint="Eng yangi cheklar"
                action={<Link to="/reports" className="link-inline">Hisobotlar <ChevronRight size={15} /></Link>}
              />
              <RecentSalesTable sales={sales.slice(0, 6)} allItems={data.saleItems} showCashier onReceipt={setReceiptSale} />
            </div>
          </div>
          <div className="dash-side">
            <div className="card">
              <SectionTitle
                title="Kam qolgan mahsulotlar"
                hint={lowStock.length > 0 ? "Ombordagi zaxirani to'ldiring" : undefined}
                action={<Link to="/inventory" className="link-inline">Ombor <ChevronRight size={15} /></Link>}
              />
              <LowStockList products={lowStock.slice(0, 5)} />
              {lowStock.length > 5 && <div className="card-foot-note">Yana {lowStock.length - 5} ta mahsulot kam qolgan.</div>}
            </div>
            <div className="card">
              <SectionTitle title="Eng ko'p sotilganlar" hint="Bu oy bo'yicha" />
              {topProducts.length === 0 ? (
                <div className="mini-empty">Bu oyda hali savdo bo'lmagan.</div>
              ) : (
                <ol className="top-list">
                  {topProducts.map((p, idx) => (
                    <li key={p.name}>
                      <span className={`rank rank-${idx + 1}`}>{idx + 1}</span>
                      <div className="top-info">
                        <strong>{p.name}</strong>
                        <span>{formatQty(p.qty)} ta sotilgan</span>
                      </div>
                      <strong className="top-revenue">{formatMoney(p.revenue)}</strong>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </div>
        {receiptSale && <ReceiptModal sale={receiptSale} onClose={() => setReceiptSale(null)} />}
      </div>
    );
  }

  // ---------- CASHIER ----------
  if (user.role === 'cashier') {
    const mineToday = summarizeSales(todaySalesMine, data.saleItems);
    return (
      <div className="page-stack">
        <PageHeader
          title={`Salom, ${user.name}!`}
          subtitle={`${formatLongDate(now)} · Sizning ish kuningiz`}
          actions={
            <Link to="/pos" className="btn btn-primary">
              <ShoppingCart size={18} /> Yangi savdo
            </Link>
          }
        />
        {passwordBanner}
        <div className="cashier-hero">
          <div>
            <span className="hero-mini">Tez boshlash</span>
            <h3>Xaridorni kutib oling va savdoni boshlang</h3>
            <p>Shtrix-kodni skanerlang yoki mahsulotni qidirib savatchaga qo'shing.</p>
          </div>
          <div className="cashier-hero-actions">
            <Link to="/pos" className="btn btn-primary btn-lg"><ShoppingCart size={20} /> Savdo kassasi</Link>
            <Link to="/scanner" className="btn btn-white btn-lg"><ScanLine size={20} /> Skanerni ochish</Link>
          </div>
        </div>
        <div className="stats-grid">
          <StatCard label="Bugungi savdolarim" value={formatMoney(mineToday.revenue)} hint={`${mineToday.count} ta chek`} icon={<CircleDollarSign size={22} />} tone="blue" />
          <StatCard label="Bugungi o'rtacha chek" value={formatMoney(mineToday.averageCheck)} hint={`${formatQty(mineToday.itemsSold)} ta mahsulot sotilgan`} icon={<ReceiptText size={22} />} tone="violet" />
          <StatCard label="Bugungi chegirmalar" value={formatMoney(mineToday.discount)} hint={`Ruxsat etilgan chegirma: ${formatQty(user.allowedDiscountPercent)}%`} icon={<ShoppingBag size={22} />} tone="amber" />
          <StatCard label="Jami savdolarim" value={`${mySales.length} ta`} hint="Barcha vaqt bo'yicha" icon={<TrendingUp size={22} />} tone="green" />
        </div>
        <div className="dash-grid">
          <div className="dash-main">
            <div className="card">
              <SectionTitle title="Oxirgi 7 kun savdolarim" hint="Shaxsiy tushum dinamikasi" />
              <SevenDayChart sales={mySales} />
            </div>
            <div className="card">
              <SectionTitle
                title="Oxirgi savdolarim"
                hint="Chekni qayta ochish uchun «Chek» tugmasini bosing"
                action={<Link to="/my-sales" className="link-inline">Barchasi <ChevronRight size={15} /></Link>}
              />
              <RecentSalesTable sales={mySales.slice(0, 6)} allItems={data.saleItems} showCashier={false} onReceipt={setReceiptSale} />
            </div>
          </div>
          <div className="dash-side">
            <div className="card">
              <SectionTitle title="Kam qolgan mahsulotlar" hint="Kassada sotishdan oldin tekshiring" />
              <LowStockList products={lowStock.slice(0, 6)} />
            </div>
          </div>
        </div>
        {receiptSale && <ReceiptModal sale={receiptSale} onClose={() => setReceiptSale(null)} />}
      </div>
    );
  }

  // ---------- STOREKEEPER ----------
  return (
    <div className="page-stack">
      <PageHeader
        title={`Salom, ${user.name}!`}
        subtitle={`${formatLongDate(now)} · Ombor holati`}
        actions={
          <Link to="/inventory" className="btn btn-primary">
            <Warehouse size={18} /> Ombor boshqaruvi
          </Link>
        }
      />
      {passwordBanner}
      <div className="stats-grid">
        <StatCard label="Mahsulot turlari" value={`${activeProducts.length} ta`} hint={`${outOfStock} ta tugagan`} icon={<Package size={22} />} tone="blue" />
        <StatCard label="Ombor qiymati (tannarx)" value={formatMoney(stockValue)} hint={`Sotish qiymati: ${formatMoney(stockSaleValue)}`} icon={<Wallet size={22} />} tone="green" />
        <StatCard label="Kam qolgan mahsulotlar" value={`${lowStock.length} ta`} hint="Minimal qoldiqdan past" icon={<AlertTriangle size={22} />} tone={lowStock.length > 0 ? 'amber' : 'green'} />
        <StatCard label="Bugungi harakatlar" value={`${todayMovements.length} ta`} hint="Kirim, chiqim va savdo" icon={<Boxes size={22} />} tone="violet" />
      </div>
      <div className="dash-grid">
        <div className="dash-main">
          <div className="card">
            <SectionTitle title="Kam qolgan mahsulotlar" hint="Zaxirani to'ldirish uchun omborga o'ting" action={<Link to="/inventory" className="link-inline">Omborga <ChevronRight size={15} /></Link>} />
            <LowStockList products={lowStock.slice(0, 8)} />
          </div>
        </div>
        <div className="dash-side">
          <div className="card">
            <SectionTitle title="Oxirgi ombor harakatlari" hint="Kirim, chiqim va savdolar" />
            <MovementList movements={recentMovements} />
          </div>
        </div>
      </div>
    </div>
  );
}
