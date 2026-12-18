import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { api, setToken } from '../lib/api';
import { useToast } from '../components/UI';
import { ThemeSwitch } from '../components/ThemeSwitch';
import scenePortrait480 from '../assets/images/salon-scene-portrait-480.webp';
import scenePortrait640 from '../assets/images/salon-scene-portrait-640.webp';
import scene640 from '../assets/images/salon-scene-640.webp';
import scene1280 from '../assets/images/salon-scene-1280.webp';
import scene1920 from '../assets/images/salon-scene-1920.webp';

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
      <picture>
        {/* На телефоне горизонтальное фото обрезается в полосу — отдаём вертикальный кроп,
            где видно мастера за работой, а не затылок клиентки. */}
        <source
          media="(max-width: 1023px)"
          srcSet={`${scenePortrait480} 480w, ${scenePortrait640} 640w`}
          sizes="100vw"
        />
        <img
          src={scene1920}
          srcSet={`${scene640} 640w, ${scene1280} 1280w, ${scene1920} 1920w`}
          sizes="100vw"
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          decoding="async"
          width={1920}
          height={1081}
          className="absolute inset-0 h-full w-full object-cover object-[45%_30%] lg:object-center"
        />
      </picture>
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(180deg,rgba(21,10,19,0.35)_0%,rgba(21,10,19,0.62)_42%,rgba(21,10,19,0.93)_100%)] lg:bg-[linear-gradient(90deg,rgba(21,10,19,0.95)_0%,rgba(21,10,19,0.9)_18%,rgba(21,10,19,0.68)_36%,rgba(21,10,19,0.26)_56%,rgba(21,10,19,0.05)_80%,rgba(21,10,19,0.32)_100%)]"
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

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1500px] flex-col justify-center gap-7 px-5 pb-10 pt-16 sm:gap-9 sm:px-8 sm:pb-12 sm:pt-20 lg:grid lg:grid-cols-[1fr_minmax(320px,360px)] lg:items-center lg:gap-10 lg:px-14 lg:py-14">
        {/* Левая часть: имя студии, слоган, направления */}
        <div
          className="max-w-[32rem]"
          style={{ textShadow: '0 1px 26px rgba(14,6,13,0.8), 0 1px 3px rgba(14,6,13,0.55)' }}
        >
          <div className="flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.42em] text-white/55">
            <span className="h-px w-8 bg-white/35" aria-hidden="true" />
            CRM-кабинет мастера
          </div>

          <h1 className="mt-4 font-display text-[clamp(1.9rem,6.1vw,3.4rem)] sm:mt-5 font-semibold leading-[0.94] tracking-[-0.01em] text-white">
            {salonName}
            <span className="mt-2 block font-display text-[clamp(1.15rem,4vw,2.1rem)] font-normal italic text-white/65">
              салон, который помнит всё
            </span>
          </h1>

          <p className="mt-4 max-w-[22rem] text-[13px] leading-relaxed text-white/75 sm:mt-5 sm:text-sm">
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
          <div className="rounded-[24px] border border-white/15 bg-white/[0.07] p-5 sm:rounded-[26px] sm:p-8 shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9)] ring-1 ring-inset ring-white/5 backdrop-blur-[26px] backdrop-saturate-150 sm:p-8">
            <div className="mb-4">
              <h2 className="font-display text-xl font-semibold text-white">Вход в кабинет</h2>
            </div>

            <form onSubmit={submit} className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">
                  Логин
                </span>
                <input
                  className="w-full rounded-lg border border-white/15 bg-white/[0.07] px-3 py-2.5 text-[13px] text-white outline-none transition-colors placeholder:text-white/30 focus:border-white/45 focus:bg-white/[0.1]"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  autoFocus
                  autoComplete="username"
                  placeholder="admin"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">
                  Пароль
                </span>
                <span className="relative block">
                  <input
                    className="w-full rounded-lg border border-white/15 bg-white/[0.07] px-3 py-2.5 pr-11 text-[13px] text-white outline-none transition-colors placeholder:text-white/30 focus:border-white/45 focus:bg-white/[0.1]"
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
                className="brand-gradient group mt-1 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-3 text-[13px] font-semibold text-white shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)] transition-transform duration-200 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
              >
                {busy ? 'Входим…' : 'Войти в кабинет'}
                {!busy && (
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                )}
              </button>
            </form>

            {config?.demo && (
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                <span className="text-[10px] leading-relaxed text-white/45">
                  Демо-доступ
                  <span className="ml-1.5 whitespace-nowrap font-mono-num text-white/75">
                    admin&nbsp;/&nbsp;admin123
                  </span>
                </span>
                <button
                  type="button"
                  onClick={fillDemo}
                  className="shrink-0 cursor-pointer rounded-md border border-white/15 px-2 py-1 text-[10px] font-semibold text-white/70 transition-colors hover:border-white/35 hover:text-white"
                >
                  Подставить
                </button>
              </div>
            )}
          </div>

          <Link
            to="/book"
            className="mt-3 flex items-center justify-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.18em] text-white/55 transition-colors hover:text-white"
          >
            Онлайн-запись для клиентов
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}
