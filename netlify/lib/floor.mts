// A floor: the people at their desks, their lamps, and the notes they post.
import type { Context } from '@netlify/functions';
import { num, json, oops, text, teamDay, cleanLook, cleanOffice, hashKey, randomKey, memberRow, noteRow, ints, parse, type Sql } from './db.mts';
import { suggestHelper } from './ai.mts';
import { isOrgAdmin, type FloorAccess, type Viewer, type Me } from './auth.mts';

export const KINDS = ['shipped', 'stuck', 'ask', 'plan', 'fyi'];
export const STATUSES = ['focused', 'free', 'stuck', 'away'];
export const MAX_PEOPLE = 60;

// a lamp nobody has touched in ten hours is shown as away, so the floor doesn't lie overnight
export const membersOf = (db: Sql, slug: string) => db`
  SELECT m.id, m.name, m.look, m.now_text, m.status_at, m.bot, u.login,
         CASE WHEN m.bot IS NULL AND m.seen_at < now() - interval '10 hours' AND (m.key_hash IS NOT NULL OR m.user_id IS NOT NULL) THEN 'away' ELSE m.status END AS status
  FROM members m LEFT JOIN users u ON u.id = m.user_id
  WHERE m.pen = ${slug} AND m.removed_at IS NULL ORDER BY m.id`;

export const noteById = async (db: Sql, id: number) =>
  (await db`SELECT id, member_id, kind, body, mentions, helpers, suggest, resolved_at, resolved_by, created_at, source, link FROM notes WHERE id = ${id}`)[0];

// the other floors of the company this person can open
export async function floorsFor(db: Sql, org: string | null, v: Viewer, admin: boolean) {
  if (!org) return [];
  const rows = await db`
    SELECT p.slug, p.name, p.invite_code IS NOT NULL AS locked,
           EXISTS (SELECT 1 FROM members m WHERE m.pen = p.slug AND m.removed_at IS NULL
                   AND (m.key_hash = ANY(${v.deskHashes}::text[]) OR m.user_id = ${v.user ? v.user.id : -1})) AS mine,
           (SELECT count(*)::int FROM members m WHERE m.pen = p.slug AND m.removed_at IS NULL AND m.bot IS NULL) AS people,
           (SELECT count(*)::int FROM members m WHERE m.pen = p.slug AND m.removed_at IS NULL AND m.status = 'stuck') AS stuck
    FROM pens p WHERE p.org = ${org} ORDER BY p.position, p.created_at`;
  return rows
    .map((r: any) => ({ slug: r.slug, name: r.name, locked: r.locked === true || r.locked === 't', mine: r.mine === true || r.mine === 't', people: num(r.people), stuck: num(r.stuck) }))
    .filter((f: any) => admin || !f.locked || f.mine);
}

export async function floorOf(db: Sql, a: FloorAccess, v: Viewer) {
  const { pen, me, admin } = a;
  const slug = pen.slug;
  const members = await membersOf(db, slug);
  const notes = await db`
    SELECT id, member_id, kind, body, mentions, helpers, suggest, resolved_at, resolved_by, created_at, source, link FROM notes
    WHERE pen = ${slug} AND (created_at > now() - interval '3 days' OR (resolved_at IS NULL AND kind IN ('stuck', 'ask') AND created_at > now() - interval '21 days'))
    ORDER BY created_at DESC LIMIT 150`;
  const today = teamDay(pen.tz);
  const [paper] = await db`SELECT number FROM editions WHERE pen = ${slug} AND day = ${today}::date`;
  const [ups] = await db`SELECT count(*)::int AS n FROM standups WHERE pen = ${slug} AND day = ${today}::date`;
  return {
    pen: {
      slug, name: pen.name, tz: pen.tz, pretend: pen.pretend === true || pen.pretend === 't',
      locked: !!pen.invite_code,
      office: cleanOffice(parse(pen.office)),
      // the invite code is only for people already inside
      invite: (me || admin) && pen.invite_code ? pen.invite_code : null,
    },
    org: pen.org ? { slug: pen.org, name: pen.org_name } : null,
    floors: await floorsFor(db, pen.org, v, admin),
    members: members.map(memberRow), notes: notes.map(noteRow),
    today, yesterday: teamDay(pen.tz, new Date(Date.now() - 864e5)),
    paper: paper ? { day: today, number: num(paper.number) } : null,
    standups_today: num(ups?.n),
    you: me ? me.id : null,
    admin,
  };
}

