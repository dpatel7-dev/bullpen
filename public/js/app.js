// bullpen, the app.
//   /p/<team>[/standup|/summary|/report|/search|/settings]   one team
//   /c/<company>[/summary|/report|/search|/admin]            the whole company
// Your place on a team is kept in this browser (desk:<team>), the admin key too (admin:<company>).
// Signing in with GitHub, if the site has it set up, makes them follow you to other devices.
// (Inside, a team is still called a "pen" or a "floor"; on screen it's a team.)
import { $, esc, api, store, toast, chairMaker, copy, LOCK } from './common.js';
import { icon } from './icons.js';
import * as todayV from './views/floor.js';
import * as standupV from './views/standup.js';
import * as summaryV from './views/paper.js';
import * as reportV from './views/report.js';
import * as searchV from './views/search.js';
import * as settingsV from './views/settings.js';
import * as companyV from './views/company.js';
import * as adminV from './views/admin.js';

const S = { kind: null, slug: null, view: '', sub: null, floor: null, company: null, locked: null };
let account = null;
const seenNotes = new Set();
const params = new URLSearchParams(location.search);
const code = params.get('code');

const TEAM_VIEWS = {
  '': { label: 'Today', icon: 'today', mod: todayV },
  standup: { label: 'Standup', icon: 'standup', mod: standupV },
  summary: { label: 'Daily summary', short: 'Summary', icon: 'summary', mod: summaryV },
  report: { label: 'Weekly report', short: 'Report', icon: 'report', mod: reportV },
  search: { label: 'Search', icon: 'search', mod: searchV },
  settings: { label: 'Settings', icon: 'settings', mod: settingsV },
};
const COMPANY_VIEWS = {
  '': { label: 'Overview', icon: 'company', mod: companyV },
  summary: { label: 'Daily summary', short: 'Summary', icon: 'summary', mod: summaryV },
  report: { label: 'Weekly report', short: 'Report', icon: 'report', mod: reportV },
  search: { label: 'Search', icon: 'search', mod: searchV },
  admin: { label: 'Admin', icon: 'admin', mod: adminV },
};

function parse() {
  const m = location.pathname.match(/^\/(p|c)\/([a-z0-9-]{4,60})(?:\/([a-z]+))?(?:\/(\d{4}-\d{2}-\d{2}))?\/?$/i);
  if (!m) return null;
  const view = m[3] === 'paper' ? 'summary' : m[3] || '';
  return { kind: m[1] === 'p' ? 'pen' : 'org', slug: m[2].toLowerCase(), view, sub: m[4] || null };
}

// ---------- links you might have arrived with ----------
const first = parse();
if (first && location.hash.startsWith('#desk=') && first.kind === 'pen') {
  const [id, key] = location.hash.slice(6).split('.');
  if (id && /^[a-f0-9]{32,64}$/.test(key || '')) store.set('desk:' + first.slug, { id: +id, key });
}
if (first && location.hash.startsWith('#admin=') && first.kind === 'org') {
  const key = location.hash.slice(7);
  if (/^[a-f0-9]{32,64}$/.test(key)) store.set('admin:' + first.slug, key);
}
const flags = { signin: params.get('signin'), fresh: params.get('new'), tryit: params.get('try') };
if (location.hash || [...params.keys()].some((k) => ['signin', 'new', 'try'].includes(k))) {
  ['signin', 'new', 'try'].forEach((k) => params.delete(k));
  history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : ''));
}
const SIGNIN = { off: 'GitHub sign-in isn’t set up on this site yet. Your personal link still works.', failed: 'GitHub sign-in didn’t work. Please try again in a minute.', cancelled: 'Sign-in cancelled.' };
if (flags.signin && SIGNIN[flags.signin]) setTimeout(() => toast(SIGNIN[flags.signin], 4200), 600);

// ---------- the bell (a soft "ding" when someone finishes something) ----------
let audio = null;
const bellOn = () => store.get('bell') !== 'off';
function bell() {
  if (!bellOn()) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime, out = audio.createGain();
    out.gain.value = 0.14; out.connect(audio.destination);
    for (const [f, a, d] of [[1568, 1, 1.4], [2349, 0.45, 0.9], [3951, 0.18, 0.35]]) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.05);
    }
  } catch {}
}

