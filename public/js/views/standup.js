// The standup: three short questions, once a day. If something is in your way, your status turns
// to Stuck and bullpen looks for someone who can help. Clear it and that's marked as sorted.
import { $, esc, api, toast, headCanvas, niceDay, ago } from '../common.js';

export async function render(el, S, app) {
  el.innerHTML = '<p class="loading">Getting the standup…</p>';
  const day = S.sub && /^\d{4}-\d{2}-\d{2}$/.test(S.sub) ? S.sub : null;
  let data;
  try { data = await api(`/pens/${S.slug}/standups${day ? '?day=' + day : ''}`); }
  catch (e) { el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const today = data.day === S.floor.today;
  const people = S.floor.members.filter((m) => !m.bot);
  const by = new Map(data.standups.map((s) => [s.member_id, s]));
  const mine = S.floor.you != null ? by.get(S.floor.you) : null;
  const missing = people.filter((m) => !by.has(m.id));
  const days = data.days.some((d) => d.day === S.floor.today) ? data.days : [{ day: S.floor.today, n: 0 }, ...data.days];

  el.innerHTML = `
    <div class="viewbar">
      <label class="pick"><span class="sr">Day</span><select id="upday">${days.map((d) => `<option value="${d.day}" ${d.day === data.day ? 'selected' : ''}>${d.day === S.floor.today ? 'Today' : esc(niceDay(d.day))}</option>`).join('')}</select></label>
      <small>${data.standups.length} of ${people.length} ${today ? 'have' : 'had'} done it.</small>
    </div>
    <div class="upgrid">
      ${today && S.floor.you != null ? `
      <form class="card" id="upform">
        <h2 class="card-h">${mine ? 'Your standup (you can change it)' : 'Your standup for today'}</h2>
        <label class="field">1. What did you get done?<small>Since your last standup</small><textarea name="yesterday" rows="2" maxlength="400">${esc(mine?.yesterday || '')}</textarea></label>
        <label class="field">2. What are you doing today?<small>This also shows on your desk</small><textarea name="today" rows="2" maxlength="400">${esc(mine?.today || '')}</textarea></label>
        <label class="field">3. Is anything in your way?<small>Leave it empty if not. If you write something, the team will see you need help.</small><textarea name="blockers" rows="2" maxlength="280">${esc(mine?.blockers || '')}</textarea></label>
        <button class="btn" type="submit">${mine ? 'Save changes' : 'Send my standup'}</button>
        ${mine ? `<p class="quiet" style="margin-top:10px">Last saved ${esc(ago(mine.updated_at))}.</p>` : ''}
      </form>` : ''}
      <section class="uplist" aria-label="The team's standups">
        ${data.standups.map((s) => {
          const m = S.floor.members.find((x) => x.id === s.member_id);
          return `<article class="card up${s.blockers ? ' blocked' : ''}">
            <header><span data-head="${s.member_id}"></span><b>${esc(m ? m.name : 'Someone')}</b><small>${esc(ago(s.updated_at))}</small></header>
            <dl>
              ${s.yesterday ? `<dt>Got done</dt><dd>${esc(s.yesterday)}</dd>` : ''}
              ${s.today ? `<dt>Today</dt><dd>${esc(s.today)}</dd>` : ''}
              ${s.blockers ? `<dt>In the way</dt><dd class="blk">${esc(s.blockers)}</dd>` : ''}
            </dl>
          </article>`;
        }).join('') || `<div class="empty">${today ? 'Nobody has done their standup yet today.' : 'No standups that day.'}</div>`}
        ${today && missing.length ? `<p class="quiet">Still to do it: ${missing.map((m) => esc(m.name)).join(', ')}.</p>` : ''}
      </section>
    </div>`;
  el.querySelectorAll('[data-head]').forEach((s) => { const m = S.floor.members.find((x) => x.id === +s.dataset.head); s.replaceWith(headCanvas(m && m.look, 30)); });
  $('#upday', el).addEventListener('change', (e) => app.go(`/p/${S.slug}/standup${e.target.value === S.floor.today ? '' : '/' + e.target.value}`));
  const form = $('#upform', el);
  if (form) form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button'); btn.disabled = true;
    const body = { yesterday: form.yesterday.value.trim(), today: form.today.value.trim(), blockers: form.blockers.value.trim() };
    try {
      const out = await api(`/pens/${S.slug}/standups`, { method: 'POST', body });
      toast(out.standup.blockers ? 'Sent. The team can see you need help.' : 'Sent. Have a good day!');
      await app.refresh();
      render(el, S, app);
    } catch (x) { toast(x.message); btn.disabled = false; }
  });
}
