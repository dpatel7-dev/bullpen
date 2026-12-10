// Search and history: every note, standup and paper you can see.
import { $, esc, api, KINDS, niceDay, shortDay } from '../common.js';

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
    <form class="searchbar" id="sform" role="search">
      <label class="q"><span class="sr">Search</span><input id="q" name="q" type="search" placeholder="${org ? 'Search every floor you can see' : 'Search this floor'}: notes, standups, papers" value="${esc(p.get('q') || '')}" autocomplete="off"></label>
      <div class="filters">
        <label><span>Kind</span><select name="kind"><option value="">Any</option>${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${p.get('kind') === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
        <label><span>Person</span><select name="person" id="person"><option value="">Anyone</option>${p.get('person') ? `<option selected>${esc(p.get('person'))}</option>` : ''}</select></label>
        <label><span>From</span><input type="date" name="from" value="${esc(p.get('from') || '')}"></label>
        <label><span>To</span><input type="date" name="to" value="${esc(p.get('to') || '')}"></label>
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
    if (![...params.keys()].length) { out.innerHTML = '<div class="empty">Type a word, or pick a person or a kind of note, to look back through the history.</div>'; }
    else out.innerHTML = '<p class="quiet">Looking…</p>';
    let r;
    try { r = await api(`/search?${scope}&${params}`); } catch (e) { out.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
    const sel = $('#person', el);
    if (sel.options.length <= 2) sel.innerHTML = `<option value="">Anyone</option>${r.people.map((n) => `<option ${params.get('person') === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}`;
    if (![...params.keys()].length) return;
    const q = params.get('q') || '';
    const floorTag = (f) => (org && f ? `<span class="floortag">${esc(f)}</span>` : '');
    const total = r.notes.length + r.standups.length + r.papers.length;
    out.innerHTML = total ? `
      ${r.papers.length ? `<section class="rgroup"><h3>Papers</h3>${r.papers.map((x) => `<a class="hit paperhit" href="/p/${x.pen}/paper/${x.day}" data-nav><span class="when">${esc(niceDay(x.day))}${floorTag(x.floor)}</span><b>${mark(x.headline, q)}</b><small>${mark(x.deck, q)}</small></a>`).join('')}</section>` : ''}
      ${r.notes.length ? `<section class="rgroup"><h3>Notes <small>${r.notes.length}${r.notes.length === 80 ? '+' : ''}</small></h3>${r.notes.map((n) => `<div class="hit k-${n.kind}${n.resolved_at ? ' done' : ''}"><span class="when">${esc(shortDay(n.created_at.slice(0, 10)))}${floorTag(n.floor)}</span><p><b>${esc(n.who)}</b> <span class="tag">${KINDS[n.kind].label}</span> ${mark(n.body, q)}${n.link ? ` <a href="${esc(n.link)}" target="_blank" rel="noopener">↗</a>` : ''}</p></div>`).join('')}</section>` : ''}
      ${r.standups.length ? `<section class="rgroup"><h3>Standups</h3>${r.standups.map((s) => `<div class="hit"><span class="when">${esc(shortDay(s.day))}${floorTag(s.floor)}</span><p><b>${esc(s.who)}</b> ${[s.yesterday && 'Done: ' + mark(s.yesterday, q), s.today && 'Today: ' + mark(s.today, q), s.blockers && '<span class="blk">Blocked: ' + mark(s.blockers, q) + '</span>'].filter(Boolean).join(' · ')}</p></div>`).join('')}</section>` : ''}`
      : '<div class="empty">Nothing matches. Try fewer words, or a wider date range.</div>';
  };
  form.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 280); });
  form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
  run();
  setTimeout(() => $('#q', el).focus(), 30);
  void app;
}
