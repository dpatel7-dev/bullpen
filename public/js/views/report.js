// The weekly report: the week's numbers, worked out fresh, and a short write-up for whoever runs the team.
import { $, esc, api, toast, shortDay } from '../common.js';
import { icon } from '../icons.js';

const said = (n) => (n.kind === 'stuck' ? ' is stuck: ' : n.kind === 'ask' ? ' asked: ' : ': ');
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// one series, so no legend: the title says what's plotted; the busiest day carries its number,
// the rest are in the tooltip and in the table underneath
function chart(days) {
  const max = Math.max(1, ...days.map((d) => d.shipped));
  const top = days.reduce((b, d, i) => (d.shipped > days[b].shipped ? i : b), 0);
  const W = 336, H = 150, base = 120, slot = W / 7, bw = 22;
  const bars = days.map((d, i) => {
    const h = d.shipped ? Math.max(4, Math.round((d.shipped / max) * 92)) : 0;
    const x = Math.round(i * slot + (slot - bw) / 2), y = base - h;
    const path = h ? `M${x},${base}V${y + 4}q0,-4 4,-4h${bw - 8}q4,0 4,4V${base}Z` : '';
    return `<g class="col" data-i="${i}"><rect class="hit" x="${Math.round(i * slot)}" y="0" width="${Math.ceil(slot)}" height="${H}" />
      ${path ? `<path class="bar" d="${path}" />` : ''}${i === top && d.shipped ? `<text class="val" x="${x + bw / 2}" y="${y - 6}">${d.shipped}</text>` : ''}
      <text class="dow" x="${x + bw / 2}" y="${base + 18}">${DOW[i]}</text></g>`;
  }).join('');
  return `<section class="card wchart"><h2 class="card-h">${icon('report')}Finished each day</h2>
    <div class="plot"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Updates marked done each day this week: ${days.map((d, i) => `${DOW[i]} ${d.shipped}`).join(', ')}">
      <line class="axis" x1="0" x2="${W}" y1="${base}" y2="${base}" />${bars}</svg><div class="ctip" hidden></div></div>
    <details class="tableview"><summary>Show as a table</summary><table><thead><tr><th>Day</th><th class="num">Done</th><th class="num">Stuck</th><th class="num">Updates</th></tr></thead>
      <tbody>${days.map((d, i) => `<tr><td>${DOW[i]} ${esc(shortDay(d.day))}</td><td class="num">${d.shipped}</td><td class="num">${d.stuck}</td><td class="num">${d.notes}</td></tr>`).join('')}</tbody></table></details>
  </section>`;
}

