// Runs the Provider tests under Electron's own Node (24.x), the runtime that ships node:sqlite to the board,
// since `npm test` runs on the system Node.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const electron = createRequire(import.meta.url)('electron');
const r = spawnSync(electron, ['node_modules/vitest/vitest.mjs', 'run', 'test/copilot-provider.test.ts', 'test/board-hub.test.ts'], {
  stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
});
process.exit(r.status ?? 1);
