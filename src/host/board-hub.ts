// The Board hub: starts the registered Providers, keeps each one's latest Contribution, and merges them
// into one Board with a status per Provider. A Provider that stops reporting turns stale; its last good
// Contribution stays on the Board so a quiet Provider is never mistaken for "nothing needs you".
import type { Attention, Board, Contribution, ProviderStatus, Slices } from '../model/board';

/** A source of information on the Board. start() reports at once and then on change, at least every heartbeat. */
export interface Provider {
  id: string;
  label: string;
  start(sink: ProviderSink): () => void;
}
export interface ProviderSink {
  publish(contribution: Contribution): void;
  fail(error: string): void;
}

export interface BoardHubOptions {
  providers: Provider[];
  onBoard: (board: Board) => void;
  now?: () => number;
  /** A Provider with no report for this long turns stale. */
  staleAfterMs?: number;
}

const URGENCY: Record<Attention['kind'], number> = { question: 0, plan: 0, permission: 0, failure: 1 };

export function createBoardHub(opts: BoardHubOptions) {
  const now = opts.now ?? Date.now;
  const staleAfter = opts.staleAfterMs ?? 60_000;
  const latest = new Map<string, Contribution>();
  const status = new Map<string, { at: number | null; error: string | null }>();
  const stops: (() => void)[] = [];
  let last = '';

  const iso = (ms: number) => new Date(ms).toISOString();

  function compose(): Board {
    const t = now();
    const providers: ProviderStatus[] = opts.providers.map((p) => {
      const s = status.get(p.id) ?? { at: null, error: null };
      const state = s.error ? 'failed' : s.at == null ? 'starting' : t - s.at > staleAfter ? 'stale' : 'live';
      return { id: p.id, label: p.label, state, at: s.at == null ? null : iso(s.at), error: s.error };
    });
    const attention: Attention[] = [];
    const slices: Slices = {};
    for (const p of opts.providers) {
      const c = latest.get(p.id);
      if (!c) continue;
      attention.push(...c.attention);
      Object.assign(slices, c.slices ?? {});
    }
    // waits first, longest waiting first; then failures, newest first; then background failures, newest first
    const rank = (a: Attention) => URGENCY[a.kind] + (a.kind === 'failure' && a.background ? 1 : 0);
    attention.sort((a, b) => rank(a) - rank(b)
      || (rank(a) === 0 ? a.since.localeCompare(b.since) : b.since.localeCompare(a.since)));
    return { at: iso(t), providers, attention, slices };
  }

  function emit(force = false): void {
    const board = compose();
    const key = JSON.stringify({ ...board, at: undefined });
    if (!force && key === last) return;
    last = key;
    opts.onBoard(board);
  }

  return {
    start(): void {
      for (const p of opts.providers) {
        const sink: ProviderSink = {
          publish(c) { latest.set(p.id, c); status.set(p.id, { at: now(), error: null }); emit(true); },
          fail(error) { status.set(p.id, { at: status.get(p.id)?.at ?? null, error }); emit(); },
        };
        try { stops.push(p.start(sink)); } catch (e) { sink.fail(e instanceof Error ? e.message : String(e)); }
      }
      emit();
    },
    /** Re-evaluates staleness; call on a timer. */
    tick(): void { emit(); },
    stop(): void { for (const s of stops.splice(0)) try { s(); } catch { /* already stopped */ } },
  };
}
