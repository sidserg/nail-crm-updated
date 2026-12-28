import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import qrcode from 'qrcode-generator';
import type { NextFunction, Request, Response } from 'express';

// ---------------- Types ----------------
interface UserRecord {
  id: number;
  login: string;
  passwordHash: string;
  /** Выбранное оформление интерфейса: 'velvet' | 'atelier' */
  theme?: string;
}

interface ClientRecord {
  id: number;
  name: string;
  phone: string;
  birth_date: string | null;
  notes: string;
  telegram_chat_id: string | null;
  tg_token: string;
  created_at: string;
}

interface ServiceRecord {
  id: number;
  name: string;
  duration_min: number;
  price: number;
  color: string;
  is_active: boolean;
}

type ApptStatus = 'confirmed' | 'completed' | 'cancelled' | 'no_show';

interface AppointmentRecord {
  id: number;
  client_id: number;
  service_id: number;
  start_at: string; // YYYY-MM-DDTHH:mm
  end_at: string;   // YYYY-MM-DDTHH:mm
  status: ApptStatus;
  price: number;
  comment: string;
  source: 'owner' | 'online';
  client_confirmed: boolean | null;
}

interface ExpenseRecord {
  id: number;
  date: string; // YYYY-MM-DD
  category: string;
  amount: number;
  comment: string;
}

interface TimeBlockRecord {
  id: number;
  start_at: string; // YYYY-MM-DDTHH:mm
  end_at: string;   // YYYY-MM-DDTHH:mm
  comment: string;
}

interface SettingsMap {
  salon_name: string;
  salon_address: string;
  work_start: string;
  work_end: string;
  slot_step: string;
  work_days: string; // "0,1,2,3,4,5" (Mon=0..Sun=6)
  booking_horizon_days: string;
  min_lead_minutes: string;
  tz: string;
}

interface StoreData {
  nextId: {
    user: number;
    client: number;
    service: number;
    appointment: number;
    expense: number;
    timeBlock: number;
  };
  users: UserRecord[];
  clients: ClientRecord[];
  services: ServiceRecord[];
  appointments: AppointmentRecord[];
  expenses: ExpenseRecord[];
  timeBlocks: TimeBlockRecord[];
  settings: SettingsMap;
}

// ---------------- Config & Security ----------------
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const TOKEN_SECRET = process.env.JWT_SECRET || 'nail-crm-dev-secret-change-in-prod';
if (IS_PROD && TOKEN_SECRET === 'nail-crm-dev-secret-change-in-prod') {
  console.warn(
    '[warn] JWT_SECRET не задан: используется секрет по умолчанию. ' +
      'Задайте переменную окружения JWT_SECRET в настройках проекта на Amvera.',
  );
}
/** Демо-данные при первом запуске. Отключить: SEED_DEMO=false */
const SEED_DEMO = (process.env.SEED_DEMO || 'true').toLowerCase() !== 'false';
/** Резервные копии файла данных: храним N суток в DATA_DIR/backups. Отключить: BACKUP_DAYS=0 */
const BACKUP_DAYS = Math.max(0, Number(process.env.BACKUP_DAYS ?? 7) || 0);
// Data directory resolution order:
// 1. DATA_DIR — set to /data on Amvera, where the persistent volume is mounted.
// 2. ./data — local development fallback, keeps `npm run dev` working unchanged.
// On Amvera the app code lives in /app, which is replaced on every rebuild, so
// relying on the fallback there would wipe all CRM data on each deploy.
function defaultDataDir(): string {
  // На Amvera данные должны лежать на постоянном томе /data: каталог приложения
  // пересоздаётся при каждой сборке. Если том примонтирован — используем его даже
  // без переменной окружения, иначе локальная разработка пишет в ./data.
  if (process.env.DATA_DIR) return process.env.DATA_DIR;
  // Vercel: код лежит на read-only файловой системе, писать можно только в /tmp.
  // Данные в /tmp временные (живут до перезапуска функции), но приложение работает.
  if (process.env.VERCEL) return '/tmp/nail-crm-data';
  // Сначала пробуем /data (Amvera persistent volume), затем ./data (локальная разработка)
  const possibleDirs = ['/data', path.resolve(process.cwd(), 'data')];
  for (const dir of possibleDirs) {
    try {
      fs.accessSync(dir, fs.constants.W_OK);
      // Проверяем, можем ли мы записать в него тестовый файл
      const testFile = path.join(dir, '.write-test');
      fs.writeFileSync(testFile, 'test', 'utf8');
      fs.unlinkSync(testFile);
      return dir;
    } catch {
      // Продолжаем к следующему варианту
    }
  }
  // Если ничего не сработало, возвращаем ./data как последний ressort
  return path.resolve(process.cwd(), 'data');
}
const DATA_DIR = defaultDataDir();
const DATA_FILE = path.join(DATA_DIR, 'nail-crm.json');

// ---------------- Хранилище в Upstash Redis ----------------
// На Vercel файловая система у функции своя и временная: запись в /tmp пропадает,
// когда экземпляр перезапускается, поэтому данные «то видны, то нет». Если в
// проекте подключён Upstash Redis (Vercel Marketplace: Storage), весь стор лежит
// одним JSON-ключом и перечитывается перед каждым /api-запросом — так все
// экземпляры функции работают с одними и теми же данными. Без переменных
// окружения всё работает как раньше, через файл (локальная разработка).
const REDIS_URL = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '')
  .trim()
  .replace(/\/+$/, '');
const REDIS_TOKEN = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();
const REDIS_ENABLED = Boolean(REDIS_URL && REDIS_TOKEN) && process.env.DISABLE_REDIS !== 'true';
const REDIS_KEY = process.env.REDIS_STORE_KEY || 'nail-crm:store';
const REDIS_TIMEOUT_MS = Math.max(500, Number(process.env.REDIS_TIMEOUT_MS || 5000) || 5000);

async function redisCommand<T = unknown>(command: Array<string | number>): Promise<T> {
  const res = await fetch(REDIS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${REDIS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
  });
  const payload = (await res.json().catch(() => null)) as { result?: T; error?: string } | null;
  if (!res.ok || !payload || payload.error) {
    throw new Error(payload?.error || `Upstash HTTP ${res.status}`);
  }
  return payload.result as T;
}

/** Растёт при каждом локальном изменении: защищает свежую запись от устаревшего чтения. */
let storeRevision = 0;
/** Писать в Redis можно только после первого успешного чтения, иначе стартовая демо-база затрёт боевую. */
let redisHydrated = false;
let pendingPersist: Promise<void> = Promise.resolve();
let hydrateInFlight: Promise<void> | null = null;

function persistToRedis(data: StoreData): Promise<void> {
  if (!REDIS_ENABLED || !redisHydrated) return Promise.resolve();
  const snapshot = JSON.stringify(data);
  pendingPersist = pendingPersist
    .then(() => redisCommand(['SET', REDIS_KEY, snapshot]))
    .then(() => undefined)
    .catch((err: unknown) => {
      console.error('Upstash: не удалось сохранить данные:', err instanceof Error ? err.message : err);
    });
  return pendingPersist;
}

async function hydrateFromRedis(): Promise<void> {
  if (!REDIS_ENABLED) return;
  if (hydrateInFlight) return hydrateInFlight;
  hydrateInFlight = (async () => {
    const revisionBefore = storeRevision;
    try {
      const raw = await redisCommand<string | null>(['GET', REDIS_KEY]);
      if (raw === null || raw === '') {
        // В Redis ещё пусто: публикуем текущее состояние (демо-базу или пустую).
        redisHydrated = true;
        await persistToRedis(store);
        return;
      }
      const parsed = JSON.parse(raw) as StoreData;
      if (!parsed || typeof parsed !== 'object') throw new Error('пустой ответ Redis');
      // Если во время чтения запрос успел что-то записать, его данные свежее.
      if (storeRevision === revisionBefore) replaceStore(parsed);
      redisHydrated = true;
    } catch (err: unknown) {
      console.error('Upstash: не удалось прочитать данные:', err instanceof Error ? err.message : err);
    } finally {
      hydrateInFlight = null;
    }
  })();
  return hydrateInFlight;
}
const BLOCKING_STATUSES = new Set<ApptStatus>(['confirmed', 'completed']);
const VALID_STATUSES = new Set<ApptStatus>(['confirmed', 'completed', 'cancelled', 'no_show']);

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, original] = stored.split(':');
  if (!salt || !original) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(original, 'hex');
  if (candidate.length !== target.length) return false;
  return crypto.timingSafeEqual(candidate, target);
}

function createToken(userId: number): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, exp: Date.now() + 30 * 24 * 3600 * 1000 }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed.sub || !parsed.exp || Date.now() > Number(parsed.exp)) return null;
    return Number(parsed.sub);
  } catch {
    return null;
  }
}

// ---------------- Timezone & Date Helpers ----------------
const pad2 = (n: number) => String(n).padStart(2, '0');

function getSalonClock(tz: string): { dateStr: string; timeStr: string; iso: string; minOfDay: number } {
  let zone = tz || 'Europe/Moscow';
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
  } catch {
    zone = 'UTC';
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
  }
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  const hourNum = Number(map.hour === '24' ? '0' : map.hour);
  const minNum = Number(map.minute);
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const timeStr = `${pad2(hourNum)}:${pad2(minNum)}`;
  return {
    dateStr,
    timeStr,
    iso: `${dateStr}T${timeStr}`,
    minOfDay: hourNum * 60 + minNum,
  };
}

