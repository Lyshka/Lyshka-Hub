import { execFile } from 'child_process';
import { createServer, type IncomingMessage, type ServerResponse } from 'http';
import QRCode from 'qrcode';
import { EAuthTokenPlatformType, LoginSession } from 'steam-session';
import { autostartEnabled, setAutostart } from './autostart.js';
import { renewTokenIfNeeded, runGcSession, type GcStats } from './gc.js';
import { PAGE } from './page.js';
import { loadStore, saveStore } from './store.js';

const PORT = Number(process.env.LYSHKA_CS2_PORT ?? 18734);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const SYNC_EVERY_MS = 30 * 60_000;
const FIRST_SYNC_MS = 20_000;
const background = process.argv.includes('--background');

type Profile = { steamId: string; name: string };
type Login = { message: string; qr: string | null; session: LoginSession };
type Result = { steamId: string; own: boolean } & {
  [K in keyof GcStats]?: number;
};

class UserError extends Error {}

const store = await loadStore();
let profiles: Profile[] = [];
let login: Login | null = null;
let message = store.key ? 'Работает в фоне' : 'Нужно подключить к Lyshka Hub';
let syncing = false;
const notes = new Map<string, string>();
/** Заходы в Steam идут строго по одному. */
let queue: Promise<unknown> = Promise.resolve();

// Сбой внутри библиотек Steam не должен останавливать фоновую работу.
process.on('uncaughtException', (err) => console.error('Сбой:', err.message));
process.on('unhandledRejection', (err) => console.error('Сбой:', String(err)));

function openBrowser() {
  execFile('cmd.exe', ['/c', 'start', '', ORIGIN], () => undefined);
}

