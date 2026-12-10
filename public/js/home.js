// The front page: the pretend team's floor, a few small pictures of what's inside, and the two ways in.
import { Floor } from './floor.js';
import { SAMPLE_MEMBERS, SAMPLE_PAPER } from './sample.js';
import { $, esc, api, store, setupChrome, plates, chairMaker, STATUS } from './common.js';

setupChrome();
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

// the floor
const stage = $('#hero-stage');
const tip = $('.tip', stage);
const members = SAMPLE_MEMBERS.map((m) => ({ ...m }));
const floor = new Floor($('#hero-floor'), {
  interactive: true,
  data: { tz, members, shippedToday: 4, helps: [{ from: 's1', to: 's2', kind: 'ai' }], paperWaiting: new Date().getHours() < 11, seed: 'snowfall' },
  onFrame: (f) => plates(stage, f, members),
  onHover: (h) => {
    if (!h) { tip.hidden = true; return; }
    const extra = h.m.id === 's2' ? '<small class="tipstuck">The floor thinks Maya can help: she set up the build cache.</small>' : '';
    tip.innerHTML = `<b>${esc(h.m.name)}</b><small>${STATUS[h.m.status]}: ${esc(h.m.now_text)}</small>${extra}`;
    tip.style.left = h.x + h.w / 2 + 'px'; tip.style.top = h.y + 'px'; tip.hidden = false;
  },
});
floor.start();
// now and then someone ships something, and the bell rings
setInterval(() => { if (document.hidden) return; const who = ['s1', 's4', 's6'][Math.floor(Math.random() * 3)]; floor.data.shippedToday = (floor.data.shippedToday % 14) + 1; floor.ding(who); }, 9000);

// a clipping from this morning's paper
$('#clipping').innerHTML = `<div class="news mini"><p class="team">Snowfall Labs</p><p class="mast">The Morning Edition</p>
  <p class="hl">${esc(SAMPLE_PAPER.headline)}</p><p class="dk">${esc(SAMPLE_PAPER.deck)}</p>
  <div class="fy"><b>Waiting on you</b> Priya asked: could you check the new pricing page on your phone?</div></div>`;

// the week, in seven bars (one series, so the title names it; the tallest day carries its number)
const week = [2, 4, 1, 3, 5, 0, 0];
const peak = week.indexOf(Math.max(...week));
$('#minireport').innerHTML = `<p class="rh">This week: 15 shipped, 4 more than last week</p>
  <svg viewBox="0 0 224 92"><line x1="0" x2="224" y1="70" y2="70" class="axis"/>${week.map((v, i) => {
    const h = v ? Math.round((v / 5) * 54) : 0, x = i * 32 + 6;
    return `${h ? `<path class="bar" d="M${x},70V${70 - h + 4}q0,-4 4,-4h12q4,0 4,4V70Z"/>` : ''}${i === peak ? `<text class="val" x="${x + 10}" y="${70 - h - 6}">${v}</text>` : ''}<text class="dow" x="${x + 10}" y="86">${'MTWTFSS'[i]}</text>`;
  }).join('')}</svg>
  <p class="rs">Payments got sturdier and the pricing page is nearly out. One blocker has been open for three days: Sam's slow build.</p>`;

// back again: your floors, if this browser (or your GitHub account) has any
api('/auth/me').then((me) => {
  const desks = me.desks || [];
  if (me.github) $('#signin').innerHTML = me.user ? `<span class="who">@${esc(me.user.login)}</span>` : `<a class="btn small ghost" href="/api/auth/github?return=/">Sign in with GitHub</a>`;
  if (!desks.length) return;
  const back = $('#back');
  back.hidden = false;
  back.innerHTML = `<span>Back to work:</span>${desks.slice(0, 6).map((d) => `<a href="/p/${d.slug}">${esc(d.floor)}${d.org_name ? `<small>${esc(d.org_name)}</small>` : ''}</a>`).join('')}`;
}).catch(() => {});

// the two ways in
const host = document.createElement('div');
document.body.appendChild(host);
function open(pretend) {
  chairMaker(host, {
    title: pretend ? 'Walk into a pretend office' : 'Start your own',
    sub: pretend
      ? 'You get a real company, Snowfall Labs, with three floors, fifteen pretend coworkers and a week of notes. Post, go red, do a standup, read the paper and the weekly report.'
      : 'Name your company (or just your team) and its first floor. You can add more floors later.',
    button: pretend ? 'Take a desk' : 'Start it',
    extra: pretend ? '' : `<div class="pair"><label class="field">Company or team<input name="team" maxlength="40" required placeholder="Acme, or the Web team"></label>
      <label class="field">First floor<input name="floorname" maxlength="40" placeholder="General"></label></div>`,
    onSubmit: async ({ name, look, form }) => {
      if (!name) throw new Error('Pick a name so people know whose desk it is.');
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
