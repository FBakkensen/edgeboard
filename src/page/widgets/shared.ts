// Pieces several Widgets share: status words, the calm state, Action labels, and the Copilot Session sheet.
import type { Action, Board } from '../../model/board';
import type { CopilotSession, CopilotSlice, SessionStatus } from '../../providers/copilot/slice';
import { h, type Kid } from '../dom';
import { bullets, hm, modelName, words } from '../format';
import type { SheetView, Ui } from '../widget';

export const STATUS_WORD: Record<SessionStatus, string> = { working: 'Working', needs: 'Needs you', failed: 'Failed', idle: 'Idle' };

export const statusWord = (status: SessionStatus, text: string = STATUS_WORD[status]) => h('span', { class: `st st-${status}` }, text);

export function calm(title: string, sub?: string, opts: { check?: boolean; warn?: boolean } = {}): HTMLElement {
  const kids: Kid[] = [];
  if (opts.check) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 64 64');
    svg.setAttribute('aria-hidden', 'true');
    const circle = document.createElementNS(svg.namespaceURI, 'circle');
    for (const [k, v] of [['cx', '32'], ['cy', '32'], ['r', '29'], ['fill', 'none'], ['stroke', '#24344f'], ['stroke-width', '3']]) circle.setAttribute(k!, v!);
    const tick = document.createElementNS(svg.namespaceURI, 'path');
    for (const [k, v] of [['d', 'M19 33l9 9 17-19'], ['fill', 'none'], ['stroke', '#74dda8'], ['stroke-width', '4'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']]) tick.setAttribute(k!, v!);
    svg.append(circle, tick);
    kids.push(svg);
  }
  return h('div', { class: `calm${opts.warn ? ' is-warn' : ''}` }, kids, h('b', null, title), sub && h('span', null, sub));
}

export function actionLabels(action: Action): { label: string; done: string } {
  return action.kind === 'open-workspace'
    ? { label: 'Open in Copilot app', done: 'Opened in Copilot app' }
    : { label: 'Open on GitHub', done: 'Opened in your browser' };
}

export const hint = (text: string) => h('p', { class: 'hint' }, text);

export const copilot = (board: Board): CopilotSlice | null => board.slices.copilot ?? null;

/** The detail sheet for one Copilot Session, from wherever it was tapped. */
export function sessionSheet(id: string, board: Board, ui: Ui): SheetView | null {
  const s: CopilotSession | undefined = copilot(board)?.sessions[id];
  if (!s) return null;
  const w = words(ui.now);
  const need = board.attention.find((a) => a.subject === id);
  const body: Node[] = [];
  if (need) {
    body.push(h('p', { class: 'lead' }, need.kind === 'failure' ? 'What went wrong' : need.label), h('p', { class: 'prose' }, bullets(need.text)));
    if (need.choices.length) body.push(h('ul', { class: 'choices' }, need.choices.map((c) => h('li', null, c))));
    if (need.kind !== 'failure') body.push(h('p', { class: 'note' }, 'Answer it in the Copilot app. Edgeboard only shows it.'));
  } else if (s.status === 'working') {
    const steps = s.steps.length ? s.steps : s.since ? [{ at: s.since, text: s.doing ?? 'Working' }] : [];
    body.push(h('p', { class: 'lead' }, 'Doing now'), h('ul', { class: 'steps' }, steps.map((st) => h('li', null, h('time', null, hm(st.at)), h('span', null, st.text)))));
  } else {
    body.push(h('p', { class: 'lead' }, 'Last active'), h('p', { class: 'prose' }, s.updatedAt ? `${w.ago(s.updatedAt)}, at ${hm(s.updatedAt)}` : 'Not recently'));
  }
  const when: [string, string] = need ? [need.kind === 'failure' ? 'Failed' : 'Waiting', w.since(need.since)]
    : s.status === 'working' && s.since ? ['Running', w.since(s.since)] : ['Updated', w.ago(s.updatedAt)];
  const action: Action | null = s.workspaceId ? { kind: 'open-workspace', workspaceId: s.workspaceId } : null;
  return {
    tag: need ? need.label : STATUS_WORD[s.status],
    tone: need ? (need.kind === 'failure' ? 'red' : 'amber') : s.status === 'working' ? 'cyan' : null,
    title: s.title, crumb: s.where, body,
    facts: [['Status', STATUS_WORD[s.status]], when, ['Model', modelName(s.model) ?? ''], ['Repository', s.repo ?? ''], ['Branch', s.branch ?? '']],
    actions: [action ? ui.actionButton(action, actionLabels(action).label, { done: actionLabels(action).done })
      : hint(`This is a chat, so Edgeboard can’t open it directly. In the Copilot app, find “${s.title}”${s.where ? ` under “${s.where}”` : ''}.`)],
  };
}
