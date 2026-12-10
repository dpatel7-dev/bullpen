// bullpen's API (everything except the AI writing, which lives in papers.mts).
//
// Signing in
//   GET   /api/auth/github?return=/p/x      off to GitHub (only if GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET are set)
//   GET   /api/auth/callback                back from GitHub
//   GET   /api/auth/me                      who you are, and every desk and company you have
//   POST  /api/auth/logout
// Companies
//   POST  /api/orgs                         start a company (or the pretend one) with its first floor
//   GET   /api/orgs/:org                    the company at a glance: floors, lamps, recent notes
//   PATCH /api/orgs/:org                    rename (admin)
//   POST  /api/orgs/:org/floors             add a floor (admin)
//   PATCH/DELETE /api/orgs/:org/floors/:slug   rename, lock/unlock, new invite code, delete (admin)
//   GET   /api/orgs/:org/people             everyone, on every floor (admin)
//   DELETE /api/orgs/:org/people/:id        remove a desk; its notes stay (admin)
//   POST  /api/orgs/:org/admins             make someone an admin (they must have signed in with GitHub)
//   DELETE /api/orgs/:org/admins/:user      stop being an admin
//   POST  /api/orgs/:org/admin-key          a new admin key (the old one stops working)
// Floors
//   POST  /api/pens                         start a company with one floor (older clients)
//   GET   /api/pens/:slug                   the floor: people, lamps, notes, today's paper
//   POST  /api/pens/:slug/members           pull up a chair ({ code } for a private floor)
//   PATCH /api/pens/:slug/me                your lamp and what you're working on
//   DELETE /api/pens/:slug/me               leave the floor
//   POST  /api/pens/:slug/notes             post a note (a stuck note asks the AI who can help)
//   POST  /api/pens/:slug/notes/:id/help    "I can help"
//   POST  /api/pens/:slug/notes/:id/done    "Sorted"
//   GET   /api/pens/:slug/standups?day=     the day's standups
//   POST  /api/pens/:slug/standups          your standup for today
//   GET   /api/pens/:slug/hook              the floor's hook link, for Netlify and GitHub
//   POST  /api/hooks/:slug/:key             Netlify deploys and GitHub events arrive here
// Search
//   GET   /api/search?pen=|org=&q=&kind=&person=&from=&to=
import type { Config, Context } from '@netlify/functions';
import { sql, num, json, oops, randomKey, SLUG, type Sql } from '../lib/db.mts';
import { viewerOf, floorAccess, githubOn, githubClient, sign, unsign, readCookies, cookie, type Viewer } from '../lib/auth.mts';
import { floorOf, joinFloor, postNote, noteAct, setLamp, leaveFloor } from '../lib/floor.mts';
import { createCompany, companyOf, adminRoute } from '../lib/orgs.mts';
import { standupsOn, postStandup } from '../lib/standups.mts';
import { hook } from '../lib/hooks.mts';
import { search } from '../lib/search.mts';

const back = (v: string | null) => (v && v.startsWith('/') && !v.startsWith('//') && !v.includes('\\') ? v.slice(0, 300) : '/');
const withFlag = (path: string, flag: string) => path + (path.includes('?') ? '&' : '?') + flag;
const redirect = (location: string, cookies: string[] = []) => {
  const h = new Headers({ location, 'cache-control': 'no-store' });
  for (const c of cookies) h.append('set-cookie', c);
  return new Response(null, { status: 302, headers: h });
};

