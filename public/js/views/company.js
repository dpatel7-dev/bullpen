// The company overview: every team at a glance, what needs help, and the latest updates.
import { esc, headCanvas, KINDS, timeOf, LOCK } from '../common.js';
import { icon } from '../icons.js';

const SOURCE = { github: 'from GitHub', netlify: 'from Netlify', standup: 'from standup' };
const STATUS_COLOR = { focused: 'var(--focused)', free: 'var(--free)', stuck: 'var(--stuck)', away: 'var(--away)' };

export function render(el, S, app) {
  const c = S.company, tz = c.org.tz;
  const vis = c.floors.filter((f) => f.visible);
  const sum = (k) => vis.reduce((a, f) => a + (f[k] || 0), 0);
  const people = vis.reduce((a, f) => a + f.people, 0);
  const here = vis.reduce((a, f) => a + (f.lamps ? f.lamps.focused + f.lamps.free + f.lamps.stuck : 0), 0);
  const stuckNow = vis.reduce((a, f) => a + (f.lamps ? f.lamps.stuck : 0), 0);
  const dots = (f) => ['stuck', 'free', 'focused', 'away'].flatMap((s) => Array.from({ length: Math.min(f.lamps[s] || 0, 24) }, () => `<i style="--lc:${STATUS_COLOR[s]}" title="${s}"></i>`)).join('');
  const need = c.feed.filter((n) => (n.kind === 'stuck' || n.kind === 'ask') && !n.resolved_at).slice(0, 8);

  el.innerHTML = `
    <section class="card stats" aria-label="Today across the company">
      <div class="stat"><b>${here} <small>of ${people}</small></b><span>at their desk</span></div>
      <div class="stat"><b>${sum('shipped_today')}</b><span>finished today</span></div>
      <div class="stat${stuckNow ? ' warn' : ''}"><b>${stuckNow}</b><span>${stuckNow === 1 ? 'person is' : 'people are'} stuck</span></div>
      <div class="stat"><b>${sum('standups')} <small>of ${people}</small></b><span>did their standup</span></div>
    </section>
    <div class="dash">
      <div class="col">
        <section class="card" aria-labelledby="teams-h">
          <h2 class="card-h" id="teams-h">${icon('people')}Teams<small class="grow"></small>${c.admin ? `<button class="btn small ghost" type="button" data-act="addteam">${icon('plus')}Add a team</button>` : ''}</h2>
          <table class="teamtable">
            <thead><tr><th>Team</th><th>Status</th><th class="num">Finished today</th><th class="num">Need help</th><th class="num">Standups</th></tr></thead>
            <tbody>${c.floors.map((f) => f.visible ? `
              <tr><td><a href="/p/${f.slug}" data-nav>${f.locked ? LOCK : ''}<b>${esc(f.name)}</b></a>${f.mine ? ' <span class="badge">yours</span>' : ''}</td>
                <td><span class="lamprow" aria-label="${f.lamps.focused} focused, ${f.lamps.free} free, ${f.lamps.stuck} stuck, ${f.lamps.away} away">${dots(f) || '<small>nobody yet</small>'}</span></td>
                <td class="num">${f.shipped_today}</td><td class="num${f.stuck_open ? ' warn' : ''}">${f.stuck_open}</td><td class="num">${f.standups} of ${f.people}</td></tr>` : `
              <tr><td>${LOCK}<b>${esc(f.name)}</b></td><td colspan="4" class="quiet">Private team, ${f.people} ${f.people === 1 ? 'person' : 'people'}. Ask someone on it for the invite link.</td></tr>`).join('')}</tbody>
          </table>
        </section>
        <section class="card" aria-labelledby="co-feed-h">
          <h2 class="card-h" id="co-feed-h">Latest updates</h2>
          <div class="updates">${c.feed.length ? c.feed.slice(0, 15).map((n) => `
            <article class="update k-${n.kind}${n.resolved_at ? ' done' : ''}"><span data-look="${n.id}"></span>
              <div class="meta"><b>${esc(n.who)}</b><span class="tag">${icon(n.kind)}${KINDS[n.kind].label}</span><a class="chip" href="/p/${n.pen}" data-nav>${esc(n.floor)}</a>${n.source ? `<span class="chip">${SOURCE[n.source] || n.source}</span>` : ''}<span>${esc(timeOf(n.created_at, tz))}</span></div>
              <p>${esc(n.body)}</p></article>`).join('') : '<div class="empty">Nothing posted in the last few days.</div>'}</div>
        </section>
      </div>
      <div class="col">
        <section class="card" aria-labelledby="co-need-h">
          <h2 class="card-h" id="co-need-h">Needs help<small class="grow"></small>${need.length ? `<span class="pill s-stuck">${need.length} open</span>` : ''}</h2>
          ${need.length ? need.map((n) => `<div class="need k-${n.kind}">${icon(n.kind)}<p><b>${esc(n.who)}</b> ${n.kind === 'stuck' ? 'is stuck:' : 'asked:'} ${esc(n.body)} <a class="chip" href="/p/${n.pen}" data-nav>${esc(n.floor)}</a></p></div>`).join('') : '<p class="quiet">Nobody needs help right now.</p>'}
        </section>
        <section class="card">
          <h2 class="card-h">${icon('summary')}Today's summary</h2>
          <p class="quiet">${c.paper ? 'The company summary for today is ready.' : 'A short summary of every open team, written from yesterday’s updates.'}</p>
          <a class="btn ghost small" href="/c/${c.org.slug}/summary" data-nav>Read it</a>
        </section>
        <section class="card">
          <h2 class="card-h">${icon('report')}This week</h2>
          <p class="quiet">What got done across the company, what's stuck, and who helped.</p>
          <a class="btn ghost small" href="/c/${c.org.slug}/report" data-nav>See the weekly report</a>
        </section>
      </div>
    </div>`;
  el.querySelectorAll('[data-look]').forEach((s) => { const n = c.feed.find((x) => x.id === +s.dataset.look); s.replaceWith(headCanvas(n && n.look, 34, 'free', n && n.bot)); });
  void app;
}
