import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  Empty,
  Field,
  INPUT_CLS,
  Modal,
  PageHeader,
  SkeletonList,
  StatCard,
  useToast,
} from '../components/UI';
import { durationLabel, money, ServiceItem } from '../lib/utils';

const POLISH_SWATCHES = [
  '#e11d48',
  '#db2777',
  '#a21caf',
  '#7c3aed',
  '#2563eb',
  '#0891b2',
  '#059669',
  '#d97706',
  '#dc2626',
  '#475569',
];

function ServiceModal({
  service,
  onClose,
  onSaved,
}: {
  service?: ServiceItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = Boolean(service?.id);
  const toast = useToast();
  const [form, setForm] = useState({
    name: service?.name || '',
    duration_min: service?.duration_min ?? 60,
    price: service?.price ?? 1500,
    color: service?.color || '#e11d48',
    is_active: service?.is_active ?? true,
  });
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const body = {
        ...form,
        duration_min: Number(form.duration_min),
        price: Number(form.price),
      };
      if (editing && service) {
        await api(`/services/${service.id}`, { method: 'PATCH', body });
      } else {
        await api('/services', { method: 'POST', body });
      }
      toast(editing ? 'Услуга обновлена' : 'Услуга добавлена');
      onSaved();
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Ошибка сохранения', 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={editing ? 'Редактировать услугу' : 'Новая услуга'} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Название услуги">
          <input
            className={INPUT_CLS}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            autoFocus
            placeholder="Например, Маникюр + гель-лак"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Длительность, мин">
            <input
              className={`${INPUT_CLS} font-mono-num`}
              type="number"
              min="5"
              step="5"
              value={form.duration_min}
              onChange={(e) => setForm({ ...form, duration_min: Number(e.target.value) })}
            />
          </Field>
          <Field label="Стоимость, ₽">
            <input
              className={`${INPUT_CLS} font-mono-num`}
              type="number"
              min="0"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
            />
          </Field>
        </div>

        <Field label="Цвет в расписании и онлайн-записи">
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {POLISH_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setForm({ ...form, color: c })}
                style={{ backgroundColor: c }}
                className={`w-8 h-8 rounded-xl transition-transform cursor-pointer ${
                  form.color.toLowerCase() === c
                    ? 'scale-110 ring-2 ring-offset-2 ring-[#241322]'
                    : 'hover:scale-105'
                }`}
                aria-label={`Выбрать цвет ${c}`}
              />
            ))}
            <input
              type="color"
              value={form.color}
              onChange={(e) => setForm({ ...form, color: e.target.value })}
              className="w-8 h-8 rounded-xl border border-line-strong cursor-pointer p-0.5 bg-surface"
              title="Произвольный цвет"
            />
          </div>
        </Field>

        <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            className="rounded border-line-strong text-accent focus:ring-rose-500"
          />
          Активна (доступна для онлайн-записи)
        </label>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-line">
          <span className="text-xs text-ink-muted font-mono-num">
            Длительность: {durationLabel(Number(form.duration_min) || 0)}
          </span>
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy || !form.name.trim()}
            onClick={save}
          >
            Сохранить
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function ServicesPage() {
  const [list, setList] = useState<ServiceItem[] | null>(null);
  const [sel, setSel] = useState<{ service?: ServiceItem } | null>(null);
  const toast = useToast();

  const load = useCallback(() => {
    api<ServiceItem[]>('/services')
      .then(setList)
      .catch((e: unknown) => toast(e instanceof Error ? e.message : 'Ошибка загрузки', 'err'));
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async (s: ServiceItem) => {
    if (!window.confirm(`Удалить услугу «${s.name}»?`)) return;
    try {
      await api(`/services/${s.id}`, { method: 'DELETE' });
      toast('Услуга удалена');
      load();
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Ошибка удаления', 'err');
    }
  };

  const total = list?.length ?? 0;
  const activeCount = (list || []).filter((s) => s.is_active).length;
  const avgPrice = total
    ? Math.round((list || []).reduce((sum, s) => sum + (s.price || 0), 0) / total)
    : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Услуги и прайс"
        subtitle="Цветовая кодировка, длительность процедур и прайс для онлайн-записи"
        actions={
          <button type="button" className={BTN_PRIMARY} onClick={() => setSel({})}>
            <Plus className="w-4 h-4" />
            Услуга
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Левая колонка: метрики + список услуг */}
        <div className="lg:col-span-8 space-y-4">
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            <StatCard label="Всего услуг" value={total} tone="neutral" />
            <StatCard label="В записи" value={activeCount} tone="success" />
            <StatCard label="Средний чек" value={money(avgPrice)} tone="brand" />
          </div>

          {list === null ? (
            <SkeletonList count={3} />
          ) : list.length === 0 ? (
            <Empty>Добавьте услуги — от их длительности зависит сетка календаря</Empty>
          ) : (
            <ul className="grid grid-cols-1 gap-2.5">
              {list.map((s) => (
                <li
                  key={s.id}
                  className={`card card-hover group p-4 flex items-center gap-3.5 ${
                    s.is_active ? '' : 'opacity-75'
                  }`}
                >
                  <span
                    className="w-[3px] h-11 rounded-full shrink-0 svc-tint"
                    style={{ backgroundColor: s.is_active ? s.color : '#cbd5e1' }}
                    aria-hidden="true"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-bold text-ink truncate">{s.name}</span>
                      {!s.is_active && (
                        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-600 bg-neutral-soft border border-slate-200 rounded-md px-1.5 py-0.5">
                          скрыта
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-muted font-mono-num">
                      <span>{durationLabel(s.duration_min)}</span>
                      {s.is_active && (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />в
                          записи
                        </span>
                      )}
                    </div>
                  </div>

                  <span className="ml-auto font-mono-num text-[15px] font-bold text-ink shrink-0 tabular-nums">
                    {money(s.price)}
                  </span>

                  <div className="flex items-center gap-1 shrink-0 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      className={`${BTN_SECONDARY} !p-2`}
                      onClick={() => setSel({ service: s })}
                      aria-label={`Изменить «${s.name}»`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      className={`${BTN_DANGER} !p-2`}
                      onClick={() => remove(s)}
                      aria-label={`Удалить «${s.name}»`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}

              <li>
                <button
                  type="button"
                  onClick={() => setSel({})}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl border border-dashed border-line-strong text-[13px] font-semibold text-accent-strong hover:bg-accent-soft transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Добавить услугу
                </button>
              </li>
            </ul>
          )}
        </div>

        {/* Правая колонка: пояснение цветовой кодировки */}
        <aside className="lg:col-span-4 card p-4 sm:p-5 space-y-3.5 lg:sticky lg:top-4">
          <h2 className="text-[15px] font-bold text-ink">Цвет услуги</h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            Цвет используется в сетке календаря, в мобильном списке записей и на странице
            онлайн-записи — клиент визуально отличает процедуры.
          </p>
          <ul className="space-y-2">
            {(list || []).map((s) => (
              <li key={s.id} className="flex items-center gap-2.5 text-xs">
                <span
                  className="w-3 h-3 rounded-full shrink-0 svc-tint"
                  style={{ backgroundColor: s.color }}
                  aria-hidden="true"
                />
                <span className="text-ink-soft truncate">{s.name}</span>
                <span className="ml-auto font-mono-num text-[11px] text-ink-muted shrink-0">
                  {durationLabel(s.duration_min)}
                </span>
              </li>
            ))}
          </ul>
          <div className="pt-3 border-t hairline">
            <p className="text-xs text-ink-muted leading-relaxed">
              Длительность задаёт высоту блока в календаре, а шаг сетки можно изменить в настройках
              студии.
            </p>
          </div>
        </aside>
      </div>

      {sel && (
        <ServiceModal
          service={sel.service}
          onClose={() => setSel(null)}
          onSaved={() => {
            setSel(null);
            load();
          }}
        />
      )}
    </div>
  );
}
