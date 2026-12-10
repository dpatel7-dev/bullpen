// Companies: several floors under one name, an admin page, and one admin key.
import type { Context } from '@netlify/functions';
import { num, json, oops, text, iso, teamDay, validTz, randomKey, hashAdmin, slugFor, inviteCode, cleanLook, cleanOffice, parse, type Sql } from './db.mts';
import { orgAccess, type Viewer } from './auth.mts';
import { addMember } from './floor.mts';
import { seedCompany } from './seed.mts';
import { printPaper } from './press.mts';

export const MAX_FLOORS = 40;

async function newFloor(db: Sql, org: string, name: string, tz: string, locked: boolean, position: number, pretend = false) {
  const slug = slugFor(name);
  await db`INSERT INTO pens (slug, name, tz, pretend, org, invite_code, position) VALUES (${slug}, ${name}, ${tz}, ${pretend}, ${org}, ${locked ? inviteCode() : null}, ${position})`;
  return slug;
}

// POST /api/orgs  { name, floor, tz, you: { name, look }, pretend }
export async function createCompany(db: Sql, body: any, v: Viewer, context: Context) {
  const pretend = body?.pretend === true;
  const name = pretend ? 'Snowfall Labs' : text(body?.name, 40);
  if (!name) return oops('Give your company or team a name.');
  const tz = validTz(body?.tz);
  const org = slugFor(name);
  const adminKey = randomKey();
  await db`INSERT INTO orgs (slug, name, tz, admin_key_hash, pretend) VALUES (${org}, ${name}, ${tz}, ${await hashAdmin(adminKey)}, ${pretend})`;
  try {
    if (v.user) await db`INSERT INTO org_admins (org, user_id) VALUES (${org}, ${v.user.id}) ON CONFLICT DO NOTHING`;
    const first = pretend ? 'Product' : text(body?.floor, 40) || 'General';
    const slug = await newFloor(db, org, first, tz, false, 0, pretend);
    const you = await addMember(db, slug, { name: body?.you?.name, look: cleanLook(body?.you?.look) }, v);
    if (pretend) {
      await seedCompany(db, org, slug, tz, you.member.id, newFloor);
      // the pretend floor's paper goes to press straight away, so it's there when you look
      context.waitUntil(printPaper(db, slug).then(() => {}, (e) => console.error('[bullpen] first paper:', e.message)));
    }
    return json({ org, name, admin_key: adminKey, slug, member: you.member, key: you.key }, 201);
  } catch (e) {
    await db`DELETE FROM orgs WHERE slug = ${org}`;
    return oops((e as Error).message);
  }
}

