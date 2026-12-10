// The floor, kept in Netlify Database.
//   POST  /api/pens                          start a floor (or one with a pretend team)
//   GET   /api/pens/:slug                    the floor: people, lamps, notes, today's paper
//   POST  /api/pens/:slug/members            pull up a chair
//   PATCH /api/pens/:slug/me                 your lamp and what you're working on
//   POST  /api/pens/:slug/notes              post a note (a stuck note asks the AI who can help)
//   POST  /api/pens/:slug/notes/:id/help     "I can help"
//   POST  /api/pens/:slug/notes/:id/done     "Sorted"
//   GET   /api/pens/:slug/hook               the floor's deploy-hook address (for people at a desk)
//   POST  /api/hooks/:slug/:key              Netlify calls this when a deploy succeeds or fails
import type { Config, Context } from '@netlify/functions';
import { sql, num, json, oops, text, teamDay, validTz, cleanLook, deskFor, hashKey, randomKey, memberRow, noteRow, ints, parse, type Sql } from '../lib/db.mts';
import { suggestHelper } from '../lib/ai.mts';
import { printPaper } from '../lib/press.mts';
import { SAMPLE_MEMBERS, SAMPLE_NOTES } from '../../public/js/sample.js';

const KINDS = ['shipped', 'stuck', 'ask', 'plan', 'fyi'];
const STATUSES = ['focused', 'free', 'stuck', 'away'];
const MAX_PEOPLE = 30;

function slugFor(name: string) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'floor';
  const tail = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  return `${base}-${tail}`;
}

async function floorOf(db: Sql, slug: string, youId: number | null) {
  const [pen] = await db`SELECT slug, name, tz, pretend FROM pens WHERE slug = ${slug}`;
  if (!pen) return null;
  // a lamp nobody has touched in ten hours is shown as away, so the floor doesn't lie overnight
  const members = await db`
    SELECT id, name, look, now_text, status_at, bot,
           CASE WHEN key_hash IS NOT NULL AND seen_at < now() - interval '10 hours' THEN 'away' ELSE status END AS status
    FROM members WHERE pen = ${slug} ORDER BY id`;
  const notes = await db`
    SELECT id, member_id, kind, body, mentions, helpers, suggest, resolved_at, resolved_by, created_at FROM notes
    WHERE pen = ${slug} AND (created_at > now() - interval '3 days' OR (resolved_at IS NULL AND kind IN ('stuck', 'ask') AND created_at > now() - interval '21 days'))
    ORDER BY created_at DESC LIMIT 150`;
  const today = teamDay(pen.tz);
  const [paper] = await db`SELECT day, number FROM editions WHERE pen = ${slug} AND day = ${today}::date`;
  return {
    pen: { slug: pen.slug, name: pen.name, tz: pen.tz, pretend: pen.pretend === true || pen.pretend === 't' },
    members: members.map(memberRow), notes: notes.map(noteRow),
    today, yesterday: teamDay(pen.tz, new Date(Date.now() - 864e5)),
    paper: paper ? { day: today, number: num(paper.number) } : null,
    you: youId,
  };
}

async function addMember(db: Sql, slug: string, body: any) {
  const name = text(body?.name, 24);
  if (!name) throw new Error('Pick a name so people know whose desk it is.');
  const key = randomKey();
  const [m] = await db`
    INSERT INTO members (pen, name, look, key_hash, status) VALUES (${slug}, ${name}, ${JSON.stringify(cleanLook(body?.look))}::jsonb, ${await hashKey(key)}, 'free')
    RETURNING id, name, look, status, now_text, status_at`;
  return { member: memberRow(m), key };
}

