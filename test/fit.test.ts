import { describe, expect, it } from 'vitest';
import { fitHeight, hiddenBelow } from '../src/page/fit';

describe('Whole-item fitting', () => {
  it('leaves a list alone when every item fits', () => {
    expect(fitHeight([100, 200, 300], 300, 48)).toBeNull();
    expect(fitHeight([], 300, 48)).toBeNull();
  });

  it('cuts at the last whole item that leaves room for the overflow row', () => {
    expect(fitHeight([180, 360, 540], 500, 48)).toBe(360);
    expect(fitHeight([180, 360, 455, 600], 500, 48)).toBe(360);
    expect(fitHeight([180, 360, 452, 600], 500, 48)).toBe(452);
  });

  it('never returns a negative height when even the first item is too tall', () => {
    expect(fitHeight([900], 500, 48)).toBe(452);
    expect(fitHeight([900], 20, 48)).toBe(0);
  });

  it('counts items that end below the visible part', () => {
    expect(hiddenBelow([100, 200, 300, 400], 0, 250)).toBe(2);
    expect(hiddenBelow([100, 200, 300, 400], 150, 250)).toBe(0);
  });
});
