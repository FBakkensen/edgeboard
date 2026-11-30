// The state of one Copilot session, read incrementally from its events.jsonl.
// A blocking wait (ask_user, exit_plan_mode, an open permission request) is always near the end of the log,
// so the first read only takes the last FIRST_READ_BYTES and later reads continue from the stored offset.
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';

export const FIRST_READ_BYTES = 512 * 1024;
const WAIT_TOOLS: Record<string, 'question' | 'plan'> = { ask_user: 'question', exit_plan_mode: 'plan' };
const RESET_EVENTS = new Set(['session.shutdown', 'session.resume', 'session.start', 'abort']);

export interface Wait {
  /** The tool call or permission request it belongs to; stable while it waits. */
  id: string;
  kind: 'question' | 'plan' | 'permission';
  since: string;
  text: string;
  choices: string[];
}
export interface Step { at: string; text: string }

type Json = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));

export function clip(s: unknown, n: number): string {
  const t = str(s).split(/\s+/).filter(Boolean).join(' ');
  return t.length <= n ? t : t.slice(0, n - 1) + '…';
}
function block(s: unknown, n: number): string {
  const t = str(s).replace(/\r\n/g, '\n').trim();
  return t.length <= n ? t : t.slice(0, n - 1) + '…';
}
function basename(p: string): string {
  const parts = p.replace(/[\\/]+$/, '').split(/[\\/]/);
  return parts[parts.length - 1] || p;
}

export class SessionLog {
  private offset = 0;
  private size = -1;
  private tail = Buffer.alloc(0);
  private waits = new Map<string, Wait>();
  private perms = new Map<string, Wait>();
  private tools = new Map<string, Step>();
  private stepList: Step[] = [];
  runStart: string | null = null;
  lastTurnStart: string | null = null;
  error: { at: string; text: string } | null = null;

  constructor(readonly path: string) {}

  /** Reads what was appended since the last call. Returns true when the file changed. */
  refresh(): boolean {
    let fd: number;
    try { fd = openSync(this.path, 'r'); } catch { return false; }
    try {
      const size = fstatSync(fd).size;
      if (size === this.size) return false;
      if (size < this.offset) this.reset(); // replaced or truncated
      let start = this.offset;
      let dropFirstLine = false;
      if (start === 0 && size > FIRST_READ_BYTES) { start = size - FIRST_READ_BYTES; dropFirstLine = true; }
      const chunk = Buffer.alloc(size - start);
      readSync(fd, chunk, 0, chunk.length, start);
      this.offset = size;
      this.size = size;
      let data = Buffer.concat([this.tail, chunk]);
      if (dropFirstLine) { const nl = data.indexOf(10); data = nl >= 0 ? data.subarray(nl + 1) : Buffer.alloc(0); }
      const end = data.lastIndexOf(10);
      this.tail = Buffer.from(data.subarray(end + 1)); // an incomplete last line waits for the next read
      for (const line of data.subarray(0, end + 1).toString('utf8').split('\n')) {
        if (!line.trim()) continue;
        try { this.apply(JSON.parse(line) as Json); } catch { /* a corrupt line is skipped */ }
      }
      return true;
    } finally { closeSync(fd); }
  }

  pending(): Wait[] {
    return [...this.waits.values(), ...this.perms.values()].sort((a, b) => a.since.localeCompare(b.since));
  }

  doing(): string {
    let latest: Step | null = null;
    for (const t of this.tools.values()) if (!latest || t.at > latest.at) latest = t;
    return latest ? latest.text : 'Thinking';
  }

  steps(): Step[] { return [...this.stepList].reverse(); }

  private reset(): void {
    this.offset = 0; this.size = -1; this.tail = Buffer.alloc(0);
    this.clearOpen(); this.stepList = [];
    this.runStart = null; this.lastTurnStart = null; this.error = null;
  }

  private clearOpen(): void { this.waits.clear(); this.perms.clear(); this.tools.clear(); }

  private apply(e: Json): void {
    const type = str(e.type), at = str(e.timestamp);
    const d = (e.data && typeof e.data === 'object' ? e.data : {}) as Json;
    switch (type) {
      case 'tool.execution_start': {
        const name = str(d.toolName), id = str(d.toolCallId);
        const args = (d.arguments && typeof d.arguments === 'object' ? d.arguments : {}) as Json;
        if (WAIT_TOOLS[name]) { this.waits.set(id, waitFrom(id, WAIT_TOOLS[name], args, at)); break; }
        let desc = str(args.description || args.intent || args.path || args.pattern || args.query);
        if (desc && desc === str(args.path)) desc = basename(desc);
        const label = str(d.toolTitle || name || 'tool');
        const text = clip(desc ? `${label}: ${desc}` : label, 140);
        this.tools.set(id, { at, text });
        const last = this.stepList[this.stepList.length - 1];
        if (!last || last.text !== text) { this.stepList.push({ at, text }); if (this.stepList.length > 6) this.stepList.shift(); }
        break;
      }
      case 'tool.execution_complete': { const id = str(d.toolCallId); this.waits.delete(id); this.tools.delete(id); break; }
      case 'permission.requested':
        this.perms.set(str(d.requestId), { id: str(d.requestId), kind: 'permission', since: at, choices: [],
          text: clip(d.intention || d.message || d.kind || 'A tool is asking for permission.', 400) });
        break;
      case 'permission.completed': this.perms.delete(str(d.requestId)); break;
      case 'user.message': this.clearOpen(); this.runStart = at; this.error = null; break;
      case 'assistant.turn_start': this.lastTurnStart = at; this.error = null; break;
      case 'assistant.turn_end': this.waits.clear(); this.tools.clear(); break;
      case 'session.error':
        this.error = { at, text: clip(d.message || d.errorType || 'The session stopped with an error.', 400) };
        break;
      default: if (RESET_EVENTS.has(type)) this.clearOpen();
    }
  }
}

function waitFrom(id: string, kind: 'question' | 'plan', args: Json, at: string): Wait {
  if (kind === 'plan') return { id, kind, since: at, choices: [], text: block(args.summary || 'A plan is ready for review.', 1400) };
  let question = str(args.question || args.prompt);
  let choices: unknown = args.choices;
  const qs = args.questions;
  if (!question && Array.isArray(qs) && qs.length) {
    const first = (qs[0] && typeof qs[0] === 'object' ? qs[0] : {}) as Json;
    question = str(first.question || first.prompt || first.text);
    choices = first.choices || first.options || choices;
    if (qs.length > 1) question += `\n(+${qs.length - 1} more question${qs.length > 2 ? 's' : ''})`;
  }
  const list = Array.isArray(choices) ? choices : [];
  return {
    id, kind, since: at, text: block(question || 'The session is asking you something.', 1400),
    choices: list.slice(0, 8).map((c) => clip(c && typeof c === 'object' ? (c as Json).label : c, 160)),
  };
}
