// The Provider registry: the one place a new Provider is added.
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { Provider } from '../host/board-hub';
import { createCopilotProvider } from './copilot';
import { createDemoProvider } from './demo';

export function providersFor(mode: { demo: boolean }): Provider[] {
  if (mode.demo) return [createDemoProvider()];
  const home = join(process.env.USERPROFILE || homedir(), '.copilot');
  return [createCopilotProvider({ home })];
}
