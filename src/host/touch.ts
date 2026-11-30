// Touch: turns XENEON panel contacts (from the Raw Input bridge) into touch sequences for the page.
// It keeps the set of fingers down, maps panel pixels to page coordinates, and serialises dispatches so a
// slow dispatch never reorders a sequence. Released fingers are cancelled when the bridge restarts.

export interface Contact { ev: 'down' | 'move' | 'up' | 'ready'; id?: number; x?: number; y?: number }
export interface Point { id: number; x: number; y: number }
export type TouchType = 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel';

export interface TouchOptions {
  /** Panel pixels (0..2560, 0..720) to page CSS pixels; null while the board has no display. */
  toPage: (x: number, y: number) => { x: number; y: number } | null;
  /** Sends one touch event; `points` are the fingers still down (CDP diffs them against the last set),
   *  `lifted` is the finger that just came up, for a mouse fallback that needs a position. */
  dispatch: (type: TouchType, points: Point[], lifted?: Point) => Promise<void>;
  log?: (line: string) => void;
}

export function createTouch(opts: TouchOptions) {
  const down = new Map<number, { x: number; y: number }>();
  let chain: Promise<void> = Promise.resolve();
  const points = (): Point[] => [...down].map(([id, p]) => ({ id, x: p.x, y: p.y }));

  function step(c: Contact): [TouchType, Point[], Point?] | null {
    if (c.ev === 'ready' || c.id == null || c.x == null || c.y == null) return null;
    if (c.ev === 'up') {
      const at = down.get(c.id);
      if (!at || !down.delete(c.id)) return null;
      return [down.size ? 'touchMove' : 'touchEnd', points(), { id: c.id, x: at.x, y: at.y }];
    }
    const p = opts.toPage(c.x, c.y);
    if (!p) return null;
    if (c.ev === 'down') { if (down.has(c.id)) return null; down.set(c.id, p); return ['touchStart', points()]; }
    if (!down.has(c.id)) return null;
    down.set(c.id, p);
    return ['touchMove', points()];
  }

  const enqueue = (type: TouchType, pts: Point[], lifted?: Point) => {
    chain = chain.then(() => opts.dispatch(type, pts, lifted)).catch((e) => opts.log?.('TOUCH dispatch failed: ' + (e instanceof Error ? e.message : String(e))));
    return chain;
  };

  return {
    /** Feeds one contact; resolves when its touch event (if any) has been dispatched. */
    contact(c: Contact): Promise<void> {
      const s = step(c);
      return s ? enqueue(s[0], s[1], s[2]) : chain;
    },
    /** Cancels any fingers still down, e.g. when the touch bridge restarts. */
    cancel(): Promise<void> {
      if (!down.size) return chain;
      down.clear();
      return enqueue('touchCancel', []);
    },
  };
}

/** Panel pixels to page CSS pixels for a window placed on a display (Electron's DIP space). */
export function panelToPage(display: { bounds: { x: number; y: number }; scaleFactor: number }, window: { x: number; y: number }) {
  return (x: number, y: number) => ({ x: display.bounds.x + x / display.scaleFactor - window.x, y: display.bounds.y + y / display.scaleFactor - window.y });
}
