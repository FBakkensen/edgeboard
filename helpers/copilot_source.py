"""Edgeboard data source: the GitHub Copilot app's local state, read-only.

Prints one JSON object per line on stdout:
  {"type": "snapshot", "data": {...}}   whenever what Edgeboard shows changes (and at least every 15 s)
  {"type": "health", "ok": false, "error": "..."} when a read fails

  python copilot_source.py [--parent PID] [--once]

Reads %USERPROFILE%\\.copilot\\data.db through a mode=ro connection and selects explicit, non-secret
columns only. Reads each session's session-state\\<id>\\events.jsonl incrementally from a stored offset.
Nothing is written anywhere; the snapshot only lives in memory and on stdout.
"""
import ctypes
import json
import os
import sqlite3
import sys
import time
from collections import deque
from datetime import datetime, timedelta, timezone

HOME = os.path.join(os.environ.get("USERPROFILE") or os.path.expanduser("~"), ".copilot")
DATA_DB = os.path.join(HOME, "data.db")
STATE_DIR = os.path.join(HOME, "session-state")

POLL_S = 1.5
REQUERY_S = 10
HEARTBEAT_S = 15
TRACK_DAYS = 14           # sessions whose events.jsonl is watched for waits and failures
FAILED_WINDOW_H = 24      # how long a failure stays in "Needs you"
FINISHED_WINDOW_MIN = 60  # "Finished in the last hour"
FIRST_READ_BYTES = 512 * 1024  # a blocking wait is always near the end of its log
AUTOMATION_TYPES = ("workflow", "workflow_workspace")
WAIT_TOOLS = {"ask_user": "question", "exit_plan_mode": "plan"}
RESET_EVENTS = ("session.shutdown", "session.resume", "session.start", "abort")
URGENCY = {"question": 0, "plan": 0, "permission": 0, "failed": 1, "failed_automation": 2}


def utcnow():
    return datetime.now(timezone.utc)


def iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def clip(s, n):
    s = " ".join(str(s or "").split())
    return s if len(s) <= n else s[: n - 1] + "…"


def text_block(s, n):
    """Keep line breaks (questions and plans read better with them), cap the length."""
    s = str(s or "").replace("\r\n", "\n").strip()
    return s if len(s) <= n else s[: n - 1] + "…"


def newest_first(ts):
    """Sort key that puts newer ISO timestamps first."""
    return "".join(chr(0x10FFFF - ord(c)) for c in (ts or ""))


# ---------------------------------------------------------------- events.jsonl state

