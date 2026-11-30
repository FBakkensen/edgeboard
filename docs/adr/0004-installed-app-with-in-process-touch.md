# Edgeboard is an installed per-user Windows app that reads touch in-process

Edgeboard ships as an electron-builder NSIS installer: one click, per user, no admin. It installs to `%LOCALAPPDATA%\Programs\edgeboard`, with a Start menu entry and an uninstall entry under HKCU. Windows starts it, from the Start menu or at sign-in through an HKCU Run value named `Edgeboard`. That removes ADR 0003's reason for a Python launcher: the board no longer lives inside a shell's job. XENEON touch is read in the main process. koffi calls `RegisterRawInputDevices` with `RIDEV_INPUTSINK` on the board window's own HWND, `hookWindowMessage(WM_INPUT)` copies each report synchronously, and hid.dll decodes it with the device's preparsed data. Python is no longer needed at run time. A tray icon is the only control surface.

## Considered options

- **Forge with Squirrel.Windows:** versioned `app-x.y.z` folders behind an `Update.exe` stub break a stable Run-key path, and Squirrel's value only shows with a release feed, which we don't have.
- **A worker-owned message-only window for Raw Input:** the registration is process-wide anyway, and the window would need its own message pump and thread-safe callbacks. Decoding a report takes microseconds, so the main thread is fine.
- **Keeping the Python bridge as a fallback:** a second runtime dependency, for a path the in-process decoder replaces one for one (same preparsed-data decoding, same 350 ms stale release).

## Consequences

- The app is unsigned and there is no auto-update. An update is a newer installer run over the old one: it closes the running board first and keeps the sign-in choice. Publishing installers, such as GitHub Releases, needs its own decision.
- "Start at sign-in" is switched on at the first installed run and then belongs to the tray checkbox. A real uninstall removes the Run value; an update doesn't.
- `asar` is off, so the Provider worker and koffi's native binary load from plain files.
- Demo data is a relaunch with `--demo` and isn't remembered, so a sign-in never starts on fake data.
