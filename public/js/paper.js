// The daily summary: one page a day, written from what the team posted.
// The writing comes from the AI (or, if it's out, from a plain template). The personal parts,
// like "Waiting on you", are filled in here in the browser from the updates themselves.
import { icon } from './icons.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function longDate(dayIso) {
  const [y, m, d] = dayIso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

// paper: what the AI (or the template) wrote. extra: the facts from the updates, for this reader.
export function summaryHTML(paper, extra) {
  const p = paper || {};
  const lead = (p.lead || []).map((t) => `<p>${esc(t)}</p>`).join('');
  const li = (k, who, body, after = '') => `<li class="k-${k}">${icon(k)}<span><b class="who">${esc(who)}</b>${esc(body)}${after}</span></li>`;
  // older summaries were written as a newspaper ("WANTED: ... Ask Theo."), so tidy those up
  const plainAsk = (t) => String(t || '').replace(/^(WANTED|SEEKING|FOR TRADE):\s*/i, '').replace(/\s*(Ask|Reply to) [A-Z][\w'-]*\.?$/, '');
  const caption = p.caption && !/paper|print|edition/i.test(p.caption) ? p.caption : 'The office when this summary was written.';
  const done = (extra.shipped || []).slice(0, 12).map((s) => li('shipped', s.who, s.body)).join('');
  const waiting = (extra.waiting || []).slice(0, 6).map((s) => li('ask', s.who, s.body)).join('');
  const plans = (extra.plans || []).slice(0, 8).map((s) => li('plan', s.who, s.body)).join('');
  const stuck = (p.stuck || []).slice(0, 6).map((s) => li('stuck', s.who, s.what, s.hint ? `<span class="hint">${esc(s.hint)}</span>` : '')).join('');
  const asks = (p.classifieds || []).slice(0, 6).map((a) => li('ask', a.who || 'Someone', plainAsk(a.ad))).join('');
  const briefs = (p.briefs || []).slice(0, 3).map((b) => li('fyi', b.title, b.body)).join('');
  return `
  <div class="sumgrid">
    <section class="card wide">
      <div class="sumtop">
        <div>
          <p class="when">${esc(longDate(extra.day))}</p>
          <h2>${esc(p.headline || 'A quiet day')}</h2>
          ${p.deck ? `<p class="deck">${esc(p.deck)}</p>` : ''}
          <div class="lead">${lead || '<p>Nobody posted anything yesterday. That happens. Post an update when you finish something, and it will be here tomorrow.</p>'}</div>
          ${p.weather?.label ? `<div class="mood"><b>Team mood: ${esc(p.weather.label)}</b><span>${esc(p.weather.line || '')}</span></div>` : ''}
        </div>
        ${extra.photo ? `<figure><img src="${extra.photo}" alt="The team's pixel office when this summary was made"><figcaption>${esc(caption)}</figcaption></figure>` : ''}
      </div>
    </section>
    ${extra.reader != null ? `<section class="card${waiting ? ' foryou' : ''}"><h2 class="card-h">${icon('bell')}Waiting on you</h2>${waiting ? `<ul class="list">${waiting}</ul>` : '<p class="quiet">Nobody is waiting on you. Good morning!</p>'}</section>` : ''}
    <section class="card"><h2 class="card-h">${icon('shipped')}Finished</h2>${done ? `<ul class="list">${done}</ul>` : '<p class="quiet">Nothing was finished yesterday.</p>'}</section>
    <section class="card"><h2 class="card-h">${icon('stuck')}Needs help</h2>${stuck ? `<ul class="list">${stuck}</ul>` : '<p class="quiet">Nobody is stuck.</p>'}</section>
    <section class="card"><h2 class="card-h">${icon('ask')}Open questions</h2>${asks ? `<ul class="list">${asks}</ul>` : '<p class="quiet">No open questions.</p>'}</section>
    <section class="card"><h2 class="card-h">${icon('plan')}Plans for today</h2>${plans ? `<ul class="list">${plans}</ul>` : '<p class="quiet">Nobody has shared a plan yet.</p>'}</section>
    ${briefs ? `<section class="card"><h2 class="card-h">${icon('fyi')}Also worth knowing</h2><ul class="list">${briefs}</ul></section>` : ''}
    ${p.quote?.text ? `<section class="card quote"><h2 class="card-h">Said yesterday</h2><blockquote>“${esc(p.quote.text)}”</blockquote><p>${esc(p.quote.who)}</p></section>` : ''}
  </div>`;
}

// the facts the summary needs from the updates (who finished what, plans, what's waiting on you)
export function factsFromNotes(notes, members, readerId) {
  const name = (n) => n.who || (members.find((m) => m.id === n.member_id) || {}).name || 'Someone';
  const open = (n) => !n.resolved_at;
  const shipped = notes.filter((n) => n.kind === 'shipped').map((n) => ({ who: name(n), body: n.body }));
  const plans = notes.filter((n) => n.kind === 'plan').map((n) => ({ who: name(n), body: n.body }));
  const waiting = readerId == null ? [] : notes.filter((n) => (n.kind === 'ask' || n.kind === 'stuck') && open(n) && (n.mentions || []).includes(readerId) && n.member_id !== readerId)
    .map((n) => ({ who: name(n), body: n.body }));
  return {
    shipped, plans, waiting,
    counts: { shipped: shipped.length, stuck: notes.filter((n) => n.kind === 'stuck' && open(n)).length, asks: notes.filter((n) => n.kind === 'ask' && open(n)).length, notes: notes.length },
  };
}