class SessionLog:
    """Incrementally parsed state of one session's events.jsonl."""

    def __init__(self, session_id):
        self.path = os.path.join(STATE_DIR, session_id, "events.jsonl")
        self.offset = 0
        self.size = -1
        self.buf = b""
        self.reset_state()

    def reset_state(self):
        self.waits = {}          # toolCallId -> {kind, ts, text, choices}
        self.perms = {}          # requestId -> {kind, ts, text}
        self.tools = {}          # open non-wait tool calls: toolCallId -> {text, ts}
        self.run_start = None    # last user.message
        self.last_turn_start = None
        self.error = None        # session.error since the last turn start
        self.steps = deque(maxlen=6)

    def clear_open(self):
        self.waits.clear()
        self.perms.clear()
        self.tools.clear()

    def refresh(self):
        try:
            size = os.path.getsize(self.path)
        except OSError:
            return False
        if size == self.size:
            return False
        if size < self.offset:  # replaced or truncated: start over
            self.offset, self.buf = 0, b""
            self.reset_state()
        with open(self.path, "rb") as fh:
            if self.offset == 0 and size > FIRST_READ_BYTES:
                fh.seek(size - FIRST_READ_BYTES)
                fh.readline()  # drop the partial first line
            else:
                fh.seek(self.offset)
            chunk = fh.read()
            self.offset = fh.tell()
        self.size = size
        lines = (self.buf + chunk).split(b"\n")
        self.buf = lines.pop()  # an incomplete last line waits for the next read
        for line in lines:
            if line.strip():
                try:
                    self.apply(json.loads(line))
                except (ValueError, TypeError, AttributeError):
                    continue
        return True

    def apply(self, e):
        t, d, ts = e.get("type"), e.get("data") or {}, e.get("timestamp")
        if t == "tool.execution_start":
            name, cid = d.get("toolName"), d.get("toolCallId")
            args = d.get("arguments") if isinstance(d.get("arguments"), dict) else {}
            if name in WAIT_TOOLS:
                self.waits[cid] = wait_detail(WAIT_TOOLS[name], args, ts)
            else:
                desc = args.get("description") or args.get("intent") or args.get("path") or args.get("pattern") or args.get("query") or ""
                if desc == args.get("path"):
                    desc = os.path.basename(str(desc).rstrip("\\/")) or desc
                label = d.get("toolTitle") or name or "tool"
                text = clip(f"{label}: {desc}" if desc else label, 140)
                self.tools[cid] = {"text": text, "ts": ts}
                if not self.steps or self.steps[-1]["text"] != text:
                    self.steps.append({"ts": ts, "text": text})
        elif t == "tool.execution_complete":
            cid = d.get("toolCallId")
            self.waits.pop(cid, None)
            self.tools.pop(cid, None)
        elif t == "permission.requested":
            text = d.get("intention") or d.get("message") or d.get("kind") or "A tool is asking for permission."
            self.perms[d.get("requestId")] = {"kind": "permission", "ts": ts, "text": clip(text, 400)}
        elif t == "permission.completed":
            self.perms.pop(d.get("requestId"), None)
        elif t == "user.message":
            self.clear_open()
            self.run_start, self.error = ts, None
        elif t == "assistant.turn_start":
            self.last_turn_start, self.error = ts, None
        elif t == "assistant.turn_end":
            self.waits.clear()
            self.tools.clear()
        elif t in RESET_EVENTS:
            self.clear_open()
        elif t == "session.error":
            self.error = {"ts": ts, "text": clip(d.get("message") or d.get("errorType") or "The session stopped with an error.", 400)}

    def pending(self):
        return sorted(list(self.waits.values()) + list(self.perms.values()), key=lambda w: w.get("ts") or "")

    def doing(self):
        if self.tools:
            return max(self.tools.values(), key=lambda x: x.get("ts") or "")["text"]
        return "Thinking"


def wait_detail(kind, args, ts):
    if kind == "plan":
        return {"kind": "plan", "ts": ts, "text": text_block(args.get("summary") or "A plan is ready for review.", 1400)}
    question, choices = args.get("question") or args.get("prompt") or "", args.get("choices") or []
    qs = args.get("questions")
    if not question and isinstance(qs, list) and qs:
        first = qs[0] if isinstance(qs[0], dict) else {}
        question = first.get("question") or first.get("prompt") or first.get("text") or ""
        choices = first.get("choices") or first.get("options") or choices
        if len(qs) > 1:
            question += f"\n(+{len(qs) - 1} more question{'s' if len(qs) > 2 else ''})"
    if not isinstance(choices, list):
        choices = []
    choices = [clip(c.get("label") if isinstance(c, dict) else c, 160) for c in choices][:8]
    return {"kind": "question", "ts": ts, "text": text_block(question or "The session is asking you something.", 1400), "choices": choices}


# ---------------------------------------------------------------- database

SESSION_COLS = "id,title,session_type,model,is_running,interruption_reason,created_at,updated_at,archived_at"


