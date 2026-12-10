// The front page: a sample team's office, and the two ways in.
import { Floor } from './floor.js';
import { SAMPLE_MEMBERS } from './sample.js';
import { $, esc, api, store, setupChrome, plates, chairMaker, STATUS } from './common.js';

setupChrome();
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

// the sample team's office
const stage = $('#hero-stage');
const tip = $('.tip', stage);
const members = SAMPLE_MEMBERS.map((m) => ({ ...m }));
const floor = new Floor($('#hero-floor'), {
  interactive: true,
  data: { tz, members, shippedToday: 4, helps: [{ from: 's1', to: 's2', kind: 'ai' }], seed: 'snowfall' },
  onFrame: (f) => plates(stage, f, members),
  onHover: (h) => {
    if (!h) { tip.hidden = true; return; }
    const extra = h.m.id === 's2' ? '<small class="tipstuck">bullpen thinks Maya can help: she set up the build cache.</small>' : '';
    tip.innerHTML = `<b>${esc(h.m.name)}</b><small>${STATUS[h.m.status]}: ${esc(h.m.now_text)}</small>${extra}`;
    tip.style.left = h.x + h.w / 2 + 'px'; tip.style.top = h.y + 'px'; tip.hidden = false;
  },
});
floor.start();
// now and then someone finishes something
setInterval(() => { if (document.hidden) return; const who = ['s1', 's4', 's6'][Math.floor(Math.random() * 3)]; floor.data.shippedToday = (floor.data.shippedToday % 14) + 1; floor.ding(who); }, 9000);

// back again: your teams, if this browser (or your GitHub account) has any
api('/auth/me').then((me) => {
  const desks = me.desks || [];
  if (me.github) $('#signin').innerHTML = me.user ? `<span class="who">@${esc(me.user.login)}</span>` : `<a class="btn small ghost" href="/api/auth/github?return=/">Sign in with GitHub</a>`;
  if (!desks.length) return;
  const back = $('#back');
  back.hidden = false;
  back.innerHTML = `<span>Go back to:</span>${desks.slice(0, 6).map((d) => `<a href="/p/${d.slug}">${esc(d.floor)}${d.org_name ? `<small>${esc(d.org_name)}</small>` : ''}</a>`).join('')}`;
}).catch(() => {});

// the two ways in
const host = document.createElement('div');
document.body.appendChild(host);
function open(pretend) {
  chairMaker(host, {
    title: pretend ? 'Try it with a sample team' : 'Start your own team',
    sub: pretend
      ? 'You’ll join Snowfall Labs, a pretend company with three teams and fifteen pretend coworkers. Click around: everything works.'
      : 'Name your company (or just your team). You can add more teams later.',
    button: pretend ? 'Let me in' : 'Create my team',
    extra: pretend ? '' : `<div class="pair"><label class="field">Company or team name<input name="team" maxlength="40" required placeholder="For example: Acme"></label>
      <label class="field">First team<input name="floorname" maxlength="40" placeholder="General"></label></div>`,
    onSubmit: async ({ name, look, form }) => {
      if (!name) throw new Error('Type your name so people know who you are.');
      const out = await api('/orgs', { method: 'POST', body: pretend ? { pretend: true, tz, you: { name, look } } : { name: form.team.value.trim(), floor: form.floorname.value.trim(), tz, you: { name, look } } });
      store.set('desk:' + out.slug, { id: out.member.id, key: out.key });
      store.set('admin:' + out.org, out.admin_key);
      location.href = '/p/' + out.slug + (pretend ? '?try=1' : '?new=1');
    },
  });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) open(b.dataset.act === 'pretend');
});
