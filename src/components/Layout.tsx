import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  RefreshCw,
  ScanBarcode,
  Settings,
  ShoppingCart,
  Store,
  Tags,
  UserCog,
  Users,
  Warehouse,
  Wifi,
  WifiOff,
  X,
  LockKeyhole,
  Wallet,
  AlertTriangle,
  GitBranch,
  ScrollText,
  Globe,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LANGS, useI18n } from '../lib/i18n';
import type { Role } from '../types';
import { ROLE_LABELS } from '../types';
import { cx, initials } from '../lib/utils';
import { ChangePasswordModal } from './ChangePasswordModal';

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ size?: number | string; strokeWidth?: number }>;
  roles: Role[];
}

const ALL: Role[] = ['admin', 'cashier', 'storekeeper'];

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Boshqaruv paneli', icon: LayoutDashboard, roles: ALL },
  { to: '/products', label: 'Mahsulotlar', icon: Package, roles: ALL },
  { to: '/categories', label: 'Kategoriyalar', icon: Tags, roles: ['admin'] },
  { to: '/scanner', label: 'Shtrix-kod skaneri', icon: ScanBarcode, roles: ALL },
  { to: '/pos', label: 'Savdo kassasi', icon: ShoppingCart, roles: ['admin', 'cashier'] },
  { to: '/inventory', label: 'Ombor boshqaruvi', icon: Warehouse, roles: ['admin', 'storekeeper'] },
  { to: '/customers', label: 'Mijozlar', icon: Users, roles: ['admin', 'cashier'] },
  { to: '/employees', label: 'Xodimlar', icon: UserCog, roles: ['admin'] },
  { to: '/expenses', label: 'Xarajatlar', icon: ReceiptText, roles: ['admin'] },
  { to: '/payments', label: 'To\'lovlar', icon: CreditCard, roles: ['admin'] },
  { to: '/reports', label: 'Hisobotlar', icon: BarChart3, roles: ['admin'] },
  { to: '/branches', label: 'Filiallar', icon: GitBranch, roles: ['admin'] },
  { to: '/audit', label: 'Amallar tarixi', icon: ScrollText, roles: ['admin'] },
  { to: '/settings', label: 'Sozlamalar', icon: Settings, roles: ['admin'] },
  { to: '/my-sales', label: 'Mening savdolarim', icon: History, roles: ['cashier'] },
];

