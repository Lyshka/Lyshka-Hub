import { spawn } from 'child_process';
import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import { homedir } from 'os';
import { join } from 'path';

export type StoredAccount = {
  name: string;
  /** null: Steam завершил вход, нужен новый QR. */
  token: string | null;
};

export type Store = {
  serverUrl: string | null;
  key: string | null;
  accounts: Record<string, StoredAccount>;
};

const DIR =
  process.env.LYSHKA_CS2_DIR ??
  join(
    process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'),
    'LyshkaHub',
  );
const FILE = join(DIR, 'cs2-connector.dat');

/** Шифрование Windows: файл прочитает только этот пользователь на этом ПК. */
function dpapi(mode: 'Protect' | 'Unprotect', input: Buffer) {
  const script = `$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;$d=[Convert]::FromBase64String([Console]::In.ReadToEnd());[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${mode}($d,$null,'CurrentUser')))`;
  return new Promise<Buffer>((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] },
    );
    let output = '';
    child.stdout.on('data', (chunk) => (output += String(chunk)));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 && output
        ? resolve(Buffer.from(output, 'base64'))
        : reject(new Error(`Шифрование Windows не сработало (${code})`)),
    );
    child.stdin.end(input.toString('base64'));
  });
}

export async function loadStore(): Promise<Store> {
  let raw: Buffer;
  try {
    raw = await readFile(FILE);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { serverUrl: null, key: null, accounts: {} };
    }
    throw err;
  }
  return JSON.parse((await dpapi('Unprotect', raw)).toString('utf8')) as Store;
}

let writing: Promise<void> = Promise.resolve();

export function saveStore(store: Store) {
  const snapshot = Buffer.from(JSON.stringify(store), 'utf8');
  const next = writing.then(async () => {
    const data = await dpapi('Protect', snapshot);
    await mkdir(DIR, { recursive: true });
    await writeFile(`${FILE}.tmp`, data);
    await rename(`${FILE}.tmp`, FILE);
  });
  writing = next.catch(() => undefined);
  return next;
}
