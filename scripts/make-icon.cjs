// Draws the Edgeboard icon from SVG with Electron and writes assets/icon.ico (16–256 px) and assets/tray.png.
// Run once after changing the drawing: `npx electron scripts/make-icon.cjs`. The outputs are committed.
const { app, BrowserWindow } = require('electron');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <rect x="8" y="8" width="240" height="240" rx="52" fill="#0a101d"/>
  <rect x="8" y="8" width="240" height="240" rx="52" fill="none" stroke="#24344f" stroke-width="6"/>
  <rect x="36" y="98" width="184" height="60" rx="12" fill="#121c31" stroke="#5ad8f0" stroke-width="6"/>
  <rect x="58" y="114" width="28" height="28" transform="rotate(45 72 128)" fill="#ffb547"/>
  <rect x="104" y="118" width="94" height="8" rx="4" fill="#a9e9f6"/>
  <rect x="104" y="132" width="62" height="8" rx="4" fill="#5ad8f0" opacity=".7"/>
</svg>`;

const SIZES = [16, 24, 32, 48, 64, 128, 256];

function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, png }, i) => {
    const o = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, o); header.writeUInt8(size >= 256 ? 0 : size, o + 1);
    header.writeUInt16LE(1, o + 4); header.writeUInt16LE(32, o + 6);
    header.writeUInt32LE(png.length, o + 8); header.writeUInt32LE(offset, o + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.png)]);
}

app.whenReady().then(async () => {
  const out = join(__dirname, '..', 'assets');
  mkdirSync(out, { recursive: true });
  const win = new BrowserWindow({ width: 256, height: 256, show: false, frame: false, transparent: true, useContentSize: true,
    webPreferences: { offscreen: true } });
  const html = `<html><body style="margin:0;background:transparent"><img width="256" height="256" src="data:image/svg+xml;base64,${Buffer.from(SVG).toString('base64')}"></body></html>`;
  await win.loadURL('data:text/html;base64,' + Buffer.from(html).toString('base64'));
  await new Promise((r) => setTimeout(r, 500));
  const full = await win.webContents.capturePage();
  win.destroy();
  const pngs = SIZES.map((size) => ({ size, png: (size === 256 ? full : full.resize({ width: size, height: size, quality: 'best' })).toPNG() }));
  writeFileSync(join(out, 'icon.ico'), ico(pngs));
  writeFileSync(join(out, 'icon.png'), pngs.find((p) => p.size === 256).png);
  writeFileSync(join(out, 'tray.png'), pngs.find((p) => p.size === 32).png);
  console.log('wrote assets/icon.ico, icon.png, tray.png');
  app.quit();
});
