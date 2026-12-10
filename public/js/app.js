// bullpen, the app: a company's floors, and everything on them.
//   /p/<floor>[/standup|/paper|/report|/search|/settings]   a floor
//   /c/<company>[/paper|/report|/search|/admin]             a company
// Desk keys live in this browser (desk:<floor>), admin keys too (admin:<company>); a GitHub
// sign-in, if the site has one set up, makes desks follow you to other devices.
import { $, esc, api, store, toast, chairMaker, copy, LOCK } from './common.js';
import { LAMP } from './floor.js';
import * as floorV from './views/floor.js';
import * as standupV from './views/standup.js';
import * as paperV from './views/paper.js';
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

const PEN_VIEWS = { '': ['Floor', floorV], standup: ['Standup', standupV], paper: ['Paper', paperV], report: ['Weekly report', reportV], search: ['Search', searchV], settings: ['Settings', settingsV] };
const ORG_VIEWS = { '': ['Overview', companyV], paper: ['Company paper', paperV], report: ['Weekly report', reportV], search: ['Search', searchV], admin: ['Admin', adminV] };

function parse() {
  const m = location.pathname.match(/^\/(p|c)\/([a-z0-9-]{4,60})(?:\/([a-z]+))?(?:\/(\d{4}-\d{2}-\d{2}))?\/?$/i);
  return m ? { kind: m[1] === 'p' ? 'pen' : 'org', slug: m[2].toLowerCase(), view: m[3] || '', sub: m[4] || null } : null;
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
const SIGNIN = { ok: null, off: 'GitHub sign-in isn’t set up on this bullpen yet. Your desk link still works.', failed: 'GitHub sign-in didn’t work. Try again in a minute.', cancelled: 'Sign-in cancelled.' };
if (flags.signin && SIGNIN[flags.signin]) setTimeout(() => toast(SIGNIN[flags.signin], 4200), 600);

// ---------- the bell ----------
let audio = null;
const bellOn = () => store.get('bell') !== 'off';
function bell() {
  if (!bellOn()) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime, out = audio.createGain();
    out.gain.value = 0.16; out.connect(audio.destination);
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
  paperUnread: () => S.kind === 'pen' && !!S.floor && store.get('read:' + S.slug) !== S.floor.today && !!(S.floor.paper || S.floor.notes.length),
  markRead() { const d = document.querySelector('.tabs .dot'); if (d) d.remove(); },
  snapshot: () => (S.floor ? floorV.snapshot(S, app) : null),
  showAdminLink,
};

// ---------- loading ----------
async function load(force = false) {
  const r = parse();
  if (!r) return gone('That address doesn’t lead anywhere.');
  const changed = r.kind !== S.kind || r.slug !== S.slug;
  if (changed) { floorV.destroy(); S.floor = null; S.company = null; seenNotes.clear(); }
  Object.assign(S, r);
  S.locked = null;
  try {
    if (r.kind === 'pen' && (changed || force || !S.floor)) {
      S.floor = await api('/pens/' + r.slug);
      S.floor.notes.forEach((n) => seenNotes.add(n.id));
      // a desk key that doesn't sit anywhere any more (left, or removed by an admin)
      if (S.floor.you == null && store.get('desk:' + r.slug)) store.set('desk:' + r.slug, null);
    }
    if (r.kind === 'org' && (changed || force || !S.company)) S.company = await api('/orgs/' + r.slug);
  } catch (e) {
    if (e.status === 404) return gone(r.kind === 'pen' ? 'There’s no floor here. The link might be cut short.' : 'There’s no company here.');
    if (e.status === 403 && e.data) { S.locked = e.data; shell(); return lockedScreen(); }
    $('#view').innerHTML = `<div class="empty"><b>The office didn't open.</b> ${esc(e.message)} <button class="btn small ghost" type="button" onclick="location.reload()">Try again</button></div>`;
    return;
  }
  shell();
  show();
}

function gone(msg) {
  $('#head').hidden = true;
  $('#sidenav').innerHTML = '';
  $('#view').innerHTML = `<div class="empty"><b>${esc(msg)}</b> <a href="/">Back to the front page</a>.</div>`;
}

// ---------- the sidebar and the header ----------
function floorsNow() {
  if (S.kind === 'org' && S.company) return { org: S.company.org, floors: S.company.floors.map((f) => ({ ...f, stuck: f.lamps ? f.lamps.stuck : 0 })), admin: S.company.admin };
  if (S.floor && S.floor.org) return { org: S.floor.org, floors: S.floor.floors.map((f) => ({ ...f, visible: true })), admin: S.floor.admin };
  if (S.locked && S.locked.org) return { org: S.locked.org, floors: [], admin: false };
  return { org: null, floors: [], admin: false };
}

function shell() {
  const { org, floors, admin } = floorsNow();
  const here = (k, slug) => S.kind === k && S.slug === slug;
  const elsewhere = (account?.desks || []).filter((d) => !org || d.org !== org.slug);
  $('#sidenav').innerHTML = `
    ${org ? `<a class="coname" href="/c/${org.slug}" data-nav ${here('org', org.slug) && !S.view ? 'aria-current="page"' : ''}><small>Company</small>${esc(org.name)}</a>` : ''}
    ${floors.length ? `<p class="navh">Floors</p><ul class="floornav">${floors.map((f) => f.visible === false
      ? `<li><span class="fl off">${LOCK}${esc(f.name)}</span></li>`
      : `<li><a class="fl" href="/p/${f.slug}" data-nav ${here('pen', f.slug) ? 'aria-current="page"' : ''}><i style="--lc:${f.stuck ? LAMP.stuck : 'transparent'}" title="${f.stuck ? f.stuck + ' stuck' : ''}"></i>${f.locked ? LOCK : ''}<span>${esc(f.name)}</span>${f.mine ? '' : '<small>visit</small>'}</a></li>`).join('')}</ul>` : ''}
    ${admin && org ? `<button class="navadd" type="button" data-act="addfloor">+ Add a floor</button>` : ''}
    ${elsewhere.length ? `<p class="navh">Elsewhere</p><ul class="floornav">${elsewhere.slice(0, 8).map((d) => `<li><a class="fl" href="/p/${d.slug}" data-nav><i></i><span>${esc(d.floor)}</span><small>${esc(d.org_name || '')}</small></a></li>`).join('')}</ul>` : ''}`;
  sideFoot();

  const head = $('#head');
  head.hidden = false;
  const views = S.kind === 'pen' ? PEN_VIEWS : ORG_VIEWS;
  const name = S.kind === 'pen' ? (S.floor ? S.floor.pen.name : S.locked?.pen?.name || '') : (S.company ? S.company.org.name : S.locked?.name || '');
  document.title = `${name} · bullpen`;
  $('#title').textContent = name;
  const crumb = $('#crumb');
  if (S.kind === 'pen' && org) { crumb.hidden = false; crumb.href = `/c/${org.slug}`; crumb.dataset.nav = ''; crumb.textContent = org.name; } else crumb.hidden = true;
  const base = `/${S.kind === 'pen' ? 'p' : 'c'}/${S.slug}`;
  const showTabs = !S.locked;
  $('#tabs').innerHTML = showTabs ? Object.entries(views).filter(([k]) => k !== 'admin' || (S.company && S.company.admin))
    .map(([k, [label]]) => `<a href="${base}${k ? '/' + k : ''}" data-nav ${S.view === k ? 'aria-current="page"' : ''}>${k === 'paper' && app.paperUnread() ? '<span class="dot"></span>' : ''}${label}</a>`).join('') : '';
  $('#headacts').innerHTML = S.kind === 'pen' && S.floor ? `<button class="btn small ghost" type="button" data-act="invite">Invite</button>` : '';
}

function sideFoot() {
  const look = document.documentElement.getAttribute('data-look');
  const ret = encodeURIComponent(location.pathname + location.search);
  $('#sidefoot').innerHTML = `
    ${account?.user ? `<div class="acct">${account.user.avatar_url ? `<img src="${esc(account.user.avatar_url)}&s=48" alt="" width="24" height="24">` : ''}<span>@${esc(account.user.login)}</span><button type="button" class="linkish" data-act="signout">Sign out</button></div>`
      : account?.github ? `<a class="btn small ghost gh" href="/api/auth/github?return=${ret}">Sign in with GitHub</a>` : ''}
    <div class="look" role="group" aria-label="Day or night"><button type="button" data-look="light" aria-pressed="${look === 'light'}">Day</button><button type="button" data-look="dark" aria-pressed="${look === 'dark'}">Night</button></div>`;
}

// ---------- the views ----------
function freshView() {
  const old = $('#view');
  const v = old.cloneNode(false);
  old.replaceWith(v);
  return v;
}

function show() {
  const views = S.kind === 'pen' ? PEN_VIEWS : ORG_VIEWS;
  const entry = views[S.view];
  if (!entry) return go(`/${S.kind === 'pen' ? 'p' : 'c'}/${S.slug}`, true);
  if (S.kind !== 'pen' || S.view !== '') floorV.destroy();
  closeMenu();
  const el = freshView();
  entry[1].render(el, S, app);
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
  if (S.kind === 'org') {
    el.innerHTML = `<div class="lockedscreen">${LOCK}<h2>${esc(L.name || 'This company')} is for the people who work there</h2>
      <p>Open the link to your floor, and this page opens too.${account?.github && !account.user ? ' Or sign in with GitHub, if that’s how you joined.' : ''}</p>
      ${account?.github && !account?.user ? `<a class="btn" href="/api/auth/github?return=${encodeURIComponent(location.pathname)}">Sign in with GitHub</a>` : ''}</div>`;
    return;
  }
  el.innerHTML = `<div class="lockedscreen">${LOCK}<h2>${esc(L.pen.name)} is a private floor</h2>
    <p>${L.people ? `${L.people} ${L.people === 1 ? 'person works' : 'people work'} here. ` : ''}You need the invite link from one of them${L.org ? `, or an admin at ${esc(L.org.name)}` : ''}.</p>
    <form id="codeform" class="inline"><label class="field grow">Invite code<input name="code" value="${esc(code || '')}" autocomplete="off" placeholder="8 letters and numbers" required></label><button class="btn" type="submit"><span class="gem"></span>Pull up a chair</button></form>
    ${account?.github && !account?.user ? `<p class="quiet">Already have a desk here? <a href="/api/auth/github?return=${encodeURIComponent(location.pathname)}">Sign in with GitHub</a>.</p>` : ''}</div>`;
  $('#codeform', el).addEventListener('submit', (e) => { e.preventDefault(); join(e.target.code.value.trim().toLowerCase()); });
  if (code && !$('#modal').innerHTML) join(code);
}

function join(withCode = code) {
  const where = S.floor ? S.floor.pen.name : S.locked?.pen?.name || 'this floor';
  const n = S.floor ? S.floor.members.filter((m) => !m.bot).length : S.locked?.people || 0;
  const gh = account?.github && !account?.user;
  chairMaker($('#modal'), {
    title: 'Pull up a chair',
    sub: `You're joining ${where}. ${n ? n + (n === 1 ? ' person is' : ' people are') + ' already here.' : 'You’re the first one in.'}`,
    name: account?.user ? (account.user.name || account.user.login) : '',
    extra: gh ? `<p class="ghline"><a href="/api/auth/github?return=${encodeURIComponent(location.pathname + (withCode ? '?code=' + withCode : ''))}">Sign in with GitHub first</a> and your desk follows you to any device.</p>` : '',
    button: 'Take a desk',
    onSubmit: async ({ name, look }) => {
      if (!name) throw new Error('Pick a name so people know whose desk it is.');
      const out = await api(`/pens/${S.slug}/members`, { method: 'POST', body: { name, look, code: withCode || undefined } });
      store.set('desk:' + S.slug, { id: out.member.id, key: out.key });
      $('#modal').innerHTML = '';
      if (code) { params.delete('code'); history.replaceState(null, '', location.pathname); }
      await load(true);
      toast(`Welcome to the floor, ${name}. Set your lamp so people know how you are.`, 4000);
    },
  });
}

function welcome() {
  const org = S.floor && S.floor.org;
  const key = org ? store.get('admin:' + org.slug) : null;
  const invite = `${location.origin}/p/${S.slug}`;
  const host = $('#modal');
  host.innerHTML = `<div class="join" role="dialog" aria-modal="true" aria-labelledby="w-t"><div class="glass welcome">
    <h2 id="w-t">You're in. Two links to keep.</h2>
    <p class="sub">Send the first one to your team. Keep the second one to yourself.</p>
    <p class="lbl">Invite link, for your team</p>
    <div class="copyrow"><input readonly value="${esc(invite)}"><button class="btn small" type="button" data-copy="${esc(invite)}" data-msg="Invite link copied.">Copy</button></div>
    ${key ? `<p class="lbl">Admin link, just for you</p>
    <div class="copyrow"><input readonly type="password" value="${esc(`${location.origin}/c/${org.slug}#admin=${key}`)}"><button class="btn small ghost" type="button" data-copy="${esc(`${location.origin}/c/${org.slug}#admin=${key}`)}" data-msg="Admin link copied. Put it somewhere safe.">Copy</button></div>
    <p class="quiet">It opens the admin page from any device: add floors, make them private, remove people. This browser remembers it already.</p>` : ''}
    <button class="btn" type="button" data-close><span class="gem"></span>Got it</button></div></div>`;
  host.querySelector('[data-close]').onclick = () => { host.innerHTML = ''; };
  host.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copy(b.dataset.copy, b.dataset.msg)));
}