export async function addMember(db: Sql, slug: string, body: any, v: Viewer) {
  const name = text(body?.name, 24) || (v.user ? text(v.user.name || v.user.login, 24) : '');
  if (!name) throw new Error('Type your name so people know who you are.');
  const key = randomKey();
  const look = JSON.stringify(cleanLook(body?.look));
  if (v.user) {
    // already have a desk here on your account: it gets a fresh key for this browser
    const [had] = await db`UPDATE members SET key_hash = ${await hashKey(key)}, seen_at = now() WHERE pen = ${slug} AND user_id = ${v.user.id} AND removed_at IS NULL
                           RETURNING id, name, look, status, now_text, status_at, bot`;
    if (had) return { member: memberRow({ ...had, login: v.user.login }), key, existing: true };
  }
  const [m] = await db`
    INSERT INTO members (pen, name, look, key_hash, status, user_id) VALUES (${slug}, ${name}, ${look}::jsonb, ${await hashKey(key)}, 'free', ${v.user ? v.user.id : null})
    RETURNING id, name, look, status, now_text, status_at, bot`;
  return { member: memberRow({ ...m, login: v.user ? v.user.login : null }), key, existing: false };
}

export async function joinFloor(db: Sql, a: FloorAccess, body: any, v: Viewer) {
  const slug = a.pen.slug;
  if (a.pen.invite_code && !a.admin && String(body?.code || '').trim().toLowerCase() !== a.pen.invite_code) {
    return oops('This team is private. You need the invite link from someone on it.', 403);
  }
  const [{ people }] = await db`SELECT count(*)::int AS people FROM members WHERE pen = ${slug} AND removed_at IS NULL AND bot IS NULL`;
  if (num(people) >= MAX_PEOPLE) return oops(`This team is full (${MAX_PEOPLE} people).`, 409);
  try { return json(await addMember(db, slug, body, v), 201); } catch (e) { return oops((e as Error).message); }
}

export async function postNote(db: Sql, slug: string, me: Me, body: any, context: Context, extra: { source?: string; link?: string } = {}) {
  const kind = KINDS.includes(body?.kind) ? body.kind : null;
  const words = text(body?.body, 280);
  if (!kind || !words) return oops('A note needs a kind and a few words.');
  const people = await db`SELECT id FROM members WHERE pen = ${slug} AND removed_at IS NULL`;
  const valid = new Set(people.map((p: any) => num(p.id)));
  const mentions = ints(body?.mentions).filter((id) => valid.has(id) && id !== me.id).slice(0, 8);
  const [n] = await db`
    INSERT INTO notes (pen, member_id, kind, body, mentions, source, link) VALUES (${slug}, ${me.id}, ${kind}, ${words}, ${mentions}::int[], ${extra.source || null}, ${extra.link || null})
    RETURNING id, member_id, kind, body, mentions, helpers, suggest, resolved_at, resolved_by, created_at, source, link`;
  let meRow = null;
  if (kind === 'stuck') {
    [meRow] = await db`UPDATE members SET status = 'stuck', status_at = now() WHERE id = ${me.id} RETURNING id, name, look, status, now_text, status_at, bot`;
    // working out who can help takes a few seconds, so it happens after we answer
    context.waitUntil(findHelper(db, slug, num(n.id), me, words, mentions));
  }
  return json({ note: noteRow(n), me: meRow ? memberRow(meRow) : null }, 201);
}

