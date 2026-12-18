import React from 'react';
import { Palette } from 'lucide-react';
import { THEMES, useTheme } from '../context/ThemeContext';

/**
 * Переключатель направлений оформления.
 * `sidebar` — панель в сайдбаре, `compact` — иконка для мобильного хедера,
 * `floating` — неприметная кнопка на публичных страницах.
 */
export function ThemeSwitch({
  variant = 'sidebar',
}: {
  variant?: 'sidebar' | 'compact' | 'floating' | 'cover';
}) {
  const { theme, setTheme } = useTheme();
  const next = theme === 'velvet' ? 'atelier' : 'velvet';

  if (variant === 'compact' || variant === 'floating' || variant === 'cover') {
    const label = `Тема «${theme === 'velvet' ? 'Velvet' : 'Atelier'}». Переключить на «${
      next === 'velvet' ? 'Velvet' : 'Atelier'
    }»`;
    return (
      <button
        type="button"
        onClick={() => setTheme(next)}
        aria-label={label}
        title={label}
        className={
          variant === 'compact'
            ? 'p-2 rounded-lg transition-colors cursor-pointer text-ink-muted hover:text-accent hover:bg-accent-soft'
            : variant === 'cover'
              ? 'fixed top-5 right-5 sm:top-6 sm:right-6 z-40 w-10 h-10 grid place-items-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-md hover:bg-white/20 transition-colors cursor-pointer'
              : 'fixed bottom-4 right-4 z-40 w-11 h-11 grid place-items-center rounded-full bg-surface border border-line-strong shadow-lg text-accent hover:bg-accent-soft transition-colors cursor-pointer'
        }
      >
        <Palette className="w-4 h-4" />
      </button>
    );
  }

  return (
    <div className="px-0.5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] sidebar-item mb-1.5 px-2.5">
        Оформление
      </div>
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl theme-switch-track" role="group" aria-label="Оформление интерфейса">
        {THEMES.map((t) => {
          const active = t.id === theme;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTheme(t.id)}
              aria-pressed={active}
              title={t.hint}
              className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                active ? 'sidebar-item-active' : 'sidebar-item'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