function addMinutesToISO(iso: string, minutes: number): string {
  const [datePart, timePart] = iso.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm] = timePart.split(':').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, hh, mm + minutes));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}T${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}`;
}

function addDaysToDateStr(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function weekdayIdxFromDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // Sun=0..Sat=6
  return (jsDay + 6) % 7; // Mon=0..Sun=6
}

function hhmmToMin(s: string): number {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

function minToHHMM(m: number): string {
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

function normalizePhone(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('8')) return '7' + digits.slice(1);
  if (digits.length === 10 && digits.startsWith('9')) return '7' + digits;
  return digits;
}

function daysBetween(olderDateStr: string, newerDateStr: string): number {
  const [y1, m1, d1] = olderDateStr.split('-').map(Number);
  const [y2, m2, d2] = newerDateStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.floor((t2 - t1) / 86400000);
}

// ---------------- Persistence & Seeding ----------------

function ensureDataDir(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (err: unknown) {
    console.error(
      `Failed to create data directory ${DATA_DIR}:`,
      err instanceof Error ? err.message : err,
    );
    throw err;
  }
}

/** Магазин без демо-записей: только настройки и администратор. Нужен, когда SEED_DEMO=false. */
function createEmptyStore(): StoreData {
  const tz = 'Europe/Moscow';
  return {
    nextId: { user: 2, client: 1, service: 1, appointment: 1, expense: 1, timeBlock: 1 },
    users: [{ id: 1, login: 'admin', passwordHash: hashPassword('admin123') }],
    clients: [],
    services: [],
    appointments: [],
    expenses: [],
    timeBlocks: [],
    settings: {
      salon_name: 'Мой салон',
      salon_address: '',
      work_start: '09:00',
      work_end: '21:00',
      slot_step: '30',
      work_days: '0,1,2,3,4,5',
      booking_horizon_days: '21',
      min_lead_minutes: '60',
      tz,
    },
  };
}

function createInitialStore(): StoreData {
  const tz = 'Europe/Moscow';
  const today = getSalonClock(tz).dateStr;
  const at = (dayOffset: number, hh: number, mm = 0) =>
    `${addDaysToDateStr(today, dayOffset)}T${pad2(hh)}:${pad2(mm)}`;

  const services: ServiceRecord[] = [
    { id: 1, name: 'Маникюр + гель-лак', duration_min: 90, price: 2200, color: '#e11d48', is_active: true },
    { id: 2, name: 'Маникюр (классический)', duration_min: 60, price: 1400, color: '#a21caf', is_active: true },
    { id: 3, name: 'Педикюр + гель-лак', duration_min: 90, price: 2600, color: '#7c3aed', is_active: true },
    { id: 4, name: 'Наращивание ногтей', duration_min: 150, price: 3500, color: '#0891b2', is_active: true },
    { id: 5, name: 'Коррекция наращивания', duration_min: 120, price: 2800, color: '#059669', is_active: true },
    { id: 6, name: 'Дизайн / укрепление', duration_min: 30, price: 500, color: '#d97706', is_active: true },
  ];

  const clients: ClientRecord[] = [
    { id: 1, name: 'Анна Смирнова', phone: '79161234567', birth_date: '1992-04-12', notes: 'Аллергия на ацетон! Любит нюдовые оттенки, форма — мягкий квадрат.', telegram_chat_id: '101', tg_token: crypto.randomBytes(12).toString('hex'), created_at: at(-90, 10) },
    { id: 2, name: 'Мария Иванова', phone: '79265557788', birth_date: '1988-11-03', notes: 'Красный гель-лак, миндаль. Постоянный клиент, приходит раз в 3 недели.', telegram_chat_id: '102', tg_token: crypto.randomBytes(12).toString('hex'), created_at: at(-80, 11) },
    { id: 3, name: 'Екатерина Козлова', phone: '79031112233', birth_date: '1995-07-21', notes: 'Педикюр раз в месяц, предпочитает классический френч.', telegram_chat_id: null, tg_token: crypto.randomBytes(12).toString('hex'), created_at: at(-65, 12) },
    { id: 4, name: 'Ольга Петрова', phone: '79150001122', birth_date: '1990-02-08', notes: 'Наращивание, длина 2. Просит напоминания за сутки.', telegram_chat_id: '104', tg_token: crypto.randomBytes(12).toString('hex'), created_at: at(-50, 14) },
    { id: 5, name: 'Виктория Соколова', phone: '79267778899', birth_date: '1998-09-30', notes: 'Любит яркий шиммер и втирку жемчуг.', telegram_chat_id: null, tg_token: crypto.randomBytes(12).toString('hex'), created_at: at(-40, 16) },
    { id: 6, name: 'Дарья Волкова', phone: '79998887766', birth_date: '1993-01-17', notes: 'Не была давно — предложить скидку 15% на обновление.', telegram_chat_id: null, tg_token: crypto.randomBytes(12).toString('hex'), created_at: at(-100, 12) },
    { id: 7, name: 'Алина Морозова', phone: '79057776655', birth_date: '1996-05-25', notes: 'Предпочитает вечерние слоты после 18:00.', telegram_chat_id: null, tg_token: crypto.randomBytes(12).toString('hex'), created_at: at(-110, 14) },
  ];

  let apptId = 1;
  const appts: AppointmentRecord[] = [];
  const pushAppt = (
    clientId: number,
    serviceId: number,
    startAt: string,
    status: ApptStatus,
    source: 'owner' | 'online' = 'owner',
    comment = '',
    confirmed: boolean | null = null,
  ) => {
    const svc = services.find((s) => s.id === serviceId)!;
    appts.push({
      id: apptId++,
      client_id: clientId,
      service_id: serviceId,
      start_at: startAt,
      end_at: addMinutesToISO(startAt, svc.duration_min),
      status,
      price: svc.price,
      comment,
      source,
      client_confirmed: confirmed,
    });
  };

  // Today
  pushAppt(1, 1, at(0, 10, 0), 'completed', 'owner', 'Нюдовая база + микрофренч', true);
  pushAppt(2, 2, at(0, 12, 0), 'completed', 'owner', '', true);
  pushAppt(3, 3, at(0, 14, 0), 'confirmed', 'online', 'Хочу френч, как в прошлый раз', true);
  pushAppt(4, 4, at(0, 16, 30), 'confirmed', 'owner', 'Длина 2, форма балерина');
  pushAppt(5, 2, at(0, 19, 30), 'confirmed', 'online', 'Снятие старого покрытия');

  // Recent days
  pushAppt(2, 1, at(-1, 11, 0), 'completed');
  pushAppt(1, 6, at(-1, 13, 0), 'completed');
  pushAppt(5, 2, at(-1, 15, 0), 'no_show');
  pushAppt(3, 1, at(-2, 10, 0), 'completed', 'online');
  pushAppt(4, 5, at(-3, 12, 0), 'completed');
  pushAppt(6, 1, at(-4, 16, 0), 'cancelled');

  // History for rich chart
  const hist: Array<[number, number, number]> = [
    [-6, 1, 1],
    [-8, 2, 3],
    [-10, 4, 4],
    [-13, 3, 1],
    [-16, 5, 2],
    [-20, 1, 1],
    [-24, 2, 1],
    [-27, 4, 5],
  ];
  for (const [off, cid, sid] of hist) {
    pushAppt(cid, sid, at(off, 12, 0), 'completed');
  }

  // Inactive clients
  pushAppt(6, 1, at(-75, 12, 0), 'completed');
  pushAppt(7, 3, at(-95, 14, 0), 'completed');

  // Upcoming
  pushAppt(1, 1, at(1, 10, 0), 'confirmed', 'owner', '', true);
  pushAppt(2, 2, at(1, 12, 30), 'confirmed', 'online');
  pushAppt(4, 5, at(2, 15, 0), 'confirmed');
  pushAppt(3, 1, at(3, 11, 0), 'confirmed', 'online');

  const expenses: ExpenseRecord[] = [
    { id: 1, date: today, category: 'Материалы', amount: 1200, comment: 'Гель-лаки, базы, топы' },
    { id: 2, date: addDaysToDateStr(today, -2), category: 'Инструменты', amount: 850, comment: 'Керамические фрезы' },
    { id: 3, date: addDaysToDateStr(today, -5), category: 'Материалы', amount: 2300, comment: 'Пилки, бафы, безворсовые салфетки' },
    { id: 4, date: addDaysToDateStr(today, -10), category: 'Аренда', amount: 15000, comment: 'Аренда студии' },
  ];

  const timeBlocks: TimeBlockRecord[] = [
    { id: 1, start_at: at(1, 14, 0), end_at: at(1, 14, 30), comment: 'Обеденный перерыв' },
  ];

  return {
    nextId: {
      user: 2,
      client: clients.length + 1,
      service: services.length + 1,
      appointment: apptId,
      expense: expenses.length + 1,
      timeBlock: timeBlocks.length + 1,
    },
    users: [
      { id: 1, login: 'admin', passwordHash: hashPassword('admin123') },
    ],
    clients,
    services,
    appointments: appts,
    expenses,
    timeBlocks,
    settings: {
      salon_name: 'Atelier Velvet Nails',
      salon_address: 'ул. Покровка, 28, студия 4',
      work_start: '09:00',
      work_end: '21:00',
      slot_step: '30',
      work_days: '0,1,2,3,4,5',
      booking_horizon_days: '21',
      min_lead_minutes: '60',
      tz,
    },
  };
}

function loadStore(): StoreData {
  let raw: string | null;
  try {
    raw = fs.readFileSync(DATA_FILE, 'utf8');
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== 'ENOENT') {
      // EACCES/EROFS/EISDIR: reading is impossible, but the file may still hold
      // real data. Seeding here would overwrite it, so fail loudly instead.
      console.error(`Cannot read ${DATA_FILE}:`, err instanceof Error ? err.message : err);
      throw err;
    }
    raw = null;
  }

  if (raw === null) {
    console.log(`No data file at ${DATA_FILE}, seeding a fresh store`);
    const initial = SEED_DEMO ? createInitialStore() : createEmptyStore();
    saveStore(initial);
    console.log(
      SEED_DEMO ? 'Демо-данные загружены (SEED_DEMO=false отключает их)' : 'Создана пустая база',
    );
    return initial;
  }

  try {
    return JSON.parse(raw) as StoreData;
  } catch (err: unknown) {
    const backup = `${DATA_FILE}.corrupt-${new Date().toISOString().replace(/[:.]/g, '')}`;
    try {
      fs.copyFileSync(DATA_FILE, backup);
    } catch (copyErr: unknown) {
      console.error(
        `${DATA_FILE} is corrupt and backing it up failed (${
          copyErr instanceof Error ? copyErr.message : copyErr
        }); refusing to overwrite it with a seed`,
      );
      throw err;
    }
    console.error(
      `${DATA_FILE} is not valid JSON (${err instanceof Error ? err.message : err}); ` +
        `moved the original to ${backup} and seeded a fresh store`,
    );
    const initial = createInitialStore();
    saveStore(initial);
    return initial;
  }
}

let lastBackupAt = 0;

/** Копия файла данных в DATA_DIR/backups, не чаще раза в сутки; старые чистятся. */
function backupStoreIfDue(): void {
  if (BACKUP_DAYS === 0) return;
  const now = Date.now();
  // Первая запись создаёт файл — копировать ещё нечего.
  if (!fs.existsSync(DATA_FILE)) return;
  if (now - lastBackupAt < 24 * 60 * 60 * 1000) return;
  lastBackupAt = now;
  try {
    const dir = path.join(DATA_DIR, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 10);
    fs.copyFileSync(DATA_FILE, path.join(dir, `nail-crm-${stamp}.json`));
    const keep = new Set(
      Array.from({ length: BACKUP_DAYS }, (_, i) =>
        new Date(now - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      ),
    );
    for (const file of fs.readdirSync(dir)) {
      // Трогаем только наши суточные копии: чужие файлы в папке не удаляем.
      const match = /^nail-crm-(\d{4}-\d{2}-\d{2})\.json$/.exec(file);
      if (match && !keep.has(match[1])) fs.rmSync(path.join(dir, file), { force: true });
    }
  } catch (err: unknown) {
    console.error('Резервная копия не создана:', err instanceof Error ? err.message : err);
  }
}

function saveStore(data: StoreData): void {
  // Каждое изменение уходит в Redis, чтобы его увидели другие экземпляры функции.
  storeRevision += 1;
  void persistToRedis(data);
  try {
    ensureDataDir();
  } catch (err) {
    console.error('Failed to ensure data directory, aborting saveStore:', err instanceof Error ? err.message : err);
    return;
  }
  backupStoreIfDue();
  // Пишем во временный файл и переименовываем: обрыв процесса не оставит полусохранённый JSON.
  const tmp = `${DATA_FILE}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to write data file temp:', err instanceof Error ? err.message : err);
    return;
  }
  try {
    fs.renameSync(tmp, DATA_FILE);
  } catch (err) {
    console.error('Failed to rename data file to final location:', err instanceof Error ? err.message : err);
    // Попытка копирования на случай, если rename не сработает (например, разные файловые системы)
    try {
      fs.copyFileSync(tmp, DATA_FILE);
      console.log('Data file copied instead of renamed');
    } catch (copyErr) {
      console.error('Failed to copy data file as fallback:', copyErr instanceof Error ? copyErr.message : copyErr);
    }
  }
}

