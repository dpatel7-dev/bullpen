// Today: the team's dashboard. Numbers at the top; the office, posting and the latest updates
// on the left; your status, what needs help and who's here on the right.
import { Floor, teamClock } from '../floor.js';
import { $, esc, api, toast, headCanvas, plates, KINDS, STATUS, STATUS_HINT, dayOf, timeOf, niceDay, ago } from '../common.js';
import { icon } from '../icons.js';

let floor = null;          // the pixel office, while it's on screen
let composeKind = 'shipped';
const mentions = new Set();
let app = null;

export function destroy() { if (floor) { floor.destroy(); floor = null; } }

const memberOf = (S, id) => S.floor.members.find((m) => m.id === id);
const name = (S, id) => (memberOf(S, id) || {}).name || 'Someone';
const ORDER = { stuck: 0, free: 1, focused: 2, away: 3 };

function floorData(S) {
  const helps = [];
  for (const n of S.floor.notes) {
    if (n.resolved_at || n.kind !== 'stuck') continue;
    for (const h of n.helpers || []) helps.push({ from: h, to: n.member_id, kind: 'offer' });
    if (!(n.helpers || []).length && n.suggest && n.suggest.member_id) helps.push({ from: n.suggest.member_id, to: n.member_id, kind: 'ai' });
  }
  return {
    tz: S.floor.pen.tz, seed: S.slug, helps, office: S.floor.pen.office,
    members: S.floor.members.map((m) => ({ ...m, you: m.id === S.floor.you })),
    shippedToday: S.floor.notes.filter((n) => n.kind === 'shipped' && dayOf(n.created_at, S.floor.pen.tz) === S.floor.today).length,
    paperWaiting: app ? app.summaryUnread() : false,
  };
}

