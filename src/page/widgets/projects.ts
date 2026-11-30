// Projects: each Copilot Project with what its Sessions are doing; Quiet Projects fold into one row (Copilot Slice).
import type { Board } from '../../model/board';
import type { CopilotProject } from '../../providers/copilot/slice';
import { h, row } from '../dom';
import { plural, words } from '../format';
import type { SheetView, Ui, Widget } from '../widget';
import { STATUS_WORD, calm, copilot, sessionSheet, statusWord } from './shared';

const QUIET_MS = 7 * 24 * 3_600_000;
const isQuiet = (p: CopilotProject, ui: Ui) => !p.working && !p.needs && !p.failed && words(ui.now).olderThan(p.lastActive, QUIET_MS);

function statusWords(p: CopilotProject): HTMLElement[] {
  const out: HTMLElement[] = [];
  if (p.needs) out.push(statusWord('needs', `${p.needs} need${p.needs === 1 ? 's' : ''} you`));
  if (p.failed) out.push(statusWord('failed', `${p.failed} failed`));
  if (p.working) out.push(statusWord('working', `${p.working} working`));
  return out.length ? out : [statusWord('idle', 'Quiet')];
}

function projectRow(p: CopilotProject, ui: Ui, id: string, opts: { outside?: boolean; push?: boolean } = {}): HTMLElement {
  const w = words(ui.now);
  return row(`row project${opts.outside ? ' is-outside' : ''}`, () => ui.open('projects', id, opts.push),
    h('span', { class: 'line' }, h('span', { class: 'name' }, p.title), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')),
    h('span', { class: 'meta' }, statusWords(p), p.today ? `${plural(p.today, 'session', 'sessions')} today  ·  ` : '', p.lastActive ? `active ${w.ago(p.lastActive)}` : ''));
}

function projectSheet(p: CopilotProject, board: Board, ui: Ui, outside: boolean): SheetView {
  const c = copilot(board)!;
  const w = words(ui.now);
  const kids = p.members.map((id) => c.sessions[id]).filter((s) => !!s).map((s) =>
    row('row', () => ui.open('projects', `session:${s.id}`, true),
      h('span', { class: 'line' }, h('span', { class: 'name' }, s.title), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')),
      h('span', { class: 'meta' }, statusWord(s.status, STATUS_WORD[s.status]), `updated ${w.ago(s.updatedAt)}`)));
  const crumb = [p.needs && `${p.needs} need${p.needs === 1 ? 's' : ''} you`, p.failed && `${p.failed} failed`, p.working && `${p.working} working`].filter(Boolean).join('  ·  ');
  return {
    tag: outside ? 'Sessions' : 'Project', title: p.title, crumb: crumb || 'Nothing running',
    body: [h('p', { class: 'lead' }, outside ? 'Active in the last 24 hours' : 'Sessions in the last 7 days'),
      kids.length ? h('div', { class: 'kids' }, kids) : h('p', { class: 'prose' }, 'No recent sessions.')],
    facts: [['Today', plural(p.today, 'session', 'sessions')], ['Active', w.ago(p.lastActive)]],
    actions: outside ? [] : [p.workspaceId
      ? ui.actionButton({ kind: 'open-workspace', workspaceId: p.workspaceId }, 'Open in Copilot app', { done: 'Opened in Copilot app' })
      : h('p', { class: 'hint' }, 'Projects are chats, so Edgeboard can’t open them directly. Open ', h('b', null, p.title), ' from Projects in the Copilot app, or tap a session on the left.')],
  };
}

export const projects: Widget = {
  id: 'projects',
  title: 'Projects',
  description: 'Your Projects and the sessions in them',
  width: '1fr',

  column(board, ui) {
    const c = copilot(board);
    if (!c) return { count: 0, items: [], empty: calm('No Projects yet') };
    const quiet = c.projects.filter((p) => isQuiet(p, ui));
    const items = c.projects.filter((p) => !isQuiet(p, ui)).map((p) => projectRow(p, ui, `project:${p.id}`));
    if (c.outside.members.length) items.push(projectRow(c.outside, ui, 'outside', { outside: true }));
    if (quiet.length) items.push(row('row project is-outside', () => ui.open('projects', 'quiet'),
      h('span', { class: 'line' }, h('span', { class: 'name' }, plural(quiet.length, 'quiet Project', 'quiet Projects')), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')),
      h('span', { class: 'meta' }, statusWord('idle', 'No activity for 7 days'), quiet.map((p) => p.title).join(', '))));
    return { count: c.projects.length, items, empty: calm('No Projects yet') };
  },

  detail(id, board, ui) {
    const c = copilot(board);
    if (!c) return null;
    if (id.startsWith('session:')) return sessionSheet(id.slice(8), board, ui);
    if (id === 'outside') return projectSheet(c.outside, board, ui, true);
    if (id === 'quiet') {
      const quiet = c.projects.filter((p) => isQuiet(p, ui));
      if (!quiet.length) return null;
      return { tag: 'Projects', title: plural(quiet.length, 'quiet Project', 'quiet Projects'), crumb: 'No activity for 7 days or more',
        body: [h('div', { class: 'kids' }, quiet.map((p) => projectRow(p, ui, `project:${p.id}`, { push: true })))], facts: [], actions: [] };
    }
    const p = c.projects.find((x) => `project:${x.id}` === id);
    return p ? projectSheet(p, board, ui, false) : null;
  },
};