function time() {
  return new Date().toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function callHub<T>(
  path: string,
  body: object,
  target = { serverUrl: store.serverUrl, key: store.key },
): Promise<T> {
  if (!target.serverUrl || !target.key) {
    throw new UserError('Сначала подключи программу к Lyshka Hub');
  }
  let response: Response;
  try {
    response = await fetch(`${target.serverUrl}/api/games/cs2-agent/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: target.key, ...body }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new UserError('Lyshka Hub не отвечает');
  }
  if (response.status === 401) {
    throw new UserError('Код больше не действует, получи новый в Lyshka Hub');
  }
  if (!response.ok) {
    throw new UserError(`Lyshka Hub ответил ошибкой ${response.status}`);
  }
  return (await response.json()) as T;
}

async function loadProfiles() {
  profiles = (await callHub<{ profiles: Profile[] }>('profiles', {})).profiles;
}

function toResult(steamId: string, own: boolean, stats: GcStats): Result {
  const known = Object.entries(stats).filter(([, value]) => value != null);
  return { steamId, own, ...Object.fromEntries(known) };
}

/** Свой профиль каждого подключённого аккаунта плюс попытка по остальным. */
async function sync(onlySteamId?: string) {
  await loadProfiles();
  const results: Result[] = [];
  const unlinked = new Set(
    profiles
      .filter((profile) => !store.accounts[profile.steamId]?.token)
      .map((profile) => profile.steamId),
  );

  for (const { steamId } of profiles) {
    const account = store.accounts[steamId];
    if (!account?.token || (onlySteamId && steamId !== onlySteamId)) {
      continue;
    }
    const renewed = await renewTokenIfNeeded(account.token);
    if (renewed) {
      account.token = renewed;
      await saveStore(store);
    }
    const token = account.token;
    const result = await runGcSession({
      refreshToken: token,
      steamId,
      foreignIds: [...unlinked],
    });
    if (result.outcome === 'dead-token') {
      // Пока шёл заход, аккаунт могли подключить заново.
      if (store.accounts[steamId]?.token === token) {
        store.accounts[steamId].token = null;
        await saveStore(store);
      }
      notes.set(steamId, 'Steam завершил вход, подключи заново');
      continue;
    }
    if (result.own) {
      results.push(toResult(steamId, true, result.own));
      notes.set(
        steamId,
        `${result.own.premier ? `Премьер ${result.own.premier}` : 'Рейтинга нет'} · ${time()}`,
      );
    } else {
      notes.set(
        steamId,
        result.outcome === 'busy'
          ? 'Сейчас играют, обновим позже'
          : 'CS2 не ответила, попробуем позже',
      );
    }
    for (const [foreignId, stats] of result.foreign) {
      if (stats.premier != null && unlinked.delete(foreignId)) {
        results.push(toResult(foreignId, false, stats));
        notes.set(
          foreignId,
          `Премьер ${stats.premier} через другой аккаунт · ${time()}`,
        );
      }
    }
  }

  const accounts = Object.entries(store.accounts);
  await callHub('submit', {
    results,
    linked: accounts.filter(([, item]) => item.token).map(([id]) => id),
    lost: accounts.filter(([, item]) => !item.token).map(([id]) => id),
  });
  message = `Работает в фоне · последнее обновление в ${time()}`;
}

function requestSync(onlySteamId?: string) {
  const run = async () => {
    syncing = true;
    try {
      await sync(onlySteamId);
    } catch (err) {
      message = err instanceof UserError ? err.message : 'Не удалось обновить';
      console.error(`${time()} ${String(err)}`);
    } finally {
      syncing = false;
    }
  };
  queue = queue.then(run);
}

async function pair(code: string) {
  const [url, key] = code.split('#');
  let serverUrl: string;
  try {
    const parsed = new URL(url);
    const local = ['localhost', '127.0.0.1'].includes(parsed.hostname);
    if (parsed.protocol !== 'https:' && !local) {
      throw new Error();
    }
    serverUrl = parsed.origin;
  } catch {
    throw new UserError('Код скопирован не полностью');
  }
  if (!key || key.length < 40) {
    throw new UserError('Код скопирован не полностью');
  }
  profiles = (
    await callHub<{ profiles: Profile[] }>('profiles', {}, { serverUrl, key })
  ).profiles;
  store.serverUrl = serverUrl;
  store.key = key;
  await saveStore(store);
  message = 'Подключено. Теперь подключи аккаунты Steam';
  requestSync();
}

function closeLogin() {
  login?.session.cancelLoginAttempt();
  login = null;
}

async function startLogin(steamId: string) {
  const profile = profiles.find((item) => item.steamId === steamId);
  if (!profile) {
    throw new UserError('Аккаунт не найден в Lyshka Hub');
  }
  closeLogin();
  const session = new LoginSession(EAuthTokenPlatformType.SteamClient, {
    machineId: true,
    machineFriendlyName: 'Lyshka Hub Connector',
  });
  session.loginTimeout = 180_000;
  const current: Login = { message: 'Создаём QR-код', qr: null, session };
  login = current;
  const show = (text: string) => {
    current.message = text;
    current.qr = null;
  };
  session.on('error', () => show('Steam не подтвердил вход'));
  session.on('timeout', () => show('Время QR-кода истекло, начни заново'));
  session.on('remoteInteraction', () => {
    current.message = 'Подтверди вход в приложении Steam';
  });
  session.on('authenticated', () => {
    void (async () => {
      if (login !== current) {
        return;
      }
      // В приложении мог быть выбран другой аккаунт: берём тот, чей вход.
      const actualId = session.steamID.getSteamID64();
      const actual = profiles.find((item) => item.steamId === actualId);
      if (!actual) {
        show('Этого аккаунта нет в Lyshka Hub. Переключи его в приложении Steam');
        return;
      }
      store.accounts[actualId] = {
        name: actual.name,
        token: session.refreshToken,
      };
      await saveStore(store);
      notes.set(actualId, 'Получаем рейтинг');
      login = null;
      requestSync(actualId);
    })().catch(() => show('Не удалось сохранить вход'));
  });

  try {
    const { qrChallengeUrl } = await session.startWithQR();
    if (!qrChallengeUrl) {
      throw new Error('no challenge');
    }
    current.qr = await QRCode.toDataURL(qrChallengeUrl, {
      margin: 1,
      width: 480,
    });
    current.message = `Выбери ${profile.name} в приложении Steam и отсканируй код`;
  } catch {
    show('Steam не ответил, попробуй позже');
  }
}

async function unlink(steamId: string) {
  delete store.accounts[steamId];
  notes.delete(steamId);
  await saveStore(store);
  requestSync(steamId);
}

async function status() {
  const known = new Map(profiles.map((item) => [item.steamId, item.name]));
  for (const [steamId, account] of Object.entries(store.accounts)) {
    if (!known.has(steamId)) {
      known.set(steamId, account.name);
    }
  }
  return {
    message: syncing ? 'Обновляем рейтинг…' : message,
    paired: Boolean(store.key),
    syncing,
    autostart: await autostartEnabled(),
    login: login ? { message: login.message, qr: login.qr } : null,
    accounts: [...known].map(([steamId, name]) => {
      const account = store.accounts[steamId];
      return {
        steamId,
        name,
        linked: Boolean(account?.token),
        note:
          notes.get(steamId) ??
          (account?.token
            ? 'Подключён'
            : account
              ? 'Steam завершил вход, подключи заново'
              : 'Не подключён'),
      };
    }),
  };
}

type Body = { code?: unknown; steamId?: unknown; enabled?: unknown };

const actions: Record<string, (body: Body) => Promise<void> | void> = {
  '/pair': (body) => pair(String(body.code ?? '')),
  '/login': (body) => startLogin(String(body.steamId ?? '')),
  '/login-cancel': closeLogin,
  '/unlink': (body) => unlink(String(body.steamId ?? '')),
  '/sync': () => {
    if (!syncing) {
      requestSync();
    }
  },
  '/autostart': (body) => setAutostart(body.enabled === true),
};

async function readJson(request: IncomingMessage) {
  let body = '';
  for await (const chunk of request) {
    body += String(chunk);
    if (body.length > 4096) {
      throw new Error('too large');
    }
  }
  return JSON.parse(body) as Body;
}

function sendJson(response: ServerResponse, body: unknown, code = 200) {
  response.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

async function handle(request: IncomingMessage, response: ServerResponse) {
  // Чужие сайты в браузере не должны управлять программой.
  if (request.headers.host !== `127.0.0.1:${PORT}`) {
    sendJson(response, { error: 'Недоступно' }, 403);
    return;
  }
  if (request.method === 'GET' && request.url === '/') {
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
    });
    response.end(PAGE);
    return;
  }
  if (request.method === 'GET' && request.url === '/status') {
    sendJson(response, await status());
    return;
  }
  const action = actions[request.url ?? ''];
  if (request.method !== 'POST' || !action) {
    sendJson(response, { error: 'Не найдено' }, 404);
    return;
  }
  if (request.headers.origin !== ORIGIN) {
    sendJson(response, { error: 'Недоступно' }, 403);
    return;
  }
  try {
    await action(await readJson(request));
    sendJson(response, { ok: true });
  } catch (err) {
    sendJson(
      response,
      { error: err instanceof UserError ? err.message : 'Не получилось' },
      400,
    );
  }
}

const server = createServer((request, response) => {
  handle(request, response).catch(() => {
    if (!response.headersSent) {
      sendJson(response, { error: 'Не получилось' }, 500);
    }
  });
});

server.on('error', (err: NodeJS.ErrnoException) => {
  // Уже запущено: просто показываем страницу работающей копии.
  if (err.code === 'EADDRINUSE' && !background) {
    openBrowser();
  }
  setTimeout(() => process.exit(err.code === 'EADDRINUSE' ? 0 : 1), 1000);
});

server.listen(PORT, '127.0.0.1', () => {
  if (!background) {
    openBrowser();
  }
  if (store.key) {
    loadProfiles().catch(() => undefined);
    setTimeout(() => requestSync(), FIRST_SYNC_MS);
  }
  setInterval(() => {
    if (store.key && !syncing) {
      requestSync();
    }
  }, SYNC_EVERY_MS);
});
