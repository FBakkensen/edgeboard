import { describe, expect, it } from 'vitest';
import { createTouch, panelToPage, type Point, type TouchType } from '../src/host/touch';

function setup(toPage = (x: number, y: number) => ({ x, y }) as { x: number; y: number } | null) {
  const sent: [TouchType, Point[]][] = [];
  const lifts: (Point | undefined)[] = [];
  const touch = createTouch({ toPage, dispatch: async (t, p, lifted) => { sent.push([t, p]); lifts.push(lifted); } });
  return { touch, sent, lifts };
}

describe('Touch', () => {
  it('turns a tap into a touch start and end, telling where the finger came up', async () => {
    const { touch, sent, lifts } = setup();
    await touch.contact({ ev: 'down', id: 1, x: 10, y: 20 });
    await touch.contact({ ev: 'move', id: 1, x: 12, y: 21 });
    await touch.contact({ ev: 'up', id: 1, x: 0, y: 0 });
    expect(sent).toEqual([['touchStart', [{ id: 1, x: 10, y: 20 }]], ['touchMove', [{ id: 1, x: 12, y: 21 }]], ['touchEnd', []]]);
    expect(lifts).toEqual([undefined, undefined, { id: 1, x: 12, y: 21 }]);
  });

  it('tracks two fingers: lifting one moves the rest, lifting the last ends', async () => {
    const { touch, sent } = setup();
    await touch.contact({ ev: 'down', id: 1, x: 0, y: 0 });
    await touch.contact({ ev: 'down', id: 2, x: 5, y: 5 });
    await touch.contact({ ev: 'move', id: 2, x: 6, y: 9 });
    await touch.contact({ ev: 'up', id: 1, x: 0, y: 0 });
    await touch.contact({ ev: 'up', id: 2, x: 6, y: 9 });
    expect(sent.map(([t, p]) => [t, p.map((q) => q.id)])).toEqual([
      ['touchStart', [1]], ['touchStart', [1, 2]], ['touchMove', [1, 2]], ['touchMove', [2]], ['touchEnd', []],
    ]);
    expect(sent[2]![1][1]).toEqual({ id: 2, x: 6, y: 9 });
  });

  it('ignores moves and lifts for fingers it never saw go down, and the bridge’s ready line', async () => {
    const { touch, sent } = setup();
    await touch.contact({ ev: 'ready' });
    await touch.contact({ ev: 'move', id: 3, x: 1, y: 1 });
    await touch.contact({ ev: 'up', id: 3, x: 1, y: 1 });
    expect(sent).toEqual([]);
  });

  it('cancels fingers still down when the bridge restarts', async () => {
    const { touch, sent } = setup();
    await touch.contact({ ev: 'down', id: 1, x: 0, y: 0 });
    await touch.cancel();
    await touch.contact({ ev: 'up', id: 1, x: 0, y: 0 });
    expect(sent.map(([t]) => t)).toEqual(['touchStart', 'touchCancel']);
  });

  it('drops contacts while the board has no display', async () => {
    const { touch, sent } = setup(() => null);
    await touch.contact({ ev: 'down', id: 1, x: 0, y: 0 });
    expect(sent).toEqual([]);
  });

  it('maps panel pixels into the window on a scaled display', () => {
    const map = panelToPage({ bounds: { x: 0, y: 1440 }, scaleFactor: 1 }, { x: 0, y: 1440 });
    expect(map(2560, 720)).toEqual({ x: 2560, y: 720 });
    const scaled = panelToPage({ bounds: { x: 100, y: 200 }, scaleFactor: 2 }, { x: 100, y: 200 });
    expect(scaled(400, 300)).toEqual({ x: 200, y: 150 });
  });
});