ensureDataDir();
const store: StoreData = loadStore();

/** Заменяет содержимое общего стора данными из Redis, не меняя ссылку на объект. */
function replaceStore(next: StoreData): void {
  const target = store as unknown as Record<string, unknown>;
  const source = next as unknown as Record<string, unknown>;
  for (const key of Object.keys(target)) {
    if (source[key] !== undefined) target[key] = source[key];
  }
}

// ---------------- Domain Logic ----------------
function getBusyIntervals(day: string, excludeApptId?: number): Array<[string, string]> {
  const dayStart = `${day}T00:00`;
  const dayEnd = `${addDaysToDateStr(day, 1)}T00:00`;
  const intervals: Array<[string, string]> = [];
  for (const a of store.appointments) {
    if (excludeApptId && a.id === excludeApptId) continue;
    if (BLOCKING_STATUSES.has(a.status) && a.start_at < dayEnd && a.end_at > dayStart) {
      intervals.push([a.start_at, a.end_at]);
    }
  }
  for (const b of store.timeBlocks) {
    if (b.start_at < dayEnd && b.end_at > dayStart) {
      intervals.push([b.start_at, b.end_at]);
    }
  }
  return intervals;
}

function checkOverlap(startAt: string, endAt: string, excludeApptId?: number): string | null {
  for (const a of store.appointments) {
    if (excludeApptId && a.id === excludeApptId) continue;
    if (BLOCKING_STATUSES.has(a.status) && a.start_at < endAt && a.end_at > startAt) {
      return 'Это время уже занято другой записью';
    }
  }
  for (const b of store.timeBlocks) {
    if (b.start_at < endAt && b.end_at > startAt) {
      return 'Это время заблокировано мастером';
    }
  }
  return null;
}

function getSlotsForDay(day: string, serviceId: number | null, isPublic: boolean): Array<{ start: string; end: string; available: boolean }> {
  const st = store.settings;
  let duration = Number(st.slot_step);
  if (serviceId !== null) {
    const svc = store.services.find((s) => s.id === serviceId);
    if (!svc || (isPublic && !svc.is_active)) {
      throw Object.assign(new Error('Услуга не найдена'), { status: 404 });
    }
    duration = svc.duration_min;
  }
  const workDays = (st.work_days || '').split(',').filter(Boolean);
  if (!workDays.includes(String(weekdayIdxFromDateStr(day)))) {
    return [];
  }

  const startMin = hhmmToMin(st.work_start);
  const endMin = hhmmToMin(st.work_end);
  const step = Math.max(5, Number(st.slot_step) || 30);
  const busy = getBusyIntervals(day);

  // CRITICAL FIX FOR BUG 1: Always compare against the salon's configured timezone clock!
  const clock = getSalonClock(st.tz);
  const leadMinutes = Math.max(0, Number(st.min_lead_minutes) || 0);
  const cutoffISO = isPublic ? addMinutesToISO(clock.iso, leadMinutes) : clock.iso;

  const slots: Array<{ start: string; end: string; available: boolean }> = [];
  for (let m = startMin; m + duration <= endMin; m += step) {
    const startISO = `${day}T${minToHHMM(m)}`;
    const endISO = addMinutesToISO(startISO, duration);
    let free = busy.every(([bStart, bEnd]) => !(startISO < bEnd && endISO > bStart));

    // Strictly forbid past slots (and for public booking, slots earlier than now + min_lead_minutes)
    if (startISO <= clock.iso) {
      free = false;
    } else if (isPublic && startISO < cutoffISO) {
      free = false;
    }
    slots.push({ start: startISO, end: endISO, available: free });
  }
  return slots;
}

function enrichAppointment(a: AppointmentRecord) {
  const client = store.clients.find((c) => c.id === a.client_id);
  const service = store.services.find((s) => s.id === a.service_id);
  return {
    ...a,
    client: client || { id: a.client_id, name: 'Удалённый клиент', phone: '', notes: '', birth_date: null, telegram_chat_id: null, tg_token: '' },
    service: service || { id: a.service_id, name: 'Услуга', duration_min: 60, price: a.price, color: '#e11d48', is_active: true },
  };
}

// ---------------- Express App & Middleware ----------------
const app = express();
// Amvera терминирует TLS и передаёт запросы через свой прокси: без этого IP клиента
// в rate-limit будет адресом прокси, а req.protocol — http.
app.set('trust proxy', 1);
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (IS_PROD) {
    // Только в продакшене: dev-превью открывается в iframe платформы,
    // а HSTS на http-локалке браузер запомнил бы надолго.
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
if (IS_PROD) {
  // CSP должна стоять до маршрутов: иначе /api/* успевают ответить без неё.
  const distDir = path.resolve(process.cwd(), 'dist');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Content-Security-Policy', contentSecurityPolicy(distDir));
    next();
  });
}
app.use(express.json({ limit: '1mb' }));

// Перед каждым /api-запросом читаем актуальный стор из Redis, а запись в Redis
// дожидаемся до ответа: иначе Vercel может остановить функцию раньше сохранения.
if (REDIS_ENABLED) {
  app.use('/api', async (_req: Request, res: Response, next: NextFunction) => {
    await hydrateFromRedis();
    const sendJson = res.json.bind(res) as (body?: unknown) => unknown;
    const sendBody = res.send.bind(res) as (body?: unknown) => unknown;
    let flushed = false;
    const flushThenSend = (send: (body?: unknown) => unknown, body?: unknown) => {
      if (flushed) {
        send(body);
        return res;
      }
      flushed = true;
      // pendingPersist не отклоняется: ошибки уже логируются внутри.
      pendingPersist.finally(() => {
        try {
          send(body);
        } catch (err: unknown) {
          console.error('Не удалось отправить ответ:', err instanceof Error ? err.message : err);
        }
      });
      return res;
    };
    res.json = ((body?: unknown) => flushThenSend(sendJson, body)) as Response['json'];
    res.send = ((body?: unknown) => flushThenSend(sendBody, body)) as Response['send'];
    next();
  });
}

// Token Bucket Rate Limiter - smoother handling of burst traffic
interface TokenBucket {
  tokens: number;
  lastRefill: number;
}

const tokenBuckets = new Map<string, { tokens: number; lastRefill: number }>();

const tokenBucketRateLimit = (maxTokens: number, refillRatePerSec: number) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const bucket = tokenBuckets.get(key) || { tokens: maxTokens, lastRefill: now };

    // Refill tokens based on time passed
    const timePassedSec = (now - bucket.lastRefill) / 1000;
    const tokensToAdd = timePassedSec * refillRatePerSec;
    bucket.tokens = Math.min(maxTokens, bucket.tokens + tokensToAdd);
    bucket.lastRefill = now;

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      tokenBuckets.set(key, bucket);
      next();
    } else {
      // Calculate when next token will be available
      const retryAfter = Math.ceil((1 - bucket.tokens) / refillRatePerSec);
      res.set('Retry-After', retryAfter.toString());
      res.status(429).json({ detail: 'Слишком много запросов. Попробуйте позже.' });
    }
  };
};

// More generous limits with token bucket algorithm
const slotsRateLimit = tokenBucketRateLimit(120, 2);   // 120 tokens, refill 2/sec = ~120 req/min burst
const bookRateLimit = tokenBucketRateLimit(30, 0.5);    // 30 tokens, refill 0.5/sec = ~30 req/min burst
const generalRateLimit = tokenBucketRateLimit(200, 5);  // 200 tokens, refill 5/sec for other public endpoints

// Middleware for caching public API responses
app.use((req: Request, res: Response, next: NextFunction) => {
  const path = req.path;
  // Cache services (10 minutes)
  if (path === '/api/public/services' && req.method === 'GET') {
    res.setHeader('Cache-Control', 'public, max-age=600');
  }
  // Cache config settings (1 hour)
  else if (path === '/api/public/config' && req.method === 'GET') {
    res.setHeader('Cache-Control', 'public, max-age=3600');
  }
  // Do not cache slots or appointments (they change frequently)
  next();
});

interface AuthRequest extends Request {
  userId?: number;
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const userId = token ? verifyToken(token) : null;
  if (!userId) {
    res.status(401).json({ detail: 'Требуется авторизация' });
    return;
  }
  req.userId = userId;
  next();
}

