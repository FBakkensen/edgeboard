// Needs you: every Provider's Attention items in one column. Reads only the shared core of the Board.
import { h, row } from '../dom';
import { bullets, words } from '../format';
import type { Widget } from '../widget';
import { actionLabels, calm, hint } from './shared';

export const needsYou: Widget = {
  id: 'needs-you',
  title: 'Needs you',
  description: 'Questions, plans to review and failures',
  width: '600px',

  column(board, ui) {
    const w = words(ui.now);
    const items = board.attention;
    const broken = ui.providers.filter((p) => p.state === 'failed' || p.state === 'stale').map((p) => p.label);
    const starting = ui.providers.some((p) => p.state === 'starting');
    const showSource = board.providers.length > 1;
    const labelOf = (id: string) => board.providers.find((p) => p.id === id)?.label ?? id;
    return {
      count: items.length, tone: 'amber', hot: items.length > 0,
      notice: items.length && broken.length ? `Can’t check ${broken.join(', ')} right now; this may be incomplete.` : null,
      empty: broken.length ? calm('Can’t check right now', `Edgeboard can’t read ${broken.join(', ')}, so this may be out of date.`, { warn: true })
        : starting ? calm('Reading…', undefined, { warn: true })
          : calm('Nothing needs you', 'Questions, plans to review and failures show up here.', { check: true }),
      items: items.map((a) => {
        const failed = a.kind === 'failure';
        return row(`need${failed ? ' is-failed' : ''}${ui.isNew(a.key) ? ' is-new' : ''}`, () => ui.open('needs-you', a.key),
          h('span', { class: 'tag' }, h('span', null, a.label), h('span', null, failed ? w.ago(a.since) : `waiting ${w.since(a.since)}`)),
          h('span', { class: 'name' }, a.title),
          (a.where || showSource) && h('span', { class: 'meta' }, [a.where, showSource ? labelOf(a.provider) : null].filter(Boolean).join('  ·  ')),
          h('p', { class: 'text' }, bullets(a.text)));
      }),
    };
  },

  detail(key, board, ui) {
    const a = board.attention.find((x) => x.key === key);
    if (!a) return null;
    const w = words(ui.now);
    const failed = a.kind === 'failure';
    const body: Node[] = [h('p', { class: 'lead' }, failed ? 'What went wrong' : a.label), h('p', { class: 'prose' }, bullets(a.text))];
    if (a.choices.length) body.push(h('ul', { class: 'choices' }, a.choices.map((c) => h('li', null, c))));
    if (!failed) body.push(h('p', { class: 'note' }, 'Answer it where it was asked. Edgeboard only shows it.'));
    const source = board.providers.find((p) => p.id === a.provider)?.label ?? a.provider;
    return {
      tag: a.label, tone: failed ? 'red' : 'amber', title: a.title, crumb: a.where, body,
      facts: [[failed ? 'Failed' : 'Waiting', failed ? w.ago(a.since) : w.since(a.since)], ...a.facts, ['Source', source]],
      actions: [a.action ? ui.actionButton(a.action, actionLabels(a.action).label, { done: actionLabels(a.action).done }) : hint(a.hint ?? 'Open it where it came from.')],
    };
  },
};
