import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ScrollText, ShieldCheck, WifiOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/auth';
import type { AuditEntry } from '../types';
import { formatDateTime } from '../lib/utils';
import { EmptyState, PageHeader } from '../components/UI';

const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'Tizimga kirdi',
  'auth.logout': 'Tizimdan chiqdi',
  'auth.change-password': "Parolni o'zgartirdi",
  'sale.create': 'Savdo yakunlandi',
  'product.save': "Mahsulot qo'shildi/o'zgartirildi",
  'product.delete': "Mahsulot o'chirildi",
  'product.barcode': "Shtrix-kod o'zgartirildi",
  'category.save': "Kategoriya saqlandi",
  'category.delete': "Kategoriya o'chirildi",
  'customer.save': "Mijoz saqlandi",
  'customer.delete': "Mijoz o'chirildi",
  'stock.create': "Ombor harakati",
  'expense.save': "Xarajat saqlandi",
  'expense.delete': "Xarajat o'chirildi",
  'payment.save': "To'lov saqlandi",
  'payment.delete': "To'lov o'chirildi",
  'branch.save': 'Filial saqlandi',
  'branch.delete': "Filial o'chirildi",
  'employee.create': "Xodim qo'shildi",
  'employee.update': 'Xodim tahrirlandi',
  'employee.delete': "Xodim o'chirildi",
  'settings.update': "Sozlamalar o'zgartirildi",
  'backup.restore': 'Zaxira tiklandi',
  'data.clear': "Ma'lumotlar tozalandi",
  'demo.load': "Namuna ma'lumotlar yuklandi",
  'telegram.update': "Telegram sozlamalari o'zgartirildi",
  'telegram.delete': "Telegram o'chirildi",
  'telegram.report-sent': 'Telegram hisoboti yuborildi',
};

export function AuditPage() {
  const { online } = useApp();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!online) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api<{ entries: AuditEntry[] }>('/api/audit?limit=200');
      setEntries(res.entries ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tarixni yuklab bo'lmadi.");
    } finally {
      setLoading(false);
    }
  }, [online]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="page-stack">
      <PageHeader
        title="Amallar tarixi"
        subtitle="Muhim amallar tarixi: savdolar, o'zgartirishlar, xavfsizlik hodisalari."
        actions={
          <button type="button" className="btn btn-outline" onClick={() => void load()} disabled={loading || !online}>
            <RefreshCw size={17} className={loading ? 'spin' : ''} /> Tarixni yangilash
          </button>
        }
      />

      {!online && (
        <div className="notice notice-warning">
          <WifiOff size={18} />
          <span>Tarix faqat onlayn rejimda ko'rinadi. Internet qaytgach yangilanadi.</span>
        </div>
      )}
      {error && (
        <div className="notice notice-warning">
          <ShieldCheck size={18} />
          <span>{error}</span>
        </div>
      )}

      <div className="card table-card">
        {loading && entries.length === 0 ? (
          <div className="mini-empty">Tarix yuklanmoqda...</div>
        ) : entries.length === 0 ? (
          <EmptyState
            icon={<ScrollText size={30} />}
            title="Hozircha yozuvlar yo'q"
            text="Savdo, xodim yoki sozlamalar o'zgargach, muhim amallar shu yerda qayd etiladi."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Vaqt</th>
                  <th>Kim</th>
                  <th>Amal</th>
                  <th>Tafsilot</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td className="nowrap">{formatDateTime(e.createdAt)}</td>
                    <td><div className="cell-main">{e.actorName}</div></td>
                    <td>
                      <span className="badge badge-blue">{ACTION_LABELS[e.action] ?? e.action}</span>
                    </td>
                    <td className="cell-note">{e.detail || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
