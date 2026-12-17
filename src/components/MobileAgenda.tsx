import React from 'react';
import { CalendarPlus, CheckCircle2, ChevronRight, Globe, Lock, Plus } from 'lucide-react';
import { BTN_PRIMARY, StatusLabel } from './UI';
import {
  dtToDate,
  dtToMin,
  minToHHMM,
  money,
  parseDate,
  WEEKDAYS,
  weekdayIdx,
  type AppointmentItem,
} from '../lib/utils';

export interface AgendaBlock {
  id: number;
  start_at: string;
  end_at: string;
  comment: string;
}

/**
 * Мобильное представление календаря.
 *
 * Недельная сетка 7×N на экране 390px превращалась в нечитаемые
 * колонки шириной 45px с обрезанными именами. На телефоне показываем
 * ленту дней + вертикальный список записей выбранного дня.
 */
export function MobileAgenda({
  days,
  selectedDay,
  onSelectDay,
  appts,
  blocks,
  todayStr,
  onOpenAppt,
  onOpenBlock,
  onAdd,
}: {
  days: string[];
  selectedDay: string;
  onSelectDay: (d: string) => void;
  appts: AppointmentItem[];
  blocks: AgendaBlock[];
  todayStr: string;
  onOpenAppt: (a: AppointmentItem) => void;
  onOpenBlock: (b: AgendaBlock) => void;
  onAdd: (startMin: number | null) => void;
}) {
  const dayAppts = appts
    .filter((a) => dtToDate(a.start_at) === selectedDay)
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
  const dayBlocks = blocks
    .filter((b) => dtToDate(b.start_at) === selectedDay)
    .sort((a, b) => a.start_at.localeCompare(b.start_at));

  const activeAppts = dayAppts.filter((a) => a.status === 'confirmed' || a.status === 'completed');
  const plannedSum = activeAppts.reduce((s, a) => s + (a.price || 0), 0);

  const items = [
    ...dayAppts.map((a) => ({ kind: 'appt' as const, at: a.start_at, appt: a })),
    ...dayBlocks.map((b) => ({ kind: 'block' as const, at: b.start_at, block: b })),
  ].sort((x, y) => x.at.localeCompare(y.at));

  return (
    <div className="space-y-4 pb-2">
      {/* Day strip */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
        {days.map((d) => {
          const active = d === selectedDay;
          const isToday = d === todayStr;
          const count = appts.filter(
            (a) => dtToDate(a.start_at) === d && a.status !== 'cancelled',
          ).length;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onSelectDay(d)}
              className={`shrink-0 w-[52px] py-2.5 rounded-2xl border flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                active
                  ? 'brand-gradient border-transparent text-white shadow-[0_8px_20px_-12px_rgba(225,29,72,0.9)]'
                  : isToday
                    ? 'bg-white border-rose-300 text-rose-700'
                    : 'bg-white border-[#e9d3dd] text-ink'
              }`}
              aria-pressed={active}
            >
              <span
                className={`text-[10px] font-semibold uppercase tracking-wide ${
                  active ? 'text-rose-50' : 'text-ink-muted'
                }`}
              >
                {WEEKDAYS[weekdayIdx(d)]}
              </span>
              <span className="font-mono-num text-base font-bold leading-none">{d.slice(8, 10)}</span>
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  count > 0 ? (active ? 'bg-white' : 'bg-rose-500') : 'bg-transparent'
                }`}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>

      {/* Day summary */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-semibold text-ink">
          {activeAppts.length > 0 ? (
            <>
              {activeAppts.length} {plural(activeAppts.length, 'запись', 'записи', 'записей')}
              <span className="text-ink-muted font-medium"> · {money(plannedSum)}</span>
            </>
          ) : (
            <span className="text-ink-muted font-medium">Свободный день</span>
          )}
        </p>
        <button type="button" className={`${BTN_PRIMARY} !py-2 !px-3 text-xs`} onClick={() => onAdd(null)}>
          <Plus className="w-3.5 h-3.5" />
          Записать
        </button>
      </div>

      {/* Agenda list */}
      {items.length === 0 ? (
        <div className="card-flat border-dashed p-6 text-center space-y-3">
          <CalendarPlus className="w-7 h-7 text-rose-400 mx-auto" />
          <p className="text-sm text-ink-muted">
            На {parseDate(selectedDay).getDate()} {monthWord(selectedDay)} записей нет
          </p>
          <button type="button" className={`${BTN_PRIMARY} !py-2`} onClick={() => onAdd(null)}>
            Добавить запись
          </button>
        </div>
      ) : (
        <ul className="space-y-2">
          {items.map((it) => {
            if (it.kind === 'block') {
              const b = it.block;
              return (
                <li key={`b-${b.id}`}>
                  <button
                    type="button"
                    onClick={() => onOpenBlock(b)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl bg-slate-100/80 border border-slate-300/70 text-left"
                  >
                    <span className="font-mono-num text-[11px] font-bold text-slate-600 w-[74px] shrink-0">
                      {b.start_at.slice(11, 16)}–{b.end_at.slice(11, 16)}
                    </span>
                    <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="text-xs text-slate-700 truncate">
                      {b.comment || 'Время заблокировано'}
                    </span>
                  </button>
                </li>
              );
            }

            const a = it.appt;
            const isCompleted = a.status === 'completed';
            const isCancelled = a.status === 'cancelled' || a.status === 'no_show';
            const accent = a.service?.color || '#e11d48';
            const dur = dtToMin(a.end_at) - dtToMin(a.start_at);

            return (
              <li key={`a-${a.id}`}>
                <button
                  type="button"
                  onClick={() => onOpenAppt(a)}
                  className={`w-full flex items-stretch gap-3 rounded-2xl border bg-white text-left transition-shadow active:scale-[0.995] ${
                    isCancelled ? 'opacity-65 border-slate-200' : 'border-[#f3e4ea] shadow-[0_1px_2px_rgba(35,17,32,0.04)]'
                  }`}
                >
                  <span
                    className="w-[3px] rounded-l-2xl shrink-0"
                    style={{ backgroundColor: isCancelled ? '#cbd5e1' : isCompleted ? '#10b981' : accent }}
                    aria-hidden="true"
                  />
                  <span className="flex-1 min-w-0 flex items-center gap-3 py-3 pl-1 pr-3">
                    <span className="w-[62px] shrink-0">
                      <span className="block font-mono-num text-[13px] font-bold text-ink leading-tight">
                        {minToHHMM(dtToMin(a.start_at))}
                      </span>
                      <span className="block font-mono-num text-[10px] text-ink-muted mt-0.5">
                        {dur} мин
                      </span>
                    </span>

                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[13px] font-bold text-ink truncate">{a.client.name}</span>
                        {a.source === 'online' && <Globe className="w-3 h-3 text-fuchsia-600 shrink-0" />}
                        {a.client_confirmed && (
                          <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                        )}
                      </span>
                      <span className="block text-[11px] text-ink-muted truncate mt-0.5">
                        {a.service?.name}
                      </span>
                      {a.status !== 'confirmed' && a.status !== 'completed' && (
                        <span className="mt-1 inline-block">
                          <StatusLabel status={a.status} />
                        </span>
                      )}
                    </span>

                    <span className="shrink-0 text-right">
                      <span className="block font-mono-num text-[13px] font-bold text-ink">
                        {money(a.price)}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-ink-muted/60 ml-auto mt-1" />
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}

const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

function monthWord(dateStr: string): string {
  return MONTHS_GEN[Number(dateStr.slice(5, 7)) - 1];
}
