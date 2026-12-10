// The pretend company from the front page, copied into a real one so you can try everything.
import { num, teamDay, cleanOffice, type Sql } from './db.mts';
import { SAMPLE_MEMBERS, SAMPLE_NOTES, SAMPLE_WEEK, SAMPLE_STANDUPS, SAMPLE_FLOORS } from '../../public/js/sample.js';

type Person = { id: string; name: string; look?: any; status: string; now_text: string; bot?: string };
type Note = { who: string; kind: string; body: string; ago: number; mention?: string; sorted?: number; helper?: string; source?: string; suggest?: string; reason?: string };
type NewFloor = (db: Sql, org: string, name: string, tz: string, locked: boolean, position: number, pretend?: boolean) => Promise<string>;

const hoursAgo = (h: number) => new Date(Date.now() - h * 36e5).toISOString();

async function fill(db: Sql, slug: string, tz: string, people: Person[], notes: Note[], standups: { who: string; yesterday: string; today: string; blockers: string }[]) {
  const ids = new Map<string, number>();
  for (const m of people) {
    const [row] = await db`INSERT INTO members (pen, name, look, status, now_text, bot) VALUES (${slug}, ${m.name}, ${JSON.stringify(m.bot ? { style: 'bot' } : m.look)}::jsonb, ${m.status}, ${m.now_text}, ${m.bot || null}) RETURNING id`;
    ids.set(m.id, num(row.id));
  }
  for (const n of notes) {
    const mentions = n.mention ? [ids.get(n.mention)!] : [];
    const helpers = n.helper ? [ids.get(n.helper)!] : [];
    const suggest = n.suggest ? JSON.stringify({ member_id: ids.get(n.suggest), reason: n.reason || '', by: 'ai' }) : null;
    const resolved = n.sorted != null ? hoursAgo(n.sorted) : null;
    await db`INSERT INTO notes (pen, member_id, kind, body, mentions, helpers, suggest, resolved_at, resolved_by, source, created_at)
             VALUES (${slug}, ${ids.get(n.who)!}, ${n.kind}, ${n.body}, ${mentions}::int[], ${helpers}::int[], ${suggest}::jsonb,
                     ${resolved}::timestamptz, ${resolved ? (helpers[0] || ids.get(n.who)!) : null}, ${n.source || null}, ${hoursAgo(n.ago)}::timestamptz)`;
  }
  const day = teamDay(tz);
  for (const s of standups) {
    await db`INSERT INTO standups (pen, member_id, day, yesterday, today, blockers, created_at, updated_at)
             VALUES (${slug}, ${ids.get(s.who)!}, ${day}::date, ${s.yesterday}, ${s.today}, ${s.blockers}, ${hoursAgo(2)}::timestamptz, ${hoursAgo(2)}::timestamptz)`;
  }
  return ids;
}

export async function seedCompany(db: Sql, org: string, productSlug: string, tz: string, youId: number, newFloor: NewFloor) {
  // Product: the floor you sit on
  const ids = await fill(db, productSlug, tz, SAMPLE_MEMBERS as Person[], [...SAMPLE_NOTES, ...SAMPLE_WEEK] as Note[], SAMPLE_STANDUPS);
  // Sam is stuck, and the floor already worked out who to ask
  await db`UPDATE notes SET suggest = ${JSON.stringify({ member_id: ids.get('s1'), reason: 'Maya set up the build cache in March.', by: 'ai' })}::jsonb
           WHERE pen = ${productSlug} AND kind = 'stuck' AND member_id = ${ids.get('s2')!} AND resolved_at IS NULL`;
  // and Priya needs something from the newcomer, so "Waiting on you" isn't empty
  await db`INSERT INTO notes (pen, member_id, kind, body, mentions, created_at)
           VALUES (${productSlug}, ${ids.get('s3')!}, 'ask', 'Could you check the new pricing page on your phone and tell me if anything looks off?', ${[youId]}::int[], ${hoursAgo(9)}::timestamptz)`;
  // the floors next door
  let position = 1;
  for (const f of SAMPLE_FLOORS as any[]) {
    const slug = await newFloor(db, org, f.name, tz, !!f.locked, position++, true);
    if (f.office) await db`UPDATE pens SET office = ${JSON.stringify(cleanOffice(f.office))}::jsonb WHERE slug = ${slug}`;
    await fill(db, slug, tz, f.members, f.notes, f.standups || []);
  }
}
