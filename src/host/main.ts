// Edgeboard host: wiring only. An always-on, never-focused window on the XENEON EDGE; Providers run in a worker
// (ADR 0002); XENEON touch is read in-process through Raw Input (ADR 0004) and turned into page touches by Touch;
// anything that leaves the Board goes through Actions. A tray icon is the only control surface.
//   Edgeboard.exe | electron .     run on the XENEON (2560x720 display)
//   --demo                          the Demo Provider instead of the Copilot app's data (not remembered)
//   --window                        ordinary window on the main screen (development)
//   --shot=<png>                    capture the running board (or start, capture once, quit)
//   --selftest=<dir>                scripted taps through the Touch path, in the running board (or start, test, quit)
//   --quit                          close the running board
import { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen, shell, type Display } from 'electron';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { Board } from '../model/board';
import { createActions } from './actions';
import { createContactTracker } from './contacts';
import { listenForXeneonTouch, probeXeneon } from './raw-input';
import { selfTest } from './selftest';
import { createTouch, panelToPage } from './touch';

const ROOT = join(__dirname, '..');
const W = 2560, H = 720;
const NAME = 'Edgeboard';
const DATA_DIR = join(process.env.LOCALAPPDATA || app.getPath('temp'), NAME);
const LOG = join(DATA_DIR, 'edgeboard.log');
const SETTINGS = join(DATA_DIR, 'settings.json');
const ICON = join(ROOT, 'assets', 'icon.ico');
const TRAY_ICON = join(ROOT, 'assets', 'tray.png');

const flag = (argv: string[], name: string) => argv.includes(name);
const option = (argv: string[], name: string) => argv.find((x) => x.startsWith(name + '='))?.slice(name.length + 1) ?? null;
const ARGV = process.argv;
const DEMO = flag(ARGV, '--demo');
const WINDOWED = flag(ARGV, '--window');