export async function findHelper(db: Sql, slug: string, noteId: number, me: { id: number; name: string }, words: string, mentions: number[]) {
  try {
    const rows = await db`
      SELECT m.id, m.name, m.status,
             coalesce((SELECT json_agg(x.body) FROM (SELECT body FROM notes WHERE member_id = m.id AND kind IN ('shipped', 'fyi', 'plan') ORDER BY created_at DESC LIMIT 8) x), '[]'::json) AS recent
      FROM members m WHERE m.pen = ${slug} AND m.id <> ${me.id} AND m.bot IS NULL AND m.removed_at IS NULL`;
    const people = rows.map((r: any) => { const recent = parse<unknown>(r.recent); return { id: num(r.id), name: String(r.name), lamp: String(r.status), notes: (Array.isArray(recent) ? recent : []).map(String) }; });
    // if they tagged someone, that's who they asked; otherwise the floor looks for someone
    const tagged = people.find((p) => mentions.includes(p.id));
    const pick = tagged ? { member_id: tagged.id, reason: '', by: 'tagged' } : await suggestHelper({ by: me.name, text: words }, people.filter((p) => p.notes.length));
    if (pick) await db`UPDATE notes SET suggest = ${JSON.stringify(pick)}::jsonb WHERE id = ${noteId}`;
  } catch (e) { console.error('[bullpen] finding a helper:', (e as Error).message); }
}

// a stuck note got sorted: if that was the last one, the lamp comes back on
export async function relight(db: Sql, memberId: number) {
  await db`UPDATE members SET status = CASE WHEN bot IS NOT NULL THEN 'free' ELSE 'focused' END, status_at = now()
           WHERE id = ${memberId} AND status = 'stuck'
           AND NOT EXISTS (SELECT 1 FROM notes WHERE member_id = ${memberId} AND kind = 'stuck' AND resolved_at IS NULL)`;
}

export async function noteAct(db: Sql, slug: string, me: Me, id: number, act: string) {
  const [n] = await db`SELECT id, member_id, kind, helpers, resolved_at FROM notes WHERE id = ${id} AND pen = ${slug}`;
  if (!n) return oops('That note is gone.', 404);
  if (act === 'help') {
    if (num(n.member_id) === me.id) return oops("That's your own note.");
    await db`UPDATE notes SET helpers = array_append(helpers, ${me.id}) WHERE id = ${id} AND NOT (${me.id} = ANY(helpers))`;
  } else if (act === 'done') {
    const [author] = await db`SELECT bot FROM members WHERE id = ${num(n.member_id)}`;
    // anyone can sort a note a bot posted (a failed deploy or CI run); people's own notes, only them or a helper
    const allowed = num(n.member_id) === me.id || ints(n.helpers).includes(me.id) || !!author?.bot;
    if (!allowed) return oops('Only the person who posted it, or someone helping, can mark it sorted.', 403);
    await db`UPDATE notes SET resolved_at = now(), resolved_by = ${me.id} WHERE id = ${id} AND resolved_at IS NULL`;
    if (n.kind === 'stuck') await relight(db, num(n.member_id));
  } else return oops('Not something a note can do.', 404);
  const row = await noteById(db, id);
  const members = await membersOf(db, slug);
  return json({ note: noteRow(row), members: members.map(memberRow) });
}

export async function setLamp(db: Sql, me: Me, body: any) {
  const status = STATUSES.includes(body?.status) ? body.status : null;
  const nowText = typeof body?.now_text === 'string' ? text(body.now_text, 80) : null;
  const [m] = await db`
    UPDATE members SET status = coalesce(${status}, status), now_text = coalesce(${nowText}, now_text), seen_at = now(),
           status_at = CASE WHEN ${status}::text IS NOT NULL THEN now() ELSE status_at END
    WHERE id = ${me.id} RETURNING id, name, look, status, now_text, status_at, bot`;
  return json({ me: memberRow(m) });
}

export async function leaveFloor(db: Sql, me: Me) {
  await db`UPDATE members SET key_hash = NULL, removed_at = now(), status = 'away' WHERE id = ${me.id}`;
  return json({ ok: true });
}

export const canAdmin = isOrgAdmin;