// GET /api/orgs/:org  the company at a glance
export async function companyOf(db: Sql, org: string, v: Viewer) {
  const a = await orgAccess(db, org, v);
  if (!a) return oops('There’s no company here.', 404);
  if (!a.member) return json({ error: 'Only people in this company can see it.', locked: true, name: a.org.name }, 403);
  const tz = a.org.tz;
  const today = teamDay(tz);
  const rows = await db`
    SELECT p.slug, p.name, p.invite_code IS NOT NULL AS locked, p.created_at,
      (SELECT count(*)::int FROM members m WHERE m.pen = p.slug AND m.removed_at IS NULL AND m.bot IS NULL) AS people,
      (SELECT json_agg(json_build_object('status', x.status, 'n', x.n)) FROM (
         SELECT CASE WHEN m.bot IS NULL AND m.seen_at < now() - interval '10 hours' AND (m.key_hash IS NOT NULL OR m.user_id IS NOT NULL) THEN 'away' ELSE m.status END AS status, count(*)::int AS n
         FROM members m WHERE m.pen = p.slug AND m.removed_at IS NULL AND m.bot IS NULL GROUP BY 1) x) AS lamps,
      (SELECT count(*)::int FROM notes n WHERE n.pen = p.slug AND n.kind = 'shipped' AND n.created_at >= (${today}::date)::timestamp AT TIME ZONE ${tz}) AS shipped_today,
      (SELECT count(*)::int FROM notes n WHERE n.pen = p.slug AND n.kind = 'stuck' AND n.resolved_at IS NULL AND n.created_at > now() - interval '21 days') AS stuck_open,
      (SELECT max(n.created_at) FROM notes n WHERE n.pen = p.slug) AS last_note_at,
      (SELECT count(*)::int FROM standups s WHERE s.pen = p.slug AND s.day = ${today}::date) AS standups
    FROM pens p WHERE p.org = ${org} ORDER BY p.position, p.created_at`;
  const floors = rows.map((r: any) => {
    const locked = r.locked === true || r.locked === 't';
    const visible = a.admin || !locked || a.minePens.has(r.slug);
    const lamps: Record<string, number> = { focused: 0, free: 0, stuck: 0, away: 0 };
    for (const l of (typeof r.lamps === 'string' ? JSON.parse(r.lamps) : r.lamps) || []) lamps[l.status] = num(l.n);
    return visible
      ? { slug: r.slug, name: r.name, locked, visible, mine: a.minePens.has(r.slug), people: num(r.people), lamps, shipped_today: num(r.shipped_today), stuck_open: num(r.stuck_open), standups: num(r.standups), last_note_at: iso(r.last_note_at) }
      : { slug: r.slug, name: r.name, locked, visible, mine: false, people: num(r.people) };
  });
  const open = floors.filter((f: any) => f.visible).map((f: any) => f.slug);
  const feed = await db`
    SELECT n.id, n.pen, n.kind, n.body, n.created_at, n.resolved_at, n.source, n.link, m.name AS who, m.id AS member_id, m.bot, m.look
    FROM notes n JOIN members m ON m.id = n.member_id
    WHERE n.pen = ANY(${open}::text[]) AND n.created_at > now() - interval '3 days'
    ORDER BY n.created_at DESC LIMIT 40`;
  const names = new Map(floors.map((f: any) => [f.slug, f.name]));
  const [paper] = await db`SELECT number FROM company_editions WHERE org = ${org} AND day = ${today}::date`;
  return json({
    org: { slug: org, name: a.org.name, tz, pretend: a.org.pretend === true || a.org.pretend === 't' },
    admin: a.admin, today,
    floors,
    feed: feed.map((n: any) => ({
      id: num(n.id), pen: n.pen, floor: names.get(n.pen), kind: n.kind, body: n.body, who: n.who, member_id: num(n.member_id), bot: n.bot || null,
      look: typeof n.look === 'string' ? JSON.parse(n.look) : n.look || {}, created_at: iso(n.created_at), resolved_at: iso(n.resolved_at), source: n.source || null, link: n.link || null,
    })),
    paper: paper ? { day: today, number: num(paper.number) } : null,
  });
}

async function mustAdmin(db: Sql, org: string, v: Viewer) {
  const a = await orgAccess(db, org, v);
  if (!a) return { error: oops('There’s no company here.', 404) };
  if (!a.admin) return { error: oops('Only the company’s admins can do that. Open the admin link, or ask an admin.', 403) };
  return { a };
}

