// The Copilot Provider: reads the GitHub Copilot app's local state read-only and reports Attention items
// plus the Copilot Slice. data.db is opened with readOnly and only explicit, non-secret columns are selected.
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import type { Attention, Contribution } from '../../model/board';
import type { Provider } from '../../host/board-hub';
import { SessionLog, clip } from './session-log';
import type { CopilotProject, CopilotSession, CopilotSlice, SessionStatus } from './slice';

export interface CopilotProviderOptions {
  /** The Copilot app's home, normally %USERPROFILE%\.copilot. */
  home: string;
  pollMs?: number;
  heartbeatMs?: number;
  now?: () => number;
}

const H = 3_600_000, DAY = 24 * H;
const TRACK_DAYS = 14;
const FAILED_WINDOW = 24 * H;
const FINISHED_WINDOW = H;
const AUTOMATION_TYPES = new Set(['workflow', 'workflow_workspace']);

type Row = Record<string, unknown>;
const s = (v: unknown): string => (v == null ? '' : String(v));
const n = (v: unknown): number => Number(v ?? 0);
const iso = (ms: number) => new Date(ms).toISOString();

interface Rows {
  sessions: Map<string, Row>;
  projects: string[];
  ws: Map<string, Row>;
  repo: Map<string, string>;
  parent: Map<string, string>;
  runs: Row[];
  schedules: { name: string; at: string }[];
  enabled: number;
  idle: Map<string, string>;
  merged7d: number;
  midnight: string;
}

