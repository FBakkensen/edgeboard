// The page's only door to the host: data in, an allow-listed "open" out.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('edgeboard', {
  hello: () => ipcRenderer.invoke('hello'),
  onSource: (fn) => ipcRenderer.on('source', (_e, msg) => fn(msg)),
  open: (req) => ipcRenderer.send('open', req),
});
