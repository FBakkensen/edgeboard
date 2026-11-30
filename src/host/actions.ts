// Actions: the only way anything leaves the Board. Requests arrive over IPC from the page, so they are
// untrusted: each is parsed back into the closed Action union and checked against the allow-list before
// the injected opener runs it.
import type { Action } from '../model/board';

const WORKSPACE_LINK = 'github-app://notification/open?workspace_id=';
const WORKSPACE_ID = /^[0-9a-f-]{8,64}$/i;

function allowedUrl(raw: unknown): string | null {
  try {
    const u = new URL(String(raw));
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    return u.hostname === 'github.com' || u.hostname.endsWith('.ghe.com') ? u.toString() : null;
  } catch { return null; }
}

/** The external URL an Action opens, or null when the request is not an allowed Action. */
export function actionTarget(request: unknown): string | null {
  if (!request || typeof request !== 'object') return null;
  const a = request as Record<string, unknown>;
  if (a.kind === 'open-workspace') return typeof a.workspaceId === 'string' && WORKSPACE_ID.test(a.workspaceId) ? WORKSPACE_LINK + a.workspaceId : null;
  if (a.kind === 'open-url') return allowedUrl(a.url);
  return null;
}

export interface ActionsOptions {
  open: (url: string) => Promise<void>;
  /** Demo mode performs nothing. */
  demo: boolean;
  log: (line: string) => void;
}

export function createActions(opts: ActionsOptions) {
  return {
    /** Returns whether the request was an allowed Action (and, outside demo mode, was opened). */
    async perform(request: unknown): Promise<boolean> {
      const url = actionTarget(request);
      if (!url) { opts.log('ACTIONS refused a request'); return false; }
      if (opts.demo) { opts.log('ACTIONS demo mode: nothing opened'); return true; }
      try { await opts.open(url); } catch (e) { opts.log('ACTIONS open failed: ' + (e instanceof Error ? e.message : String(e))); }
      return true;
    },
  };
}
