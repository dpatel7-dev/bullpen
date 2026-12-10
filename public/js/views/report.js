// The weekly report: the week's numbers, worked out fresh, and a short write-up for whoever runs the team.
import { $, esc, api, toast, shortDay } from '../common.js';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// one series, so no legend: the title says what's plotted; the tallest day gets its number, the rest are in the tooltip and the table
function chart(days, today) {
  const max = Math.max(1, ...days.map((d) => d.shipped));
  const top = days.reduce((b, d, i) => (d.shipped > days[b].shipped ? i : b), 0);
  const W = 336, H = 150, base = 120, slot = W / 7, bw = 22;
  const bars = days.map((d, i) => {
    const h = d.shipped ? Math.max(4, Math.round((d.shipped / max) * 92)) : 0;
    const x = Math.round(i * slot + (slot - bw) / 2), y = base - h;
    const future = d.day > today;
    const path = h ? `M${x},${base}V${y + 4}q0,-4 4,-4h${bw - 8}q4,0 4,4V${base}Z` : '';
    return `<g class="col${future ? ' future' : ''}" data-i="${i}">
      <rect class="hit" x="${Math.round(i * slot)}" y="0" width="${Math.ceil(slot)}" height="${H}" />
      ${path ? `<path class="bar" d="${path}" />` : ''}
      ${i === top && d.shipped ? `<text class="val" x="${x + bw / 2}" y="${y - 6}">${d.shipped}</text>` : ''}
      <text class="dow" x="${x + bw / 2}" y="${base + 18}">${DOW[i]}</text>
    </g>`;
  }).join('');
  return `<figure class="wchart"><figcaption>Shipped each day</figcaption>
    <div class="plot"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Things shipped each day this week: ${days.map((d, i) => `${DOW[i]} ${d.shipped}`).join(', ')}">
      <line class="axis" x1="0" x2="${W}" y1="${base}" y2="${base}" />${bars}</svg><div class="ctip" hidden></div></div>
    <details class="tableview"><summary>Show as a table</summary><table><thead><tr><th>Day</th><th>Shipped</th><th>Stuck</th><th>Notes</th></tr></thead>
      <tbody>${days.map((d, i) => `<tr><td>${DOW[i]} ${esc(shortDay(d.day))}</td><td>${d.shipped}</td><td>${d.stuck}</td><td>${d.notes}</td></tr>`).join('')}</tbody></table></details>
  </figure>`;
}

