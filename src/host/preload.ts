// The page's only door to the host: Boards in, allow-listed Actions out.
import { contextBridge, ipcRenderer } from 'electron';
import type { Action, Board } from '../model/board';

export interface HostBridge {
  hello(): Promise<{ demo: boolean; board: Board | null }>;
  onBoard(fn: (board: Board) => void): void;
  perform(action: Action): void;
}

const bridge: HostBridge = {
  hello: () => ipcRenderer.invoke('hello'),
  onBoard: (fn) => { ipcRenderer.on('board', (_e, board: Board) => fn(board)); },
  perform: (action) => ipcRenderer.send('perform', action),
};
contextBridge.exposeInMainWorld('edgeboard', bridge);
