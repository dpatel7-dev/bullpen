// Search and history: every note, standup and paper you can see, on one floor or across a company.
//   GET /api/search?pen=<floor> or ?org=<company>, plus any of q, kind, person, from, to (YYYY-MM-DD)
import { num, json, oops, text, iso, SLUG, type Sql } from './db.mts';
import { floorAccess, orgAccess, type Viewer } from './auth.mts';

const like = (q: string) => '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
const day = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

export async function search(db: Sql, url: URL, v: Viewer) {
  const p = url.searchParams;
  const pen = p.get('pen'), org = p.get('org');
  let floors: { slug: string; name: string }[] = [];
  let tz = 'UTC';
  if (pen && SLUG.test(pen)) {
    const a = await floorAccess(db, pen, v);
    if (!a) return oops('There’s no floor here.', 404);
    if (!a.canView) return oops('This floor is private.', 403);
    floors = [{ slug: pen, name: a.pen.name }];
    tz = a.pen.tz;
  } else if (org && SLUG.test(org)) {
    const a = await orgAccess(db, org, v);
    if (!a) return oops('There’s no company here.', 404);
    if (!a.member) return oops('Only people at a desk in this company can search it.', 403);
    const rows = await db`SELECT slug, name, invite_code IS NOT NULL AS locked FROM pens WHERE org = ${org} ORDER BY position, created_at`;
    floors = rows.filter((r: any) => a.admin || !(r.locked === true || r.locked === 't') || a.minePens.has(r.slug)).map((r: any) => ({ slug: r.slug, name: r.name }));
    tz = a.org.tz;
  } else return oops('Search a floor (pen=) or a company (org=).');

  const slugs = floors.map((f) => f.slug);
  const q = text(p.get('q'), 80);
  const kind = ['shipped', 'stuck', 'ask', 'plan', 'fyi'].includes(p.get('kind') || '') ? p.get('kind') : null;
  const person = text(p.get('person'), 40) || null;
  const from = day(p.get('from')), to = day(p.get('to'));
  const pattern = q ? like(q) : null;
  const floorName = new Map(floors.map((f) => [f.slug, f.name]));

  const notes = await db`
    SELECT n.id, n.pen, n.kind, n.body, n.created_at, n.resolved_at, n.source, n.link, m.name AS who, m.id AS member_id, m.bot
    FROM notes n JOIN members m ON m.id = n.member_id
    WHERE n.pen = ANY(${slugs}::text[])
      AND (${pattern}::text IS NULL OR n.body ILIKE ${pattern} ESCAPE '\\')
      AND (${kind}::text IS NULL OR n.kind = ${kind})
      AND (${person}::text IS NULL OR lower(m.name) = lower(${person}))
      AND (${from}::date IS NULL OR n.created_at >= (${from}::date)::timestamp AT TIME ZONE ${tz})
      AND (${to}::date IS NULL OR n.created_at < (${to}::date + 1)::timestamp AT TIME ZONE ${tz})
    ORDER BY n.created_at DESC LIMIT 80`;

  const standups = kind ? [] : await db`
    SELECT s.pen, to_char(s.day, 'YYYY-MM-DD') AS day, s.yesterday, s.today, s.blockers, m.name AS who, m.id AS member_id
    FROM standups s JOIN members m ON m.id = s.member_id
    WHERE s.pen = ANY(${slugs}::text[])
      AND (${pattern}::text IS NULL OR (s.yesterday || ' ' || s.today || ' ' || s.blockers) ILIKE ${pattern} ESCAPE '\\')
      AND (${person}::text IS NULL OR lower(m.name) = lower(${person}))
      AND (${from}::date IS NULL OR s.day >= ${from}::date)
      AND (${to}::date IS NULL OR s.day <= ${to}::date)
    ORDER BY s.day DESC, s.updated_at DESC LIMIT 30`;

  const papers = !pattern || person || kind ? [] : await db`
    SELECT pen, to_char(day, 'YYYY-MM-DD') AS day, number, paper->>'headline' AS headline, paper->>'deck' AS deck
    FROM editions WHERE pen = ANY(${slugs}::text[]) AND paper::text ILIKE ${pattern} ESCAPE '\\'
      AND (${from}::date IS NULL OR day >= ${from}::date) AND (${to}::date IS NULL OR day <= ${to}::date)
    ORDER BY day DESC LIMIT 20`;

  // the names people go by, for the person filter
  const people = await db`SELECT DISTINCT name FROM members WHERE pen = ANY(${slugs}::text[]) ORDER BY name`;

  return json({
    floors,
    people: people.map((r: any) => String(r.name)),
    notes: notes.map((n: any) => ({
      id: num(n.id), pen: n.pen, floor: floorName.get(n.pen), kind: n.kind, body: n.body, who: n.who, member_id: num(n.member_id), bot: n.bot || null,
      created_at: iso(n.created_at), resolved_at: iso(n.resolved_at), source: n.source || null, link: n.link || null,
    })),
    standups: standups.map((s: any) => ({ pen: s.pen, floor: floorName.get(s.pen), day: s.day, who: s.who, member_id: num(s.member_id), yesterday: s.yesterday || '', today: s.today || '', blockers: s.blockers || '' })),
    papers: papers.map((r: any) => ({ pen: r.pen, floor: floorName.get(r.pen), day: r.day, number: num(r.number), headline: r.headline || '', deck: r.deck || '' })),
  });
}
