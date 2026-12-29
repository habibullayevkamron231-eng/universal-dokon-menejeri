import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Store,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LANGS, useI18n } from '../lib/i18n';

type Mode = 'login' | 'register';

export function LoginPage() {
  const { login, register, online, pendingCount } = useApp();
  const { lang, setLang } = useI18n();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('login');
  const [storeName, setStoreName] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [contact, setContact] = useState('');

  // Parolni unutgan xodim uchun administrator aloqasini serverdan olamiz.
  // Login kiritilganda o'sha xodimning do'koni aloqasi qaytariladi, aks holda do'konning umumiy aloqasi.
  useEffect(() => {
    if (mode !== 'login') return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const q = username.trim();
      fetch(`/api/public/contact${q ? `?username=${encodeURIComponent(q)}` : ''}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((res: { contact?: string } | null) => {
          if (!cancelled) setContact(String(res?.contact ?? ''));
        })
        .catch(() => undefined);
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, mode]);

  const contactHref = (value: string): string => {
    const v = value.trim();
    if (v.startsWith('@')) return `https://t.me/${v.slice(1)}`;
    if (/^https?:\/\//i.test(v)) return v;
    if (/(^|\/)t\.me\//i.test(v)) return `https://${v.replace(/^https?:\/\//i, '')}`;
    if (/^[+\d][\d\s\-()]{4,}$/.test(v)) return `tel:${v.replace(/[^\d+]/g, '')}`;
    return '';
  };

  const switchMode = (next: Mode) => {
    if (loading || next === mode) return;
    setMode(next);
    setError('');
    setPassword('');
    setConfirmPassword('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'register') {
      if (!storeName.trim() || !name.trim() || !username.trim() || !password) {
        setError("Barcha maydonlarni to'ldiring.");
        return;
      }
      if (password.length < 6) {
        setError("Parol kamida 6 belgidan iborat bo'lishi kerak.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Parollar mos kelmadi. Qayta tekshirib kiriting.");
        return;
      }
      setLoading(true);
      try {
        await register(storeName, name, username, password);
        navigate('/', { replace: true });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Ro'yxatdan o'tib bo'lmadi.");
      } finally {
        setLoading(false);
      }
      return;
    }
    if (!username.trim() || !password) {
      setError('Login va parolni kiriting.');
      return;
    }
    setLoading(true);
    try {
      await login(username, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tizimga kirib bo'lmadi.");
    } finally {
      setLoading(false);
    }
  };

  const isRegister = mode === 'register';

  return (
    <div className="login-page">
      <section className="login-hero">
        <div className="login-hero-top">
          <div className="brand brand-light">
            <div className="brand-logo">
              <Store size={25} />
            </div>
            <div className="brand-text">
              <span>UNIVERSAL</span>
              <strong>DO'KON MENEJERI</strong>
            </div>
          </div>
          <div className="login-lang" role="group" aria-label="Tilni tanlang">
            {LANGS.map((l) => (
              <button
                key={l.code}
                type="button"
                className={`login-lang-btn${lang === l.code ? ' active' : ''}`}
                onClick={() => setLang(l.code)}
                title={l.label}
              >
                {l.short}
              </button>
            ))}
          </div>
        </div>
        <div className="login-hero-body">
          <span className="hero-kicker">Do'kon boshqaruv tizimi</span>
          <h1>
            Do'koningizni <em>bitta joydan</em> oson boshqaring.
          </h1>
          <p>
            Savdo, ombor, mijozlar, xodimlar va moliyaviy hisobotlar — hammasi bitta sodda va ishonchli tizimda.
          </p>
          <ul className="hero-features">
            <li>
              <span className="hero-feature-icon"><ShoppingCart size={20} /></span>
              <div>
                <strong>Tez savdo kassasi</strong>
                <span>Shtrix-kod orqali sotish, naqd, karta va aralash to'lov.</span>
              </div>
            </li>
            <li>
              <span className="hero-feature-icon"><WifiOff size={20} /></span>
              <div>
                <strong>Internetsiz ham ishlaydi</strong>
                <span>Savdolar qurilmada saqlanadi, internet qaytganda avtomatik yuboriladi.</span>
              </div>
            </li>
            <li>
              <span className="hero-feature-icon"><BarChart3 size={20} /></span>
              <div>
                <strong>Aniq hisobotlar</strong>
                <span>Kunlik, haftalik va oylik tushum, xarajat va sof foyda.</span>
              </div>
            </li>
            <li>
              <span className="hero-feature-icon"><ShieldCheck size={20} /></span>
              <div>
                <strong>Xavfsiz kirish</strong>
                <span>Har bir xodim uchun alohida login, parol va huquqlar.</span>
              </div>
            </li>
          </ul>
        </div>
        <div className="login-hero-footer">
          <span>O'zbekiston so'mi (UZS)</span>
          <span className="dot-sep">•</span>
          <span>Telefon, planshet va kompyuter uchun</span>
        </div>
      </section>

      <section className="login-panel">
        <form className="login-card" onSubmit={submit}>
          <div className="login-card-brand">
            <div className="brand-logo">
              <Store size={22} />
            </div>
            <div className="brand-text dark">
              <span>UNIVERSAL</span>
              <strong>DO'KON MENEJERI</strong>
            </div>
          </div>
          <div className="login-lang login-card-lang" role="group" aria-label="Tilni tanlang">
            {LANGS.map((l) => (
              <button
                key={l.code}
                type="button"
                className={`login-lang-btn${lang === l.code ? ' active' : ''}`}
                onClick={() => setLang(l.code)}
                title={l.label}
              >
                {l.short}
              </button>
            ))}
          </div>
          <h2>{isRegister ? "Do'kon ochish" : 'Tizimga kirish'}</h2>
          <p className="login-sub">
            {isRegister
              ? "Do'kon nomi va administrator ma'lumotlarini kiriting."
              : 'Xodim logini va parolingizni kiriting.'}
          </p>

          <div className="login-tabs" role="tablist" aria-label="Kirish yoki ro'yxatdan o'tish">
            <button
              type="button"
              role="tab"
              aria-selected={!isRegister}
              className={`login-tab${!isRegister ? ' active' : ''}`}
              onClick={() => switchMode('login')}
            >
              Kirish
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isRegister}
              className={`login-tab${isRegister ? ' active' : ''}`}
              onClick={() => switchMode('register')}
            >
              Ro'yxatdan o'tish
            </button>
          </div>

          {!online && (
            <div className="notice notice-warning">
              <WifiOff size={18} />
              <span>
                Internet yo'q. Avval shu qurilmada onlayn kirgan xodim login-paroli bilan kirishi mumkin.
              </span>
            </div>
          )}
          {!isRegister && pendingCount > 0 && (
            <div className="notice notice-info">
              <span>{pendingCount} ta sinxronlanmagan amal bor. Tizimga kirgach avtomatik yuboriladi.</span>
            </div>
          )}

          {isRegister && (
            <>
              <label className="field">
                <span>Do'kon nomi</span>
                <input
                  className="input"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="Masalan: Dilnoza market"
                  maxLength={100}
                  disabled={loading}
                />
              </label>
              <label className="field">
                <span>To'liq ism</span>
                <input
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Masalan: Dilnoza Rahimova"
                  maxLength={100}
                  disabled={loading}
                />
              </label>
            </>
          )}

          <label className="field">
            <span>Login</span>
            <input
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={isRegister ? 'Masalan: dilnoza' : 'Masalan: admin'}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              disabled={loading}
            />
            {isRegister && (
              <small className="field-hint">Faqat lotin harflari, raqamlar, nuqta, chiziqcha. 3-32 belgi.</small>
            )}
          </label>
          <label className="field">
            <span>Parol</span>
            <div className="input-with-btn">
              <input
                className="input"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isRegister ? 'Kamida 6 belgi' : 'Parolingiz'}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                disabled={loading}
              />
              <button
                type="button"
                className="input-icon-btn"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Parolni yashirish' : "Parolni ko'rsatish"}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          {isRegister && (
            <label className="field">
              <span>Parolni tasdiqlash</span>
              <input
                className="input"
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Parolni qayta kiriting"
                autoComplete="new-password"
                disabled={loading}
              />
            </label>
          )}

          {error && <div className="form-error login-error" role="alert">{error}</div>}

          <button type="submit" className="btn btn-primary btn-lg login-submit" disabled={loading}>
            {loading ? <Loader2 size={20} className="spin" /> : isRegister ? <UserPlus size={20} /> : <LogIn size={20} />}
            {loading ? (isRegister ? "Ochilmoqda..." : 'Kirilmoqda...') : isRegister ? "Do'konni ochish" : 'Kirish'}
          </button>
          {isRegister ? (
            <p className="login-help">
              Ro'yxatdan o'tgach, siz o'z do'koningizning administratori bo'lasiz. Xodimlarni keyin «Xodimlar» bo'limida qo'shasiz.
            </p>
          ) : (
            <>
              <p className="login-help">
                Login yoki parolni eslay olmayapsizmi? Administrator bilan bog'laning.
              </p>
              <p className="login-help login-contact">
                Aloqa uchun:{' '}
                <a href="https://t.me/HABIBULLAYEW_K" target="_blank" rel="noopener noreferrer">
                  <strong>@HABIBULLAYEW_K</strong>
                </a>
              </p>
              {contact && contact !== '@HABIBULLAYEW_K' && (
                <p className="login-help login-contact">
                  Administrator aloqasi:{' '}
                  {contactHref(contact) ? (
                    <a href={contactHref(contact)} target="_blank" rel="noopener noreferrer">
                      <strong>{contact}</strong>
                    </a>
                  ) : (
                    <strong>{contact}</strong>
                  )}
                </p>
              )}
              <a className="android-download" href="/downloads/universal-dokon-menejeri-2.0.0.apk" download>
                <Smartphone size={16} /> Android ilovasi (APK) v2.0.0 — yuklab olish
              </a>
              <p className="login-help">Telefonga o'rnatish uchun yuklab oling.</p>
            </>
          )}
        </form>
      </section>
    </div>
  );
}
