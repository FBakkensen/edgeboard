import { describe, expect, it } from 'vitest';
import { actionTarget, createActions } from '../src/host/actions';

const WS = '0d1f2c3b-4a59-4687-9a8b-0c1d2e3f4a5b';

describe('Actions', () => {
  it('opens a workspace in the Copilot app and a pull request on GitHub', async () => {
    const opened: string[] = [];
    const actions = createActions({ open: async (u) => { opened.push(u); }, demo: false, log: () => {} });
    expect(await actions.perform({ kind: 'open-workspace', workspaceId: WS })).toBe(true);
    expect(await actions.perform({ kind: 'open-url', url: 'https://github.com/o/r/pull/1' })).toBe(true);
    expect(await actions.perform({ kind: 'open-url', url: 'https://acme.ghe.com/o/r/pull/2' })).toBe(true);
    expect(opened).toEqual([`github-app://notification/open?workspace_id=${WS}`, 'https://github.com/o/r/pull/1', 'https://acme.ghe.com/o/r/pull/2']);
  });

  it.each([
    ['an unknown kind', { kind: 'run', command: 'calc.exe' }],
    ['a workspace id that could inject parameters', { kind: 'open-workspace', workspaceId: `${WS}&x=1` }],
    ['a non-https URL', { kind: 'open-url', url: 'http://github.com/o/r' }],
    ['another host', { kind: 'open-url', url: 'https://evil.example/github.com' }],
    ['a look-alike host', { kind: 'open-url', url: 'https://github.com.evil.example/' }],
    ['credentials in the URL', { kind: 'open-url', url: 'https://user:pw@github.com/' }],
    ['a file URL', { kind: 'open-url', url: 'file:///C:/Windows/notepad.exe' }],
    ['nothing', null],
  ])('refuses %s', async (_name, request) => {
    const opened: string[] = [];
    const actions = createActions({ open: async (u) => { opened.push(u); }, demo: false, log: () => {} });
    expect(await actions.perform(request)).toBe(false);
    expect(actionTarget(request)).toBeNull();
    expect(opened).toEqual([]);
  });

  it('opens nothing in demo mode', async () => {
    const opened: string[] = [];
    const actions = createActions({ open: async (u) => { opened.push(u); }, demo: true, log: () => {} });
    expect(await actions.perform({ kind: 'open-workspace', workspaceId: WS })).toBe(true);
    expect(opened).toEqual([]);
  });
});