// Health: используется балансировщиком Amvera и для проверки после деплоя
app.get('/api/health', (_req, res) => {
  let dataWritable = true;
  try {
    ensureDataDir();
    fs.accessSync(DATA_DIR, fs.constants.W_OK);
  } catch {
    dataWritable = false;
  }
  res.status(dataWritable ? 200 : 503).json({
    ok: dataWritable,
    data: dataWritable ? 'ok' : 'read-only',
    dataDir: DATA_DIR,
    storage: REDIS_ENABLED ? (redisHydrated ? 'upstash' : 'upstash-pending') : 'file',
    counts: {
      clients: store.clients.length,
      appointments: store.appointments.length,
      services: store.services.length,
    },
    uptime: Math.round(process.uptime()),
    version: process.env.APP_VERSION || 'dev',
  });
});

// ---------------- Защита входа от перебора ----------------
// Простой счётчик неудачных попыток: ключ = IP + логин. Успешный вход сбрасывает
// счётчик, окно — 10 минут. Без этого форму входа можно перебирать скриптом.
const LOGIN_MAX_FAILS = Math.max(3, Number(process.env.LOGIN_MAX_FAILS || 8) || 8);
const LOGIN_WINDOW_MS =
  Math.max(1, Number(process.env.LOGIN_WINDOW_MINUTES || 10) || 10) * 60 * 1000;

interface LoginFail {
  count: number;
  until: number;
}
const loginFails = new Map<string, LoginFail>();

function loginKey(req: Request, login: string): string {
  return `${req.ip || 'unknown'}|${login.toLowerCase()}`;
}

function loginLockRemaining(key: string): number {
  const bucket = loginFails.get(key);
  if (!bucket) return 0;
  if (bucket.count < LOGIN_MAX_FAILS) return 0;
  return Math.max(0, bucket.until - Date.now());
}

function registerLoginFail(key: string): void {
  const now = Date.now();
  const bucket = loginFails.get(key);
  if (!bucket || bucket.until < now) {
    loginFails.set(key, { count: 1, until: now + LOGIN_WINDOW_MS });
    return;
  }
  bucket.count += 1;
  bucket.until = now + LOGIN_WINDOW_MS;
}

// Чистим устаревшие записи, чтобы Map не рос бесконечно.
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of loginFails) {
    if (bucket.until < now) loginFails.delete(key);
  }
}, LOGIN_WINDOW_MS).unref();

// ---------------- Экспорт данных ----------------
const STATUS_RU: Record<ApptStatus, string> = {
  confirmed: 'Подтверждена',
  completed: 'Выполнена',
  cancelled: 'Отменена',
  no_show: 'Не пришла',
};

/** CSV для Excel: BOM (иначе кириллица ломается), точка с запятой как разделитель. */
function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function sendCsv(
  res: Response,
  filename: string,
  header: string[],
  rows: Array<Array<unknown>>,
): void {
  const body =
    '\uFEFF' +
    [header, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n') +
    '\r\n';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(body);
}

function clientStats(clientId: number) {
  const own = store.appointments.filter(
    (a) => a.client_id === clientId && a.status !== 'cancelled',
  );
  const completed = own.filter((a) => a.status === 'completed');
  const last = own
    .map((a) => a.start_at.slice(0, 10))
    .sort()
    .pop();
  return {
    visits: completed.length,
    spent: completed.reduce((sum, a) => sum + a.price, 0),
    lastVisit: last || '',
  };
}

function backupDir(): string {
  return path.join(DATA_DIR, 'backups');
}

// ---------------- Auth ----------------
app.post('/api/auth/login', (req, res) => {
  const login = String(req.body?.login || '').trim();
  const password = String(req.body?.password || '');
  const key = loginKey(req, login);

  const lockedMs = loginLockRemaining(key);
  if (lockedMs > 0) {
    const minutes = Math.max(1, Math.ceil(lockedMs / 60000));
    res.setHeader('Retry-After', String(Math.ceil(lockedMs / 1000)));
    res.status(429).json({
      detail: `Слишком много неудачных попыток входа. Повторите через ${minutes} мин.`,
    });
    return;
  }

  const user = store.users.find((u) => u.login === login);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    registerLoginFail(key);
    const left = LOGIN_MAX_FAILS - (loginFails.get(key)?.count || 0);
    res.status(401).json({
      detail:
        left > 0 && left <= 3
          ? `Неверный логин или пароль. Осталось попыток: ${left}`
          : 'Неверный логин или пароль',
    });
    return;
  }
  loginFails.delete(key);
  res.json({ token: createToken(user.id), login: user.login });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  const user = store.users.find((u) => u.id === req.userId);
  if (!user) {
    res.status(401).json({ detail: 'Пользователь не найден' });
    return;
  }
  res.json({
    id: user.id,
    login: user.login,
    theme: user.theme || 'velvet',
    // Подсказка интерфейсу: демо-пароль admin123 в проде — дыра в безопасности.
    password_is_default: verifyPassword('admin123', user.passwordHash),
  });
});

// Единственная настройка профиля, которая не про безопасность: оформление интерфейса.
app.post('/api/auth/preferences', requireAuth, (req: AuthRequest, res) => {
  const user = store.users.find((u) => u.id === req.userId);
  if (!user) {
    res.status(401).json({ detail: 'Пользователь не найден' });
    return;
  }
  const theme = String(req.body?.theme || '');
  if (theme !== 'velvet' && theme !== 'atelier') {
    res.status(422).json({ detail: 'Неизвестное оформление' });
    return;
  }
  user.theme = theme;
  saveStore(store);
  res.json({ ok: true, theme });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthRequest, res) => {
  const oldPw = String(req.body?.old_password || '');
  const newPw = String(req.body?.new_password || '');
  const user = store.users.find((u) => u.id === req.userId);
  if (!user || !verifyPassword(oldPw, user.passwordHash)) {
    res.status(400).json({ detail: 'Текущий пароль указан неверно' });
    return;
  }
  if (newPw.length < 8) {
    res.status(422).json({ detail: 'Новый пароль должен быть не короче 8 символов' });
    return;
  }
  user.passwordHash = hashPassword(newPw);
  saveStore(store);
  res.json({ ok: true });
});

// ---------------- Public Booking API ----------------
// Rate limiting removed - was causing 429 errors on public booking endpoints
// The token bucket implementation is kept for potential future use but not applied to public endpoints
app.get('/api/public/config', (_req, res) => {
  const st = store.settings;
  const clock = getSalonClock(st.tz);
  res.json({
    salon_name: st.salon_name,
    salon_address: st.salon_address,
    work_days: st.work_days,
    work_start: st.work_start,
    work_end: st.work_end,
    booking_horizon_days: Number(st.booking_horizon_days),
    min_lead_minutes: Number(st.min_lead_minutes),
    tz: st.tz,
    salon_now: clock.iso,
    salon_today: clock.dateStr,
    bot_username: null,
    demo: true,
  });
});

app.get('/api/public/services', (_req, res) => {
  const active = store.services
    .filter((s) => s.is_active)
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  res.json(active);
});

app.get('/api/public/slots', (req, res) => {
  // No rate limiting - was causing 429 errors
  const day = String(req.query.date || '');
  const serviceId = Number(req.query.service_id);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !serviceId) {
    res.status(422).json({ detail: 'Некорректные параметры даты или услуги' });
    return;
  }
  const st = store.settings;
  const clock = getSalonClock(st.tz);
  const horizon = Number(st.booking_horizon_days);
  const maxDay = addDaysToDateStr(clock.dateStr, horizon);
  if (day < clock.dateStr || day > maxDay) {
    res.json([]);
    return;
  }
  try {
    const slots = getSlotsForDay(day, serviceId, true).filter((s) => s.available);
    res.json(slots);
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status || 400;
    const message = err instanceof Error ? err.message : 'Ошибка подбора слотов';
    res.status(status).json({ detail: message });
  }
});

app.post('/api/public/book', (req, res) => { // No rate limiting - was causing 429 errors
  const name = String(req.body?.name || '').trim();
  const rawPhone = String(req.body?.phone || '');
  const serviceId = Number(req.body?.service_id);
  const startAt = String(req.body?.start_at || '').slice(0, 16);
  const comment = String(req.body?.comment || '').trim();

  if (name.length < 2) {
    res.status(422).json({ detail: 'Укажите ваше имя (минимум 2 символа)' });
    return;
  }
  const phone = normalizePhone(rawPhone);
  if (phone.length < 10) {
    res.status(422).json({ detail: 'Укажите корректный номер телефона (10–11 цифр)' });
    return;
  }
  const service = store.services.find((s) => s.id === serviceId && s.is_active);
  if (!service) {
    res.status(404).json({ detail: 'Услуга недоступна для записи' });
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(startAt)) {
    res.status(422).json({ detail: 'Некорректное время записи' });
    return;
  }

  const st = store.settings;
  const clock = getSalonClock(st.tz);
  const day = startAt.slice(0, 10);
  const horizon = Number(st.booking_horizon_days);
  const maxDay = addDaysToDateStr(clock.dateStr, horizon);

  if (day < clock.dateStr || day > maxDay) {
    res.status(422).json({ detail: 'Эта дата недоступна для онлайн-записи' });
    return;
  }
  if (startAt <= clock.iso) {
    res.status(422).json({ detail: 'Нельзя записаться на время, которое уже прошло' });
    return;
  }
  const minAllowedISO = addMinutesToISO(clock.iso, Math.max(0, Number(st.min_lead_minutes) || 0));
  if (startAt < minAllowedISO) {
    res.status(422).json({ detail: 'Слишком близко к текущему времени — выберите более поздний слот' });
    return;
  }

  const slots = getSlotsForDay(day, service.id, true);
  const matched = slots.find((s) => s.start === startAt && s.available);
  if (!matched) {
    res.status(409).json({ detail: 'Этот слот уже занят или недоступен. Выберите другое время.' });
    return;
  }

  const endAt = addMinutesToISO(startAt, service.duration_min);
  const conflict = checkOverlap(startAt, endAt);
  if (conflict) {
    res.status(409).json({ detail: conflict });
    return;
  }

  let client = store.clients.find((c) => c.phone === phone);
  if (!client) {
    client = {
      id: store.nextId.client++,
      name,
      phone,
      birth_date: null,
      notes: '',
      telegram_chat_id: null,
      tg_token: crypto.randomBytes(12).toString('hex'),
      created_at: clock.iso,
    };
    store.clients.push(client);
  }

  const appt: AppointmentRecord = {
    id: store.nextId.appointment++,
    client_id: client.id,
    service_id: service.id,
    start_at: startAt,
    end_at: endAt,
    status: 'confirmed',
    price: service.price,
    comment,
    source: 'online',
    client_confirmed: null,
  };
  store.appointments.push(appt);
  saveStore(store);

  res.status(201).json({
    ok: true,
    appointment: {
      start_at: appt.start_at,
      end_at: appt.end_at,
      service: service.name,
      price: service.price,
    },
    salon_name: st.salon_name,
    salon_address: st.salon_address,
  });
});