// a real floor, filled with the pretend team from the front page and yesterday's notes
async function seedPretend(db: Sql, slug: string, youId: number) {
  const ids = new Map<string, number>();
  for (const m of SAMPLE_MEMBERS) {
    const [row] = await db`INSERT INTO members (pen, name, look, status, now_text) VALUES (${slug}, ${m.name}, ${JSON.stringify(m.look)}::jsonb, ${m.status}, ${m.now_text}) RETURNING id`;
    ids.set(m.id, num(row.id));
  }
  for (const n of SAMPLE_NOTES) {
    const mentions = n.mention ? [ids.get(n.mention)!] : [];
    const at = new Date(Date.now() - n.ago * 36e5).toISOString();
    await db`INSERT INTO notes (pen, member_id, kind, body, mentions, created_at) VALUES (${slug}, ${ids.get(n.who)!}, ${n.kind}, ${n.body}, ${mentions}::int[], ${at}::timestamptz)`;
  }
  // Sam is stuck, and the floor already worked out who to ask
  await db`UPDATE notes SET suggest = ${JSON.stringify({ member_id: ids.get('s1'), reason: 'Maya set up the build cache in March.', by: 'ai' })}::jsonb
           WHERE pen = ${slug} AND kind = 'stuck' AND member_id = ${ids.get('s2')!}`;
  // and Priya needs something from the newcomer, so "Waiting on you" isn't empty
  await db`INSERT INTO notes (pen, member_id, kind, body, mentions, created_at)
           VALUES (${slug}, ${ids.get('s3')!}, 'ask', 'Could you check the new pricing page on your phone and tell me if anything looks off?', ${[youId]}::int[], ${new Date(Date.now() - 9 * 36e5).toISOString()}::timestamptz)`;
}

async function create(db: Sql, req: Request, context: Context) {
  const body = await req.json().catch(() => null);
  const name = text(body?.name, 40);
  if (!name) return oops('Give the floor a name.');
  const slug = slugFor(name);
  const pretend = body?.pretend === true;
  await db`INSERT INTO pens (slug, name, tz, pretend) VALUES (${slug}, ${name}, ${validTz(body?.tz)}, ${pretend})`;
  try {
    const you = await addMember(db, slug, body?.you);
    if (pretend) {
      await seedPretend(db, slug, you.member.id);
      // the pretend team's paper goes to press straight away, so it's ready by the time you look
      context.waitUntil(printPaper(db, slug).then(() => {}, (e) => console.error('[bullpen] first paper:', e.message)));
    }
    return json({ slug, ...you }, 201);
  } catch (e) {
    await db`DELETE FROM pens WHERE slug = ${slug}`;
    return oops((e as Error).message);
  }
}

async function postNote(db: Sql, slug: string, me: { id: number; name: string }, req: Request, context: Context) {
  const body = await req.json().catch(() => null);
  const kind = KINDS.includes(body?.kind) ? body.kind : null;
  const words = text(body?.body, 280);
  if (!kind || !words) return oops('A note needs a kind and a few words.');
  const people = await db`SELECT id FROM members WHERE pen = ${slug}`;
  const valid = new Set(people.map((p: any) => num(p.id)));
  const mentions = ints(body?.mentions).filter((id) => valid.has(id) && id !== me.id).slice(0, 8);
  const [n] = await db`
    INSERT INTO notes (pen, member_id, kind, body, mentions) VALUES (${slug}, ${me.id}, ${kind}, ${words}, ${mentions}::int[])
    RETURNING id, member_id, kind, body, mentions, helpers, suggest, resolved_at, resolved_by, created_at`;
  let meRow = null;
  if (kind === 'stuck') {
    [meRow] = await db`UPDATE members SET status = 'stuck', status_at = now() WHERE id = ${me.id} RETURNING id, name, look, status, now_text, status_at`;
    // working out who can help takes a few seconds, so it happens after we answer
    context.waitUntil(findHelper(db, slug, num(n.id), me, words, mentions));
  }
  return json({ note: noteRow(n), me: meRow ? memberRow(meRow) : null }, 201);
}

async function findHelper(db: Sql, slug: string, noteId: number, me: { id: number; name: string }, words: string, mentions: number[]) {
  try {
    const rows = await db`
      SELECT m.id, m.name, m.status,
             coalesce((SELECT json_agg(x.body) FROM (SELECT body FROM notes WHERE member_id = m.id AND kind IN ('shipped', 'fyi', 'plan') ORDER BY created_at DESC LIMIT 8) x), '[]'::json) AS recent
      FROM members m WHERE m.pen = ${slug} AND m.id <> ${me.id}`;
    const people = rows.map((r: any) => { const recent = parse<unknown>(r.recent); return { id: num(r.id), name: String(r.name), lamp: String(r.status), notes: (Array.isArray(recent) ? recent : []).map(String) }; });
    // if they tagged someone, that's who they asked; otherwise the floor looks for someone
    const tagged = people.find((p) => mentions.includes(p.id));
    const pick = tagged ? { member_id: tagged.id, reason: '', by: 'tagged' } : await suggestHelper({ by: me.name, text: words }, people.filter((p) => p.notes.length));
    if (pick) await db`UPDATE notes SET suggest = ${JSON.stringify(pick)}::jsonb WHERE id = ${noteId}`;
  } catch (e) { console.error('[bullpen] finding a helper:', (e as Error).message); }
}