export function createCopilotProvider(opts: CopilotProviderOptions): Provider {
  const now = opts.now ?? Date.now;
  const pollMs = opts.pollMs ?? 1500;
  const heartbeatMs = opts.heartbeatMs ?? 15_000;
  const stateDir = join(opts.home, 'session-state');
  const logs = new Map<string, SessionLog>();
  let db: DatabaseSync | null = null;
  let version: unknown = null;
  let rows: Rows | null = null;
  let queriedAt = 0;

  function open(): DatabaseSync {
    if (!db) db = new DatabaseSync(join(opts.home, 'data.db'), { readOnly: true, timeout: 5000 } as never);
    return db;
  }

  function query(d: DatabaseSync): Rows {
    const t = now();
    const all = (sql: string, ...args: (string | number)[]) => d.prepare(sql).all(...args) as Row[];
    const sessions = new Map<string, Row>();
    for (const r of all(`select id,title,session_type,model,is_running,interruption_reason,created_at,updated_at,archived_at
                         from sessions where updated_at > ? or is_running = 1 or id in (select session_id from persistent_projects)`,
                        iso(t - TRACK_DAYS * DAY))) sessions.set(s(r.id), r);
    const projects = all('select session_id from persistent_projects').map((r) => s(r.session_id));
    const ws = new Map<string, Row>(), wsSession = new Map<string, string>();
    for (const r of all(`select id,session_id,project_id,branch,archived_at,name,updated_at,created_pr_repo_full_name,
                         created_pr_number,created_pr_state,created_pr_html_url from workspaces where session_id is not null`)) {
      wsSession.set(s(r.id), s(r.session_id));
      if (r.archived_at == null) ws.set(s(r.session_id), r);
    }
    const repo = new Map(all('select id,name from projects').map((r) => [s(r.id), s(r.name)] as [string, string]));
    const parent = new Map<string, string>();
    for (const r of all('select session_id,parent_session_id from chat_parent_links')) parent.set(s(r.session_id), s(r.parent_session_id));
    const setIfNew = (k: string, v: string) => { if (k && v && !parent.has(k)) parent.set(k, v); };
    for (const r of all('select coordinator_session_id,child_session_id,child_workspace_id from persistent_project_assignments'))
      setIfNew(s(r.child_session_id) || wsSession.get(s(r.child_workspace_id)) || '', s(r.coordinator_session_id));
    for (const r of all('select session_id,coordinating_creator_session_id from workspaces where coordinating_creator_session_id is not null and session_id is not null'))
      setIfNew(s(r.session_id), s(r.coordinating_creator_session_id));
    for (const r of all('select session_id,parent_session_id from session_side_chats')) setIfNew(s(r.session_id), s(r.parent_session_id));

    const local = new Date(t); local.setHours(0, 0, 0, 0);
    const midnight = local.toISOString();
    const since = iso(t - FAILED_WINDOW) < midnight ? iso(t - FAILED_WINDOW) : midnight;
    const runs = all(`select r.task_id,r.status,r.session_id,r.started_at,r.completed_at,r.error_message,w.name
                      from workflow_runs r left join workflows w on w.id = r.task_id where r.started_at > ? order by r.started_at`, since);
    const schedules = all('select name,next_run_at from workflows where enabled = 1 and next_run_at is not null')
      .map((r) => ({ name: s(r.name), at: s(r.next_run_at) }));
    for (const r of all(`select a.name,a.next_run_at,s.title from session_automations a left join sessions s on s.id = a.session_id
                         where a.paused_at is null and a.next_run_at is not null`))
      schedules.push({ name: s(r.name) || s(r.title) || 'Session automation', at: s(r.next_run_at) });
    const count = (sql: string) => n((d.prepare(sql).get() as Row | undefined)?.c);
    const enabled = count('select count(*) c from workflows where enabled = 1') + count('select count(*) c from session_automations where paused_at is null');
    const idle = new Map(all(`select session_id,max(created_at) at from activity_items where activity_type = 'agent_idle' and created_at > ?
                              group by session_id`, iso(t - FINISHED_WINDOW)).map((r) => [s(r.session_id), s(r.at)] as [string, string]));
    const merged7d = n((d.prepare(`select count(*) c from workspaces where created_pr_state = 'merged' and created_pr_merged_at > ?`)
      .get(iso(t - 7 * DAY)) as Row | undefined)?.c);
    return { sessions, projects, ws, repo, parent, runs, schedules, enabled, idle, merged7d, midnight };
  }

  function refreshLogs(R: Rows): void {
    const ids = new Set<string>();
    for (const [id, r] of R.sessions) if (!AUTOMATION_TYPES.has(s(r.session_type)) && r.archived_at == null) ids.add(id);
    for (const id of logs.keys()) if (!ids.has(id)) logs.delete(id);
    for (const id of ids) {
      let log = logs.get(id);
      if (!log) { log = new SessionLog(join(stateDir, id, 'events.jsonl')); logs.set(id, log); }
      log.refresh();
    }
  }

  function build(R: Rows): Contribution {
    const t = now(), nowIso = iso(t), cutFailed = iso(t - FAILED_WINDOW), cut7 = iso(t - 7 * DAY), cut24 = iso(t - DAY);
    const projectIds = new Set(R.projects);
    const S = R.sessions;
    const root = (id: string): string | null => {
      const seen = new Set<string>();
      let cur: string | undefined = id;
      while (cur && !seen.has(cur)) { if (projectIds.has(cur)) return cur; seen.add(cur); cur = R.parent.get(cur); }
      return null;
    };
    const title = (id: string) => clip(s(S.get(id)?.title) || s(R.ws.get(id)?.name) || 'Untitled session', 160);
    const where = (id: string): string | null => {
      const r = root(id);
      if (r && r !== id) return title(r);
      const w = R.ws.get(id);
      return w ? R.repo.get(s(w.project_id)) ?? null : null;
    };
    const failure = (id: string): { at: string; text: string } | null => {
      const r = S.get(id), log = logs.get(id);
      if (!r || n(r.is_running)) return null;
      if (log?.error && log.error.at > cutFailed) return log.error;
      const reason = s(r.interruption_reason);
      if ((reason === 'error' || reason === 'crash') && s(r.updated_at) > cutFailed)
        return { at: s(r.updated_at), text: `The session was interrupted by ${reason === 'crash' ? 'a crash' : 'an error'}.` };
      return null;
    };

    const status = new Map<string, SessionStatus>();
    const attention: Attention[] = [];
    const sessionAction = (id: string) => {
      const ws = R.ws.get(id);
      return ws ? { kind: 'open-workspace' as const, workspaceId: s(ws.id) } : null;
    };
    const chatHint = (id: string) => `This is a chat, so Edgeboard can’t open it directly. In the Copilot app, find “${title(id)}”${where(id) ? ` under “${where(id)}”` : ''}.`;
    const facts = (id: string): [string, string][] => {
      const r = S.get(id), w = R.ws.get(id);
      return ([['Model', s(r?.model)], ['Repository', w ? R.repo.get(s(w.project_id)) ?? '' : ''], ['Branch', s(w?.branch)]] as [string, string][]).filter(([, v]) => v);
    };
    const LABEL = { question: 'Question', plan: 'Plan to review', permission: 'Permission' } as const;
    for (const [id, log] of logs) {
      const pend = log.pending();
      if (pend.length) {
        status.set(id, 'needs');
        pend.forEach((p) => attention.push({
          key: `copilot:${id}:${p.id}`, provider: 'copilot', kind: p.kind, label: LABEL[p.kind], background: false,
          title: title(id), subject: id, where: where(id), since: p.since, text: p.text, choices: p.choices, facts: facts(id),
          action: sessionAction(id), hint: sessionAction(id) ? null : chatHint(id),
        }));
        continue;
      }
      const f = failure(id);
      if (f) {
        status.set(id, 'failed');
        attention.push({ key: `copilot:${id}:failure:${f.at}`, provider: 'copilot', kind: 'failure', label: 'Failed', background: false, title: title(id), subject: id,
          where: where(id), since: f.at, text: f.text, choices: [], facts: facts(id), action: sessionAction(id),
          hint: sessionAction(id) ? null : chatHint(id) });
      }
    }
    const latestRun = new Map<string, Row>();
    for (const r of R.runs) latestRun.set(s(r.task_id), r);
    for (const r of latestRun.values()) {
      if (s(r.status) !== 'failed' || s(r.started_at) <= cutFailed) continue;
      attention.push({ key: `copilot:run:${s(r.task_id)}:${s(r.started_at)}`, provider: 'copilot', kind: 'failure', label: 'Automation failed', background: true,
        title: clip(s(r.name) || 'Automation', 160), subject: null, where: 'Automations', since: s(r.completed_at) || s(r.started_at),
        text: clip(s(r.error_message) || 'The automation run failed.', 400), choices: [], facts: [], action: null,
        hint: 'Open Automations in the Copilot app to see the run and start it again.' });
    }

    const runBySession = new Map(R.runs.filter((r) => r.session_id).map((r) => [s(r.session_id), r] as [string, Row]));
    const working: string[] = [];
    const automationsRunning: { id: string; title: string; since: string }[] = [];
    for (const [id, r] of S) {
      if (!n(r.is_running) || status.get(id) === 'needs') continue;
      if (AUTOMATION_TYPES.has(s(r.session_type))) {
        const run = runBySession.get(id);
        automationsRunning.push({ id, title: clip(s(run?.name) || s(r.title) || 'Automation run', 160), since: s(run?.started_at) || s(r.created_at) });
        continue;
      }
      status.set(id, 'working');
      working.push(id);
    }
    const statusOf = (id: string): SessionStatus => status.get(id) ?? (n(S.get(id)?.is_running) ? 'working' : 'idle');

    const sessions: Record<string, CopilotSession> = {};
    const describe = (id: string): string => {
      if (!sessions[id]) {
        const r = S.get(id), w = R.ws.get(id), log = logs.get(id), st = statusOf(id);
        sessions[id] = {
          id, title: title(id), where: where(id), status: st, model: s(r?.model) || null,
          repo: w ? R.repo.get(s(w.project_id)) ?? null : null, branch: s(w?.branch) || null, workspaceId: w ? s(w.id) : null,
          updatedAt: s(r?.updated_at), since: st === 'working' ? (log?.runStart || log?.lastTurnStart || s(r?.updated_at)) : null,
          doing: st === 'working' ? (log ? log.doing() : 'Working') : null, steps: st === 'working' && log ? log.steps() : [],
        };
      }
      return id;
    };
    working.forEach(describe);
    working.sort((a, b) => s(sessions[a]?.since).localeCompare(s(sessions[b]?.since)));

    const finished = [...R.idle].filter(([id]) => {
      const r = S.get(id);
      return r && !n(r.is_running) && r.archived_at == null && !AUTOMATION_TYPES.has(s(r.session_type)) && !projectIds.has(id) && !status.has(id);
    }).sort((a, b) => b[1].localeCompare(a[1])).slice(0, 6).map(([id, at]) => ({ id: describe(id), at }));

    const future = R.schedules.filter((x) => x.at > nowIso).sort((a, b) => a.at.localeCompare(b.at));
    const today = R.runs.filter((r) => s(r.started_at) >= R.midnight);

    const groups = new Map<string | null, string[]>();
    for (const [id, r] of S) {
      if (AUTOMATION_TYPES.has(s(r.session_type)) || r.archived_at != null) continue;
      const g = root(id);
      if (g == null && s(r.updated_at) < cut24 && !status.has(id)) continue;
      groups.set(g, [...(groups.get(g) ?? []), id]);
    }
    const summarize = (key: string | null, members: string[], label: string): CopilotProject => {
      const st = members.map(statusOf);
      const kids = members.filter((m) => m !== key && (s(S.get(m)?.updated_at) > cut7 || statusOf(m) !== 'idle'))
        .sort((a, b) => Number(statusOf(a) === 'idle') - Number(statusOf(b) === 'idle') || s(S.get(b)?.updated_at).localeCompare(s(S.get(a)?.updated_at)))
        .slice(0, 40);
      return {
        id: key ?? 'outside', title: label,
        working: st.filter((x) => x === 'working').length, needs: st.filter((x) => x === 'needs').length, failed: st.filter((x) => x === 'failed').length,
        today: members.filter((m) => m !== key && s(S.get(m)?.updated_at) >= R.midnight).length,
        lastActive: members.length ? members.map((m) => s(S.get(m)?.updated_at)).sort().at(-1) ?? null : null,
        workspaceId: key ? (R.ws.get(key) ? s(R.ws.get(key)?.id) : null) : null,
        members: kids.map(describe),
      };
    };
    const projects = R.projects.filter((p) => S.get(p) && S.get(p)?.archived_at == null)
      .map((p) => summarize(p, groups.get(p) ?? [p], title(p)))
      .sort((a, b) => (b.needs + b.failed) - (a.needs + a.failed) || b.working - a.working || s(b.lastActive).localeCompare(s(a.lastActive)));
    const outside = summarize(null, groups.get(null) ?? [], 'Sessions outside Projects');

    const open = [...R.ws].filter(([, w]) => s(w.created_pr_state) === 'open' && w.created_pr_number)
      .map(([id, w]) => ({ id: `pr:${s(w.id)}`, number: n(w.created_pr_number), repo: s(w.created_pr_repo_full_name), url: s(w.created_pr_html_url) || null,
        title: clip(s(w.name) || title(id), 200), updatedAt: s(w.updated_at), sessionId: describe(id) }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const slice: CopilotSlice = {
      sessions, working, finished,
      automations: { running: automationsRunning.sort((a, b) => a.since.localeCompare(b.since)),
        next: future[0] ? { title: clip(future[0].name, 160), at: future[0].at } : null,
        runsToday: today.length, failedToday: today.filter((r) => s(r.status) === 'failed').length, enabled: R.enabled },
      projects, outside, pullRequests: { open, merged7d: R.merged7d },
    };
    return { attention, slices: { copilot: slice } };
  }

  return {
    id: 'copilot',
    label: 'Copilot',
    start(sink) {
      let lastBody = '', lastAt = 0;
      const poll = () => {
        try {
          const d = open();
          const v = (d.prepare('pragma data_version').get() as Row | undefined)?.data_version;
          if (!rows || v !== version || now() - queriedAt > 10_000) { rows = query(d); version = v; queriedAt = now(); }
          refreshLogs(rows);
          const c = build(rows);
          const body = JSON.stringify(c);
          if (body !== lastBody || now() - lastAt >= heartbeatMs) { lastBody = body; lastAt = now(); sink.publish(c); }
        } catch (e) {
          try { db?.close(); } catch { /* already closed */ }
          db = null; rows = null;
          sink.fail(`Can't read the Copilot app: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200));
        }
      };
      poll();
      const timer = setInterval(poll, pollMs);
      return () => { clearInterval(timer); try { db?.close(); } catch { /* already closed */ } db = null; };
    },
  };
}