// ---------------- Settings (Auth) ----------------
app.get('/api/settings', requireAuth, (_req, res) => {
  res.json({
    ...store.settings,
    telegram_enabled: false,
    bot_username: null,
  });
});

app.put('/api/settings', requireAuth, (req, res) => {
  const next = { ...store.settings, ...req.body };
  if (hhmmToMin(next.work_start) >= hhmmToMin(next.work_end)) {
    res.status(422).json({ detail: 'Время начала работы должно быть раньше окончания' });
    return;
  }
  const step = Number(next.slot_step);
  if (![10, 15, 20, 30, 60].includes(step)) {
    res.status(422).json({ detail: 'Шаг сетки должен быть 10, 15, 20, 30 или 60 мин' });
    return;
  }
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: next.tz });
  } catch {
    res.status(422).json({ detail: 'Некорректный часовой пояс' });
    return;
  }
  store.settings = {
    salon_name: String(next.salon_name || 'Nail Studio').trim(),
    salon_address: String(next.salon_address || '').trim(),
    work_start: String(next.work_start),
    work_end: String(next.work_end),
    slot_step: String(step),
    work_days: String(next.work_days || ''),
    booking_horizon_days: String(Math.min(90, Math.max(1, Number(next.booking_horizon_days) || 14))),
    min_lead_minutes: String(Math.min(1440, Math.max(0, Number(next.min_lead_minutes) || 0))),
    tz: String(next.tz || 'Europe/Moscow'),
  };
  saveStore(store);
  res.json({ ...store.settings, telegram_enabled: false, bot_username: null });
});

// ---------------- Services (Auth) ----------------
app.get('/api/services', requireAuth, (_req, res) => {
  const list = [...store.services].sort((a, b) => {
    if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
    return a.name.localeCompare(b.name, 'ru');
  });
  res.json(list);
});

app.post('/api/services', requireAuth, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const durationMin = Number(req.body?.duration_min);
  const price = Number(req.body?.price);
  const color = String(req.body?.color || '#e11d48');
  const isActive = req.body?.is_active !== false;
  if (!name || durationMin < 5 || price < 0) {
    res.status(422).json({ detail: 'Проверьте название, длительность и цену услуги' });
    return;
  }
  const svc: ServiceRecord = {
    id: store.nextId.service++,
    name,
    duration_min: durationMin,
    price,
    color,
    is_active: isActive,
  };
  store.services.push(svc);
  saveStore(store);
  res.status(201).json(svc);
});

app.patch('/api/services/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const svc = store.services.find((s) => s.id === id);
  if (!svc) {
    res.status(404).json({ detail: 'Услуга не найдена' });
    return;
  }
  svc.name = String(req.body?.name ?? svc.name).trim();
  svc.duration_min = Number(req.body?.duration_min ?? svc.duration_min);
  svc.price = Number(req.body?.price ?? svc.price);
  svc.color = String(req.body?.color ?? svc.color);
  svc.is_active = req.body?.is_active !== undefined ? Boolean(req.body.is_active) : svc.is_active;
  saveStore(store);
  res.json(svc);
});

app.delete('/api/services/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const idx = store.services.findIndex((s) => s.id === id);
  if (idx === -1) {
    res.status(404).json({ detail: 'Услуга не найдена' });
    return;
  }
  const used = store.appointments.some((a) => a.service_id === id);
  if (used) {
    res.status(409).json({
      detail: 'По этой услуге есть записи — нельзя удалить. Отключите её (снимите «Активна»), чтобы скрыть из записи.',
    });
    return;
  }
  store.services.splice(idx, 1);
  saveStore(store);
  res.json({ ok: true });
});

// ---------------- Clients (Auth) ----------------
app.get('/api/clients', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const digitsQ = q.replace(/\D/g, '');
  let list = [...store.clients];
  if (q) {
    list = list.filter(
      (c) => c.name.toLowerCase().includes(q) || (digitsQ && c.phone.includes(digitsQ)),
    );
  }
  list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  res.json(list);
});

app.post('/api/clients', requireAuth, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const phone = normalizePhone(String(req.body?.phone || ''));
  if (!name) {
    res.status(422).json({ detail: 'Укажите имя клиента' });
    return;
  }
  if (phone.length < 6) {
    res.status(422).json({ detail: 'Укажите корректный номер телефона' });
    return;
  }
  const clash = store.clients.find((c) => c.phone === phone);
  if (clash) {
    res.status(409).json({ detail: `Клиент с этим номером уже есть: «${clash.name}»` });
    return;
  }
  const client: ClientRecord = {
    id: store.nextId.client++,
    name,
    phone,
    birth_date: req.body?.birth_date || null,
    notes: String(req.body?.notes || ''),
    telegram_chat_id: null,
    tg_token: crypto.randomBytes(12).toString('hex'),
    created_at: getSalonClock(store.settings.tz).iso,
  };
  store.clients.push(client);
  saveStore(store);
  res.status(201).json(client);
});

app.get('/api/clients/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const client = store.clients.find((c) => c.id === id);
  if (!client) {
    res.status(404).json({ detail: 'Клиент не найден' });
    return;
  }
  const appts = store.appointments
    .filter((a) => a.client_id === id)
    .sort((a, b) => b.start_at.localeCompare(a.start_at))
    .map(enrichAppointment);
  const completed = appts.filter((a) => a.status === 'completed');
  const totalSpent = Math.round(completed.reduce((s, a) => s + (a.price || 0), 0) * 100) / 100;
  res.json({
    client,
    stats: {
      visits: completed.length,
      total_spent: totalSpent,
      last_visit: completed[0]?.start_at || null,
    },
    appointments: appts,
  });
});

app.patch('/api/clients/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const client = store.clients.find((c) => c.id === id);
  if (!client) {
    res.status(404).json({ detail: 'Клиент не найден' });
    return;
  }
  const name = String(req.body?.name ?? client.name).trim();
  const phone = normalizePhone(String(req.body?.phone ?? client.phone));
  if (phone.length < 6) {
    res.status(422).json({ detail: 'Укажите корректный номер телефона' });
    return;
  }
  const clash = store.clients.find((c) => c.phone === phone && c.id !== id);
  if (clash) {
    res.status(409).json({ detail: `Этот номер уже записан у клиента «${clash.name}»` });
    return;
  }
  client.name = name;
  client.phone = phone;
  client.birth_date = req.body?.birth_date !== undefined ? req.body.birth_date : client.birth_date;
  client.notes = req.body?.notes !== undefined ? String(req.body.notes) : client.notes;
  saveStore(store);
  res.json(client);
});

app.delete('/api/clients/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const idx = store.clients.findIndex((c) => c.id === id);
  if (idx === -1) {
    res.status(404).json({ detail: 'Клиент не найден' });
    return;
  }
  const force = req.query.force === 'true';
  const count = store.appointments.filter((a) => a.client_id === id).length;
  if (count > 0 && !force) {
    res.status(409).json({
      detail: `У клиента есть записи (${count} шт.). Удалите их или подтвердите удаление вместе с записями.`,
    });
    return;
  }
  store.appointments = store.appointments.filter((a) => a.client_id !== id);
  store.clients.splice(idx, 1);
  saveStore(store);
  res.json({ ok: true });
});

// ---------------- Appointments & Slots (Auth) ----------------
app.get('/api/appointments', requireAuth, (req, res) => {
  const dateFrom = String(req.query.from || '');
  const dateTo = String(req.query.to || '');
  const start = `${dateFrom}T00:00`;
  const end = `${addDaysToDateStr(dateTo, 1)}T00:00`;
  const list = store.appointments
    .filter((a) => a.start_at < end && a.end_at > start)
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
    .map(enrichAppointment);
  res.json(list);
});

app.post('/api/appointments', requireAuth, (req, res) => {
  const clientId = Number(req.body?.client_id);
  const serviceId = Number(req.body?.service_id);
  const startAt = String(req.body?.start_at || '').slice(0, 16);
  const clock = getSalonClock(store.settings.tz);
  if (startAt < clock.iso) {
    res.status(400).json({ detail: 'Нельзя создать запись на прошедшее время' });
    return;
  }
  const client = store.clients.find((c) => c.id === clientId);
  const service = store.services.find((s) => s.id === serviceId);
  if (!client || !service) {
    res.status(404).json({ detail: 'Клиент или услуга не найдены' });
    return;
  }
  const endAt = addMinutesToISO(startAt, service.duration_min);
  const conflict = checkOverlap(startAt, endAt);
  if (conflict) {
    res.status(409).json({ detail: conflict });
    return;
  }
  const appt: AppointmentRecord = {
    id: store.nextId.appointment++,
    client_id: client.id,
    service_id: service.id,
    start_at: startAt,
    end_at: endAt,
    status: 'confirmed',
    price: req.body?.price !== undefined && req.body?.price !== null ? Number(req.body.price) : service.price,
    comment: String(req.body?.comment || ''),
    source: 'owner',
    client_confirmed: null,
  };
  store.appointments.push(appt);
  saveStore(store);
  res.status(201).json(enrichAppointment(appt));
});