mkdirSync(DATA_DIR, { recursive: true });
app.setPath('userData', join(DATA_DIR, 'chromium'));
app.setAppUserModelId('io.github.fbakkensen.edgeboard');
for (const s of [process.stdout, process.stderr]) s.on('error', () => {});
try { if (statSync(LOG).size > 2_000_000) renameSync(LOG, LOG + '.old'); } catch { /* no log yet */ }
const log = (line: string) => { try { appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`); } catch { /* logging is best effort */ } };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface Settings { autostartOffered?: boolean }
const readSettings = (): Settings => { try { return JSON.parse(readFileSync(SETTINGS, 'utf8')) as Settings; } catch { return {}; } };
const writeSettings = (s: Settings) => { try { writeFileSync(SETTINGS, JSON.stringify(s, null, 2)); } catch (e) { log('MAIN settings not saved: ' + (e as Error).message); } };

if (!app.requestSingleInstanceLock({ argv: ARGV })) {
  app.quit(); // the running board handles this command in 'second-instance'
} else if (flag(ARGV, '--quit')) {
  console.log('Edgeboard is not running.');
  app.exit(0);
} else {
  run();
}

function run(): void {
  let win: BrowserWindow | null = null, display: Display | null = null, latest: Board | null = null;
  let worker: Worker | null = null, tray: Tray | null = null, quitting = false, useCdp = false, testing = false;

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
  let firstTouchLogged = false;
  const contacts = createContactTracker((c) => {
    if (!firstTouchLogged && c.ev === 'down') { firstTouchLogged = true; log('TOUCH first finger down on the XENEON'); }
    void touch.contact(c);
  });

  async function capture(file: string): Promise<void> {
    if (!win) return;
    try { writeFileSync(file, (await win.webContents.capturePage()).toPNG()); log('MAIN screenshot written'); }
    catch (e) { log('MAIN screenshot failed: ' + (e as Error).message); }
  }

  async function runSelfTest(dir: string): Promise<void> {
    if (testing) return;
    if (!display || !win) { log('TEST needs the XENEON display'); log('TEST DONE'); return; }
    testing = true;
    mkdirSync(dir, { recursive: true });
    for (let i = 0; i < 40 && !latest; i++) await sleep(250);
    await sleep(1500);
    const w = win, d = display;
    await selfTest({
      js: (code) => w.webContents.executeJavaScript(code),
      tapPage: async (x, y) => {
        const b = w.getBounds();
        const px = Math.round((x + b.x - d.bounds.x) * d.scaleFactor), py = Math.round((y + b.y - d.bounds.y) * d.scaleFactor);
        await touch.contact({ ev: 'down', id: 99, x: px, y: py });
        await sleep(70);
        await touch.contact({ ev: 'up', id: 99, x: px, y: py });
      },
      capture: (name) => capture(join(dir, name + '.png')),
      log, sleep,
    }).catch((e) => log('TEST crashed ' + (e as Error).message));
    log('TEST DONE');
    testing = false;
  }

  function relaunch(demo: boolean): void {
    const args = process.argv.slice(1).filter((a) => a !== '--demo' && !a.startsWith('--shot') && !a.startsWith('--selftest'));
    app.relaunch({ args: demo ? [...args, '--demo'] : args });
    app.quit();
  }

  app.on('second-instance', (_e, argv, _cwd, extra) => {
    const args = (extra as { argv?: string[] } | undefined)?.argv ?? argv;
    if (flag(args, '--quit')) { app.quit(); return; }
    const shot = option(args, '--shot');
    if (shot) void capture(shot);
    const dir = option(args, '--selftest');
    if (dir) void runSelfTest(dir);
  });
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    try { worker?.postMessage({ type: 'stop' }); } catch { /* gone */ }
    tray?.destroy();
  });

  // ---- Providers, in their worker
  function startWorker(delay = 2000): void {
    worker = new Worker(join(__dirname, 'board-worker.js'), { workerData: { demo: DEMO } });
    worker.on('message', (m: { type?: string; board?: Board }) => {
      if (m.type !== 'board' || !m.board) return;
      latest = m.board; send(m.board); delay = 2000; updateTray();
    });
    worker.on('error', (e: Error) => log('WORKER error ' + e.message));
    worker.on('exit', (code) => {
      if (quitting) return;
      log(`WORKER exited ${code}; restarting in ${delay / 1000} s`);
      setTimeout(() => startWorker(Math.min(delay * 2, 30_000)), delay);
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

  // ---- tray: the only control surface
  const autostart = () => app.getLoginItemSettings().launchItems.some((i) => i.name === NAME && i.enabled);
  function setAutostart(on: boolean): void {
    if (!app.isPackaged) return;
    app.setLoginItemSettings({ openAtLogin: on, name: NAME });
    log(`MAIN start at sign-in ${on ? 'on' : 'off'}`);
  }
  let lastStatus = '';
  function statusLine(): string {
    if (!latest) return 'starting…';
    return latest.providers.map((p) => `${p.label} ${DEMO ? 'demo data' : p.state}`).join(', ');
  }
  function updateTray(force = false): void {
    if (!tray) return;
    const status = statusLine();
    if (!force && status === lastStatus) return;
    lastStatus = status;
    tray.setToolTip(`Edgeboard · ${status}`);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: `Edgeboard · ${status}`, enabled: false },
      { type: 'separator' },
      { label: 'Live data', type: 'radio', checked: !DEMO, click: () => { if (DEMO) relaunch(false); } },
      { label: 'Demo data', type: 'radio', checked: DEMO, click: () => { if (!DEMO) relaunch(true); } },
      { type: 'separator' },
      { label: 'Start at sign-in', type: 'checkbox', checked: app.isPackaged && autostart(), enabled: app.isPackaged,
        click: (item) => { setAutostart(item.checked); updateTray(true); } },
      { label: 'Open log folder', click: () => { void shell.openPath(DATA_DIR); } },
      { label: 'Restart Edgeboard', click: () => relaunch(DEMO) },
      { label: 'Quit Edgeboard', click: () => app.quit() },
    ]));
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
    log(`MAIN start ${app.getVersion()} pid ${process.pid}${app.isPackaged ? ' installed' : ' dev'}${DEMO ? ' demo' : ''}${WINDOWED ? ' windowed' : ''}`);
    if (app.isPackaged) {
      const s = readSettings();
      if (!s.autostartOffered) { setAutostart(true); writeSettings({ ...s, autostartOffered: true }); }
    }
    display = findXeneon();
    const common = {
      backgroundColor: '#070b14', title: NAME, show: false, resizable: false, icon: existsSync(ICON) ? ICON : undefined,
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

    tray = new Tray(nativeImage.createFromPath(existsSync(TRAY_ICON) ? TRAY_ICON : ICON));
    tray.on('click', () => tray?.popUpContextMenu());
    updateTray(true);

    if (!WINDOWED) {
      const found = probeXeneon();
      log(`TOUCH ${found.length ? `XENEON digitizer found, ${found[0]!.fingers.length} fingers` : 'no XENEON digitizer found yet'}`);
      listenForXeneonTouch(win, (fingers, count) => contacts.report(fingers, count), log);
      setInterval(() => contacts.tick(), 100);
    }

    const shot = option(ARGV, '--shot');
    if (shot) { for (let i = 0; i < 40 && !latest; i++) await sleep(250); await sleep(1500); await capture(shot); app.quit(); return; }
    const dir = option(ARGV, '--selftest');
    if (dir) { await runSelfTest(dir); app.quit(); }
  });
}
