import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Contribution } from '../src/model/board';
import { createCopilotProvider } from '../src/providers/copilot';
import { ago, ask, ev, fakeCopilotHome, NOW } from './fake-copilot-home';

let fake: ReturnType<typeof fakeCopilotHome>;
let published: Contribution[];
let failures: string[];
let stop: () => void;
let clock: number;

function start() {
  const p = createCopilotProvider({ home: fake.home, now: () => clock, pollMs: 1000 });
  stop = p.start({ publish: (c) => published.push(c), fail: (e) => failures.push(e) });
}
const latest = () => published[published.length - 1]!;
const slice = () => latest().slices!.copilot!;
const poll = () => { vi.advanceTimersByTime(1000); };

beforeEach(() => {
  vi.useFakeTimers();
  clock = NOW;
  fake = fakeCopilotHome();
  fake.insert('projects', { id: 'repo1', name: 'Contoso.Sales' });
  published = []; failures = [];
});
afterEach(() => { stop?.(); fake.close(); vi.useRealTimers(); });

describe('Copilot provider', () => {
  it('reports an unanswered question as an Attention item that opens its session', () => {
    fake.session('s1', { title: 'Fix rounding', is_running: 1 });
    fake.workspace('w1', 's1');
    fake.events('s1', ev('user.message', 10), ev('assistant.turn_start', 10), ask('c1', 7, 'Before or after?', ['Before', 'After']));
    start();
    const [a] = latest().attention;
    expect(a).toMatchObject({ provider: 'copilot', kind: 'question', label: 'Question', title: 'Fix rounding', where: 'Contoso.Sales',
      text: 'Before or after?', choices: ['Before', 'After'], action: { kind: 'open-workspace', workspaceId: 'w1' }, hint: null, since: ago(7) });
    expect(slice().working).toEqual([]);
  });

  it('moves the session to working once the question is answered', () => {
    fake.session('s1', { is_running: 1 });
    fake.events('s1', ev('user.message', 10), ask('c1', 7));
    start();
    fake.events('s1', ev('tool.execution_complete', 1, { toolCallId: 'c1' }),
      ev('tool.execution_start', 0, { toolName: 'edit', toolTitle: 'Editing file', toolCallId: 't1', arguments: { path: 'C:\\deep\\dir\\Rounding.Codeunit.al' } }));
    poll();
    expect(latest().attention).toEqual([]);
    expect(slice().working).toEqual(['s1']);
    expect(slice().sessions.s1).toMatchObject({ status: 'working', doing: 'Editing file: Rounding.Codeunit.al', since: ago(10) });
  });

  it('drops a wait the log abandoned, and keeps waiting through a split line', () => {
    fake.session('s1');
    const line = ask('c2', 3);
    fake.events('s1', ask('c1', 9), ev('session.resume', 8), line.slice(0, 30));
    start();
    expect(latest().attention).toEqual([]);
    fake.events('s1', line.slice(30));
    poll();
    expect(latest().attention.map((a) => a.kind)).toEqual(['question']);
  });

  it('keeps an item’s key while it waits, even when another wait in the same session ends', () => {
    fake.session('s1');
    fake.events('s1', ev('permission.requested', 9, { requestId: 'r1', intention: 'Run a script' }), ask('c1', 8));
    start();
    const before = latest().attention.find((a) => a.kind === 'question')!.key;
    fake.events('s1', ev('permission.completed', 1, { requestId: 'r1' }));
    poll();
    expect(latest().attention.map((a) => a.key)).toEqual([before]);
  });

  it('gives a chat without a workspace a hint instead of an action', () => {
    fake.session('chat', { title: 'Ask about posting', session_type: 'general_chat' });
    fake.events('chat', ev('tool.execution_start', 2, { toolName: 'exit_plan_mode', toolCallId: 'p', arguments: { summary: '- step' } }));
    start();
    expect(latest().attention[0]).toMatchObject({ kind: 'plan', label: 'Plan to review', action: null });
    expect(latest().attention[0]!.hint).toContain('Ask about posting');
  });

  it('reports a failed session until its next turn starts', () => {
    fake.session('s1');
    fake.events('s1', ev('assistant.turn_start', 30), ev('session.error', 29, { message: 'Model ended early' }));
    start();
    expect(latest().attention[0]).toMatchObject({ kind: 'failure', label: 'Failed', text: 'Model ended early' });
    fake.events('s1', ev('assistant.turn_start', 1));
    poll();
    expect(latest().attention).toEqual([]);
  });

  it('reports a failed automation until a later run of it succeeds', () => {
    fake.insert('workflows', { id: 'wf', name: 'PR watch', enabled: 1, next_run_at: new Date(NOW + 20 * 60_000).toISOString() });
    fake.insert('workflow_runs', { task_id: 'wf', status: 'failed', started_at: ago(70), completed_at: ago(69), error_message: 'Timed out' });
    start();
    expect(latest().attention[0]).toMatchObject({ label: 'Automation failed', title: 'PR watch', text: 'Timed out', action: null });
    expect(slice().automations).toMatchObject({ next: { title: 'PR watch' }, failedToday: 1, enabled: 1 });
    fake.insert('workflow_runs', { task_id: 'wf', status: 'completed', started_at: ago(10), completed_at: ago(9) });
    clock += 11_000; poll();
    expect(latest().attention).toEqual([]);
  });

  it('separates running automation runs from working sessions', () => {
    fake.insert('workflows', { id: 'wf', name: 'Review deadline watch', enabled: 1 });
    fake.session('run1', { session_type: 'workflow', is_running: 1, title: 'Review deadline watch (12)' });
    fake.insert('workflow_runs', { task_id: 'wf', status: 'running', session_id: 'run1', started_at: ago(2) });
    start();
    expect(slice().working).toEqual([]);
    expect(slice().automations.running).toEqual([{ id: 'run1', title: 'Review deadline watch', since: ago(2) }]);
  });

  it('groups sessions under their Project and counts what they are doing', () => {
    fake.session('proj', { title: 'Warehouse app', session_type: 'agent', updated_at: ago(60 * 24 * 3) });
    fake.insert('persistent_projects', { session_id: 'proj' });
    fake.session('kid1', { is_running: 1 });
    fake.session('kid2', { updated_at: ago(30) });
    fake.workspace('wk2', 'kid2');
    fake.insert('persistent_project_assignments', { coordinator_session_id: 'proj', child_session_id: 'kid1' });
    fake.insert('persistent_project_assignments', { coordinator_session_id: 'proj', child_workspace_id: 'wk2' });
    fake.session('loose', { title: 'Loose one' });
    start();
    const [p] = slice().projects;
    expect(p).toMatchObject({ title: 'Warehouse app', working: 1, needs: 0, members: ['kid1', 'kid2'] });
    expect(slice().sessions.kid2!.where).toBe('Warehouse app');
    expect(slice().outside.members).toEqual(['loose']);
  });

  it('lists open pull requests only from workspaces that are still open', () => {
    fake.session('s1'); fake.session('s2');
    fake.workspace('w1', 's1', { created_pr_number: 41, created_pr_state: 'open', created_pr_repo_full_name: 'o/r', created_pr_html_url: 'https://github.com/o/r/pull/41' });
    fake.workspace('w2', 's2', { created_pr_number: 42, created_pr_state: 'open', archived_at: ago(60) });
    fake.workspace('w3', 's2b', { created_pr_number: 43, created_pr_state: 'merged', created_pr_merged_at: ago(60 * 24) });
    start();
    expect(slice().pullRequests.open.map((p) => p.number)).toEqual([41]);
    expect(slice().pullRequests.merged7d).toBe(1);
  });

  it('reports a failure when the Copilot app data is missing', () => {
    fake.run('drop table sessions');
    start();
    expect(published).toEqual([]);
    expect(failures[0]).toMatch(/^Can't read the Copilot app/);
  });
});
