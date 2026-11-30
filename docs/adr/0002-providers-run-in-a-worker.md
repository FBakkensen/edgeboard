# Providers run in a worker thread, not on Electron's main thread

Providers and the code that merges them into a Board run in one `worker_threads` worker started by the host. The Board reaches the host as a message. Providers do synchronous work: `node:sqlite` reads of the Copilot app's database, which can wait up to 5 s on its lock, and reads of hundreds of event logs. On the main thread, that would stall touch injection to the page, which must stay at a few milliseconds per contact. A worker keeps the Provider interface synchronous and simple, and the touch path free.