async function noteAct(db: Sql, slug: string, me: { id: number }, id: number, act: string) {
  const [n] = await db`SELECT id, member_id, kind, helpers, resolved_at FROM notes WHERE id = ${id} AND pen = ${slug}`;
  if (!n) return oops('That note is gone.', 404);
  if (act === 'help') {
    if (num(n.member_id) === me.id) return oops("That's your own note.");
    await db`UPDATE notes SET helpers = array_append(helpers, ${me.id}) WHERE id = ${id} AND NOT (${me.id} = ANY(helpers))`;
  } else if (act === 'done') {
    const allowed = num(n.member_id) === me.id || ints(n.helpers).includes(me.id);
    if (!allowed) return oops('Only the person who posted it, or someone helping, can mark it sorted.', 403);
    await db`UPDATE notes SET resolved_at = now(), resolved_by = ${me.id} WHERE id = ${id} AND resolved_at IS NULL`;
    // nothing else stuck? their lamp goes back to focused
    if (n.kind === 'stuck') {
      await db`UPDATE members SET status = CASE WHEN bot IS NOT NULL THEN 'free' ELSE 'focused' END, status_at = now()
               WHERE id = ${num(n.member_id)} AND status = 'stuck'
               AND NOT EXISTS (SELECT 1 FROM notes WHERE member_id = ${num(n.member_id)} AND kind = 'stuck' AND resolved_at IS NULL)`;
    }
  } else return oops('Not something a note can do.', 404);
  const [row] = await db`SELECT id, member_id, kind, body, mentions, helpers, suggest, resolved_at, resolved_by, created_at FROM notes WHERE id = ${id}`;
  const members = await db`SELECT id, name, look, status, now_text, status_at, bot FROM members WHERE pen = ${slug} ORDER BY id`;
  return json({ note: noteRow(row), members: members.map(memberRow) });
}

// A Netlify deploy, reported by the site's "HTTP POST request" deploy notification.
// Production deploys only: one that went live rings the bell, one that failed turns the Netlify desk's lamp red.
async function deployHook(db: Sql, slug: string, key: string, req: Request, context: Context) {
  if (req.method !== 'POST') return oops('Netlify posts here.', 405);
  const [pen] = await db`SELECT slug, hook_key FROM pens WHERE slug = ${slug}`;
  if (!pen || !pen.hook_key || pen.hook_key !== key) return oops('Not a hook.', 404);
  const d = await req.json().catch(() => null) as any;
  if (!d || typeof d !== 'object') return oops('Not a deploy.');
  const ctx = String(d.context || 'production');
  const state = String(d.state || '');
  if (ctx !== 'production' || !['ready', 'error'].includes(state)) return json({ ok: true, skipped: `${ctx} ${state}` });
  const site = text(d.name || d.site_name || 'a site', 60);
  let [bot] = await db`SELECT id, name FROM members WHERE pen = ${slug} AND bot = 'netlify'`;
  if (!bot) {
    [bot] = await db`INSERT INTO members (pen, name, look, status, now_text, bot) VALUES (${slug}, 'Netlify', ${JSON.stringify({ style: 'bot' })}::jsonb, 'free', 'watching your deploys', 'netlify') RETURNING id, name`;
  }
  const botId = num(bot.id);
  let note;
  if (state === 'ready') {
    const title = text(d.title || d.commit_message || '', 140);
    [note] = await db`INSERT INTO notes (pen, member_id, kind, body) VALUES (${slug}, ${botId}, 'shipped', ${`${site} is live${title ? ': ' + title : '.'}`}) RETURNING id`;
    await db`UPDATE notes SET resolved_at = now(), resolved_by = ${botId}
             WHERE member_id = ${botId} AND kind = 'stuck' AND resolved_at IS NULL AND body LIKE ${site + ' %'}`;
  } else {
    const why = text(d.error_message || '', 160);
    const words = `${site} failed to deploy${why ? ': ' + why : '.'}`;
    [note] = await db`INSERT INTO notes (pen, member_id, kind, body) VALUES (${slug}, ${botId}, 'stuck', ${words}) RETURNING id`;
    context.waitUntil(findHelper(db, slug, num(note.id), { id: botId, name: 'Netlify' }, words, []));
  }
  await db`UPDATE members SET now_text = ${'last deploy: ' + site}, status_at = now(),
             status = CASE WHEN EXISTS (SELECT 1 FROM notes WHERE member_id = ${botId} AND kind = 'stuck' AND resolved_at IS NULL) THEN 'stuck' ELSE 'free' END
           WHERE id = ${botId}`;
  return json({ ok: true, note: num(note.id) });
}