// what the views can ask of the app
const app = {
  go, refresh, bell, bellOn, join,
  toggleBell() { store.set('bell', bellOn() ? 'off' : 'on'); if (bellOn()) bell(); },
  account: () => account,
  seen: (id) => seenNotes.add(id),
  summaryUnread: () => S.kind === 'pen' && !!S.floor && store.get('read:' + S.slug) !== S.floor.today && !!S.floor.paper,
  markRead() { document.querySelectorAll('[data-unread]').forEach((d) => d.remove()); },
  snapshot: () => (S.floor ? todayV.snapshot(S, app) : null),
  showAdminLink,
  shell,
};

// ---------- loading ----------
async function load(force = false) {
  const r = parse();
  if (!r) return gone('That address doesn’t lead anywhere.');
  if (/\/paper(\/|$)/.test(location.pathname)) history.replaceState(null, '', location.pathname.replace('/paper', '/summary') + location.search);
  const changed = r.kind !== S.kind || r.slug !== S.slug;
  if (changed) { todayV.destroy(); S.floor = null; S.company = null; seenNotes.clear(); }
  Object.assign(S, r);
  S.locked = null;
  try {
    if (r.kind === 'pen' && (changed || force || !S.floor)) {
      S.floor = await api('/pens/' + r.slug);
      S.floor.notes.forEach((n) => seenNotes.add(n.id));
      // a saved place that doesn't exist any more (they left, or an admin removed them)
      if (S.floor.you == null && store.get('desk:' + r.slug)) store.set('desk:' + r.slug, null);
    }
    if (r.kind === 'org' && (changed || force || !S.company)) S.company = await api('/orgs/' + r.slug);
  } catch (e) {
    if (e.status === 404) return gone(r.kind === 'pen' ? 'There’s no team here. The link might be cut short.' : 'There’s no company here.');
    if (e.status === 403 && e.data) { S.locked = e.data; shell(); return lockedScreen(); }
    $('#view').innerHTML = `<div class="empty"><b>That didn't load.</b> ${esc(e.message)} <button class="btn small ghost" type="button" onclick="location.reload()">Try again</button></div>`;
    return;
  }
  shell();
  show();
}

function gone(msg) {
  $('#head').hidden = true;
  $('#sidenav').innerHTML = '';
  $('#view').innerHTML = `<div class="empty"><b>${esc(msg)}</b> <a href="/">Go to the front page</a>.</div>`;
}

// ---------- the menu, the header and the phone tab bar ----------
function teamsNow() {
  if (S.kind === 'org' && S.company) return { org: S.company.org, teams: S.company.floors.map((f) => ({ ...f, stuck: f.lamps ? f.lamps.stuck : 0 })), admin: S.company.admin };
  if (S.floor && S.floor.org) return { org: S.floor.org, teams: S.floor.floors.map((f) => ({ ...f, visible: true })), admin: S.floor.admin };
  if (S.locked && S.locked.org) return { org: S.locked.org, teams: [], admin: false };
  return { org: null, teams: [], admin: false };
}

