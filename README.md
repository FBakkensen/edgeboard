# Edgeboard

An always-on touch dashboard for the Corsair XENEON EDGE (2560×720) that shows your GitHub Copilot app sessions at a glance:

- **Needs you**: sessions waiting for an answer, a plan review or a permission, plus failures from the last 24 hours.
- **Working now**: running sessions and what they are doing, the next automation run, and sessions that finished in the last hour.
- **Projects**: each persistent Project with its working, waiting and failed sessions.
- **Pull requests**: open pull requests from sessions you still have.

Tap anything for detail. From there, one button opens the session in the Copilot app or the pull request on GitHub. Edgeboard never answers questions or approves plans for you. The right-hand rail holds the clock, the data freshness and a reserved slot for future panels (Outlook, Teams, GitHub Actions).

## Requirements

- Windows 11, with the XENEON EDGE connected as a 2560×720 display at 100 % scale. No admin rights needed.
- The GitHub Copilot app, whose local data Edgeboard reads.
- To build it: Node.js.

## Install, update, uninstall

```powershell
npm install
npm run dist           # checks, then builds release\Edgeboard Setup <version>.exe
```

- **Install:** run `release\Edgeboard Setup <version>.exe`. It installs for your user only, into `%LOCALAPPDATA%\Programs\edgeboard`. It adds Edgeboard to the Start menu and starts it. On its first run, Edgeboard turns on **Start at sign-in**.
- **Use:** the board sits on the XENEON. Everything else is in its tray icon: Live data / Demo data, Start at sign-in, Open log folder, Restart Edgeboard, Quit Edgeboard. To start it again, use Start menu › Edgeboard.
- **Update:** build a newer version and run its installer over the old one. It closes the running board first and keeps your Start at sign-in choice.
- **Uninstall:** Settings › Apps › Installed apps › Edgeboard › Uninstall. This also removes Start at sign-in. Logs in `%LOCALAPPDATA%\Edgeboard` are kept; delete that folder to remove them.

The installer is built locally and is unsigned. There are no published releases and no automatic updates ([ADR 0004](docs/adr/0004-installed-app-with-in-process-touch.md)). Logs contain technical events only, never session content.

## Develop

```powershell
npm run check                          # typecheck, tests, the Provider tests under Electron's Node, build
npm test                               # vitest: Providers, hub, Actions, Touch, contacts, fitting, the page in happy-dom
npm start                              # build and run this checkout on the XENEON (quit the installed one first)
npm run demo                           # demo data in an ordinary window
npm run board -- stop                  # close the running board
npm run board -- shot board.png        # screenshot of the running board
npm run board -- selftest DIR          # scripted taps through the Touch path, screenshots in DIR
npm run board -- selftest DIR --installed   # the same, against the installed app
```

Run `npx electron scripts/make-icon.cjs` after changing the icon drawing; it rewrites `assets/`.

## How it works

Edgeboard is TypeScript throughout. The terms below are defined in [GLOSSARY.md](GLOSSARY.md).

```
Providers ──Contribution──▶ Board hub ──Board──▶ host ──IPC──▶ board shell ──▶ Widgets
(worker thread, ADR 0002)                         │                              │
                                                  ◀────────── Action (allow-listed) ┘
XENEON ──Raw Input (koffi, ADR 0004)──▶ contact tracker ──▶ Touch ──▶ page touch events
```

| Module | Where | Interface |
|---|---|---|
| Board model | `src/model/board.ts` | The shared core: Attention items, Actions, Provider status, and the per-Provider Slice map ([ADR 0001](docs/adr/0001-attention-core-and-provider-slices.md)). |
| Board hub | `src/host/board-hub.ts` | `createBoardHub({ providers, onBoard })`: starts Providers, merges their Contributions, marks silent ones stale and keeps their last report. Also defines the `Provider` seam. |
| Copilot Provider | `src/providers/copilot/` | Reads `%USERPROFILE%\.copilot\data.db` read-only through `node:sqlite` (explicit non-secret columns, `PRAGMA data_version`) and each Session's `events.jsonl` incrementally. |
| Demo Provider | `src/providers/demo/` | Synthetic data, the second adapter at the Provider seam. |
| Actions | `src/host/actions.ts` | Re-validates every Action that arrives over IPC: `github-app://notification/open?workspace_id=…` and `https://` on `github.com` or `*.ghe.com` only. |
| Raw Input | `src/host/raw-input.ts` | `listenForXeneonTouch(window, onReport)`: registers the board window as the XENEON's Raw Input sink (no focus, no admin; works with Windows touch off via HKCU `TouchGate=0`), decodes reports with the device's preparsed HID data, and renews the registration if it is lost. |
| Contact tracker | `src/host/contacts.ts` | Decoded reports become down/move/up contacts; a finger that goes silent is released after 350 ms. |
| Touch | `src/host/touch.ts` | Contacts become touch sequences for the page. |
| Host | `src/host/main.ts` | Wiring and the tray: a `toolbar`, `focusable: false`, always-on-top window shown inactive on the 2560×720 display, so it is on every virtual desktop and never takes focus. |
| Board shell | `src/page/shell.ts` | Columns from the Widget registry, whole-item list fitting, the rail, and the detail-sheet stack. |
| Widgets | `src/page/widgets/` | `Widget { column(board, ui), detail(id, board, ui) }`: Needs you (every Provider's Attention), Working now, Projects, Pull requests (Copilot Slice). |

### Adding a Provider

1. Write `src/providers/<name>/index.ts` exporting a `Provider` (`start(sink)` publishes a whole `Contribution` at once, on change, and at least every 15 s; `sink.fail(message)` when it can't read).
2. Put its Attention items in the Contribution. If it has Widgets of its own, declare its Slice type and add it to `Slices` in `src/model/board.ts`.
3. Add it to `providersFor()` in `src/providers/index.ts`. Test it through `start(sink)` with a fake of whatever it reads, like `test/copilot-provider.test.ts`.

### Adding a Widget

1. Write `src/page/widgets/<name>.ts` exporting a `Widget`: a title, a one-line description, a column width, `column()` and `detail()`.
2. Add it to `src/page/widgets/index.ts`; the order there is the order on screen.
3. Test it by showing a Board to `createBoardPage` in happy-dom, like `test/board-page.test.ts`.

The Copilot app's database and event logs are internal formats and can change with app updates. Edgeboard reads them read-only and shows "can’t read" next to the Provider in the rail when a read fails.

## Privacy

This repository is public. Screenshots, logs and any data exports stay out of it (see `.gitignore`); Edgeboard keeps session data in memory only.
