// Contact tracking for the XENEON digitizer: turns decoded HID reports into down/move/up contacts.
// Pure: no Win32 here, so it is tested without the device. A finger that stops reporting without a lift
// (it happens when the panel drops a frame) is released after STALE_MS.
import type { Contact } from './touch';

export interface FingerState { id: number | null; tip: boolean; x: number; y: number }

export const STALE_MS = 350;

export function createContactTracker(emit: (c: Contact) => void, now: () => number = Date.now) {
  const active = new Map<number, { x: number; y: number }>();
  let lastReport = 0;
  return {
    /** One HID report: the fingers it carries, of which the first `count` are valid (null = all). */
    report(fingers: FingerState[], count: number | null): void {
      lastReport = now();
      for (const f of count ? fingers.slice(0, count) : fingers) {
        if (f.id == null) continue;
        const at = active.get(f.id);
        if (f.tip) {
          if (!at) { active.set(f.id, { x: f.x, y: f.y }); emit({ ev: 'down', id: f.id, x: f.x, y: f.y }); }
          else if (at.x !== f.x || at.y !== f.y) { active.set(f.id, { x: f.x, y: f.y }); emit({ ev: 'move', id: f.id, x: f.x, y: f.y }); }
        } else if (at) {
          active.delete(f.id);
          emit({ ev: 'up', id: f.id, x: at.x, y: at.y });
        }
      }
    },
    /** Releases fingers that went silent; call every ~100 ms. */
    tick(): void {
      if (!active.size || now() - lastReport <= STALE_MS) return;
      for (const [id, at] of active) emit({ ev: 'up', id, x: at.x, y: at.y });
      active.clear();
    },
  };
}
