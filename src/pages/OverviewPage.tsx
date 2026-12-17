import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../lib/api';
import { Empty, PageHeader, SkeletonChart, SkeletonHeatmap, SkeletonStats, StatCard, useToast } from '../components/UI';
import { pad, WEEKDAYS } from '../lib/utils';

const MONTHS_NOM = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

/**
 * Одноцветная шкала нагрузки: от почти белого к насыщенному розовому.
 * Раньше использовались жёлтый/фуксия/фиолетовый — они спорили
 * с брендовой палитрой и читались как разные статусы, а не как уровень.
 */
const HEAT = [
  { bg: '#ffffff', fg: '#7a6274', border: '#f1e7ec' }, // 0
  { bg: '#fdf3f7', fg: '#8a4b63', border: '#f6e4ec' }, // 1
  { bg: '#fbe0ea', fg: '#8a2d4f', border: '#f3cadd' }, // 2
  { bg: '#f6c2d4', fg: '#7a1b3d', border: '#eeb0c6' }, // 3
  { bg: '#ef8fb0', fg: '#5c1029', border: '#e57b9f' }, // 4
  { bg: '#d81b60', fg: '#ffffff', border: '#c2185b' }, // 5+
];

function heatLevel(count: number): number {
  if (count <= 0) return 0;
  return Math.min(5, count);
}

export default function OverviewPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { year, month } = cursor;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    api<Record<string, number>>('/overview/stats', { params: { year, month } })
      .then((data) => {
        if (!alive) return;
        setStats(data);
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        const msg = e instanceof Error ? e.message : 'Ошибка загрузки';
        setError(msg);
        setLoading(false);
        toast(msg, 'err');
      });
    return () => {
      alive = false;
    };
  }, [year, month, toast]);

  const shiftMonth = (delta: number) => {
    setCursor((c) => {
      const d = new Date(c.year, c.month - 1 + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() + 1 };
    });
  };

  const cells = useMemo(() => {
    const firstWeekday = (new Date(year, month - 1, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month, 0).getDate();
    const list: Array<number | null> = [
      ...Array.from({ length: firstWeekday }, () => null),
      ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
    ];
    while (list.length % 7 !== 0) list.push(null);
    return list;
  }, [year, month]);

  // Текущий день для выделения
  const today = new Date();
  const isToday = (day: number) => 
    day === today.getDate() && 
    year === today.getFullYear() && 
    month === today.getMonth() + 1;

  const total = stats ? Object.values(stats).reduce((sum, n) => sum + Number(n || 0), 0) : 0;
  const busyDays = stats ? Object.values(stats).filter((n) => Number(n) > 0).length : 0;
  const peakEntry = stats
    ? Object.entries(stats).sort((a, b) => Number(b[1]) - Number(a[1]))[0]
    : null;

  const openDay = (day: number) => {
    const count = Number(stats?.[String(day)] || 0);
    if (count <= 0) return;
    navigate(`/?date=${year}-${pad(month)}-${pad(day)}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Обзор месяца"
        subtitle="Тепловая карта загрузки — нажмите на любой день с записями, чтобы открыть расписание"
        actions={
          <div className="flex items-center gap-1 bg-white border border-[#e9d3dd] rounded-xl p-1">
            <button
              type="button"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-soft hover:bg-rose-50 transition-colors cursor-pointer"
              onClick={() => shiftMonth(-1)}
              aria-label="Предыдущий месяц"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="px-2 text-[13px] font-bold text-ink min-w-[124px] text-center">
              {MONTHS_NOM[month - 1]} {year}
            </div>
            <button
              type="button"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-soft hover:bg-rose-50 transition-colors cursor-pointer"
              onClick={() => shiftMonth(1)}
              aria-label="Следующий месяц"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        }
      />

      {/* Month KPIs */}
      {loading && <SkeletonStats count={3} />}
      <div className={`grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3.5 ${loading ? 'hidden' : ''}`}>
        <StatCard label="Активных записей" value={total} tone="brand" />
        <StatCard label="Рабочих дней с записями" value={busyDays} tone="neutral" />
        <StatCard
          label="Самый плотный день"
          value={
            peakEntry && Number(peakEntry[1]) > 0
              ? `${peakEntry[0]}.${pad(month)}`
              : '—'
          }
          hint={peakEntry && Number(peakEntry[1]) > 0 ? `${peakEntry[1]} записей` : undefined}
          tone="violet"
          className="col-span-2 md:col-span-1"
        />
      </div>

      <div className={loading ? '' : 'card p-4 sm:p-6'}>
        {loading ? (
          <SkeletonHeatmap rows={5} />
        ) : error ? (
          <Empty>{error}</Empty>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className="text-center text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted pb-1">
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-2">
              {cells.map((day, idx) => {
                if (day === null) {
                  return <div key={`empty-${idx}`} className="h-14 sm:h-[74px] rounded-xl" aria-hidden="true" />;
                }
                const count = Number(stats?.[String(day)] || 0);
                const todayFlag = isToday(day);
                const clickable = count > 0;
                const tone = HEAT[heatLevel(count)];
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={!clickable && !todayFlag}
                    onClick={() => openDay(day)}
                    title={clickable ? `Записей: ${count}. Открыть день в календаре` : 'Нет записей'}
                    style={{
                      backgroundColor: tone.bg,
                      color: tone.fg,
                      borderColor: todayFlag ? '#9f1239' : tone.border,
                    }}
                    className={`h-14 sm:h-[74px] rounded-xl border p-2 flex flex-col items-start justify-between transition-all ${
                      todayFlag ? 'ring-2 ring-rose-600/25 border-[#9f1239]' : ''
                    } ${
                      clickable ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-sm' : 'cursor-default'
                    }`}
                  >
                    <span className="text-[13px] font-bold font-mono-num leading-none">
                      {day}
                      {todayFlag && <span className="ml-1 align-middle text-[9px] font-semibold uppercase">сегодня</span>}
                    </span>
                    {clickable && (
                      <span className="self-end font-mono-num text-[11px] font-bold leading-none">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t hairline text-xs text-ink-muted">
              <div className="flex items-center gap-2">
                <span>Нагрузка:</span>
                {[0, 1, 2, 3, 4, 5].map((lvl) => (
                  <span
                    key={lvl}
                    style={{
                      backgroundColor: HEAT[lvl].bg,
                      color: HEAT[lvl].fg,
                      borderColor: HEAT[lvl].border,
                    }}
                    className="w-6 h-6 rounded-lg border inline-flex items-center justify-center text-[10px] font-mono-num font-bold"
                    title={lvl === 0 ? 'Нет записей' : `${lvl === 5 ? '5+' : lvl} записей`}
                  >
                    {lvl === 5 ? '5+' : lvl}
                  </span>
                ))}
              </div>
              <span>Всего записей за месяц: {total}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}