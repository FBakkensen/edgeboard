// Whole-item list fitting: a list shows only items that fit entirely; overflow is announced in a row below it.

/**
 * Given each item's bottom edge (px from the list's top) and the room the list has, returns the list height
 * that shows only whole items with room for the overflow row, or null when everything fits.
 */
export function fitHeight(bottoms: number[], room: number, overflowRow: number): number | null {
  const last = bottoms[bottoms.length - 1];
  if (last == null || last <= room + 1) return null;
  let cut = 0;
  for (const b of bottoms) { if (b > room - overflowRow) break; cut = b; }
  return cut || Math.max(0, room - overflowRow);
}

/** How many items end below the visible part of a scrolled list. */
export function hiddenBelow(bottoms: number[], scrollTop: number, visible: number): number {
  return bottoms.filter((b) => b > scrollTop + visible + 4).length;
}
