// A team's floor: the office, your desk, the notes, and the morning paper.

import { Floor, LAMP, teamClock } from './floor.js';
import { paperHTML, factsFromNotes } from './paper.js';
import { CAT, drawGrid } from './pixels.js';
import { $, esc, api, store, toast, setupChrome, headCanvas, plates, chairMaker } from './common.js';

setupChrome();
const slug = (location.pathname.match(/^\/p\/([a-z0-9-]{4,60})/i) || [])[1];
const KINDS = {
  shipped: { label: 'Shipped', color: '#2fbf7a', hint: 'What went out? One line is plenty.' },
  stuck: { label: 'Stuck', color: '#ef4f5f', hint: 'What are you stuck on? Be specific and someone will spot it.' },
  ask: { label: 'Ask', color: '#6cb8ff', hint: 'What do you need, and from whom?' },
  plan: { label: 'Plan', color: '#f2a93b', hint: 'What are you doing today?' },
  fyi: { label: 'FYI', color: '#b58cff', hint: 'Something everyone should know.' },
};
const STATUS = { focused: 'Focused', free: 'Free', stuck: 'Stuck', away: 'Away' };

// a personal link from another device: /p/slug#desk=ID.KEY
if (location.hash.startsWith('#desk=')) {
  const [id, key] = location.hash.slice(6).split('.');
  if (id && key) store.set('desk:' + slug, { id: +id, key });
  history.replaceState(null, '', location.pathname + location.search);
}
let desk = store.get('desk:' + slug);
let state = null; // the last thing the server told us
let view = null;
let floor = null;
let seenNotes = new Set();
let composeKind = 'shipped';
let composeMentions = new Set();

// the shipped bell: a small desk bell, made in WebAudio so there's no file to load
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

