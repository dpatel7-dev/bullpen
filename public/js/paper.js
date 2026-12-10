// The Morning Edition: one front page a day, printed from what the team wrote on the floor.
// The writing comes from the AI (or, if it's out, from a plain template). Everything personal,
// like "Waiting on you", is filled in here in the browser from the notes themselves.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function longDate(dayIso) {
  const [y, m, d] = dayIso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

const WEATHER_ICON = {
  sunny: '<svg viewBox="0 0 12 12" class="pxi" aria-hidden="true"><path fill="#f2b632" d="M4 2h4v1H4zM3 3h6v6H3zM2 4h8v4H2zM4 9h4v1H4z"/><path fill="#f2b632" d="M5 0h2v1H5zM5 11h2v1H5zM0 5h1v2H0zM11 5h1v2h-1z"/></svg>',
  cloudy: '<svg viewBox="0 0 12 12" class="pxi" aria-hidden="true"><path fill="#9aa0ad" d="M3 4h4v1H3zM2 5h7v1H2zM1 6h10v3H1zM2 9h8v1H2z"/><path fill="#f2b632" d="M8 2h2v1H8zM7 3h4v2H7z"/></svg>',
  stormy: '<svg viewBox="0 0 12 12" class="pxi" aria-hidden="true"><path fill="#6b7280" d="M3 2h4v1H3zM2 3h7v1H2zM1 4h10v3H1zM2 7h8v1H2z"/><path fill="#f2b632" d="M6 8h2v1H6zM5 9h2v1H5zM6 10h1v2H6z"/></svg>',
  quiet: '<svg viewBox="0 0 12 12" class="pxi" aria-hidden="true"><path fill="#9aa0ad" d="M6 2h3v1H6zM5 3h2v1H5zM4 4h2v4H4zM5 8h2v1H5zM6 9h3v1H6z"/></svg>',
};
function weatherKind(c) {
  if (!c.notes) return 'quiet';
  if (c.stuck > c.shipped) return 'stormy';
  if (c.stuck) return 'cloudy';
  return 'sunny';
}

// paper: what the AI (or the template) wrote. extra: the facts from the notes, for this reader.
export function paperHTML(paper, extra) {
  const p = paper || {};
  const c = extra.counts || { shipped: 0, stuck: 0, asks: 0, notes: 0 };
  const lead = (p.lead || []).map((t, i) => `<p${i === 0 ? ' class="first"' : ''}>${esc(t)}</p>`).join('');
  const shipped = (extra.shipped || []).slice(0, 8).map((s) => `<li><b>${esc(s.who)}</b> ${esc(s.body)}</li>`).join('');
  const waiting = (extra.waiting || []).slice(0, 4).map((s) => `<li><b>${esc(s.who)}</b> asked: ${esc(s.body)}</li>`).join('');
  const plans = (extra.plans || []).slice(0, 5).map((s) => `<li><b>${esc(s.who)}</b> ${esc(s.body)}</li>`).join('');
  const stuck = (p.stuck || []).slice(0, 4).map((s) => `<div class="stuckline"><b>${esc(s.who)}</b> ${esc(s.what)}${s.hint ? `<span class="hint">${esc(s.hint)}</span>` : ''}</div>`).join('');
  const ads = (p.classifieds || []).slice(0, 5).map((a) => `<p class="ad">${esc(a.ad)}</p>`).join('');
  const briefs = (p.briefs || []).slice(0, 3).map((b) => `<article class="brief"><h4>${esc(b.title)}</h4><p>${esc(b.body)}</p></article>`).join('');
  const wk = weatherKind(c);
  return `
  <header class="mast">
    <div class="ear left"><span>No. ${esc(p.number || 1)}</span><span>Free for staff</span></div>
    <div class="title"><span class="team">${esc(extra.team)}</span><h2>${esc(extra.masthead || 'The Morning Edition')}</h2></div>
    <div class="ear right weather">${WEATHER_ICON[wk]}<span><b>${esc(p.weather?.label || 'Clear')}</b>${esc(p.weather?.line || '')}</span></div>
  </header>
  <div class="dateline"><span>${esc(longDate(extra.day))}</span><span>${esc(extra.printed || '')}</span></div>
  <div class="front">
    <section class="lead">
      <p class="kicker">Front page</p>
      <h3 class="headline">${esc(p.headline || 'A quiet day on the floor')}</h3>
      ${p.deck ? `<p class="deck">${esc(p.deck)}</p>` : ''}
      <p class="byline">By Copy, staff cat</p>
      ${extra.photo ? `<figure class="photo"><img src="${extra.photo}" alt="The office floor, as it looked when the paper was printed"><figcaption>${esc(extra.caption || 'The floor, as the paper went to print.')}</figcaption></figure>` : ''}
      <div class="body">${lead || '<p class="first">Nobody wrote anything on the floor yesterday. That happens. Write a line when you ship something and it will be here tomorrow.</p>'}</div>
    </section>
    <aside class="side">
      ${waiting ? `<section class="foryou"><span class="stamp">For you</span><h4>Waiting on you</h4><ul>${waiting}</ul></section>` : extra.reader ? `<section class="foryou clear"><span class="stamp">For you</span><h4>Waiting on you</h4><p>Nothing. Nobody is waiting on you this morning.</p></section>` : ''}
      <section><h4>Shipped</h4>${shipped ? `<ul class="ticks">${shipped}</ul>` : '<p class="none">Nothing shipped. The whiteboard is clean.</p>'}</section>
      <section><h4>Still stuck</h4>${stuck || '<p class="none">Nobody is stuck. Enjoy it.</p>'}</section>
    </aside>
  </div>
  <div class="lower">
    <section class="briefs"><h4 class="rule">In brief</h4>${briefs || '<p class="none">No news is good news.</p>'}</section>
    <section class="classifieds"><h4 class="rule">Classifieds</h4>${ads || '<p class="none">No open asks. Post one on the floor.</p>'}</section>
    <section class="quote"><h4 class="rule">Overheard</h4>${p.quote?.text ? `<blockquote>“${esc(p.quote.text)}”</blockquote><p class="who">${esc(p.quote.who)}</p>` : '<p class="none">The floor was quiet.</p>'}
      ${plans ? `<h4 class="rule">On today’s list</h4><ul class="plans">${plans}</ul>` : ''}</section>
  </div>
  <footer class="numbers">
    <span><b>${c.shipped}</b> shipped</span><span><b>${c.stuck}</b> stuck</span><span><b>${c.asks}</b> open asks</span><span><b>${c.notes}</b> notes in all</span>
    <span class="ed">${esc(p.editor || '')}</span>
  </footer>`;
}

// the same paper, built from the floor's notes (used for the pretend team, and to work out the facts)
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
