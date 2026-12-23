import { access, rm, writeFile } from 'fs/promises';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

const CMD = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'start-cs2-connector.cmd',
);
const FILE = join(
  process.env.APPDATA ?? '',
  'Microsoft/Windows/Start Menu/Programs/Startup',
  'Lyshka Hub CS2.vbs',
);

export async function autostartEnabled() {
  return access(FILE).then(
    () => true,
    () => false,
  );
}

export async function setAutostart(enabled: boolean) {
  if (!enabled) {
    await rm(FILE, { force: true });
    return;
  }
  const script = `CreateObject("WScript.Shell").Run "cmd /c """"${CMD}"" --background""", 0, False\r\n`;
  // UTF-16 с BOM: иначе Windows Script Host испортит кириллицу в пути.
  await writeFile(FILE, `\ufeff${script}`, 'utf16le');
}