export function render(el, S, a) {
  app = a;
  destroy();
  const sitting = S.floor.you != null;
  const office = S.floor.pen.office || {};
  el.innerHTML = `
    <section class="card stats" id="stats" aria-label="Today at a glance"></section>
    <div class="dash">
      <div class="col">
        ${office.show === false ? '' : `
        <section class="card office" aria-labelledby="office-h">
          <h2 class="card-h" id="office-h">${icon('office')}The office<small class="grow hint">Point at a desk to see what someone is doing.</small>${S.floor.admin ? `<a class="linkish" href="/p/${S.slug}/settings#office" data-nav>Change the look</a>` : ''}</h2>
          <div class="stage" id="stage"><canvas id="floorcanvas" role="img" aria-label="${esc(S.floor.pen.name)}, drawn as a little pixel office. Each desk lamp shows that person's status."></canvas><div class="tip" hidden></div></div>
        </section>`}
        ${sitting ? `
        <section class="card composer" aria-labelledby="post-h">
          <h2 class="card-h" id="post-h">Post an update</h2>
          <form id="compose" autocomplete="off"></form>
        </section>` : `
        <section class="card joinbar"><p>You're looking at <b>${esc(S.floor.pen.name)}</b>. Join the team to set your status and post updates.</p><button class="btn" type="button" data-act="join">Join the team</button></section>`}
        <section class="card feedcard" aria-labelledby="feed-h">
          <h2 class="card-h" id="feed-h">Latest updates</h2>
          <div class="updates" id="feed" aria-live="polite"></div>
        </section>
      </div>
      <div class="col">
        ${sitting ? '<section class="card" id="mystatus" aria-labelledby="me-h"></section>' : ''}
        <div id="foryou"></div>
        <section class="card" id="needs" aria-labelledby="need-h"></section>
        <section class="card" id="team" aria-labelledby="team-h"></section>
      </div>
    </div>`;

  const stage = $('#stage', el);
  if (stage) {
    const tip = $('.tip', stage);
    floor = new Floor($('#floorcanvas', el), {
      interactive: true, data: floorData(S),
      onFrame: (f) => { plates(stage, f, f.data.members); helpTags(stage, f, S); },
      onHover: (h) => {
        if (!h) { tip.hidden = true; return; }
        const m = h.m;
        const open = S.floor.notes.find((n) => n.member_id === m.id && n.kind === 'stuck' && !n.resolved_at);
        tip.innerHTML = `<b>${esc(m.name)}${m.you ? ' (you)' : ''}</b><small>${m.bot ? (m.bot === 'github' ? 'Watches GitHub for the team' : 'Watches Netlify deploys for the team') : STATUS[m.status]}${m.now_text ? ': ' + esc(m.now_text) : ''}</small>${open ? `<small class="tipstuck">Stuck: ${esc(open.body)}</small>` : ''}`;
        tip.style.left = h.x + h.w / 2 + 'px'; tip.style.top = h.y + 'px'; tip.hidden = false;
      },
      onClick: (m) => { const n = document.querySelector(`.update[data-member="${m.id}"]`); if (n) n.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
    });
    floor.start();
  }
  if (sitting) { renderStatus(S); renderComposer(S); }
  renderAll(S);
  el.addEventListener('click', (e) => onClick(e, S));
}

function renderAll(S) { renderStats(S); renderFeed(S); renderNeeds(S); renderForYou(S); renderTeam(S); }

// new data from the server, without disturbing what you're typing
export function update(S) {
  if (!document.getElementById('feed')) return;
  if (floor) floor.setData(floorData(S));
  const typing = document.activeElement && ['body', 'nowtext'].includes(document.activeElement.id);
  if (!typing && document.getElementById('mystatus')) renderStatus(S);
  if (!typing && document.getElementById('compose')) renderTags(S);
  renderAll(S);
}
export const ding = (id) => floor && floor.ding(id);

// the summary's picture of the office: the live one if it's on screen, otherwise one drawn just for it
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
    return `<span class="help-tag" style="left:${(r.x + r.w / 2).toFixed(1)}px;top:${(r.y - 2).toFixed(1)}px">${esc(helper ? `${who.name} is helping` : `Ask ${who.name}`)}</span>`;
  }).join('');
  if (box.innerHTML !== html) box.innerHTML = html;
}

function renderStats(S) {
  const humans = S.floor.members.filter((m) => !m.bot);
  const here = humans.filter((m) => m.status !== 'away').length;
  const done = S.floor.notes.filter((n) => n.kind === 'shipped' && dayOf(n.created_at, S.floor.pen.tz) === S.floor.today).length;
  const stuck = S.floor.notes.filter((n) => n.kind === 'stuck' && !n.resolved_at).length;
  $('#stats').innerHTML = `
    <div class="stat"><b>${here} <small>of ${humans.length}</small></b><span>at their desk</span></div>
    <div class="stat"><b>${done}</b><span>finished today</span></div>
    <div class="stat${stuck ? ' warn' : ''}"><b>${stuck}</b><span>stuck right now</span></div>
    <div class="stat"><b>${S.floor.standups_today} <small>of ${humans.length}</small></b><span>did their standup</span></div>`;
}

function renderStatus(S) {
  const me = memberOf(S, S.floor.you); if (!me) return;
  const el = $('#mystatus');
  el.innerHTML = `
    <div class="me-line"><span id="mehead"></span><div><b id="me-h">Hi, ${esc(me.name)}</b><small>How are you right now?</small></div></div>
    <div class="statusset" role="group" aria-label="Your status">${['focused', 'free', 'stuck', 'away'].map((s) => `<button type="button" class="s-${s}" data-status="${s}" aria-pressed="${me.status === s}">${icon(s)}<b>${STATUS[s]}</b><small>${STATUS_HINT[s]}</small></button>`).join('')}</div>
    <label class="field" for="nowtext">What are you working on?<input id="nowtext" maxlength="80" value="${esc(me.now_text || '')}" placeholder="For example: the monthly invoices"></label>`;
  $('#mehead', el).replaceWith(headCanvas(me.look, 44));
  const nt = $('#nowtext', el);
  nt.addEventListener('change', () => setMe(S, { now_text: nt.value.trim() }, 'Saved.'));
  nt.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nt.blur(); } });
}

function renderComposer(S) {
  const el = $('#compose');
  el.innerHTML = `
    <div class="kinds" role="group" aria-label="What kind of update">${Object.entries(KINDS).map(([k, v]) => `<button type="button" data-kind="${k}" class="k-${k}" aria-pressed="${k === composeKind}">${icon(k)}${v.label}</button>`).join('')}</div>
    <label class="sr" for="body">Your update</label>
    <textarea id="body" rows="2" maxlength="280" required placeholder="${esc(KINDS[composeKind].hint)}"></textarea>
    <div class="composer-foot"><div class="mentions" id="mentions"></div><button class="btn" type="submit" id="post">Post update</button></div>`;
  renderTags(S);
  el.addEventListener('submit', (e) => { e.preventDefault(); post(S); });
  $('#body', el).addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); post(S); } });
}

function renderTags(S) {
  const box = $('#mentions'); if (!box) return;
  const show = composeKind === 'ask' || composeKind === 'stuck';
  const others = S.floor.members.filter((m) => m.id !== S.floor.you && !m.bot);
  box.innerHTML = show
    ? `<span>Ask someone:</span>${others.map((m) => `<button type="button" data-m="${m.id}" aria-pressed="${mentions.has(m.id)}">${esc(m.name)}</button>`).join('') || '<span>nobody else is here yet</span>'}`
    : `<span>${composeKind === 'shipped' ? 'Everyone hears a little bell.' : 'Everyone on the team will see it.'}</span>`;
}

function setKind(S, k) {
  composeKind = k;
  document.querySelectorAll('#compose [data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === k)));
  $('#body').placeholder = KINDS[k].hint;
  renderTags(S);
  $('#body').focus();
}

async function setMe(S, patch, msg) {
  const me = memberOf(S, S.floor.you);
  Object.assign(me, patch);
  update(S);
  try { await api(`/pens/${S.slug}/me`, { method: 'PATCH', body: patch }); if (msg) toast(msg); }
  catch (e) { toast(e.message); app.refresh(); }
}

async function post(S) {
  const body = $('#body').value.trim();
  if (!body) { $('#body').focus(); return; }
  const btn = $('#post'); btn.disabled = true;
  const kind = composeKind;
  try {
    const out = await api(`/pens/${S.slug}/notes`, { method: 'POST', body: { kind, body, mentions: [...mentions] } });
    S.floor.notes.unshift(out.note);
    app.seen(out.note.id);
    if (out.me) Object.assign(memberOf(S, S.floor.you), out.me);
    mentions.clear();
    $('#body').value = '';
    if (kind === 'shipped') { if (floor) floor.ding(S.floor.you); app.bell(); toast('Posted. Nice work!'); }
    else if (kind === 'stuck') { toast('Posted. Your status is now Stuck, and bullpen is finding someone who can help.'); setTimeout(() => app.refresh(), 3500); }
    else toast('Posted.');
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
    toast(what === 'help' ? 'They can see you’re helping. Go say hi!' : 'Marked as sorted.');
    update(S);
  } catch (e) { toast(e.message); }
}

function onClick(e, S) {
  const t = e.target.closest('button, a'); if (!t) return;
  if (t.dataset.status) setMe(S, { status: t.dataset.status }, `Your status is now ${STATUS[t.dataset.status]}.`);
  else if (t.dataset.kind && t.closest('#compose')) setKind(S, t.dataset.kind);
  else if (t.dataset.m) { const id = +t.dataset.m; mentions.has(id) ? mentions.delete(id) : mentions.add(id); t.setAttribute('aria-pressed', String(mentions.has(id))); }
  else if (t.dataset.help) act(S, t.dataset.help, 'help');
  else if (t.dataset.done) act(S, t.dataset.done, 'done');
  else if (t.dataset.act === 'join') app.join();
}

const SOURCE = { github: 'from GitHub', netlify: 'from Netlify', standup: 'from standup' };

// the buttons under an update that needs someone
function actions(n, S) {
  const you = S.floor.you;
  const author = memberOf(S, n.member_id);
  const mine = you != null && n.member_id === you;
  const helping = you != null && (n.helpers || []).includes(you);
  const helpers = (n.helpers || []).map((id) => name(S, id));
  let out = '';
  if (you != null && (n.kind === 'stuck' || n.kind === 'ask') && !n.resolved_at) {
    if (!mine && !helping && !(author && author.bot)) out += `<button class="btn small" type="button" data-help="${n.id}">I can help</button>`;
    if (mine || helping || (author && author.bot)) out += `<button class="btn small ghost" type="button" data-done="${n.id}">Mark as sorted</button>`;
  }
  if (helpers.length) out += `<small>${esc(helpers.join(' and '))} ${helpers.length > 1 ? 'are' : 'is'} helping</small>`;
  return out;
}

function updateHTML(n, S) {
  const tz = S.floor.pen.tz;
  const k = KINDS[n.kind];
  const author = memberOf(S, n.member_id);
  const open = (n.kind === 'stuck' || n.kind === 'ask') && !n.resolved_at;
  const tagged = (n.mentions || []).map((id) => name(S, id));
  const sug = open && n.kind === 'stuck' && n.suggest && n.suggest.member_id && !(n.helpers || []).length
    ? `<div class="suggest">${n.suggest.by === 'tagged' ? `Waiting on <b>${esc(name(S, n.suggest.member_id))}</b>.` : `<b>${esc(name(S, n.suggest.member_id))}</b> might be able to help.${n.suggest.reason ? ' ' + esc(n.suggest.reason) : ''}`}</div>` : '';
  const src = n.source ? (n.link ? `<a class="chip" href="${esc(n.link)}" target="_blank" rel="noopener">${SOURCE[n.source] || n.source} ↗</a>` : `<span class="chip">${SOURCE[n.source] || n.source}</span>`) : '';
  const acts = actions(n, S);
  return `<article class="update k-${n.kind}${n.resolved_at ? ' done' : ''}" data-member="${n.member_id}" data-id="${n.id}">
    <span data-head="${n.member_id}"></span>
    <div class="meta"><b>${esc(author ? author.name : 'Someone')}</b><span class="tag">${icon(n.kind)}${k.label}</span>${src}<span>${esc(timeOf(n.created_at, tz))}</span>${tagged.length ? `<span>for ${esc(tagged.join(', '))}</span>` : ''}${n.resolved_at ? '<span>sorted</span>' : ''}</div>
    <p>${esc(n.body)}</p>${sug}${acts ? `<div class="acts">${acts}</div>` : ''}</article>`;
}

function fillHeads(box, S, size = 34) {
  box.querySelectorAll('[data-head]').forEach((s) => { const m = memberOf(S, +s.dataset.head); s.replaceWith(headCanvas(m && m.look, size, 'free', m && m.bot)); });
}

function renderFeed(S) {
  const tz = S.floor.pen.tz;
  const byDay = new Map();
  for (const n of S.floor.notes) { const d = dayOf(n.created_at, tz); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(n); }
  const label = (d) => (d === S.floor.today ? 'Today' : d === S.floor.yesterday ? 'Yesterday' : niceDay(d));
  const parts = [];
  for (const [d, list] of byDay) { parts.push(`<h3 class="day-h">${esc(label(d))}</h3>`); for (const n of list) parts.push(updateHTML(n, S)); }
  const box = $('#feed');
  box.innerHTML = parts.join('') || `<div class="empty">No updates yet. When you finish something, post it here so the team knows.</div>`;
  fillHeads(box, S);
}

function renderForYou(S) {
  const you = S.floor.you;
  const box = $('#foryou');
  const waiting = you == null ? [] : S.floor.notes.filter((n) => (n.kind === 'ask' || n.kind === 'stuck') && !n.resolved_at && (n.mentions || []).includes(you) && n.member_id !== you);
  box.innerHTML = waiting.length ? `<section class="card alert" aria-labelledby="fy-h"><h2 class="card-h" id="fy-h">${icon('bell')}Waiting on you</h2>
    ${waiting.map((n) => `<div class="need k-${n.kind}">${icon(n.kind)}<p><b>${esc(name(S, n.member_id))}</b> ${n.kind === 'stuck' ? 'is stuck:' : 'asked:'} ${esc(n.body)}</p><div class="acts">${actions(n, S)}</div></div>`).join('')}</section>` : '';
}

function renderNeeds(S) {
  const you = S.floor.you;
  const need = S.floor.notes.filter((n) => (n.kind === 'stuck' || n.kind === 'ask') && !n.resolved_at && !(you != null && (n.mentions || []).includes(you) && n.member_id !== you));
  $('#needs').innerHTML = `<h2 class="card-h" id="need-h">Needs help<small class="grow"></small>${need.length ? `<span class="pill s-stuck">${need.length} open</span>` : ''}</h2>
    ${need.length ? need.slice(0, 8).map((n) => `<div class="need k-${n.kind}">${icon(n.kind)}<p><b>${esc(name(S, n.member_id))}</b> ${n.kind === 'stuck' ? 'is stuck:' : 'asked:'} ${esc(n.body)}</p>${actions(n, S) ? `<div class="acts">${actions(n, S)}</div>` : ''}</div>`).join('') : '<p class="quiet">Nobody needs help right now.</p>'}`;
}

function renderTeam(S) {
  const people = [...S.floor.members].sort((a, b) => (!!a.bot - !!b.bot) || ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name));
  const box = $('#team');
  box.innerHTML = `<h2 class="card-h" id="team-h">${icon('people')}Who's here<small class="grow"></small><small>${S.floor.members.filter((m) => !m.bot).length} people</small></h2>
    <ul class="people-list">${people.map((m) => `<li class="person"><span data-head="${m.id}"></span>
      <b>${esc(m.name)}${m.id === S.floor.you ? ' <small>(you)</small>' : ''}</b>
      ${m.bot ? '<span class="chip">helper</span>' : `<span class="pill s-${m.status}">${STATUS[m.status]}</span>`}
      <span class="doing">${esc(m.now_text || (m.bot ? '' : m.status === 'away' ? 'Not here right now' : 'Hasn’t said yet'))}${m.status_at && !m.bot ? ` · ${esc(ago(m.status_at))}` : ''}</span></li>`).join('')}</ul>`;
  fillHeads(box, S, 34);
}

export const morning = (S) => teamClock(S.floor.pen.tz).h < 12;
