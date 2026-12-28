import type { ReactNode } from 'react';
import { ImageOff, Inbox, Package } from 'lucide-react';
import type { Product, Role } from '../types';
import { ROLE_LABELS } from '../types';
import { cx, formatQty } from '../lib/utils';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-head-actions">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'blue',
}: {
  label: string;
  value: string;
  hint?: string;
  icon: ReactNode;
  tone?: 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'slate';
}) {
  return (
    <div className="stat-card">
      <div className={`stat-icon tone-${tone}`}>{icon}</div>
      <div className="stat-info">
        <span className="stat-label">{label}</span>
        <strong className="stat-value">{value}</strong>
        {hint && <span className="stat-hint">{hint}</span>}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  text,
  icon,
  action,
}: {
  title: string;
  text?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon ?? <Inbox size={30} />}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function ProductImage({ product, size = 48 }: { product: Pick<Product, 'image' | 'name'>; size?: number }) {
  if (product.image) {
    return (
      <img
        src={product.image}
        alt={product.name}
        className="product-thumb"
        style={{ width: size, height: size }}
        loading="lazy"
      />
    );
  }
  return (
    <div className="product-thumb product-thumb-placeholder" style={{ width: size, height: size }}>
      <Package size={Math.round(size * 0.45)} />
    </div>
  );
}

export function StockBadge({ product }: { product: Pick<Product, 'stockQty' | 'minStock' | 'unit'> }) {
  if (product.stockQty <= 0) {
    return <span className="badge badge-red">Tugagan</span>;
  }
  if (product.stockQty <= product.minStock) {
    return <span className="badge badge-amber">Kam qolgan · {formatQty(product.stockQty, product.unit)}</span>;
  }
  return <span className="badge badge-green">Yetarli · {formatQty(product.stockQty, product.unit)}</span>;
}

export function RoleBadge({ role }: { role: Role }) {
  return <span className={`badge role-${role}`}>{ROLE_LABELS[role]}</span>;
}

export function ActiveBadge({ active }: { active: boolean }) {
  return active ? <span className="badge badge-green">Faol</span> : <span className="badge badge-slate">O'chirilgan</span>;
}

export function PaymentMethodBadge({ method }: { method: string }) {
  const cls = method === 'cash' ? 'badge-green' : method === 'card' ? 'badge-blue' : 'badge-violet';
  const label = method === 'cash' ? 'Naqd' : method === 'card' ? 'Karta' : 'Aralash';
  return <span className={`badge ${cls}`}>{label}</span>;
}

export function NoImage({ text = "Rasm yuklanmagan" }: { text?: string }) {
  return (
    <div className="no-image">
      <ImageOff size={18} /> {text}
    </div>
  );
}

export function SectionTitle({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className={cx('section-title')}>
      <div>
        <h3>{title}</h3>
        {hint && <p>{hint}</p>}
      </div>
      {action}
    </div>
  );
}
