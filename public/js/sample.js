// A pretend team, for the front page and for trying bullpen without anyone else.
// The same people are copied into a real floor when you press "Try it with a pretend team".

export const SAMPLE_MEMBERS = [
  { id: 's1', name: 'Maya', look: { skin: 1, hair: 4, style: 'curly', shirt: 2, item: 'plant' }, status: 'focused', now_text: 'webhook retries for payments' },
  { id: 's2', name: 'Sam', look: { skin: 3, hair: 0, style: 'cap', shirt: 5, item: 'duck' }, status: 'stuck', now_text: 'why the build takes 9 minutes now' },
  { id: 's3', name: 'Priya', look: { skin: 2, hair: 0, style: 'long', shirt: 4, item: 'mug' }, status: 'free', now_text: 'reviewing PRs, send them over' },
  { id: 's4', name: 'Leo', look: { skin: 0, hair: 3, style: 'short', shirt: 1, item: 'cactus' }, status: 'focused', now_text: 'new pricing page' },
  { id: 's5', name: 'Ines', look: { skin: 4, hair: 1, style: 'bun', shirt: 3, item: 'books' }, status: 'away', now_text: 'at the dentist until 2' },
  { id: 's6', name: 'Theo', look: { skin: 2, hair: 2, style: 'buzz', shirt: 7, item: 'tree' }, status: 'focused', now_text: 'onboarding emails' },
];

// yesterday's notes, as hours ago (so they always read as "yesterday")
export const SAMPLE_NOTES = [
  { who: 's1', kind: 'shipped', body: 'Webhook retries are live. Failed payment events now retry 5 times with backoff instead of just giving up.', ago: 19 },
  { who: 's4', kind: 'shipped', body: 'Pricing page v2 is on the preview link, ready for eyes before we flip it on.', ago: 17 },
  { who: 's2', kind: 'stuck', body: 'Build went from 3 minutes to 9 after the image upgrade. Cache looks cold every time.', ago: 16 },
  { who: 's3', kind: 'shipped', body: 'Fixed the date picker eating a day in Safari (timezones, of course).', ago: 15 },
  { who: 's6', kind: 'ask', body: 'Can someone read the new welcome email before it goes to 4,000 people? @Priya', ago: 14, mention: 's3' },
  { who: 's5', kind: 'plan', body: 'Tomorrow: support rotation in the morning, then finishing the CSV export.', ago: 13 },
  { who: 's2', kind: 'ask', body: 'Who knows how our build cache is set up? @Maya', ago: 12, mention: 's1' },
  { who: 's6', kind: 'fyi', body: 'Staging database resets at noon on Fridays now. Save your test accounts somewhere.', ago: 11 },
  { who: 's1', kind: 'shipped', body: 'Removed 3 old feature flags nobody remembered adding.', ago: 10 },
];

// the summary that pretend team got this morning (written by hand, so it never waits on anything)
export const SAMPLE_PAPER = {
  number: 41,
  headline: 'Payments stop giving up after one try',
  deck: 'Maya finished webhook retries. Sam’s build is still slow, and Maya might be the one to ask.',
  lead: [
    'Failed payment events used to get one chance. As of yesterday afternoon they get five, spaced further apart each time, which Maya says should cover the short outages that cost us renewals last month.',
    'Leo put the new pricing page on a preview link and asked for opinions before it goes live, and Priya fixed the Safari date picker that kept moving bookings back a day.',
  ],
  weather: { label: 'Mostly done', line: '5 things finished, 1 person stuck, 1 out until 2.' },
  stuck: [{ who: 'Sam', what: 'Build time tripled after the image upgrade. The cache seems cold on every run.', hint: 'Maya set up the build cache in March.' }],
  classifieds: [
    { ad: 'Can someone read the new welcome email before it goes to 4,000 people? It is short.', who: 'Theo' },
    { ad: 'Does anyone remember how the build cache is set up?', who: 'Sam' },
  ],
  briefs: [
    { title: 'Three flags retired', body: 'Maya deleted three feature flags nobody could explain. Nothing broke. Yet.' },
    { title: 'Staging gets a Friday reset', body: 'Theo reminds everyone that staging wipes at noon on Fridays. Keep your test accounts somewhere else.' },
  ],
  quote: { who: 'Priya', text: 'Fixed the date picker eating a day in Safari (timezones, of course).' },
  caption: 'Three people focused, one stuck, one away.',
  editor: '',
};

// The rest of the pretend company. "Product" above is the floor you sit on; these two are next door.
// Older notes (ago > 30 hours) fill in the week, so the weekly report has something to say.
export const SAMPLE_WEEK = [
  { who: 's4', kind: 'shipped', body: 'Annual billing toggle on the pricing page, behind a flag for now.', ago: 50 },
  { who: 's3', kind: 'shipped', body: 'Bookings export now includes the customer’s time zone.', ago: 54 },
  { who: 's6', kind: 'shipped', body: 'Rewrote the trial-ending email. Shorter, one button.', ago: 75 },
  { who: 's1', kind: 'stuck', body: 'Stripe test webhooks arrive twice when I run things locally.', ago: 98, sorted: 95, helper: 's2' },
  { who: 's5', kind: 'shipped', body: 'CSV export handles commas inside fields now.', ago: 100 },
  { who: 's2', kind: 'shipped', body: 'Moved preview builds to the bigger runners.', ago: 122 },
  { who: 's1', kind: 'plan', body: 'This week: webhook retries, then the refund flow.', ago: 140 },
];

