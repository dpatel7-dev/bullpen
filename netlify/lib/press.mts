// The press: gathers the notes, has the AI write the paper, and keeps the edition.
// A floor gets its own paper; a company gets one more, written from all of its floors.
// Used when someone opens the paper, when a pretend company is started, and every morning
// by the scheduled run, so the paper is usually already on the desks when people arrive.
import { num, parse, iso, ints, teamDay, teamWhen, type Sql } from './db.mts';
import { writePaper, type PaperFacts, type NoteFact } from './ai.mts';

export const MAX_REPRINTS = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function edition(row: any) {
  return { day: String(row.day).slice(0, 10), number: num(row.number), paper: parse(row.paper), notes: parse(row.notes) || [], model: row.model, reprints: num(row.reprints), printed_at: iso(row.printed_at) };
}

export type Scope = { kind: 'pen' | 'org'; slug: string };
export type PrintResult = { ok: true; edition: ReturnType<typeof edition>; fresh: boolean } | { ok: false; status: number; error: string };

// the few queries that differ between a floor's paper and a company's
const store = {
  pen: {
    place: (db: Sql, s: string) => db`SELECT slug, name, tz FROM pens WHERE slug = ${s}`,
    today: (db: Sql, s: string, day: string) => db`SELECT to_char(day, 'YYYY-MM-DD') AS day, number, paper, notes, model, reprints, printed_at FROM editions WHERE pen = ${s} AND day = ${day}::date`,
    claim: (db: Sql, s: string) => db`UPDATE pens SET printing_at = now() WHERE slug = ${s} AND (printing_at IS NULL OR printing_at < now() - interval '45 seconds') RETURNING slug`,
    release: (db: Sql, s: string) => db`UPDATE pens SET printing_at = NULL WHERE slug = ${s}`,
    count: (db: Sql, s: string) => db`SELECT count(*)::int AS count FROM editions WHERE pen = ${s}`,
    floors: async (_db: Sql, s: string) => [s],
    save: (db: Sql, s: string, day: string, number: number, paper: string, notes: string, model: string, reprint: boolean) => db`
      INSERT INTO editions (pen, day, number, paper, notes, model) VALUES (${s}, ${day}::date, ${number}, ${paper}::jsonb, ${notes}::jsonb, ${model})
      ON CONFLICT (pen, day) DO UPDATE SET
        paper = CASE WHEN ${reprint} THEN EXCLUDED.paper ELSE editions.paper END,
        notes = CASE WHEN ${reprint} THEN EXCLUDED.notes ELSE editions.notes END,
        model = CASE WHEN ${reprint} THEN EXCLUDED.model ELSE editions.model END,
        reprints = editions.reprints + CASE WHEN ${reprint} THEN 1 ELSE 0 END,
        printed_at = CASE WHEN ${reprint} THEN now() ELSE editions.printed_at END
      RETURNING to_char(day, 'YYYY-MM-DD') AS day, number, paper, notes, model, reprints, printed_at`,
  },
  org: {
    place: (db: Sql, s: string) => db`SELECT slug, name, tz FROM orgs WHERE slug = ${s}`,
    today: (db: Sql, s: string, day: string) => db`SELECT to_char(day, 'YYYY-MM-DD') AS day, number, paper, notes, model, reprints, printed_at FROM company_editions WHERE org = ${s} AND day = ${day}::date`,
    claim: (db: Sql, s: string) => db`UPDATE orgs SET printing_at = now() WHERE slug = ${s} AND (printing_at IS NULL OR printing_at < now() - interval '45 seconds') RETURNING slug`,
    release: (db: Sql, s: string) => db`UPDATE orgs SET printing_at = NULL WHERE slug = ${s}`,
    count: (db: Sql, s: string) => db`SELECT count(*)::int AS count FROM company_editions WHERE org = ${s}`,
    // the company paper covers the open floors; private floors keep their news to themselves
    floors: async (db: Sql, s: string) => (await db`SELECT slug FROM pens WHERE org = ${s} AND invite_code IS NULL`).map((r: any) => String(r.slug)),
    save: (db: Sql, s: string, day: string, number: number, paper: string, notes: string, model: string, reprint: boolean) => db`
      INSERT INTO company_editions (org, day, number, paper, notes, model) VALUES (${s}, ${day}::date, ${number}, ${paper}::jsonb, ${notes}::jsonb, ${model})
      ON CONFLICT (org, day) DO UPDATE SET
        paper = CASE WHEN ${reprint} THEN EXCLUDED.paper ELSE company_editions.paper END,
        notes = CASE WHEN ${reprint} THEN EXCLUDED.notes ELSE company_editions.notes END,
        model = CASE WHEN ${reprint} THEN EXCLUDED.model ELSE company_editions.model END,
        reprints = company_editions.reprints + CASE WHEN ${reprint} THEN 1 ELSE 0 END,
        printed_at = CASE WHEN ${reprint} THEN now() ELSE company_editions.printed_at END
      RETURNING to_char(day, 'YYYY-MM-DD') AS day, number, paper, notes, model, reprints, printed_at`,
  },
};

