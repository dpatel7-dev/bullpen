// The floor: the office, your desk bar, the composer, the notes, and what needs a hand.
import { Floor, LAMP, teamClock } from '../floor.js';
import { $, esc, api, toast, headCanvas, plates, KINDS, STATUS, dayOf, timeOf, niceDay } from '../common.js';

let floor = null;          // the pixel office (kept while you stay on this floor)
let floorSlug = null;
let composeKind = 'shipped';
const mentions = new Set();
let app = null;

export function destroy() { if (floor) { floor.destroy(); floor = null; floorSlug = null; } }

const name = (S, id) => (S.floor.members.find((m) => m.id === id) || {}).name || 'Someone';
const memberOf = (S, id) => S.floor.members.find((m) => m.id === id);

function floorData(S) {
  const tz = S.floor.pen.tz;
  const helps = [];
  for (const n of S.floor.notes) {
    if (n.resolved_at || n.kind !== 'stuck') continue;
    for (const h of n.helpers || []) helps.push({ from: h, to: n.member_id, kind: 'offer' });
    if (!(n.helpers || []).length && n.suggest && n.suggest.member_id) helps.push({ from: n.suggest.member_id, to: n.member_id, kind: 'ai' });
  }
  return {
    tz, seed: S.slug, helps,
    members: S.floor.members.map((m) => ({ ...m, you: m.id === S.floor.you })),
    shippedToday: S.floor.notes.filter((n) => n.kind === 'shipped' && dayOf(n.created_at, tz) === S.floor.today).length,
    paperWaiting: app.paperUnread(),
  };
}