export const SAMPLE_STANDUPS = [
  { who: 's1', yesterday: 'Webhook retries went out.', today: 'Refund flow, first pass.', blockers: '' },
  { who: 's4', yesterday: 'Pricing page on the preview link.', today: 'Fix Priya’s comments, then flip the flag.', blockers: '' },
  { who: 's6', yesterday: 'Welcome email draft.', today: 'Send it once someone has read it.', blockers: '' },
];

export const SAMPLE_FLOORS = [
  {
    name: 'Platform',
    office: { wall: 'slate', floor: 'concrete', rug: 'gray', view: 'city', sign: 'PLATFORM' },
    members: [
      { id: 'p1', name: 'Ravi', look: { skin: 3, hair: 0, style: 'short', shirt: 6, item: 'mug' }, status: 'focused', now_text: 'rate limits per API key' },
      { id: 'p2', name: 'Jun', look: { skin: 1, hair: 0, style: 'buzz', shirt: 0, item: 'duck' }, status: 'free', now_text: 'on call this week' },
      { id: 'p3', name: 'Ada', look: { skin: 0, hair: 5, style: 'long', shirt: 8, item: 'books' }, status: 'focused', now_text: 'Postgres 16 upgrade' },
      { id: 'p4', name: 'Omar', look: { skin: 4, hair: 0, style: 'curly', shirt: 3, item: 'cactus' }, status: 'stuck', now_text: 'flaky checkout tests' },
      { id: 'pg', name: 'GitHub', bot: 'github', status: 'free', now_text: 'watching the api repo' },
      { id: 'pn', name: 'Netlify', bot: 'netlify', status: 'free', now_text: 'last deploy: docs-site' },
    ],
    notes: [
      { who: 'p1', kind: 'shipped', body: 'Merged api#412: Rate limits per API key', ago: 3, source: 'github' },
      { who: 'pn', kind: 'shipped', body: 'docs-site is live: New rate limit docs', ago: 4, source: 'netlify' },
      { who: 'p4', kind: 'stuck', body: 'Checkout tests fail about 1 run in 5 on CI and never locally.', ago: 6, suggest: 'p2', reason: 'Jun moved CI to the bigger runners last week.' },
      { who: 'p3', kind: 'shipped', body: 'Staging is on Postgres 16. Production next Tuesday night.', ago: 20 },
      { who: 'p1', kind: 'ask', body: 'Anyone free to review the rate limit PR before Thursday?', ago: 22, sorted: 4, helper: 'p3' },
      { who: 'p2', kind: 'fyi', body: 'On call this week. Page me for anything on fire, message me for the rest.', ago: 26 },
      { who: 'pg', kind: 'stuck', body: 'CI failed on api (tests): Bump Node to 22', ago: 30, sorted: 28, source: 'github' },
      { who: 'p2', kind: 'shipped', body: 'Alerts go to the on-call channel instead of email.', ago: 70 },
      { who: 'p3', kind: 'shipped', body: 'Connection pooling on the read replicas.', ago: 80 },
      { who: 'p1', kind: 'shipped', body: 'API keys can be scoped to one project.', ago: 110 },
      { who: 'p4', kind: 'shipped', body: 'Checkout retries once on a network blip.', ago: 130 },
    ],
    standups: [
      { who: 'p3', yesterday: 'Postgres 16 on staging.', today: 'Write the plan for the production switch.', blockers: '' },
      { who: 'p1', yesterday: 'Rate limit PR review fixes.', today: 'Watch the rate limits in production.', blockers: '' },
    ],
  },
  {
    name: 'Design',
    locked: true,
    office: { wall: 'blush', floor: 'tile', rug: 'green', view: 'hills', sign: 'DESIGN STUDIO' },
    members: [
      { id: 'd1', name: 'Noor', look: { skin: 2, hair: 1, style: 'bun', shirt: 5, item: 'plant' }, status: 'focused', now_text: 'new onboarding screens' },
      { id: 'd2', name: 'Kofi', look: { skin: 5, hair: 0, style: 'buzz', shirt: 2, item: 'tree' }, status: 'free', now_text: 'icon set' },
      { id: 'd3', name: 'Elsa', look: { skin: 0, hair: 6, style: 'long', shirt: 4, item: 'mug' }, status: 'away', now_text: 'user interviews' },
    ],
    notes: [
      { who: 'd2', kind: 'ask', body: 'Does anyone have the old brand colors written down somewhere?', ago: 8 },
      { who: 'd1', kind: 'shipped', body: 'Onboarding screens are in the review file. Comments welcome until Friday.', ago: 18 },
      { who: 'd2', kind: 'shipped', body: 'New icon set is in the library: 48 icons, all on the same grid.', ago: 25 },
      { who: 'd3', kind: 'plan', body: 'Five user interviews this week about the export flow.', ago: 30 },
      { who: 'd1', kind: 'shipped', body: 'Empty states for the dashboard.', ago: 90 },
      { who: 'd3', kind: 'fyi', body: 'Interview notes are in the research folder, sorted by week.', ago: 100 },
    ],
    standups: [
      { who: 'd1', yesterday: 'Onboarding screens.', today: 'Collect comments, start on the settings page.', blockers: '' },
    ],
  },
];
