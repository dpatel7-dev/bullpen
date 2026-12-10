// The Morning Edition, for a floor or (as the Company Edition) for a whole company.
import { $, esc, api, toast, store, shortDay } from '../common.js';
import { paperHTML, factsFromNotes } from '../paper.js';
import { CAT, drawGrid } from '../pixels.js';

export async function render(el, S, app) {
  const org = S.kind === 'org';
  const base = org ? `/orgs/${S.slug}/papers` : `/pens/${S.slug}/papers`;
  const today = org ? S.company.today : S.floor.today;
  const canPrint = org ? true : S.floor.you != null || S.floor.admin;
  const day = S.sub && /^\d{4}-\d{2}-\d{2}$/.test(S.sub) ? S.sub : today;
  el.innerHTML = `
    <div class="viewbar">
      <label class="pick"><span class="sr">Back issues</span><select id="issues"><option>${day === today ? 'Today' : esc(shortDay(day))}</option></select></label>
      <small id="papernote"></small>
      <span class="grow"></span>
      <button class="btn small ghost" type="button" id="reprint" hidden>Stop the presses</button>
      <button class="btn small ghost" type="button" id="printit">Print it</button>
    </div>
    <div id="paper"></div>`;
  const box = $('#paper', el);
  const list = await api(base).catch(() => ({ papers: [] }));
  const issues = list.papers || [];
  if (!issues.find((p) => p.day === today)) issues.unshift({ day: today, number: null });
  $('#issues', el).innerHTML = issues.map((p) => `<option value="${p.day}" ${p.day === day ? 'selected' : ''}>${p.day === today ? 'Today' : esc(shortDay(p.day))}${p.number ? ' · No. ' + p.number : ''}</option>`).join('');
  $('#issues', el).addEventListener('change', (e) => app.go(`/${org ? 'c' : 'p'}/${S.slug}/paper${e.target.value === today ? '' : '/' + e.target.value}`));
  $('#printit', el).addEventListener('click', () => window.print());
  $('#reprint', el).addEventListener('click', () => { if (confirm('Print today’s paper again with everything posted since?')) print(true); });

  const draw = (ed, animate) => {
    const notes = ed.notes || [];
    const members = org ? [] : S.floor.members;
    const reader = org ? null : S.floor.you;
    const facts = factsFromNotes(notes, members, reader);
    const tz = org ? S.company.org.tz : S.floor.pen.tz;
    const printed = 'Printed ' + new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(ed.printed_at)) + (ed.model && ed.model !== 'template' ? '' : ' by hand');
    const photo = org ? null : app.snapshot();
    box.innerHTML = `<article class="news${animate ? ' unfold' : ''}">${paperHTML(ed.paper, {
      ...facts, team: org ? S.company.org.name : S.floor.pen.name, masthead: org ? 'The Company Edition' : 'The Morning Edition',
      day: ed.day, printed, photo, caption: ed.paper.caption, reader,
    })}</article>`;
    $('#papernote', el).textContent = ed.model && ed.model !== 'template' ? 'Written by AI from the notes.' : 'Put together from the notes.';
    $('#reprint', el).hidden = !(canPrint && ed.day === today && ed.reprints < 3);
    if (!org && ed.day === today) { store.set('read:' + S.slug, today); app.markRead(); }
  };

  const print = async (reprint) => {
    box.innerHTML = `<div class="printing"><canvas width="19" height="10" style="width:114px;height:60px"></canvas><b>Copy is fetching the paper<span class="dots"></span></b>The night desk is writing it up. Give it a few seconds.</div>`;
    const g = box.querySelector('canvas').getContext('2d');
    let f = 0; const anim = setInterval(() => { g.clearRect(0, 0, 19, 10); drawGrid(g, f++ % 2 ? CAT.a : CAT.b, CAT.ink, 0, 0); g.fillStyle = '#f4f0e6'; g.fillRect(14, 3, 5, 2); }, 220);
    try {
      const ed = await api(base, { method: 'POST', body: { reprint } });
      clearInterval(anim);
      if (!org) S.floor.paper = { day: ed.day, number: ed.number };
      draw(ed, true);
      if (reprint) toast('Stopped the presses. Here’s the new edition.');
    } catch (e) { clearInterval(anim); box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  };

  let ed = null;
  try { ed = await api(`${base}/${day}`); } catch (e) { if (e.status !== 404) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; } }
  if (ed) return draw(ed, true);
  if (day !== today) { box.innerHTML = '<div class="empty">No paper that day.</div>'; return; }
  if (!canPrint) { box.innerHTML = '<div class="empty">Today’s paper hasn’t been printed yet. Pull up a chair and it will be.</div>'; return; }
  const quiet = org ? !S.company.feed.length : !S.floor.notes.length;
  if (quiet) { box.innerHTML = '<div class="empty">Nothing to print yet. The paper is written from what people post, so post what you ship today and tomorrow’s front page will have it.</div>'; return; }
  print(false);
}