export function render(el, S, a) {
  app = a;
  const sitting = S.floor.you != null;
  el.innerHTML = `
    <section class="floorview">
      <div class="stage floorstage" id="stage"><canvas id="floorcanvas" role="img" aria-label="${esc(S.floor.pen.name)}, drawn as a pixel office"></canvas><div class="tip" hidden></div></div>
      ${sitting ? '<div class="deskbar" id="deskbar"></div>' : ''}
      <div class="floorgrid">
        <div class="maincol">
          ${sitting ? '<form class="composer" id="compose" autocomplete="off"></form>' : `<div class="sitdown"><p>You're looking at <b>${esc(S.floor.pen.name)}</b>. Pull up a chair to set your lamp and post.</p><button class="btn small" type="button" data-act="join"><span class="gem"></span>Pull up a chair</button></div>`}
          <div class="feed" id="feed" aria-live="polite"></div>
        </div>
        <aside class="aside" id="aside"></aside>
      </div>
    </section>`;
  destroy();
  const stage = $('#stage', el), tip = $('.tip', stage);
  floor = new Floor($('#floorcanvas', el), {
    interactive: true, data: floorData(S),
    onFrame: (f) => { plates(stage, f, f.data.members); helpTags(stage, f, S); },
    onHover: (h) => {
      if (!h) { tip.hidden = true; return; }
      const m = h.m;
      const open = S.floor.notes.find((n) => n.member_id === m.id && n.kind === 'stuck' && !n.resolved_at);
      tip.innerHTML = `<b>${esc(m.name)}${m.you ? ' (you)' : ''}</b><small>${m.bot ? 'Watching for ' + (m.bot === 'github' ? 'GitHub events' : 'Netlify deploys') : STATUS[m.status]}${m.now_text ? ': ' + esc(m.now_text) : ''}</small>${open ? `<small class="tipstuck">Stuck: ${esc(open.body)}</small>` : ''}`;
      tip.style.left = h.x + h.w / 2 + 'px'; tip.style.top = h.y + 'px'; tip.hidden = false;
    },
    onClick: (m) => { const n = document.querySelector(`.note[data-member="${m.id}"]`); if (n) n.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
  });
  floorSlug = S.slug;
  floor.start();
  if (sitting) { renderDeskbar(S); renderComposer(S); }
  renderFeed(S); renderAside(S);
  el.addEventListener('click', (e) => onClick(e, S));
}

// new data from the server, without rebuilding what you're typing in
export function update(S) {
  if (!floor || !document.getElementById('feed')) return;
  floor.setData(floorData(S));
  const typing = document.activeElement && ['body', 'nowtext'].includes(document.activeElement.id);
  if (!typing && document.getElementById('deskbar')) renderDeskbar(S);
  if (!typing && document.getElementById('compose')) renderTags(S);
  renderFeed(S); renderAside(S);
}
export const ding = (id) => floor && floor.ding(id);
// the paper's front-page photo: the live floor if it's on screen, otherwise one drawn just for the picture
export function snapshot(S, a) {
  if (floor) return floor.snapshot(900, 300, 4).toDataURL('image/png');
  app = a;
  const tmp = new Floor(document.createElement('canvas'), { data: floorData(S), still: true });
  const url = tmp.snapshot(900, 300, 4).toDataURL('image/png');
  tmp.destroy();
  return url;
}

function helpTags(stage, f, S) {
  let box = stage.querySelector('.helptags');
  if (!box) { box = document.createElement('div'); box.className = 'plates helptags'; stage.appendChild(box); }
  const html = S.floor.notes.filter((n) => n.kind === 'stuck' && !n.resolved_at).map((n) => {
    const r = f.deskRect(n.member_id); if (!r) return '';
    const helper = (n.helpers || [])[0], who = memberOf(S, helper || (n.suggest && n.suggest.member_id));
    if (!who) return '';
    return `<span class="help-tag" style="left:${(r.x + r.w / 2).toFixed(1)}px;top:${(r.y - 2).toFixed(1)}px">${esc(helper ? `${who.name} is on it` : `Ask ${who.name}`)}</span>`;
  }).join('');
  if (box.innerHTML !== html) box.innerHTML = html;
}

function renderDeskbar(S) {
  const me = memberOf(S, S.floor.you); if (!me) return;
  const el = $('#deskbar');
  el.innerHTML = `
    <div class="who"><span id="mehead"></span><div><b>${esc(me.name)}</b><small>Your desk${me.login ? ' · @' + esc(me.login) : ''}</small></div></div>
    <div class="lampset" role="group" aria-label="Your lamp">${['focused', 'free', 'stuck', 'away'].map((s) => `<button type="button" data-status="${s}" style="--lc:${LAMP[s] || '#7a7f93'}" aria-pressed="${me.status === s}"><i></i>${STATUS[s]}</button>`).join('')}</div>
    <label class="nowtext"><span>Working on</span><input id="nowtext" maxlength="80" value="${esc(me.now_text || '')}" placeholder="the signup bug, the Q3 deck…"></label>`;
  $('#mehead', el).replaceWith(headCanvas(me.look, 40));
  const nt = $('#nowtext', el);
  nt.addEventListener('change', () => setMe(S, { now_text: nt.value.trim() }));
  nt.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nt.blur(); } });
}

function renderComposer(S) {
  const el = $('#compose');
  el.innerHTML = `
    <div class="kinds" role="group" aria-label="Kind of note">${Object.entries(KINDS).map(([k, v]) => `<button type="button" data-kind="${k}" class="k-${k}" aria-pressed="${k === composeKind}">${v.label}</button>`).join('')}</div>
    <label class="sr" for="body">Your note</label>
    <textarea id="body" rows="2" maxlength="280" required placeholder="${esc(KINDS[composeKind].hint)}"></textarea>
    <div class="composer-foot"><div class="mentions" id="mentions"></div><button class="btn small" type="submit" id="post">Post</button></div>`;
  renderTags(S);
  el.addEventListener('submit', (e) => { e.preventDefault(); post(S); });
  $('#body', el).addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); post(S); } });
}

function renderTags(S) {
  const box = $('#mentions'); if (!box) return;
  const show = composeKind === 'ask' || composeKind === 'stuck';
  const others = S.floor.members.filter((m) => m.id !== S.floor.you && !m.bot);
  box.innerHTML = show ? `<small>Tag</small>${others.map((m) => `<button type="button" data-m="${m.id}" aria-pressed="${mentions.has(m.id)}">${esc(m.name)}</button>`).join('') || '<small>nobody else here yet</small>'}` : `<small>${composeKind === 'shipped' ? 'Shipping rings the bell.' : 'Everyone on the floor sees it.'}</small>`;
}

function setKind(S, k) {
  composeKind = k;
  document.querySelectorAll('#compose [data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === k)));
  $('#body').placeholder = KINDS[k].hint;
  renderTags(S);
  $('#body').focus();
}

async function setMe(S, patch) {
  const me = memberOf(S, S.floor.you);
  Object.assign(me, patch);
  update(S);
  try { await api(`/pens/${S.slug}/me`, { method: 'PATCH', body: patch }); }
  catch (e) { toast(e.message); app.refresh(); }
}

async function post(S) {
  const body = $('#body').value.trim();
  if (!body) return;
  const btn = $('#post'); btn.disabled = true;
  const kind = composeKind;
  try {
    const out = await api(`/pens/${S.slug}/notes`, { method: 'POST', body: { kind, body, mentions: [...mentions] } });
    S.floor.notes.unshift(out.note);
    app.seen(out.note.id);
    if (out.me) Object.assign(memberOf(S, S.floor.you), out.me);
    mentions.clear();
    $('#body').value = '';
    if (kind === 'shipped') { floor.ding(S.floor.you); app.bell(); toast('Shipped. The bell rang, and it goes in tomorrow’s paper.'); }
    if (kind === 'stuck') { toast('Your lamp is red. The floor is looking for someone who can help.'); setTimeout(() => app.refresh(), 3500); }
    update(S);
  } catch (x) { toast(x.message); }
  btn.disabled = false;
}

async function act(S, id, what) {
  try {
    const out = await api(`/pens/${S.slug}/notes/${id}/${what}`, { method: 'POST' });
    const i = S.floor.notes.findIndex((n) => n.id === +id);
    if (i >= 0) S.floor.notes[i] = out.note;
    if (out.members) S.floor.members = out.members;
    if (what === 'help') toast('They can see you’re on it. Go say hi.');
    update(S);
  } catch (e) { toast(e.message); }
}

function onClick(e, S) {
  const t = e.target.closest('button, a'); if (!t) return;
  if (t.dataset.status) setMe(S, { status: t.dataset.status });
  else if (t.dataset.kind && t.closest('#compose')) setKind(S, t.dataset.kind);
  else if (t.dataset.m) { const id = +t.dataset.m; mentions.has(id) ? mentions.delete(id) : mentions.add(id); t.setAttribute('aria-pressed', String(mentions.has(id))); }
  else if (t.dataset.help) act(S, t.dataset.help, 'help');
  else if (t.dataset.done) act(S, t.dataset.done, 'done');
  else if (t.dataset.act === 'join') app.join();
}

const SOURCE = { github: 'GitHub', netlify: 'Netlify', standup: 'Standup' };

export function noteHTML(n, S, opts = {}) {
  const tz = S.floor.pen.tz, you = S.floor.you;
  const k = KINDS[n.kind];
  const author = memberOf(S, n.member_id);
  const mine = you != null && n.member_id === you;
  const helping = you != null && (n.helpers || []).includes(you);
  const open = (n.kind === 'stuck' || n.kind === 'ask') && !n.resolved_at;
  const helpers = (n.helpers || []).map((id) => name(S, id));
  const tagged = (n.mentions || []).map((id) => name(S, id));
  let acts = '';
  if (open && you != null) {
    if (!mine && !helping && !(author && author.bot)) acts += `<button type="button" data-help="${n.id}">I can help</button>`;
    if (mine || helping || (author && author.bot)) acts += `<button type="button" data-done="${n.id}">Sorted</button>`;
  }
  if (helpers.length) acts += `<small>${esc(helpers.join(' and '))} ${helpers.length > 1 ? 'are' : 'is'} on it</small>`;
  const sug = open && n.kind === 'stuck' && n.suggest && n.suggest.member_id && !helpers.length
    ? (n.suggest.by === 'tagged'
      ? `<div class="suggest">Waiting on <b>${esc(name(S, n.suggest.member_id))}</b>.</div>`
      : `<div class="suggest">The floor thinks <b>${esc(name(S, n.suggest.member_id))}</b> can help.${n.suggest.reason ? ' ' + esc(n.suggest.reason) : ''}</div>`) : '';
  const src = n.source ? (n.link ? `<a class="src" href="${esc(n.link)}" target="_blank" rel="noopener">${SOURCE[n.source] || n.source} ↗</a>` : `<span class="src">${SOURCE[n.source] || n.source}</span>`) : '';
  return `<article class="note k-${n.kind}${n.resolved_at ? ' done' : ''}" data-member="${n.member_id}" data-id="${n.id}">
    <span data-head="${n.member_id}"></span>
    <div class="meta"><b>${esc(author ? author.name : 'Someone')}</b><span class="tag">${k.label}</span>${src}<span>${esc(timeOf(n.created_at, tz))}</span>${tagged.length ? `<span>for ${esc(tagged.join(', '))}</span>` : ''}${n.resolved_at ? '<span>sorted</span>' : ''}</div>
    <p>${esc(n.body)}</p>${opts.compact ? '' : sug}${acts ? `<div class="acts">${acts}</div>` : ''}</article>`;
}

export function fillHeads(box, S) {
  box.querySelectorAll('[data-head]').forEach((s) => { const m = memberOf(S, +s.dataset.head); s.replaceWith(headCanvas(m && m.look, 32, 'free', m && m.bot)); });
}

function renderFeed(S) {
  const tz = S.floor.pen.tz;
  const byDay = new Map();
  for (const n of S.floor.notes) { const d = dayOf(n.created_at, tz); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(n); }
  const label = (d) => (d === S.floor.today ? 'Today' : d === S.floor.yesterday ? 'Yesterday' : niceDay(d));
  const parts = [];
  for (const [d, list] of byDay) { parts.push(`<h3 class="day-h">${esc(label(d))}</h3>`); for (const n of list) parts.push(noteHTML(n, S)); }
  const box = $('#feed');
  box.innerHTML = parts.join('') || `<div class="empty">Nothing on the floor yet. Set your lamp, then post what you shipped or what you're on.</div>`;
  fillHeads(box, S);
}