function shell() {
  const { org, teams, admin } = teamsNow();
  const views = S.kind === 'pen' ? TEAM_VIEWS : COMPANY_VIEWS;
  const base = `/${S.kind === 'pen' ? 'p' : 'c'}/${S.slug}`;
  const visibleViews = Object.entries(views).filter(([k]) => k !== 'admin' || (S.company && S.company.admin));
  const teamName = S.floor ? S.floor.pen.name : S.locked?.pen?.name || '';
  const elsewhere = (account?.desks || []).filter((d) => !org || d.org !== org.slug);
  const navItem = (k, v) => `<li><a href="${base}${k ? '/' + k : ''}" data-nav ${S.view === k ? 'aria-current="page"' : ''}>${icon(v.icon)}<span class="lbl">${v.label}</span>${k === 'summary' && app.summaryUnread() ? '<span class="new" data-unread title="New today"></span>' : ''}</a></li>`;

  $('#sidenav').innerHTML = `
    ${org ? `<ul class="nav"><li><a href="/c/${org.slug}" data-nav ${S.kind === 'org' && !S.view ? 'aria-current="page"' : ''}>${icon('company')}<span class="lbl">${esc(org.name)}</span></a></li></ul>` : ''}
    ${!S.locked ? `<p class="navh">${S.kind === 'pen' ? esc(teamName) : 'Company'}</p><ul class="nav">${visibleViews.map(([k, v]) => navItem(k, v)).join('')}</ul>` : ''}
    ${teams.length ? `<p class="navh">Teams</p><ul class="nav">${teams.map((f) => f.visible === false
      ? `<li><span class="off"><span class="team-dot"></span><span class="lbl">${esc(f.name)}</span>${LOCK}</span></li>`
      : `<li><a href="/p/${f.slug}" data-nav ${S.kind === 'pen' && S.slug === f.slug ? 'aria-current="page"' : ''}><span class="team-dot"></span><span class="lbl">${esc(f.name)}</span>${f.locked ? LOCK : ''}${f.stuck ? `<span class="count" title="${f.stuck} stuck">${f.stuck}</span>` : ''}</a></li>`).join('')}</ul>` : ''}
    ${admin && org ? `<button class="navadd" type="button" data-act="addteam">${icon('plus')}Add a team</button>` : ''}
    ${elsewhere.length ? `<p class="navh">Your other teams</p><ul class="nav">${elsewhere.slice(0, 8).map((d) => `<li><a href="/p/${d.slug}" data-nav><span class="team-dot"></span><span class="lbl">${esc(d.floor)}</span></a></li>`).join('')}</ul>` : ''}`;
  sideFoot();

  // the header: where you are, and what this page is
  const head = $('#head');
  head.hidden = false;
  const v = views[S.view] || views[''];
  const dateLine = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  if (S.kind === 'pen') {
    const title = S.view ? v.label : teamName;
    $('#where').innerHTML = S.view
      ? `${org ? `<a href="/c/${org.slug}" data-nav>${esc(org.name)}</a><span aria-hidden="true">›</span>` : ''}<a href="${base}" data-nav>${esc(teamName)}</a>`
      : `${org ? `<a href="/c/${org.slug}" data-nav>${esc(org.name)}</a><span class="sep" aria-hidden="true">·</span>` : ''}<span>${esc(dateLine)}</span>`;
    $('#title').textContent = title;
    document.title = `${title}${S.view ? ' · ' + teamName : ''} · bullpen`;
  } else {
    const name = S.company ? S.company.org.name : S.locked?.name || '';
    $('#where').innerHTML = S.view ? `<a href="${base}" data-nav>${esc(name)}</a>` : `<span>${esc(dateLine)}</span>`;
    $('#title').textContent = S.view ? v.label : name;
    document.title = `${S.view ? v.label + ' · ' : ''}${name} · bullpen`;
  }
  $('#headacts').innerHTML = S.kind === 'pen' && S.floor ? `<button class="btn ghost" type="button" data-act="invite">${icon('invite')}<span class="lbl">Invite people</span></button>` : '';

  // the bar along the bottom of a phone
  const tabs = S.locked ? [] : S.kind === 'pen' ? ['', 'standup', 'summary', 'report'] : ['', 'summary', 'report', 'search'];
  $('#tabbar').innerHTML = tabs.map((k) => `<a href="${base}${k ? '/' + k : ''}" data-nav ${S.view === k ? 'aria-current="page"' : ''}>${icon(views[k].icon)}${views[k].short || views[k].label}</a>`).join('')
    + `<button type="button" data-act="menu">${icon('menu')}More</button>`;
}

function sideFoot() {
  const look = document.documentElement.getAttribute('data-look');
  const ret = encodeURIComponent(location.pathname + location.search);
  $('#sidefoot').innerHTML = `
    ${account?.user ? `<div class="acct">${account.user.avatar_url ? `<img src="${esc(account.user.avatar_url)}&s=48" alt="" width="26" height="26">` : ''}<span>@${esc(account.user.login)}</span><button type="button" class="linkish" data-act="signout">Sign out</button></div>`
      : account?.github ? `<a class="btn ghost small" href="/api/auth/github?return=${ret}">Sign in with GitHub</a>` : ''}
    <div class="look" role="group" aria-label="Light or dark"><button type="button" data-look="light" aria-pressed="${look === 'light'}">Light</button><button type="button" data-look="dark" aria-pressed="${look === 'dark'}">Dark</button></div>`;
}

// ---------- the pages ----------
function freshView() {
  const old = $('#view');
  const v = old.cloneNode(false);
  old.replaceWith(v);
  return v;
}

function show() {
  const views = S.kind === 'pen' ? TEAM_VIEWS : COMPANY_VIEWS;
  const entry = views[S.view];
  if (!entry) return go(`/${S.kind === 'pen' ? 'p' : 'c'}/${S.slug}`, true);
  if (S.kind !== 'pen' || S.view !== '') todayV.destroy();
  if (S.view !== 'settings') settingsV.destroy();
  closeMenu();
  entry.mod.render(freshView(), S, app);
}

function go(path, replace = false) {
  if (path === location.pathname + location.search && !replace) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  load();
  scrollTo({ top: 0 });
}
addEventListener('popstate', () => load());

