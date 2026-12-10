// A team's settings: inviting people, how the office looks (admins), GitHub and Netlify, and you.
import { $, esc, api, toast, store, copy, plates } from '../common.js';
import { Floor, WALLS, RUGS, OFFICE_DEFAULT } from '../floor.js';
import { icon } from '../icons.js';

const FLOORS = { wood: ['Wood', '#a77a50'], dark: ['Dark wood', '#6e4a30'], tile: ['Tiles', '#d4d0c7'], carpet: ['Carpet', '#5d6273'], concrete: ['Concrete', '#a9a8a3'] };
const WALL_NAMES = { cream: 'Cream', white: 'White', sage: 'Sage green', sky: 'Sky blue', blush: 'Blush pink', slate: 'Slate grey' };
const RUG_NAMES = { blue: 'Blue', green: 'Green', red: 'Red', gray: 'Grey', none: 'No rug' };
const VIEWS = { city: 'City', hills: 'Hills', sea: 'Sea', forest: 'Forest', blinds: 'Blinds closed' };
const DECOR = { clock: 'Clock', calendar: 'Calendar', board: 'Whiteboard', plant: 'Big plant', cat: 'Office cat', lights: 'Ceiling lights' };

let preview = null;

export async function render(el, S, app) {
  if (preview) { preview.destroy(); preview = null; }
  const you = S.floor.you;
  const me = S.floor.members.find((m) => m.id === you);
  const invite = `${location.origin}/p/${S.slug}${S.floor.pen.invite ? '?code=' + S.floor.pen.invite : ''}`;
  const desk = store.get('desk:' + S.slug);
  const acct = app.account();
  const hook = you != null || S.floor.admin ? await api(`/pens/${S.slug}/hook`).catch(() => null) : null;

  el.innerHTML = `
    <div class="stack">
      <section class="card">
        <h2 class="card-h">${icon('invite')}Invite people</h2>
        <p class="quiet">${S.floor.pen.locked ? 'This team is private. The link has its invite code in it, so only send it to people who should join.' : 'Anyone with this link can join the team.'}${S.floor.admin && S.floor.org ? ` You can make the team ${S.floor.pen.locked ? 'open' : 'private'} on the <a href="/c/${S.floor.org.slug}/admin" data-nav>admin page</a>.` : ''}</p>
        <div class="copyrow"><input readonly value="${esc(invite)}" aria-label="Invite link"><button class="btn small" type="button" data-copy="${esc(invite)}" data-msg="Invite link copied. Paste it into an email or chat.">Copy link</button></div>
      </section>

      ${S.floor.admin ? `
      <section class="card" id="office">
        <h2 class="card-h">${icon('office')}How the office looks<small class="grow"></small><small>Only admins can change this</small></h2>
        <div class="maker-grid">
          <div class="stage" id="ostage"><canvas id="ocanvas" role="img" aria-label="A preview of the office"></canvas></div>
          <div class="choices" id="choices"></div>
        </div>
        <div class="trybar"><button class="btn" type="button" data-save="team">Save for ${esc(S.floor.pen.name)}</button>${S.floor.org ? `<button class="btn ghost" type="button" data-save="all">Use it for every team</button>` : ''}<button class="linkish" type="button" data-reset>Back to the standard office</button></div>
      </section>` : ''}

      <section class="card" id="hooks">
        <h2 class="card-h">${icon('link')}GitHub and Netlify<small class="grow"></small><small>Optional, for software teams</small></h2>
        ${hook ? `
        <p class="quiet">Connect them with one link, and they show up as little helper desks in the office.</p>
        <div class="copyrow"><input readonly value="${esc(hook.url)}" aria-label="Connection link"><button class="btn small" type="button" data-copy="${esc(hook.url)}" data-msg="Connection link copied.">Copy link</button></div>
        <div class="twocol">
          <div>
            <h3>Netlify (website deploys)</h3>
            <ol class="steps">
              <li>In Netlify, open your site, then <b>Project configuration</b>, then <b>Notifications</b>.</li>
              <li>Under <b>Deploy notifications</b>, choose <b>Add notification</b>, then <b>HTTP Post Request</b>.</li>
              <li>Event: <b>Deploy succeeded</b>. URL: the link above. Save.</li>
              <li>Do it once more for <b>Deploy failed</b>.</li>
            </ol>
          </div>
          <div>
            <h3>GitHub (code)</h3>
            <ol class="steps">
              <li>On GitHub, open your repository, then <b>Settings</b>, <b>Webhooks</b>, <b>Add webhook</b>.</li>
              <li>Payload URL: the link above. Content type: <b>application/json</b>.</li>
              <li>Secret: <span class="secret"><code>${esc(hook.secret)}</code> <button type="button" class="linkish" data-copy="${esc(hook.secret)}" data-msg="Secret copied.">copy</button></span></li>
              <li>Choose <b>Let me select individual events</b>, tick <b>Pull requests</b>, <b>Releases</b>, <b>Issues</b> and <b>Workflow runs</b>, and save.</li>
            </ol>
          </div>
        </div>
        <div class="trybar">Try it without a real site: <button type="button" class="linkish" data-fake="deploy">a deploy went live</button> · <button type="button" class="linkish" data-fake="fail">a deploy failed</button> · <button type="button" class="linkish" data-fake="merge">code was merged</button> · <button type="button" class="linkish" data-fake="ci">a test failed</button></div>`
        : '<p class="quiet">Join the team to see its connection link.</p>'}
      </section>

      ${me ? `
      <section class="card">
        <h2 class="card-h">${icon('people')}You</h2>
        <ul class="setlist">
          ${desk && desk.key ? `<li><span>Use bullpen on another device (phone, laptop):</span><button type="button" class="btn small ghost" data-copy="${esc(`${location.origin}/p/${S.slug}#desk=${desk.id}.${desk.key}`)}" data-msg="Copied. Open it on your other device. Keep it private: it signs in as you.">Copy my personal link</button></li>` : ''}
          <li><span>A soft bell rings when someone finishes something.</span><button type="button" class="btn small ghost" id="bell">${icon('bell')}Turn the bell ${app.bellOn() ? 'off' : 'on'}</button></li>
          <li><span>Leave this team (your updates stay).</span><button type="button" class="btn small ghost" id="leave">Leave the team</button></li>
        </ul>
      </section>` : ''}

      <section class="card">
        <h2 class="card-h">Your account</h2>
        ${acct && acct.user ? `<p class="quiet">You're signed in as <b>@${esc(acct.user.login)}</b>, so bullpen works on any device where you sign in.</p><button class="btn small ghost" type="button" id="signout">Sign out</button>`
          : acct && acct.github ? `<p class="quiet">Sign in with GitHub and you can use bullpen on any device without a personal link.</p><a class="btn small" href="/api/auth/github?return=${encodeURIComponent(location.pathname)}">Sign in with GitHub</a>`
          : '<p class="quiet">You don’t need an account. This browser remembers you. To use another device, copy your personal link above.</p>'}
      </section>
    </div>`;

  if (S.floor.admin) officeMaker(el, S, app);
  if (location.hash === '#office') setTimeout(() => $('#office')?.scrollIntoView({ behavior: 'smooth' }), 60);

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.copy) copy(b.dataset.copy, b.dataset.msg);
    if (b.id === 'bell') { app.toggleBell(); render(el, S, app); }
    if (b.id === 'signout') { await api('/auth/logout', { method: 'POST' }).catch(() => {}); location.reload(); }
    if (b.id === 'leave' && confirm('Leave this team? Your updates stay, but you won’t be on the team any more.')) {
      try { await api(`/pens/${S.slug}/me`, { method: 'DELETE' }); store.set('desk:' + S.slug, null); location.href = S.floor.org ? `/c/${S.floor.org.slug}` : '/'; }
      catch (x) { toast(x.message); }
    }
    if (b.dataset.fake && hook) fake(b.dataset.fake, hook, S, app);
  });
}

// the office maker: pick, see it change, save
function officeMaker(el, S, app) {
  const o = JSON.parse(JSON.stringify({ ...OFFICE_DEFAULT, ...(S.floor.pen.office || {}), decor: { ...OFFICE_DEFAULT.decor, ...((S.floor.pen.office || {}).decor || {}) } }));
  const stage = $('#ostage', el);
  const data = () => ({ tz: S.floor.pen.tz, seed: S.slug, office: o, members: S.floor.members.map((m) => ({ ...m, you: m.id === S.floor.you })), shippedToday: 3, helps: [] });
  preview = new Floor($('#ocanvas', el), { data: data(), onFrame: (f) => plates(stage, f, f.data.members) });
  preview.start();
  const box = $('#choices', el);
  const draw = () => {
    box.innerHTML = `
      <div class="choice"><span>Walls: ${WALL_NAMES[o.wall]}</span><div class="swatches">${Object.keys(WALLS).map((k) => `<button type="button" data-o="wall" data-v="${k}" style="--sw:${WALLS[k][0]}" aria-pressed="${o.wall === k}" aria-label="${WALL_NAMES[k]} walls" title="${WALL_NAMES[k]}"></button>`).join('')}</div></div>
      <div class="choice"><span>Floor: ${FLOORS[o.floor][0]}</span><div class="swatches">${Object.entries(FLOORS).map(([k, [n, c]]) => `<button type="button" data-o="floor" data-v="${k}" style="--sw:${c}" aria-pressed="${o.floor === k}" aria-label="${n} floor" title="${n}"></button>`).join('')}</div></div>
      <div class="choice"><span>Rug: ${RUG_NAMES[o.rug]}</span><div class="swatches">${Object.keys(RUGS).map((k) => `<button type="button" data-o="rug" data-v="${k}" style="--sw:${RUGS[k] ? RUGS[k][1] : 'repeating-linear-gradient(45deg, var(--soft) 0 4px, var(--card) 4px 8px)'}" aria-pressed="${o.rug === k}" aria-label="${RUG_NAMES[k]}" title="${RUG_NAMES[k]}"></button>`).join('')}</div></div>
      <div class="choice"><span>Out the window</span><div class="options">${Object.entries(VIEWS).map(([k, n]) => `<button type="button" data-o="view" data-v="${k}" aria-pressed="${o.view === k}">${n}</button>`).join('')}</div></div>
      <div class="choice"><span>Things in the office</span><div class="toggles">${Object.entries(DECOR).map(([k, n]) => `<label class="check"><input type="checkbox" data-decor="${k}" ${o.decor[k] ? 'checked' : ''}>${n}</label>`).join('')}</div></div>
      <label class="field">Sign over the windows<small>Up to 18 letters and numbers. Leave empty for no sign.</small><input id="osign" maxlength="18" value="${esc(o.sign)}" placeholder="For example: WELCOME"></label>
      <label class="check"><input type="checkbox" id="oshow" ${o.show !== false ? 'checked' : ''}>Show the office on the Today page</label>`;
  };
  const refresh = () => { preview.setData(data()); };
  draw();
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-o]'); if (!b) return;
    o[b.dataset.o] = b.dataset.v; draw(); refresh();
  });
  box.addEventListener('change', (e) => {
    if (e.target.dataset.decor) { o.decor[e.target.dataset.decor] = e.target.checked; refresh(); }
    if (e.target.id === 'oshow') o.show = e.target.checked;
  });
  box.addEventListener('input', (e) => { if (e.target.id === 'osign') { o.sign = e.target.value.toUpperCase().replace(/[^A-Z0-9 .!:-]/g, ''); refresh(); } });
  el.querySelector('[data-reset]').addEventListener('click', () => { Object.assign(o, JSON.parse(JSON.stringify(OFFICE_DEFAULT))); draw(); refresh(); toast('Back to the standard office. Press Save to keep it.'); });
  el.querySelectorAll('[data-save]').forEach((b) => b.addEventListener('click', async () => {
    try {
      if (b.dataset.save === 'all') {
        if (!confirm('Give every team in the company this office?')) return;
        await api(`/orgs/${S.floor.org.slug}`, { method: 'PATCH', body: { office: o } });
        toast('Saved for every team.');
      } else if (S.floor.org) {
        await api(`/orgs/${S.floor.org.slug}/floors/${S.slug}`, { method: 'PATCH', body: { office: o } });
        toast('Saved. Everyone on the team will see the new office.');
      }
      S.floor.pen.office = { ...o };
    } catch (x) { toast(x.message); }
  }));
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
    if (kind === 'merge') await send({ action: 'closed', repository: repo, pull_request: { merged: true, number: 100 + Math.floor(Math.random() * 900), title: 'Test change from bullpen', user: { login: (app.account()?.user?.login) || 'someone' } } }, 'pull_request');
    if (kind === 'ci') await send({ action: 'completed', repository: repo, workflow_run: { name: 'tests', head_branch: 'main', conclusion: 'failure', head_commit: { message: 'Test commit from bullpen' } } }, 'workflow_run');
    await app.refresh();
    toast(kind === 'fail' || kind === 'ci' ? 'Sent. Look at Today: a helper desk now needs help.' : 'Sent. Look at Today to see it.');
  } catch (e) { toast(e.message); }
}

export function destroy() { if (preview) { preview.destroy(); preview = null; } }
