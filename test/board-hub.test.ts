import { describe, expect, it } from 'vitest';
import type { Attention, Board, Contribution } from '../src/model/board';
import { createBoardHub, type Provider, type ProviderSink } from '../src/host/board-hub';

const item = (key: string, kind: Attention['kind'], since: string): Attention => ({
  key, provider: 'p', kind, label: kind, background: false, title: key, subject: null, where: null, since, text: '', choices: [], facts: [], action: null, hint: null,
});

function fakeProvider(id: string) {
  let sink: ProviderSink | null = null;
  const provider: Provider = { id, label: id.toUpperCase(), start(s) { sink = s; return () => { sink = null; }; } };
  return { provider, publish: (c: Contribution) => sink!.publish(c), fail: (e: string) => sink!.fail(e), stopped: () => sink === null };
}

function setup(...ids: string[]) {
  let t = 1_000_000;
  const boards: Board[] = [];
  const fakes = ids.map(fakeProvider);
  const hub = createBoardHub({ providers: fakes.map((f) => f.provider), onBoard: (b) => boards.push(b), now: () => t, staleAfterMs: 60_000 });
  hub.start();
  return { hub, fakes, boards, latest: () => boards[boards.length - 1]!, advance: (ms: number) => { t += ms; } };
}

describe('Board hub', () => {
  it('starts every Provider as starting, then live once it reports', () => {
    const { fakes, latest } = setup('a', 'b');
    expect(latest().providers.map((p) => p.state)).toEqual(['starting', 'starting']);
    fakes[0]!.publish({ attention: [] });
    expect(latest().providers.map((p) => p.state)).toEqual(['live', 'starting']);
  });

  it('merges Attention from all Providers: waits first, longest waiting first, then failures newest first, background failures last', () => {
    const { fakes, latest } = setup('a', 'b');
    const background = { ...item('auto-newest', 'failure', '2026-01-01T11:00'), background: true };
    fakes[0]!.publish({ attention: [item('fail-old', 'failure', '2026-01-01T08:00'), item('q-new', 'question', '2026-01-01T10:00'), background] });
    fakes[1]!.publish({ attention: [item('fail-new', 'failure', '2026-01-01T09:00'), item('plan-old', 'plan', '2026-01-01T07:00')] });
    expect(latest().attention.map((a) => a.key)).toEqual(['plan-old', 'q-new', 'fail-new', 'fail-old', 'auto-newest']);
  });

  it('marks a silent Provider stale but keeps its last report on the Board', () => {
    const { hub, fakes, latest, advance } = setup('a');
    fakes[0]!.publish({ attention: [item('q', 'question', '2026-01-01T10:00')] });
    advance(61_000);
    hub.tick();
    expect(latest().providers[0]!.state).toBe('stale');
    expect(latest().attention.map((a) => a.key)).toEqual(['q']);
    fakes[0]!.publish({ attention: [] });
    expect(latest().providers[0]!.state).toBe('live');
  });

  it('marks a failing Provider failed with its error, keeping its last report, until it reports again', () => {
    const { fakes, latest } = setup('a');
    fakes[0]!.publish({ attention: [item('q', 'question', '2026-01-01T10:00')] });
    fakes[0]!.fail('disk gone');
    expect(latest().providers[0]).toMatchObject({ state: 'failed', error: 'disk gone' });
    expect(latest().attention).toHaveLength(1);
    fakes[0]!.publish({ attention: [] });
    expect(latest().providers[0]).toMatchObject({ state: 'live', error: null });
  });

  it('reports a Provider that throws on start as failed and still starts the others', () => {
    const ok = fakeProvider('ok');
    const boards: Board[] = [];
    const broken: Provider = { id: 'broken', label: 'Broken', start() { throw new Error('no config'); } };
    createBoardHub({ providers: [broken, ok.provider], onBoard: (b) => boards.push(b) }).start();
    expect(boards.at(-1)!.providers.map((p) => [p.id, p.state, p.error])).toEqual([['broken', 'failed', 'no config'], ['ok', 'starting', null]]);
  });

  it('takes each Provider’s Slice onto the Board and stops every Provider on stop', () => {
    const { hub, fakes, latest } = setup('a');
    fakes[0]!.publish({ attention: [], slices: { copilot: { working: ['x'] } as never } });
    expect(latest().slices.copilot?.working).toEqual(['x']);
    hub.stop();
    expect(fakes[0]!.stopped()).toBe(true);
  });
});
