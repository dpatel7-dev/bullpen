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

// the paper that pretend team got this morning (written by hand, so the front page never waits on anything)
export const SAMPLE_PAPER = {
  number: 41,
  headline: 'Payments stop giving up after one try',
  deck: 'Maya ships webhook retries; Sam’s build is still slow, and Maya might be the one to ask',
  lead: [
    'Failed payment events used to get one chance. As of yesterday afternoon they get five, spaced further apart each time, which Maya says should cover the short outages that cost us renewals last month.',
    'Elsewhere on the floor, Leo put the new pricing page on a preview link and asked for opinions before it goes live, and Priya fixed the Safari date picker that kept moving bookings back a day.',
  ],
  weather: { label: 'Mostly shipped', line: '5 things shipped, 1 desk stuck, 1 out until 2.' },
  stuck: [{ who: 'Sam', what: 'Build time tripled after the image upgrade. The cache seems cold on every run.', hint: 'Maya set up the build cache in March.' }],
  classifieds: [
    { ad: 'WANTED: one careful reader for a welcome email going to 4,000 people. Short. No typos allowed. Reply to Theo.', who: 'Theo' },
    { ad: 'SEEKING: anyone who remembers how the build cache works. Will trade coffee. Ask Sam.', who: 'Sam' },
  ],
  briefs: [
    { title: 'Three flags retired', body: 'Maya deleted three feature flags nobody could explain. Nothing broke. Yet.' },
    { title: 'Staging gets a Friday reset', body: 'Theo reminds everyone that staging wipes at noon on Fridays. Keep your test accounts somewhere else.' },
  ],
  quote: { who: 'Priya', text: 'Fixed the date picker eating a day in Safari (timezones, of course).' },
  editor: 'Printed by Copy, who sat on the keyboard twice.',
};