export async function printPaper(db: Sql, slug: string, opts: { reprint?: boolean; fast?: boolean; scope?: 'pen' | 'org' } = {}): Promise<PrintResult> {
  const kind = opts.scope || 'pen';
  const S = store[kind];
  const reprint = !!opts.reprint;
  const [place] = await S.place(db, slug);
  if (!place) return { ok: false, status: 404, error: kind === 'pen' ? 'There’s no team here.' : 'There’s no company here.' };
  const day = teamDay(place.tz);
  let [have] = await S.today(db, slug, day);
  if (have && !reprint) return { ok: true, edition: edition(have), fresh: false };
  if (have && num(have.reprints) >= MAX_REPRINTS) return { ok: false, status: 429, error: 'Today’s summary has been updated three times already. Tomorrow’s will have the rest.' };

  // someone else started the presses a moment ago: wait for their copy instead of printing twice
  if (!reprint) {
    const [claim] = await S.claim(db, slug);
    if (!claim) {
      for (let i = 0; i < 20; i++) {
        await sleep(1500);
        [have] = await S.today(db, slug, day);
        if (have) return { ok: true, edition: edition(have), fresh: false };
      }
    }
  }

  try {
    const pens = await S.floors(db, slug);
    const floorName = new Map((await db`SELECT slug, name FROM pens WHERE slug = ANY(${pens}::text[])`).map((r: any) => [String(r.slug), String(r.name)]));
    const multi = kind === 'org';
    const members = await db`SELECT id, pen, name, status, now_text FROM members WHERE pen = ANY(${pens}::text[]) AND removed_at IS NULL ORDER BY id`;
    // the last day and a half of notes, plus anything still stuck or still asked
    const rows = await db`
      SELECT id, pen, member_id, kind, body, mentions, helpers, resolved_at, created_at FROM notes
      WHERE pen = ANY(${pens}::text[]) AND (created_at > now() - interval '30 hours' OR (resolved_at IS NULL AND kind IN ('stuck', 'ask') AND created_at > now() - interval '14 days'))
      ORDER BY created_at DESC LIMIT ${multi ? 120 : 80}`;
    rows.reverse();
    const ups = await db`
      SELECT s.id, s.pen, s.member_id, s.today, s.updated_at FROM standups s
      WHERE s.pen = ANY(${pens}::text[]) AND s.updated_at > now() - interval '30 hours' AND s.today <> '' ORDER BY s.updated_at LIMIT 40`;
    const label = (id: number, pen: string) => {
      const m = members.find((x: any) => num(x.id) === id);
      const n = m ? String(m.name) : 'Someone';
      return multi ? `${n} (${floorName.get(pen) || pen})` : n;
    };
    const [{ count }] = await S.count(db, slug);
    const number = have ? num(have.number) : num(count) + 1;
    const now = new Date();
    const notes: NoteFact[] = rows.map((n: any) => ({
      id: num(n.id), by: label(num(n.member_id), n.pen), kind: n.kind, text: n.body, when: teamWhen(place.tz, new Date(n.created_at), now),
      open: n.resolved_at == null, tagged: ints(n.mentions).map((i) => label(i, n.pen)), helpers: ints(n.helpers).map((i) => label(i, n.pen)),
    }));
    // what people said in their standup they'd do today reads as a plan
    for (const s of ups) notes.push({ id: 1_000_000_000 + num(s.id), by: label(num(s.member_id), s.pen), kind: 'plan', text: String(s.today), when: teamWhen(place.tz, new Date(s.updated_at), now), open: false, tagged: [], helpers: [] });
    const facts: PaperFacts = {
      team: multi ? `${place.name}, all floors` : place.name,
      date: new Intl.DateTimeFormat('en-US', { timeZone: place.tz, weekday: 'long', month: 'long', day: 'numeric' }).format(now),
      edition: number,
      members: members.map((m: any) => ({ name: multi ? `${m.name} (${floorName.get(m.pen) || m.pen})` : m.name, lamp: m.status, working_on: m.now_text || '' })),
      notes,
    };
    const { paper, model } = await writePaper(facts, { fast: opts.fast });
    const snapshot = rows.map((n: any) => ({ id: num(n.id), pen: n.pen, member_id: num(n.member_id), who: label(num(n.member_id), n.pen), kind: n.kind, body: n.body, mentions: ints(n.mentions), resolved_at: iso(n.resolved_at), created_at: iso(n.created_at) }));
    const [row] = await S.save(db, slug, day, number, JSON.stringify({ ...paper, number }), JSON.stringify(snapshot), model, reprint);
    return { ok: true, edition: edition(row), fresh: true };
  } finally {
    await S.release(db, slug);
  }
}
