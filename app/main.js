// Edgeboard host: an always-on, never-focused window on the XENEON EDGE, fed by two Python helpers.
//   electron .                 run on the XENEON (2560x720 display)
//   electron . --demo          synthetic demo data instead of the Copilot app's data
//   electron . --window        ordinary window on the main screen (no XENEON needed)
//   electron . --shot=<png>    capture the running instance (or start, capture once, quit)
//   electron . --quit          close the running instance
const { app, BrowserWindow, screen, ipcMain, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PY = process.env.EDGEBOARD_PYTHON || 'python';
const W = 2560, H = 720;
const DATA_DIR = path.join(process.env.LOCALAPPDATA || app.getPath('temp'), 'Edgeboard');
const LOG = path.join(DATA_DIR, 'edgeboard.log');
const PID_FILE = path.join(DATA_DIR, 'edgeboard.pid');
const WORKSPACE_LINK = 'github-app://notification/open?workspace_id=';

const flag = (argv, name) => argv.includes(name);
const option = (argv, name) => { const a = argv.find((x) => x.startsWith(name + '=')); return a ? a.slice(name.length + 1) : null; };
const ARGV = process.argv;
const DEMO = flag(ARGV, '--demo');
const WINDOWED = flag(ARGV, '--window');

fs.mkdirSync(DATA_DIR, { recursive: true });
app.setPath('userData', path.join(DATA_DIR, 'chromium'));
for (const s of [process.stdout, process.stderr]) s.on('error', () => {});
const log = (s) => { try { fs.appendFileSync(LOG, `${new Date().toISOString()} ${s}\n`); } catch (_) {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!app.requestSingleInstanceLock({ argv: ARGV })) {
  app.quit(); // the running instance handles this command in 'second-instance'
} else {
  if (flag(ARGV, '--quit')) { console.log('Edgeboard is not running.'); app.exit(0); }
  run();
}

function run() {
  let win = null, disp = null, latest = null, quitting = false;
  const helpers = {};

  app.on('second-instance', (_e, _argv, _cwd, extra) => {
    const argv = (extra && extra.argv) || _argv;
    if (flag(argv, '--quit')) return app.quit();
    const shot = option(argv, '--shot');
    if (shot) capture(shot);
  });
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    for (const h of Object.values(helpers)) try { h.kill(); } catch (_) {}
    try { if (fs.readFileSync(PID_FILE, 'utf8').trim() === String(process.pid)) fs.unlinkSync(PID_FILE); } catch (_) {}
  });

  async function capture(file) {
    if (!win) return;
    try {
      fs.writeFileSync(file, (await win.webContents.capturePage()).toPNG());
      log(`MAIN screenshot written (${path.basename(file)})`);
    } catch (e) { log('MAIN screenshot failed: ' + e.message); }
  }

  const send = (msg) => { if (win && !win.isDestroyed()) win.webContents.send('source', msg); };

  // ---- data helper: JSON lines on stdout, restarted with backoff
  function startHelper(name, script, onLine, delay = 2000) {
    const p = spawn(PY, [path.join(ROOT, 'helpers', script), '--parent', String(process.pid)],
      { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    helpers[name] = p;
    let buf = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (c) => {
      buf += c;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let msg;
        try { msg = JSON.parse(line); } catch (_) { continue; }
        onLine(msg);
        delay = 2000;
      }
    });
    p.stderr.on('data', (c) => log(`${name.toUpperCase()} stderr ${String(c).trim().slice(0, 400)}`));
    p.on('error', (e) => log(`${name.toUpperCase()} failed to start: ${e.message}`));
    p.on('exit', (code) => {
      delete helpers[name];
      if (quitting) return;
      log(`${name.toUpperCase()} exited ${code}; restarting in ${delay / 1000} s`);
      if (name === 'data') send({ type: 'health', ok: false, error: 'The data reader stopped. Restarting it.' });
      if (name === 'touch') releaseAll();
      setTimeout(() => startHelper(name, script, onLine, Math.min(delay * 2, 30000)), delay);
    });
  }

  function onData(msg) {
    if (msg.type === 'snapshot') latest = msg;
    else if (msg.type === 'health') log('DATA ' + msg.error);
    send(msg);
  }

  // ---- touch: raw XENEON contacts -> real touch sequences through CDP
  const active = new Map();
  let chain = Promise.resolve(), useCdp = false;
  const toCss = (rx, ry) => { const b = win.getBounds(); return { x: disp.bounds.x + rx / disp.scaleFactor - b.x, y: disp.bounds.y + ry / disp.scaleFactor - b.y }; };
  const onTouch = (ev) => { chain = chain.then(() => inject(ev)).catch((e) => log('TOUCH inject error ' + e.message)); };
  async function inject(ev) {
    if (!win || !disp || win.isDestroyed()) return;
    const p = toCss(ev.x, ev.y);
    let type;
    // CDP diffs touchPoints against the previous set: new ids are pressed, missing ids released.
    if (ev.ev === 'down') { if (active.has(ev.id)) return; type = 'touchStart'; active.set(ev.id, p); }
    else if (ev.ev === 'move') { if (!active.has(ev.id)) return; active.set(ev.id, p); type = 'touchMove'; }
    else if (ev.ev === 'up') { if (!active.delete(ev.id)) return; type = active.size ? 'touchMove' : 'touchEnd'; }
    else if (ev.ev === 'ready') return log(`TOUCH ready registered=${ev.registered} xeneon_found=${ev.xeneon_found}`);
    else return;
    if (useCdp) {
      const touchPoints = type === 'touchEnd' ? [] : [...active].map(([id, q]) => ({ id, x: q.x, y: q.y, radiusX: 8, radiusY: 8, force: 1 }));
      await win.webContents.debugger.sendCommand('Input.dispatchTouchEvent', { type, touchPoints });
    } else {
      const m = { touchStart: 'mouseDown', touchMove: 'mouseMove', touchEnd: 'mouseUp' }[type];
      win.webContents.sendInputEvent({ type: m, x: Math.round(p.x), y: Math.round(p.y), button: 'left', clickCount: 1 });
    }
  }
  function releaseAll() {
    if (!active.size) return;
    active.clear();
    if (useCdp && win && !win.isDestroyed()) win.webContents.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }).catch(() => {});
  }
  async function enableTouch() {
    try {
      const d = win.webContents.debugger;
      if (!d.isAttached()) d.attach('1.3');
      await d.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 10 });
      useCdp = true;
    } catch (e) { useCdp = false; log('TOUCH CDP unavailable, using mouse events: ' + e.message); }
  }

  // ---- actions: an allow-list, nothing else leaves the page
  ipcMain.handle('hello', () => ({ demo: DEMO, latest }));
  ipcMain.on('open', (_e, req) => {
    let url = null;
    if (req && req.kind === 'workspace' && /^[0-9a-f-]{8,64}$/i.test(String(req.id))) url = WORKSPACE_LINK + req.id;
    if (req && req.kind === 'url') {
      try {
        const u = new URL(String(req.url));
        if (u.protocol === 'https:' && (u.hostname === 'github.com' || u.hostname.endsWith('.ghe.com'))) url = u.toString();
      } catch (_) {}
    }
    if (!url) return log('MAIN refused an open request');
    if (DEMO) return log('MAIN demo mode: open skipped');
    shell.openExternal(url).catch((e) => log('MAIN open failed: ' + e.message));
  });

  // ---- window placement
  const findXeneon = () => screen.getAllDisplays().find((d) => d.size.width === W && d.size.height === H);
  function place() {
    if (!win) return;
    if (WINDOWED) return;
    disp = findXeneon();
    if (!disp) { win.hide(); return log('MAIN no 2560x720 display; waiting for it'); }
    win.setBounds(disp.bounds);
    if (!win.isVisible()) win.showInactive();
    win.setBounds(disp.bounds);
    log(`MAIN placed on display ${JSON.stringify(disp.bounds)} scale ${disp.scaleFactor}`);
  }

  app.whenReady().then(async () => {
    fs.writeFileSync(PID_FILE, String(process.pid));
    log(`MAIN start pid ${process.pid}${DEMO ? ' demo' : ''}${WINDOWED ? ' windowed' : ''}`);
    disp = findXeneon();
    const common = {
      backgroundColor: '#070b14', title: 'Edgeboard', show: false, resizable: false,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
    };
    win = WINDOWED || !disp
      ? new BrowserWindow({ ...common, width: W, height: H, useContentSize: true, frame: !!WINDOWED, ...(WINDOWED ? {} : { type: 'toolbar', focusable: false, alwaysOnTop: true, skipTaskbar: true }) })
      : new BrowserWindow({ ...common, ...disp.bounds, type: 'toolbar', frame: false, alwaysOnTop: true, focusable: false, skipTaskbar: true, movable: false });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.on('render-process-gone', (_e, d) => { log('MAIN renderer gone: ' + d.reason); setTimeout(() => win && win.reload(), 1000); });
    win.webContents.on('did-finish-load', () => { if (!WINDOWED) enableTouch(); win.webContents.setVisualZoomLevelLimits(1, 1); });
    await win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

    if (WINDOWED) win.show(); else place();
    for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => setTimeout(place, 500));

    if (!DEMO) startHelper('data', 'copilot_source.py', onData);
    if (!WINDOWED) startHelper('touch', 'xeneon_touch.py', onTouch);

    const shot = option(ARGV, '--shot');
    if (shot) { // nothing was running: start, let the first data render, capture once, quit
      for (let i = 0; i < 40 && !DEMO && !latest; i++) await sleep(250);
      await sleep(1500);
      await capture(shot);
      app.quit();
    }
    const selftest = option(ARGV, '--selftest');
    if (selftest) selfTest(selftest).catch((e) => log('TEST crashed ' + e.message)).finally(() => app.quit());
  });

  // ---- scripted touch self-test: synthetic panel contacts through the same onTouch() path as real fingers
  async function selfTest(dir) {
    if (!disp) return log('TEST needs the XENEON display');
    const js = (s) => win.webContents.executeJavaScript(s);
    const at = async (sel) => {
      const r = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]})()`);
      if (!r) throw new Error('no element ' + sel);
      const b = win.getBounds();
      return [Math.round((r[0] + r[2] / 2 + b.x - disp.bounds.x) * disp.scaleFactor), Math.round((r[1] + r[3] / 2 + b.y - disp.bounds.y) * disp.scaleFactor)];
    };
    const tapXY = async (x, y) => { onTouch({ ev: 'down', id: 1, x, y }); await sleep(70); onTouch({ ev: 'up', id: 1, x, y }); await chain; await sleep(600); };
    const tap = async (sel) => tapXY(...(await at(sel)));
    const check = async (name, expr) => { const v = await js(expr); log(`TEST ${v ? 'PASS' : 'FAIL'} ${name}`); return v; };
    const open = `!document.getElementById('sheet').hidden`;
    for (let i = 0; i < 40 && !DEMO && !latest; i++) await sleep(250);
    await sleep(2000);
    if (await js(`!!document.querySelector('#needs .need')`)) {
      await tap('#needs .need');
      await check('tap a Needs you card opens its sheet', open);
      await capture(path.join(dir, 'touch-need-sheet.png'));
      await tap('.head-btns [aria-label=Close]');
    }
    if (await js(`!!document.querySelector('#work .row')`)) {
      await tap('#work .row');
      await check('tap a working session opens its sheet', open);
      await capture(path.join(dir, 'touch-working-sheet.png'));
      await tap('.head-btns [aria-label=Close]');
    }
    await tap('#projects .row');
    await check('tap a project opens its sheet', open);
    await capture(path.join(dir, 'touch-project-sheet.png'));
    if (await js(`!!document.querySelector('.kids .row')`)) {
      await tap('.kids .row');
      await check('tap a session in the project opens it, with Back', `!!document.querySelector('.head-btns [aria-label=Back]')`);
      await capture(path.join(dir, 'touch-session-sheet.png'));
      await tap('.head-btns [aria-label=Back]');
      await check('Back returns to the project', `${open} && !document.querySelector('.head-btns [aria-label=Back]')`);
    }
    await tap('.head-btns [aria-label=Close]');
    await check('Close button closes the sheet', `document.getElementById('sheet').hidden`);
    await tap('#prs .row');
    await check('tap a pull request opens its sheet', open);
    await capture(path.join(dir, 'touch-pr-sheet.png'));
    await tapXY(300, 360);
    await check('tap outside the sheet closes it', `document.getElementById('sheet').hidden`);
  }
}
