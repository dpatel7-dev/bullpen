// Who is asking. There are three ways in, and they work together:
//   desk keys   a random key kept in the browser for each floor you sit on (x-desk-keys header)
//   admin keys  a company's admin key, given once to whoever started it (x-admin-keys header)
//   GitHub      an optional account, kept in a signed cookie (bp_session)
// Keys are only ever stored scrambled (sha256), so the database alone can't be used to sit at a desk.
import { sha256, num, hashKey, hashAdmin, type Sql } from './db.mts';

const env = (k: string) => {
  try { return (globalThis as any).Netlify?.env?.get(k) || ''; } catch { return ''; }
};
export const githubOn = () => !!(env('GITHUB_CLIENT_ID') && env('GITHUB_CLIENT_SECRET'));
export const githubClient = () => ({ id: env('GITHUB_CLIENT_ID'), secret: env('GITHUB_CLIENT_SECRET') });
const sessionSecret = () => env('SESSION_SECRET') || env('GITHUB_CLIENT_SECRET');

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function hmacHex(secret: string, data: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function hmac(data: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(sessionSecret()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
export function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function sign(value: string) { return `${value}.${await hmac(value)}`; }
export async function unsign(token: string) {
  if (!sessionSecret()) return null;
  const i = token.lastIndexOf('.');
  if (i < 1) return null;
  const value = token.slice(0, i);
  return same(await hmac(value), token.slice(i + 1)) ? value : null;
}

export function readCookies(req: Request) {
  const out: Record<string, string> = {};
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export type User = { id: number; login: string; name: string; avatar_url: string };
export type Viewer = { user: User | null; deskHashes: string[]; adminHashes: string[] };

const keysIn = (req: Request, single: string, many: string) =>
  [...(req.headers.get(single) || '').split(','), ...(req.headers.get(many) || '').split(',')]
    .map((k) => k.trim()).filter((k) => /^[a-f0-9]{32,64}$/.test(k)).slice(0, 40);

// everything about who's asking, worked out once per request
export async function viewerOf(db: Sql, req: Request): Promise<Viewer> {
  const deskHashes = await Promise.all(keysIn(req, 'x-desk-key', 'x-desk-keys').map(hashKey));
  const adminHashes = await Promise.all(keysIn(req, 'x-admin-key', 'x-admin-keys').map(hashAdmin));
  let user: User | null = null;
  const token = readCookies(req).bp_session;
  if (token) {
    const v = await unsign(token);
    const m = v && v.match(/^u:(\d+):(\d+)$/);
    if (m && Number(m[2]) > Date.now() / 1000) {
      const [u] = await db`SELECT id, login, name, avatar_url FROM users WHERE id = ${Number(m[1])}`;
      if (u) user = { id: num(u.id), login: String(u.login), name: String(u.name || u.login), avatar_url: String(u.avatar_url || '') };
    }
  }
  return { user, deskHashes, adminHashes };
}

export async function isOrgAdmin(db: Sql, org: string | null, v: Viewer) {
  if (!org) return false;
  if (v.adminHashes.length) {
    const [o] = await db`SELECT 1 AS ok FROM orgs WHERE slug = ${org} AND admin_key_hash = ANY(${v.adminHashes}::text[])`;
    if (o) return true;
  }
  if (v.user) {
    const [a] = await db`SELECT 1 AS ok FROM org_admins WHERE org = ${org} AND user_id = ${v.user.id}`;
    if (a) return true;
  }
  return false;
}

export type Me = { id: number; name: string; status: string; user_id: number | null };

// your desk on this floor: by a key in your browser, or by your GitHub account
export async function deskOn(db: Sql, slug: string, v: Viewer): Promise<Me | null> {
  let m: any = null;
  if (v.deskHashes.length) {
    [m] = await db`SELECT id, name, status, user_id FROM members WHERE pen = ${slug} AND removed_at IS NULL AND key_hash = ANY(${v.deskHashes}::text[]) ORDER BY id LIMIT 1`;
  }
  if (m && v.user && m.user_id == null) {
    // you sat down with a desk link before signing in: the desk becomes yours
    try { await db`UPDATE members SET user_id = ${v.user.id} WHERE id = ${num(m.id)}`; m.user_id = v.user.id; } catch { /* already have a desk here */ }
  }
  if (!m && v.user) {
    [m] = await db`SELECT id, name, status, user_id FROM members WHERE pen = ${slug} AND removed_at IS NULL AND user_id = ${v.user.id} LIMIT 1`;
  }
  return m ? { id: num(m.id), name: String(m.name), status: String(m.status), user_id: m.user_id == null ? null : num(m.user_id) } : null;
}

export type FloorAccess = { pen: any; me: Me | null; admin: boolean; canView: boolean };

export async function floorAccess(db: Sql, slug: string, v: Viewer): Promise<FloorAccess | null> {
  const [pen] = await db`SELECT p.slug, p.name, p.tz, p.pretend, p.org, p.invite_code, p.hook_key, p.office, o.name AS org_name
                         FROM pens p LEFT JOIN orgs o ON o.slug = p.org WHERE p.slug = ${slug}`;
  if (!pen) return null;
  const me = await deskOn(db, slug, v);
  const admin = await isOrgAdmin(db, pen.org, v);
  return { pen, me, admin, canView: !pen.invite_code || !!me || admin };
}

// what a company looks like to this person: admins see every floor, everyone else sees open floors and their own
export async function orgAccess(db: Sql, org: string, v: Viewer) {
  const [o] = await db`SELECT slug, name, tz, pretend FROM orgs WHERE slug = ${org}`;
  if (!o) return null;
  const admin = await isOrgAdmin(db, org, v);
  const mine = await db`
    SELECT DISTINCT m.pen FROM members m JOIN pens p ON p.slug = m.pen
    WHERE p.org = ${org} AND m.removed_at IS NULL
      AND (m.key_hash = ANY(${v.deskHashes}::text[]) OR m.user_id = ${v.user ? v.user.id : -1})`;
  const minePens = new Set(mine.map((r: any) => String(r.pen)));
  return { org: o, admin, member: admin || minePens.size > 0, minePens };
}

export const sha = sha256;