app.patch('/api/appointments/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const appt = store.appointments.find((a) => a.id === id);
  if (!appt) {
    res.status(404).json({ detail: 'Запись не найдена' });
    return;
  }
  const body = req.body || {};
  if (body.status !== undefined) {
    if (!VALID_STATUSES.has(body.status)) {
      res.status(422).json({ detail: 'Недопустимый статус' });
      return;
    }
    appt.status = body.status;
  }
  if (body.client_id !== undefined) {
    if (!store.clients.some((c) => c.id === Number(body.client_id))) {
      res.status(404).json({ detail: 'Клиент не найден' });
      return;
    }
    appt.client_id = Number(body.client_id);
  }
  if (body.service_id !== undefined) {
    if (!store.services.some((s) => s.id === Number(body.service_id))) {
      res.status(404).json({ detail: 'Услуга не найдена' });
      return;
    }
    appt.service_id = Number(body.service_id);
  }
  if (body.comment !== undefined) {
    appt.comment = String(body.comment || '');
  }
  if (body.price !== undefined) {
    const svc = store.services.find((s) => s.id === appt.service_id);
    appt.price = body.price !== null ? Number(body.price) : (svc?.price ?? appt.price);
  }
  if (body.start_at !== undefined || body.service_id !== undefined) {
    const newStart = body.start_at ? String(body.start_at).slice(0, 16) : appt.start_at;
    if (body.start_at && newStart !== appt.start_at && newStart < getSalonClock(store.settings.tz).iso) {
      res.status(400).json({ detail: 'Нельзя перенести запись на прошедшее время' });
      return;
    }
    const svc = store.services.find((s) => s.id === appt.service_id)!;
    const endAt = addMinutesToISO(newStart, svc.duration_min);
    const conflict = checkOverlap(newStart, endAt, appt.id);
    if (conflict) {
      res.status(409).json({ detail: conflict });
      return;
    }
    appt.start_at = newStart;
    appt.end_at = endAt;
  }
  saveStore(store);
  res.json(enrichAppointment(appt));
});

app.delete('/api/appointments/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const idx = store.appointments.findIndex((a) => a.id === id);
  if (idx === -1) {
    res.status(404).json({ detail: 'Запись не найдена' });
    return;
  }
  store.appointments.splice(idx, 1);
  saveStore(store);
  res.json({ ok: true });
});

app.get('/api/slots', requireAuth, (req, res) => {
  const day = String(req.query.date || '');
  const serviceId = req.query.service_id ? Number(req.query.service_id) : null;
  try {
    res.json(getSlotsForDay(day, serviceId, false));
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status || 400;
    const message = err instanceof Error ? err.message : 'Ошибка';
    res.status(status).json({ detail: message });
  }
});

// ---------------- Time Blocks (Auth) ----------------
app.get('/api/time-blocks', requireAuth, (req, res) => {
  const dateFrom = String(req.query.from || '');
  const dateTo = String(req.query.to || '');
  const start = `${dateFrom}T00:00`;
  const end = `${addDaysToDateStr(dateTo, 1)}T00:00`;
  const list = store.timeBlocks
    .filter((b) => b.start_at < end && b.end_at > start)
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
  res.json(list);
});

app.post('/api/time-blocks', requireAuth, (req, res) => {
  const startAt = String(req.body?.start_at || '').slice(0, 16);
  const endAt = String(req.body?.end_at || '').slice(0, 16);
  const comment = String(req.body?.comment || '').trim();
  if (startAt < getSalonClock(store.settings.tz).iso) {
    res.status(400).json({ detail: 'Нельзя заблокировать прошедшее время' });
    return;
  }
  const conflict = checkOverlap(startAt, endAt);
  if (conflict) {
    res.status(409).json({ detail: conflict });
    return;
  }
  const block: TimeBlockRecord = {
    id: store.nextId.timeBlock++,
    start_at: startAt,
    end_at: endAt,
    comment,
  };
  store.timeBlocks.push(block);
  saveStore(store);
  res.status(201).json(block);
});

app.delete('/api/time-blocks/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const idx = store.timeBlocks.findIndex((b) => b.id === id);
  if (idx === -1) {
    res.status(404).json({ detail: 'Блок не найден' });
    return;
  }
  store.timeBlocks.splice(idx, 1);
  saveStore(store);
  res.status(204).end();
});

// ---------------- Overview & Analytics (Auth) ----------------
app.get('/api/overview/stats', requireAuth, (req, res) => {
  const year = Number(req.query.year);
  const month = Number(req.query.month);
  if (!year || !month || month < 1 || month > 12) {
    res.status(422).json({ detail: 'Некорректный год или месяц' });
    return;
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = `${year}-${pad2(month)}-`;
  const stats: Record<string, number> = {};
  for (let d = 1; d <= daysInMonth; d++) stats[String(d)] = 0;

  for (const a of store.appointments) {
    if (!BLOCKING_STATUSES.has(a.status)) continue;
    if (a.start_at.startsWith(prefix)) {
      const dayNum = Number(a.start_at.slice(8, 10));
      stats[String(dayNum)] = (stats[String(dayNum)] || 0) + 1;
    }
  }
  res.json(stats);
});

app.get('/api/expenses', requireAuth, (req, res) => {
  const dateFrom = String(req.query.from || '');
  const dateTo = String(req.query.to || '');
  const list = store.expenses
    .filter((e) => e.date >= dateFrom && e.date <= dateTo)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  res.json(list);
});

app.post('/api/expenses', requireAuth, (req, res) => {
  const date = String(req.body?.date || '');
  const category = String(req.body?.category || 'Материалы');
  const amount = Number(req.body?.amount);
  const comment = String(req.body?.comment || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(amount > 0)) {
    res.status(422).json({ detail: 'Укажите дату и положительную сумму' });
    return;
  }
  const expense: ExpenseRecord = {
    id: store.nextId.expense++,
    date,
    category,
    amount,
    comment,
  };
  store.expenses.push(expense);
  saveStore(store);
  res.status(201).json(expense);
});

app.delete('/api/expenses/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const idx = store.expenses.findIndex((e) => e.id === id);
  if (idx === -1) {
    res.status(404).json({ detail: 'Расход не найден' });
    return;
  }
  store.expenses.splice(idx, 1);
  saveStore(store);
  res.json({ ok: true });
});

app.get('/api/analytics/summary', requireAuth, (req, res) => {
  const dateFrom = String(req.query.from || '');
  const dateTo = String(req.query.to || '');
  const start = `${dateFrom}T00:00`;
  const end = `${addDaysToDateStr(dateTo, 1)}T00:00`;

  const appts = store.appointments.filter((a) => a.start_at >= start && a.start_at < end);
  const completed = appts.filter((a) => a.status === 'completed');
  const revenue = Math.round(completed.reduce((s, a) => s + (a.price || 0), 0) * 100) / 100;

  const byDay: Record<string, number> = {};
  const svcStats = new Map<number, { name: string; color: string; count: number; revenue: number }>();

  for (const a of completed) {
    const day = a.start_at.slice(0, 10);
    byDay[day] = (byDay[day] || 0) + (a.price || 0);
    const svc = store.services.find((s) => s.id === a.service_id);
    const cur = svcStats.get(a.service_id) || {
      name: svc?.name || 'Услуга',
      color: svc?.color || '#e11d48',
      count: 0,
      revenue: 0,
    };
    cur.count += 1;
    cur.revenue += a.price || 0;
    svcStats.set(a.service_id, cur);
  }

  const days: Array<{ date: string; revenue: number }> = [];
  let cursor = dateFrom;
  while (cursor <= dateTo) {
    days.push({ date: cursor, revenue: Math.round((byDay[cursor] || 0) * 100) / 100 });
    cursor = addDaysToDateStr(cursor, 1);
  }

  const expensesTotal = Math.round(
    store.expenses
      .filter((e) => e.date >= dateFrom && e.date <= dateTo)
      .reduce((s, e) => s + e.amount, 0) * 100,
  ) / 100;

  const statusCounts = {
    confirmed: appts.filter((a) => a.status === 'confirmed').length,
    completed: completed.length,
    cancelled: appts.filter((a) => a.status === 'cancelled').length,
    no_show: appts.filter((a) => a.status === 'no_show').length,
  };

  const topServices = [...svcStats.values()]
    .sort((a, b) => b.count - a.count || b.revenue - a.revenue)
    .slice(0, 5)
    .map((t) => ({ ...t, revenue: Math.round(t.revenue * 100) / 100 }));

  res.json({
    revenue,
    completed_count: completed.length,
    avg_check: completed.length ? Math.round((revenue / completed.length) * 100) / 100 : 0,
    expenses: expensesTotal,
    net_profit: Math.round((revenue - expensesTotal) * 100) / 100,
    revenue_by_day: days,
    top_services: topServices,
    status_counts: statusCounts,
  });
});

app.get('/api/analytics/inactive', requireAuth, (req, res) => {
  const days = Math.min(365, Math.max(7, Number(req.query.days || 60)));
  const today = getSalonClock(store.settings.tz).dateStr;
  const result = [];

  for (const client of store.clients) {
    const completed = store.appointments
      .filter((a) => a.client_id === client.id && a.status === 'completed')
      .sort((a, b) => b.start_at.localeCompare(a.start_at));
    if (completed.length === 0) continue;
    const last = completed[0].start_at;
    const diff = daysBetween(last.slice(0, 10), today);
    if (diff >= days) {
      result.push({
        id: client.id,
        name: client.name,
        phone: client.phone,
        last_visit: last,
        days_ago: diff,
        visits: completed.length,
        total_spent: Math.round(completed.reduce((s, a) => s + (a.price || 0), 0) * 100) / 100,
        has_telegram: Boolean(client.telegram_chat_id),
      });
    }
  }
  result.sort((a, b) => b.days_ago - a.days_ago);
  res.json(result);
});

// ---------------- Экспорт: резервные копии и CSV ----------------
// Владелица студии должна уметь забрать свои данные в любой момент:
// JSON-снимок всей базы и таблицы для Excel.

