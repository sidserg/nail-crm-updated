import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { INPUT_CLS } from './UI';

/**
 * Поле даты в формате дд.мм.гггг.
 *
 * Нативный `input[type=date]` показывает дату по локали браузера
 * (в англоязычной системе — 12/17/2026), и это нельзя переопределить
 * атрибутом lang. Здесь формат фиксирован, а календарь открывается
 * через скрытый нативный инпут и showPicker().
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** «17122026» → «17.12.2026» (с постепенным добавлением точек) */
function maskDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean);
  return parts.join('.');
}

/** «17.12.2026» → «2026-12-17» либо null, если дата неполная/невалидная */
function toISO(text: string): string | null {
  const m = text.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  const date = new Date(year, month - 1, day);
  const valid =
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return valid ? `${yyyy}-${mm}-${dd}` : null;
}

function fromISO(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

export function DateField({
  value,
  onChange,
  ariaLabel,
  min,
  max,
  className = '',
  disabled = false,
}: {
  value: string;
  onChange: (iso: string) => void;
  ariaLabel?: string;
  min?: string;
  max?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(() => fromISO(value));
  const [invalid, setInvalid] = useState(false);
  const pickerRef = useRef<HTMLInputElement>(null);

  // Синхронизация с внешним значением (например, при смене периода пресетом)
  useEffect(() => {
    setText(fromISO(value));
    setInvalid(false);
  }, [value]);

  const handleText = (raw: string) => {
    const masked = maskDigits(raw);
    setText(masked);
    setInvalid(false);

    if (masked.length === 10) {
      const iso = toISO(masked);
      if (iso) {
        onChange(iso);
      } else {
        setInvalid(true);
      }
    } else if (masked.length === 0) {
      onChange('');
    }
  };

  const handleBlur = () => {
    if (text.length === 0) {
      setInvalid(false);
      return;
    }
    const iso = toISO(text);
    if (!iso) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (iso !== value) onChange(iso);
  };

  const openPicker = () => {
    const el = pickerRef.current;
    if (!el) return;
    el.focus();
    // showPicker есть не во всех браузерах — тогда просто фокусируем поле
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
      } catch {
        /* игнорируем: пользователь введёт дату вручную */
      }
    }
  };

  return (
    <div className={`relative ${className}`}>
      <input
        className={`${INPUT_CLS} pr-10 font-mono-num ${
          invalid ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20' : ''
        }`}
        value={text}
        onChange={(e) => handleText(e.target.value)}
        onBlur={handleBlur}
        inputMode="numeric"
        placeholder="дд.мм.гггг"
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        autoComplete="off"
      />

      <button
        type="button"
        onClick={openPicker}
        disabled={disabled}
        aria-label={ariaLabel ? `Открыть календарь: ${ariaLabel}` : 'Открыть календарь'}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 grid place-items-center rounded-lg text-ink-muted/70 hover:text-ink hover:bg-accent-soft transition-colors cursor-pointer disabled:opacity-40"
      >
        <CalendarDays className="w-4 h-4" />
      </button>

      {/* Нативный инпут нужен только как источник системного календаря */}
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ''}
        min={min}
        max={max}
        onChange={(e) => {
          if (e.target.value) onChange(e.target.value);
        }}
        className="absolute right-0 top-0 h-full w-9 opacity-0 pointer-events-none"
      />
    </div>
  );
}