class Source:
    def __init__(self):
        self.db = None
        self.version = None
        self.logs = {}
        self.rows = None
        self.last_query = 0

    def connect(self):
        self.db = sqlite3.connect(f"file:{DATA_DB}?mode=ro", uri=True, timeout=5)
        self.db.row_factory = sqlite3.Row

    def query(self):
        db, now = self.db, utcnow()
        sessions = {r["id"]: dict(r) for r in db.execute(
            f"select {SESSION_COLS} from sessions where updated_at > ? or is_running = 1 "
            f"or id in (select session_id from persistent_projects)", (iso(now - timedelta(days=TRACK_DAYS)),))}
        projects = [r[0] for r in db.execute("select session_id from persistent_projects")]

        ws_by_session, ws_session = {}, {}
        for r in db.execute("""select id,session_id,project_id,branch,archived_at,name,updated_at,
                               created_pr_repo_full_name,created_pr_number,created_pr_state,created_pr_html_url
                               from workspaces where session_id is not null"""):
            ws_session[r["id"]] = r["session_id"]
            if r["archived_at"] is None:
                ws_by_session[r["session_id"]] = dict(r)
        repo_name = {r[0]: r[1] for r in db.execute("select id,name from projects")}

        parent = {}
        for r in db.execute("select session_id,parent_session_id from chat_parent_links"):
            parent[r[0]] = r[1]
        for r in db.execute("select coordinator_session_id,child_session_id,child_workspace_id from persistent_project_assignments"):
            child = r[1] or ws_session.get(r[2])
            if child:
                parent.setdefault(child, r[0])
        for r in db.execute("select session_id,coordinating_creator_session_id from workspaces "
                            "where coordinating_creator_session_id is not null and session_id is not null"):
            parent.setdefault(r[0], r[1])
        for r in db.execute("select session_id,parent_session_id from session_side_chats"):
            parent.setdefault(r[0], r[1])

        midnight = iso(datetime.now().astimezone().replace(hour=0, minute=0, second=0, microsecond=0))
        runs = [dict(r) for r in db.execute(
            """select r.task_id,r.status,r.session_id,r.started_at,r.completed_at,r.error_message,w.name
               from workflow_runs r left join workflows w on w.id = r.task_id
               where r.started_at > ? order by r.started_at""", (min(iso(now - timedelta(hours=FAILED_WINDOW_H)), midnight),))]
        schedules = [dict(r) for r in db.execute("select name,next_run_at from workflows where enabled = 1 and next_run_at is not null")]
        for r in db.execute("""select a.name,a.next_run_at,s.title from session_automations a left join sessions s on s.id = a.session_id
                               where a.paused_at is null and a.next_run_at is not null"""):
            schedules.append({"name": r["name"] or r["title"] or "Session automation", "next_run_at": r["next_run_at"]})
        enabled = db.execute("select count(*) from workflows where enabled = 1").fetchone()[0] + \
            db.execute("select count(*) from session_automations where paused_at is null").fetchone()[0]

        idle = {r[0]: r[1] for r in db.execute(
            "select session_id,max(created_at) from activity_items where activity_type = 'agent_idle' and created_at > ? group by session_id",
            (iso(now - timedelta(minutes=FINISHED_WINDOW_MIN)),))}
        merged_7d = db.execute("select count(*) from workspaces where created_pr_state = 'merged' and created_pr_merged_at > ?",
                               (iso(now - timedelta(days=7)),)).fetchone()[0]

        self.rows = dict(sessions=sessions, projects=projects, ws=ws_by_session, repo=repo_name, parent=parent, runs=runs,
                         schedules=schedules, enabled=enabled, idle=idle, merged_7d=merged_7d, midnight=midnight)
        self.last_query = time.time()

    def refresh_logs(self):
        ids = {s["id"] for s in self.rows["sessions"].values() if s["session_type"] not in AUTOMATION_TYPES and not s["archived_at"]}
        for sid in list(self.logs):
            if sid not in ids:
                del self.logs[sid]
        for sid in ids:
            log = self.logs.get(sid)
            if log is None:
                log = self.logs[sid] = SessionLog(sid)
            log.refresh()

    def poll(self):
        if self.db is None:
            self.connect()
        v = self.db.execute("pragma data_version").fetchone()[0]
        if v != self.version or self.rows is None or time.time() - self.last_query > REQUERY_S:
            self.query()
            self.version = v
        self.refresh_logs()
        return self.build()

    # ------------------------------------------------------------ snapshot

    def build(self):
        R = self.rows
        S, ws, parent = R["sessions"], R["ws"], R["parent"]
        now = utcnow()
        now_s, cut_failed, cut7 = iso(now), iso(now - timedelta(hours=FAILED_WINDOW_H)), iso(now - timedelta(days=7))
        project_ids = set(R["projects"])

        def root(sid):
            seen = set()
            while sid and sid not in seen:
                if sid in project_ids:
                    return sid
                seen.add(sid)
                sid = parent.get(sid)
            return None

        def title(sid):
            return clip((S.get(sid) or {}).get("title") or (ws.get(sid) or {}).get("name") or "Untitled session", 160)

        def where(sid):
            r = root(sid)
            if r and r != sid:
                return title(r)
            w = ws.get(sid)
            return R["repo"].get(w["project_id"]) if w else None

        def base(sid):
            w, s = ws.get(sid) or {}, S.get(sid) or {}
            return {"id": sid, "title": title(sid), "where": where(sid), "workspace_id": w.get("id"),
                    "repo": R["repo"].get(w.get("project_id")), "branch": w.get("branch"), "model": s.get("model"),
                    "is_project": sid in project_ids}

        def failure(sid):
            s, log = S.get(sid) or {}, self.logs.get(sid)
            if s.get("is_running"):
                return None
            if log and log.error and (log.error["ts"] or "") > cut_failed:
                return log.error
            if s.get("interruption_reason") in ("error", "crash") and (s.get("updated_at") or "") > cut_failed:
                return {"ts": s["updated_at"], "text": "The session was interrupted by " + ("a crash." if s["interruption_reason"] == "crash" else "an error.")}
            return None

        status, needs = {}, []
        for sid, log in self.logs.items():
            pend = log.pending()
            if pend:
                status[sid] = "needs"
                for p in pend:
                    needs.append({**base(sid), "kind": p["kind"], "since": p["ts"], "text": p["text"], "choices": p.get("choices") or []})
                continue
            f = failure(sid)
            if f:
                status[sid] = "failed"
                needs.append({**base(sid), "kind": "failed", "since": f["ts"], "text": f["text"], "choices": []})

        # automation failures that a later run of the same automation hasn't cleared
        latest_run = {}
        for r in R["runs"]:
            latest_run[r["task_id"]] = r
        for r in latest_run.values():
            if r["status"] == "failed" and (r["started_at"] or "") > cut_failed:
                needs.append({"id": f"run:{r['task_id']}", "title": clip(r["name"] or "Automation", 160), "where": "Automations",
                              "workspace_id": None, "repo": None, "branch": None, "model": None, "is_project": False,
                              "kind": "failed_automation", "since": r["completed_at"] or r["started_at"],
                              "text": clip(r["error_message"] or "The automation run failed.", 400), "choices": []})
        # waits: oldest first (waiting longest); failures: newest first
        needs.sort(key=lambda n: (URGENCY[n["kind"]], (n["since"] or "") if URGENCY[n["kind"]] == 0 else newest_first(n["since"])))

        working, automation_running = [], []
        run_by_session = {r["session_id"]: r for r in R["runs"] if r["session_id"]}
        for sid, s in S.items():
            if not s["is_running"] or status.get(sid) == "needs":
                continue
            if s["session_type"] in AUTOMATION_TYPES:
                r = run_by_session.get(sid) or {}
                automation_running.append({"id": sid, "title": clip(r.get("name") or s["title"] or "Automation run", 160),
                                           "since": r.get("started_at") or s["created_at"]})
                continue
            status[sid] = "working"
            log = self.logs.get(sid)
            working.append({**base(sid), "since": (log and (log.run_start or log.last_turn_start)) or s["updated_at"],
                            "doing": log.doing() if log else "Working", "steps": list(log.steps)[::-1] if log else []})
        working.sort(key=lambda w: w["since"] or "")
        automation_running.sort(key=lambda a: a["since"] or "")

        finished = []
        for sid, at in R["idle"].items():
            s = S.get(sid)
            if not s or s["is_running"] or s["archived_at"] or s["session_type"] in AUTOMATION_TYPES or sid in project_ids or status.get(sid):
                continue
            finished.append({**base(sid), "since": at})
        finished.sort(key=lambda f: newest_first(f["since"]))

        future = [x for x in R["schedules"] if (x["next_run_at"] or "") > now_s]
        nxt = min(future, key=lambda x: x["next_run_at"]) if future else None
        today = [r for r in R["runs"] if (r["started_at"] or "") >= R["midnight"]]
        automations = {"running": automation_running,
                       "next": {"title": clip(nxt["name"], 160), "at": nxt["next_run_at"]} if nxt else None,
                       "runs_today": len(today), "failed_today": sum(1 for r in today if r["status"] == "failed"),
                       "enabled": R["enabled"]}

        def child_status(sid):
            return status.get(sid) or ("working" if (S.get(sid) or {}).get("is_running") else "idle")

        groups = {}
        for sid, s in S.items():
            if s["session_type"] in AUTOMATION_TYPES or s["archived_at"]:
                continue
            r = root(sid)
            if r is None and (s["updated_at"] or "") < iso(now - timedelta(hours=24)) and not status.get(sid):
                continue
            groups.setdefault(r, []).append(sid)

        def summarize(key, members, label):
            st = [child_status(m) for m in members]
            kids = [m for m in members if m != key and ((S[m]["updated_at"] or "") > cut7 or child_status(m) != "idle")]
            kids.sort(key=lambda m: (child_status(m) == "idle", newest_first(S[m]["updated_at"])))
            return {"id": key or "other", "title": label, "working": st.count("working"), "needs": st.count("needs"),
                    "failed": st.count("failed"), "last_active": max((S[m]["updated_at"] or "") for m in members) if members else None,
                    "today": sum(1 for m in members if m != key and (S[m]["updated_at"] or "") >= R["midnight"]),
                    "workspace_id": (ws.get(key) or {}).get("id") if key else None,
                    "children": [{**base(m), "status": child_status(m), "updated_at": S[m]["updated_at"]} for m in kids[:40]]}

        projects = [summarize(pid, groups.get(pid, [pid]), title(pid)) for pid in R["projects"]
                    if S.get(pid) and not S[pid]["archived_at"]]
        projects.sort(key=lambda p: (-(p["needs"] + p["failed"]), -p["working"], newest_first(p["last_active"])))
        other = summarize(None, groups.get(None, []), "Sessions outside Projects")

        prs = []
        for sid, w in ws.items():
            if w["created_pr_state"] != "open" or not w["created_pr_number"]:
                continue
            prs.append({"id": f"pr:{w['id']}", "number": w["created_pr_number"], "repo": w["created_pr_repo_full_name"],
                        "url": w["created_pr_html_url"], "title": clip(w["name"] or title(sid), 200), "session": title(sid),
                        "where": where(sid), "updated_at": w["updated_at"], "workspace_id": w["id"], "session_status": child_status(sid)})
        prs.sort(key=lambda p: newest_first(p["updated_at"]))

        return {"generated_at": now_s, "needs": needs, "working": working, "finished": finished[:6],
                "automations": automations, "projects": projects, "other": other,
                "prs": {"open": prs, "merged_7d": R["merged_7d"]}}