export async function render(el, S, app) {
  const org = S.kind === 'org';
  const base = org ? `/orgs/${S.slug}/reports` : `/pens/${S.slug}/reports`;
  const canWrite = org ? true : S.floor.you != null || S.floor.admin;
  const week = S.sub && /^\d{4}-\d{2}-\d{2}$/.test(S.sub) ? S.sub : '';
  el.innerHTML = '<p class="loading">Adding up the week…</p>';
  let data;
  try { data = await api(base + (week ? '?week=' + week : '')); }
  catch (e) { el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const st = data.stats, t = st.totals, r = data.report;
  const weeks = [...new Set([data.current_week, ...[1, 2, 3, 4].map((i) => addDays(data.current_week, -7 * i)), ...data.weeks, data.week])].sort().reverse();
  const delta = t.shipped - st.last_week_shipped;
  const noteBy = new Map([...st.shipped.map((n) => [n.id, { ...n, kind: 'shipped' }]), ...st.open.map((n) => [n.id, n])]);
  const who = (n) => `<b>${esc(n.who)}</b>${n.floor ? ` <span class="chip">${esc(n.floor)}</span>` : ''}`;
  const upRate = t.standups_possible ? Math.round((t.standups / t.standups_possible) * 100) : 0;

  el.innerHTML = `
    <div class="viewbar">
      <label class="pick"><span class="sr">Week</span><select id="week">${weeks.map((w) => `<option value="${w}" ${w === data.week ? 'selected' : ''}>${w === data.current_week ? 'This week' : 'Week of ' + esc(shortDay(w))}</option>`).join('')}</select></label>
      <small>${esc(shortDay(st.week))} to ${esc(shortDay(st.end))}${st.current ? ' (so far)' : ''}</small>
      <span class="grow"></span>
      ${canWrite && t.notes && r ? `<button class="btn small ghost" type="button" data-write>${icon('refresh')}Write it again</button>` : ''}
      <button class="btn small ghost" type="button" id="printit">${icon('print')}Print</button>
    </div>
    <section class="card stats" aria-label="The week in numbers">
      <div class="stat"><b>${t.shipped}</b><span>finished${st.last_week_shipped || t.shipped ? ` (${delta === 0 ? 'same as' : Math.abs(delta) + (delta > 0 ? ' more than' : ' fewer than')} last week)` : ''}</span></div>
      <div class="stat${t.stuck - t.sorted > 0 ? ' warn' : ''}"><b>${t.stuck}</b><span>times someone was stuck (${t.sorted} sorted)</span></div>
      <div class="stat"><b>${st.median_hours_to_sort == null ? '–' : st.median_hours_to_sort < 1 ? 'under 1h' : st.median_hours_to_sort + 'h'}</b><span>usual wait for help</span></div>
      <div class="stat"><b>${t.standups_possible ? upRate + '%' : t.standups}</b><span>${t.standups_possible ? `of standups done (${t.standups} of ${t.standups_possible})` : 'standups'}</span></div>
    </section>
    <div class="reportgrid">
      <div class="col">
        <article class="card writeup" id="writeup">${r ? writeup(r, noteBy, who) : t.notes
          ? (canWrite ? `<h2 class="card-h">The week in a few lines</h2><p class="quiet">Get a short write-up of this week: what got done, what's stuck, and what's coming next. The AI reads the team's updates and standups for you.</p><button class="btn" type="button" data-write>Write it up</button>` : '<div class="empty">No write-up for this week yet.</div>')
          : '<div class="empty">Nothing was posted this week, so there’s nothing to write up.</div>'}</article>
        <section class="card"><h2 class="card-h">${icon('shipped')}Finished this week</h2>${st.shipped.length ? `<ul class="ticks">${st.shipped.map((n) => `<li>${icon('shipped')}<span>${who(n)}: ${esc(n.body)}</span></li>`).join('')}</ul>` : '<p class="quiet">Nothing finished yet.</p>'}</section>
      </div>
      <div class="col">
        ${chart(st.days)}
        <section class="card"><h2 class="card-h">${icon('stuck')}Still waiting</h2>${st.open.length ? `<ul class="openlist">${st.open.map((n) => `<li class="k-${n.kind}">${icon(n.kind)}<span>${who(n)}${said(n)}${esc(n.body)} <small>${n.age_days ? n.age_days + (n.age_days === 1 ? ' day' : ' days') : 'today'}</small></span></li>`).join('')}</ul>` : '<p class="quiet">Nothing is stuck. Nothing is waiting.</p>'}</section>
        <section class="card"><h2 class="card-h">${icon('people')}Who did what</h2>${st.people.length ? `<table><thead><tr><th>Name</th><th class="num">Done</th><th class="num">Updates</th><th class="num">Helped</th></tr></thead><tbody>${st.people.map((p) => `<tr><td>${esc(p.name)}${org && p.floor ? ` <small>${esc(p.floor)}</small>` : ''}</td><td class="num">${p.shipped}</td><td class="num">${p.notes}</td><td class="num">${p.helped}</td></tr>`).join('')}</tbody></table>` : '<p class="quiet">Nobody posted this week.</p>'}</section>
      </div>
    </div>`;

  $('#week', el).addEventListener('change', (e) => app.go(`/${org ? 'c' : 'p'}/${S.slug}/report${e.target.value === data.current_week ? '' : '/' + e.target.value}`));
  $('#printit', el).addEventListener('click', () => window.print());
  el.querySelectorAll('[data-write]').forEach((btn) => btn.addEventListener('click', async () => {
    btn.disabled = true;
    $('#writeup', el).innerHTML = '<p class="loading">Reading the week… this takes a few seconds.</p>';
    try { await api(base, { method: 'POST', body: { week: data.week, rewrite: !!r } }); toast(r ? 'Written again.' : 'Written.'); }
    catch (e) { toast(e.message); }
    render(el, S, app);
  }));
  // point at a day for its numbers
  const plot = $('.wchart .plot', el), tip = $('.ctip', el);
  plot.addEventListener('pointermove', (e) => {
    const g = e.target.closest('.col'); if (!g) { tip.hidden = true; return; }
    const d = st.days[+g.dataset.i];
    tip.innerHTML = `<b>${DOW[+g.dataset.i]} ${esc(shortDay(d.day))}</b>${d.shipped} done · ${d.stuck} stuck · ${d.notes} updates`;
    const box = plot.getBoundingClientRect(), gb = g.getBoundingClientRect();
    tip.style.left = (gb.left - box.left + gb.width / 2) + 'px'; tip.hidden = false;
    plot.querySelectorAll('.col').forEach((c) => c.classList.toggle('on', c === g));
  });
  plot.addEventListener('pointerleave', () => { tip.hidden = true; plot.querySelectorAll('.col').forEach((c) => c.classList.remove('on')); });
}

function writeup(r, noteBy, who) {
  const w = r.report;
  const themes = (w.themes || []).map((t) => `<section class="theme"><h4>${esc(t.title)}</h4><p>${esc(t.body)}</p>${(t.note_ids || []).length ? `<ul>${t.note_ids.map((id) => noteBy.get(id)).filter(Boolean).map((n) => `<li>${who(n)}: ${esc(n.body)}</li>`).join('')}</ul>` : ''}</section>`).join('');
  const watch = (w.watch || []).map((x) => { const n = noteBy.get(x.note_id); return n ? `<li class="k-${n.kind}">${icon(n.kind)}<span>${who(n)}${said(n)}${esc(n.body)}${x.why ? `<em>${esc(x.why)}</em>` : ''}</span></li>` : ''; }).join('');
  return `
    <h2 class="headline">${esc(w.headline)}</h2>
    <p class="summary">${esc(w.summary)}</p>
    ${themes}
    ${watch ? `<h3>Needs a look</h3><ul class="watch">${watch}</ul>` : ''}
    ${(w.next_week || []).length ? `<h3>Coming up</h3><ul class="next">${w.next_week.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <p class="byline">${r.model && r.model !== 'template' ? 'Written by AI from the week’s updates and standups' : 'Put together from the week’s updates'}.</p>`;
}
