// The Provider worker (ADR 0002): runs every Provider and the Board hub off Electron's main thread
// and posts each new Board to the host.
import { parentPort, workerData } from 'node:worker_threads';
import { createBoardHub } from './board-hub';
import { providersFor } from '../providers';

const hub = createBoardHub({
  providers: providersFor({ demo: Boolean((workerData as { demo?: boolean } | undefined)?.demo) }),
  onBoard: (board) => parentPort?.postMessage({ type: 'board', board }),
});
hub.start();
setInterval(() => hub.tick(), 5_000);
parentPort?.on('message', (m: { type?: string }) => { if (m?.type === 'stop') { hub.stop(); process.exit(0); } });