function renderAside(S) {
  const el = $('#aside');
  const you = S.floor.you;
  const need = S.floor.notes.filter((n) => (n.kind === 'stuck' || n.kind === 'ask') && !n.resolved_at);
  const people = S.floor.members.filter((m) => !m.bot).length;
  const lamps = { focused: 0, free: 0, stuck: 0, away: 0 };
  for (const m of S.floor.members) if (!m.bot) lamps[m.status] = (lamps[m.status] || 0) + 1;
  const waiting = you != null ? need.filter((n) => (n.mentions || []).includes(you) && n.member_id !== you) : [];
  el.innerHTML = `
    <section class="panel lampsum">
      <h3>Right now</h3>
      <div class="lampline">${['focused', 'free', 'stuck', 'away'].map((s) => `<span style="--lc:${LAMP[s] || '#7a7f93'}"><i></i><b>${lamps[s]}</b> ${STATUS[s].toLowerCase()}</span>`).join('')}</div>
    </section>
    ${waiting.length ? `<section class="panel foryou"><h3>Waiting on you</h3>${waiting.map((n) => `<p><b>${esc(name(S, n.member_id))}</b> ${esc(n.body)}</p>`).join('')}</section>` : ''}
    <section class="panel">
      <h3>Needs a hand</h3>
      ${need.length ? need.slice(0, 6).map((n) => `<div class="needline k-${n.kind}"><i></i><p><b>${esc(name(S, n.member_id))}</b> ${esc(n.body)}</p></div>`).join('') : '<p class="quiet">Nobody is stuck. Enjoy it.</p>'}
    </section>
    <section class="panel">
      <h3>Standup</h3>
      <p class="quiet">${S.floor.standups_today} of ${people} checked in today.</p>
      <a class="btn small ghost" href="/p/${S.slug}/standup" data-nav>${S.floor.standups_today ? 'Read them' : 'Start the standup'}</a>
    </section>
    <section class="panel">
      <h3>The paper</h3>
      <p class="quiet">${S.floor.paper ? `No. ${S.floor.paper.number} is out this morning.` : 'Today’s paper prints in the morning, from yesterday’s notes.'}</p>
      <a class="btn small ghost" href="/p/${S.slug}/paper" data-nav>${app.paperUnread() ? '<span class="dot"></span>' : ''}Read the paper</a>
    </section>`;
}

// what the team clock says, for the paper-first rule
export const morning = (S) => teamClock(S.floor.pen.tz).h < 12;
