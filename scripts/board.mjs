// Development commands for Edgeboard (the installed app needs none of this).
//   npm run board -- start [--demo] [--window]   build, then run this checkout's board
//   npm run board -- stop                        close the running board (installed or dev)
//   npm run board -- shot FILE.png [--demo]      screenshot of the running board (or start, capture, quit)
//   npm run board -- selftest DIR [--demo]       scripted taps through the Touch path, screenshots in DIR
// Add --installed to send shot/selftest/stop to the installed Edgeboard.exe instead of this checkout.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const [cmd, target] = args;
const flags = args.filter((a) => a === '--demo' || a === '--window');
const installed = args.includes('--installed');
const LOG = join(process.env.LOCALAPPDATA ?? '', 'Edgeboard', 'edgeboard.log');
const INSTALLED_EXE = join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Edgeboard', 'Edgeboard.exe');
const electron = installed ? INSTALLED_EXE : createRequire(import.meta.url)('electron');
const appArgs = installed ? [] : ['.'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function build() {
  if (installed) return;
  const r = spawnSync(process.execPath, ['scripts/build.mjs'], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
const run = (extra) => spawnSync(electron, [...appArgs, ...extra], { stdio: 'inherit' }).status ?? 1;
const logSize = () => (existsSync(LOG) ? statSync(LOG).size : 0);
const logSince = (start) => (existsSync(LOG) ? readFileSync(LOG, 'utf8').slice(start) : '');

if (installed && !existsSync(INSTALLED_EXE)) { console.error('Edgeboard is not installed at ' + INSTALLED_EXE); process.exit(1); }

if (cmd === 'start') {
  build();
  const p = spawn(electron, [...appArgs, ...flags], { detached: true, stdio: 'ignore', windowsHide: false });
  p.unref();
  console.log('Edgeboard started; log: ' + LOG);
} else if (cmd === 'stop') {
  run(['--quit']);
} else if (cmd === 'shot' && target) {
  build();
  const file = resolve(target);
  run([`--shot=${file}`, ...flags]);
  for (let i = 0; i < 60 && !existsSync(file); i++) await sleep(250);
  console.log(existsSync(file) ? 'Saved ' + file : 'No screenshot was written');
} else if (cmd === 'selftest' && target) {
  build();
  const start = logSize();
  run([`--selftest=${resolve(target)}`, ...flags]);
  for (let i = 0; i < 120 && !logSince(start).includes('TEST DONE'); i++) await sleep(500);
  const lines = logSince(start).split('\n').filter((l) => l.includes(' TEST '));
  console.log(lines.join('\n') || 'No test output; see ' + LOG);
  process.exit(lines.some((l) => l.includes(' FAIL ') || l.includes('crashed')) || !lines.some((l) => l.includes('PASS')) ? 1 : 0);
} else {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n'));
  process.exit(cmd ? 1 : 0);
}
