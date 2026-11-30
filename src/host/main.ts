// Edgeboard host: wiring only. An always-on, never-focused window on the XENEON EDGE; Providers run in a
// worker (ADR 0002); touches come from the Python Raw Input bridge (ADR 0003) through Touch; anything that
// leaves the Board goes through Actions.
//   electron .                 run on the XENEON (2560x720 display)
//   electron . --demo          the Demo Provider instead of the Copilot app's data
//   electron . --window        ordinary window on the main screen (no XENEON needed)
//   electron . --shot=<png>    capture the running instance (or start, capture once, quit)
//   electron . --selftest=<dir> scripted taps through the Touch path, then quit
//   electron . --quit          close the running instance
import { app, BrowserWindow, ipcMain, screen, shell, type Display } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { Board } from '../model/board';
import { createActions } from './actions';
import { selfTest } from './selftest';
import { createTouch, panelToPage, type Contact } from './touch';

const ROOT = join(__dirname, '..');
const PY = process.env.EDGEBOARD_PYTHON || 'python';
const W = 2560, H = 720;
const DATA_DIR = join(process.env.LOCALAPPDATA || app.getPath('temp'), 'Edgeboard');
const LOG = join(DATA_DIR, 'edgeboard.log');
const PID_FILE = join(DATA_DIR, 'edgeboard.pid');

const flag = (argv: string[], name: string) => argv.includes(name);
const option = (argv: string[], name: string) => argv.find((x) => x.startsWith(name + '='))?.slice(name.length + 1) ?? null;
const ARGV = process.argv;
const DEMO = flag(ARGV, '--demo');
const WINDOWED = flag(ARGV, '--window');

