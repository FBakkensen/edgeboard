// Scripted taps through the same Touch path as real fingers, on the XENEON. Writes PASS/FAIL lines to the log
// and screenshots of each detail sheet. Selectors use data-test attributes, not styling classes.
export interface SelfTestDeps {
  js: <T>(code: string) => Promise<T>;
  /** Taps the centre of a page rectangle (CSS px) through the Touch path. */
  tapPage: (x: number, y: number) => Promise<void>;
  capture: (name: string) => Promise<void>;
  log: (line: string) => void;
  sleep: (ms: number) => Promise<void>;
}

export async function selfTest(d: SelfTestDeps): Promise<void> {
  const rect = (sel: string) => d.js<[number, number, number, number] | null>(
    `(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]})()`);
  const exists = async (sel: string) => (await rect(sel)) !== null;
  const tap = async (sel: string) => {
    const r = await rect(sel);
    if (!r) throw new Error('nothing to tap: ' + sel);
    await d.tapPage(r[0] + r[2] / 2, r[1] + r[3] / 2);
    await d.sleep(600);
  };
  const check = async (name: string, code: string) => { const ok = await d.js<boolean>(code); d.log(`TEST ${ok ? 'PASS' : 'FAIL'} ${name}`); };
  const open = `!document.querySelector('[data-test=sheet]').hidden`;
  const closed = `document.querySelector('[data-test=sheet]').hidden`;

  if (await exists('[data-widget=needs-you] [data-test=row]')) {
    await tap('[data-widget=needs-you] [data-test=row]');
    await check('tap a Needs you item opens its sheet', open);
    await d.capture('touch-need-sheet');
    await tap('[data-test=close]');
  }
  if (await exists('[data-widget=working-now] [data-test=row]')) {
    await tap('[data-widget=working-now] [data-test=row]');
    await check('tap a working session opens its sheet', open);
    await d.capture('touch-working-sheet');
    await tap('[data-test=close]');
  }
  await tap('[data-widget=projects] [data-test=row]');
  await check('tap a Project opens its sheet', open);
  await d.capture('touch-project-sheet');
  if (await exists('[data-test=sheet] [data-test=row]')) {
    await tap('[data-test=sheet] [data-test=row]');
    await check('tap a session in the Project opens it, with Back', `!!document.querySelector('[data-test=back]')`);
    await d.capture('touch-session-sheet');
    await tap('[data-test=back]');
    await check('Back returns to the Project', `${open} && !document.querySelector('[data-test=back]')`);
  }
  await tap('[data-test=close]');
  await check('Close closes the sheet', closed);
  await tap('[data-widget=pull-requests] [data-test=row]');
  await check('tap a pull request opens its sheet', open);
  await d.capture('touch-pr-sheet');
  await d.tapPage(300, 360);
  await d.sleep(600);
  await check('tap outside the sheet closes it', closed);
}