// everything under /api/orgs/:org/... that needs an admin
export async function adminRoute(db: Sql, org: string, rest: string[], req: Request, v: Viewer) {
  const { a, error } = await mustAdmin(db, org, v);
  if (error) return error;
  const body = req.method === 'GET' || req.method === 'DELETE' ? null : await req.json().catch(() => ({}));
  const [what, id] = rest;

  if (!what && req.method === 'PATCH') {
    // { office } dresses every floor the same way
    if (body?.office) {
      const office = cleanOffice(body.office);
      await db`UPDATE pens SET office = ${JSON.stringify(office)}::jsonb WHERE org = ${org}`;
      return json({ ok: true, office });
    }
    const name = text(body?.name, 40);
    if (!name) return oops('A company needs a name.');
    await db`UPDATE orgs SET name = ${name} WHERE slug = ${org}`;
    return json({ ok: true, name });
  }

  if (what === 'floors' && !id && req.method === 'POST') {
    const name = text(body?.name, 40);
    if (!name) return oops('Give the team a name.');
    const [{ n }] = await db`SELECT count(*)::int AS n FROM pens WHERE org = ${org}`;
    if (num(n) >= MAX_FLOORS) return oops(`A company can have up to ${MAX_FLOORS} teams.`, 409);
    const slug = await newFloor(db, org, name, a!.org.tz, body?.locked === true, num(n));
    const [p] = await db`SELECT slug, name, invite_code FROM pens WHERE slug = ${slug}`;
    return json({ floor: { slug: p.slug, name: p.name, locked: !!p.invite_code, invite: p.invite_code } }, 201);
  }

  if (what === 'floors' && id && req.method === 'PATCH') {
    const [p] = await db`SELECT slug, invite_code, office FROM pens WHERE slug = ${id} AND org = ${org}`;
    if (!p) return oops('That team isn’t in this company.', 404);
    if (body?.office) {
      const office = cleanOffice(body.office);
      await db`UPDATE pens SET office = ${JSON.stringify(office)}::jsonb WHERE slug = ${id}`;
      return json({ office });
    }
    const name = typeof body?.name === 'string' ? text(body.name, 40) : null;
    let code: string | null = p.invite_code;
    if (body?.locked === true && !code) code = inviteCode();
    if (body?.locked === false) code = null;
    if (body?.new_code === true && code) code = inviteCode();
    const [u] = await db`UPDATE pens SET name = coalesce(${name || null}, name), invite_code = ${code} WHERE slug = ${id} RETURNING slug, name, invite_code`;
    return json({ floor: { slug: u.slug, name: u.name, locked: !!u.invite_code, invite: u.invite_code } });
  }

  if (what === 'floors' && id && req.method === 'DELETE') {
    const [{ n }] = await db`SELECT count(*)::int AS n FROM pens WHERE org = ${org}`;
    if (num(n) <= 1) return oops('A company needs at least one team.', 409);
    const [gone] = await db`DELETE FROM pens WHERE slug = ${id} AND org = ${org} RETURNING slug`;
    return gone ? json({ ok: true }) : oops('That team isn’t in this company.', 404);
  }

  if (what === 'people' && !id && req.method === 'GET') {
    const people = await db`
      SELECT m.id, m.name, m.pen, p.name AS floor, m.bot, m.status, m.seen_at, m.created_at, u.login, u.id AS user_id,
             EXISTS (SELECT 1 FROM org_admins oa WHERE oa.org = ${org} AND oa.user_id = m.user_id) AS is_admin,
             (SELECT count(*)::int FROM notes n WHERE n.member_id = m.id) AS notes
      FROM members m JOIN pens p ON p.slug = m.pen LEFT JOIN users u ON u.id = m.user_id
      WHERE p.org = ${org} AND m.removed_at IS NULL ORDER BY p.position, p.created_at, m.bot NULLS FIRST, m.name`;
    const floors = await db`SELECT slug, name, invite_code, position FROM pens WHERE org = ${org} ORDER BY position, created_at`;
    const admins = await db`SELECT u.id, u.login, u.name FROM org_admins oa JOIN users u ON u.id = oa.user_id WHERE oa.org = ${org} ORDER BY oa.created_at`;
    return json({
      people: people.map((r: any) => ({
        id: num(r.id), name: r.name, pen: r.pen, floor: r.floor, bot: r.bot || null, status: r.status, seen_at: iso(r.seen_at), joined_at: iso(r.created_at),
        login: r.login || null, user_id: r.user_id == null ? null : num(r.user_id), is_admin: r.is_admin === true || r.is_admin === 't', notes: num(r.notes),
      })),
      floors: floors.map((f: any) => ({ slug: f.slug, name: f.name, locked: !!f.invite_code, invite: f.invite_code })),
      admins: admins.map((u: any) => ({ user_id: num(u.id), login: u.login, name: u.name || u.login })),
    });
  }

  if (what === 'people' && id && req.method === 'DELETE') {
    const [m] = await db`UPDATE members m SET removed_at = now(), key_hash = NULL, status = 'away' FROM pens p
                         WHERE m.id = ${num(id)} AND p.slug = m.pen AND p.org = ${org} AND m.removed_at IS NULL RETURNING m.id`;
    return m ? json({ ok: true }) : oops('That person isn’t here any more.', 404);
  }

  if (what === 'admins' && !id && req.method === 'POST') {
    const [m] = await db`SELECT m.user_id FROM members m JOIN pens p ON p.slug = m.pen WHERE m.id = ${num(body?.member_id)} AND p.org = ${org}`;
    if (!m || m.user_id == null) return oops('Only people who signed in with GitHub can be admins. Ask them to sign in first.');
    await db`INSERT INTO org_admins (org, user_id) VALUES (${org}, ${num(m.user_id)}) ON CONFLICT DO NOTHING`;
    return json({ ok: true }, 201);
  }

  if (what === 'admins' && id && req.method === 'DELETE') {
    await db`DELETE FROM org_admins WHERE org = ${org} AND user_id = ${num(id)}`;
    return json({ ok: true });
  }

  if (what === 'admin-key' && req.method === 'POST') {
    const key = randomKey();
    await db`UPDATE orgs SET admin_key_hash = ${await hashAdmin(key)} WHERE slug = ${org}`;
    return json({ admin_key: key }, 201);
  }

  return oops('Not here.', 405);
}
