// The board shell: lays out the registered Widgets as columns, fits their lists to whole items, keeps the rail
// (clock and Provider status) current, and runs the detail-sheet stack. Widgets never touch layout or the sheet.
import type { Action, Board, ProviderStatus } from '../model/board';
import { h, type Kid } from './dom';
import { fitHeight, hiddenBelow } from './fit';
import { dur, words } from './format';
import type { SheetView, Ui, Widget } from './widget';

export interface BoardPageOptions {
  widgets: Widget[];
  demo: boolean;
  perform: (action: Action) => void;
  now?: () => number;
  /** No Board for this long means the reader itself has stopped. */
  hostStaleMs?: number;
  sheetIdleMs?: number;
}

const OVERFLOW_ROW = 48;
const RAIL_WIDTH = '232px';

export function createBoardPage(opts: BoardPageOptions) {
  const now = opts.now ?? Date.now;
  const hostStale = opts.hostStaleMs ?? 45_000;
  const $ = (id: string) => document.getElementById(id)!;
  const boardEl = $('board'), rail = boardEl.querySelector('.rail')!, sheet = $('sheet'), scrim = $('scrim');
  const seen = new Set<string>();
  let board: Board | null = null, receivedAt = 0, firstRender = true;
  let stack: { widget: string; id: string; last?: SheetView }[] = [];
  let sheetTimer: ReturnType<typeof setTimeout> | undefined;

  boardEl.style.gridTemplateColumns = [...opts.widgets.map((w) => w.width), RAIL_WIDTH].join(' ');
  const columns = new Map(opts.widgets.map((w) => {
    const count = h('span', { class: 'count' }, '0');
    const notice = h('p', { class: 'notice', hidden: true });
    const list = h('div', { class: 'list' });
    const more = h('p', { class: 'more-row', hidden: true });
    const blocks = h('div', { class: 'blocks' });
    const foot = h('p', { class: 'foot', hidden: true });
    const section = h('section', { class: 'col', 'data-widget': w.id, 'aria-label': w.title },
      h('header', { class: 'col-head' }, h('h2', null, w.title), count, h('p', { class: 'col-desc' }, w.description)),
      notice, list, more, blocks, foot);
    list.addEventListener('scroll', () => overflow(list, more), { passive: true });
    boardEl.insertBefore(section, rail);
    return [w.id, { section, count, notice, list, more, blocks, foot }] as const;
  }));

  function providers(): ProviderStatus[] {
    const list = board?.providers ?? [];
    if (!board || opts.demo || now() - receivedAt <= hostStale) return list;
    return list.map((p) => (p.state === 'live' ? { ...p, state: 'stale' as const } : p));
  }

  function ui(): Ui {
    return {
      now: now(), demo: opts.demo, providers: providers(),
      open: (widget, id, push) => openSheet(widget, id, push),
      isNew: (key) => { const fresh = !firstRender && !seen.has(key); seen.add(key); return fresh; },
      actionButton: (action, label, o = {}) => {
        const b = h('button', { class: `btn${o.primary === false ? '' : ' btn-primary'}`, 'data-test': 'action' }, label);
        b.addEventListener('click', () => {
          if (!opts.demo) opts.perform(action);
          b.textContent = opts.demo ? 'Demo data: nothing to open' : 'Opening on your main screen…';
          setTimeout(() => { b.textContent = opts.demo ? label : o.done ?? 'Opened'; b.classList.add('is-done'); }, 1400);
        });
        return b;
      },
    };
  }

  function overflow(list: HTMLElement, more: HTMLElement): void {
    if (!list.classList.contains('is-fitted')) { more.hidden = true; return; }
    const kids = [...list.children] as HTMLElement[];
    const below = kids.filter((c) => c.offsetTop + c.offsetHeight > list.scrollTop + list.clientHeight + 4);
    const n = hiddenBelow(kids.map((c) => c.offsetTop + c.offsetHeight), list.scrollTop, list.clientHeight);
    const failed = below.filter((c) => c.classList.contains('is-failed')).length;
    more.hidden = false;
    more.textContent = n ? `↓  ${n} more below${failed ? ` (${failed} failed)` : ''}, swipe up` : '↑  End of list, swipe down';
    more.classList.toggle('is-bad', failed > 0);
  }

  function fit(list: HTMLElement, more: HTMLElement): void {
    list.style.flex = ''; list.style.height = ''; list.classList.remove('is-fitted');
    const kids = [...list.children] as HTMLElement[];
    const height = fitHeight(kids.map((c) => c.offsetTop + c.offsetHeight), list.clientHeight, OVERFLOW_ROW);
    if (height != null) { list.style.flex = '0 0 auto'; list.style.height = `${height}px`; list.classList.add('is-fitted'); }
    overflow(list, more);
  }

  function renderColumns(): void {
    if (!board) return;
    const u = ui();
    for (const w of opts.widgets) {
      const c = columns.get(w.id)!;
      const col = w.column(board, u);
      c.count.textContent = String(col.count);
      c.count.className = 'count' + (col.count && col.tone ? ` is-${col.tone}` : '');
      c.section.classList.toggle('is-hot', !!col.hot);
      c.notice.hidden = !col.notice; c.notice.textContent = col.notice ?? '';
      c.blocks.replaceChildren(...(col.blocks ?? []));
      c.foot.hidden = !col.footer; c.foot.textContent = col.footer ?? '';
      const top = c.list.scrollTop;
      c.list.replaceChildren(...(col.items.length ? col.items : col.empty ? [col.empty] : []));
      fit(c.list, c.more);
      c.list.scrollTop = top;
      overflow(c.list, c.more);
    }
    firstRender = false;
  }

  function renderRail(): void {
    const d = new Date(now());
    $('time').textContent = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    $('day').textContent = d.toLocaleDateString('en-GB', { weekday: 'long' });
    $('date').textContent = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    $('demo').hidden = !opts.demo;
    const w = words(now());
    const lines = board ? providers().map((p) => {
      const text = opts.demo ? 'not live'
        : p.state === 'live' ? w.ago(p.at)
          : p.state === 'starting' ? 'connecting…'
            : p.state === 'failed' ? 'can’t read'
              : `no update for ${dur((now() - Date.parse(p.at ?? board!.at)) / 1000)}`;
      const cls = opts.demo || p.state === 'starting' ? ' is-wait' : p.state === 'live' ? '' : ' is-bad';
      return h('p', { class: `health${cls}`, 'data-provider': p.id }, h('i'), h('span', null, `${p.label}  ·  ${text}`));
    }) : [h('p', { class: 'health is-wait' }, h('i'), h('span', null, 'Starting…'))];
    $('sources').replaceChildren(...lines);
  }

  // ---- detail sheet
  function openSheet(widget: string, id: string, push = false): void {
    if (!push) stack = [];
    stack.push({ widget, id });
    scrim.hidden = false; sheet.hidden = false;
    renderSheet(true);
    armIdle();
  }
  function closeSheet(): void {
    stack = []; scrim.hidden = true; sheet.hidden = true; sheet.replaceChildren(); clearTimeout(sheetTimer);
  }
  function back(): void { stack.pop(); if (stack.length) renderSheet(true); else closeSheet(); }
  function armIdle(): void { clearTimeout(sheetTimer); sheetTimer = setTimeout(closeSheet, opts.sheetIdleMs ?? 180_000); }
  scrim.addEventListener('click', closeSheet);
  document.addEventListener('pointerdown', () => { if (stack.length) armIdle(); }, true);

  function renderSheet(reset: boolean): void {
    const top = stack[stack.length - 1];
    if (!top || !board) return;
    const widget = opts.widgets.find((w) => w.id === top.widget);
    const fresh = widget?.detail(top.id, board, ui()) ?? null;
    if (fresh) top.last = fresh;
    const view = fresh ?? top.last;
    if (!view) { closeSheet(); return; }
    const prevBody = sheet.querySelector('.sheet-body');
    const scroll = reset || !prevBody ? 0 : prevBody.scrollTop;
    const body = h('div', { class: 'sheet-body' },
      !fresh && h('p', { class: 'resolved' }, 'This is no longer on the board. It may have been answered, finished or archived.'),
      ...(view.body as Kid[]));
    const facts = h('dl', { class: 'facts' }, view.facts.filter(([, v]) => v).map(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
    sheet.replaceChildren(
      h('header', { class: 'sheet-head' },
        h('span', { class: `tag${view.tone ? ` is-${view.tone}` : ''}` }, view.tag),
        h('div', { class: 'head-btns' },
          stack.length > 1 && h('button', { class: 'icon-btn', 'aria-label': 'Back', 'data-test': 'back', onclick: back }, '‹'),
          h('button', { class: 'icon-btn', 'aria-label': 'Close', 'data-test': 'close', onclick: closeSheet }, '✕')),
        h('h3', null, view.title),
        view.crumb && h('p', { class: 'crumb' }, view.crumb)),
      body,
      h('div', { class: 'sheet-side' }, facts, h('div', { class: 'actions' }, ...view.actions,
        h('button', { class: 'btn', onclick: closeSheet }, 'Close'))));
    body.scrollTop = scroll;
  }

  return {
    /** Takes a new Board from the host. */
    show(next: Board): void {
      board = next; receivedAt = now();
      renderColumns(); renderRail();
      if (stack.length) renderSheet(false);
    },
    /** Re-renders relative times and staleness; call every few seconds. */
    tick(): void { renderColumns(); renderRail(); if (stack.length) renderSheet(false); },
    /** Updates the clock only; call every second. */
    clock(): void { renderRail(); },
    close: closeSheet,
  };
}
