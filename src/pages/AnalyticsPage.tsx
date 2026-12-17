import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Plus, TrendingUp, Trash2 } from 'lucide-react';
import { api, copyText } from '../lib/api';
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  Empty,
  Field,
  INPUT_CLS,
  PageHeader,
  Segmented,
  SkeletonChart,
  SkeletonList,
  SkeletonStats,
  StatCard,
  useToast,
} from '../components/UI';
import { addDays, fmtPhone, money, ruDate, todayStr } from '../lib/utils';
import { DateField } from '../components/DateField';

interface SummaryData {
  revenue: number;
  completed_count: number;
  avg_check: number;
  expenses: number;
  net_profit: number;
  revenue_by_day: Array<{ date: string; revenue: number }>;
  top_services: Array<{ name: string; color?: string; count: number; revenue: number }>;
  status_counts: {
    confirmed: number;
    completed: number;
    cancelled: number;
    no_show: number;
  };
}

interface ExpenseItem {
  id: number;
  date: string;
  category: string;
  amount: number;
  comment: string;
}

interface InactiveClient {
  id: number;
  name: string;
  phone: string;
  last_visit: string;
  days_ago: number;
  visits: number;
  total_spent: number;
}

const PRESETS: Record<string, () => [string, string]> = {
  today: () => [todayStr(), todayStr()],
  week: () => [addDays(todayStr(), -6), todayStr()],
  month: () => [addDays(todayStr(), -29), todayStr()],
};

