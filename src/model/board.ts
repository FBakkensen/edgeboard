// The Board: what every Provider currently reports, as one value the page renders.
// Only Attention items, Actions and Provider status are shared; the rest lives in per-Provider Slices (ADR 0001).
import type { CopilotSlice } from '../providers/copilot/slice';

/** A permitted way to leave the Board. Closed union; the host validates it again when it arrives over IPC. */
export type Action =
  | { kind: 'open-workspace'; workspaceId: string }
  | { kind: 'open-url'; url: string };

export type AttentionKind = 'question' | 'plan' | 'permission' | 'failure';

/** Something a Provider reports as waiting on you or broken. Rendered by Needs you without Provider knowledge. */
export interface Attention {
  /** Unique across Providers and occurrences (one Session can wait twice). */
  key: string;
  provider: string;
  kind: AttentionKind;
  /** Short label for the kind, e.g. "Question", "Automation failed". */
  label: string;
  /** Unattended work (e.g. an automation run): its failures rank after other failures. */
  background: boolean;
  title: string;
  /** The Provider's own id for the thing this is about (e.g. a Session id), so its Widgets can link to it. */
  subject: string | null;
  where: string | null;
  since: string;
  text: string;
  choices: string[];
  facts: [string, string][];
  action: Action | null;
  /** Shown instead of an Action when the item can't be opened directly. */
  hint: string | null;
}

export type ProviderState = 'starting' | 'live' | 'stale' | 'failed';

export interface ProviderStatus {
  id: string;
  label: string;
  state: ProviderState;
  /** Last successful report. */
  at: string | null;
  error: string | null;
}

/** Slice types by Provider id. A new Provider with its own Widgets adds its Slice here. */
export interface Slices {
  copilot?: CopilotSlice;
}

export interface Board {
  at: string;
  providers: ProviderStatus[];
  attention: Attention[];
  slices: Slices;
}

/** One Provider's whole part of the Board; each publish replaces the previous one. */
export interface Contribution {
  attention: Attention[];
  slices?: Slices;
}
