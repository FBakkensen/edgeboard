// The Demo Provider: synthetic data in the Copilot Slice's shape, for design work and screenshots.
// Every name here is invented; none of it is real session data.
import type { Attention, Contribution } from '../../model/board';
import type { Provider } from '../../host/board-hub';
import type { CopilotProject, CopilotSession, CopilotSlice, SessionStatus } from '../copilot/slice';

export function demoContribution(now: number): Contribution {
  const t = (min: number) => new Date(now - min * 60_000).toISOString();
  const ws = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const sessions: Record<string, CopilotSession> = {};
  const session = (n: number, title: string, where: string | null, status: SessionStatus, updatedMin: number, extra: Partial<CopilotSession> = {}) => {
    const id = `d${n}`;
    sessions[id] = { id, title, where, status, model: 'claude-opus-5.5', repo: 'Contoso.Warehouse', branch: `demo/${id}`, workspaceId: ws(n),
      updatedAt: t(updatedMin), since: null, doing: null, steps: [], ...extra };
    return id;
  };
  session(1, 'Bin replenishment on pick lines', 'Warehouse app', 'needs', 7);
  session(2, 'Payroll export to CSV', 'Payroll export', 'needs', 22);
  session(3, 'Upgrade codeunit for item tracking', null, 'failed', 48, { workspaceId: null });
  session(4, 'Fix rounding in sales return credit memos', 'Contoso.Sales', 'working', 1, { since: t(34), doing: 'Running tests: Sales return rounding (12 of 31)',
    steps: [{ at: t(1), text: 'Running tests: Sales return rounding (12 of 31)' }, { at: t(4), text: 'Editing SalesReturnRounding.Codeunit.al' }, { at: t(9), text: 'Reading the posting routine' }] });
  session(5, 'Demo dashboard layout pass', 'Edgeboard demo', 'working', 2, { model: 'claude-sonnet-5.5', since: t(11), doing: 'Thinking', steps: [{ at: t(2), text: 'Reading styles.css' }] });
  session(6, 'Translate captions to Danish', null, 'idle', 18);
  session(7, 'Review deadline check', null, 'idle', 41);
  session(8, 'Put-away worksheet filters', 'Warehouse app', 'idle', 95);
  session(9, 'Directed pick for kits', 'Warehouse app', 'idle', 300);
  session(10, 'Shared test library for posting', 'Test toolkit', 'idle', 60 * 26);
  session(11, 'Migrate item attributes', 'Legacy import', 'idle', 60 * 24 * 12);

  const base = (id: string): Pick<Attention, 'provider' | 'background' | 'title' | 'subject' | 'where' | 'facts' | 'action' | 'hint'> => {
    const s = sessions[id]!;
    return { provider: 'demo', background: false, title: s.title, subject: id, where: s.where, facts: [['Model', 'Opus 5.5'], ['Repository', s.repo ?? '']],
      action: s.workspaceId ? { kind: 'open-workspace', workspaceId: s.workspaceId } : null,
      hint: s.workspaceId ? null : `This is a chat, so Edgeboard can’t open it directly. In the Copilot app, find “${s.title}”.` };
  };
  const attention: Attention[] = [
    { ...base('d1'), key: 'demo:d1:q', kind: 'question', label: 'Question', since: t(7),
      text: 'Two posting routines touch the same bin content. Should replenishment run before or after the pick lines are registered?',
      choices: ['Before registering pick lines (recommended)', 'After registering pick lines', 'Ask me per location'] },
    { ...base('d2'), key: 'demo:d2:plan', kind: 'plan', label: 'Plan to review', since: t(22), choices: [],
      text: '- Add an export codeunit with a stream writer\n- Map 14 fields from the payroll journal\n- Cover it with 6 tests, no UI changes' },
    { ...base('d3'), key: 'demo:d3:fail', kind: 'failure', label: 'Failed', since: t(48), choices: [],
      text: 'Execution failed: the model response ended before it finished. Retry the session to continue.' },
  ];
  const project = (id: string, title: string, members: string[], today: number, activeMin: number): CopilotProject => {
    const st = members.map((m) => sessions[m]!.status);
    return { id, title, members, today, lastActive: t(activeMin), workspaceId: null,
      working: st.filter((s) => s === 'working').length, needs: st.filter((s) => s === 'needs').length, failed: st.filter((s) => s === 'failed').length };
  };
  const slice: CopilotSlice = {
    sessions, working: ['d4', 'd5'], finished: [{ id: 'd6', at: t(18) }, { id: 'd7', at: t(41) }],
    automations: { running: [{ id: 'a1', title: 'PR watch Contoso.Warehouse#412', since: t(1) }],
      next: { title: 'Nightly test run', at: new Date(now + 26 * 60_000).toISOString() }, runsToday: 58, failedToday: 0, enabled: 7 },
    projects: [
      project('p1', 'Warehouse app', ['d1', 'd8', 'd9'], 6, 7),
      project('p2', 'Payroll export', ['d2'], 2, 22),
      project('p3', 'Edgeboard demo', ['d5'], 3, 2),
      project('p4', 'Test toolkit', ['d10'], 0, 60 * 26),
      project('p5', 'Legacy import', ['d11'], 0, 60 * 24 * 12),
    ],
    outside: project('outside', 'Sessions outside Projects', ['d4', 'd3', 'd6', 'd7'], 5, 1),
    pullRequests: { merged7d: 11, open: [
      { id: 'pr:1', number: 412, repo: 'contoso/Contoso.Warehouse', url: 'https://github.com/contoso/Contoso.Warehouse/pull/412', title: 'Replenish bins before registering pick lines', updatedAt: t(9), sessionId: 'd1' },
      { id: 'pr:2', number: 87, repo: 'contoso/Contoso.Sales', url: 'https://github.com/contoso/Contoso.Sales/pull/87', title: 'Round credit memo lines the same way as the original invoice', updatedAt: t(31), sessionId: 'd4' },
      { id: 'pr:3', number: 405, repo: 'contoso/Contoso.Warehouse', url: 'https://github.com/contoso/Contoso.Warehouse/pull/405', title: 'Put-away worksheet: filter by zone', updatedAt: t(95), sessionId: 'd8' },
      { id: 'pr:4', number: 23, repo: 'contoso/Contoso.Translations', url: 'https://github.com/contoso/Contoso.Translations/pull/23', title: 'Danish captions for the warehouse pages', updatedAt: t(60 * 24 * 4), sessionId: 'd6' },
    ] },
  };
  return { attention, slices: { copilot: slice } };
}

export function createDemoProvider(now: () => number = Date.now, everyMs = 20_000): Provider {
  return {
    id: 'demo',
    label: 'Demo',
    start(sink) {
      const publish = () => sink.publish(demoContribution(now()));
      publish();
      const timer = setInterval(publish, everyMs);
      return () => clearInterval(timer);
    },
  };
}