const dayOf = (iso, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const timeOf = (iso, tz) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

async function load() {
  if (!slug) return gone();
  try {
    state = await api('/pens/' + slug, { key: desk && desk.key });
  } catch (e) {
    if (e.status === 404) return gone();
    $('#loading').innerHTML = `<b>The office didn't open</b>${esc(e.message)} <button class="btn small ghost" onclick="location.reload()">Try again</button>`;
    return;
  }
  if (desk && state.you !== desk.id) { store.set('desk:' + slug, null); desk = null; }
  $('#team-name').textContent = state.pen.name;
  document.title = state.pen.name + ' · bullpen';
  $('#loading').hidden = true;
  $('#views').hidden = false; $('#invite').hidden = false;
  if (!floor) setupFloor();
  render();
  if (!desk) { show('floor'); join(); return; }
  const p = new URLSearchParams(location.search);
  if (p.get('new')) { history.replaceState(null, '', location.pathname); inviteHelp(); }
  if (p.get('try')) {
    history.replaceState(null, '', location.pathname);
    show('paper');
    setTimeout(() => toast('This is the pretend team’s paper, written from their notes. Hit Floor to walk around the office.', 5600), 900);
    return;
  }
  show(firstView());
}

// the paper first thing in the morning (or whenever there's one you haven't read), the floor otherwise
function firstView() {
  const read = store.get('read:' + slug) === state.today;
  return !read && (state.paper || teamClock(state.pen.tz).h < 12) && state.notes.length ? 'paper' : 'floor';
}

function gone() {
  $('#loading').innerHTML = `<b>There's no floor here</b>The link might be cut short, or the floor was never started. <a href="/">Start one</a>.`;
}

// ---------- the floor ----------
function membersForFloor() {
  return state.members.map((m) => ({ ...m, you: desk && m.id === desk.id }));
}
function helpsFromNotes() {
  const out = [];
  for (const n of state.notes) {
    if (n.resolved_at || n.kind !== 'stuck') continue;
    for (const h of n.helpers || []) out.push({ from: h, to: n.member_id, kind: 'offer' });
    if (!(n.helpers || []).length && n.suggest && n.suggest.member_id) out.push({ from: n.suggest.member_id, to: n.member_id, kind: 'ai' });
  }
  return out;
}
function floorData() {
  const tz = state.pen.tz;
  const shippedToday = state.notes.filter((n) => n.kind === 'shipped' && dayOf(n.created_at, tz) === state.today).length;
  return { tz, members: membersForFloor(), shippedToday, helps: helpsFromNotes(), paperWaiting: paperUnread(), seed: slug };
}
// today's paper is waiting: printed and not read yet, or there's news and it hasn't been printed
function paperUnread() {
  return store.get('read:' + slug) !== state.today && !!(state.paper || state.notes.length);
}
function setupFloor() {
  const stage = $('#stage'), tip = $('.tip', stage);
  floor = new Floor($('#floor'), {
    interactive: true, data: floorData(),
    onFrame: (f) => { plates(stage, f, f.data.members); helpTags(stage, f); },
    onHover: (h) => {
      if (!h) { tip.hidden = true; return; }
      const m = h.m;
      const open = state.notes.find((n) => n.member_id === m.id && n.kind === 'stuck' && !n.resolved_at);
      tip.innerHTML = `<b>${esc(m.name)}${m.you ? ' (you)' : ''}</b><small>${STATUS[m.status]}${m.now_text ? ': ' + esc(m.now_text) : ''}</small>${open ? `<small style="color:#ffb3b8;margin-top:4px">Stuck: ${esc(open.body)}</small>` : ''}`;
      tip.style.left = h.x + h.w / 2 + 'px'; tip.style.top = h.y + 'px'; tip.hidden = false;
    },
    onClick: (m) => { const el = document.querySelector(`.note[data-member="${m.id}"]`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
  });
  floor.start();
}
function helpTags(stage, f) {
  let box = stage.querySelector('.helptags');
  if (!box) { box = document.createElement('div'); box.className = 'plates helptags'; stage.appendChild(box); }
  const html = state.notes.filter((n) => n.kind === 'stuck' && !n.resolved_at).map((n) => {
    const r = f.deskRect(n.member_id); if (!r) return '';
    const helper = (n.helpers || [])[0], who = state.members.find((m) => m.id === (helper || (n.suggest && n.suggest.member_id)));
    if (!who) return '';
    const text = helper ? `${who.name} is on it` : `Ask ${who.name}`;
    return `<span class="help-tag" style="left:${(r.x + r.w / 2).toFixed(1)}px;top:${(r.y - 2).toFixed(1)}px">${esc(text)}</span>`;
  }).join('');
  if (box.innerHTML !== html) box.innerHTML = html;
}

// ---------- your desk ----------
function renderDesk() {
  const el = $('#desk');
  const me = desk && state.members.find((m) => m.id === desk.id);
  if (!me) { el.innerHTML = `<h3>Your desk</h3><p class="sub" style="margin:0 0 12px">You're looking at ${esc(state.pen.name)}'s floor.</p><button class="btn" type="button" id="sit"><span class="gem"></span>Pull up a chair</button>`; $('#sit', el).onclick = join; return; }
  const kinds = Object.entries(KINDS).map(([k, v]) => `<button type="button" data-kind="${k}" style="--kc:${v.color}" aria-pressed="${k === composeKind}">${v.label}</button>`).join('');
  const others = state.members.filter((m) => m.id !== me.id && !m.bot);
  const hasBot = state.members.some((m) => m.bot);
  el.innerHTML = `
    <div class="me"><span id="mehead"></span><div><h3>${esc(me.name)}</h3><small>Your desk on ${esc(state.pen.name)}</small></div></div>
    <div class="lampset" role="group" aria-label="Your lamp">${['focused', 'free', 'stuck', 'away'].map((s) => `<button type="button" data-status="${s}" style="--lc:${LAMP[s] || '#7a7f93'}" aria-pressed="${me.status === s}"><i></i>${STATUS[s]}</button>`).join('')}</div>
    <label class="field">Working on<input id="nowtext" maxlength="80" value="${esc(me.now_text || '')}" placeholder="e.g. the signup bug"></label>
    <form id="compose">
      <div class="kinds" role="group" aria-label="Kind of note">${kinds}</div>
      <label class="field"><span class="sr">Your note</span><textarea id="body" rows="3" maxlength="280" required placeholder="${esc(KINDS[composeKind].hint)}"></textarea></label>
      <div class="mentions" id="mentions" ${composeKind === 'ask' || composeKind === 'stuck' ? '' : 'hidden'}><small>Tag:</small>${others.map((m) => `<button type="button" data-m="${m.id}" aria-pressed="${composeMentions.has(m.id)}">${esc(m.name)}</button>`).join('') || '<small>nobody else here yet</small>'}</div>
      <button class="btn" type="submit" id="post"><span class="gem" style="background:${KINDS[composeKind].color}"></span>Post to the floor</button>
    </form>
    <details class="hook" id="hookbox" ${hookOpen ? 'open' : ''}>
      <summary><span class="rack" aria-hidden="true"></span>${hasBot ? 'Your Netlify desk' : 'Hook up a Netlify site'}</summary>
      <p>Your deploys get a desk of their own. A live production deploy rings the bell and goes in the paper. A failed one turns its lamp red, and the floor finds someone to look at it.</p>
      <label class="field">This floor's deploy link<span class="hookurl"><input id="hookurl" readonly value="${esc(hookUrl || '')}" placeholder="getting it…"><button type="button" id="copyhook">Copy</button></span></label>
      <ol>
        <li>In Netlify, open your site and go to <b>Project configuration</b>, then <b>Notifications</b>.</li>
        <li>Under <b>Deploy notifications</b>, open <b>Add notification</b> and pick <b>HTTP Post Request</b>.</li>
        <li>Event: <b>Deploy succeeded</b>. URL: paste the link above. Save.</li>
        <li>Add one more the same way for <b>Deploy failed</b>.</li>
      </ol>
      <p class="hooktry">No site handy? <button type="button" id="fakeship">Pretend a deploy went live</button> or <button type="button" id="fakefail">one failed</button>.</p>
    </details>
    <div class="deskfoot"><span>On another device? <button type="button" id="mylink">Copy your desk link</button>. Keep it to yourself.</span><span>The shipped bell is ${bellOn() ? 'on' : 'off'}. <button type="button" id="belltoggle">Turn it ${bellOn() ? 'off' : 'on'}</button></span><span><button type="button" id="leave">Leave this floor</button></span></div>`;
  $('#mehead', el).replaceWith(headCanvas(me.look, 44));
  el.querySelectorAll('[data-status]').forEach((b) => b.onclick = () => setMe({ status: b.dataset.status }));
  const nt = $('#nowtext', el);
  nt.onchange = () => setMe({ now_text: nt.value.trim() });
  el.querySelectorAll('[data-kind]').forEach((b) => b.onclick = () => { composeKind = b.dataset.kind; const t = $('#body').value; renderDesk(); $('#body').value = t; $('#body').focus(); });
  el.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => { const id = +b.dataset.m; composeMentions.has(id) ? composeMentions.delete(id) : composeMentions.add(id); b.setAttribute('aria-pressed', String(composeMentions.has(id))); });
  $('#compose', el).onsubmit = post;
  $('#mylink', el).onclick = () => { navigator.clipboard?.writeText(`${location.origin}/p/${slug}#desk=${desk.id}.${desk.key}`); toast('Copied. Open it on your other device and your desk comes with you.'); };
  $('#belltoggle', el).onclick = () => { store.set('bell', bellOn() ? 'off' : 'on'); if (bellOn()) bell(); renderDesk(); };
  const hb = $('#hookbox', el);
  hb.ontoggle = () => { hookOpen = hb.open; if (hb.open) getHook(); };
  if (hb.open) getHook();
  $('#copyhook', el).onclick = async () => { const u = await getHook(); if (u) { navigator.clipboard?.writeText(u); toast('Deploy link copied. Paste it into Netlify’s deploy notification.'); } };
  $('#fakeship', el).onclick = () => fakeDeploy('ready');
  $('#fakefail', el).onclick = () => fakeDeploy('error');
  $('#leave', el).onclick = () => { if (confirm('Forget your desk on this browser? Your notes stay on the floor.')) { store.set('desk:' + slug, null); location.reload(); } };
}

let hookUrl = null, hookOpen = false;
async function getHook() {
  if (hookUrl) return hookUrl;
  try {
    hookUrl = (await api(`/pens/${slug}/hook`, { key: desk.key })).url;
    const i = $('#hookurl'); if (i) i.value = hookUrl;
    return hookUrl;
  } catch (e) { toast(e.message); return null; }
}
// sends the same kind of message Netlify sends, so you can see what happens without a real site
async function fakeDeploy(stateName) {
  const url = await getHook(); if (!url) return;
  const site = state.pen.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'your-site';
  const body = stateName === 'ready'
    ? { name: site, state: 'ready', context: 'production', branch: 'main', title: 'Test deploy from bullpen' }
    : { name: site, state: 'error', context: 'production', branch: 'main', title: 'Test deploy from bullpen', error_message: 'Build script returned non-zero exit code: 2' };
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'That didn’t go through.');
    await refresh();
    if (stateName === 'error') toast('The Netlify desk’s lamp went red. Whoever fixes it can mark it sorted.');
  } catch (e) { toast(e.message); }
}

