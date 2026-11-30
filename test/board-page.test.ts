// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action, Board, ProviderStatus } from '../src/model/board';
import { demoContribution } from '../src/providers/demo';
import { createBoardPage } from '../src/page/shell';
import { widgets } from '../src/page/widgets';

const NOW = Date.parse('2026-06-15T12:00:00.000Z');
const html = readFileSync('src/page/index.html', 'utf8');
const live = (id = 'copilot', label = 'Copilot'): ProviderStatus => ({ id, label, state: 'live', at: new Date(NOW).toISOString(), error: null });

function boardWith(over: Partial<Board> = {}): Board {
  const c = demoContribution(NOW);
  return { at: new Date(NOW).toISOString(), providers: [live()], attention: c.attention, slices: c.slices!, ...over };
}

let clock: number;
let performed: Action[];
function page(demo = false) {
  return createBoardPage({ widgets, demo, perform: (a) => performed.push(a), now: () => clock });
}
const col = (id: string) => document.querySelector(`[data-widget=${id}]`) as HTMLElement;
const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const tap = (el: Element | null) => { if (!el) throw new Error('nothing to tap'); (el as HTMLElement).click(); };
const sheet = () => document.querySelector('[data-test=sheet]') as HTMLElement;

beforeEach(() => {
  document.documentElement.innerHTML = html.replace(/^[\s\S]*?<html[^>]*>/, '').replace(/<\/html>\s*$/, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<link[^>]*>/g, '');
  clock = NOW;
  performed = [];
});

describe('Board page', () => {
  it('lays out the registered Widgets in order, each with a heading, count and description', () => {
    page().show(boardWith());
    const heads = [...document.querySelectorAll('.col-head')].map((h) => [text(h.querySelector('h2')), text(h.querySelector('.count')), text(h.querySelector('.col-desc'))]);
    expect(heads).toEqual([
      ['Needs you', '3', 'Questions, plans to review and failures'],
      ['Working now', '3', 'Sessions running right now'],
      ['Projects', '5', 'Your Projects and the sessions in them'],
      ['Pull requests', '4', 'Open, from sessions you still have'],
    ]);
    expect(col('needs-you').classList.contains('is-hot')).toBe(true);
    expect(text(document.querySelector('[data-provider=copilot]'))).toBe('Copilot · just now');
  });

  it('says plainly when nothing needs you, and warns instead when a Provider can’t be read', () => {
    const p = page();
    p.show(boardWith({ attention: [] }));
    expect(text(col('needs-you').querySelector('.calm'))).toContain('Nothing needs you');
    expect(col('needs-you').classList.contains('is-hot')).toBe(false);
    p.show(boardWith({ attention: [], providers: [{ ...live(), state: 'failed', error: 'locked' }] }));
    expect(text(col('needs-you').querySelector('.calm'))).toContain('Can’t check right now');
    expect(text(document.querySelector('[data-provider=copilot]'))).toBe('Copilot · can’t read');
    p.show(boardWith({ providers: [{ ...live(), state: 'stale' }] }));
    expect(text(col('needs-you').querySelector('.notice'))).toBe('Can’t check Copilot right now; this may be incomplete.');
  });

  it('turns every Provider stale when no Board has arrived for a while', () => {
    const p = page();
    p.show(boardWith());
    clock += 120_000;
    p.tick();
    expect(text(document.querySelector('[data-provider=copilot]'))).toBe('Copilot · no update for 2 min');
  });

  it('opens a question with its choices and performs its Action from the sheet', () => {
    page().show(boardWith());
    tap(col('needs-you').querySelector('[data-test=row]'));
    expect(sheet().hidden).toBe(false);
    expect(text(sheet().querySelector('h3'))).toBe('Bin replenishment on pick lines');
    expect([...sheet().querySelectorAll('.choices li')].map(text)).toEqual(['Before registering pick lines (recommended)', 'After registering pick lines', 'Ask me per location']);
    tap(sheet().querySelector('[data-test=action]'));
    expect(performed).toEqual([{ kind: 'open-workspace', workspaceId: '00000000-0000-4000-8000-000000000001' }]);
  });

  it('shows a hint instead of an Action for a chat it can’t open', () => {
    page().show(boardWith());
    tap(col('needs-you').querySelectorAll('[data-test=row]')[2]!);
    expect(text(sheet().querySelector('.tag'))).toBe('Failed');
    expect(sheet().querySelector('[data-test=action]')).toBeNull();
    expect(text(sheet().querySelector('.hint'))).toContain('can’t open it directly');
  });

  it('drills from a Project into a Session and back, then closes', () => {
    page().show(boardWith());
    tap(col('projects').querySelector('[data-test=row]'));
    expect(text(sheet().querySelector('h3'))).toBe('Warehouse app');
    tap(sheet().querySelector('[data-test=row]'));
    expect(text(sheet().querySelector('h3'))).toBe('Bin replenishment on pick lines');
    tap(sheet().querySelector('[data-test=back]'));
    expect(text(sheet().querySelector('h3'))).toBe('Warehouse app');
    expect(sheet().querySelector('[data-test=back]')).toBeNull();
    tap(sheet().querySelector('[data-test=close]'));
    expect(sheet().hidden).toBe(true);
  });

  it('folds Quiet Projects into one row that lists them', () => {
    page().show(boardWith());
    const rows = [...col('projects').querySelectorAll('[data-test=row]')].map((r) => text(r.querySelector('.name')));
    expect(rows).toEqual(['Warehouse app', 'Payroll export', 'Edgeboard demo', 'Test toolkit', 'Sessions outside Projects', '1 quiet Project']);
    tap(col('projects').querySelectorAll('[data-test=row]')[5]!);
    expect(text(sheet().querySelector('.kids'))).toContain('Legacy import');
  });

  it('keeps an open sheet, marked as gone, when its item leaves the Board', () => {
    const p = page();
    p.show(boardWith());
    tap(col('needs-you').querySelector('[data-test=row]'));
    p.show(boardWith({ attention: [] }));
    expect(sheet().hidden).toBe(false);
    expect(text(sheet().querySelector('.resolved'))).toContain('no longer on the board');
  });

  it('shows the automations and finished blocks under Working now, and the merged count under Pull requests', () => {
    page().show(boardWith());
    expect(text(col('working-now').querySelector('.blocks'))).toContain('58 runs today, none failed');
    expect(text(col('working-now').querySelector('.blocks'))).toContain('Finished in the last hour');
    expect(text(col('pull-requests').querySelector('.foot'))).toBe('11 pull requests merged in the last 7 days');
    expect(col('pull-requests').querySelectorAll('.pr.is-stale')).toHaveLength(1);
  });

  it('performs nothing in demo mode', () => {
    vi.useFakeTimers();
    page(true).show(boardWith());
    tap(col('needs-you').querySelector('[data-test=row]'));
    tap(sheet().querySelector('[data-test=action]'));
    expect(performed).toEqual([]);
    expect(text(sheet().querySelector('[data-test=action]'))).toBe('Demo data: nothing to open');
    vi.useRealTimers();
  });
});
