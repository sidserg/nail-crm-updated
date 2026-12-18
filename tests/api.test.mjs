/**
 * Смоук-тесты API: поднимают собранный сервер на временной папке данных
 * и проверяют то, что чаще всего ломается при правках — авторизацию, CRUD,
 * экспорт данных и заголовки безопасности.
 *
 * Запуск: npm test   (сначала собирает dist-server/server.js)
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = 3400 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nail-crm-test-'));
const SERVER = path.join(ROOT, 'dist-server', 'server.js');

let child;
let token = '';
let clientId = 0;
let serviceId = 0;
let appointmentId = 0;

async function req(pathname, { method = 'GET', body, token: auth } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) headers.Authorization = `Bearer ${auth}`;
  const res = await fetch(BASE + pathname, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const bytes = Buffer.from(await res.arrayBuffer());
  const text = bytes.toString('utf8');
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // CSV/HTML — не JSON
  }
  return { res, status: res.status, text, bytes, json };
}

async function waitForServer(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // сервер ещё стартует
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('Сервер не поднялся за отведённое время');
}

before(async () => {
  assert.ok(fs.existsSync(SERVER), 'Нет dist-server/server.js — сначала npm run build');
  child = spawn(process.execPath, [SERVER], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(PORT),
      DATA_DIR,
      JWT_SECRET: 'test-secret',
      SEED_DEMO: 'false',
      BACKUP_DAYS: '3',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', () => {});
  child.stderr.on('data', (chunk) => process.stderr.write(String(chunk)));
  await waitForServer();
});

after(() => {
  child?.kill('SIGTERM');
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
});

describe('служебные эндпоинты', () => {
  it('health отвечает ok и показывает каталог данных', async () => {
    const { status, json } = await req('/api/health');
    assert.equal(status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.data, 'ok');
    assert.equal(json.dataDir, DATA_DIR);
  });

  it('неизвестный /api/* отдаёт JSON-404, а не index.html', async () => {
    const { status, json } = await req('/api/no-such-route');
    assert.equal(status, 404);
    assert.equal(json.detail, 'Не найдено');
  });

  it('отдаёт заголовки безопасности', async () => {
    const { res } = await req('/api/health');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.match(res.headers.get('referrer-policy') || '', /strict-origin/);
    assert.match(res.headers.get('content-security-policy') || '', /default-src 'self'/);
  });

  it('SPA-маршрут отдаётся без кэша', async () => {
    const { status, res, text } = await req('/analytics');
    assert.equal(status, 200);
    assert.match(text, /<div id="root">/);
    assert.equal(res.headers.get('cache-control'), 'no-cache');
  });
});

describe('авторизация', () => {
  it('закрытые эндпоинты требуют токен', async () => {
    const { status, json } = await req('/api/clients');
    assert.equal(status, 401);
    assert.equal(json.detail, 'Требуется авторизация');
  });

  it('неверный пароль даёт 401 без подсказки, что логин существует', async () => {
    const { status, json } = await req('/api/auth/login', {
      method: 'POST',
      body: { login: 'admin', password: 'wrong' },
    });
    assert.equal(status, 401);
    assert.match(json.detail, /Неверный логин или пароль/);
  });

  it('перебор пароля блокируется 429 с Retry-After', async () => {
    let last;
    for (let i = 0; i < 9; i += 1) {
      last = await req('/api/auth/login', {
        method: 'POST',
        body: { login: 'brute-force', password: `bad-${i}` },
      });
    }
    assert.equal(last.status, 429);
    assert.ok(Number(last.res.headers.get('retry-after')) > 0);
  });

  it('admin входит и получает токен', async () => {
    const { status, json } = await req('/api/auth/login', {
      method: 'POST',
      body: { login: 'admin', password: 'admin123' },
    });
    assert.equal(status, 200);
    assert.ok(json.token);
    token = json.token;
  });

  it('/auth/me сообщает про пароль по умолчанию', async () => {
    const { json } = await req('/api/auth/me', { token });
    assert.equal(json.login, 'admin');
    assert.equal(json.password_is_default, true);
  });
});

describe('рабочие данные', () => {
  it('создаёт услугу', async () => {
    const { status, json } = await req('/api/services', {
      method: 'POST',
      token,
      body: { name: 'Маникюр', duration_min: 60, price: 2500, color: '#e11d48' },
    });
    assert.ok(status === 200 || status === 201);
    serviceId = json.id;
    assert.ok(serviceId);
  });

  it('создаёт клиента и находит его в списке', async () => {
    const created = await req('/api/clients', {
      method: 'POST',
      token,
      body: { name: 'Тестова Анна', phone: '+79990001122', notes: 'аллергия на гель' },
    });
    assert.ok(created.status === 200 || created.status === 201);
    clientId = created.json.id;
    const list = await req('/api/clients', { token });
    assert.equal(list.status, 200);
    const items = Array.isArray(list.json) ? list.json : list.json.items;
    assert.ok(items.some((c) => c.id === clientId));
  });

  it('создаёт запись на завтра и видит её в календаре', async () => {
    const day = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
    const created = await req('/api/appointments', {
      method: 'POST',
      token,
      body: {
        client_id: clientId,
        service_id: serviceId,
        start_at: `${day}T12:00`,
        comment: 'тест',
      },
    });
    assert.ok(created.status === 200 || created.status === 201);
    appointmentId = created.json.id;
    const list = await req(`/api/appointments?from=${day}&to=${day}`, { token });
    assert.equal(list.status, 200);
    const items = Array.isArray(list.json) ? list.json : list.json.items;
    assert.ok(items.some((a) => a.id === appointmentId));
  });

  it('считает статистику обзора', async () => {
    const now = new Date();
    const { status, json } = await req(
      `/api/overview/stats?year=${now.getUTCFullYear()}&month=${now.getUTCMonth() + 1}`,
      { token },
    );
    assert.equal(status, 200);
    assert.ok(json && typeof json === 'object');
  });

  it('меняет пароль только с корректным текущим', async () => {
    const bad = await req('/api/auth/change-password', {
      method: 'POST',
      token,
      body: { old_password: 'nope', new_password: 'longenough' },
    });
    assert.equal(bad.status, 400);
    const short = await req('/api/auth/change-password', {
      method: 'POST',
      token,
      body: { old_password: 'admin123', new_password: '123' },
    });
    assert.equal(short.status, 422);
  });
});

describe('экспорт данных', () => {
  it('CSV клиентов: BOM, точка с запятой, кириллические заголовки', async () => {
    const { status, res, bytes, text } = await req('/api/export/clients.csv', { token });
    assert.equal(status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/csv/);
    // BOM проверяем по байтам: fetch вырезает его при чтении как текста.
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'нужен BOM для Excel');
    const [header, first] = text.slice(1).split('\r\n');
    assert.match(header, /Имя;Телефон/);
    assert.match(first, /Тестова Анна/);
  });

  it('CSV записей содержит созданную запись', async () => {
    const { status, text } = await req('/api/export/appointments.csv', { token });
    assert.equal(status, 200);
    assert.match(text, /Тестова Анна/);
    assert.match(text, /Маникюр/);
  });

  it('CSV расходов заканчивается итоговой строкой', async () => {
    const { status, text } = await req('/api/export/expenses.csv', { token });
    assert.equal(status, 200);
    assert.match(text, /Итого/);
  });

  it('полный снимок базы отдаётся как файл', async () => {
    const { status, res, json } = await req('/api/backup/export', { token });
    assert.equal(status, 200);
    assert.match(res.headers.get('content-disposition') || '', /attachment/);
    assert.equal(json.app, 'nail-crm');
    assert.ok(Array.isArray(json.data.clients));
    assert.equal(json.data.clients.length, 1);
  });

  it('список копий отдаёт массив', async () => {
    const { status, json } = await req('/api/backup/list', { token });
    assert.equal(status, 200);
    assert.ok(Array.isArray(json.items));
  });

  it('скачивание копии с чужим именем не проходит', async () => {
    const { status } = await req('/api/backup/download/..%2F..%2Fnail-crm.json', { token });
    assert.equal(status, 404);
  });

  it('экспорт закрыт без токена', async () => {
    const { status } = await req('/api/backup/export');
    assert.equal(status, 401);
  });
});

describe('новые возможности: QR, календарь, импорт, восстановление', () => {
  it('QR-код отдаётся как SVG без авторизации', async () => {
    const { status, res, text } = await req('/api/public/booking-qr.svg?size=240');
    assert.equal(status, 200);
    assert.match(res.headers.get('content-type') || '', /image\/svg\+xml/);
    assert.ok(text.startsWith('<svg'), 'должен начинаться с тега svg');
    assert.match(text, /width="240"/);
    assert.ok((text.match(/<rect/g) || []).length > 20, 'модули QR должны быть нарисованы');
  });

  it('записи выгружаются в календарь (.ics)', async () => {
    const { status, res, text } = await req('/api/export/calendar.ics', { token });
    assert.equal(status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/calendar/);
    assert.match(text, /BEGIN:VCALENDAR/);
    assert.match(text, /BEGIN:VEVENT/);
    assert.match(text, /SUMMARY:Тестова Анна — Маникюр/);
    assert.match(text, /DTSTART:\d{8}T\d{6}/);
    assert.match(text, /^\s/m, 'длинные строки должны переноситься');
  });

  it('импорт CSV добавляет новых и пропускает дубликаты', async () => {
    const csv = [
      'Имя;Телефон;День рождения;Заметки',
      'Ольга Петрова;8 916 555 11 22;12.04.1992;любит нюд',
      'Тестова Анна;+7 (999) 000-11-22;;уже в базе',
      'Строка без телефона;;;',
    ].join('\n');
    const { status, json } = await req('/api/import/clients', {
      method: 'POST',
      token,
      body: { csv },
    });
    assert.equal(status, 200);
    assert.equal(json.created, 1);
    assert.equal(json.duplicates, 1);
    assert.equal(json.invalid, 1);

    const list = await req('/api/clients', { token });
    const items = Array.isArray(list.json) ? list.json : list.json.items;
    const imported = items.find((c) => c.name === 'Ольга Петрова');
    assert.ok(imported, 'импортированный клиент должен появиться');
    assert.equal(imported.phone, '79165551122');
    assert.equal(imported.birth_date, '1992-04-12');
  });

  it('импорт без данных отвечает 422', async () => {
    const { status } = await req('/api/import/clients', { method: 'POST', token, body: { csv: '' } });
    assert.equal(status, 422);
  });

  it('восстановление заменяет данные и делает страховочную копию', async () => {
    const snapshotRes = await req('/api/backup/export', { token });
    const snapshot = snapshotRes.json;
    const before = snapshot.data.clients.length;

    await req('/api/clients', {
      method: 'POST',
      token,
      body: { name: 'Временный Клиент', phone: '+79991112233' },
    });
    const afterAdd = await req('/api/clients', { token });
    assert.equal((Array.isArray(afterAdd.json) ? afterAdd.json : afterAdd.json.items).length, before + 1);

    const restored = await req('/api/backup/restore', {
      method: 'POST',
      token,
      body: { snapshot },
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.json.counts.clients, before);
    assert.ok(restored.json.safety_copy, 'должна сохраниться страховочная копия');

    const afterRestore = await req('/api/clients', { token });
    const items = Array.isArray(afterRestore.json) ? afterRestore.json : afterRestore.json.items;
    assert.equal(items.length, before);
    assert.ok(!items.some((c) => c.name === 'Временный Клиент'));

    const safety = fs.readdirSync(DATA_DIR).filter((f) => f.startsWith('nail-crm-before-restore-'));
    assert.ok(safety.length > 0, 'файл страховочной копии лежит в каталоге данных');
  });

  it('битый снимок не меняет базу', async () => {
    const before = await req('/api/clients', { token });
    const beforeCount = (Array.isArray(before.json) ? before.json : before.json.items).length;
    const bad = await req('/api/backup/restore', {
      method: 'POST',
      token,
      body: { snapshot: { hello: 'world' } },
    });
    assert.equal(bad.status, 422);
    const after = await req('/api/clients', { token });
    const afterCount = (Array.isArray(after.json) ? after.json : after.json.items).length;
    assert.equal(afterCount, beforeCount);
  });
});
