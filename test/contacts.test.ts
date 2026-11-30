import { describe, expect, it } from 'vitest';
import { createContactTracker, STALE_MS, type FingerState } from '../src/host/contacts';
import type { Contact } from '../src/host/touch';

function setup() {
  let t = 0;
  const out: Contact[] = [];
  const tracker = createContactTracker((c) => out.push(c), () => t);
  return { tracker, out, advance: (ms: number) => { t += ms; } };
}
const f = (id: number | null, tip: boolean, x = 10, y = 20): FingerState => ({ id, tip, x, y });

describe('Contact tracker', () => {
  it('reports a tap as down then up at the last position', () => {
    const { tracker, out } = setup();
    tracker.report([f(3, true)], 1);
    tracker.report([f(3, true, 12, 22)], 1);
    tracker.report([f(3, false, 0, 0)], 1);
    expect(out).toEqual([{ ev: 'down', id: 3, x: 10, y: 20 }, { ev: 'move', id: 3, x: 12, y: 22 }, { ev: 'up', id: 3, x: 12, y: 22 }]);
  });

  it('reads only the valid fingers in a report and skips ones without a contact id', () => {
    const { tracker, out } = setup();
    tracker.report([f(1, true), f(null, true), f(2, true)], 2);
    expect(out.map((c) => [c.ev, c.id])).toEqual([['down', 1]]);
    tracker.report([f(1, true), f(2, true)], null);
    expect(out.map((c) => [c.ev, c.id])).toEqual([['down', 1], ['down', 2]]);
  });

  it('ignores repeated reports that did not move', () => {
    const { tracker, out } = setup();
    tracker.report([f(1, true)], 1);
    tracker.report([f(1, true)], 1);
    expect(out).toHaveLength(1);
  });

  it('releases fingers that went silent without a lift', () => {
    const { tracker, out, advance } = setup();
    tracker.report([f(1, true), f(2, true, 50, 60)], 2);
    advance(STALE_MS - 10); tracker.tick();
    expect(out).toHaveLength(2);
    advance(20); tracker.tick();
    expect(out.slice(2)).toEqual([{ ev: 'up', id: 1, x: 10, y: 20 }, { ev: 'up', id: 2, x: 50, y: 60 }]);
    tracker.report([f(1, false)], 1);
    expect(out).toHaveLength(4);
  });
});
