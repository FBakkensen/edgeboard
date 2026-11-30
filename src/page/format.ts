// Words for time, counts and names, read at a glance.
const ms = (ts: string | null | undefined) => (ts ? Date.parse(ts) : NaN);

export function dur(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  if (sec < 60) return 'under 1 min';
  const m = Math.floor(sec / 60), hr = Math.floor(m / 60), d = Math.floor(hr / 24);
  if (m < 60) return `${m} min`;
  if (hr < 24) return hr < 10 && m % 60 ? `${hr} h ${m % 60} min` : `${hr} h`;
  return `${d} d`;
}

export function words(now: number) {
  const since = (ts: string | null | undefined) => dur((now - ms(ts)) / 1000);
  return {
    since,
    ago: (ts: string | null | undefined) => (!ts ? '' : now - ms(ts) < 60_000 ? 'just now' : `${since(ts)} ago`),
    until: (ts: string) => (ms(ts) - now < 60_000 ? 'now' : `in ${dur((ms(ts) - now) / 1000)}`),
    olderThan: (ts: string | null | undefined, msAgo: number) => now - ms(ts) > msAgo,
  };
}

export const hm = (ts: string) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const repoShort = (r: string | null | undefined) => (r ?? '').split('/').pop() ?? '';
export const bullets = (s: string) => s.replace(/^\s*[-*]\s+/gm, '•  ').replace(/\*\*|`/g, '');

export function modelName(m: string | null | undefined): string | null {
  if (!m) return null;
  const s = m.replace(/^claude-/, '').replace(/-fast$/, ' fast');
  if (s.startsWith('gpt-')) return 'GPT-' + s.slice(4).replace(/-/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ');
}
