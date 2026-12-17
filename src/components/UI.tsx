import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
      <div className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium transition-all ${
              t.type === 'err'
                ? 'bg-rose-950 text-rose-50 border-rose-800'
                : 'bg-[#2d122b] text-rose-50 border-rose-500/30'
            }`}
          >
            {t.type === 'err' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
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
        className={`bg-white w-full ${
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'
        } rounded-t-3xl sm:rounded-2xl shadow-[0_30px_80px_-40px_rgba(35,17,32,0.5)] border border-[#f0e2e8] max-h-[92vh] overflow-y-auto p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]`}
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-rose-200 mx-auto -mt-1 mb-3" aria-hidden="true" />
        <div className="flex items-center justify-between gap-4 pb-4 mb-4 border-b hairline">
          <h3 className="text-[17px] font-bold text-ink">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-ink-muted hover:text-ink hover:bg-rose-50 transition-colors cursor-pointer"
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
      <div className="w-7 h-7 rounded-full border-3 border-rose-200 border-t-rose-600 animate-spin" />
    </div>
  );
}

export function PageLoading() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[260px] gap-3">
      <div className="w-8 h-8 rounded-full border-3 border-rose-200 border-t-rose-600 animate-spin" />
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
    <div className="flex flex-col items-center justify-center text-center py-10 px-6 rounded-2xl bg-rose-50/40 border border-dashed border-rose-200">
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
    bg: 'bg-slate-100',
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
  'w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#e9d3dd] text-sm text-ink placeholder:text-ink-muted/70 hover:border-[#ddbfcd] focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-colors';

export const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl brand-gradient hover:brightness-[1.08] text-white text-sm font-semibold shadow-[0_6px_16px_-8px_rgba(225,29,72,0.7)] hover:shadow-[0_10px_22px_-10px_rgba(225,29,72,0.75)] active:scale-[0.99] disabled:opacity-45 disabled:pointer-events-none disabled:shadow-none transition-all whitespace-nowrap shrink-0 cursor-pointer';

export const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-rose-50 text-[#7a1533] border border-[#e9d3dd] hover:border-rose-300 text-sm font-semibold active:scale-[0.99] disabled:opacity-45 disabled:pointer-events-none transition-all whitespace-nowrap shrink-0 cursor-pointer';

export const BTN_GHOST =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-ink-soft hover:text-ink hover:bg-rose-100/60 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer';

export const BTN_DANGER =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-white hover:bg-red-50 text-red-700 border border-red-200 hover:border-red-300 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer';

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
  neutral: { chip: 'bg-rose-50 text-[#9f1239]', value: 'text-ink', rule: 'bg-[#f3e4ea]' },
  brand: { chip: 'bg-rose-50 text-rose-600', value: 'text-rose-700', rule: 'bg-rose-500' },
  success: { chip: 'bg-emerald-50 text-emerald-600', value: 'text-emerald-700', rule: 'bg-emerald-500' },
  violet: { chip: 'bg-fuchsia-50 text-fuchsia-600', value: 'text-fuchsia-700', rule: 'bg-fuchsia-500' },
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
      className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-[#e9d3dd]"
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
              active ? 'brand-gradient text-white shadow-sm' : 'text-ink-soft hover:bg-rose-50'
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
          <div className="h-4 bg-rose-200/60 rounded w-3/4 mb-2" />
          <div className="h-3 bg-rose-200/60 rounded w-1/2" />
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
          <div className="flex items-center gap-3 p-4 bg-rose-50/50 rounded-2xl border border-rose-100">
            <div className="w-10 h-10 rounded-xl bg-rose-200/60" />
            <div className="flex-1 space-y-1.5">
              <div className="h-4 bg-rose-200/60 rounded w-2/3" />
              <div className="h-3 bg-rose-200/60 rounded w-1/3" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Скелетон для графиков и статистики
 */
export function SkeletonChart({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-3xl bg-white border border-rose-100 p-6">
      <div className="h-5 bg-rose-200/60 rounded w-1/3 mb-4" />
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="w-24 h-3 bg-rose-200/60 rounded" />
            <div className="flex-1 h-3 bg-rose-200/60 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Скелетон для таблицы аналитики
 */
export function SkeletonAnalyticsTable({ rows = 7 }: { rows?: number }) {
  return (
    <div className="rounded-3xl bg-white border border-rose-100 p-6">
      <div className="h-4 bg-rose-200/60 rounded w-1/4 mb-4" />
      <div className="divide-y divide-rose-100">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="py-3 flex items-center justify-between gap-4 animate-pulse">
            <div className="space-y-1">
              <div className="h-4 bg-rose-200/60 rounded w-32" />
              <div className="h-3 bg-rose-200/60 rounded w-20" />
            </div>
            <div className="w-16 h-4 bg-rose-200/60 rounded" />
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
  loadingClassName = 'bg-rose-100 animate-pulse',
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
      {!loaded && <div className="absolute inset-0 bg-rose-100 animate-pulse" />}
    </div>
  );
}
