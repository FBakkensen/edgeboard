// One build pipeline: esbuild bundles the host, the Provider worker, the preload and the page into dist/.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/page', { recursive: true });

const node = { bundle: true, platform: 'node', format: 'cjs', target: 'node22', sourcemap: true, external: ['electron', 'koffi'], logLevel: 'warning' };
await Promise.all([
  build({ ...node, entryPoints: ['src/host/main.ts'], outfile: 'dist/main.js' }),
  build({ ...node, entryPoints: ['src/host/board-worker.ts'], outfile: 'dist/board-worker.js' }),
  build({ ...node, entryPoints: ['src/host/preload.ts'], outfile: 'dist/preload.js' }),
  build({ bundle: true, platform: 'browser', format: 'iife', target: 'chrome130', sourcemap: true, logLevel: 'warning',
    entryPoints: ['src/page/main.ts'], outfile: 'dist/page/app.js' }),
]);
cpSync('src/page/index.html', 'dist/page/index.html');
cpSync('src/page/styles.css', 'dist/page/styles.css');
console.log('built dist/');