function showAdminLink(key) {
  const host = $('#modal');
  const link = `${location.origin}/c/${S.slug}#admin=${key}`;
  host.innerHTML = `<div class="join" role="dialog" aria-modal="true"><div class="glass welcome"><h2>Your new admin link</h2>
    <p class="sub">The old one doesn't work any more. This browser remembers the new one; copy it somewhere safe for your other devices.</p>
    <div class="copyrow"><input readonly value="${esc(link)}"><button class="btn small" type="button" data-copy>Copy</button></div>
    <button class="btn ghost" type="button" data-close>Done</button></div></div>`;
  host.querySelector('[data-copy]').onclick = () => copy(link, 'Admin link copied.');
  host.querySelector('[data-close]').onclick = () => { host.innerHTML = ''; };
}

async function addFloor() {
  const { org } = floorsNow();
  const name = prompt('Name the new floor (a team, a project, a department)');
  if (!name || !name.trim()) return;
  try {
    const out = await api(`/orgs/${org.slug}/floors`, { method: 'POST', body: { name: name.trim() } });
    toast('Floor added. Pull up a chair, then send its invite link around.');
    go(`/p/${out.floor.slug}`);
  } catch (e) { toast(e.message); }
}

// ---------- staying live ----------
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
          floorV.ding(n.member_id); bell();
          const who = next.members.find((m) => m.id === n.member_id);
          toast(who && who.bot ? n.body : `${who ? who.name : 'Someone'} shipped: ${n.body}`);
        }
      }
      shell();
      if (S.view === '') floorV.update(S);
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
function closeMenu() { document.body.classList.remove('menu-open'); $('#scrim').hidden = true; $('#menu').setAttribute('aria-expanded', 'false'); }
document.addEventListener('click', async (e) => {
  const a = e.target.closest('a[data-nav]');
  if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && a.origin === location.origin) { e.preventDefault(); go(a.pathname + a.search); return; }
  const b = e.target.closest('[data-act], [data-look], #menu, #scrim');
  if (!b) return;
  if (b.id === 'menu') { const open = !document.body.classList.contains('menu-open'); document.body.classList.toggle('menu-open', open); $('#scrim').hidden = !open; b.setAttribute('aria-expanded', String(open)); return; }
  if (b.id === 'scrim') return closeMenu();
  if (b.dataset.look) { document.documentElement.setAttribute('data-look', b.dataset.look); try { localStorage.setItem('bullpen-look', b.dataset.look); } catch {} sideFoot(); return; }
  const act = b.dataset.act;
  if (act === 'invite') copy(`${location.origin}/p/${S.slug}${S.floor.pen.invite ? '?code=' + S.floor.pen.invite : ''}`, S.floor.pen.locked ? 'Invite link copied. It has the code in it, so only send it to people who should join.' : 'Floor link copied. Send it to your team.');
  if (act === 'signout') { await api('/auth/logout', { method: 'POST' }).catch(() => {}); location.reload(); }
  if (act === 'addfloor') addFloor();
});

// ---------- off we go ----------
api('/auth/me').then((me) => { account = me; if (S.slug) { shell(); if (S.locked) lockedScreen(); } }).catch(() => {});
load().then(() => {
  if (S.kind !== 'pen' || !S.floor) return;
  if (flags.fresh) welcome();
  if (S.floor.you == null && !S.locked && !$('#modal').innerHTML) join();
  if (flags.tryit) {
    go(`/p/${S.slug}/paper`, true);
    setTimeout(() => toast('This is the pretend team’s paper, written from their notes. Look around: the floor, the standup, the weekly report, and the company page.', 6500), 900);
  }
});
