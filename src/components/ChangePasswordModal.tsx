import { useState } from 'react';
import { KeyRound, Eye, EyeOff, LogOut } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ApiError, api } from '../lib/auth';
import { Modal } from './Modal';

export function ChangePasswordModal() {
  const { passwordDialogOpen, setPasswordDialogOpen, updateCurrentUser, toast, user, logout } = useApp();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  if (!passwordDialogOpen) return null;

  // Boshlang'ich parol hali o'zgartirilmagan bo'lsa, oynani yopib bo'lmaydi.
  const forced = Boolean(user?.mustChangePassword);

  const resetForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError('');
    setShow(false);
  };

  const close = () => {
    if (saving || forced) return;
    resetForm();
    setPasswordDialogOpen(false);
  };

  // Majburiy parol almashtirish oynasidan ham hisobdan chiqish mumkin.
  const handleLogout = async () => {
    if (saving || loggingOut) return;
    setLoggingOut(true);
    resetForm();
    setPasswordDialogOpen(false);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("Barcha maydonlarni to'ldiring.");
      return;
    }
    if (newPassword.length < 6) {
      setError("Yangi parol kamida 6 belgidan iborat bo'lishi kerak.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Yangi parol va tasdiqlash bir xil emas.");
      return;
    }
    setSaving(true);
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      updateCurrentUser({ mustChangePassword: false });
      // Oynani to'g'ridan-to'g'ri yopamiz: close() ichidagi holat hali eski bo'lishi mumkin.
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
      setShow(false);
      setPasswordDialogOpen(false);
      toast("Parol muvaffaqiyatli o'zgartirildi.", 'success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        setError("Parolni o'zgartirish uchun internet aloqasi kerak. Internetni ulab, qayta urinib ko'ring.");
      } else {
        setError(err instanceof Error ? err.message : "Parolni o'zgartirib bo'lmadi.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Parolni o'zgartirish" subtitle={user ? `${user.name} (${user.username})` : undefined} onClose={close} size="sm" closable={!forced}>
      <form onSubmit={submit} className="form-stack">
        {user?.mustChangePassword && (
          <div className="notice notice-warning">
            <KeyRound size={18} />
            <span>Xavfsizlik uchun boshlang'ich (vaqtinchalik) parolni yangi parolga almashtiring.</span>
          </div>
        )}
        <label className="field">
          <span>Hozirgi parol</span>
          <div className="input-with-btn">
            <input
              className="input"
              type={show ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="Hozirgi parolingiz"
            />
            <button type="button" className="input-icon-btn" onClick={() => setShow((s) => !s)} aria-label="Parolni ko'rsatish">
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </label>
        <label className="field">
          <span>Yangi parol</span>
          <input
            className="input"
            type={show ? 'text' : 'password'}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            placeholder="Kamida 6 belgi"
          />
        </label>
        <label className="field">
          <span>Yangi parolni tasdiqlang</span>
          <input
            className="input"
            type={show ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            placeholder="Yangi parolni qayta yozing"
          />
        </label>
        {error && <div className="form-error">{error}</div>}
        <div className="modal-actions">
          {forced ? (
            <button type="button" className="btn btn-outline" onClick={() => void handleLogout()} disabled={saving || loggingOut}>
              <LogOut size={16} aria-hidden="true" /> {loggingOut ? 'Chiqilmoqda...' : 'Chiqish'}
            </button>
          ) : (
            <button type="button" className="btn btn-ghost" onClick={close} disabled={saving}>
              Bekor qilish
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={saving || loggingOut}>
            {saving ? 'Saqlanmoqda...' : "Parolni o'zgartirish"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
