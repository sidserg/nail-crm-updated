import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { X, CheckCircle2, AlertCircle } from 'lucide-react';
import { STATUS_META } from '../lib/utils';

type ToastType = 'ok' | 'err';

interface ToastItem {
  id: string;
  text: string;
  type: ToastType;
}

const ToastCtx = createContext<(text: string, type?: ToastType) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const push = useCallback((text: string, type: ToastType = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 3600);
  }, []);

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-50 flex flex-col gap-2 max-w-sm pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium transition-all ${
              t.type === 'err'
                ? 'bg-[#2b1512] text-white border-[#5a2a1f]'
                : 'bg-[#2d122b] text-white border-[#7a2f4f]'
            }`}
          >
            {t.type === 'err' ? (
              <AlertCircle className="w-4 h-4 text-[#fda4af] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    restoreFocusRef.current = document.activeElement as HTMLElement | null;

    const focusable = () => {
      const root = panelRef.current;
      if (!root) return [] as HTMLElement[];
      return Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
    };

    // Фокусируем сам диалог: автофокус на первом поле открывал,
    // например, выпадающий список клиентов поверх формы.
    panelRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      // Удерживаем фокус внутри диалога
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const activeEl = document.activeElement as HTMLElement | null;
      if (!e.shiftKey && activeEl === last) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && (activeEl === first || !panelRef.current?.contains(activeEl))) {
        e.preventDefault();
        last.focus();
      }
    };

    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      restoreFocusRef.current?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#241322]/45 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`bg-surface w-full focus:outline-none ${
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'
        } rounded-t-3xl sm:rounded-2xl shadow-[0_30px_80px_-40px_rgba(35,17,32,0.5)] border border-line max-h-[92vh] overflow-y-auto p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]`}
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-line-strong mx-auto -mt-1 mb-3" aria-hidden="true" />
        <div className="flex items-center justify-between gap-4 pb-4 mb-4 border-b hairline">
          <h3 className="text-[17px] font-bold text-ink">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-ink-muted hover:text-ink hover:bg-accent-soft transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Spinner() {
  return (
    <div className="flex items-center justify-center py-8">
      <div className="w-7 h-7 rounded-full border-3 border-line-strong border-t-rose-600 animate-spin" />
    </div>
  );
}

export function PageLoading() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[260px] gap-3">
      <div className="w-8 h-8 rounded-full border-3 border-line-strong border-t-rose-600 animate-spin" />
      <span className="text-xs font-medium text-ink-muted">Загрузка данных…</span>
    </div>
  );
}

export function Empty({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6 rounded-2xl bg-accent-soft border border-dashed border-line-strong">
      <p className="text-[13px] text-ink-soft max-w-md">{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 w-full">
      <label className="text-xs font-semibold text-ink-soft">{label}</label>
      {children}
      {hint && <span className="text-xs text-ink-muted">{hint}</span>}
    </div>
  );
}

export function StatusLabel({ status }: { status: string }) {
  const meta = STATUS_META[status] || {
    label: status,
    bg: 'bg-neutral-soft',
    text: 'text-slate-700',
    border: 'border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${meta.bg} ${meta.text} ${meta.border}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export const INPUT_CLS =
  'w-full px-3.5 py-2.5 rounded-xl bg-surface border border-line-strong text-sm text-ink placeholder:text-ink-muted/70 hover:border-line-strong focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors';

export const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl brand-gradient hover:brightness-[1.08] text-white text-sm font-semibold shadow-[0_6px_16px_-8px_rgba(225,29,72,0.7)] hover:shadow-[0_10px_22px_-10px_rgba(225,29,72,0.75)] active:scale-[0.99] disabled:opacity-45 disabled:pointer-events-none disabled:shadow-none transition-all whitespace-nowrap shrink-0 cursor-pointer';

export const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-surface hover:bg-accent-soft text-accent-strong border border-line-strong hover:border-line-strong text-sm font-semibold active:scale-[0.99] disabled:opacity-45 disabled:pointer-events-none transition-all whitespace-nowrap shrink-0 cursor-pointer';

export const BTN_GHOST =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-ink-soft hover:text-ink hover:bg-accent-soft-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer';

export const BTN_DANGER =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-surface hover:bg-red-50 text-red-700 border border-red-200 hover:border-red-300 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer';

// ==================== Layout & Metric Primitives ====================

/** Заголовок страницы: единая типографическая шкала на всех экранах */
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink leading-tight">{title}</h1>
        {subtitle && <p className="text-xs sm:text-[13px] text-ink-muted mt-1 max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

type StatTone = 'neutral' | 'brand' | 'success' | 'violet';

const STAT_TONES: Record<StatTone, { chip: string; value: string; rule: string }> = {
  neutral: { chip: 'bg-accent-soft text-accent-strong', value: 'text-ink', rule: 'bg-line-strong' },
  brand: { chip: 'bg-accent-soft text-accent', value: 'text-accent-strong', rule: 'bg-accent' },
  success: { chip: 'bg-emerald-50 text-emerald-600', value: 'text-emerald-700', rule: 'bg-emerald-500' },
  violet: {
    chip: 'bg-secondary-soft text-secondary-strong',
    value: 'text-secondary-strong',
    rule: 'bg-secondary',
  },
};

/**
 * Единая карточка метрики. Раньше на каждом экране были свои комбинации
 * пастельных и залитых карточек — теперь один компонент и 4 тона.
 */
export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'neutral',
  className = '',
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: StatTone;
  className?: string;
}) {
  const t = STAT_TONES[tone];
  return (
    <div className={`card px-4 py-3.5 flex flex-col gap-1.5 relative overflow-hidden ${className}`}>
      <span className={`absolute inset-x-0 top-0 h-[2px] ${t.rule} opacity-70`} aria-hidden="true" />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted">
          {label}
        </span>
        {icon && (
          <span className={`w-7 h-7 rounded-lg grid place-items-center shrink-0 ${t.chip}`}>{icon}</span>
        )}
      </div>
      <div className={`font-mono-num text-xl sm:text-2xl font-bold leading-none ${t.value}`}>{value}</div>
      {hint && <div className="text-[11px] text-ink-muted truncate">{hint}</div>}
    </div>
  );
}

/** Секция с заголовком внутри карточки — одинаковые отступы везде */
export function SectionCard({
  title,
  aside,
  children,
  className = '',
  bodyClassName = '',
}: {
  title?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || aside) && (
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b hairline">
          {title && <h2 className="text-[15px] font-bold text-ink">{title}</h2>}
          {aside}
        </header>
      )}
      <div className={`px-5 sm:px-6 py-4 sm:py-5 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

