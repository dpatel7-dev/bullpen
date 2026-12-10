// A floor's settings: inviting people, hooking up Netlify and GitHub, and your own desk.
import { $, esc, api, toast, store, copy } from '../common.js';

export async function render(el, S, app) {
  const you = S.floor.you;
  const me = S.floor.members.find((m) => m.id === you);
  const invite = `${location.origin}/p/${S.slug}${S.floor.pen.invite ? '?code=' + S.floor.pen.invite : ''}`;
  const desk = store.get('desk:' + S.slug);
  const acct = app.account();
  let hook = null;
  if (you != null || S.floor.admin) hook = await api(`/pens/${S.slug}/hook`).catch(() => null);

  el.innerHTML = `
    <div class="settings">
      <section class="panel">
        <h3>Invite people</h3>
        <p class="quiet">${S.floor.pen.locked ? 'This floor is private. The link below has the invite code in it, so only people you send it to can join.' : 'Anyone with this link can look around and pull up a chair.'}${S.floor.admin && S.floor.org ? ` You can lock or unlock it on the <a href="/c/${S.floor.org.slug}/admin" data-nav>admin page</a>.` : ''}</p>
        <div class="copyrow"><input readonly value="${esc(invite)}" aria-label="Invite link"><button class="btn small" type="button" data-copy="${esc(invite)}" data-msg="Invite link copied.">Copy</button></div>
      </section>

      <section class="panel" id="hooks">
        <h3>Netlify and GitHub</h3>
        ${hook ? `
        <p class="quiet">One link brings both in. Each gets its own little server desk on the floor.</p>
        <div class="copyrow"><input readonly value="${esc(hook.url)}" aria-label="Hook link"><button class="btn small" type="button" data-copy="${esc(hook.url)}" data-msg="Hook link copied.">Copy</button></div>
        <div class="twocol">
          <div>
            <h4>Netlify deploys</h4>
            <ol>
              <li>In Netlify, open your site and go to <b>Project configuration</b>, then <b>Notifications</b>.</li>
              <li>Under <b>Deploy notifications</b>, open <b>Add notification</b> and pick <b>HTTP Post Request</b>.</li>
              <li>Event: <b>Deploy succeeded</b>. URL: the link above. Save.</li>
              <li>Add one more the same way for <b>Deploy failed</b>.</li>
            </ol>
            <p class="quiet">A live production deploy is shipped. A failed one turns the Netlify desk red until the next good deploy.</p>
          </div>
          <div>
            <h4>GitHub</h4>
            <ol>
              <li>On GitHub, open your repository, then <b>Settings</b>, then <b>Webhooks</b>, then <b>Add webhook</b>.</li>
              <li>Payload URL: the link above. Content type: <b>application/json</b>.</li>
              <li>Secret: <span class="secret"><code>${esc(hook.secret)}</code> <button type="button" class="linkish" data-copy="${esc(hook.secret)}" data-msg="Secret copied.">copy</button></span></li>
              <li>Pick <b>Let me select individual events</b>: <b>Pull requests</b>, <b>Releases</b>, <b>Issues</b> and <b>Workflow runs</b>. Save.</li>
            </ol>
            <p class="quiet">Merged pull requests are shipped, by the author if they signed in here with GitHub. Issues labelled <i>help wanted</i>, <i>blocked</i> or <i>bullpen</i> become asks. A failing check on the main branch turns the GitHub desk red until it passes.</p>
          </div>
        </div>
        <p class="trybar">No site or repo handy? Try it: <button type="button" class="linkish" data-fake="deploy">a deploy went live</button> · <button type="button" class="linkish" data-fake="fail">a deploy failed</button> · <button type="button" class="linkish" data-fake="merge">a pull request was merged</button> · <button type="button" class="linkish" data-fake="ci">checks failed on main</button></p>`
        : '<p class="quiet">Pull up a chair to see this floor’s hook link.</p>'}
      </section>

      ${me ? `
      <section class="panel">
        <h3>Your desk</h3>
        <ul class="setlist">
          ${desk && desk.key ? `<li><span>On another device?</span><button type="button" class="linkish" data-copy="${esc(`${location.origin}/p/${S.slug}#desk=${desk.id}.${desk.key}`)}" data-msg="Copied. Open it on your other device and your desk comes with you.">Copy your private desk link</button></li>` : ''}
          <li><span>The shipped bell is ${app.bellOn() ? 'on' : 'off'}.</span><button type="button" class="linkish" id="bell">Turn it ${app.bellOn() ? 'off' : 'on'}</button></li>
          <li><span>Done with this floor?</span><button type="button" class="linkish danger" id="leave">Leave it</button></li>
        </ul>
      </section>` : ''}

      <section class="panel">
        <h3>Your account</h3>
        ${acct && acct.user ? `<p class="quiet">Signed in as <b>@${esc(acct.user.login)}</b>. Your desks follow you to any device where you sign in.</p><button class="btn small ghost" type="button" id="signout">Sign out</button>`
          : acct && acct.github ? `<p class="quiet">Sign in with GitHub and your desk follows you to any device. Your merged pull requests will show up under your name.</p><a class="btn small" href="/api/auth/github?return=${encodeURIComponent(location.pathname)}">Sign in with GitHub</a>`
          : '<p class="quiet">Your desk lives in this browser. Copy your private desk link to use it somewhere else.</p>'}
      </section>
    </div>`;

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.copy) copy(b.dataset.copy, b.dataset.msg);
    if (b.id === 'bell') { app.toggleBell(); render(el, S, app); }
    if (b.id === 'signout') { await api('/auth/logout', { method: 'POST' }).catch(() => {}); location.reload(); }
    if (b.id === 'leave' && confirm('Leave this floor? Your notes stay; your desk goes.')) {
      try { await api(`/pens/${S.slug}/me`, { method: 'DELETE' }); store.set('desk:' + S.slug, null); location.href = S.floor.org ? `/c/${S.floor.org.slug}` : '/'; }
      catch (x) { toast(x.message); }
    }
    if (b.dataset.fake && hook) fake(b.dataset.fake, hook, S, app);
  });
}

