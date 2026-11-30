// Edgeboard page: renders the snapshot from the host (or synthetic demo data) and the detail sheet.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const SVG = 'http://www.w3.org/2000/svg';
  const STALE_MS = 45000;
  const SHEET_IDLE_MS = 180000;

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
    return el;
  }

  // ---------- words for time ----------
  const ms = (ts) => (ts ? Date.parse(ts) : NaN);
  function dur(sec) {
    sec = Math.max(0, Math.floor(sec));
    if (sec < 60) return 'under 1 min';
    const m = Math.floor(sec / 60), hr = Math.floor(m / 60), d = Math.floor(hr / 24);
    if (m < 60) return `${m} min`;
    if (hr < 24) return hr < 10 && m % 60 ? `${hr} h ${m % 60} min` : `${hr} h`;
    return `${d} d`;
  }
  const since = (ts) => dur((Date.now() - ms(ts)) / 1000);
  const ago = (ts) => (!ts ? '' : Date.now() - ms(ts) < 60000 ? 'just now' : `${since(ts)} ago`);
  const until = (ts) => (ms(ts) - Date.now() < 60000 ? 'now' : `in ${dur((ms(ts) - Date.now()) / 1000)}`);
  const hm = (ts) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function model(m) {
    if (!m) return null;
    const s = m.replace(/^claude-/, '').replace(/-fast$/, ' fast');
    if (s.startsWith('gpt-')) return 'GPT-' + s.slice(4).replace(/-/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ');
  }
  const repoShort = (r) => (r || '').split('/').pop();
  const bullets = (s) => String(s || '').replace(/^\s*[-*]\s+/gm, '•  ').replace(/\*\*|`/g, '');

  const KIND = {
    question: { tag: 'Question', tone: 'amber', verb: 'waiting', lead: 'The question' },
    plan: { tag: 'Plan to review', tone: 'amber', verb: 'waiting', lead: 'The plan' },
    permission: { tag: 'Permission', tone: 'amber', verb: 'waiting', lead: 'Permission request' },
    failed: { tag: 'Failed', tone: 'red', verb: 'failed', lead: 'What went wrong' },
    failed_automation: { tag: 'Automation failed', tone: 'red', verb: 'failed', lead: 'What went wrong' },
  };
  const STATUS = { working: 'Working', needs: 'Needs you', failed: 'Failed', idle: 'Idle' };

  // ---------- state ----------
  let snap = null, demo = false, lastAt = 0, sourceError = null, firstRender = true;
  const seen = new Set();
  const stack = [];
  let sheetTimer = null;

  function healthState() {
    if (demo) return 'ok';
    if (!snap) return sourceError ? 'bad' : 'wait';
    if (sourceError) return 'bad';
    return Date.now() - lastAt > STALE_MS ? 'stale' : 'ok';
  }

  // ---------- lists ----------
  // A list shows whole items only; overflow is announced in a full-size row under it, never by clipping an item.
  const MORE_H = 48;
  function fill(list, nodes) {
    const top = list.scrollTop;
    list.replaceChildren(...nodes);
    fit(list);
    list.scrollTop = top;
    moreHint(list);
  }
  function fit(list) {
    list.style.flex = '';
    list.style.height = '';
    list.classList.remove('is-fitted');
    const kids = [...list.children], avail = list.clientHeight;
    const last = kids[kids.length - 1];
    if (!last || last.offsetTop + last.offsetHeight <= avail + 1) return;
    let cut = 0;
    for (const c of kids) {
      const bottom = c.offsetTop + c.offsetHeight;
      if (bottom > avail - MORE_H) break;
      cut = bottom;
    }
    list.style.flex = '0 0 auto';
    list.style.height = `${cut || avail - MORE_H}px`;
    list.classList.add('is-fitted');
  }
  function moreHint(list) {
    let row = list.nextElementSibling;
    if (!row || !row.classList.contains('more-row')) row = null;
    if (!list.classList.contains('is-fitted')) { if (row) row.remove(); return; }
    if (!row) { row = h('p', { class: 'more-row' }); list.after(row); }
    const hiddenEls = [...list.children].filter((c) => c.offsetTop + c.offsetHeight > list.scrollTop + list.clientHeight + 4);
    const hidden = hiddenEls.length, failed = hiddenEls.filter((c) => c.classList.contains('is-failed')).length;
    row.textContent = hidden ? `↓  ${hidden} more below${failed ? ` (${failed} failed)` : ''}, swipe up` : '↑  End of list, swipe down';
    row.classList.toggle('is-bad', failed > 0);
  }
  for (const id of ['needs', 'work', 'projects', 'prs']) $(id).addEventListener('scroll', (e) => moreHint(e.target), { passive: true });

  function setCount(id, n, tone) {
    const el = $(id);
    el.textContent = n;
    el.className = 'count' + (n && tone ? ` is-${tone}` : '');
  }

  function check() {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 64 64');
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<circle cx="32" cy="32" r="29" fill="none" stroke="#24344f" stroke-width="3"/><path d="M19 33l9 9 17-19" fill="none" stroke="#74dda8" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>';
    return s;
  }

  function renderNeeds() {
    const st = healthState();
    const items = snap ? snap.needs : [];
    setCount('c-needs', items.length, 'amber');
    document.querySelector('.col-needs').classList.toggle('is-hot', items.length > 0);
    const nodes = [];
    if (!items.length) {
      if (st === 'ok') nodes.push(h('div', { class: 'calm' }, check(), h('b', null, 'Nothing needs you'), h('span', null, 'Questions, plans to review and failures show up here.')));
      else if (st === 'wait') nodes.push(h('div', { class: 'calm is-warn' }, h('b', null, 'Reading the Copilot app…')));
      else nodes.push(h('div', { class: 'calm is-warn' }, h('b', null, "Can't check right now"), h('span', null, "Edgeboard can't read the Copilot app, so this may be out of date.")));
    }
    for (const n of items) {
      const k = KIND[n.kind] || KIND.question;
      const key = `${n.id}|${n.kind}|${n.since}`;
      const fresh = !firstRender && !seen.has(key);
      seen.add(key);
      nodes.push(h('button', { class: `need${k.tone === 'red' ? ' is-failed' : ''}${fresh ? ' is-new' : ''}`, onclick: () => openSheet({ type: n.kind === 'failed_automation' ? 'automation' : 'session', id: n.id }) },
        h('span', { class: 'tag' }, h('span', null, k.tag), h('span', null, k.tone === 'red' ? ago(n.since) : `${k.verb} ${since(n.since)}`)),
        h('span', { class: 'name' }, n.title),
        n.where && h('span', { class: 'meta' }, n.where),
        h('p', { class: 'text' }, bullets(n.text))));
    }
    fill($('needs'), nodes);
  }

  function renderWork() {
    const items = snap ? snap.working : [];
    const autos = snap ? snap.automations : null;
    setCount('c-work', items.length + (autos ? autos.running.length : 0), 'cyan');
    const nodes = items.map((w) => h('button', { class: 'row work', onclick: () => openSheet({ type: 'session', id: w.id }) },
      h('span', { class: 'work-main' },
        h('span', { class: 'line' }, h('i', { class: 'live', 'aria-hidden': 'true' }), h('span', { class: 'name' }, w.title)),
        h('span', { class: 'doing' }, h('em', null, 'Now'), w.doing),
        h('span', { class: 'meta' }, [w.where, model(w.model)].filter(Boolean).join('  ·  '))),
      h('span', { class: 'work-time' }, h('small', null, 'Running'), h('b', null, since(w.since)))));
    if (!items.length && snap) nodes.push(h('div', { class: 'calm' }, h('b', null, 'No sessions running'), h('span', null, 'Sessions you start in the Copilot app appear here.')));

    const a = $('autos');
    a.replaceChildren();
    if (autos && (autos.enabled || autos.runs_today || autos.running.length)) {
      const dl = h('dl', null);
      for (const r of autos.running.slice(0, 2)) dl.append(h('div', { class: 'kv' }, h('dt', null, 'Now'), h('dd', null, r.title), h('span', { class: 'when' }, h('small', null, 'running'), since(r.since))));
      if (autos.next) dl.append(h('div', { class: 'kv' }, h('dt', null, 'Next'), h('dd', null, autos.next.title), h('span', { class: 'when' }, until(autos.next.at))));
      a.append(h('p', { class: 'subhead' }, 'Automations',
        h('span', { class: autos.failed_today ? 'bad' : null }, `${plural(autos.runs_today, 'run', 'runs')} today, ${autos.failed_today ? `${autos.failed_today} failed` : 'none failed'}`)), dl);
    }

    const f = $('finished');
    f.replaceChildren();
    const done = snap ? snap.finished.slice(0, 2) : [];
    if (done.length) {
      f.append(h('p', { class: 'subhead' }, 'Finished in the last hour'),
        ...done.map((s) => h('button', { class: 'mini', onclick: () => openSheet({ type: 'session', id: s.id }) }, h('span', null, s.title), h('span', null, ago(s.since)))));
    }
    fill($('work'), nodes); // after the blocks below it, so the list knows the room it has
  }

  function statusWords(p) {
    const out = [];
    if (p.needs) out.push(h('span', { class: 'st st-needs' }, `${p.needs} need${p.needs === 1 ? 's' : ''} you`));
    if (p.failed) out.push(h('span', { class: 'st st-failed' }, `${p.failed} failed`));
    if (p.working) out.push(h('span', { class: 'st st-working' }, `${p.working} working`));
    if (!out.length) out.push(h('span', { class: 'st st-idle' }, 'Quiet'));
    return out;
  }

  const QUIET_MS = 7 * 864e5;
  const isQuiet = (p) => !p.working && !p.needs && !p.failed && Date.now() - ms(p.last_active) > QUIET_MS;
  function projectRow(p, ref, extraClass = '') {
    return h('button', { class: `row project${extraClass}`, onclick: () => openSheet(ref, extraClass.includes('in-sheet')) },
      h('span', { class: 'line' }, h('span', { class: 'name' }, p.title), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')),
      h('span', { class: 'meta' }, ...statusWords(p),
        p.today ? `${plural(p.today, 'session', 'sessions')} today  ·  ` : '',
        p.last_active ? `active ${ago(p.last_active)}` : ''));
  }

  function renderProjects() {
    const items = snap ? snap.projects : [];
    setCount('c-projects', items.length);
    const quiet = items.filter(isQuiet);
    const rows = items.filter((p) => !isQuiet(p)).map((p) => projectRow(p, { type: 'project', id: p.id }));
    if (snap && snap.other.children.length) rows.push(projectRow(snap.other, { type: 'project', id: 'other' }, ' is-outside'));
    if (quiet.length) {
      rows.push(h('button', { class: 'row project is-outside', onclick: () => openSheet({ type: 'quiet' }) },
        h('span', { class: 'line' }, h('span', { class: 'name' }, plural(quiet.length, 'quiet Project', 'quiet Projects')), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')),
        h('span', { class: 'meta' }, h('span', { class: 'st st-idle' }, 'No activity for 7 days'), quiet.map((p) => p.title).join(', '))));
    }
    fill($('projects'), rows);
  }

  function renderPrs() {
    const items = snap ? snap.prs.open : [];
    setCount('c-prs', items.length);
    const nodes = items.map((p) => h('button', { class: `row pr${Date.now() - ms(p.updated_at) > 3 * 864e5 ? ' is-stale' : ''}`, onclick: () => openSheet({ type: 'pr', id: p.id }) },
      h('span', { class: 'line' }, h('span', { class: 'num' }, `#${p.number}`), h('span', { class: 'title' }, p.title)),
      h('span', { class: 'meta' }, `${repoShort(p.repo)}  ·  updated ${ago(p.updated_at)}`)));
    if (!items.length && snap) nodes.push(h('div', { class: 'calm' }, h('b', null, 'No open pull requests')));
    fill($('prs'), nodes);
    $('prs-foot').textContent = snap ? `${plural(snap.prs.merged_7d, 'pull request', 'pull requests')} merged in the last 7 days` : '';
  }

  function renderRail() {
    const d = new Date();
    $('time').textContent = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    $('day').textContent = d.toLocaleDateString('en-GB', { weekday: 'long' });
    $('date').textContent = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    const st = healthState(), el = $('health');
    el.className = 'health' + (st === 'bad' || st === 'stale' ? ' is-bad' : st === 'wait' || demo ? ' is-wait' : '');
    const text = demo ? 'Not live'
      : st === 'ok' ? `Live  ·  ${ago(new Date(lastAt).toISOString())}`
        : st === 'wait' ? 'Connecting…'
          : st === 'stale' ? `No update for ${dur((Date.now() - lastAt) / 1000)}` : "Can't read Copilot data";
    el.lastElementChild.textContent = text;
    $('demo').hidden = !demo;
  }

  function render() {
    renderNeeds();
    renderWork();
    renderProjects();
    renderPrs();
    renderRail();
    if (stack.length) renderSheet();
    firstRender = false;
  }

  // ---------- detail sheet ----------
  function findSession(id) {
    const need = snap.needs.find((n) => n.id === id);
    const work = snap.working.find((w) => w.id === id);
    const fin = snap.finished.find((f) => f.id === id);
    let child = null;
    for (const p of [...snap.projects, snap.other]) child = child || p.children.find((c) => c.id === id);
    const proj = snap.projects.find((p) => p.id === id);
    const any = need || work || child || fin || (proj && { ...proj, where: null });
    return any ? { id, need, work, fin, child, base: any } : null;
  }

  function resolve(ref) {
    if (!snap) return null;
    if (ref.type === 'session') return findSession(ref.id);
    if (ref.type === 'automation') return snap.needs.find((n) => n.id === ref.id) || null;
    if (ref.type === 'project') return ref.id === 'other' ? snap.other : snap.projects.find((p) => p.id === ref.id) || null;
    if (ref.type === 'pr') return snap.prs.open.find((p) => p.id === ref.id) || null;
    if (ref.type === 'quiet') { const q = snap.projects.filter(isQuiet); return q.length ? q : null; }
    return null;
  }

  function openSheet(ref, push = false) {
    if (!push) stack.length = 0;
    stack.push(ref);
    $('scrim').hidden = false;
    $('sheet').hidden = false;
    renderSheet(true);
    armSheetTimer();
  }
  function closeSheet() {
    stack.length = 0;
    $('scrim').hidden = true;
    $('sheet').hidden = true;
    $('sheet').replaceChildren();
    clearTimeout(sheetTimer);
  }
  function back() { stack.pop(); if (!stack.length) closeSheet(); else renderSheet(true); }
  function armSheetTimer() { clearTimeout(sheetTimer); sheetTimer = setTimeout(closeSheet, SHEET_IDLE_MS); }
  $('scrim').addEventListener('click', closeSheet);
  document.addEventListener('pointerdown', () => { if (stack.length) armSheetTimer(); }, true);

  function openButton(label, req, doneLabel) {
    const b = h('button', { class: 'btn btn-primary' }, label);
    b.addEventListener('click', () => {
      if (window.edgeboard && !demo) window.edgeboard.open(req);
      b.textContent = demo ? 'Demo data: nothing to open' : 'Opening on your main screen…';
      setTimeout(() => { b.textContent = demo ? label : doneLabel; b.classList.add('is-done'); }, 1400);
    });
    return b;
  }
  const workspaceButton = (id, label = 'Open in Copilot app') => openButton(label, { kind: 'workspace', id }, 'Opened in Copilot app');

  function facts(pairs) {
    const dl = h('dl', { class: 'facts' });
    for (const [k, v] of pairs) if (v) dl.append(h('dt', null, k), h('dd', null, v));
    return dl;
  }

  function renderSheet(reset) {
    const ref = stack[stack.length - 1];
    const sheet = $('sheet');
    const prevBody = sheet.querySelector('.sheet-body');
    const top = reset || !prevBody ? 0 : prevBody.scrollTop;
    const data = resolve(ref);
    if (data) ref.last = data; else if (!ref.last) return closeSheet();
    const v = data || ref.last;
    const view = ref.type === 'session' ? sessionView(v, ref) : ref.type === 'automation' ? automationView(v)
      : ref.type === 'project' ? projectView(v) : ref.type === 'quiet' ? quietView(v) : prView(v);
    if (!data) view.banner = 'This is no longer on the board. It may have been answered, finished or archived.';

    const btns = h('div', { class: 'head-btns' },
      stack.length > 1 && h('button', { class: 'icon-btn', 'aria-label': 'Back', onclick: back }, '‹'),
      h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: closeSheet }, '✕'));
    const body = h('div', { class: 'sheet-body' }, view.banner && h('p', { class: 'resolved' }, view.banner), ...view.body);
    sheet.replaceChildren(
      h('header', { class: 'sheet-head' },
        h('span', { class: `tag${view.tone ? ` is-${view.tone}` : ''}` }, view.tag),
        btns,
        h('h3', null, view.title),
        view.crumb && h('p', { class: 'crumb' }, view.crumb)),
      body,
      h('div', { class: 'sheet-side' }, view.facts, h('div', { class: 'actions' }, ...view.actions,
        h('button', { class: 'btn', onclick: closeSheet }, 'Close'))));
    body.scrollTop = top;
  }

  function chatHint(where, title) {
    return h('p', { class: 'hint' }, 'This is a chat, so Edgeboard can\u2019t open it directly. In the Copilot app, find ',
      h('b', null, title), where ? [' under ', h('b', null, where)] : '', '.');
  }

  function sessionView(s, ref) {
    const b = s.base;
    const k = s.need && KIND[s.need.kind];
    if (s.need) ref.wasNeed = true;
    const status = s.need ? (k.tone === 'red' ? 'Failed' : 'Needs you') : s.work ? 'Working' : STATUS[(s.child || {}).status] || 'Idle';
    const body = [];
    if (s.need) {
      body.push(h('p', { class: 'lead' }, k.lead), h('p', { class: 'prose' }, bullets(s.need.text)));
      if (s.need.choices && s.need.choices.length) body.push(h('ul', { class: 'choices' }, s.need.choices.map((c) => h('li', null, c))));
      if (k.tone === 'amber') body.push(h('p', { class: 'note' }, 'Answer it in the Copilot app. Edgeboard only shows it.'));
    } else if (s.work) {
      body.push(h('p', { class: 'lead' }, 'Doing now'), h('ul', { class: 'steps' },
        (s.work.steps.length ? s.work.steps : [{ ts: s.work.since, text: s.work.doing }]).map((st) => h('li', null, h('time', null, hm(st.ts)), h('span', null, st.text)))));
    } else {
      const last = (s.child && s.child.updated_at) || (s.fin && s.fin.since) || b.last_active;
      body.push(h('p', { class: 'lead' }, 'Last active'), h('p', { class: 'prose' }, last ? `${ago(last)}, at ${hm(last)}` : 'Not recently'));
    }
    if (ref.wasNeed && !s.need) body.unshift(h('p', { class: 'resolved' }, 'No longer needs you.'));
    const when = s.need ? [k.tone === 'red' ? 'Failed' : 'Waiting', since(s.need.since)] : s.work ? ['Running', since(s.work.since)] : ['Updated', ago((s.child || {}).updated_at || (s.fin || {}).since)];
    return {
      tag: s.need ? k.tag : status, tone: s.need ? k.tone : s.work ? 'cyan' : null, title: b.title, crumb: b.where,
      body,
      facts: facts([['Status', status], when, ['Model', model(b.model)], ['Repository', b.repo], ['Branch', b.branch]]),
      actions: [b.workspace_id ? workspaceButton(b.workspace_id) : chatHint(b.where, b.title)],
    };
  }

  function automationView(n) {
    return {
      tag: 'Automation failed', tone: 'red', title: n.title, crumb: 'Automations',
      body: [h('p', { class: 'lead' }, 'What went wrong'), h('p', { class: 'prose' }, n.text)],
      facts: facts([['Failed', `${since(n.since)} ago`]]),
      actions: [h('p', { class: 'hint' }, 'Open ', h('b', null, 'Automations'), ' in the Copilot app to see the run and start it again.')],
    };
  }

  function projectView(p) {
    const kids = p.children.map((c) => h('button', { class: 'row', onclick: () => openSheet({ type: 'session', id: c.id }, true) },
      h('span', { class: 'line' }, h('span', { class: 'name' }, c.title), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')),
      h('span', { class: 'meta' }, h('span', { class: `st st-${c.status}` }, STATUS[c.status]), `updated ${ago(c.updated_at)}`)));
    const outside = p.id === 'other';
    return {
      tag: outside ? 'Sessions' : 'Project', tone: null, title: p.title,
      crumb: [p.needs && `${p.needs} need${p.needs === 1 ? 's' : ''} you`, p.failed && `${p.failed} failed`, p.working && `${p.working} working`].filter(Boolean).join('  ·  ') || 'Nothing running',
      body: [h('p', { class: 'lead' }, outside ? 'Active in the last 24 hours' : 'Sessions in the last 7 days'),
        kids.length ? h('div', { class: 'kids' }, kids) : h('p', { class: 'prose' }, 'No recent sessions.')],
      facts: facts([['Today', plural(p.today, 'session', 'sessions')], ['Active', ago(p.last_active)]]),
      actions: outside ? [] : [p.workspace_id ? workspaceButton(p.workspace_id) : h('p', { class: 'hint' }, 'Projects are chats, so Edgeboard can\u2019t open them directly. Open ', h('b', null, p.title), ' from Projects in the Copilot app, or tap a session on the left.')],
    };
  }

  function quietView(list) {
    return {
      tag: 'Projects', tone: null, title: plural(list.length, 'quiet Project', 'quiet Projects'), crumb: 'No activity for 7 days or more',
      body: [h('div', { class: 'kids' }, list.map((p) => projectRow(p, { type: 'project', id: p.id }, ' in-sheet')))],
      facts: facts([]), actions: [],
    };
  }

  function prView(p) {
    const actions = [];
    if (p.url) actions.push(openButton('Open on GitHub', { kind: 'url', url: p.url }, 'Opened in your browser'));
    if (p.workspace_id) {
      const b = workspaceButton(p.workspace_id, 'Open the session');
      b.classList.remove('btn-primary');
      actions.push(b);
    }
    return {
      tag: `Pull request #${p.number}`, tone: null, title: p.title, crumb: p.repo,
      body: [h('p', { class: 'lead' }, 'Opened by'), h('p', { class: 'prose' }, p.session + (p.where ? `\n${p.where}` : '')),
        h('p', { class: 'note' }, 'Checks and reviews aren\u2019t shown here yet; open it on GitHub for those.')],
      facts: facts([['Repository', repoShort(p.repo)], ['Updated', ago(p.updated_at)], ['Session', STATUS[p.session_status]]]),
      actions,
    };
  }

  // ---------- data in ----------
  function accept(data) {
    snap = data;
    lastAt = Date.now();
    sourceError = null;
    render();
  }

  async function start() {
    const host = window.edgeboard;
    let hello = { demo: true };
    if (host) { try { hello = await host.hello(); } catch (_) {} }
    demo = !!hello.demo || !host;
    if (demo) {
      const tick = () => accept(window.EDGEBOARD_DEMO(Date.now()));
      tick();
      setInterval(tick, 20000);
    } else {
      if (hello.latest) accept(hello.latest.data);
      host.onSource((msg) => {
        if (msg.type === 'snapshot') accept(msg.data);
        else if (msg.type === 'health' && !msg.ok) { sourceError = msg.error || 'error'; render(); }
      });
      setInterval(render, 20000);
    }
    render();
    setInterval(renderRail, 1000);
  }
  start();
})();