/** Сегментированный переключатель (периоды, фильтры) */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface border border-line-strong"
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            type="button"
            onClick={() => onChange(o.value)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              active ? 'brand-gradient text-white shadow-sm' : 'text-ink-soft hover:bg-accent-soft'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// ==================== Skeleton Loaders ====================

const SHIMMER = 'animate-pulse rounded bg-skeleton';

/** Скелетон полосы метрик — повторяет StatCard */
export function SkeletonStats({ count = 4, className = '' }: { count?: number; className?: string }) {
  // классы перечислены статически: Tailwind не собирает динамические строки
  const cols = count > 3 ? 'grid-cols-2 md:grid-cols-4' : 'grid-cols-2 md:grid-cols-3';
  return (
    <div className={`grid ${cols} gap-2.5 sm:gap-3 ${className}`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card px-4 py-3.5 space-y-2">
          <div className={`h-2.5 w-2/3 ${SHIMMER}`} />
          <div className={`h-5 w-1/2 ${SHIMMER}`} />
        </div>
      ))}
    </div>
  );
}

/** Скелетон мобильного списка записей */
export function SkeletonAgenda({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className={`w-[52px] h-[62px] rounded-2xl ${SHIMMER}`} />
        ))}
      </div>
      <div className="space-y-2">
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="card p-3 flex items-center gap-3">
            <div className="w-[62px] space-y-1.5">
              <div className={`h-3 w-full ${SHIMMER}`} />
              <div className={`h-2 w-2/3 ${SHIMMER}`} />
            </div>
            <div className="flex-1 space-y-1.5">
              <div className={`h-3.5 w-2/3 ${SHIMMER}`} />
              <div className={`h-2.5 w-1/2 ${SHIMMER}`} />
            </div>
            <div className={`h-3.5 w-12 ${SHIMMER}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Скелетон недельной сетки календаря */
export function SkeletonCalendar() {
  return (
    <div className="card overflow-hidden">
      <div className="grid grid-cols-[60px_repeat(7,1fr)] border-b hairline">
        <div className="bg-accent-soft" />
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="px-3 py-3 space-y-1.5">
            <div className={`h-2 w-6 mx-auto ${SHIMMER}`} />
            <div className={`h-4 w-8 mx-auto ${SHIMMER}`} />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[60px_repeat(7,1fr)]">
        {Array.from({ length: 10 }).map((_, row) => (
          <React.Fragment key={row}>
            <div className="border-r hairline h-12 flex justify-end pr-2 pt-1.5">
              {row % 2 === 0 && <div className={`h-2.5 w-8 ${SHIMMER}`} />}
            </div>
            {Array.from({ length: 7 }).map((_, col) => (
              <div key={col} className="h-12 border-b border-line border-r last:border-r-0 relative">
                {(row + col) % 4 === 0 && row % 2 === 1 && (
                  <div className={`absolute inset-x-1 top-1 h-9 ${SHIMMER}`} />
                )}
              </div>
            ))}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}


/**
 * Общий скелетон для загрузки списков
 * @param count - количество элементов для отображения
 * @param className - дополнительные классы
 */
export function SkeletonList({ count = 3, className = '' }: { count?: number; className?: string }) {
  return (
    <div className={`space-y-4 ${className}`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="animate-pulse">
          <div className="h-4 bg-skeleton rounded w-3/4 mb-2" />
          <div className="h-3 bg-skeleton rounded w-1/2" />
        </div>
      ))}
    </div>
  );
}

/**
 * Скелетон для карточек клиентов
 */
export function SkeletonClientList({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="animate-pulse">
          <div className="flex items-center gap-3 p-4 bg-accent-soft rounded-2xl border border-line">
            <div className="w-10 h-10 rounded-xl bg-skeleton" />
            <div className="flex-1 space-y-1.5">
              <div className="h-4 bg-skeleton rounded w-2/3" />
              <div className="h-3 bg-skeleton rounded w-1/3" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Скелетон графика: ось Y, сетка и столбики — как у настоящей диаграммы */
export function SkeletonChart({ rows = 5 }: { rows?: number }) {
  const heights = [46, 62, 38, 74, 55, 83, 44, 68, 30, 58];
  return (
    <div className="card p-5 sm:p-6">
      <div className={`h-4 w-1/4 ${SHIMMER} mb-5`} />
      <div className="flex gap-3">
        <div className="w-10 shrink-0 flex flex-col justify-between py-1">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className={`h-2 w-8 ${SHIMMER}`} />
          ))}
        </div>
        <div className="flex-1 flex items-end gap-1.5 h-44">
          {heights.map((h, i) => (
            <div key={i} className={`flex-1 ${SHIMMER}`} style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Скелетон тепловой карты месяца */
export function SkeletonHeatmap({ rows = 5 }: { rows?: number }) {
  return (
    <div className="card p-4 sm:p-6 space-y-3">
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className={`h-2.5 w-6 mx-auto ${SHIMMER}`} />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, row) => (
        <div key={row} className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {Array.from({ length: 7 }).map((_, col) => (
            <div key={col} className={`h-14 sm:h-[74px] rounded-xl ${SHIMMER}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Скелетон для таблицы аналитики
 */
export function SkeletonAnalyticsTable({ rows = 7 }: { rows?: number }) {
  return (
    <div className="rounded-3xl bg-surface border border-line p-6">
      <div className="h-4 bg-skeleton rounded w-1/4 mb-4" />
      <div className="divide-y divide-rose-100">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="py-3 flex items-center justify-between gap-4 animate-pulse">
            <div className="space-y-1">
              <div className="h-4 bg-skeleton rounded w-32" />
              <div className="h-3 bg-skeleton rounded w-20" />
            </div>
            <div className="w-16 h-4 bg-skeleton rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

// ==================== Lazy Image Component ====================

interface LazyImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  /** Альтернативный текст */
  alt: string;
  /** Загружаемый src */
  src: string;
  /** Placeholder изображения (опционально) */
  placeholderSrc?: string;
  /** Классы стейджа загрузки */
  loadingClassName?: string;
  /** Классы загруженного изображения */
  loadedClassName?: string;
  /** Callback при загрузке изображения */
  onLoad?: () => void;
}

export function LazyImage({
  src,
  alt,
  placeholderSrc,
  className = '',
  loadingClassName = 'bg-accent-soft-2 animate-pulse',
  loadedClassName = '',
  onLoad,
  ...props
}: LazyImageProps) {
  const [loaded, setLoaded] = useState(false);
  const defaultPlaceholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" fill="%23f3f4f6"%3E%3C/svg%3E';
  const [currentSrc, setCurrentSrc] = useState(placeholderSrc || defaultPlaceholder);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      setCurrentSrc(src);
      setLoaded(true);
      onLoad?.();
    };
    img.onerror = () => {
      // Если основное изображение не загрузилось, оставляем placeholder
      console.error(`Failed to load image: ${src}`);
    };
    img.src = src;
  }, [src, onLoad]);

  return (
    <img
      {...props}
      src={currentSrc}
      alt={alt}
      className={`transition-all duration-300 ${
        loaded ? loadedClassName : loadingClassName
      } ${className}`}
    />
  );
}

/**
 * Компонент для ленивой загрузки изображений в списке
 */
export function LazyImageSkeleton({
  src,
  alt,
  aspectRatio = 16 / 9,
  className = '',
}: {
  src: string;
  alt: string;
  aspectRatio?: number;
  className?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  const [currentSrc, setCurrentSrc] = useState('');

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      setCurrentSrc(src);
      setLoaded(true);
    };
    img.src = src;
  }, [src]);

  const placeholderSrc = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" fill="%23f3f4f6"%3E%3C/svg%3E';

  return (
    <div
      className={`overflow-hidden rounded-xl ${className}`}
      style={{ aspectRatio }}
    >
      <img
        src={currentSrc || placeholderSrc}
        alt={alt}
        className={`w-full h-full object-cover transition-all duration-300 ${
          loaded ? 'opacity-100' : 'opacity-70'
        }`}
        onLoad={() => setLoaded(true)}
      />
      {!loaded && <div className="absolute inset-0 bg-accent-soft-2 animate-pulse" />}
    </div>
  );
}
