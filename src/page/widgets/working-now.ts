// Working now: running Copilot Sessions, then the automations block and Finished Sessions (Copilot Slice).
import { h, row } from '../dom';
import { modelName, plural, words } from '../format';
import type { Widget } from '../widget';
import { calm, copilot, sessionSheet } from './shared';

export const workingNow: Widget = {
  id: 'working-now',
  title: 'Working now',
  description: 'Sessions running right now',
  width: '640px',

  column(board, ui) {
    const c = copilot(board);
    const w = words(ui.now);
    if (!c) return { count: 0, items: [], empty: calm('No sessions running') };
    const items = c.working.map((id) => c.sessions[id]).filter((s) => !!s).map((s) =>
      row('row work', () => ui.open('working-now', s.id),
        h('span', { class: 'work-main' },
          h('span', { class: 'line' }, h('i', { class: 'live', 'aria-hidden': 'true' }), h('span', { class: 'name' }, s.title)),
          h('span', { class: 'doing' }, h('em', null, 'Now'), s.doing ?? 'Working'),
          h('span', { class: 'meta' }, [s.where, modelName(s.model)].filter(Boolean).join('  ·  '))),
        h('span', { class: 'work-time' }, h('small', null, 'Running'), h('b', null, w.since(s.since)))));

    const blocks: HTMLElement[] = [];
    const a = c.automations;
    if (a.enabled || a.runsToday || a.running.length) {
      const dl = h('dl', null,
        a.running.slice(0, 2).map((r) => h('div', { class: 'kv' }, h('dt', null, 'Now'), h('dd', null, r.title), h('span', { class: 'when' }, h('small', null, 'running'), w.since(r.since)))),
        a.next && h('div', { class: 'kv' }, h('dt', null, 'Next'), h('dd', null, a.next.title), h('span', { class: 'when' }, w.until(a.next.at))));
      blocks.push(h('div', { class: 'block' }, h('p', { class: 'subhead' }, 'Automations',
        h('span', { class: a.failedToday ? 'bad' : null }, `${plural(a.runsToday, 'run', 'runs')} today, ${a.failedToday ? `${a.failedToday} failed` : 'none failed'}`)), dl));
    }
    const done = c.finished.slice(0, 2).filter((f) => c.sessions[f.id]);
    if (done.length) {
      blocks.push(h('div', { class: 'block' }, h('p', { class: 'subhead' }, 'Finished in the last hour'),
        done.map((f) => row('mini', () => ui.open('working-now', f.id), h('span', null, c.sessions[f.id]!.title), h('span', null, w.ago(f.at))))));
    }
    return {
      count: c.working.length + a.running.length, tone: 'cyan', items, blocks,
      empty: calm('No sessions running', 'Sessions you start in the Copilot app appear here.'),
    };
  },

  detail: (id, board, ui) => sessionSheet(id, board, ui),
};
