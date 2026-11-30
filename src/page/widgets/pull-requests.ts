// Pull requests: open pull requests from Copilot Sessions that are still open (Copilot Slice).
import { h, row } from '../dom';
import { plural, repoShort, words } from '../format';
import type { Widget } from '../widget';
import { STATUS_WORD, calm, copilot } from './shared';

const STALE_MS = 3 * 24 * 3_600_000;

export const pullRequests: Widget = {
  id: 'pull-requests',
  title: 'Pull requests',
  description: 'Open, from sessions you still have',
  width: '1fr',

  column(board, ui) {
    const c = copilot(board);
    const w = words(ui.now);
    if (!c) return { count: 0, items: [], empty: calm('No open pull requests') };
    const prs = c.pullRequests;
    return {
      count: prs.open.length,
      footer: `${plural(prs.merged7d, 'pull request', 'pull requests')} merged in the last 7 days`,
      empty: calm('No open pull requests'),
      items: prs.open.map((p) => row(`row pr${w.olderThan(p.updatedAt, STALE_MS) ? ' is-stale' : ''}`, () => ui.open('pull-requests', p.id),
        h('span', { class: 'line' }, h('span', { class: 'num' }, `#${p.number}`), h('span', { class: 'title' }, p.title)),
        h('span', { class: 'meta' }, `${repoShort(p.repo)}  ·  updated ${w.ago(p.updatedAt)}`))),
    };
  },

  detail(id, board, ui) {
    const c = copilot(board);
    const p = c?.pullRequests.open.find((x) => x.id === id);
    if (!c || !p) return null;
    const s = c.sessions[p.sessionId];
    const actions: HTMLElement[] = [];
    if (p.url) actions.push(ui.actionButton({ kind: 'open-url', url: p.url }, 'Open on GitHub', { done: 'Opened in your browser' }));
    if (s?.workspaceId) actions.push(ui.actionButton({ kind: 'open-workspace', workspaceId: s.workspaceId }, 'Open the session', { primary: false, done: 'Opened in Copilot app' }));
    return {
      tag: `Pull request #${p.number}`, title: p.title, crumb: p.repo,
      body: [h('p', { class: 'lead' }, 'Opened by'), h('p', { class: 'prose' }, [s?.title, s?.where].filter(Boolean).join('\n')),
        h('p', { class: 'note' }, 'Checks and reviews aren’t shown here yet; open it on GitHub for those.')],
      facts: [['Repository', repoShort(p.repo)], ['Updated', words(ui.now).ago(p.updatedAt)], ['Session', s ? STATUS_WORD[s.status] : '']],
      actions,
    };
  },
};