# ---------------------------------------------------------------- process plumbing

def parent_alive(pid):
    if not pid:
        return True
    k32 = ctypes.windll.kernel32
    h = k32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not h:
        return False
    code = ctypes.c_ulong()
    ok = k32.GetExitCodeProcess(h, ctypes.byref(code))
    k32.CloseHandle(h)
    return bool(ok) and code.value == 259  # STILL_ACTIVE


def emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main():
    args = sys.argv[1:]
    ppid = int(args[args.index("--parent") + 1]) if "--parent" in args else None
    src = Source()
    last_body, last_emit, ok = None, 0.0, True
    while True:
        try:
            snap = src.poll()
            body = json.dumps({k: v for k, v in snap.items() if k != "generated_at"}, ensure_ascii=False, sort_keys=True)
            if body != last_body or time.time() - last_emit > HEARTBEAT_S or not ok:
                emit({"type": "snapshot", "data": snap})
                last_body, last_emit, ok = body, time.time(), True
        except (sqlite3.Error, OSError, KeyError, TypeError, ValueError) as e:
            ok, src.db = False, None
            emit({"type": "health", "ok": False, "error": clip(f"{type(e).__name__}: {e}", 200)})
        if "--once" in args or not parent_alive(ppid):
            return
        time.sleep(POLL_S)


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        main()
    except (BrokenPipeError, KeyboardInterrupt):
        pass