/** Полный снимок базы — можно сохранить и позже загрузить вручную. */
app.get('/api/backup/export', requireAuth, (_req, res) => {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent(`nail-crm-backup-${stamp}.json`)}`,
  );
  res.setHeader('Cache-Control', 'no-store');
  res.send(
    JSON.stringify(
      { exported_at: new Date().toISOString(), app: 'nail-crm', version: 1, data: store },
      null,
      2,
    ),
  );
});

/** Список автоматических суточных копий в DATA_DIR/backups. */
app.get('/api/backup/list', requireAuth, (_req, res) => {
  const dir = backupDir();
  if (!fs.existsSync(dir)) {
    res.json({ items: [] });
    return;
  }
  const items = fs
    .readdirSync(dir)
    .filter((file) => /^[\w.-]+\.json$/.test(file))
    .map((file) => {
      const stat = fs.statSync(path.join(dir, file));
      return { name: file, size: stat.size, created_at: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 30);
  res.json({ items });
});

/** Скачивание конкретной копии. Имя проверяем по basename — без обхода каталогов. */
app.get('/api/backup/download/:name', requireAuth, (req, res) => {
  const name = path.basename(String(req.params.name));
  const file = path.join(backupDir(), name);
  if (!/^[\w.-]+\.json$/.test(name) || !file.startsWith(backupDir() + path.sep) || !fs.existsSync(file)) {
    res.status(404).json({ detail: 'Копия не найдена' });
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
  );
  res.setHeader('Cache-Control', 'no-store');
  res.send(fs.readFileSync(file));
});

app.get('/api/export/clients.csv', requireAuth, (_req, res) => {
  const rows = [...store.clients]
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
    .map((client) => {
      const stats = clientStats(client.id);
      return [
        client.name,
        client.phone,
        client.birth_date || '',
        stats.visits,
        stats.spent,
        stats.lastVisit,
        client.notes,
      ];
    });
  sendCsv(
    res,
    'clients.csv',
    ['Имя', 'Телефон', 'День рождения', 'Визитов', 'Потрачено, ₽', 'Последний визит', 'Заметки'],
    rows,
  );
});

app.get('/api/export/appointments.csv', requireAuth, (req, res) => {
  const from = String(req.query.from || '');
  const to = String(req.query.to || '');
  const rows = store.appointments
    .filter((a) => (!from || a.start_at.slice(0, 10) >= from) && (!to || a.start_at.slice(0, 10) <= to))
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
    .map((a) => {
      const client = store.clients.find((c) => c.id === a.client_id);
      const service = store.services.find((sv) => sv.id === a.service_id);
      return [
        a.start_at.slice(0, 10),
        a.start_at.slice(11, 16),
        client?.name || '',
        client?.phone || '',
        service?.name || '',
        service?.duration_min || '',
        a.price,
        STATUS_RU[a.status] || a.status,
        a.source === 'online' ? 'Онлайн-запись' : 'Кабинет',
        a.comment,
      ];
    });
  sendCsv(
    res,
    from || to ? `appointments-${from || 'any'}_${to || 'any'}.csv` : 'appointments.csv',
    [
      'Дата',
      'Время',
      'Клиент',
      'Телефон',
      'Услуга',
      'Длительность, мин',
      'Цена, ₽',
      'Статус',
      'Источник',
      'Комментарий',
    ],
    rows,
  );
});

app.get('/api/export/expenses.csv', requireAuth, (req, res) => {
  const from = String(req.query.from || '');
  const to = String(req.query.to || '');
  const rows = store.expenses
    .filter((e) => (!from || e.date >= from) && (!to || e.date <= to))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => [e.date, e.category, e.amount, e.comment]);
  const total = store.expenses
    .filter((e) => (!from || e.date >= from) && (!to || e.date <= to))
    .reduce((sum, e) => sum + e.amount, 0);
  sendCsv(res, 'expenses.csv', ['Дата', 'Статья', 'Сумма, ₽', 'Комментарий'], [
    ...rows,
    ['Итого', '', total, ''],
  ]);
});

// ---------------- QR-код страницы онлайн-записи ----------------
/** Базовый адрес для ссылок в QR: PUBLIC_URL из окружения или текущий домен запроса. */
function publicBaseUrl(req: Request): string {
  const explicit = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  if (explicit) return explicit;
  return `${req.protocol}://${req.get('host') || `localhost:${PORT}`}`;
}

/** SVG собираем сами: нужен только чёрно-белый код, без зависимостей на рендер. */
function qrSvg(text: string, size: number): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 4; // «тихая зона» — по стандарту не меньше 4 модулей
  const total = count + quiet * 2;
  const cell = size / total;
  let rects = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (!qr.isDark(row, col)) continue;
      rects +=
        `<rect x="${((col + quiet) * cell).toFixed(2)}" y="${((row + quiet) * cell).toFixed(2)}"` +
        ` width="${cell.toFixed(2)}" height="${cell.toFixed(2)}"/>`;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" ` +
    `viewBox="0 0 ${size} ${size}" role="img" aria-label="QR-код страницы онлайн-записи">` +
    `<rect width="${size}" height="${size}" fill="#ffffff"/>` +
    `<g fill="#1a1016">${rects}</g></svg>`
  );
}

app.get('/api/public/booking-qr.svg', (req, res) => {
  const size = Math.min(1200, Math.max(120, Number(req.query.size) || 320));
  const url = `${publicBaseUrl(req)}/book`;
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('Content-Disposition', `inline; filename="booking-qr.svg"`);
  res.send(qrSvg(url, Math.round(size)));
});

