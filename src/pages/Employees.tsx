import { useMemo, useState } from 'react';
import { Eye, EyeOff, Pencil, Plus, Search, Trash2, UserCog, UserPlus, WifiOff, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ApiError, api } from '../lib/auth';
import type { Employee, Role } from '../types';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../types';
import { formatQty, initials } from '../lib/utils';
import { Modal } from '../components/Modal';
import { ActiveBadge, EmptyState, PageHeader, RoleBadge } from '../components/UI';

const ROLE_ORDER: Record<Role, number> = { admin: 0, cashier: 1, storekeeper: 2 };

function EmployeeModal({ employee, isSelf, onClose }: { employee: Employee | null; isSelf: boolean; onClose: () => void }) {
  const { syncNow, reloadLocal, toast, updateCurrentUser, user } = useApp();
  const isEdit = Boolean(employee);
  const [name, setName] = useState(employee?.name ?? '');
  const [username, setUsername] = useState(employee?.username ?? '');
  const [phone, setPhone] = useState(employee?.phone ?? '');
  const [role, setRole] = useState<Role>(employee?.role ?? 'cashier');
  const [allowedDiscount, setAllowedDiscount] = useState(String(employee?.allowedDiscountPercent ?? 10));
  const [isActive, setIsActive] = useState(employee?.isActive ?? true);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedName = name.trim();
    const uname = username.trim().toLowerCase();
    if (trimmedName.length < 2) return setError("Xodim ismini kiriting (kamida 2 ta belgi).");
    if (!/^[a-z0-9._-]{3,32}$/.test(uname)) return setError("Login 3-32 belgi bo'lsin: faqat lotin harflari, raqamlar, nuqta, pastki chiziq yoki chiziqcha.");
    if (!isEdit && password.length < 6) return setError("Parol kamida 6 belgidan iborat bo'lishi kerak.");
    if (isEdit && !isSelf && password && password.length < 6) return setError("Parol kamida 6 belgidan iborat bo'lishi kerak.");
    let discount = 0;
    if (role === 'cashier') {
      discount = Number(allowedDiscount.replace(',', '.'));
      if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
        return setError("Ruxsat etilgan chegirma 0% dan 100% gacha bo'lishi kerak.");
      }
    }
    setSaving(true);
    try {
      if (isEdit && employee) {
        const body: Record<string, unknown> = {
          name: trimmedName,
          username: uname,
          phone: phone.trim(),
          role: isSelf ? employee.role : role,
          isActive: isSelf ? true : isActive,
          allowedDiscountPercent: discount,
        };
        if (password) body.password = password;
        const res = await api<{ employee: Employee }>(`/api/employees/${employee.id}`, { method: 'PUT', body });
        if (isSelf && res.employee) {
          updateCurrentUser({ name: res.employee.name, username: res.employee.username, phone: res.employee.phone });
        }
        await syncNow(false);
        await reloadLocal();
        toast("Xodim ma'lumotlari yangilandi.", 'success');
      } else {
        await api('/api/employees', {
          method: 'POST',
          body: {
            name: trimmedName,
            username: uname,
            phone: phone.trim(),
            role,
            allowedDiscountPercent: discount,
            isActive,
            password,
          },
        });
        await syncNow(false);
        await reloadLocal();
        toast("Yangi xodim qo'shildi. U endi shu login va parol bilan kirishi mumkin.", 'success');
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        setError("Xodimlarni saqlash uchun internet aloqasi kerak. Internetni ulab, qayta urinib ko'ring.");
      } else {
        setError(err instanceof Error ? err.message : "Xodimni saqlab bo'lmadi.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? 'Xodimni tahrirlash' : "Yangi xodim qo'shish"}
      subtitle={isEdit ? employee?.name : "Xodimga alohida login, parol va lavozim bering"}
      onClose={onClose}
      size="md"
    >
      <form onSubmit={submit} className="form-stack">
        <div className="form-grid-2">
          <label className="field">
            <span>To'liq ism *</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Masalan: Dilnoza Rahimova" maxLength={100} autoFocus />
          </label>
          <label className="field">
            <span>Telefon raqami</span>
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+998 90 123 45 67" maxLength={40} inputMode="tel" />
          </label>
          <label className="field">
            <span>Login *</span>
            <input
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase())}
              placeholder="Masalan: dilnoza"
              maxLength={32}
              autoCapitalize="none"
              spellCheck={false}
              disabled={saving}
            />
            <small className="field-hint">Faqat lotin harflari, raqamlar, nuqta, chiziqcha. 3-32 belgi.</small>
          </label>
          <label className="field">
            <span>Lavozim *</span>
            <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={isSelf}>
              <option value="cashier">Kassir</option>
              <option value="storekeeper">Omborchi</option>
              <option value="admin">Administrator</option>
            </select>
            <small className="field-hint">{ROLE_DESCRIPTIONS[role]}</small>
          </label>

          {!isSelf && (
            <label className="field">
              <span>{isEdit ? 'Yangi parol (ixtiyoriy)' : 'Parol *'}</span>
              <div className="input-with-btn">
                <input
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isEdit ? "Bo'sh qoldirsangiz o'zgarmaydi" : 'Kamida 6 belgi'}
                  autoComplete="new-password"
                />
                <button type="button" className="input-icon-btn" onClick={() => setShowPassword((s) => !s)} aria-label="Parolni ko'rsatish">
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <small className="field-hint">Parol serverda xavfsiz xeshlanadi. Xodim kirgach o'zgartirishi mumkin.</small>
            </label>
          )}
          {isSelf && (
            <div className="field">
              <span>Parol</span>
              <div className="readonly-box">O'z parolingizni profil tugmasi orqali o'zgartiring</div>
              <small className="field-hint">Chap pastdagi kalit belgisini bosing.</small>
            </div>
          )}

          {role === 'cashier' ? (
            <label className="field">
              <span>Ruxsat etilgan chegirma (%)</span>
              <input className="input" type="number" min="0" max="100" step="1" value={allowedDiscount} onChange={(e) => setAllowedDiscount(e.target.value)} />
              <small className="field-hint">Kassir savdoda shu foizdan ortiq chegirma qo'llay olmaydi.</small>
            </label>
          ) : (
            <div className="field">
              <span>Ruxsat etilgan chegirma</span>
              <div className="readonly-box">{role === 'admin' ? 'Administrator — barcha huquqlar (100%)' : "Omborchi — chegirma qo'llamaydi"}</div>
            </div>
          )}

          {!isSelf && (
            <div className="field field-span-2">
              <span>Hisob holati</span>
              <label className="toggle-row">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                <span className="toggle-ui" aria-hidden="true" />
                <span>{isActive ? "Faol — tizimga kirishi mumkin" : "O'chirilgan — tizimga kira olmaydi"}</span>
              </label>
            </div>
          )}
        </div>

        {user?.id === employee?.id && (
          <div className="notice notice-info">
            <span>Bu sizning hisobingiz. Lavozimni o'zgartirish yoki o'zingizni o'chirish mumkin emas.</span>
          </div>
        )}
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Bekor qilish</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saqlanmoqda...' : isEdit ? "O'zgarishlarni saqlash" : "Xodimni qo'shish"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function EmployeesPage() {
  const { user, data, online, syncNow, reloadLocal, toast, confirm } = useApp();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);

  const employees = useMemo(
    () =>
      data.employees
        .filter((e) => !e.deletedAt)
        .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name, 'uz')),
    [data.employees]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (roleFilter !== 'all' && e.role !== roleFilter) return false;
      if (!q) return true;
      return e.name.toLowerCase().includes(q) || e.username.toLowerCase().includes(q) || e.phone.toLowerCase().includes(q);
    });
  }, [employees, search, roleFilter]);

  const counts = useMemo(
    () => ({
      total: employees.length,
      admin: employees.filter((e) => e.role === 'admin').length,
      cashier: employees.filter((e) => e.role === 'cashier').length,
      storekeeper: employees.filter((e) => e.role === 'storekeeper').length,
    }),
    [employees]
  );

  const openNew = () => {
    if (!online) {
      toast("Yangi xodim qo'shish uchun internet aloqasi kerak.", 'warning');
      return;
    }
    setEditing(null);
    setModalOpen(true);
  };
  const openEdit = (e: Employee) => {
    if (!online) {
      toast("Xodimni tahrirlash uchun internet aloqasi kerak.", 'warning');
      return;
    }
    setEditing(e);
    setModalOpen(true);
  };

  const handleDelete = async (e: Employee) => {
    if (e.id === user?.id) {
      toast("O'zingizni o'chira olmaysiz.", 'warning');
      return;
    }
    if (!online) {
      toast("Xodimni o'chirish uchun internet aloqasi kerak.", 'warning');
      return;
    }
    const ok = await confirm({
      title: "Xodimni o'chirish",
      message: `"${e.name}" (${e.username}) hisobi o'chiriladi va tizimga kira olmaydi. Eski savdolari va harakatlari tarixda saqlanib qoladi.`,
      confirmText: "O'chirish",
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api(`/api/employees/${e.id}`, { method: 'DELETE' });
      await syncNow(false);
      await reloadLocal();
      toast("Xodim o'chirildi.", 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : "Xodimni o'chirib bo'lmadi.", 'error');
    }
  };

  return (
    <div className="page-stack">
      <PageHeader
        title="Xodimlar"
        subtitle="Har bir xodimga alohida login, parol va huquqlar"
        actions={
          <button type="button" className="btn btn-primary" onClick={openNew} disabled={!online} title={!online ? 'Internet aloqasi kerak' : undefined}>
            <UserPlus size={18} /> Yangi xodim
          </button>
        }
      />

      {!online && (
        <div className="notice notice-warning">
          <WifiOff size={18} />
          <span>Internet yo'q. Xodimlar ro'yxatini ko'rishingiz mumkin, lekin qo'shish, tahrirlash yoki o'chirish uchun internetga ulanishingiz kerak.</span>
        </div>
      )}

      <div className="mini-stats">
        <div><UserCog size={18} /><span>Jami xodimlar</span><strong>{counts.total} ta</strong></div>
        <div><UserCog size={18} /><span>Administratorlar</span><strong>{counts.admin} ta</strong></div>
        <div><UserCog size={18} /><span>Kassirlar</span><strong>{counts.cashier} ta</strong></div>
        <div><UserCog size={18} /><span>Omborchilar</span><strong>{counts.storekeeper} ta</strong></div>
      </div>

      <div className="card filter-card">
        <div className="search-box">
          <Search size={18} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ism, login yoki telefon bo'yicha qidirish..." aria-label="Xodim qidirish" />
          {search && (
            <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="Tozalash"><X size={16} /></button>
          )}
        </div>
        <select className="input filter-select" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as 'all' | Role)} aria-label="Lavozim bo'yicha filtrlash">
          <option value="all">Barcha lavozimlar</option>
          <option value="admin">Administrator</option>
          <option value="cashier">Kassir</option>
          <option value="storekeeper">Omborchi</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<UserCog size={30} />}
            title={employees.length === 0 ? 'Xodimlar topilmadi' : 'Hech narsa topilmadi'}
            text={employees.length === 0 ? "Birinchi xodimni qo'shing." : "Qidiruv yoki filtrni o'zgartiring."}
          />
        </div>
      ) : (
        <div className="card table-card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Xodim</th>
                  <th>Lavozim</th>
                  <th>Telefon</th>
                  <th>Chegirma huquqi</th>
                  <th>Holati</th>
                  <th className="text-right">Amallar</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <div className="table-person">
                        <div className="avatar avatar-sm">{initials(e.name)}</div>
                        <div>
                          <div className="cell-main">{e.name} {e.id === user?.id && <span className="badge badge-blue">Siz</span>}</div>
                          <div className="cell-sub mono">@{e.username}</div>
                        </div>
                      </div>
                    </td>
                    <td><RoleBadge role={e.role} /></td>
                    <td>{e.phone || '—'}</td>
                    <td>{e.role === 'cashier' ? `${formatQty(e.allowedDiscountPercent)}% gacha` : e.role === 'admin' ? 'To\'liq (100%)' : '—'}</td>
                    <td><ActiveBadge active={e.isActive} /></td>
                    <td className="text-right">
                      <div className="row-actions">
                        <button type="button" className="btn btn-sm btn-outline" onClick={() => openEdit(e)} disabled={!online}>
                          <Pencil size={15} /> Tahrirlash
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-icon-danger"
                          onClick={() => void handleDelete(e)}
                          disabled={!online || e.id === user?.id}
                          title={e.id === user?.id ? "O'zingizni o'chira olmaysiz" : "O'chirish"}
                          aria-label="O'chirish"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card role-info-card">
        <h3>Lavozimlar huquqlari</h3>
        <div className="role-info-grid">
          {(['admin', 'cashier', 'storekeeper'] as Role[]).map((r) => (
            <div key={r} className="role-info-item">
              <RoleBadge role={r} />
              <span>{ROLE_DESCRIPTIONS[r]}</span>
            </div>
          ))}
        </div>
      </div>

      {modalOpen && <EmployeeModal employee={editing} isSelf={editing?.id === user?.id} onClose={() => setModalOpen(false)} />}
    </div>
  );
}