async function setMe(patch) {
  const me = state.members.find((m) => m.id === desk.id);
  Object.assign(me, patch);
  render();
  try { await api(`/pens/${slug}/me`, { method: 'PATCH', key: desk.key, body: patch }); }
  catch (e) { toast(e.message); refresh(); }
}

async function post(e) {
  e.preventDefault();
  const body = $('#body').value.trim();
  if (!body) return;
  $('#post').disabled = true;
  try {
    const out = await api(`/pens/${slug}/notes`, { method: 'POST', key: desk.key, body: { kind: composeKind, body, mentions: [...composeMentions] } });
    state.notes.unshift(out.note);
    seenNotes.add(out.note.id);
    if (out.me) Object.assign(state.members.find((m) => m.id === desk.id), out.me);
    composeMentions.clear();
    if (composeKind === 'shipped') { floor.ding(desk.id); bell(); toast('Shipped. The bell rang, and it goes in tomorrow’s paper.'); }
    if (composeKind === 'stuck') toast('Your lamp is red now. The floor is looking for someone who can help.');
    render();
    $('#body').value = '';
    if (composeKind === 'stuck') setTimeout(refresh, 3500);
  } catch (x) { toast(x.message); }
  $('#post') && ($('#post').disabled = false);
}

// ---------- the notes ----------
function renderFeed() {
  const tz = state.pen.tz;
  const name = (id) => (state.members.find((m) => m.id === id) || {}).name || 'Someone';
  const byDay = new Map();
  for (const n of state.notes) { const d = dayOf(n.created_at, tz); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(n); }
  const label = (d) => (d === state.today ? 'Today' : d === state.yesterday ? 'Yesterday' : new Date(d + 'T12:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }));
  const parts = [];
  for (const [d, list] of byDay) {
    parts.push(`<p class="day-h">${esc(label(d))}</p>`);
    for (const n of list) {
      const k = KINDS[n.kind];
      const mine = desk && n.member_id === desk.id;
      const helping = desk && (n.helpers || []).includes(desk.id);
      const open = (n.kind === 'stuck' || n.kind === 'ask') && !n.resolved_at;
      const helpers = (n.helpers || []).map(name);
      const tagged = (n.mentions || []).map(name);
      let acts = '';
      if (open && desk) {
        if (!mine && !helping) acts += `<button type="button" data-help="${n.id}">I can help</button>`;
        if (mine || helping) acts += `<button type="button" data-done="${n.id}">Sorted</button>`;
      }
      if (helpers.length) acts += `<small>${esc(helpers.join(' and '))} ${helpers.length > 1 ? 'are' : 'is'} on it</small>`;
      const sug = open && n.kind === 'stuck' && n.suggest && n.suggest.member_id && !helpers.length
        ? (n.suggest.by === 'tagged'
          ? `<div class="suggest">Waiting on <b>${esc(name(n.suggest.member_id))}</b>.</div>`
          : `<div class="suggest">The floor thinks <b>${esc(name(n.suggest.member_id))}</b> can help.${n.suggest.reason ? ' ' + esc(n.suggest.reason) : ''}</div>`) : '';
      parts.push(`<article class="note${n.resolved_at ? ' done' : ''}" data-member="${n.member_id}" style="--kc:${k.color}">
        <span data-head="${n.member_id}"></span>
        <div class="meta"><b>${esc(name(n.member_id))}</b><span class="tag">${k.label}</span><span>${esc(timeOf(n.created_at, tz))}</span>${tagged.length ? `<span>for ${esc(tagged.join(', '))}</span>` : ''}${n.resolved_at ? '<span>sorted</span>' : ''}</div>
        <p>${esc(n.body)}</p>${sug}${acts ? `<div class="acts">${acts}</div>` : ''}</article>`);
    }
  }
  $('#feed').innerHTML = parts.join('') || `<div class="empty">Nothing on the floor yet. Set your lamp, then post what you shipped or what you're on.</div>`;
  $('#feed').querySelectorAll('[data-head]').forEach((s) => { const m = state.members.find((x) => x.id === +s.dataset.head); s.replaceWith(headCanvas(m && m.look, 34)); });
  $('#feed').querySelectorAll('[data-help]').forEach((b) => b.onclick = () => act(b.dataset.help, 'help'));
  $('#feed').querySelectorAll('[data-done]').forEach((b) => b.onclick = () => act(b.dataset.done, 'done'));
}

async function act(id, what) {
  try {
    const out = await api(`/pens/${slug}/notes/${id}/${what}`, { method: 'POST', key: desk.key });
    const i = state.notes.findIndex((n) => n.id === +id);
    if (i >= 0) state.notes[i] = out.note;
    if (out.members) state.members = out.members;
    if (what === 'help') toast('They can see you’re on it. Go say hi.');
    render();
  } catch (e) { toast(e.message); }
}

// ---------- the paper ----------
let paperDay = null;
async function showPaper(day) {
  const box = $('#paper');
  day = day || state.today;
  paperDay = day;
  const issues = await api(`/pens/${slug}/papers`).catch(() => ({ papers: [] }));
  const list = issues.papers || [];
  if (!list.find((p) => p.day === state.today)) list.unshift({ day: state.today, number: null });
  $('#issues').innerHTML = list.map((p) => `<option value="${p.day}" ${p.day === day ? 'selected' : ''}>${p.day === state.today ? 'Today' : new Date(p.day + 'T12:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}${p.number ? ' · No. ' + p.number : ''}</option>`).join('');
  $('#reprint').hidden = !(desk && day === state.today && state.paper);
  let ed = null;
  try { ed = await api(`/pens/${slug}/papers/${day}`); } catch (e) { if (e.status !== 404) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; } }
  if (!ed && day === state.today) {
    if (!desk) { box.innerHTML = `<div class="empty">Today's paper hasn't been printed yet. Pull up a chair and it will be.</div>`; return; }
    if (!state.notes.length) { box.innerHTML = `<div class="empty">Nothing to print yet. The paper is written from what people post on the floor, so post what you ship today and tomorrow's front page will have it.</div>`; return; }
    return print(false);
  }
  if (!ed) { box.innerHTML = `<div class="empty">No paper that day.</div>`; return; }
  drawPaper(ed, true);
}

function drawPaper(ed, animate) {
  const notes = (ed.notes || state.notes).map((n) => n);
  const facts = factsFromNotes(ed.notes || [], state.members, desk && desk.id);
  const printed = 'Printed ' + timeOf(ed.printed_at, state.pen.tz) + (ed.model && ed.model !== 'template' ? '' : ' by hand');
  const box = $('#paper');
  box.innerHTML = `<article class="news${animate ? ' unfold' : ''}">${paperHTML(ed.paper, { ...facts, team: state.pen.name, day: ed.day, printed, photo: ed.photo || (floor ? floor.snapshot(900, 300, 4).toDataURL('image/png') : null), caption: ed.paper.caption, reader: desk && desk.id })}</article>`;
  $('#paper-note').textContent = ed.model && ed.model !== 'template' ? 'Written by AI from the floor’s notes.' : 'Put together from the floor’s notes.';
  if (ed.day === state.today) { store.set('read:' + slug, state.today); $('#unread').hidden = true; if (floor) floor.setData(floorData()); }
  void notes;
}

async function print(reprint) {
  const box = $('#paper');
  box.innerHTML = `<div class="printing"><canvas width="19" height="10" style="width:114px;height:60px"></canvas><b>Copy is fetching the paper<span class="dots"></span></b>The night desk is writing up yesterday. Give it a few seconds.</div>`;
  const g = box.querySelector('canvas').getContext('2d');
  let f = 0; const anim = setInterval(() => { g.clearRect(0, 0, 19, 10); drawGrid(g, f++ % 2 ? CAT.a : CAT.b, CAT.ink, 0, 0); g.fillStyle = '#f4f0e6'; g.fillRect(14, 3, 5, 2); }, 220);
  try {
    const ed = await api(`/pens/${slug}/papers`, { method: 'POST', key: desk.key, body: { reprint } });
    clearInterval(anim);
    state.paper = { day: ed.day, number: ed.number };
    drawPaper(ed, true);
    if (reprint) toast('Stopped the presses. Here’s the new edition.');
    $('#reprint').hidden = false;
  } catch (e) {
    clearInterval(anim);
    box.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

// ---------- switching, joining, inviting ----------
function show(v) {
  view = v;
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  $('#floorview').hidden = v !== 'floor';
  $('#paperview').hidden = v !== 'paper';
  if (v === 'paper') showPaper(paperDay && paperDay !== state.today ? paperDay : null);
  if (v === 'floor' && floor) floor.resize();
}
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
$('#issues').addEventListener('change', (e) => showPaper(e.target.value));
$('#reprint').addEventListener('click', () => { if (confirm('Print today’s paper again with everything posted since?')) print(true); });
$('#print').addEventListener('click', () => window.print());
$('#invite').addEventListener('click', inviteHelp);

function inviteHelp() {
  const url = `${location.origin}/p/${slug}`;
  navigator.clipboard?.writeText(url);
  toast('Floor link copied. Send it to your team: ' + url, 4200);
}

function join() {
  chairMaker($('#modal'), {
    title: 'Pull up a chair',
    sub: (() => { const n = state.members.filter((m) => !m.bot).length; return `You're joining ${state.pen.name}. ${n ? n + (n === 1 ? ' person is' : ' people are') + ' already here.' : 'You’re the first one in.'}`; })(),
    button: 'Take a desk',
    onSubmit: async ({ name, look }) => {
      if (!name) throw new Error('Pick a name so people know whose desk it is.');
      const out = await api(`/pens/${slug}/members`, { method: 'POST', body: { name, look } });
      desk = { id: out.member.id, key: out.key };
      store.set('desk:' + slug, desk);
      $('#modal').innerHTML = '';
      await refresh();
      show(firstView());
      toast(`Welcome to the floor, ${name}. Set your lamp so people know how you are.`);
    },
  });
}

function render() {
  floor && floor.setData(floorData());
  renderDesk();
  renderFeed();
  $('#unread').hidden = !paperUnread();
}

// ---------- staying live ----------
async function refresh() {
  try {
    const next = await api('/pens/' + slug, { key: desk && desk.key });
    const fresh = next.notes.filter((n) => !seenNotes.has(n.id));
    state = next;
    for (const n of fresh) {
      if (seenNotes.size && n.kind === 'shipped' && (!desk || n.member_id !== desk.id)) {
        floor && floor.ding(n.member_id);
        bell();
        const who = state.members.find((m) => m.id === n.member_id);
        toast(who && who.bot ? n.body : `${who ? who.name : 'Someone'} shipped: ${n.body}`);
      }
    }
    next.notes.forEach((n) => seenNotes.add(n.id));
    const active = document.activeElement;
    const typing = active && (active.id === 'body' || active.id === 'nowtext');
    if (typing) { floor && floor.setData(floorData()); renderFeed(); } else render();
  } catch {}
}
setInterval(() => { if (!document.hidden && state) refresh(); }, 10000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && state) refresh(); });

load().then(() => { if (state) state.notes.forEach((n) => seenNotes.add(n.id)); });