mkdirSync(DATA_DIR, { recursive: true });
app.setPath('userData', join(DATA_DIR, 'chromium'));
for (const s of [process.stdout, process.stderr]) s.on('error', () => {});
const log = (line: string) => { try { appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`); } catch { /* logging is best effort */ } };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

if (!app.requestSingleInstanceLock({ argv: ARGV })) {
  app.quit(); // the running instance handles this command in 'second-instance'
} else if (flag(ARGV, '--quit')) {
  console.log('Edgeboard is not running.');
  app.exit(0);
} else {
  run();
}

function run(): void {
  let win: BrowserWindow | null = null, display: Display | null = null, latest: Board | null = null, quitting = false;
  let worker: Worker | null = null, bridge: ChildProcess | null = null, useCdp = false;

  const send = (board: Board) => { if (win && !win.isDestroyed()) win.webContents.send('board', board); };
  const actions = createActions({ open: (url) => shell.openExternal(url), demo: DEMO, log });
  const touch = createTouch({
    toPage: (x, y) => (win && display ? panelToPage(display, win.getBounds())(x, y) : null),
    log,
    dispatch: async (type, points, lifted) => {
      if (!win || win.isDestroyed()) return;
      if (useCdp) {
        await win.webContents.debugger.sendCommand('Input.dispatchTouchEvent', { type, touchPoints: points.map((p) => ({ ...p, radiusX: 8, radiusY: 8, force: 1 })) });
        return;
      }
      // mouse fallback: one finger only; the lift is sent where that finger came up
      const first = points[0];
      if (type === 'touchStart' && points.length === 1 && first) win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(first.x), y: Math.round(first.y), button: 'left', clickCount: 1 });
      else if (type === 'touchMove' && !lifted && first) win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(first.x), y: Math.round(first.y), button: 'left' });
      else if ((type === 'touchEnd' || type === 'touchCancel') && lifted) win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(lifted.x), y: Math.round(lifted.y), button: 'left', clickCount: 1 });
    },
  });

  async function capture(file: string): Promise<void> {
    if (!win) return;
    try { writeFileSync(file, (await win.webContents.capturePage()).toPNG()); log(`MAIN screenshot written`); }
    catch (e) { log('MAIN screenshot failed: ' + (e as Error).message); }
  }

  app.on('second-instance', (_e, argv, _cwd, extra) => {
    const args = (extra as { argv?: string[] } | undefined)?.argv ?? argv;
    if (flag(args, '--quit')) return app.quit();
    const shot = option(args, '--shot');
    if (shot) void capture(shot);
  });
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    try { worker?.postMessage({ type: 'stop' }); } catch { /* gone */ }
    try { bridge?.kill(); } catch { /* gone */ }
    try { if (readFileSync(PID_FILE, 'utf8').trim() === String(process.pid)) unlinkSync(PID_FILE); } catch { /* not ours */ }
  });

  // ---- Providers, in their worker
  function startWorker(delay = 2000): void {
    worker = new Worker(join(__dirname, 'board-worker.js'), { workerData: { demo: DEMO } });
    worker.on('message', (m: { type?: string; board?: Board }) => { if (m.type === 'board' && m.board) { latest = m.board; send(m.board); delay = 2000; } });
    worker.on('error', (e: Error) => log('WORKER error ' + e.message));
    worker.on('exit', (code) => {
      if (quitting) return;
      log(`WORKER exited ${code}; restarting in ${delay / 1000} s`);
      setTimeout(() => startWorker(Math.min(delay * 2, 30_000)), delay);
    });
  }

  // ---- the Raw Input touch bridge
  function startBridge(delay = 2000): void {
    const p = spawn(PY, [join(ROOT, 'helpers', 'xeneon_touch.py'), '--parent', String(process.pid)],
      { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    bridge = p;
    let buf = '';
    p.stdout!.setEncoding('utf8');
    p.stdout!.on('data', (c: string) => {
      buf += c;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        let ev: Contact;
        try { ev = JSON.parse(line) as Contact; } catch { continue; }
        if (ev.ev === 'ready') log(`TOUCH ready ${line}`);
        void touch.contact(ev);
        delay = 2000;
      }
    });
    p.stderr!.on('data', (c: Buffer) => log(`TOUCH stderr ${String(c).trim().slice(0, 400)}`));
    p.on('error', (e) => log('TOUCH failed to start: ' + e.message));
    p.on('exit', (code) => {
      void touch.cancel();
      if (quitting) return;
      log(`TOUCH exited ${code}; restarting in ${delay / 1000} s`);
      setTimeout(() => startBridge(Math.min(delay * 2, 30_000)), delay);
    });
  }

  async function enableTouch(): Promise<void> {
    if (!win) return;
    try {
      const d = win.webContents.debugger;
      if (!d.isAttached()) d.attach('1.3');
      await d.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 10 });
      useCdp = true;
    } catch (e) { useCdp = false; log('TOUCH CDP unavailable, using mouse events: ' + (e as Error).message); }
  }

  ipcMain.handle('hello', () => ({ demo: DEMO, board: latest }));
  ipcMain.on('perform', (_e, request: unknown) => { void actions.perform(request); });

  // ---- window placement
  const findXeneon = () => screen.getAllDisplays().find((d) => d.size.width === W && d.size.height === H) ?? null;
  function place(): void {
    if (!win || WINDOWED) return;
    display = findXeneon();
    if (!display) { win.hide(); log('MAIN no 2560x720 display; waiting for it'); return; }
    win.setBounds(display.bounds);
    if (!win.isVisible()) win.showInactive();
    win.setBounds(display.bounds);
    log(`MAIN placed on display ${JSON.stringify(display.bounds)} scale ${display.scaleFactor}`);
  }

  void app.whenReady().then(async () => {
    writeFileSync(PID_FILE, String(process.pid));
    log(`MAIN start pid ${process.pid}${DEMO ? ' demo' : ''}${WINDOWED ? ' windowed' : ''}`);
    display = findXeneon();
    const common = {
      backgroundColor: '#070b14', title: 'Edgeboard', show: false, resizable: false,
      webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
    };
    const board = { type: 'toolbar', frame: false, alwaysOnTop: true, focusable: false, skipTaskbar: true } as const;
    win = WINDOWED || !display
      ? new BrowserWindow({ ...common, width: W, height: H, useContentSize: true, ...(WINDOWED ? { frame: true } : board) })
      : new BrowserWindow({ ...common, ...display.bounds, ...board, movable: false });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.on('render-process-gone', (_e, d) => { log('MAIN renderer gone: ' + d.reason); setTimeout(() => win?.reload(), 1000); });
    win.webContents.on('did-finish-load', () => { if (!WINDOWED) void enableTouch(); void win?.webContents.setVisualZoomLevelLimits(1, 1); });
    startWorker();
    await win.loadFile(join(__dirname, 'page', 'index.html'));
    if (WINDOWED) win.show(); else place();
    for (const ev of ['display-added', 'display-removed', 'display-metrics-changed'] as const) screen.on(ev as 'display-added', () => setTimeout(place, 500));
    if (!WINDOWED) startBridge();

    const firstBoard = async () => { for (let i = 0; i < 40 && !latest; i++) await sleep(250); await sleep(1500); };
    const shot = option(ARGV, '--shot');
    if (shot) { await firstBoard(); await capture(shot); app.quit(); return; }
    const dir = option(ARGV, '--selftest');
    if (dir) {
      if (!display || !win) { log('TEST needs the XENEON display'); app.quit(); return; }
      await firstBoard();
      const w = win;
      await selfTest({
        js: (code) => w.webContents.executeJavaScript(code),
        tapPage: async (x, y) => {
          const b = w.getBounds(), d = display!;
          const px = Math.round((x + b.x - d.bounds.x) * d.scaleFactor), py = Math.round((y + b.y - d.bounds.y) * d.scaleFactor);
          await touch.contact({ ev: 'down', id: 99, x: px, y: py });
          await sleep(70);
          await touch.contact({ ev: 'up', id: 99, x: px, y: py });
        },
        capture: (name) => capture(join(dir, name + '.png')),
        log, sleep,
      }).catch((e) => log('TEST crashed ' + (e as Error).message));
      app.quit();
    }
  });
}
