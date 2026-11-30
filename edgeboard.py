"""Start and stop Edgeboard.

  python edgeboard.py start            run on the XENEON EDGE, detached (keeps running after this exits)
  python edgeboard.py start --demo     same, with synthetic demo data
  python edgeboard.py start --window   an ordinary window on the main screen (no XENEON needed)
  python edgeboard.py stop             close it
  python edgeboard.py restart          stop, then start
  python edgeboard.py status           is it running?
  python edgeboard.py shot FILE.png    screenshot of the running board (or start, capture once, quit)
  python edgeboard.py selftest DIR     scripted taps through the touch path on the XENEON; screenshots in DIR

Needs `npm install` once; start, shot and selftest build dist/ first. Logs go to %LOCALAPPDATA%\\Edgeboard\\edgeboard.log.
Python stays here (not a Node script) because only it can start Electron with CREATE_BREAKAWAY_FROM_JOB (ADR 0003).
"""
import os
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
EXE = os.path.join(ROOT, "node_modules", "electron", "dist", "electron.exe")
DATA = os.path.join(os.environ.get("LOCALAPPDATA") or ROOT, "Edgeboard")
PID = os.path.join(DATA, "edgeboard.pid")
DETACHED = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP


def pid():
    try:
        with open(PID) as f:
            p = int(f.read().strip())
    except (OSError, ValueError):
        return None
    out = subprocess.run(["tasklist", "/FI", f"PID eq {p}", "/FO", "CSV", "/NH"], capture_output=True, text=True).stdout
    return p if "electron" in out.lower() else None


def electron(args, wait=False):
    if not os.path.exists(EXE):
        sys.exit("Electron is missing. Run `npm install` in " + ROOT)
    if wait:
        return subprocess.run([EXE, "."] + args, cwd=ROOT).returncode
    kw = dict(cwd=ROOT, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True)
    try:
        return subprocess.Popen([EXE, "."] + args, creationflags=DETACHED | 0x01000000, **kw)  # break away from the job
    except PermissionError:
        return subprocess.Popen([EXE, "."] + args, creationflags=DETACHED, **kw)


def build():
    if subprocess.run(["node", os.path.join("scripts", "build.mjs")], cwd=ROOT).returncode != 0:
        sys.exit("The build failed; see the output above.")


def start(flags):
    if pid():
        print("Edgeboard is already running (pid %d)." % pid())
        return
    build()
    electron(flags)
    for _ in range(40):
        time.sleep(0.25)
        if pid():
            print("Edgeboard started (pid %d)." % pid())
            return
    print("Edgeboard did not report a start; see " + os.path.join(DATA, "edgeboard.log"))


def stop():
    p = pid()
    if not p:
        print("Edgeboard is not running.")
        return
    electron(["--quit"], wait=True)
    for _ in range(20):
        time.sleep(0.25)
        if not pid():
            print("Edgeboard stopped.")
            return
    subprocess.run(["taskkill", "/PID", str(p), "/T", "/F"], capture_output=True)
    print("Edgeboard stopped (forced).")


def shot(file, flags):
    file = os.path.abspath(file)
    if os.path.exists(file):
        os.remove(file)
    if not pid():
        build()
    electron([f"--shot={file}"] + flags, wait=True)
    for _ in range(60):
        if os.path.exists(file):
            print("Saved " + file)
            return
        time.sleep(0.25)
    sys.exit("No screenshot was written.")


def selftest(folder, flags):
    folder = os.path.abspath(folder)
    os.makedirs(folder, exist_ok=True)
    was_running = bool(pid())
    if was_running:
        stop()
    build()
    log = os.path.join(DATA, "edgeboard.log")
    start_at = os.path.getsize(log) if os.path.exists(log) else 0
    electron([f"--selftest={folder}"] + flags, wait=True)
    with open(log, encoding="utf-8") as f:
        f.seek(start_at)
        lines = [ln.strip() for ln in f if " TEST " in ln]
    print("\n".join(lines) or "No test output; see " + log)
    if was_running:
        start([])
    if not lines or any(" FAIL " in ln or "crashed" in ln for ln in lines):
        sys.exit(1)


def main():
    args = sys.argv[1:] or ["start"]
    cmd, rest = args[0], args[1:]
    flags = [a for a in rest if a in ("--demo", "--window")]
    if cmd == "start":
        start(flags)
    elif cmd == "stop":
        stop()
    elif cmd == "restart":
        stop()
        start(flags)
    elif cmd == "status":
        p = pid()
        print("Edgeboard is running (pid %d)." % p if p else "Edgeboard is not running.")
    elif cmd == "shot" and rest and not rest[0].startswith("--"):
        shot(rest[0], flags)
    elif cmd == "selftest" and rest and not rest[0].startswith("--"):
        selftest(rest[0], [a for a in flags if a == "--demo"])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
