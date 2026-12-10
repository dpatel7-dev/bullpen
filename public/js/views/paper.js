// The daily summary for a team, or for the whole company.
import { $, esc, api, toast, store, shortDay } from '../common.js';
import { summaryHTML, factsFromNotes } from '../paper.js';
import { icon } from '../icons.js';

export async function render(el, S, app) {
  const org = S.kind === 'org';
  const base = org ? `/orgs/${S.slug}/papers` : `/pens/${S.slug}/papers`;
  const today = org ? S.company.today : S.floor.today;
  const canMake = org ? true : S.floor.you != null || S.floor.admin;
  const day = S.sub && /^\d{4}-\d{2}-\d{2}$/.test(S.sub) ? S.sub : today;
  el.innerHTML = `
    <div class="viewbar">
      <label class="pick"><span class="sr">Day</span><select id="issues"><option>${day === today ? 'Today' : esc(shortDay(day))}</option></select></label>
      <small id="madeby"></small>
      <span class="grow"></span>
      <button class="btn small ghost" type="button" id="again" hidden>${icon('refresh')}Update with the latest</button>
      <button class="btn small ghost" type="button" id="printit">${icon('print')}Print</button>
    </div>
    <div id="summary"></div>`;
  const box = $('#summary', el);
  const list = await api(base).catch(() => ({ papers: [] }));
  const issues = list.papers || [];
  if (!issues.find((p) => p.day === today)) issues.unshift({ day: today, number: null });
  $('#issues', el).innerHTML = issues.map((p) => `<option value="${p.day}" ${p.day === day ? 'selected' : ''}>${p.day === today ? 'Today' : esc(shortDay(p.day))}</option>`).join('');
  $('#issues', el).addEventListener('change', (e) => app.go(`/${org ? 'c' : 'p'}/${S.slug}/summary${e.target.value === today ? '' : '/' + e.target.value}`));
  $('#printit', el).addEventListener('click', () => window.print());
  $('#again', el).addEventListener('click', () => { if (confirm('Write today’s summary again, with everything posted since it was made?')) make(true); });

  const draw = (ed) => {
    const facts = factsFromNotes(ed.notes || [], org ? [] : S.floor.members, org ? null : S.floor.you);
    const tz = org ? S.company.org.tz : S.floor.pen.tz;
    box.innerHTML = summaryHTML(ed.paper, { ...facts, day: ed.day, photo: org ? null : app.snapshot(), reader: org ? null : S.floor.you });
    const at = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(ed.printed_at));
    $('#madeby', el).textContent = (ed.model && ed.model !== 'template' ? 'Written by AI from the team’s updates' : 'Put together from the team’s updates') + ` at ${at}.`;
    $('#again', el).hidden = !(canMake && ed.day === today && ed.reprints < 3);
    if (!org && ed.day === today) { store.set('read:' + S.slug, today); app.markRead(); }
  };

  const make = async (again) => {
    box.innerHTML = '<p class="loading">Writing the summary… this takes a few seconds.</p>';
    try {
      const ed = await api(base, { method: 'POST', body: { reprint: again } });
      if (!org) S.floor.paper = { day: ed.day, number: ed.number };
      draw(ed);
      if (again) toast('Updated with the latest.');
    } catch (e) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  };

  let ed = null;
  try { ed = await api(`${base}/${day}`); } catch (e) { if (e.status !== 404) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; } }
  if (ed) return draw(ed);
  if (day !== today) { box.innerHTML = '<div class="empty">There’s no summary for that day.</div>'; return; }
  if (!canMake) { box.innerHTML = '<div class="empty">Today’s summary hasn’t been made yet. Join the team and it will be.</div>'; return; }
  const quiet = org ? !S.company.feed.length : !S.floor.notes.length;
  if (quiet) { box.innerHTML = '<div class="empty">Nothing to sum up yet. The summary is written from the team’s updates, so post when you finish something and tomorrow’s summary will have it.</div>'; return; }
  make(false);
}
