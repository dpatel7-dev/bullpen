// The admin page: the company's name, its floors, its people, its admins, and the admin key.
import { $, esc, api, toast, store, copy, ago, LOCK } from '../common.js';
import { icon } from '../icons.js';

export async function render(el, S, app) {
  if (!S.company.admin) {
    el.innerHTML = `<div class="empty">Only the company’s admins can open this page. If you started the company, open the admin link you saved when you made it${app.account()?.github ? ', or sign in with the GitHub account you used' : ''}.</div>`;
    return;
  }
  el.innerHTML = '<p class="loading">Loading…</p>';
  let d;
  try { d = await api(`/orgs/${S.slug}/people`); } catch (e) { el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const humans = d.people.filter((p) => !p.bot);
  const bots = d.people.filter((p) => p.bot);
  const adminLink = store.get('admin:' + S.slug) ? `${location.origin}/c/${S.slug}#admin=${store.get('admin:' + S.slug)}` : null;

  el.innerHTML = `
    <div class="stack">
      <section class="card">
        <h2 class="card-h">${icon('company')}Company name</h2>
        <form class="inline" id="rename"><label class="field grow">Name<input name="name" maxlength="40" value="${esc(S.company.org.name)}" required></label><button class="btn small ghost" type="submit">Rename</button></form>
      </section>

      <section class="card">
        <h2 class="card-h">${icon('people')}Teams</h2>
        <table class="admintable">
          <thead><tr><th>Team</th><th>People</th><th>Who can join</th><th></th></tr></thead>
          <tbody>${d.floors.map((f) => {
            const n = humans.filter((p) => p.pen === f.slug).length;
            const link = `${location.origin}/p/${f.slug}${f.invite ? '?code=' + f.invite : ''}`;
            return `<tr data-floor="${f.slug}">
              <td><a href="/p/${f.slug}" data-nav><b>${esc(f.name)}</b></a></td>
              <td>${n}</td>
              <td>${f.locked ? `${LOCK}Private (invite link only)` : 'Anyone with the link'}</td>
              <td class="acts">
                <button type="button" class="linkish" data-copy="${esc(link)}" data-msg="Invite link for ${esc(f.name)} copied.">Copy invite link</button>
                <a class="linkish" href="/p/${f.slug}/settings#office" data-nav>Office look</a>
                <button type="button" class="linkish" data-lock="${f.locked ? 'off' : 'on'}">${f.locked ? 'Make open' : 'Make private'}</button>
                ${f.locked ? '<button type="button" class="linkish" data-newcode>New invite link</button>' : ''}
                <button type="button" class="linkish" data-rename>Rename</button>
                ${d.floors.length > 1 ? '<button type="button" class="linkish danger" data-delete>Delete</button>' : ''}
              </td></tr>`;
          }).join('')}</tbody>
        </table>
        <form class="inline" id="addfloor" style="margin-top:14px"><label class="field grow">Add a team<input name="name" maxlength="40" placeholder="For example: Design, Support, Sales" required></label>
          <label class="check"><input type="checkbox" name="locked"> Private</label><button class="btn" type="submit">Add team</button></form>
      </section>

      <section class="card">
        <h2 class="card-h">${icon('people')}People<small class="grow"></small><small>${humans.length} in all</small></h2>
        <table class="admintable">
          <thead><tr><th>Name</th><th>Team</th><th>GitHub</th><th>Last seen</th><th class="num">Updates</th><th></th></tr></thead>
          <tbody>${humans.map((p) => `<tr data-person="${p.id}">
            <td><b>${esc(p.name)}</b>${p.is_admin ? ' <span class="badge">admin</span>' : ''}</td>
            <td>${esc(p.floor)}</td>
            <td>${p.login ? '@' + esc(p.login) : '<span class="quiet">no account</span>'}</td>
            <td>${esc(ago(p.seen_at))}</td>
            <td class="num">${p.notes}</td>
            <td class="acts">${p.login ? (p.is_admin ? `<button type="button" class="linkish" data-unadmin="${p.user_id}">Remove admin</button>` : `<button type="button" class="linkish" data-admin="${p.id}">Make admin</button>`) : ''}
              <button type="button" class="linkish danger" data-remove="${p.id}" data-name="${esc(p.name)}">Remove</button></td>
          </tr>`).join('')}</tbody>
        </table>
        ${bots.length ? `<p class="quiet" style="margin-top:12px">Helper desks: ${bots.map((b) => `${esc(b.name)} on ${esc(b.floor)}`).join(', ')}.</p>` : ''}
        <p class="quiet" style="margin-top:12px">To make someone an admin, they first need to sign in with GitHub. Removing someone takes them off the team; their updates stay.</p>
      </section>

      <section class="card">
        <h2 class="card-h">${icon('admin')}Admin link</h2>
        <p class="quiet">Anyone with the admin link can use this page. Keep it somewhere safe, like a password manager.${d.admins.length ? ` Admins with GitHub accounts: ${d.admins.map((a) => '@' + esc(a.login)).join(', ')}.` : ''}</p>
        ${adminLink ? `<div class="copyrow"><input readonly value="${esc(adminLink)}" aria-label="Admin link" type="password"><button class="btn small ghost" type="button" data-copy="${esc(adminLink)}" data-msg="Admin link copied. Keep it private.">Copy</button></div>` : ''}
        <button class="btn small ghost" type="button" id="rotate">Make a new admin link</button>
        <p class="quiet" style="margin-top:8px">Do this if the link got shared by mistake. The old one stops working.</p>
      </section>
    </div>`;

  const run = async (fn, msg) => { try { await fn(); if (msg) toast(msg); await app.refresh(); render(el, S, app); } catch (x) { toast(x.message); } };
  $('#rename', el).addEventListener('submit', (e) => { e.preventDefault(); run(() => api(`/orgs/${S.slug}`, { method: 'PATCH', body: { name: e.target.name.value.trim() } }), 'Renamed.'); });
  $('#addfloor', el).addEventListener('submit', (e) => { e.preventDefault(); const f = e.target; run(() => api(`/orgs/${S.slug}/floors`, { method: 'POST', body: { name: f.name.value.trim(), locked: f.locked.checked } }), 'Team added. Copy its invite link to bring people in.'); });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const floor = b.closest('[data-floor]')?.dataset.floor;
    if (b.dataset.copy) return copy(b.dataset.copy, b.dataset.msg);
    if (b.dataset.lock) return run(() => api(`/orgs/${S.slug}/floors/${floor}`, { method: 'PATCH', body: { locked: b.dataset.lock === 'on' } }), b.dataset.lock === 'on' ? 'Private now. Only people with the invite link can join.' : 'Open now. Anyone with the link can join.');
    if (b.hasAttribute('data-newcode')) return run(() => api(`/orgs/${S.slug}/floors/${floor}`, { method: 'PATCH', body: { new_code: true } }), 'New invite link made. The old one stops working.');
    if (b.hasAttribute('data-rename')) { const n = prompt('New name for this team'); if (n && n.trim()) run(() => api(`/orgs/${S.slug}/floors/${floor}`, { method: 'PATCH', body: { name: n.trim() } }), 'Renamed.'); return; }
    if (b.hasAttribute('data-delete')) { if (confirm('Delete this team, with all its updates, standups and summaries? This can’t be undone.')) run(() => api(`/orgs/${S.slug}/floors/${floor}`, { method: 'DELETE' }), 'Team deleted.'); return; }
    if (b.dataset.admin) return run(() => api(`/orgs/${S.slug}/admins`, { method: 'POST', body: { member_id: +b.dataset.admin } }), 'They’re an admin now.');
    if (b.dataset.unadmin) return run(() => api(`/orgs/${S.slug}/admins/${b.dataset.unadmin}`, { method: 'DELETE' }), 'Not an admin any more.');
    if (b.dataset.remove) { if (confirm(`Remove ${b.dataset.name} from the team? Their updates stay.`)) run(() => api(`/orgs/${S.slug}/people/${b.dataset.remove}`, { method: 'DELETE' }), 'Removed.'); return; }
    if (b.id === 'rotate' && confirm('Make a new admin link? The old one stops working.')) {
      try { const out = await api(`/orgs/${S.slug}/admin-key`, { method: 'POST' }); store.set('admin:' + S.slug, out.admin_key); app.showAdminLink(out.admin_key); render(el, S, app); }
      catch (x) { toast(x.message); }
    }
  });
}