// ---------------- Экспорт записей в календарь (.ics) ----------------
function icsEscape(text: string): string {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Строка iCalendar не длиннее 75 октетов — длинные переносим с пробелом в начале. */
function icsFold(line: string): string {
  if (Buffer.byteLength(line, 'utf8') <= 75) return line;
  const out: string[] = [];
  let current = '';
  for (const char of line) {
    if (Buffer.byteLength(current + char, 'utf8') > 74) {
      out.push(current);
      current = ' ' + char;
    } else {
      current += char;
    }
  }
  out.push(current);
  return out.join('\r\n');
}

function icsStamp(iso: string): string {
  // «2026-12-18T14:30» → «20261218T143000». Время «плавающее» (без Z):
  // календарь телефона покажет его в своём часовом поясе, как и ждёт мастер.
  return iso.replace(/[-:]/g, '').slice(0, 13) + '00';
}

app.get('/api/export/calendar.ics', requireAuth, (req, res) => {
  const from = String(req.query.from || '');
  const to = String(req.query.to || '');
  const now = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nail Studio CRM//RU',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${icsEscape(store.settings.salon_name || 'Записи')}`,
  ];
  for (const a of store.appointments) {
    if (a.status === 'cancelled') continue;
    if (from && a.start_at.slice(0, 10) < from) continue;
    if (to && a.start_at.slice(0, 10) > to) continue;
    const client = store.clients.find((c) => c.id === a.client_id);
    const service = store.services.find((sv) => sv.id === a.service_id);
    lines.push(
      'BEGIN:VEVENT',
      `UID:appt-${a.id}-${a.start_at.replace(/\D/g, '')}@nail-crm`,
      `DTSTAMP:${now}`,
      `DTSTART:${icsStamp(a.start_at)}`,
      `DTEND:${icsStamp(a.end_at)}`,
      `SUMMARY:${icsEscape(`${client?.name || 'Клиент'} — ${service?.name || 'Услуга'}`)}`,
      `DESCRIPTION:${icsEscape(
        [
          client?.phone ? `Телефон: ${client.phone}` : '',
          service ? `Услуга: ${service.name}, ${service.duration_min} мин` : '',
          `Стоимость: ${a.price} ₽`,
          a.comment,
        ]
          .filter(Boolean)
          .join('\n'),
      )}`,
      'STATUS:CONFIRMED',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  const body = lines.map(icsFold).join('\r\n') + '\r\n';
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent('nail-crm-appointments.ics')}`,
  );
  res.setHeader('Cache-Control', 'no-store');
  res.send(body);
});

// ---------------- Импорт клиентов из CSV ----------------
/** Разбор CSV: кавычки, удвоенные кавычки внутри, точка с запятой или запятая. */
function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/)[0] || '';
  const delimiter =
    (firstLine.match(/;/g)?.length || 0) >= (firstLine.match(/,/g)?.length || 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (quoted) {
      if (char === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

const CSV_ALIASES: Record<string, string[]> = {
  name: ['имя', 'name', 'клиент', 'фио', 'имя клиента'],
  phone: ['телефон', 'phone', 'номер', 'тел', 'мобильный', 'номер телефона'],
  birth_date: ['день рождения', 'дата рождения', 'birthday', 'birth_date', 'др'],
  notes: ['заметки', 'notes', 'комментарий', 'примечание'],
};

/** «12.04.1992» и «12/04/1992» приводим к «1992-04-12». */
function parseBirthDate(raw: string): string | null {
  const value = (raw || '').trim();
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const dotted = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(value);
  if (dotted) {
    const [, d, m, y] = dotted;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return null;
}

app.post('/api/import/clients', requireAuth, (req, res) => {
  const csv = String(req.body?.csv || '');
  if (csv.trim().length < 3) {
    res.status(422).json({ detail: 'Пустой файл: вставьте строки из таблицы' });
    return;
  }
  const rows = parseCsv(csv);
  if (rows.length === 0) {
    res.status(422).json({ detail: 'Не удалось разобрать ни одной строки' });
    return;
  }

  // Ищем шапку: если в первой строке есть знакомые названия колонок — используем её.
  const headerCells = rows[0].map((cell) => cell.trim().toLowerCase());
  const columnIndex: Record<string, number> = {};
  for (const [key, aliases] of Object.entries(CSV_ALIASES)) {
    const index = headerCells.findIndex((cell) => aliases.includes(cell));
    if (index >= 0) columnIndex[key] = index;
  }
  const hasHeader = Object.keys(columnIndex).length > 0;
  if (!hasHeader) {
    columnIndex.name = 0;
    columnIndex.phone = 1;
    columnIndex.birth_date = 2;
    columnIndex.notes = 3;
  }
  const dataRows = hasHeader ? rows.slice(1) : rows;

  const existingPhones = new Set(store.clients.map((c) => normalizePhone(c.phone)).filter(Boolean));
  let created = 0;
  let duplicates = 0;
  const invalid: string[] = [];
  const nowIso = new Date().toISOString();

  for (const row of dataRows) {
    const name = String(row[columnIndex.name] ?? '').trim().slice(0, 120);
    const phone = normalizePhone(String(row[columnIndex.phone] ?? ''));
    if (name.length < 2 || phone.length < 10) {
      invalid.push((name || phone || 'строка без имени').slice(0, 60));
      continue;
    }
    if (existingPhones.has(phone)) {
      duplicates += 1;
      continue;
    }
    existingPhones.add(phone);
    store.clients.push({
      id: store.nextId.client++,
      name,
      phone,
      birth_date: parseBirthDate(String(row[columnIndex.birth_date] ?? '')),
      notes: String(row[columnIndex.notes] ?? '').trim().slice(0, 1000),
      telegram_chat_id: null,
      tg_token: crypto.randomBytes(12).toString('hex'),
      created_at: nowIso,
    });
    created += 1;
  }

  if (created > 0) saveStore(store);
  res.json({
    created,
    duplicates,
    invalid: invalid.length,
    invalid_samples: invalid.slice(0, 5),
    total: dataRows.length,
  });
});

// ---------------- Восстановление из снимка базы ----------------
/** Аккуратно приводим записи из чужого файла к внутреннему формату. */
interface PreparedRestore {
  clients: ClientRecord[];
  services: ServiceRecord[];
  appointments: AppointmentRecord[];
  expenses: ExpenseRecord[];
  timeBlocks: TimeBlockRecord[];
  settings: SettingsMap;
  nextId: StoreData['nextId'];
  counts: Record<string, number>;
}

function prepareRestore(raw: unknown): PreparedRestore | string {
  const payload = (raw ?? {}) as Record<string, unknown>;
  const data = ((payload.data ?? payload) ?? {}) as Record<string, unknown>;
  const clientsRaw = Array.isArray(data.clients) ? data.clients : null;
  const servicesRaw = Array.isArray(data.services) ? data.services : null;
  const apptsRaw = Array.isArray(data.appointments) ? data.appointments : null;
  if (!clientsRaw || !servicesRaw || !apptsRaw) {
    return 'В файле нет полей clients, services и appointments — это не снимок CRM';
  }
  if (clientsRaw.length + servicesRaw.length + apptsRaw.length === 0) {
    return 'Снимок пустой: восстанавливать нечего';
  }

  const nowIso = new Date().toISOString();
  const clients: ClientRecord[] = clientsRaw
    .map((item) => item as Record<string, unknown>)
    .filter((c) => Number.isFinite(Number(c.id)))
    .map((c) => ({
      id: Number(c.id),
      name: String(c.name ?? '').slice(0, 120) || 'Без имени',
      phone: normalizePhone(String(c.phone ?? '')),
      birth_date: c.birth_date ? String(c.birth_date).slice(0, 10) : null,
      notes: String(c.notes ?? '').slice(0, 2000),
      telegram_chat_id: c.telegram_chat_id ? String(c.telegram_chat_id) : null,
      tg_token: String(c.tg_token ?? '') || crypto.randomBytes(12).toString('hex'),
      created_at: String(c.created_at ?? nowIso),
    }));

  const services: ServiceRecord[] = servicesRaw
    .map((item) => item as Record<string, unknown>)
    .filter((sv) => Number.isFinite(Number(sv.id)))
    .map((sv) => ({
      id: Number(sv.id),
      name: String(sv.name ?? '').slice(0, 120) || 'Услуга',
      duration_min: Math.max(5, Number(sv.duration_min) || 60),
      price: Math.max(0, Number(sv.price) || 0),
      color: String(sv.color ?? '') || '#e11d48',
      is_active: sv.is_active !== false,
    }));

  const statuses: ApptStatus[] = ['confirmed', 'completed', 'cancelled', 'no_show'];
  const appointments: AppointmentRecord[] = apptsRaw
    .map((item) => item as Record<string, unknown>)
    .filter((a) => Number.isFinite(Number(a.id)) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(a.start_at ?? '')))
    .map((a) => ({
      id: Number(a.id),
      client_id: Number(a.client_id) || 0,
      service_id: Number(a.service_id) || 0,
      start_at: String(a.start_at).slice(0, 16),
      end_at: String(a.end_at ?? a.start_at).slice(0, 16),
      status: statuses.includes(a.status as ApptStatus) ? (a.status as ApptStatus) : 'confirmed',
      price: Math.max(0, Number(a.price) || 0),
      comment: String(a.comment ?? '').slice(0, 2000),
      source: a.source === 'online' ? 'online' : 'owner',
      client_confirmed:
        a.client_confirmed === true ? true : a.client_confirmed === false ? false : null,
    }));

  const expenses: ExpenseRecord[] = (Array.isArray(data.expenses) ? data.expenses : [])
    .map((item) => item as Record<string, unknown>)
    .filter((e) => /^\d{4}-\d{2}-\d{2}/.test(String(e.date ?? '')))
    .map((e) => ({
      id: Number(e.id) || 0,
      date: String(e.date).slice(0, 10),
      category: String(e.category ?? 'Прочее').slice(0, 80),
      amount: Math.max(0, Number(e.amount) || 0),
      comment: String(e.comment ?? '').slice(0, 2000),
    }));

  const timeBlocks: TimeBlockRecord[] = (Array.isArray(data.timeBlocks) ? data.timeBlocks : [])
    .map((item) => item as Record<string, unknown>)
    .filter((b) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(b.start_at ?? '')))
    .map((b) => ({
      id: Number(b.id) || 0,
      start_at: String(b.start_at).slice(0, 16),
      end_at: String(b.end_at ?? b.start_at).slice(0, 16),
      comment: String(b.comment ?? '').slice(0, 500),
    }));

  const settingsRaw = (data.settings ?? {}) as Record<string, unknown>;
  const settings: SettingsMap = { ...store.settings };
  for (const key of Object.keys(settings) as Array<keyof SettingsMap>) {
    const value = settingsRaw[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      settings[key] = String(value) as never;
    }
  }

  const expensesWithIds = expenses.map((e, i) => ({ ...e, id: e.id || i + 1 }));
  const blocksWithIds = timeBlocks.map((b, i) => ({ ...b, id: b.id || i + 1 }));

  return {
    clients,
    services,
    appointments,
    expenses: expensesWithIds,
    timeBlocks: blocksWithIds,
    settings,
    // Идентификаторы не должны пересечься с восстановленными.
    nextId: {
      user: Math.max(1, ...store.users.map((u) => u.id)) + 1,
      client: Math.max(0, ...clients.map((c) => c.id)) + 1,
      service: Math.max(0, ...services.map((sv) => sv.id)) + 1,
      appointment: Math.max(0, ...appointments.map((a) => a.id)) + 1,
      expense: Math.max(0, ...expensesWithIds.map((e) => e.id)) + 1,
      timeBlock: Math.max(0, ...blocksWithIds.map((b) => b.id)) + 1,
    },
    counts: {
      clients: clients.length,
      services: services.length,
      appointments: appointments.length,
      expenses: expensesWithIds.length,
    },
  };
}

app.post('/api/backup/restore', requireAuth, (req, res) => {
  // Сначала проверяем файл, и только потом трогаем данные: битый снимок
  // не должен ни менять базу, ни плодить страховочные копии.
  const prepared = prepareRestore(req.body?.snapshot ?? req.body);
  if (typeof prepared === 'string') {
    res.status(422).json({ detail: prepared });
    return;
  }

  // Страховка: перед заменой данных сохраняем текущий файл рядом.
  let safety: string | null = null;
  if (fs.existsSync(DATA_FILE)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    safety = `nail-crm-before-restore-${stamp}.json`;
    try {
      fs.copyFileSync(DATA_FILE, path.join(DATA_DIR, safety));
    } catch (err: unknown) {
      console.error('Не удалось сохранить страховочную копию:', err instanceof Error ? err.message : err);
      safety = null;
    }
  }

  store.clients = prepared.clients;
  store.services = prepared.services;
  store.appointments = prepared.appointments;
  store.expenses = prepared.expenses;
  store.timeBlocks = prepared.timeBlocks;
  store.settings = prepared.settings;
  store.nextId = prepared.nextId;
  saveStore(store);

  res.json({ ok: true, counts: prepared.counts, safety_copy: safety });
});

// ---------------- Project Export ZIP ----------------
app.get('/api/download-project', (_req, res) => {
  // Служебная ручка для разработки: на сервере она отдаёт исходники кому угодно.
  if (IS_PROD) {
    res.status(404).json({ detail: 'Not found' });
    return;
  }
  try {
    const outZip = '/tmp/nail-crm-updated.zip';
    const script = [
      'import os, zipfile',
      `root = ${JSON.stringify(process.cwd())}`,
      `out = ${JSON.stringify(outZip)}`,
      'skip_dirs = {"node_modules", "dist", "data", ".git", ".aistudio"}',
      'skip_files = {".env", "bun.lock"}',
      'with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:',
      '    for dirpath, dirnames, filenames in os.walk(root):',
      '        dirnames[:] = [d for d in dirnames if d not in skip_dirs]',
      '        for fn in filenames:',
      '            if fn in skip_files or fn.endswith(".log"):',
      '                continue',
      '            full = os.path.join(dirpath, fn)',
      '            rel = os.path.relpath(full, root)',
      '            zf.write(full, rel)',
    ].join('\n');
    execFileSync('python3', ['-c', script], { timeout: 15000 });
    res.download(outZip, 'nail-crm-updated.zip');
  } catch (err: unknown) {
    res.status(500).json({ detail: 'Не удалось собрать архив проекта' });
  }
});

// ---------------- Security: Content-Security-Policy ----------------
let cspCache: string | null = null;

/** CSP собирается один раз: хеши инлайновых скриптов берём из собранного index.html. */
function contentSecurityPolicy(distDir: string): string {
  if (cspCache) return cspCache;
  let scriptSrc = "'self'";
  try {
    const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    for (const match of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
      const hash = crypto.createHash('sha256').update(match[1], 'utf8').digest('base64');
      scriptSrc += ` 'sha256-${hash}'`;
    }
  } catch {
    // Без index.html CSP соберём без хешей — хуже не станет.
  }
  cspCache = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join('; ');
  return cspCache;
}

// ---------------- Vite / Static Serving ----------------
const IMMUTABLE = /\.(js|css|woff2?|webp|png|jpe?g|svg|ico)$/i;

async function start() {
  // Неизвестные /api/* должны отвечать JSON-ошибкой, а не index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ detail: 'Не найдено' });
  });

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      console.error(`[fatal] Нет сборки фронтенда в ${distDir}. Запустите npm run build.`);
      process.exit(1);
    }
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          // Хешированные файлы из assets/ можно кэшировать навсегда,
          // а index.html — нельзя, иначе после деплоя браузер покажет старую сборку.
          res.setHeader(
            'Cache-Control',
            IMMUTABLE.test(filePath) ? 'public, max-age=31536000, immutable' : 'no-cache',
          );
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    // Vite нужен только в разработке. Динамический импорт, чтобы в продакшене
    // его код (и rollup/esbuild внутри) вообще не попадал в память процесса.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nail Studio CRM listening on http://0.0.0.0:${PORT}`);
    console.log(`CRM data file: ${DATA_FILE}`);
    console.log(`Режим: ${IS_PROD ? 'production' : 'development'}`);
  });

  // Amvera присылает SIGTERM при передеплое: даём завершить текущие ответы.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      console.log(`${signal}: останавливаем сервер`);
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 8000).unref();
    });
  }
}

start();