export async function render(el, S, app) {
  const org = S.kind === 'org';
  const base = org ? `/orgs/${S.slug}/reports` : `/pens/${S.slug}/reports`;
  const canWrite = org ? true : S.floor.you != null || S.floor.admin;
  const week = S.sub && /^\d{4}-\d{2}-\d{2}$/.test(S.sub) ? S.sub : '';
  el.innerHTML = '<p class="printing"><b>Adding up the week<span class="dots"></span></b></p>';
  let data;
  try { data = await api(base + (week ? '?week=' + week : '')); }
  catch (e) { el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const st = data.stats, t = st.totals, r = data.report;
  const today = org ? S.company.today : S.floor.today;
  const weeks = [...new Set([data.current_week, ...[1, 2, 3, 4].map((i) => addDays(data.current_week, -7 * i)), ...data.weeks, data.week])].sort().reverse();
  const delta = t.shipped - st.last_week_shipped;
  const noteBy = new Map([...st.shipped.map((n) => [n.id, n]), ...st.open.map((n) => [n.id, n])]);
  const who = (n) => esc(n.who) + (n.floor ? ` <small>(${esc(n.floor)})</small>` : '');
  const upRate = t.standups_possible ? Math.round((t.standups / t.standups_possible) * 100) : 0;

  el.innerHTML = `
    <div class="viewbar">
      <label class="pick"><span class="sr">Week</span><select id="week">${weeks.map((w) => `<option value="${w}" ${w === data.week ? 'selected' : ''}>${w === data.current_week ? 'This week' : 'Week of ' + esc(shortDay(w))}</option>`).join('')}</select></label>
      <small>${esc(shortDay(st.week))} to ${esc(shortDay(st.end))}${st.current ? ', so far' : ''}</small>
      <span class="grow"></span>
      ${canWrite && t.notes ? `<button class="btn small${r ? ' ghost' : ''}" type="button" id="write">${r ? 'Rewrite' : 'Write it up'}</button>` : ''}
      <button class="btn small ghost" type="button" id="printit">Print it</button>
    </div>
    <div class="figures">
      <div class="hero"><b>${t.shipped}</b><span>shipped${st.last_week_shipped || t.shipped ? `, ${delta === 0 ? 'same as' : Math.abs(delta) + (delta > 0 ? ' more than' : ' fewer than')} last week` : ''}</span></div>
      <div><b>${t.stuck}</b><span>${t.stuck === 1 ? 'blocker' : 'blockers'} raised, ${t.sorted} sorted</span></div>
      <div><b>${st.median_hours_to_sort == null ? '–' : st.median_hours_to_sort < 1 ? '<1h' : st.median_hours_to_sort + 'h'}</b><span>typical time to get unstuck</span></div>
      <div><b>${t.standups_possible ? upRate + '%' : t.standups}</b><span>${t.standups_possible ? `of standups done (${t.standups} of ${t.standups_possible} so far)` : 'standups'}</span></div>
    </div>
    <div class="reportgrid">
      <article class="writeup" id="writeup">${r ? writeup(r, noteBy, who) : `<div class="empty">${t.notes ? (canWrite ? 'No write-up for this week yet. <b>Write it up</b> and the AI reads the week’s notes and standups and gives you the short version.' : 'No write-up for this week yet.') : 'Nothing was posted this week, so there’s nothing to write up.'}</div>`}</article>
      <aside class="reportside">
        ${chart(st.days, today)}
        <section class="panel"><h3>Who did what</h3>${st.people.length ? `<table class="people"><thead><tr><th>Name</th><th>Shipped</th><th>Notes</th><th>Helped</th></tr></thead><tbody>${st.people.map((p) => `<tr><td>${esc(p.name)}${org && p.floor ? ` <small>${esc(p.floor)}</small>` : ''}</td><td>${p.shipped}</td><td>${p.notes}</td><td>${p.helped}</td></tr>`).join('')}</tbody></table>` : '<p class="quiet">Nobody posted this week.</p>'}</section>
      </aside>
    </div>
    <div class="reportlists">
      <section><h3>Shipped</h3>${st.shipped.length ? `<ul class="ticks">${st.shipped.map((n) => `<li>${who(n)} ${esc(n.body)}</li>`).join('')}</ul>` : '<p class="quiet">Nothing shipped.</p>'}</section>
      <section><h3>Still open</h3>${st.open.length ? `<ul class="openlist">${st.open.map((n) => `<li class="k-${n.kind}"><i></i>${who(n)} ${esc(n.body)} <small>${n.age_days ? n.age_days + (n.age_days === 1 ? ' day' : ' days') : 'today'}</small></li>`).join('')}</ul>` : '<p class="quiet">Nothing is stuck. Nothing is waiting.</p>'}</section>
    </div>`;

  $('#week', el).addEventListener('change', (e) => app.go(`/${org ? 'c' : 'p'}/${S.slug}/report${e.target.value === data.current_week ? '' : '/' + e.target.value}`));
  $('#printit', el).addEventListener('click', () => window.print());
  const btn = $('#write', el);
  if (btn) btn.addEventListener('click', async () => {
    btn.disabled = true;
    $('#writeup', el).innerHTML = '<p class="printing"><b>Reading the week<span class="dots"></span></b>This takes a few seconds.</p>';
    try {
      const out = await api(base, { method: 'POST', body: { week: data.week, rewrite: !!r } });
      toast(r ? 'Rewritten.' : 'Written up.');
      void out;
      render(el, S, app);
    } catch (e) { toast(e.message); render(el, S, app); }
  });
  // hover a day for its numbers
  const plot = $('.wchart .plot', el), tip = $('.ctip', el);
  plot.addEventListener('pointermove', (e) => {
    const g = e.target.closest('.col'); if (!g) { tip.hidden = true; return; }
    const d = st.days[+g.dataset.i];
    tip.innerHTML = `<b>${DOW[+g.dataset.i]} ${esc(shortDay(d.day))}</b>${d.shipped} shipped · ${d.stuck} stuck · ${d.notes} notes`;
    const box = plot.getBoundingClientRect(), gb = g.getBoundingClientRect();
    tip.style.left = (gb.left - box.left + gb.width / 2) + 'px'; tip.hidden = false;
    plot.querySelectorAll('.col').forEach((c) => c.classList.toggle('on', c === g));
  });
  plot.addEventListener('pointerleave', () => { tip.hidden = true; plot.querySelectorAll('.col').forEach((c) => c.classList.remove('on')); });
}

function writeup(r, noteBy, who) {
  const w = r.report;
  const themes = (w.themes || []).map((t) => `<section class="theme"><h4>${esc(t.title)}</h4><p>${esc(t.body)}</p>${(t.note_ids || []).length ? `<ul>${t.note_ids.map((id) => noteBy.get(id)).filter(Boolean).map((n) => `<li>${who(n)} ${esc(n.body)}</li>`).join('')}</ul>` : ''}</section>`).join('');
  const watch = (w.watch || []).map((x) => { const n = noteBy.get(x.note_id); return n ? `<li class="k-${n.kind}"><i></i><span>${who(n)} ${esc(n.body)}${x.why ? `<em>${esc(x.why)}</em>` : ''}</span></li>` : ''; }).join('');
  return `
    <p class="kicker">The week, written up</p>
    <h2>${esc(w.headline)}</h2>
    <p class="summary">${esc(w.summary)}</p>
    ${themes}
    ${watch ? `<h3>Needs a look</h3><ul class="watch">${watch}</ul>` : ''}
    ${(w.next_week || []).length ? `<h3>Coming up</h3><ul class="next">${w.next_week.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <p class="byline">${r.model && r.model !== 'template' ? 'Written by AI from the week’s notes and standups' : 'Put together from the week’s notes'}${r.rewrites ? `, rewritten ${r.rewrites}×` : ''}.</p>`;
}