function RevenueChart({ data }: { data: Array<{ date: string; revenue: number }> }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (data.length === 0) return <Empty>Нет данных за выбранный период</Empty>;

  const maxRev = Math.max(...data.map((d) => d.revenue), 1);
  // округляем верхнюю границу шкалы до «красивого» числа
  const step = niceStep(maxRev);
  const top = Math.ceil(maxRev / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const maxIdx = data.reduce((best, d, i) => (d.revenue > data[best].revenue ? i : best), 0);

  return (
    <div className="pt-2">
      <div className="flex gap-3">
        {/* Y-axis */}
        <div className="relative w-12 sm:w-14 shrink-0 h-52" aria-hidden="true">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute right-0 -translate-y-1/2 font-mono-num text-[10px] text-ink-muted"
              style={{ top: `${(1 - t / top) * 100}%` }}
            >
              {t >= 1000 ? `${Math.round(t / 1000)}к` : t}
            </span>
          ))}
        </div>

        {/* Plot */}
        <div className="flex-1 min-w-0">
          <div className="relative h-52">
            {/* grid lines */}
            {ticks.map((t) => (
              <div
                key={t}
                className={`absolute inset-x-0 border-t ${t === 0 ? 'border-[#e9d3dd]' : 'border-[#f6e9ef]'}`}
                style={{ top: `${(1 - t / top) * 100}%` }}
                aria-hidden="true"
              />
            ))}

            <div className="absolute inset-0 flex items-end gap-1 sm:gap-1.5">
              {data.map((d, i) => {
                const h = d.revenue > 0 ? Math.max(2, (d.revenue / top) * 100) : 0;
                const isHovered = hoverIdx === i;
                return (
                  <div
                    key={d.date}
                    onMouseEnter={() => setHoverIdx(i)}
                    onMouseLeave={() => setHoverIdx(null)}
                    className="relative flex-1 h-full flex items-end justify-center"
                  >
                    {isHovered && (
                      <div className="absolute bottom-full mb-1 z-20 px-2 py-1 rounded-lg bg-ink text-white text-[11px] font-mono-num whitespace-nowrap shadow-md pointer-events-none">
                        {ruDate(d.date, { short: true })} · {money(d.revenue)}
                      </div>
                    )}
                    <div
                      style={{ height: `${h}%` }}
                      className={`w-full max-w-[22px] rounded-t-[4px] transition-colors ${
                        d.revenue > 0
                          ? isHovered
                            ? 'bg-rose-700'
                            : i === maxIdx
                              ? 'bg-rose-600'
                              : 'bg-rose-400/85'
                          : 'bg-rose-100/80'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* X labels */}
          <div className="flex items-center justify-between mt-2 font-mono-num text-[10px] text-ink-muted">
            <span>{ruDate(data[0].date, { short: true })}</span>
            {data.length > 2 && (
              <span>{ruDate(data[Math.floor(data.length / 2)].date, { short: true })}</span>
            )}
            <span>{ruDate(data[data.length - 1].date, { short: true })}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Округление шага шкалы до 1/2/5 × 10^n */
function niceStep(max: number): number {
  const raw = max / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
  const norm = raw / mag;
  const mult = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return mult * mag;
}

export default function AnalyticsPage() {
  const toast = useToast();
  const [period, setPeriod] = useState('month');
  const [from, setFrom] = useState(() => addDays(todayStr(), -29));
  const [to, setTo] = useState(() => todayStr());
  const [data, setData] = useState<SummaryData | null>(null);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [inactive, setInactive] = useState<InactiveClient[] | null>(null);
  const [inactiveDays, setInactiveDays] = useState(60);
  const [expForm, setExpForm] = useState({
    date: todayStr(),
    category: 'Материалы',
    amount: '',
    comment: '',
  });

  const loadFinance = useCallback(() => {
    Promise.all([
      api<SummaryData>('/analytics/summary', { params: { from, to } }),
      api<ExpenseItem[]>('/expenses', { params: { from, to } }),
    ])
      .then(([summary, exps]) => {
        setData(summary);
        setExpenses(exps);
      })
      .catch((e: unknown) => toast(e instanceof Error ? e.message : 'Ошибка загрузки', 'err'));
  }, [from, to, toast]);

  useEffect(() => {
    setData(null);
    loadFinance();
  }, [loadFinance]);

  useEffect(() => {
    api<InactiveClient[]>('/analytics/inactive', { params: { days: inactiveDays } })
      .then(setInactive)
      .catch(() => {});
  }, [inactiveDays]);

  const applyPreset = (p: 'today' | 'week' | 'month') => {
    setPeriod(p);
    const [f, t] = PRESETS[p]();
    setFrom(f);
    setTo(t);
  };

  const addExpense = async () => {
    try {
      await api('/expenses', {
        method: 'POST',
        body: { ...expForm, amount: Number(expForm.amount) },
      });
      setExpForm({ ...expForm, amount: '', comment: '' });
      toast('Расход добавлен');
      loadFinance();
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Ошибка', 'err');
    }
  };

  const removeExpense = async (id: number) => {
    if (!window.confirm('Удалить запись о расходе?')) return;
    try {
      await api(`/expenses/${id}`, { method: 'DELETE' });
      loadFinance();
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Ошибка', 'err');
    }
  };

  const invite = async (c: InactiveClient) => {
    const text = `Здравствуйте, ${c.name}! Вы были у нас ${ruDate(
      c.last_visit.slice(0, 10),
    )} — самое время обновить маникюр! Свободные окошки и запись онлайн: ${window.location.origin}/book`;
    const ok = await copyText(text);
    toast(ok ? 'Приглашение скопировано' : 'Не удалось скопировать', ok ? 'ok' : 'err');
  };

  const maxSvc = data ? Math.max(...data.top_services.map((s) => s.count), 1) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Финансы и аналитика"
        subtitle="Выручка, популярные услуги, расходы и возврат постоянных клиентов"
        actions={
          <Segmented
            ariaLabel="Период"
            value={period}
            onChange={(v) => applyPreset(v as 'today' | 'week' | 'month')}
            options={[
              { value: 'today', label: 'Сегодня' },
              { value: 'week', label: '7 дней' },
              { value: 'month', label: '30 дней' },
            ]}
          />
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-md">
        <Field label="С">
          <DateField
            ariaLabel="Начало периода"
            value={from}
            onChange={(iso) => {
              if (!iso) return;
              setPeriod('custom');
              setFrom(iso);
            }}
          />
        </Field>
        <Field label="По">
          <DateField
            ariaLabel="Конец периода"
            value={to}
            onChange={(iso) => {
              if (!iso) return;
              setPeriod('custom');
              setTo(iso);
            }}
          />
        </Field>
      </div>

      {data === null ? (
        <div className="space-y-4">
          <SkeletonStats count={5} />
          <SkeletonChart rows={5} />
        </div>
      ) : (
        <div className="space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
            <StatCard
              label="Выручка"
              value={money(data.revenue)}
              icon={<TrendingUp className="w-4 h-4" />}
              tone="brand"
            />
            <StatCard label="Выполнено" value={data.completed_count} hint="записей" tone="neutral" />
            <StatCard label="Средний чек" value={money(data.avg_check)} tone="neutral" />
            <StatCard label="Расходы" value={money(data.expenses)} tone="neutral" />
            <StatCard
              label="Чистая прибыль"
              value={money(data.net_profit)}
              tone="success"
              className="col-span-2 sm:col-span-1"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Revenue Chart */}
            <div className="lg:col-span-7 card p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-bold text-[#241322]">Выручка по дням</h2>
                <span className="text-xs text-ink-muted font-mono-num">
                  Отмены: {data.status_counts.cancelled} · Неявки: {data.status_counts.no_show}
                </span>
              </div>
              <RevenueChart data={data.revenue_by_day} />
            </div>

            {/* Top Services */}
            <div className="lg:col-span-5 card p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-bold text-[#241322]">Популярные услуги</h2>
              {data.top_services.length === 0 ? (
                <Empty>Пока нет выполненных записей за этот период</Empty>
              ) : (
                <div className="space-y-3.5">
                  {data.top_services.map((s, i) => (
                    <div key={s.name} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="font-semibold text-ink truncate">
                          <span className="font-mono-num text-ink-muted mr-1">{i + 1}.</span>
                          {s.name}
                        </span>
                        <span className="font-mono-num text-ink-soft shrink-0">
                          <b className="text-ink">{s.count}</b> × · {money(s.revenue)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-rose-50 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${(s.count / maxSvc) * 100}%`,
                            backgroundColor: s.color || '#e11d48',
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Expenses */}
          <div className="card p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-[#241322]">Расходы за период</h2>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-2">
                <Field label="Дата">
                  <DateField
                    ariaLabel="Дата расхода"
                    value={expForm.date}
                    onChange={(iso) => setExpForm({ ...expForm, date: iso })}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Сумма, ₽">
                  <input
                    className={`${INPUT_CLS} font-mono-num`}
                    type="number"
                    min="0"
                    placeholder="1500"
                    value={expForm.amount}
                    onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                  />
                </Field>
              </div>
              <div className="sm:col-span-3">
                <Field label="Категория">
                  <select
                    className={INPUT_CLS}
                    value={expForm.category}
                    onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                  >
                    {['Материалы', 'Аренда', 'Инструменты', 'Реклама', 'Обучение', 'Прочее'].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="sm:col-span-3">
                <Field label="Комментарий">
                  <input
                    className={INPUT_CLS}
                    placeholder="Необязательно"
                    value={expForm.comment}
                    onChange={(e) => setExpForm({ ...expForm, comment: e.target.value })}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  className={`${BTN_PRIMARY} w-full`}
                  disabled={!expForm.amount || Number(expForm.amount) <= 0}
                  onClick={addExpense}
                >
                  <Plus className="w-4 h-4" />
                  Добавить
                </button>
              </div>
            </div>

            {expenses.length === 0 ? (
              <p className="text-xs text-ink-muted">Расходов за выбранный период нет</p>
            ) : (
              <div className="divide-y divide-rose-50">
                {expenses.map((e) => (
                  <div key={e.id} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                    <div className="min-w-0">
                      <span className="font-mono-num font-bold text-[#241322]">
                        {ruDate(e.date, { short: true })}
                      </span>
                      <span className="text-ink-soft"> · {e.category}</span>
                      {e.comment && <span className="text-ink-muted"> — {e.comment}</span>}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono-num font-bold text-[#241322]">{money(e.amount)}</span>
                      <button
                        type="button"
                        className={`${BTN_DANGER} !p-2`}
                        onClick={() => removeExpense(e.id)}
                        aria-label="Удалить расход"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Inactive Clients Win-back */}
          <div className="card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#241322]">Пора обновить маникюр</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Клиенты, которые давно не записывались — кнопка копирует готовое приглашение со ссылкой
                </p>
              </div>
              <select
                className={`${INPUT_CLS} !w-auto`}
                value={inactiveDays}
                onChange={(e) => setInactiveDays(Number(e.target.value))}
              >
                <option value={30}>Не были 30+ дней</option>
                <option value={60}>Не были 60+ дней</option>
                <option value={90}>Не были 90+ дней</option>
              </select>
            </div>

            {inactive === null ? (
              <SkeletonList count={3} />
            ) : inactive.length === 0 ? (
              <Empty>Все клиенты были недавно — никто не пропал</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-rose-100 text-left text-xs font-semibold text-ink-muted">
                      <th className="py-2.5 pr-4">Клиент</th>
                      <th className="py-2.5 pr-4">Последний визит</th>
                      <th className="py-2.5 pr-4 text-right">Потрачено</th>
                      <th className="py-2.5 text-right">Действие</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-50">
                    {inactive.map((c) => (
                      <tr key={c.id} className="hover:bg-rose-50/40">
                        <td className="py-3 pr-4">
                          <div className="font-bold text-[#241322]">{c.name}</div>
                          <div className="text-xs font-mono-num text-ink-muted">
                            {fmtPhone(c.phone)}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          <span className="font-mono-num font-semibold">
                            {ruDate(c.last_visit.slice(0, 10), { short: true })}
                          </span>
                          <span className="text-ink-muted"> ({c.days_ago} дн. назад)</span>
                        </td>
                        <td className="py-3 pr-4 text-right font-mono-num font-bold">
                          {money(c.total_spent)}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            className={`${BTN_SECONDARY} !py-1.5 !px-3 text-xs`}
                            onClick={() => invite(c)}
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Пригласить
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
