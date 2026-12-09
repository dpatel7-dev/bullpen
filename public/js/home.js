// The front page: the pretend team's floor, their paper, and the two ways in.

import { Floor, LAMP } from './floor.js';
import { paperHTML, factsFromNotes } from './paper.js';
import { SAMPLE_MEMBERS, SAMPLE_NOTES, SAMPLE_PAPER } from './sample.js';
import { $, esc, api, store, setupChrome, plates, chairMaker } from './common.js';

setupChrome();
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

// the floor
const stage = $('#hero-stage');
const tip = $('.tip', stage);
const members = SAMPLE_MEMBERS.map((m) => ({ ...m }));
const STATUS = { focused: 'Focused', free: 'Free', stuck: 'Stuck', away: 'Away' };
const floor = new Floor($('#hero-floor'), {
  interactive: true,
  data: { tz, members, shippedToday: 4, helps: [{ from: 's1', to: 's2', kind: 'ai' }], paperWaiting: new Date().getHours() < 11, seed: 'snowfall' },
  onFrame: (f) => plates(stage, f, members),
  onHover: (h) => {
    if (!h) { tip.hidden = true; return; }
    const extra = h.m.id === 's2' ? '<small style="color:#ffd23f;margin-top:4px">The floor thinks Maya can help: she set up the build cache.</small>' : '';
    tip.innerHTML = `<b>${esc(h.m.name)}</b><small>${STATUS[h.m.status]}: ${esc(h.m.now_text)}</small>${extra}`;
    tip.style.left = h.x + h.w / 2 + 'px'; tip.style.top = h.y + 'px'; tip.hidden = false;
  },
});
floor.start();
// now and then someone ships something, and the bell rings
setInterval(() => { if (document.hidden) return; const who = ['s1', 's4', 's6'][Math.floor(Math.random() * 3)]; floor.data.shippedToday = (floor.data.shippedToday % 14) + 1; floor.ding(who); }, 9000);

// the paper
const now = Date.now();
const notes = SAMPLE_NOTES.map((n, i) => ({ id: i + 1, member_id: n.who, kind: n.kind, body: n.body, mentions: n.mention ? [n.mention] : [], created_at: new Date(now - n.ago * 36e5).toISOString() }));
const facts = factsFromNotes(notes, members, 's1');
const photo = floor.snapshot(900, 300, 4.2).toDataURL('image/png');
const today = new Date();
const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
$('#sample-paper').innerHTML = paperHTML(SAMPLE_PAPER, { ...facts, team: 'Snowfall Labs', day: iso, printed: 'Morning edition · read by Maya', photo, caption: 'The floor at 6:40 last night. Sam still had his hand up.', reader: 's1' });

// the strip of skies for "a day on the floor"
const SKY = { 7: ['#2b3a73', '#e98a8a', '#ffd29a'], 10: ['#4e9ee8', '#8cc6f5', '#d2ecff'], 14: ['#5aa9f0', '#9fd0f7', '#e2f3ff'], 19: ['#2f2a63', '#e8705a', '#ffc35a'] };
document.querySelectorAll('canvas.sky').forEach((c) => {
  const g = c.getContext('2d'); const st = SKY[c.dataset.h];
  st.forEach((col, i) => { g.fillStyle = col; g.fillRect(0, Math.round((i * 10) / 3), 60, 4); });
  g.fillStyle = 'rgba(16,20,46,.55)'; for (let x = 0; x < 60; x += 5) g.fillRect(x, 10 - ((x * 7) % 5) - 2, 4, 6);
});

// the two ways in
const host = document.createElement('div');
document.body.appendChild(host);
function open(pretend) {
  chairMaker(host, {
    title: pretend ? 'Try it with a pretend team' : 'Start a floor',
    sub: pretend ? 'You get a real floor with five pretend coworkers and yesterday’s notes already on it. Post a note, go red, print a paper.' : 'Name your floor and pull up a chair. Then send the link to your team.',
    button: pretend ? 'Take a desk' : 'Start the floor',
    extra: pretend ? '' : '<label class="field">Floor name<input name="team" maxlength="40" required placeholder="Your team or company"></label>',
    onSubmit: async ({ name, look, form }) => {
      if (!name) throw new Error('Pick a name so people know whose desk it is.');
      const out = await api('/pens', { method: 'POST', body: { name: pretend ? 'Snowfall Labs' : form.team.value.trim(), tz, pretend, you: { name, look } } });
      store.set('desk:' + out.slug, { id: out.member.id, key: out.key });
      location.href = '/p/' + out.slug + (pretend ? '?try=1' : '?new=1');
    },
  });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) open(b.dataset.act === 'pretend');
});
