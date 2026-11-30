// The Copilot Slice: what only Copilot's Widgets read (ADR 0001).
export type SessionStatus = 'working' | 'needs' | 'failed' | 'idle';

export interface CopilotSession {
  id: string;
  title: string;
  /** The Project it belongs to, or its repository, for orientation. */
  where: string | null;
  status: SessionStatus;
  model: string | null;
  repo: string | null;
  branch: string | null;
  workspaceId: string | null;
  updatedAt: string;
  /** Running: start of the current run. */
  since: string | null;
  /** Running: what it is doing now. */
  doing: string | null;
  steps: { at: string; text: string }[];
}

export interface CopilotProject {
  id: string;
  title: string;
  working: number;
  needs: number;
  failed: number;
  today: number;
  lastActive: string | null;
  workspaceId: string | null;
  /** Session ids, most relevant first. */
  members: string[];
}

export interface CopilotPullRequest {
  id: string;
  number: number;
  repo: string;
  url: string | null;
  title: string;
  updatedAt: string;
  sessionId: string;
}

export interface CopilotAutomations {
  running: { id: string; title: string; since: string }[];
  next: { title: string; at: string } | null;
  runsToday: number;
  failedToday: number;
  enabled: number;
}

export interface CopilotSlice {
  sessions: Record<string, CopilotSession>;
  /** Session ids, longest running first. */
  working: string[];
  /** Finished Sessions, newest first. */
  finished: { id: string; at: string }[];
  automations: CopilotAutomations;
  projects: CopilotProject[];
  /** Sessions outside any Project, active in the last 24 hours. */
  outside: CopilotProject;
  pullRequests: { open: CopilotPullRequest[]; merged7d: number };
}