// ---------- getting in ----------
function lockedScreen() {
  const el = freshView();
  const L = S.locked;
  const gh = account?.github && !account?.user;
  if (S.kind === 'org') {
    el.innerHTML = `<div class="lockedscreen card">${LOCK}<h2>This page is for people at ${esc(L.name || 'this company')}</h2>
      <p>Open the link to your team, and this page opens too.${gh ? ' Or sign in with GitHub if that’s how you joined.' : ''}</p>
      ${gh ? `<a class="btn" href="/api/auth/github?return=${encodeURIComponent(location.pathname)}">Sign in with GitHub</a>` : ''}</div>`;
    return;
  }
  el.innerHTML = `<div class="lockedscreen card">${LOCK}<h2>${esc(L.pen.name)} is a private team</h2>
    <p>${L.people ? `${L.people} ${L.people === 1 ? 'person is' : 'people are'} on it. ` : ''}To join, you need the invite link from one of them${L.org ? ` or from an admin at ${esc(L.org.name)}` : ''}.</p>
    <form id="codeform" class="inline"><label class="field grow">Invite code<input name="code" value="${esc(code || '')}" autocomplete="off" placeholder="8 letters and numbers" required></label><button class="btn" type="submit">Join the team</button></form>
    ${gh ? `<p class="quiet">Already on this team? <a href="/api/auth/github?return=${encodeURIComponent(location.pathname)}">Sign in with GitHub</a>.</p>` : ''}</div>`;
  $('#codeform', el).addEventListener('submit', (e) => { e.preventDefault(); join(e.target.code.value.trim().toLowerCase()); });
  if (code && !$('#modal').innerHTML) join(code);
}

function join(withCode = code) {
  const where = S.floor ? S.floor.pen.name : S.locked?.pen?.name || 'this team';
  const n = S.floor ? S.floor.members.filter((m) => !m.bot).length : S.locked?.people || 0;
  const gh = account?.github && !account?.user;
  chairMaker($('#modal'), {
    title: `Join ${where}`,
    sub: n ? `${n} ${n === 1 ? 'person is' : 'people are'} already here. Type your name and you're in.` : 'You’re the first one here. Type your name and you’re in.',
    name: account?.user ? (account.user.name || account.user.login) : '',
    extra: gh ? `<p class="ghline">Have a GitHub account? <a href="/api/auth/github?return=${encodeURIComponent(location.pathname + (withCode ? '?code=' + withCode : ''))}">Sign in first</a> and you can use bullpen on any device.</p>` : '',
    button: 'Join the team',
    onSubmit: async ({ name, look }) => {
      if (!name) throw new Error('Type your name so people know who you are.');
      const out = await api(`/pens/${S.slug}/members`, { method: 'POST', body: { name, look, code: withCode || undefined } });
      store.set('desk:' + S.slug, { id: out.member.id, key: out.key });
      $('#modal').innerHTML = '';
      if (code) { params.delete('code'); history.replaceState(null, '', location.pathname); }
      await load(true);
      toast(`Welcome, ${name}! Start by setting your status.`, 4000);
    },
  });
}

function welcome() {
  const org = S.floor && S.floor.org;
  const key = org ? store.get('admin:' + org.slug) : null;
  const invite = `${location.origin}/p/${S.slug}`;
  const admin = key ? `${location.origin}/c/${org.slug}#admin=${key}` : null;
  const host = $('#modal');
  host.innerHTML = `<div class="join" role="dialog" aria-modal="true" aria-labelledby="w-t"><div class="sheet">
    <h2 id="w-t">You're all set</h2>
    <p class="sub">Two links to keep. You can find both again in Settings.</p>
    <p class="lbl">1. The invite link: send this to your team</p>
    <div class="copyrow"><input readonly value="${esc(invite)}" aria-label="Invite link"><button class="btn small" type="button" data-copy="${esc(invite)}" data-msg="Invite link copied. Paste it into an email or chat to your team.">Copy</button></div>
    ${admin ? `<p class="lbl">2. Your admin link: keep this one private</p>
    <div class="copyrow"><input readonly type="password" value="${esc(admin)}" aria-label="Admin link"><button class="btn small ghost" type="button" data-copy="${esc(admin)}" data-msg="Admin link copied. Save it somewhere safe, like a password manager.">Copy</button></div>
    <p class="quiet">It lets you add teams, make them private and manage people, from any device.</p>` : ''}
    <div class="actions"><button class="btn" type="button" data-close>Done</button></div></div></div>`;
  host.querySelector('[data-close]').onclick = () => { host.innerHTML = ''; };
  host.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copy(b.dataset.copy, b.dataset.msg)));
}