async function auth(db: Sql, action: string, req: Request, url: URL, v: Viewer) {
  if (action === 'me') {
    const desks = await db`
      SELECT m.id, m.name, p.slug, p.name AS floor, p.org, o.name AS org_name
      FROM members m JOIN pens p ON p.slug = m.pen LEFT JOIN orgs o ON o.slug = p.org
      WHERE m.removed_at IS NULL AND (m.key_hash = ANY(${v.deskHashes}::text[]) OR m.user_id = ${v.user ? v.user.id : -1})
      ORDER BY o.name NULLS LAST, p.position, p.created_at LIMIT 100`;
    const admin = await db`
      SELECT o.slug, o.name FROM orgs o
      WHERE o.admin_key_hash = ANY(${v.adminHashes}::text[])
         OR EXISTS (SELECT 1 FROM org_admins a WHERE a.org = o.slug AND a.user_id = ${v.user ? v.user.id : -1})
      ORDER BY o.name LIMIT 50`;
    return json({
      github: githubOn(), user: v.user,
      desks: desks.map((d: any) => ({ member_id: num(d.id), name: d.name, slug: d.slug, floor: d.floor, org: d.org || null, org_name: d.org_name || null })),
      admin_of: admin.map((o: any) => ({ org: o.slug, name: o.name })),
    });
  }
  if (action === 'logout' && req.method === 'POST') {
    const h = new Headers({ 'cache-control': 'no-store' });
    h.append('set-cookie', cookie('bp_session', '', 0));
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: h });
  }
  if (action === 'github') {
    const to = back(url.searchParams.get('return'));
    if (!githubOn()) return redirect(withFlag(to, 'signin=off'));
    const state = randomKey(16);
    const params = new URLSearchParams({ client_id: githubClient().id, redirect_uri: `${url.origin}/api/auth/callback`, state, scope: 'read:user', allow_signup: 'true' });
    return redirect(`https://github.com/login/oauth/authorize?${params}`, [cookie('bp_oauth', await sign(`${state}|${to}`), 600)]);
  }
  if (action === 'callback') {
    const saved = await unsign(readCookies(req).bp_oauth || '');
    const [state, to] = saved ? [saved.slice(0, saved.indexOf('|')), back(saved.slice(saved.indexOf('|') + 1))] : ['', '/'];
    const clear = cookie('bp_oauth', '', 0);
    if (!saved || !state || url.searchParams.get('state') !== state) return redirect(withFlag(to, 'signin=failed'), [clear]);
    const code = url.searchParams.get('code');
    if (!code) return redirect(withFlag(to, 'signin=cancelled'), [clear]);
    try {
      const { id, secret } = githubClient();
      const tok = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify({ client_id: id, client_secret: secret, code, redirect_uri: `${url.origin}/api/auth/callback` }),
      }).then((r) => r.json()) as any;
      if (!tok?.access_token) throw new Error(tok?.error_description || 'no token');
      const gh = await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${tok.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'bullpen' } }).then((r) => r.json()) as any;
      if (!gh?.id || !gh?.login) throw new Error('no user');
      const [u] = await db`
        INSERT INTO users (github_id, login, name, avatar_url) VALUES (${Number(gh.id)}, ${String(gh.login).slice(0, 60)}, ${String(gh.name || '').slice(0, 80) || null}, ${String(gh.avatar_url || '').slice(0, 300) || null})
        ON CONFLICT (github_id) DO UPDATE SET login = EXCLUDED.login, name = EXCLUDED.name, avatar_url = EXCLUDED.avatar_url, seen_at = now()
        RETURNING id`;
      const days = 30;
      const session = await sign(`u:${num(u.id)}:${Math.floor(Date.now() / 1000) + days * 86400}`);
      return redirect(withFlag(to, 'signin=ok'), [clear, cookie('bp_session', session, days * 86400)]);
    } catch (e) {
      console.error('[bullpen] GitHub sign-in:', (e as Error).message);
      return redirect(withFlag(to, 'signin=failed'), [clear]);
    }
  }
  return oops('Not here.', 404);
}

