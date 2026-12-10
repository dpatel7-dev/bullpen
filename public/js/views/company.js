// A company at a glance: every floor's lamps, what shipped today, and what's going on across the floors.
import { esc, headCanvas, KINDS, timeOf, ago, LOCK } from '../common.js';
import { LAMP } from '../floor.js';

const SOURCE = { github: 'GitHub', netlify: 'Netlify', standup: 'Standup' };

export function render(el, S, app) {
  const c = S.company, tz = c.org.tz;
  const vis = c.floors.filter((f) => f.visible);
  const sum = (k) => vis.reduce((a, f) => a + (f[k] || 0), 0);
  const people = vis.reduce((a, f) => a + f.people, 0);
  const stuckNow = vis.reduce((a, f) => a + (f.lamps ? f.lamps.stuck : 0), 0);
  const need = c.feed.filter((n) => (n.kind === 'stuck' || n.kind === 'ask') && !n.resolved_at && !n.bot).concat(c.feed.filter((n) => n.kind === 'stuck' && !n.resolved_at && n.bot)).slice(0, 8);
  const dots = (f) => ['stuck', 'focused', 'free', 'away'].flatMap((s) => Array.from({ length: Math.min(f.lamps[s] || 0, 24) }, () => `<i style="--lc:${LAMP[s] || '#7a7f93'}" title="${s}"></i>`)).join('');

  el.innerHTML = `
    <div class="figures">
      <div class="hero"><b>${sum('shipped_today')}</b><span>shipped today, across ${vis.length} ${vis.length === 1 ? 'floor' : 'floors'}</span></div>
      <div><b>${stuckNow}</b><span>${stuckNow === 1 ? 'person' : 'people'} stuck right now</span></div>
      <div><b>${sum('stuck_open')}</b><span>open blockers</span></div>
      <div><b>${sum('standups')}</b><span>standups of ${people} people today</span></div>
    </div>
    <div class="cogrid">
      <section class="floorlist" aria-label="Floors">
        <h3>Floors</h3>
        ${c.floors.map((f) => f.visible ? `
          <a class="floorrow" href="/p/${f.slug}" data-nav>
            <span class="fname">${f.locked ? `<span class="lock" title="Private floor">${LOCK}</span>` : ''}${esc(f.name)}${f.mine ? '<small>your desk</small>' : ''}</span>
            <span class="lamprow" aria-label="${f.lamps.focused} focused, ${f.lamps.free} free, ${f.lamps.stuck} stuck, ${f.lamps.away} away">${dots(f) || '<small>nobody yet</small>'}</span>
            <span class="fnum"><b>${f.shipped_today}</b> shipped</span>
            <span class="fnum${f.stuck_open ? ' warn' : ''}"><b>${f.stuck_open}</b> open</span>
            <span class="fnum"><b>${f.standups}/${f.people}</b> standups</span>
            <span class="fwhen">${f.last_note_at ? esc(ago(f.last_note_at)) : 'quiet'}</span>
          </a>` : `
          <div class="floorrow locked"><span class="fname"><span class="lock">${LOCK}</span>${esc(f.name)}</span><span class="quiet">Private floor, ${f.people} ${f.people === 1 ? 'person' : 'people'}. Ask someone on it for the invite link.</span></div>`).join('')}
        ${c.admin ? `<button class="addfloor" type="button" data-act="addfloor">+ Add a floor</button>` : ''}
        <section class="needs">
          <h3>Needs a hand</h3>
          ${need.length ? need.map((n) => `<div class="needline k-${n.kind}"><i></i><p><b>${esc(n.who)}</b> ${esc(n.body)}<a class="floortag" href="/p/${n.pen}" data-nav>${esc(n.floor)}</a></p></div>`).join('') : '<p class="quiet">Nobody is stuck and nothing is waiting. Enjoy it.</p>'}
        </section>
      </section>
      <section class="cofeed">
        <h3>Across the company</h3>
        ${c.feed.length ? c.feed.slice(0, 18).map((n) => `
          <article class="note compact k-${n.kind}${n.resolved_at ? ' done' : ''}">
            <span data-look="${n.id}"></span>
            <div class="meta"><b>${esc(n.who)}</b><span class="tag">${KINDS[n.kind].label}</span><a class="floortag" href="/p/${n.pen}" data-nav>${esc(n.floor)}</a>${n.source ? `<span class="src">${SOURCE[n.source] || n.source}</span>` : ''}<span>${esc(timeOf(n.created_at, tz))}</span></div>
            <p>${esc(n.body)}</p>
          </article>`).join('') : '<div class="empty">Nothing posted in the last few days.</div>'}
      </section>
    </div>`;
  el.querySelectorAll('[data-look]').forEach((s) => { const n = c.feed.find((x) => x.id === +s.dataset.look); s.replaceWith(headCanvas(n && n.look, 28, 'free', n && n.bot)); });
  void app;
}