// sends the same messages Netlify and GitHub send, so you can see what happens without a real site
async function fake(kind, hook, S, app) {
  const site = S.floor.pen.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'your-site';
  const repo = { name: site, full_name: 'your-team/' + site, default_branch: 'main' };
  const sign = async (raw) => {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(hook.secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return 'sha256=' + [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(raw)))].map((x) => x.toString(16).padStart(2, '0')).join('');
  };
  const send = async (body, event) => {
    const raw = JSON.stringify(body);
    const headers = { 'content-type': 'application/json' };
    if (event) { headers['x-github-event'] = event; headers['x-hub-signature-256'] = await sign(raw); }
    const r = await fetch(hook.url, { method: 'POST', headers, body: raw });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'That didn’t go through.');
  };
  try {
    if (kind === 'deploy') await send({ name: site, state: 'ready', context: 'production', branch: 'main', title: 'Test deploy from bullpen' });
    if (kind === 'fail') await send({ name: site, state: 'error', context: 'production', branch: 'main', title: 'Test deploy from bullpen', error_message: 'Build script returned non-zero exit code: 2' });
    if (kind === 'merge') await send({ action: 'closed', repository: repo, pull_request: { merged: true, number: 100 + Math.floor(Math.random() * 900), title: 'Test pull request from bullpen', user: { login: (app.account()?.user?.login) || 'someone' } } }, 'pull_request');
    if (kind === 'ci') await send({ action: 'completed', repository: repo, workflow_run: { name: 'tests', head_branch: 'main', conclusion: 'failure', head_commit: { message: 'Test commit from bullpen' } } }, 'workflow_run');
    await app.refresh();
    toast(kind === 'fail' || kind === 'ci' ? 'A server desk went red on the floor. Whoever fixes it can mark it sorted.' : 'Sent. Have a look at the floor.');
  } catch (e) { toast(e.message); }
}
