// Synthetic demo data for design work and screenshots. Every name here is invented; none of it is real session data.
window.EDGEBOARD_DEMO = (now) => {
  const t = (min) => new Date(now - min * 60000).toISOString();
  const later = (min) => new Date(now + min * 60000).toISOString();
  const s = (id, title, where, extra = {}) => ({ id, title, where, workspace_id: extra.ws === false ? null : 'demo-ws-' + id, repo: 'Contoso.Warehouse', branch: 'demo/' + id, model: 'claude-opus-5.5', is_project: false, ...extra });
  const kid = (id, title, status, min, where) => ({ ...s(id, title, where), status, updated_at: t(min) });
  return {
    generated_at: t(0),
    needs: [
      { ...s('d1', 'Bin replenishment on pick lines', 'Warehouse app'), kind: 'question', since: t(7),
        text: 'Two posting routines touch the same bin content. Should replenishment run before or after the pick lines are registered?',
        choices: ['Before registering pick lines (recommended)', 'After registering pick lines', 'Ask me per location'] },
      { ...s('d2', 'Payroll export to CSV', 'Payroll export'), kind: 'plan', since: t(22),
        text: '- Add an export codeunit with a stream writer\n- Map 14 fields from the payroll journal\n- Cover it with 6 tests, no UI changes', choices: [] },
      { ...s('d3', 'Upgrade codeunit for item tracking', 'Sessions outside Projects', { ws: false }), kind: 'failed', since: t(48),
        text: 'Execution failed: the model response ended before it finished. Retry the session to continue.', choices: [] },
    ],
    working: [
      { ...s('d4', 'Fix rounding in sales return credit memos', 'Contoso.Sales'), since: t(34), doing: 'Running tests: Sales return rounding (12 of 31)',
        steps: [{ ts: t(1), text: 'Running tests: Sales return rounding (12 of 31)' }, { ts: t(4), text: 'Editing SalesReturnRounding.Codeunit.al' }, { ts: t(9), text: 'Reading the posting routine' }] },
      { ...s('d5', 'Demo dashboard layout pass', 'Edgeboard demo', { model: 'claude-sonnet-5.5' }), since: t(11), doing: 'Thinking', steps: [{ ts: t(2), text: 'Reading styles.css' }] },
    ],
    finished: [
      { ...s('d6', 'Translate captions to Danish'), since: t(18) },
      { ...s('d7', 'Review deadline check'), since: t(41) },
    ],
    automations: { running: [{ id: 'a1', title: 'PR watch Contoso.Warehouse#412', since: t(1) }], next: { title: 'Nightly test run', at: later(26) }, runs_today: 58, failed_today: 0, enabled: 7 },
    projects: [
      { id: 'p1', title: 'Warehouse app', working: 0, needs: 1, failed: 0, today: 6, last_active: t(7), workspace_id: null,
        children: [kid('d1', 'Bin replenishment on pick lines', 'needs', 7, 'Warehouse app'), kid('d8', 'Put-away worksheet filters', 'idle', 95, 'Warehouse app'), kid('d9', 'Directed pick for kits', 'idle', 300, 'Warehouse app')] },
      { id: 'p2', title: 'Payroll export', working: 0, needs: 1, failed: 0, today: 2, last_active: t(22), workspace_id: null,
        children: [kid('d2', 'Payroll export to CSV', 'needs', 22, 'Payroll export')] },
      { id: 'p3', title: 'Edgeboard demo', working: 1, needs: 0, failed: 0, today: 3, last_active: t(2), workspace_id: null,
        children: [kid('d5', 'Demo dashboard layout pass', 'working', 2, 'Edgeboard demo')] },
      { id: 'p4', title: 'Test toolkit', working: 0, needs: 0, failed: 0, today: 0, last_active: t(60 * 26), workspace_id: null,
        children: [kid('d10', 'Shared test library for posting', 'idle', 60 * 26, 'Test toolkit')] },
    ],
    other: { id: 'other', title: 'Sessions outside Projects', working: 1, needs: 0, failed: 1, today: 5, last_active: t(1), workspace_id: null,
      children: [kid('d4', 'Fix rounding in sales return credit memos', 'working', 1, null), kid('d3', 'Upgrade codeunit for item tracking', 'failed', 48, null), kid('d6', 'Translate captions to Danish', 'idle', 18, null)] },
    prs: {
      open: [
        { id: 'pr:1', number: 412, repo: 'contoso/Contoso.Warehouse', url: 'https://github.com/contoso/Contoso.Warehouse/pull/412', title: 'Replenish bins before registering pick lines', session: 'Bin replenishment on pick lines', where: 'Warehouse app', updated_at: t(9), workspace_id: 'demo-ws-d1', session_status: 'needs' },
        { id: 'pr:2', number: 87, repo: 'contoso/Contoso.Sales', url: 'https://github.com/contoso/Contoso.Sales/pull/87', title: 'Round credit memo lines the same way as the original invoice', session: 'Fix rounding in sales return credit memos', where: null, updated_at: t(31), workspace_id: 'demo-ws-d4', session_status: 'working' },
        { id: 'pr:3', number: 405, repo: 'contoso/Contoso.Warehouse', url: 'https://github.com/contoso/Contoso.Warehouse/pull/405', title: 'Put-away worksheet: filter by zone', session: 'Put-away worksheet filters', where: 'Warehouse app', updated_at: t(95), workspace_id: 'demo-ws-d8', session_status: 'idle' },
        { id: 'pr:4', number: 23, repo: 'contoso/Contoso.Translations', url: 'https://github.com/contoso/Contoso.Translations/pull/23', title: 'Danish captions for the warehouse pages', session: 'Translate captions to Danish', where: null, updated_at: t(18), workspace_id: 'demo-ws-d6', session_status: 'idle' },
      ],
      merged_7d: 11,
    },
  };
};