export function Layout() {
  const { user, data, online, syncing, pendingCount, syncError, syncNow, logout, confirm, setPasswordDialogOpen, toast, currentBranchId, setCurrentBranch } = useApp();
  const { lang, setLang } = useI18n();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const activeBranches = useMemo(() => data.branches.filter((b) => !b.deletedAt), [data.branches]);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  // Xavfsizlik: boshlang'ich (vaqtinchalik) parol bilan kirgan xodim avval parolni almashtiradi.
  useEffect(() => {
    if (user?.mustChangePassword) setPasswordDialogOpen(true);
  }, [user?.mustChangePassword, setPasswordDialogOpen]);

  useEffect(() => {
    document.body.style.overflow = drawerOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [drawerOpen]);

  const role = user?.role ?? 'cashier';
  const items = useMemo(() => NAV_ITEMS.filter((i) => i.roles.includes(role)), [role]);
  const activeItem = useMemo(() => {
    const sorted = [...items].sort((a, b) => b.to.length - a.to.length);
    return sorted.find((i) => (i.to === '/' ? location.pathname === '/' : location.pathname.startsWith(i.to)));
  }, [items, location.pathname]);

  if (!user) return null;

  const handleLogout = async () => {
    if (pendingCount > 0) {
      const ok = await confirm({
        title: 'Sinxronlanmagan amallar bor',
        message: `${pendingCount} ta amal hali serverga yuborilmagan. Internetga ulanib sinxronlashni kuting yoki baribir chiqing (amallar qurilmada saqlanib qoladi).`,
        confirmText: 'Baribir chiqish',
        cancelText: 'Bekor qilish',
        tone: 'danger',
      });
      if (!ok) return;
    } else {
      const ok = await confirm({
        title: 'Tizimdan chiqish',
        message: 'Haqiqatan ham tizimdan chiqmoqchimisiz?',
        confirmText: 'Chiqish',
        cancelText: 'Qolish',
        tone: 'primary',
      });
      if (!ok) return;
    }
    await logout();
    navigate('/');
    toast('Tizimdan chiqdingiz.', 'info');
  };

  const sidebar = (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-logo">
          <Store size={24} />
        </div>
        <div className="brand-text">
          <span>UNIVERSAL</span>
          <strong>DO'KON MENEJERI</strong>
        </div>
        <button type="button" className="icon-btn sidebar-close" onClick={() => setDrawerOpen(false)} aria-label="Menyuni yopish">
          <X size={20} />
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Asosiy menyu">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => cx('nav-item', isActive && 'active')}
            >
              <Icon size={19} strokeWidth={2} />
              <span>{item.label}</span>
              {item.to === '/pos' && pendingCount > 0 && <span className="nav-count">{pendingCount}</span>}
            </NavLink>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <div className="user-card">
          <div className="avatar">{initials(user.name)}</div>
          <div className="user-meta">
            <strong>{user.name}</strong>
            <span>{ROLE_LABELS[user.role]}</span>
          </div>
          <button
            type="button"
            className="sidebar-icon-btn"
            title="Parolni o'zgartirish"
            aria-label="Parolni o'zgartirish"
            onClick={() => setPasswordDialogOpen(true)}
          >
            <LockKeyhole size={17} />
          </button>
          <button
            type="button"
            className="sidebar-icon-btn"
            title="Tizimdan chiqish"
            aria-label="Tizimdan chiqish"
            onClick={() => void handleLogout()}
          >
            <LogOut size={17} />
          </button>
        </div>
        <div className="sidebar-note">
          <Wallet size={14} /> Asosiy valyuta: O'zbekiston so'mi (UZS)
        </div>
      </div>
    </aside>
  );

  return (
    <div className="app-shell">
      <div className="sidebar-desktop">{sidebar}</div>
      {drawerOpen && (
        <div className="sidebar-drawer" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setDrawerOpen(false); }}>
          {sidebar}
        </div>
      )}

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="icon-btn mobile-menu-btn" onClick={() => setDrawerOpen(true)} aria-label="Menyuni ochish">
              <Menu size={22} />
            </button>
            <div className="topbar-title">
              <span>
                {data.settings.storeName || "Do'kon"}
                {activeBranches.length > 1 && currentBranchId && (
                  <> · {activeBranches.find((b) => b.id === currentBranchId)?.name}</>
                )}
              </span>
              <h2>{activeItem?.label ?? "Do'kon menejeri"}</h2>
            </div>
          </div>
          <div className="topbar-right">
            {activeBranches.length > 0 && (
              <label className="topbar-select" title="Filialni tanlang">
                <GitBranch size={15} />
                <select
                  value={currentBranchId}
                  onChange={(e) => setCurrentBranch(e.target.value)}
                  aria-label="Filialni tanlang"
                >
                  {activeBranches.map((b) => (
                    <option key={b.id} value={b.id} disabled={!b.isActive}>
                      {b.name}{!b.isActive ? " (o'chirilgan)" : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="topbar-select" title="Til">
              <Globe size={15} />
              <select value={lang} onChange={(e) => setLang(e.target.value as typeof lang)} aria-label="Til">
                {LANGS.map((l) => (
                  <option key={l.code} value={l.code}>{l.short} · {l.label}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={cx('sync-chip', !online ? 'is-offline' : syncError ? 'is-error' : 'is-online')}
              onClick={() => void syncNow(true)}
              title="Sinxronlash"
            >
              {syncing ? <RefreshCw size={16} className="spin" /> : !online ? <WifiOff size={16} /> : syncError ? <AlertTriangle size={16} /> : <Wifi size={16} />}
              <span>{!online ? 'Oflayn' : syncing ? 'Sinxronlanmoqda...' : syncError ? 'Sinxronlash xatosi' : 'Onlayn'}</span>
              {pendingCount > 0 && <span className="sync-count" title="Yuborilmagan amallar">{pendingCount}</span>}
            </button>
          </div>
        </header>

        {!online && (
          <div className="sync-banner offline">
            <WifiOff size={18} />
            <span>
              Internet yo'q. Savdo va boshqa amallar qurilmada saqlanadi
              {pendingCount > 0 ? ` (${pendingCount} ta yuborilmagan amal)` : ''}. Internet qaytganda avtomatik sinxronlanadi.
            </span>
          </div>
        )}
        {online && syncError && (
          <div className="sync-banner error">
            <AlertTriangle size={18} />
            <span>{syncError}</span>
            <button type="button" className="btn btn-sm btn-white" onClick={() => void syncNow(true)}>
              <RefreshCw size={14} /> Qayta urinish
            </button>
          </div>
        )}

        <main className="page-content">
          <Outlet />
        </main>
      </div>

      <ChangePasswordModal />
    </div>
  );
}
