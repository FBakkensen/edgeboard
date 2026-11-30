---
status: superseded by ADR 0004
---

# The touch bridge and the start/stop CLI stay in Python for now

Edgeboard is TypeScript except `helpers/xeneon_touch.py` and `edgeboard.py`. The touch bridge reads Raw Input through ctypes. That path is proven on the XENEON; moving it in-process needs a native FFI dependency. The CLI starts Electron detached with `CREATE_BREAKAWAY_FROM_JOB`, which Node's `spawn({ detached: true })` can't set. Without it, the board can die with the shell that started it. Python stays a runtime requirement until both are replaced together.
