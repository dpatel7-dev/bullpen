// The Morning Edition, written by AI through Netlify AI Gateway and kept in Netlify Database.
//   GET  /api/pens/:slug/papers        back issues (newest first)
//   GET  /api/pens/:slug/papers/:day   one edition
//   POST /api/pens/:slug/papers        print today's (anyone at a desk). { reprint: true } stops the presses.
import type { Config, Context } from '@netlify/functions';
import { sql, num, json, oops, parse, iso, ints, teamDay, teamWhen, deskFor, type Sql } from '../lib/db.mts';
import { writePaper, type PaperFacts } from '../lib/ai.mts';

const MAX_REPRINTS = 3;

function edition(row: any) {
  return { day: String(row.day).slice(0, 10), number: num(row.number), paper: parse(row.paper), notes: parse(row.notes) || [], model: row.model, reprints: num(row.reprints), printed_at: iso(row.printed_at) };
}

async function print(db: Sql, slug: string, reprint: boolean) {
  const [pen] = await db`SELECT slug, name, tz FROM pens WHERE slug = ${slug}`;
  if (!pen) return oops('There’s no floor here.', 404);
  const day = teamDay(pen.tz);
  const [have] = await db`SELECT to_char(day, 'YYYY-MM-DD') AS day, number, paper, notes, model, reprints, printed_at FROM editions WHERE pen = ${slug} AND day = ${day}::date`;
  if (have && !reprint) return json(edition(have));
  if (have && num(have.reprints) >= MAX_REPRINTS) return oops('The presses have stopped three times today. Tomorrow’s paper will have the rest.', 429);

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
  const { paper, model } = await writePaper(facts);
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
  return json(edition(row), 201);
}

export default async (req: Request, context: Context) => {
  const db = sql();
  if (!db) return oops('The presses are down for a moment (no database). Try again soon.', 503);
  const { slug, day } = (context.params || {}) as Record<string, string>;
  if (!slug || !/^[a-z0-9-]{4,60}$/.test(slug)) return oops('There’s no floor here.', 404);
  try {
    if (req.method === 'GET' && day) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return oops('That isn’t a date.', 400);
      const [row] = await db`SELECT to_char(day, 'YYYY-MM-DD') AS day, number, paper, notes, model, reprints, printed_at FROM editions WHERE pen = ${slug} AND day = ${day}::date`;
      return row ? json(edition(row)) : oops('No paper that day.', 404);
    }
    if (req.method === 'GET') {
      const rows = await db`SELECT to_char(day, 'YYYY-MM-DD') AS day, number FROM editions WHERE pen = ${slug} ORDER BY day DESC LIMIT 60`;
      return json({ papers: rows.map((r: any) => ({ day: String(r.day).slice(0, 10), number: num(r.number) })) });
    }
    if (req.method === 'POST' && !day) {
      const me = await deskFor(db, slug, req);
      if (!me) return oops('Only people with a desk on this floor can print the paper.', 401);
      const body = await req.json().catch(() => ({}));
      return await print(db, slug, body?.reprint === true);
    }
    return oops('Not here.', 405);
  } catch (e) {
    console.error('[bullpen] papers:', (e as Error).message);
    return oops('The presses jammed. Try again in a moment.', 500);
  }
};

export const config: Config = {
  path: ['/api/pens/:slug/papers', '/api/pens/:slug/papers/:day'],
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 20 },
};
