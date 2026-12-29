import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  Clock,
  Database,
  DatabaseBackup,
  Download,
  GitBranch,
  Globe,
  Info,
  KeyRound,
  MessageCircle,
  RotateCcw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { ApiError, api } from '../lib/auth';
import { LANGS, useI18n } from '../lib/i18n';
import { getLocalBackup, getMeta, listLocalBackups, saveLocalBackup, setMeta } from '../lib/localDb';
import type { TelegramStatus } from '../types';
import { downloadBlob, formatDateTime, formatMoney, localDateKey } from '../lib/utils';
import { PageHeader } from '../components/UI';

export function SettingsPage() {
  const { user, data, online, syncNow, reloadLocal, toast, confirm, setPasswordDialogOpen } = useApp();
  const { lang, setLang } = useI18n();
  const navigate = useNavigate();
  const [storeName, setStoreName] = useState(data.settings.storeName);
  const [address, setAddress] = useState(data.settings.address);
  const [phone, setPhone] = useState(data.settings.phone);
  const [receiptFooter, setReceiptFooter] = useState(data.settings.receiptFooter);
  const [adminContact, setAdminContact] = useState(data.settings.adminContact ?? '');
  const [settingsError, setSettingsError] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Telegram integratsiyasi
  const [tg, setTg] = useState<TelegramStatus | null>(null);
  const [tgToken, setTgToken] = useState('');
  const [tgChatId, setTgChatId] = useState('');
  const [tgHour, setTgHour] = useState('21');
  const [tgEnabled, setTgEnabled] = useState(false);
  const [tgLang, setTgLang] = useState<'uz' | 'ru' | 'en'>('uz');
  const [tgBusy, setTgBusy] = useState('');
  const [tgError, setTgError] = useState('');

  // Mahalliy avtomatik zaxira
  const [localBackups, setLocalBackups] = useState<Array<{ id: string; createdAt: string; label: string }>>([]);
  const [lastLocalBackupAt, setLastLocalBackupAt] = useState<number | null>(null);
  const [localBackupBusy, setLocalBackupBusy] = useState(false);

  const activeProducts = useMemo(() => data.products.filter((p) => !p.deletedAt), [data.products]);
  const activeCategories = useMemo(() => data.categories.filter((c) => !c.deletedAt), [data.categories]);
  const businessRecords = useMemo(
    () =>
      activeProducts.length +
      activeCategories.length +
      data.customers.filter((c) => !c.deletedAt).length +
      data.sales.filter((s) => !s.deletedAt).length +
      data.expenses.filter((e) => !e.deletedAt).length +
      data.payments.filter((p) => !p.deletedAt).length,
    [activeProducts, activeCategories, data.customers, data.sales, data.expenses, data.payments]
  );

  useEffect(() => {
    setStoreName(data.settings.storeName);
    setAddress(data.settings.address);
    setPhone(data.settings.phone);
    setReceiptFooter(data.settings.receiptFooter);
    setAdminContact(data.settings.adminContact ?? '');
  }, [data.settings.updatedAt, data.settings.storeName, data.settings.address, data.settings.phone, data.settings.receiptFooter, data.settings.adminContact]);

  useEffect(() => {
    void getMeta<number | null>('lastBackupAt', null).then((v) => setLastBackupAt(v ?? null));
    void getMeta<number | null>('lastLocalBackupAt', null).then((v) => setLastLocalBackupAt(v ?? null));
    void listLocalBackups().then(setLocalBackups);
  }, []);

  useEffect(() => {
    if (!user || user.role !== 'admin' || !online) return;
    void api<{ telegram: TelegramStatus }>('/api/integrations/telegram')
      .then((res) => {
        setTg(res.telegram);
        setTgChatId(res.telegram.chatId || '');
        setTgHour(String(res.telegram.sendHour));
        setTgEnabled(Boolean(res.telegram.enabled));
      })
      .catch(() => undefined);
  }, [user, online]);

  const saveTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!online) {
      setTgError("Telegram sozlamalarini saqlash uchun internet aloqasi kerak.");
      return;
    }
    setTgError('');
    setTgBusy('save');
    try {
      const res = await api<{ telegram: TelegramStatus }>('/api/integrations/telegram', {
        method: 'PUT',
        body: {
          botToken: tgToken.trim() || undefined,
          chatId: tgChatId.trim(),
          enabled: tgEnabled,
          sendHour: Number(tgHour),
          language: tgLang,
        },
      });
      setTg(res.telegram);
      setTgToken('');
      toast("Telegram sozlamalari saqlandi.", 'success');
    } catch (err) {
      setTgError(err instanceof Error ? err.message : "Telegram sozlamalarini saqlab bo'lmadi.");
    } finally {
      setTgBusy('');
    }
  };

  const telegramAction = async (action: 'test' | 'send-now', label: string) => {
    if (!online) {
      setTgError("Bu amal uchun internet aloqasi kerak.");
      return;
    }
    setTgError('');
    setTgBusy(action);
    try {
      await api(`/api/integrations/telegram/${action}`, { method: 'POST' });
      toast(label, 'success');
    } catch (err) {
      setTgError(err instanceof Error ? err.message : "Telegram bilan bog'lanib bo'lmadi.");
    } finally {
      setTgBusy('');
    }
  };

  const disconnectTelegram = async () => {
    const ok = await confirm({
      title: "Telegramni o'chirish",
      message: "Telegram integratsiyasi o'chiriladi va kunlik hisobotlar yuborilmaydi. Davom etasizmi?",
      confirmText: "O'chirish",
      cancelText: 'Bekor qilish',
      tone: 'danger',
    });
    if (!ok) return;
    setTgBusy('delete');
    try {
      const res = await api<{ telegram: TelegramStatus }>('/api/integrations/telegram', { method: 'DELETE' });
      setTg(res.telegram);
      setTgToken('');
      setTgChatId('');
      setTgEnabled(false);
      toast("Telegram integratsiyasi o'chirildi.", 'success');
    } catch (err) {
      setTgError(err instanceof Error ? err.message : "Telegramni o'chirib bo'lmadi.");
    } finally {
      setTgBusy('');
    }
  };

  const createLocalBackupNow = async () => {
    setLocalBackupBusy(true);
    try {
      const saved = await saveLocalBackup(data);
      if (!saved) {
        toast("Mahalliy zaxira nusxasini saqlab bo'lmadi.", 'error');
        return;
      }
      await setMeta('lastLocalBackupAt', Date.now());
      setLastLocalBackupAt(Date.now());
      setLocalBackups(await listLocalBackups());
      toast("Qurilmada zaxira nusxasi saqlandi.", 'success');
    } finally {
      setLocalBackupBusy(false);
    }
  };

  const downloadLocalBackup = async (id: string) => {
    const backup = await getLocalBackup(id);
    if (!backup) {
      toast("Mahalliy zaxira topilmadi.", 'error');
      return;
    }
    const file = {
      app: 'universal-dokon-menejeri',
      version: 1,
      exportedAt: backup.createdAt,
      data: backup.data,
    };
    downloadBlob(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }), `universal-dokon-zaxira-${localDateKey(backup.createdAt)}.json`);
    toast("Mahalliy zaxira fayli yuklab olindi.", 'success');
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError('');
    if (!online) {
      setSettingsError("Sozlamalarni saqlash uchun internet aloqasi kerak.");
      return;
    }
    if (!storeName.trim()) {
      setSettingsError("Do'kon nomini kiriting.");
      return;
    }
    setSavingSettings(true);
    try {
      await api('/api/settings', {
        method: 'PUT',
        body: {
          storeName: storeName.trim(),
          address: address.trim(),
          phone: phone.trim(),
          receiptFooter: receiptFooter.trim(),
          adminContact: adminContact.trim(),
        },
      });
      await syncNow(false);
      await reloadLocal();
      toast("Sozlamalar saqlandi.", 'success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) setSettingsError("Serverga ulanib bo'lmadi. Internetni tekshirib, qayta urinib ko'ring.");
      else setSettingsError(err instanceof Error ? err.message : "Sozlamalarni saqlab bo'lmadi.");
    } finally {
      setSavingSettings(false);
    }
  };

  const downloadBackup = async () => {
    if (!online) {
      toast("Zaxira nusxasini yuklab olish uchun internet aloqasi kerak.", 'warning');
      return;
    }
    setBackupBusy(true);
    try {
      const blob = await api<Blob>('/api/backup', { raw: true });
      downloadBlob(blob, `universal-dokon-zaxira-${localDateKey(new Date())}.json`);
      const t = Date.now();
      await setMeta('lastBackupAt', t);
      setLastBackupAt(t);
      toast("Zaxira nusxasi yuklab olindi. Faylni xavfsiz joyda saqlang.", 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : "Zaxira nusxasini olib bo'lmadi.", 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreFile = async (file: File | null) => {
    if (!file) return;
    if (!online) {
      toast("Zaxira nusxasini tiklash uchun internet aloqasi kerak.", 'warning');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast("Zaxira fayli juda katta (25 MB dan oshmasin).", 'error');
      return;
    }
    let backup: unknown;
    try {
      backup = JSON.parse(await file.text());
    } catch {
      toast("Fayl noto'g'ri. To'g'ri JSON zaxira faylini tanlang.", 'error');
      return;
    }
    const b = backup as { version?: unknown; data?: unknown };
    if (!b || Number(b.version) !== 1 || !b.data || typeof b.data !== 'object') {
      toast("Bu fayl Universal do'kon menejeri zaxira nusxasiga o'xshamaydi.", 'error');
      return;
    }
    const ok = await confirm({
      title: 'Zaxira nusxasini tiklash',
      message: "Barcha mavjud ma'lumotlar (mahsulotlar, savdolar, xodimlar, sozlamalar) zaxira faylidagi ma'lumotlar bilan almashtiriladi. Sinxronlanmagan amallar bekor qilinadi. Davom etasizmi?",
      confirmText: 'Tiklash',
      cancelText: 'Bekor qilish',
      tone: 'danger',
    });
    if (!ok) return;
    setRestoreBusy(true);
    try {
      await api('/api/backup/restore', { method: 'POST', body: { backup } });
      // Server epoch ni oshiradi; sinxronlash to'liq qayta yuklab oladi.
      await syncNow(false);
      await reloadLocal();
      toast("Zaxira nusxasi muvaffaqiyatli tiklandi.", 'success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        toast("Sessiya tugagan. Qayta kiring.", 'error');
      } else {
        toast(err instanceof Error ? err.message : "Zaxira nusxasini tiklab bo'lmadi.", 'error');
      }
    } finally {
      setRestoreBusy(false);
    }
  };

  const loadDemo = async () => {
    if (!online) {
      toast("Namuna ma'lumotlarni yuklash uchun internet aloqasi kerak.", 'warning');
      return;
    }
    setDemoBusy(true);
    try {
      await api('/api/admin/demo', { method: 'POST' });
      await syncNow(false);
      await reloadLocal();
      await setMeta('onboardingDismissed', true);
      toast("Namuna kategoriyalar va mahsulotlar yuklandi.", 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : "Namuna ma'lumotlarni yuklab bo'lmadi.", 'error');
    } finally {
      setDemoBusy(false);
    }
  };

  const clearBusinessData = async () => {
    if (!online) {
      toast("Biznes ma'lumotlarini tozalash uchun internet aloqasi kerak.", 'warning');
      return;
    }
    const ok = await confirm({
      title: "Biznes ma'lumotlarini tozalash",
      message: "Barcha mahsulotlar, kategoriyalar, mijozlar, savdolar, xarajatlar, to'lovlar va ombor harakatlari o'chiriladi. Xodimlar va do'kon sozlamalari saqlab qolinadi. Bu amalni qaytarib bo'lmaydi! Avval zaxira nusxa olib qo'yish tavsiya etiladi.",
      confirmText: "Ha, hammasini tozalash",
      cancelText: 'Bekor qilish',
      tone: 'danger',
    });
    if (!ok) return;
    setClearBusy(true);
    try {
      await api('/api/admin/clear', { method: 'POST' });
      await syncNow(false);
      await reloadLocal();
      await setMeta('onboardingDismissed', false);
      toast("Biznes ma'lumotlari tozalandi. Baza bo'sh holatga qaytdi.", 'success');
      navigate('/');
    } catch (err) {
      toast(err instanceof Error ? err.message : "Ma'lumotlarni tozalab bo'lmadi.", 'error');
    } finally {
      setClearBusy(false);
    }
  };

  return (
    <div className="page-stack">
      <PageHeader title="Sozlamalar" subtitle="Do'kon ma'lumotlari, xavfsizlik, zaxira nusxa va tizim boshqaruvi" />

      {!online && (
        <div className="notice notice-warning">
          <WifiOff size={18} />
          <span>Internet yo'q. Sozlamalarni saqlash, zaxira nusxa olish/tiklash va boshlang'ich ma'lumotlar amallari uchun internetga ulanishingiz kerak.</span>
        </div>
      )}

      <div className="settings-grid">
        <div className="card settings-card span-2">
          <div className="settings-card-head">
            <div className="settings-icon"><Store size={22} /></div>
            <div>
              <h3>Do'kon ma'lumotlari</h3>
              <p>Bu ma'lumotlar savdo cheklarida ko'rinadi.</p>
            </div>
          </div>
          <div className="settings-store-grid">
            <form onSubmit={saveSettings} className="form-stack">
              <div className="form-grid-2">
                <label className="field field-span-2">
                  <span>Do'kon nomi *</span>
                  <input className="input" value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Masalan: Baraka Market" maxLength={100} />
                </label>
                <label className="field">
                  <span>Telefon raqami</span>
                  <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+998 90 123 45 67" maxLength={40} />
                </label>
                <label className="field">
                  <span>Manzil</span>
                  <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Shahar, ko'cha, uy" maxLength={300} />
                </label>
                <label className="field field-span-2">
                  <span>Administrator aloqasi (telefon yoki Telegram)</span>
                  <input
                    className="input"
                    value={adminContact}
                    onChange={(e) => setAdminContact(e.target.value)}
                    placeholder="+998 90 123 45 67 yoki @admin"
                    maxLength={80}
                  />
                  <small className="field-hint">Parolni unutgan xodimlar kirish sahifasida shu aloqani ko'radi.</small>
                </label>
                <label className="field field-span-2">
                  <span>Chek oxiridagi matn</span>
                  <textarea className="input" rows={2} value={receiptFooter} onChange={(e) => setReceiptFooter(e.target.value)} placeholder="Xaridingiz uchun rahmat!" maxLength={300} />
                  <small className="field-hint">PDF chekning eng pastida chop etiladi.</small>
                </label>
              </div>
              {settingsError && <div className="form-error" role="alert">{settingsError}</div>}
              <div className="settings-form-actions">
                <button type="submit" className="btn btn-primary" disabled={savingSettings || !online}>
                  <Check size={18} /> {savingSettings ? 'Saqlanmoqda...' : "Sozlamalarni saqlash"}
                </button>
              </div>
            </form>

            <div className="receipt-mini-wrap">
              <span className="preview-label">Chek namunasi</span>
              <div className="receipt-mini">
                <strong>{storeName.trim() || "Do'kon nomi"}</strong>
                {address.trim() && <span>{address.trim()}</span>}
                {phone.trim() && <span>Tel: {phone.trim()}</span>}
                <div className="receipt-mini-dash" />
                <div className="receipt-mini-row"><span>Mahsulot x</span><span>{formatMoney(15000)}</span></div>
                <div className="receipt-mini-row"><span>Mahsulot y</span><span>{formatMoney(8000)}</span></div>
                <div className="receipt-mini-dash" />
                <div className="receipt-mini-row total"><span>JAMI</span><span>{formatMoney(23000)}</span></div>
                <div className="receipt-mini-dash" />
                <span className="receipt-mini-footer">{receiptFooter.trim() || "Xaridingiz uchun rahmat!"}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="card settings-card">
          <div className="settings-card-head">
            <div className="settings-icon tone-violet"><ShieldCheck size={22} /></div>
            <div>
              <h3>Xavfsizlik</h3>
              <p>Hisobingiz va parolingiz</p>
            </div>
          </div>
          <div className="security-box">
            <div>
              <strong>{user?.name}</strong>
              <span>Login: <span className="mono">{user?.username}</span></span>
            </div>
            <span className={`badge ${user?.mustChangePassword ? 'badge-amber' : 'badge-green'}`}>
              {user?.mustChangePassword ? "Vaqtinchalik parol" : "Parol o'rnatilgan"}
            </span>
          </div>
          {user?.mustChangePassword && (
            <div className="notice notice-warning compact">
              <KeyRound size={17} />
              <span>Boshlang'ich paroldan foydalanyapsiz. Uni almashtiring.</span>
            </div>
          )}
          <p className="settings-text">
            Parollar serverda PBKDF2-SHA256 algoritmi bilan xavfsiz xeshlanadi. Hech kim parolingizni ochiq ko'ra olmaydi.
          </p>
          <button type="button" className="btn btn-outline" onClick={() => setPasswordDialogOpen(true)}>
            <KeyRound size={18} /> Parolni o'zgartirish
          </button>
        </div>

        <div className="card settings-card">
          <div className="settings-card-head">
            <div className="settings-icon tone-blue"><DatabaseBackup size={22} /></div>
            <div>
              <h3>Zaxira nusxa</h3>
              <p>Ma'lumotlarni saqlab qo'ying yoki tiklang</p>
            </div>
          </div>
          <p className="settings-text">
            Zaxira fayli barcha mahsulotlar, savdolar, xodimlar, mijozlar, xarajatlar va sozlamalarni o'z ichiga oladi. Faylni kompyuter yoki telefonda xavfsiz saqlang.
          </p>
          <div className="backup-actions">
            <button type="button" className="btn btn-primary" onClick={() => void downloadBackup()} disabled={backupBusy || !online}>
              <Download size={18} /> {backupBusy ? 'Tayyorlanmoqda...' : 'Zaxira nusxasini yuklab olish'}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => fileRef.current?.click()} disabled={restoreBusy || !online}>
              <Upload size={18} /> {restoreBusy ? 'Tiklanmoqda...' : 'Zaxiradan tiklash'}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label="Zaxira faylini tanlash"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                e.target.value = '';
                void handleRestoreFile(file);
              }}
            />
          </div>
          <div className="last-backup">
            <Clock size={15} />
            <span>Oxirgi zaxira: <strong>{lastBackupAt ? formatDateTime(lastBackupAt) : 'hali olinmagan'}</strong></span>
          </div>
          <div className="notice notice-info compact">
            <Info size={17} />
            <span>Zaxiradan tiklash barcha mavjud ma'lumotlarni almashtiradi. Avval joriy holatdan ham zaxira olib qo'yish tavsiya etiladi.</span>
          </div>
        </div>

        <div className="card settings-card">
          <div className="settings-card-head">
            <div className="settings-icon tone-green"><Sparkles size={22} /></div>
            <div>
              <h3>Boshlang'ich ma'lumotlar</h3>
              <p>Namuna yuklash yoki bo'sh bazadan boshlash</p>
            </div>
          </div>
          <div className="data-action-row">
            <div>
              <strong>Namuna ma'lumotlarni yuklash</strong>
              <span>8 ta tayyor kategoriya va 18 ta o'zbekcha mahsulot qo'shiladi. Faqat bo'sh bazada ishlaydi.</span>
            </div>
            <button type="button" className="btn btn-outline-green" onClick={() => void loadDemo()} disabled={demoBusy || !online || activeProducts.length > 0 || businessRecords > 0}>
              <Sparkles size={17} /> {demoBusy ? 'Yuklanmoqda...' : 'Namuna yuklash'}
            </button>
          </div>
          {businessRecords > 0 && (
            <p className="settings-text small">Namuna yuklash uchun avval biznes ma'lumotlarini tozalang.</p>
          )}
          <div className="data-action-row danger-zone">
            <div>
              <strong>Biznes ma'lumotlarini tozalash</strong>
              <span>Mahsulot, savdo, mijoz, xarajat va ombor harakatlari o'chiriladi. Xodimlar va sozlamalar qoladi.</span>
            </div>
            <button type="button" className="btn btn-danger-outline" onClick={() => void clearBusinessData()} disabled={clearBusy || !online || businessRecords === 0}>
              <Trash2 size={17} /> {clearBusy ? 'Tozalanmoqda...' : 'Tozalash'}
            </button>
          </div>
          <div className="notice notice-info compact">
            <RotateCcw size={17} />
            <span>Bo'sh bazadan boshlash uchun biznes ma'lumotlarini tozalang — shundan so'ng mahsulotlarni o'zingiz qo'shasiz.</span>
          </div>
        </div>

        <div className="card settings-card">
          <div className="settings-card-head">
            <div className="settings-icon tone-blue"><Globe size={22} /></div>
            <div>
              <h3>Interfeys tili</h3>
              <p>Tilni tanlang — barcha menyu, tugma va hisobotlar shu tilda ko'rinadi.</p>
            </div>
          </div>
          <div className="lang-options">
            {LANGS.map((l) => (
              <button
                key={l.code}
                type="button"
                className={`lang-option${lang === l.code ? ' active' : ''}`}
                onClick={() => {
                  setLang(l.code);
                  void setMeta('language', l.code);
                  toast(`Til o'zgartirildi: ${l.label}`, 'success');
                }}
              >
                <strong>{l.short}</strong>
                <span>{l.label}</span>
                {lang === l.code && <Check size={16} />}
              </button>
            ))}
          </div>
          <div className="notice notice-info compact">
            <Info size={17} />
            <span>Tanlangan til shu qurilmada saqlanadi. Hisobotlar ham shu tilda tayyorlanadi.</span>
          </div>
        </div>

        <div className="card settings-card span-2">
          <div className="settings-card-head">
            <div className="settings-icon tone-blue"><MessageCircle size={22} /></div>
            <div>
              <h3>Telegram hisoboti</h3>
              <p>Kunlik hisobotni Telegram orqali avtomatik yuboring</p>
            </div>
          </div>
          {!online && (
            <div className="notice notice-warning compact">
              <WifiOff size={17} />
              <span>Telegram sozlamalari uchun internet aloqasi kerak.</span>
            </div>
          )}
          <form onSubmit={saveTelegram} className="form-stack">
            <div className="form-grid-2">
              <label className="field">
                <span>Bot token</span>
                <input
                  className="input"
                  type="password"
                  value={tgToken}
                  onChange={(e) => setTgToken(e.target.value)}
                  placeholder={tg?.hasToken ? 'Bot token saqlangan. O\'zgartirish uchun yangi token kiriting.' : 'BotFather bergan token'}
                  autoComplete="off"
                  spellCheck={false}
                />
                <small className="field-hint">Bot token faqat serverda saqlanadi va boshqa qurilmalarga yuborilmaydi.</small>
              </label>
              <label className="field">
                <span>Chat ID</span>
                <input
                  className="input"
                  value={tgChatId}
                  onChange={(e) => setTgChatId(e.target.value)}
                  placeholder="Masalan: 123456789 yoki @kanal_nomi"
                  autoComplete="off"
                  spellCheck={false}
                />
                <small className="field-hint">Shaxsiy chat, guruh yoki kanal ID si.</small>
              </label>
              <label className="field">
                <span>Yuborish vaqti (Toshkent)</span>
                <select className="input" value={tgHour} onChange={(e) => setTgHour(e.target.value)}>
                  {Array.from({ length: 24 }, (_, i) => (
                    <option key={i} value={String(i)}>{String(i).padStart(2, '0')}:00</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Hisobot tili</span>
                <select className="input" value={tgLang} onChange={(e) => setTgLang(e.target.value as 'uz' | 'ru' | 'en')}>
                  {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                </select>
              </label>
            </div>
            <label className="checkbox-inline">
              <input type="checkbox" checked={tgEnabled} onChange={(e) => setTgEnabled(e.target.checked)} />
              <span>Telegram hisobotini yoqish</span>
            </label>
            {tg?.lastSentDate && (
              <p className="field-hint">Oxirgi yuborilgan sana: <strong>{tg.lastSentDate}</strong></p>
            )}
            {tgError && <div className="form-error" role="alert">{tgError}</div>}
            <div className="tg-actions">
              <button type="submit" className="btn btn-primary" disabled={Boolean(tgBusy) || !online}>
                <Check size={18} /> {tgBusy === 'save' ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => void telegramAction('test', "Sinov xabari yuborildi.")} disabled={Boolean(tgBusy) || !online || !tg?.hasToken}>
                <Send size={17} /> Sinov xabari yuborish
              </button>
              <button type="button" className="btn btn-outline" onClick={() => void telegramAction('send-now', "Kunlik hisobot yuborildi.")} disabled={Boolean(tgBusy) || !online || !tg?.hasToken}>
                <Send size={17} /> Hozir yuborish
              </button>
              {tg?.hasToken && (
                <button type="button" className="btn btn-danger-outline" onClick={() => void disconnectTelegram()} disabled={Boolean(tgBusy) || !online}>
                  <Trash2 size={17} /> Ulanishni o'chirish
                </button>
              )}
            </div>
          </form>
          <div className="notice notice-info compact">
            <Info size={17} />
            <span><strong>Qanday ulanish kerak?</strong> Telegramda @BotFather orqali bot yarating, tokenni oling, botga /start yozing, chat ID ni (masalan @userinfobot dan) oling va shu yerga kiriting. Kunlik hisobot har kuni belgilangan vaqtda yuboriladi.</span>
          </div>
        </div>

        <div className="card settings-card">
          <div className="settings-card-head">
            <div className="settings-icon tone-green"><GitBranch size={22} /></div>
            <div>
              <h3>Filiallar</h3>
              <p>Ko'p filialli boshqaruv</p>
            </div>
          </div>
          <p className="settings-text">
            Bir nechta do'kon filialini qo'shing, har bir filial uchun alohida savdo va hisobot yuriting. Faol filialni yuqoridagi menyudan almashtirasiz.
          </p>
          <div className="security-box">
            <div>
              <strong>{data.branches.filter((b) => !b.deletedAt).length} ta filial</strong>
              <span>Faol: {data.branches.filter((b) => !b.deletedAt && b.isActive).length} ta</span>
            </div>
          </div>
          <Link to="/branches" className="btn btn-outline">
            <GitBranch size={18} /> Filiallarni boshqarish
          </Link>
        </div>

        <div className="card settings-card">
          <div className="settings-card-head">
            <div className="settings-icon tone-violet"><DatabaseBackup size={22} /></div>
            <div>
              <h3>Qurilmadagi avtomatik zaxira</h3>
              <p>Internet bo'lmasa ham ma'lumot saqlanadi</p>
            </div>
          </div>
          <p className="settings-text">
            Har kuni qurilmada avtomatik zaxira nusxasi saqlanadi (oxirgi 5 tasi). Internet yo'qolganda ham ma'lumot yo'qolmaydi.
          </p>
          <div className="backup-actions">
            <button type="button" className="btn btn-primary" onClick={() => void createLocalBackupNow()} disabled={localBackupBusy}>
              <DatabaseBackup size={18} /> {localBackupBusy ? 'Saqlanmoqda...' : 'Hozir zaxira olish'}
            </button>
            {localBackups.length > 0 && (
              <button type="button" className="btn btn-outline" onClick={() => void downloadLocalBackup(localBackups[0].id)}>
                <Download size={18} /> Oxirgi nusxani yuklab olish
              </button>
            )}
          </div>
          <div className="last-backup">
            <Clock size={15} />
            <span>Oxirgi mahalliy zaxira: <strong>{lastLocalBackupAt ? formatDateTime(lastLocalBackupAt) : 'hali olinmagan'}</strong></span>
          </div>
          {localBackups.length > 0 && (
            <ul className="local-backup-list">
              {localBackups.slice(0, 3).map((b) => (
                <li key={b.id}>
                  <span><Smartphone size={14} /> {b.label}</span>
                  <button type="button" className="link-btn" onClick={() => void downloadLocalBackup(b.id)}>
                    <Download size={14} /> Yuklab olish
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card settings-card">
          <div className="settings-card-head">
            <div className="settings-icon tone-slate"><Info size={22} /></div>
            <div>
              <h3>Tizim haqida</h3>
              <p>Ilova versiyasi va texnik ma'lumotlar</p>
            </div>
          </div>
          <ul className="about-list">
            <li><span>Ilova</span><strong>Universal do'kon menejeri</strong></li>
            <li><span>Versiya</span><strong>2.0.0</strong></li>
            <li><span>Asosiy valyuta</span><strong>O'zbekiston so'mi (UZS)</strong></li>
            <li><span>Ma'lumotlar bazasi</span><strong><Database size={14} /> Cloudflare D1 (serverda doimiy)</strong></li>
            <li><span>Mahalliy baza</span><strong>IndexedDB (oflayn ishlash uchun)</strong></li>
            <li><span>Sinxronlash</span><strong>Avtomatik, har 25 soniyada va internet qaytganda</strong></li>
            <li><span>Interfeys tili</span><strong>O'zbek (lotin), Русский, English</strong></li>
            <li><span>Filiallar</span><strong>Ko'p filialli boshqaruv va alohida hisobotlar</strong></li>
            <li><span>Telegram</span><strong>Kunlik avtomatik hisobot</strong></li>
          </ul>
        </div>
      </div>
    </div>
  );
}
