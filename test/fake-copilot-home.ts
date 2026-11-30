// A fake Copilot app home for tests: a temporary data.db with the columns Edgeboard reads, plus session-state logs.
import { DatabaseSync } from 'node:sqlite';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCHEMA = `
create table sessions (id text primary key, title text, session_type text, model text, is_running integer default 0,
  interruption_reason text, created_at text, updated_at text, archived_at text, total_nano_aiu integer);
create table persistent_projects (session_id text);
create table workspaces (id text primary key, session_id text, project_id text, branch text, archived_at text, name text, updated_at text,
  created_pr_repo_full_name text, created_pr_number integer, created_pr_state text, created_pr_html_url text,
  created_pr_merged_at text, coordinating_creator_session_id text);
create table projects (id text primary key, name text);
create table chat_parent_links (session_id text, parent_session_id text);
create table persistent_project_assignments (coordinator_session_id text, child_session_id text, child_workspace_id text);
create table session_side_chats (session_id text, parent_session_id text);
create table workflows (id text primary key, name text, enabled integer, next_run_at text);
create table workflow_runs (task_id text, status text, session_id text, started_at text, completed_at text, error_message text);
create table session_automations (name text, next_run_at text, session_id text, paused_at text);
create table activity_items (session_id text, activity_type text, created_at text);
`;

export const NOW = Date.parse('2026-06-15T12:00:00.000Z');
export const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();

type Fields = Record<string, string | number | null>;

export function fakeCopilotHome() {
  const home = mkdtempSync(join(tmpdir(), 'edgeboard-copilot-'));
  const db = new DatabaseSync(join(home, 'data.db'));
  db.exec(SCHEMA);
  const insert = (table: string, f: Fields) => {
    const keys = Object.keys(f);
    db.prepare(`insert into ${table} (${keys.join(',')}) values (${keys.map(() => '?').join(',')})`).run(...Object.values(f));
  };
  return {
    home,
    insert,
    run: (sql: string, ...args: (string | number | null)[]) => db.prepare(sql).run(...args),
    session(id: string, f: Fields = {}) {
      insert('sessions', { id, title: id, session_type: 'project', model: 'claude-opus-5.5', is_running: 0, created_at: ago(120), updated_at: ago(5), ...f });
    },
    workspace(id: string, sessionId: string, f: Fields = {}) {
      insert('workspaces', { id, session_id: sessionId, project_id: 'repo1', branch: 'b-' + id, name: 'ws ' + id, updated_at: ago(5), ...f });
    },
    events(sessionId: string, ...lines: string[]) {
      const dir = join(home, 'session-state', sessionId);
      mkdirSync(dir, { recursive: true });
      appendFileSync(join(dir, 'events.jsonl'), lines.join(''));
    },
    replaceEvents(sessionId: string, ...lines: string[]) {
      writeFileSync(join(home, 'session-state', sessionId, 'events.jsonl'), lines.join(''));
    },
    close() { db.close(); rmSync(home, { recursive: true, force: true }); },
  };
}

export const ev = (type: string, minutesAgo: number, data: Record<string, unknown> = {}) =>
  JSON.stringify({ type, timestamp: ago(minutesAgo), data }) + '\n';
export const ask = (id: string, minutesAgo: number, question = 'Which one?', choices = ['A', 'B']) =>
  ev('tool.execution_start', minutesAgo, { toolName: 'ask_user', toolCallId: id, arguments: { question, choices } });
