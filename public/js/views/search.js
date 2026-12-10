// Search: every update, standup and summary you can see.
import { $, esc, api, KINDS, niceDay, shortDay } from '../common.js';
import { icon } from '../icons.js';

let timer = null;
const mark = (text, q) => {
  const safe = esc(text);
  if (!q) return safe;
  const words = q.trim().split(/\s+/).filter((w) => w.length > 1).map((w) => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return words.length ? safe.replace(new RegExp(`(${words.join('|')})`, 'gi'), '<mark>$1</mark>') : safe;
};

export function render(el, S, app) {
  const org = S.kind === 'org';
  const scope = org ? `org=${S.slug}` : `pen=${S.slug}`;
  const p = new URLSearchParams(location.search);
  el.innerHTML = `
    <form id="sform" role="search">
      <label class="searchbox">${icon('search')}<span class="sr">Search</span><input id="q" name="q" type="search" placeholder="Type a word to search ${org ? 'every team' : 'this team'}" value="${esc(p.get('q') || '')}" autocomplete="off"></label>
      <div class="filters">
        <label>Type<select name="kind"><option value="">Anything</option>${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${p.get('kind') === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
        <label>Person<select name="person" id="person"><option value="">Anyone</option>${p.get('person') ? `<option selected>${esc(p.get('person'))}</option>` : ''}</select></label>
        <label>From<input type="date" name="from" value="${esc(p.get('from') || '')}"></label>
        <label>To<input type="date" name="to" value="${esc(p.get('to') || '')}"></label>
      </div>
    </form>
    <div id="results" aria-live="polite"></div>`;
  const form = $('#sform', el);
  const run = async () => {
    const fd = new FormData(form);
    const params = new URLSearchParams();
    for (const [k, v] of fd) if (v) params.set(k, v);
    history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : ''));
    const out = $('#results', el);
    const empty = ![...params.keys()].length;
    out.innerHTML = empty ? '<div class="empty">Type a word above, or choose a person or a type, to look back through everything the team has posted.</div>' : '<p class="quiet">Looking…</p>';
    let r;
    try { r = await api(`/search?${scope}&${params}`); } catch (e) { out.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
    const sel = $('#person', el);
    if (sel.options.length <= 2) sel.innerHTML = `<option value="">Anyone</option>${r.people.map((n) => `<option ${params.get('person') === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}`;
    if (empty) return;
    const q = params.get('q') || '';
    const team = (f) => (org && f ? `<span class="chip">${esc(f)}</span>` : '');
    const total = r.notes.length + r.standups.length + r.papers.length;
    out.innerHTML = total ? `
      <p class="quiet">Found ${total} ${total === 1 ? 'thing' : 'things'}.</p>
      ${r.papers.length ? `<section class="card" style="margin-bottom:18px"><h2 class="card-h">${icon('summary')}Daily summaries</h2>${r.papers.map((x) => `<a class="result" href="/p/${x.pen}/summary/${x.day}" data-nav><span class="when">${esc(niceDay(x.day))}${team(x.floor)}</span><p><b>${mark(x.headline, q)}</b><br><span class="quiet">${mark(x.deck, q)}</span></p></a>`).join('')}</section>` : ''}
      ${r.notes.length ? `<section class="card" style="margin-bottom:18px"><h2 class="card-h">${icon('today')}Updates <small>${r.notes.length}${r.notes.length === 80 ? '+' : ''}</small></h2>${r.notes.map((n) => `<div class="result k-${n.kind}${n.resolved_at ? ' done' : ''}"><span class="when">${esc(shortDay(n.created_at.slice(0, 10)))}${team(n.floor)}</span><p><b>${esc(n.who)}</b> <span class="tag">${icon(n.kind)}${KINDS[n.kind].label}</span> ${mark(n.body, q)}${n.link ? ` <a href="${esc(n.link)}" target="_blank" rel="noopener">open ↗</a>` : ''}</p></div>`).join('')}</section>` : ''}
      ${r.standups.length ? `<section class="card"><h2 class="card-h">${icon('standup')}Standups</h2>${r.standups.map((s) => `<div class="result"><span class="when">${esc(shortDay(s.day))}${team(s.floor)}</span><p><b>${esc(s.who)}</b> ${[s.yesterday && 'Got done: ' + mark(s.yesterday, q), s.today && 'Today: ' + mark(s.today, q), s.blockers && '<span class="warn">In the way: ' + mark(s.blockers, q) + '</span>'].filter(Boolean).join(' · ')}</p></div>`).join('')}</section>` : ''}`
      : '<div class="empty">Nothing found. Try a shorter word, or a wider date range.</div>';
  };
  form.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 280); });
  form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
  run();
  setTimeout(() => $('#q', el).focus(), 30);
  void app;
}