async function floorRoute(db: Sql, slug: string, rest: string[], req: Request, url: URL, v: Viewer, context: Context) {
  const a = await floorAccess(db, slug, v);
  if (!a) return oops('There’s no floor here.', 404);
  const [what, id, act] = rest;
  const body = ['POST', 'PATCH'].includes(req.method) ? await req.json().catch(() => ({})) : null;

  if (!what && req.method === 'GET') {
    if (!a.canView) {
      const [{ n }] = await db`SELECT count(*)::int AS n FROM members WHERE pen = ${slug} AND removed_at IS NULL AND bot IS NULL`;
      // a private floor shows its name (so you know where you're going) and nothing else
      return json({ error: 'This floor is private.', locked: true, pen: { slug, name: a.pen.name }, org: a.pen.org ? { slug: a.pen.org, name: a.pen.org_name } : null, people: num(n), github: githubOn() }, 403);
    }
    if (a.me) await db`UPDATE members SET seen_at = now() WHERE id = ${a.me.id} AND seen_at < now() - interval '2 minutes'`;
    return json(await floorOf(db, a, v));
  }
  if (what === 'members' && req.method === 'POST') return joinFloor(db, a, body, v);
  if (!a.canView) return oops('This floor is private.', 403);

  if (what === 'standups' && req.method === 'GET') return standupsOn(db, slug, a.pen.tz, url.searchParams.get('day'));
  if (what === 'hook' && req.method === 'GET') {
    if (!a.me && !a.admin) return oops('Only people with a desk here can see the hook link.', 401);
    let key = a.pen.hook_key;
    if (!key) [{ hook_key: key }] = await db`UPDATE pens SET hook_key = coalesce(hook_key, ${randomKey(16)}) WHERE slug = ${slug} RETURNING hook_key`;
    return json({ url: `${url.origin}/api/hooks/${slug}/${key}`, secret: key });
  }

  const me = a.me;
  if (!me) return oops('That desk isn’t yours. Open your desk link, sign in, or pull up a chair.', 401);
  if (what === 'me' && req.method === 'PATCH') return setLamp(db, me, body);
  if (what === 'me' && req.method === 'DELETE') return leaveFloor(db, me);
  if (what === 'notes' && !id && req.method === 'POST') return postNote(db, slug, me, body, context);
  if (what === 'notes' && id && act && req.method === 'POST') return noteAct(db, slug, me, num(id), act);
  if (what === 'standups' && req.method === 'POST') return postStandup(db, slug, a.pen.tz, me, body, context);
  return oops('Not here.', 405);
}

export default async (req: Request, context: Context) => {
  const db = sql();
  if (!db) return oops('The office is closed for a moment (no database). Try again soon.', 503);
  const url = new URL(req.url);
  const parts = url.pathname.replace(/\/+$/, '').split('/').slice(2); // after /api/
  try {
    const v = await viewerOf(db, req);
    const [top, a, ...rest] = parts;
    if (top === 'auth') return await auth(db, a || '', req, url, v);
    if (top === 'search' && req.method === 'GET') return await search(db, url, v);
    if (top === 'hooks' && a && SLUG.test(a)) return await hook(db, a, rest[0] || '', req, context);
    if (top === 'orgs') {
      if (!a) return req.method === 'POST' ? await createCompany(db, await req.json().catch(() => ({})), v, context) : oops('Not here.', 405);
      if (!SLUG.test(a)) return oops('There’s no company here.', 404);
      if (!rest.length && req.method === 'GET') return await companyOf(db, a, v);
      return await adminRoute(db, a, rest, req, v);
    }
    if (top === 'pens') {
      if (!a) {
        if (req.method !== 'POST') return oops('Not here.', 405);
        const body = await req.json().catch(() => ({}));
        return await createCompany(db, { ...body, floor: 'General' }, v, context);
      }
      if (!SLUG.test(a)) return oops('There’s no floor here.', 404);
      return await floorRoute(db, a, rest, req, url, v, context);
    }
    return oops('Not here.', 404);
  } catch (e) {
    console.error('[bullpen] api:', (e as Error).message);
    return oops('The office hiccuped. Try again in a moment.', 500);
  }
};

export const config: Config = {
  path: [
    '/api/auth/:action', '/api/search', '/api/hooks/:slug/:key',
    '/api/orgs', '/api/orgs/:org', '/api/orgs/:org/floors', '/api/orgs/:org/floors/:id', '/api/orgs/:org/people', '/api/orgs/:org/people/:id',
    '/api/orgs/:org/admins', '/api/orgs/:org/admins/:id', '/api/orgs/:org/admin-key',
    '/api/pens', '/api/pens/:slug', '/api/pens/:slug/members', '/api/pens/:slug/me', '/api/pens/:slug/notes', '/api/pens/:slug/notes/:id/:act',
    '/api/pens/:slug/standups', '/api/pens/:slug/hook',
  ],
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 180 },
};
