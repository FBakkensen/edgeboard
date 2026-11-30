# Edgeboard

An always-on touch dashboard for the Corsair XENEON EDGE (2560×720) that shows your GitHub Copilot app sessions at a glance:

- **Needs you**: sessions waiting for an answer, a plan review or a permission, plus failures from the last 24 hours.
- **Working now**: running sessions and what they are doing, the next automation run, and sessions that finished in the last hour.
- **Projects**: each persistent Project with its working, waiting and failed sessions.
- **Pull requests**: open pull requests from sessions you still have.

Tap anything for detail. From there, one button opens the session in the Copilot app or the pull request on GitHub. Edgeboard never answers questions or approves plans for you. The right-hand rail holds the clock, the data freshness and a reserved slot for future panels (Outlook, Teams, GitHub Actions).

## Requirements

- Windows, with the XENEON EDGE connected as a 2560×720 display at 100 % scale.
- Node.js (for `npm install`) and Python 3 on `PATH` (set `EDGEBOARD_PYTHON` to use another interpreter).
- The GitHub Copilot app, whose local data Edgeboard reads.

## Install

```powershell
npm install
# If node_modules\electron\dist\electron.exe is missing afterwards (install scripts skipped):
node node_modules\electron\install.js
```

## Start and stop

```powershell
python edgeboard.py start            # on the XENEON, detached; keeps running
python edgeboard.py stop
python edgeboard.py restart
python edgeboard.py status
python edgeboard.py start --demo     # synthetic demo data instead of your sessions
python edgeboard.py start --window   # ordinary window on the main screen (no XENEON needed)
python edgeboard.py shot board.png   # screenshot of the running board
python edgeboard.py selftest DIR     # scripted taps through the touch path, screenshots in DIR
```

Logs and the pid file live in `%LOCALAPPDATA%\Edgeboard`. Logs contain technical events only, never session content.

## How it works

| Part | File | Role |
|---|---|---|
| Host | `app/main.js` | Electron window of type `toolbar`, `focusable: false`, always on top, shown inactive: it appears on every virtual desktop and never takes focus. Finds the 2560×720 display and follows display changes. Opens only allow-listed targets: `github-app://notification/open?workspace_id=…` and `https://github.com/…` or `*.ghe.com`. |
| Data reader | `helpers/copilot_source.py` | Opens `%USERPROFILE%\.copilot\data.db` read-only (`mode=ro`), selects explicit non-secret columns, polls `PRAGMA data_version`, and reads each session's `events.jsonl` incrementally. Streams snapshots to the host as JSON lines; nothing is written to disk. |
| Touch bridge | `helpers/xeneon_touch.py` | Reads XENEON touches through Raw Input (`RIDEV_INPUTSINK`, no focus, no admin) and streams contacts; the host injects them as real touch events. Works with Windows touch turned off for the user (HKCU `TouchGate=0`). |
| Page | `app/renderer/` | The board and detail sheet. `demo-data.js` is synthetic. |

The Copilot app's database and event log are internal formats and can change with app updates. Edgeboard reads them read-only and shows "Can't read Copilot data" in the rail when a read fails.

## Privacy

This repository is public. Screenshots, logs and any data exports stay out of it (see `.gitignore`); Edgeboard keeps session data in memory only.