export default async (req: Request, context: Context) => {
  const db = sql();
  if (!db) return oops('The office is closed for a moment (no database). Try again soon.', 503);
  const { slug, id, act } = (context.params || {}) as Record<string, string>;
  const path = new URL(req.url).pathname;
  try {
    if (!slug) return req.method === 'POST' ? await create(db, req, context) : oops('Not here.', 405);
    if (path.startsWith('/api/hooks/')) return await deployHook(db, slug, String((context.params as any).key || ''), req, context);
    if (!/^[a-z0-9-]{4,60}$/.test(slug)) return oops('There’s no floor here.', 404);
    const me = await deskFor(db, slug, req);

    if (path.endsWith('/hook')) {
      if (!me) return oops('Only people with a desk here can see the hook.', 401);
      let [pen] = await db`SELECT hook_key FROM pens WHERE slug = ${slug}`;
      if (!pen) return oops('There’s no floor here.', 404);
      if (!pen.hook_key) [pen] = await db`UPDATE pens SET hook_key = coalesce(hook_key, ${randomKey(16)}) WHERE slug = ${slug} RETURNING hook_key`;
      return json({ url: `${new URL(req.url).origin}/api/hooks/${slug}/${pen.hook_key}` });
    }
    if (req.method === 'GET' && !path.endsWith('/members')) {
      if (me) await db`UPDATE members SET seen_at = now() WHERE id = ${me.id} AND seen_at < now() - interval '2 minutes'`;
      const floor = await floorOf(db, slug, me ? me.id : null);
      return floor ? json(floor) : oops('There’s no floor here.', 404);
    }
    if (path.endsWith('/members') && req.method === 'POST') {
      const [pen] = await db`SELECT slug, (SELECT count(*)::int FROM members WHERE pen = ${slug}) AS people FROM pens WHERE slug = ${slug}`;
      if (!pen) return oops('There’s no floor here.', 404);
      if (num(pen.people) >= MAX_PEOPLE) return oops('This floor is full (30 desks).', 409);
      try { return json(await addMember(db, slug, await req.json().catch(() => null)), 201); } catch (e) { return oops((e as Error).message); }
    }
    if (!me) return oops('That desk key isn’t right. Open your desk link, or pull up a new chair.', 401);
    if (path.endsWith('/me') && req.method === 'PATCH') {
      const body = await req.json().catch(() => ({}));
      const status = STATUSES.includes(body?.status) ? body.status : null;
      const nowText = typeof body?.now_text === 'string' ? text(body.now_text, 80) : null;
      const [m] = await db`
        UPDATE members SET status = coalesce(${status}, status), now_text = coalesce(${nowText}, now_text), seen_at = now(),
               status_at = CASE WHEN ${status}::text IS NOT NULL THEN now() ELSE status_at END
        WHERE id = ${me.id} RETURNING id, name, look, status, now_text, status_at`;
      return json({ me: memberRow(m) });
    }
    if (path.endsWith('/notes') && req.method === 'POST') return await postNote(db, slug, me, req, context);
    if (id && act && req.method === 'POST') return await noteAct(db, slug, me, num(id), act);
    return oops('Not here.', 405);
  } catch (e) {
    console.error('[bullpen] floor:', (e as Error).message);
    return oops('The floor hiccuped. Try again in a moment.', 500);
  }
};

export const config: Config = {
  path: ['/api/pens', '/api/pens/:slug', '/api/pens/:slug/members', '/api/pens/:slug/me', '/api/pens/:slug/notes', '/api/pens/:slug/notes/:id/:act', '/api/pens/:slug/hook', '/api/hooks/:slug/:key'],
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 150 },
};
