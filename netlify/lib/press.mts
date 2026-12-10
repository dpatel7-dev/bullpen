// The press: gathers the floor's notes, has the AI write the paper, and keeps the edition.
// Used when someone opens the paper, when a pretend floor is started, and every morning
// by the scheduled run, so the paper is usually already on the desks when people arrive.
import { num, parse, iso, ints, teamDay, teamWhen, type Sql } from './db.mts';
import { writePaper, type PaperFacts } from './ai.mts';

export const MAX_REPRINTS = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function edition(row: any) {
  return { day: String(row.day).slice(0, 10), number: num(row.number), paper: parse(row.paper), notes: parse(row.notes) || [], model: row.model, reprints: num(row.reprints), printed_at: iso(row.printed_at) };
}

const todays = (db: Sql, slug: string, day: string) =>
  db`SELECT to_char(day, 'YYYY-MM-DD') AS day, number, paper, notes, model, reprints, printed_at FROM editions WHERE pen = ${slug} AND day = ${day}::date`;

export type PrintResult = { ok: true; edition: ReturnType<typeof edition>; fresh: boolean } | { ok: false; status: number; error: string };

export async function printPaper(db: Sql, slug: string, opts: { reprint?: boolean; fast?: boolean } = {}): Promise<PrintResult> {
  const reprint = !!opts.reprint;
  const [pen] = await db`SELECT slug, name, tz, printing_at FROM pens WHERE slug = ${slug}`;
  if (!pen) return { ok: false, status: 404, error: 'There’s no floor here.' };
  const day = teamDay(pen.tz);
  let [have] = await todays(db, slug, day);
  if (have && !reprint) return { ok: true, edition: edition(have), fresh: false };
  if (have && num(have.reprints) >= MAX_REPRINTS) return { ok: false, status: 429, error: 'The presses have stopped three times today. Tomorrow’s paper will have the rest.' };

  // someone else started the presses a moment ago: wait for their copy instead of printing twice
  if (!reprint) {
    const [claim] = await db`
      UPDATE pens SET printing_at = now() WHERE slug = ${slug} AND (printing_at IS NULL OR printing_at < now() - interval '45 seconds')
      RETURNING slug`;
    if (!claim) {
      for (let i = 0; i < 20; i++) {
        await sleep(1500);
        [have] = await todays(db, slug, day);
        if (have) return { ok: true, edition: edition(have), fresh: false };
      }
    }
  }

  // the last day and a half of notes, plus anything still stuck or still asked
  const members = await db`SELECT id, name, status, now_text FROM members WHERE pen = ${slug} ORDER BY id`;
  const rows = await db`
    SELECT id, member_id, kind, body, mentions, helpers, resolved_at, created_at FROM notes
    WHERE pen = ${slug} AND (created_at > now() - interval '30 hours' OR (resolved_at IS NULL AND kind IN ('stuck', 'ask') AND created_at > now() - interval '14 days'))
    ORDER BY created_at ASC LIMIT 80`;
  const name = new Map(members.map((m: any) => [num(m.id), String(m.name)]));
  const [{ count }] = await db`SELECT count(*)::int AS count FROM editions WHERE pen = ${slug}`;
  const number = have ? num(have.number) : num(count) + 1;
  const now = new Date();
  const facts: PaperFacts = {
    team: pen.name,
    date: new Intl.DateTimeFormat('en-US', { timeZone: pen.tz, weekday: 'long', month: 'long', day: 'numeric' }).format(now),
    edition: number,
    members: members.map((m: any) => ({ name: m.name, lamp: m.status, working_on: m.now_text || '' })),
    notes: rows.map((n: any) => ({
      id: num(n.id), by: name.get(num(n.member_id)) || 'Someone', kind: n.kind, text: n.body, when: teamWhen(pen.tz, new Date(n.created_at), now),
      open: n.resolved_at == null, tagged: ints(n.mentions).map((i) => name.get(i) || '').filter(Boolean), helpers: ints(n.helpers).map((i) => name.get(i) || '').filter(Boolean),
    })),
  };
  const { paper, model } = await writePaper(facts, { fast: opts.fast });
  const snapshot = rows.map((n: any) => ({ id: num(n.id), member_id: num(n.member_id), kind: n.kind, body: n.body, mentions: ints(n.mentions), resolved_at: iso(n.resolved_at), created_at: iso(n.created_at) }));
  const full = { ...paper, number };
  const [row] = await db`
    INSERT INTO editions (pen, day, number, paper, notes, model) VALUES (${slug}, ${day}::date, ${number}, ${JSON.stringify(full)}::jsonb, ${JSON.stringify(snapshot)}::jsonb, ${model})
    ON CONFLICT (pen, day) DO UPDATE SET
      paper = CASE WHEN ${reprint} THEN EXCLUDED.paper ELSE editions.paper END,
      notes = CASE WHEN ${reprint} THEN EXCLUDED.notes ELSE editions.notes END,
      model = CASE WHEN ${reprint} THEN EXCLUDED.model ELSE editions.model END,
      reprints = editions.reprints + CASE WHEN ${reprint} THEN 1 ELSE 0 END,
      printed_at = CASE WHEN ${reprint} THEN now() ELSE editions.printed_at END
    RETURNING to_char(day, 'YYYY-MM-DD') AS day, number, paper, notes, model, reprints, printed_at`;
  await db`UPDATE pens SET printing_at = NULL WHERE slug = ${slug}`;
  return { ok: true, edition: edition(row), fresh: true };
}
