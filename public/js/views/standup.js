// The standup: three questions, once a day. Blockers become stuck notes on the floor.
import { $, esc, api, toast, headCanvas, niceDay, ago } from '../common.js';

export async function render(el, S, app) {
  el.innerHTML = '<p class="printing"><b>Getting the standup<span class="dots"></span></b></p>';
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
      <label class="pick"><span class="sr">Day</span><select id="upday">${days.map((d) => `<option value="${d.day}" ${d.day === data.day ? 'selected' : ''}>${d.day === S.floor.today ? 'Today' : esc(niceDay(d.day))}${d.n ? ` · ${d.n}` : ''}</option>`).join('')}</select></label>
      <small>${data.standups.length} of ${people.length} checked in${today ? ' so far' : ''}.</small>
    </div>
    <div class="upgrid">
      ${today && S.floor.you != null ? `
      <form class="panel upform" id="upform">
        <h3>${mine ? 'Your standup' : 'Your standup for today'}</h3>
        <label class="field">What did you get done?<textarea name="yesterday" rows="2" maxlength="400" placeholder="Yesterday, or since your last standup">${esc(mine?.yesterday || '')}</textarea></label>
        <label class="field">What are you doing today?<textarea name="today" rows="2" maxlength="400" placeholder="This goes on your desk, and in tomorrow’s paper">${esc(mine?.today || '')}</textarea></label>
        <label class="field">Anything in your way?<textarea name="blockers" rows="2" maxlength="280" placeholder="Leave it empty if nothing is. If something is, your lamp goes red and the floor finds you help.">${esc(mine?.blockers || '')}</textarea></label>
        <div class="row"><button class="btn small" type="submit">${mine ? 'Update' : 'Check in'}</button>${mine ? `<small>Last saved ${esc(ago(mine.updated_at))}</small>` : ''}</div>
      </form>` : ''}
      <section class="uplist">
        ${data.standups.map((s) => {
          const m = S.floor.members.find((x) => x.id === s.member_id);
          return `<article class="up${s.blockers ? ' blocked' : ''}">
            <header><span data-head="${s.member_id}"></span><b>${esc(m ? m.name : 'Someone')}</b><small>${esc(ago(s.updated_at))}</small></header>
            ${s.yesterday ? `<p><span>Done</span>${esc(s.yesterday)}</p>` : ''}
            ${s.today ? `<p><span>Today</span>${esc(s.today)}</p>` : ''}
            ${s.blockers ? `<p class="blk"><span>Blocked</span>${esc(s.blockers)}</p>` : ''}
          </article>`;
        }).join('') || `<div class="empty">${today ? 'Nobody has checked in yet today. Go first.' : 'No standups that day.'}</div>`}
        ${today && missing.length ? `<p class="missing">Not yet: ${missing.map((m) => esc(m.name)).join(', ')}</p>` : ''}
      </section>
    </div>`;
  el.querySelectorAll('[data-head]').forEach((s) => { const m = S.floor.members.find((x) => x.id === +s.dataset.head); s.replaceWith(headCanvas(m && m.look, 28)); });
  $('#upday', el).addEventListener('change', (e) => app.go(`/p/${S.slug}/standup${e.target.value === S.floor.today ? '' : '/' + e.target.value}`));
  const form = $('#upform', el);
  if (form) form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button'); btn.disabled = true;
    const body = { yesterday: form.yesterday.value.trim(), today: form.today.value.trim(), blockers: form.blockers.value.trim() };
    try {
      const out = await api(`/pens/${S.slug}/standups`, { method: 'POST', body });
      toast(out.standup.blockers ? 'Checked in. Your lamp is red, and the floor is finding you a hand.' : 'Checked in. Have a good one.');
      await app.refresh();
      render(el, S, app);
    } catch (x) { toast(x.message); btn.disabled = false; }
  });
}
