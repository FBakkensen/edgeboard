// Page entry: connects the board shell to the host bridge exposed by the preload.
import type { HostBridge } from '../host/preload';
import { createBoardPage } from './shell';
import { widgets } from './widgets';

declare global { interface Window { edgeboard: HostBridge } }

async function start(): Promise<void> {
  const host = window.edgeboard;
  const hello = await host.hello();
  const page = createBoardPage({ widgets, demo: hello.demo, perform: (a) => host.perform(a) });
  if (hello.board) page.show(hello.board);
  host.onBoard((b) => page.show(b));
  setInterval(() => page.tick(), 20_000);
  setInterval(() => page.clock(), 1_000);
  page.clock();
}
void start();
