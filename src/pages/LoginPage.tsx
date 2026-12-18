import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { api, setToken } from '../lib/api';
import { useToast } from '../components/UI';
import { ThemeSwitch } from '../components/ThemeSwitch';
import cover480 from '../assets/images/salon-cover-480.webp';
import cover768 from '../assets/images/salon-cover-768.webp';
import cover1024 from '../assets/images/salon-cover-1024.webp';

/**
 * Экран входа — «обложка» студии, а не форма в рамке.
 * Фотография на весь экран, крупная антиква слева, стеклянная карточка входа справа.
 * Акцентный цвет кнопки и подписей берётся из темы, поэтому переключатель Velvet/Atelier
 * меняет настроение экрана, оставаясь на тёмной обложке.
 */
export default function LoginPage() {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [config, setConfig] = useState<{ salon_name: string; demo?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const nav = useNavigate();
  const toast = useToast();

  useEffect(() => {
    api<{ salon_name: string; demo?: boolean }>('/public/config')
      .then(setConfig)
      .catch(() => {});
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api<{ token: string; login: string }>('/auth/login', {
        method: 'POST',
        body: { login, password },
      });
      setToken(res.token);
      nav('/', { replace: true });
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Ошибка входа', 'err');
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = () => {
    setLogin('admin');
    setPassword('admin123');
  };

  const salonName = config?.salon_name || 'Atelier Velvet Nails';

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#150a13] text-white">
      {/* Обложка: фотография и два мягких затемнения — снизу для мобильных, слева для десктопа */}
      <img
        src={cover1024}
        srcSet={`${cover480} 480w, ${cover768} 768w, ${cover1024} 1024w`}
        sizes="100vw"
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        decoding="async"
        width={1024}
        height={1536}
        className="absolute inset-0 h-full w-full object-cover object-[62%_38%] sm:object-[60%_45%] lg:object-center"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(180deg,rgba(21,10,19,0.55)_0%,rgba(21,10,19,0.72)_38%,rgba(21,10,19,0.94)_100%)] lg:bg-[linear-gradient(90deg,rgba(21,10,19,0.94)_0%,rgba(21,10,19,0.74)_38%,rgba(21,10,19,0.28)_70%,rgba(21,10,19,0.45)_100%)]"
      />
      {/* Тонкая «плёночная» зернистость: убирает бандинг на градиенте */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.06] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />

      <ThemeSwitch variant="cover" />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1500px] flex-col justify-center gap-7 px-5 pb-10 pt-16 sm:gap-9 sm:px-8 sm:pb-12 sm:pt-20 lg:grid lg:grid-cols-[1.15fr_minmax(380px,440px)] lg:items-center lg:gap-16 lg:px-16 lg:py-16">
        {/* Левая часть: имя студии, слоган, направления */}
        <div className="max-w-xl">
          <div className="flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.42em] text-white/55">
            <span className="h-px w-8 bg-white/35" aria-hidden="true" />
            CRM-кабинет мастера
          </div>

          <h1 className="mt-4 font-display text-[clamp(2.1rem,8.4vw,4.6rem)] sm:mt-5 font-semibold leading-[0.94] tracking-[-0.01em] text-white">
            {salonName}
            <span className="mt-2 block font-display text-[clamp(1.15rem,4vw,2.1rem)] font-normal italic text-white/65">
              салон, который помнит всё
            </span>
          </h1>

          <p className="mt-4 max-w-md text-[13px] leading-relaxed text-white/60 sm:mt-6 sm:text-sm sm:text-white/65">
            Расписание, база клиентов и финансы — в одном спокойном пространстве. Клиенты
            записываются сами: по ссылке, из соцсетей или по QR-коду на стойке.
          </p>

          <ul className="mt-5 hidden flex-wrap items-center gap-x-7 gap-y-3 text-[11px] font-medium uppercase tracking-[0.18em] text-white/45 sm:mt-8 sm:flex">
            {['Календарь', 'Клиенты', 'Финансы', 'Онлайн-запись'].map((item) => (
              <li key={item} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-1 w-1 rounded-full"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--color-accent) 85%, white)' }}
                />
                {item}
              </li>
            ))}
          </ul>
        </div>

        {/* Правая часть: стеклянная карточка входа */}
        <div className="w-full">
          <div className="rounded-[24px] border border-white/15 bg-white/[0.07] p-5 sm:rounded-[26px] sm:p-8 shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9)] ring-1 ring-inset ring-white/5 backdrop-blur-2xl backdrop-saturate-150 sm:p-8">
            <div className="mb-5 sm:mb-6">
              <h2 className="font-display text-2xl font-semibold text-white">Вход в кабинет</h2>
              <p className="mt-1.5 text-xs text-white/50">
                Логин и пароль мастера или администратора
              </p>
            </div>

            <form onSubmit={submit} className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                  Логин
                </span>
                <input
                  className="w-full rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-sm text-white outline-none transition-colors placeholder:text-white/30 focus:border-white/45 focus:bg-white/[0.1]"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  autoFocus
                  autoComplete="username"
                  placeholder="admin"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                  Пароль
                </span>
                <span className="relative block">
                  <input
                    className="w-full rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 pr-12 text-sm text-white outline-none transition-colors placeholder:text-white/30 focus:border-white/45 focus:bg-white/[0.1]"
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-lg p-2 text-white/45 transition-colors hover:bg-white/10 hover:text-white"
                    aria-label={showPw ? 'Скрыть пароль' : 'Показать пароль'}
                    aria-pressed={showPw}
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </span>
              </label>

              <button
                type="submit"
                disabled={busy || !login || !password}
                className="brand-gradient group mt-2 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-semibold text-white shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)] transition-transform duration-200 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
              >
                {busy ? 'Входим…' : 'Войти в кабинет'}
                {!busy && (
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                )}
              </button>
            </form>

            {config?.demo && (
              <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
                <span className="text-[11px] leading-relaxed text-white/45">
                  Демо-доступ
                  <span className="ml-1.5 whitespace-nowrap font-mono-num text-white/75">
                    admin&nbsp;/&nbsp;admin123
                  </span>
                </span>
                <button
                  type="button"
                  onClick={fillDemo}
                  className="cursor-pointer rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-white/70 transition-colors hover:border-white/35 hover:text-white"
                >
                  Подставить
                </button>
              </div>
            )}
          </div>

          <Link
            to="/book"
            className="mt-4 flex items-center justify-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.18em] text-white/40 transition-colors hover:text-white/80"
          >
            Онлайн-запись для клиентов
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}