function showAdminLink(key) {
  const host = $('#modal');
  const link = `${location.origin}/c/${S.slug}#admin=${key}`;
  host.innerHTML = `<div class="join" role="dialog" aria-modal="true"><div class="sheet"><h2>Your new admin link</h2>
    <p class="sub">The old one doesn't work any more. This browser remembers the new one. Copy it somewhere safe for your other devices.</p>
    <div class="copyrow"><input readonly value="${esc(link)}" aria-label="Admin link"><button class="btn small" type="button" data-copy>Copy</button></div>
    <div class="actions"><button class="btn ghost" type="button" data-close>Done</button></div></div></div>`;
  host.querySelector('[data-copy]').onclick = () => copy(link, 'Admin link copied.');
  host.querySelector('[data-close]').onclick = () => { host.innerHTML = ''; };
}

async function addTeam() {
  const { org } = teamsNow();
  const name = prompt('What is the new team called? (for example: Design, Support, Sales)');
  if (!name || !name.trim()) return;
  try {
    const out = await api(`/orgs/${org.slug}/floors`, { method: 'POST', body: { name: name.trim() } });
    toast('Team added. Join it, then send its invite link around.');
    go(`/p/${out.floor.slug}`);
  } catch (e) { toast(e.message); }
}

// ---------- staying up to date ----------
async function refresh() {
  if (!S.slug || S.locked) return;
  try {
    if (S.kind === 'pen') {
      const next = await api('/pens/' + S.slug);
      const fresh = next.notes.filter((n) => !seenNotes.has(n.id));
      const known = seenNotes.size > 0;
      S.floor = next;
      for (const n of fresh) {
        seenNotes.add(n.id);
        if (known && n.kind === 'shipped' && n.member_id !== next.you) {
          todayV.ding(n.member_id); bell();
          const who = next.members.find((m) => m.id === n.member_id);
          toast(who && who.bot ? n.body : `${who ? who.name : 'Someone'} finished: ${n.body}`);
        }
      }
      shell();
      if (S.view === '') todayV.update(S);
    } else {
      S.company = await api('/orgs/' + S.slug);
      shell();
      if (S.view === '') companyV.render(freshView(), S, app);
    }
  } catch {}
}
setInterval(() => { if (!document.hidden && !document.querySelector('.join')) refresh(); }, 10000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

// ---------- clicks anywhere ----------
function openMenu(open) { document.body.classList.toggle('menu-open', open); $('#scrim').hidden = !open; $('#menu').setAttribute('aria-expanded', String(open)); }
function closeMenu() { openMenu(false); }
document.addEventListener('click', async (e) => {
  const a = e.target.closest('a[data-nav]');
  if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && a.origin === location.origin) { e.preventDefault(); go(a.pathname + a.search); return; }
  const b = e.target.closest('[data-act], [data-look], #menu, #scrim');
  if (!b) return;
  if (b.id === 'menu' || b.dataset.act === 'menu') return openMenu(!document.body.classList.contains('menu-open'));
  if (b.id === 'scrim') return closeMenu();
  if (b.dataset.look) { document.documentElement.setAttribute('data-look', b.dataset.look); try { localStorage.setItem('bullpen-look', b.dataset.look); } catch {} sideFoot(); return; }
  const act = b.dataset.act;
  if (act === 'invite') copy(`${location.origin}/p/${S.slug}${S.floor.pen.invite ? '?code=' + S.floor.pen.invite : ''}`, S.floor.pen.locked ? 'Invite link copied. It has the team’s code in it, so only send it to people who should join.' : 'Invite link copied. Paste it into an email or chat to your team.');
  if (act === 'signout') { await api('/auth/logout', { method: 'POST' }).catch(() => {}); location.reload(); }
  if (act === 'addteam') addTeam();
});

// ---------- off we go ----------
api('/auth/me').then((me) => { account = me; if (S.slug) { shell(); if (S.locked) lockedScreen(); } }).catch(() => {});
load().then(() => {
  if (S.kind !== 'pen' || !S.floor) return;
  if (flags.fresh) welcome();
  if (S.floor.you == null && !S.locked && !$('#modal').innerHTML) join();
  if (flags.tryit) setTimeout(() => toast('Welcome to the pretend company. Set your status, post an update, and look around: everything works.', 6500), 900);
});
