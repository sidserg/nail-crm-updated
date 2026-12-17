import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken } from '../lib/api';

export type ThemeName = 'velvet' | 'atelier';

export const THEMES: Array<{ id: ThemeName; label: string; hint: string }> = [
  { id: 'velvet', label: 'Velvet', hint: 'Тёплый тёмный сайдбар, градиенты, крупные радиусы' },
  { id: 'atelier', label: 'Atelier', hint: 'Бумага и терракота, hairline-границы, светлый сайдбар' },
];

const STORAGE_KEY = 'nail-crm-theme';

function readStoredTheme(): ThemeName {
  if (typeof window === 'undefined') return 'velvet';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'velvet' || stored === 'atelier') return stored;
  } catch {
    /* приватный режим — просто идём с дефолтом */
  }
  return 'velvet';
}

function applyTheme(theme: ThemeName) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
}

const ThemeContext = createContext<{ theme: ThemeName; setTheme: (t: ThemeName) => void }>({
  theme: 'velvet',
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>(() => {
    const current = typeof document !== 'undefined' ? document.documentElement.dataset.theme : null;
    return current === 'atelier' || current === 'velvet' ? (current as ThemeName) : readStoredTheme();
  });

  useEffect(() => {
    applyTheme(theme);
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* storage может быть недоступен — тема просто не запомнится */
    }
  }, [theme]);

  // Подтягиваем оформление из профиля (переживает смену устройства и очистку браузера)
  useEffect(() => {
    if (!getToken()) return;
    let cancelled = false;
    api<{ theme?: string }>('/auth/me', { skipCache: true })
      .then((me) => {
        if (cancelled) return;
        if (me?.theme === 'atelier' || me?.theme === 'velvet') {
          setThemeState((prev) => (prev === me.theme ? prev : (me.theme as ThemeName)));
        }
      })
      .catch(() => {
        /* оффлайн или истёкшая сессия — остаёмся на локальном значении */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setTheme = useCallback((t: ThemeName) => {
    setThemeState(t);
    // Сохраняем в профиль; если не авторизованы (страница записи, вход) — молча пропускаем
    if (getToken()) {
      api('/auth/preferences', { method: 'POST', body: { theme: t } }).catch(() => {});
    }
  }, []);

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
