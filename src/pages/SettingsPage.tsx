import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  History,
  Lock,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { api, copyText, downloadFile } from '../lib/api';
import { useSettings } from '../context/SettingsContext';
import { BTN_PRIMARY, BTN_SECONDARY, Field, INPUT_CLS, PageHeader, useToast } from '../components/UI';
import { WEEKDAYS } from '../lib/utils';

const TIMEZONES = [
  { value: 'Europe/Moscow', label: 'Москва (UTC+3)' },
  { value: 'Europe/Kaliningrad', label: 'Калининград (UTC+2)' },
  { value: 'Europe/Samara', label: 'Самара (UTC+4)' },
  { value: 'Asia/Yekaterinburg', label: 'Екатеринбург (UTC+5)' },
  { value: 'Asia/Omsk', label: 'Омск (UTC+6)' },
  { value: 'Asia/Novosibirsk', label: 'Новосибирск (UTC+7)' },
  { value: 'Asia/Irkutsk', label: 'Иркутск (UTC+8)' },
  { value: 'Asia/Vladivostok', label: 'Владивосток (UTC+10)' },
  { value: 'Europe/Minsk', label: 'Минск (UTC+3)' },
  { value: 'Asia/Almaty', label: 'Алматы (UTC+5)' },
  { value: 'UTC', label: 'UTC' },
];

/** Список времени в 24-часовом формате — нативный input[type=time]
 *  показывал AM/PM в зависимости от локали браузера. */
const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const m = i % 2 === 0 ? '00' : '30';
  return `${String(h).padStart(2, '0')}:${m}`;
});

function TimeSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const options = TIME_OPTIONS.includes(value) ? TIME_OPTIONS : [value, ...TIME_OPTIONS];
  return (
    <select className={`${INPUT_CLS} font-mono-num`} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((t) => (
        <option key={t} value={t}>
          {t}
        </option>
      ))}
    </select>
  );
}

export default function SettingsPage() {
  const { settings, refresh } = useSettings();
  const toast = useToast();
  const [form, setForm] = useState({ ...settings });
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ old: '', next: '', repeat: '' });
  const [backups, setBackups] = useState<Array<{ name: string; size: number; created_at: string }>>([]);
  const [pwIsDefault, setPwIsDefault] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  const loadBackups = useCallback(async () => {
    try {
      const res = await api<{ items: Array<{ name: string; size: number; created_at: string }> }>(
        '/backup/list',
      );
      setBackups(res.items);
    } catch {
      setBackups([]);
    }
  }, []);

  useEffect(() => {
    loadBackups();
    api<{ password_is_default?: boolean }>('/auth/me')
      .then((me) => setPwIsDefault(Boolean(me.password_is_default)))
      .catch(() => setPwIsDefault(false));
  }, [loadBackups]);

  /** Общий обработчик скачиваний: показывает ошибку тостом, а не молча. */
  const download = async (path: string, fallback: string, label: string) => {
    setDownloading(path);
    try {
      await downloadFile(path, fallback);
      toast(`${label} — файл сохранён`);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Не удалось скачать файл', 'err');
    } finally {
      setDownloading(null);
    }
  };

  const workDays = (form.work_days || '').split(',').filter(Boolean);

  const toggleDay = (i: number) => {
    const s = new Set(workDays);
    if (s.has(String(i))) s.delete(String(i));
    else s.add(String(i));
    setForm({ ...form, work_days: [...s].sort().join(',') });
  };

  const save = async () => {
    setBusy(true);
    try {
      await api('/settings', { method: 'PUT', body: form });
      await refresh();
      toast('Настройки сохранены');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Ошибка сохранения', 'err');
    } finally {
      setBusy(false);
    }
  };

  const bookUrl = `${window.location.origin}/book`;

  const copyLink = async () => {
    const ok = await copyText(bookUrl);
    toast(ok ? 'Ссылка скопирована' : 'Не удалось скопировать', ok ? 'ok' : 'err');
  };

  const changePassword = async () => {
    if (pw.next !== pw.repeat) {
      toast('Новые пароли не совпадают', 'err');
      return;
    }
    try {
      await api('/auth/change-password', {
        method: 'POST',
        body: { old_password: pw.old, new_password: pw.next },
      });
      setPw({ old: '', next: '', repeat: '' });
      toast('Пароль изменён');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Ошибка смены пароля', 'err');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="Настройки студии"
        subtitle="Ссылка для клиентов, расписание, часовой пояс и безопасность кабинета"
      />

      {/* Online Booking Link */}
      <div className="card p-5 sm:p-6 space-y-3 border-line-strong bg-surface-2">
        <h2 className="text-[15px] font-bold text-ink">Ссылка для онлайн-записи клиентов</h2>
        <p className="text-xs text-ink-soft max-w-2xl">
          Клиенты видят только актуальные будущие свободные окна в вашем часовом поясе и не могут записаться на прошедшее время.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`${INPUT_CLS} flex-1 min-w-[220px] font-mono-num text-xs`}
            readOnly
            value={bookUrl}
            onFocus={(e) => e.target.select()}
          />
          <button type="button" className={BTN_SECONDARY} onClick={copyLink}>
            <Copy className="w-4 h-4" />
            Копировать
          </button>
          <Link to="/book" className={BTN_PRIMARY}>
            Открыть
            <ExternalLink className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* Salon & Schedule */}
      <div className="card p-5 sm:p-6 space-y-5">
        <h2 className="text-[15px] font-bold text-ink">Студия и расписание</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Название студии">
            <input
              className={INPUT_CLS}
              value={form.salon_name}
              onChange={(e) => setForm({ ...form, salon_name: e.target.value })}
            />
          </Field>
          <Field label="Адрес (показывается на странице записи)">
            <input
              className={INPUT_CLS}
              value={form.salon_address}
              onChange={(e) => setForm({ ...form, salon_address: e.target.value })}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <Field label="Начало дня">
            <TimeSelect
              value={form.work_start}
              onChange={(v) => setForm({ ...form, work_start: v })}
            />
          </Field>
          <Field label="Конец дня">
            <TimeSelect value={form.work_end} onChange={(v) => setForm({ ...form, work_end: v })} />
          </Field>
          <Field label="Шаг сетки">
            <select
              className={INPUT_CLS}
              value={form.slot_step}
              onChange={(e) => setForm({ ...form, slot_step: e.target.value })}
            >
              {[10, 15, 20, 30, 60].map((s) => (
                <option key={s} value={s}>
                  {s} мин
                </option>
              ))}
            </select>
          </Field>
          <Field label="Часовой пояс">
            <select
              className={INPUT_CLS}
              value={form.tz}
              onChange={(e) => setForm({ ...form, tz: e.target.value })}
            >
              {TIMEZONES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label={`Рабочие дни · ${workDays.length} из 7`}>
          <div className="flex flex-wrap gap-2 pt-1">
            {WEEKDAYS.map((d, i) => {
              const active = workDays.includes(String(i));
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleDay(i)}
                  aria-pressed={active}
                  className={`w-11 h-10 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    active
                      ? 'brand-gradient text-white border-transparent shadow-[0_6px_14px_-8px_rgba(225,29,72,0.8)]'
                      : 'bg-surface text-ink-muted border-line-strong hover:bg-accent-soft hover:text-ink'
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Горизонт онлайн-записи, дней">
            <input
              className={`${INPUT_CLS} font-mono-num`}
              type="number"
              min="1"
              max="90"
              value={form.booking_horizon_days}
              onChange={(e) => setForm({ ...form, booking_horizon_days: e.target.value })}
            />
          </Field>
          <Field label="Мин. запас времени до записи, мин">
            <input
              className={`${INPUT_CLS} font-mono-num`}
              type="number"
              min="0"
              max="1440"
              value={form.min_lead_minutes}
              onChange={(e) => setForm({ ...form, min_lead_minutes: e.target.value })}
            />
          </Field>
        </div>

        <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={save}>
          <Save className="w-4 h-4" />
          Сохранить настройки
        </button>
      </div>

      {/* Data: backup & export */}
      <div className="card p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-accent" />
          <h2 className="text-[15px] font-bold text-ink">Данные: резервные копии и экспорт</h2>
        </div>
        <p className="text-xs text-ink-soft max-w-2xl">
          Сервер раз в сутки сохраняет копию базы рядом с файлом данных и хранит последние 7 дней.
          Полный снимок и таблицы можно забрать в любой момент — они открываются в Excel и Google
          Таблицах.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={BTN_SECONDARY}
            disabled={downloading !== null}
            onClick={() => download('/backup/export', 'nail-crm-backup.json', 'Резервная копия')}
          >
            <Download className="w-4 h-4" />
            Вся база (JSON)
          </button>
          <button
            type="button"
            className={BTN_SECONDARY}
            disabled={downloading !== null}
            onClick={() => download('/export/clients.csv', 'clients.csv', 'Клиенты')}
          >
            <FileSpreadsheet className="w-4 h-4" />
            Клиенты (CSV)
          </button>
          <button
            type="button"
            className={BTN_SECONDARY}
            disabled={downloading !== null}
            onClick={() => download('/export/appointments.csv', 'appointments.csv', 'Записи')}
          >
            <FileSpreadsheet className="w-4 h-4" />
            Записи (CSV)
          </button>
          <button
            type="button"
            className={BTN_SECONDARY}
            disabled={downloading !== null}
            onClick={() => download('/export/expenses.csv', 'expenses.csv', 'Расходы')}
          >
            <FileSpreadsheet className="w-4 h-4" />
            Расходы (CSV)
          </button>
        </div>

        <div className="pt-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted mb-2">
            <History className="w-3.5 h-3.5" />
            Автоматические копии на сервере
            {backups.length > 0 && <span className="font-mono-num">· {backups.length}</span>}
          </div>
          {backups.length === 0 ? (
            <p className="text-xs text-ink-soft">
              Копий пока нет — первая появится после первого изменения данных.
            </p>
          ) : (
            <ul className="divide-y hairline rounded-xl border border-line overflow-hidden">
              {backups.slice(0, 5).map((b) => (
                <li key={b.name} className="flex items-center justify-between gap-3 px-3 py-2 bg-surface-2">
                  <span className="text-xs font-mono-num text-ink truncate">{b.name}</span>
                  <span className="text-[11px] text-ink-soft font-mono-num shrink-0">
                    {new Date(b.created_at).toLocaleString('ru-RU', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {' · '}
                    {Math.max(1, Math.round(b.size / 1024))} КБ
                  </span>
                  <button
                    type="button"
                    className="text-[11px] font-semibold text-accent hover:underline cursor-pointer shrink-0"
                    disabled={downloading !== null}
                    onClick={() =>
                      download(`/backup/download/${encodeURIComponent(b.name)}`, b.name, 'Копия')
                    }
                  >
                    Скачать
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Password */}
      <div className="card p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-accent" />
          <h2 className="text-[15px] font-bold text-ink">Безопасность</h2>
          {!pwIsDefault && (
            <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
              <ShieldCheck className="w-3.5 h-3.5" />
              Свой пароль
            </span>
          )}
        </div>
        {pwIsDefault && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-900">
              Сейчас действует демонстрационный пароль <b>admin123</b>. Если кабинет открыт в
              интернете, смените пароль — остальные поля формы смены пароля ниже.
            </p>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Текущий пароль">
            <input
              className={INPUT_CLS}
              type="password"
              value={pw.old}
              onChange={(e) => setPw({ ...pw, old: e.target.value })}
              autoComplete="current-password"
            />
          </Field>
          <Field label="Новый пароль">
            <input
              className={INPUT_CLS}
              type="password"
              value={pw.next}
              onChange={(e) => setPw({ ...pw, next: e.target.value })}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Повторите новый">
            <input
              className={INPUT_CLS}
              type="password"
              value={pw.repeat}
              onChange={(e) => setPw({ ...pw, repeat: e.target.value })}
              autoComplete="new-password"
            />
          </Field>
        </div>
        <button
          type="button"
          className={BTN_SECONDARY}
          disabled={!pw.old || pw.next.length < 8}
          onClick={changePassword}
        >
          Сменить пароль
        </button>
      </div>
    </div>
  );
}
