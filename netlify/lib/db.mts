// The database (Netlify Database, which is Postgres), and the small helpers every function uses.
import { getDatabase } from '@netlify/database';

let db: ReturnType<typeof getDatabase> | null | undefined;
export type Sql = NonNullable<ReturnType<typeof sql>>;

export function sql() {
  if (db === undefined) {
    try { db = getDatabase(); } catch (e) { console.error('[bullpen] no database:', (e as Error).message); db = null; }
  }
  if (!db) return null;
  const client = db;
  // called as a method, so the client's own sql keeps its "this"
  return ((strings: TemplateStringsArray, ...values: unknown[]) => (client.sql as any)(strings, ...values)) as unknown as typeof client.sql;
}

export const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
export const parse = <T = unknown>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
export const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString());
export const ints = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number).filter(Number.isFinite) : []);

export async function sha256(text: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export function randomKey(bytes = 24) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
export const oops = (message: string, status = 400) => json({ error: message }, status);

// text from a browser: no control characters, trimmed, cut to length
export function text(v: unknown, max: number) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

// the day and time where the team is
export function teamDay(tz: string, at = new Date()) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at); }
  catch { return at.toISOString().slice(0, 10); }
}
export function teamWhen(tz: string, at: Date, now = new Date()) {
  const d = teamDay(tz, at), today = teamDay(tz, now), yest = teamDay(tz, new Date(now.getTime() - 864e5));
  let t = '';
  try { t = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(at); } catch { t = at.toISOString().slice(11, 16); }
  return (d === today ? 'today ' : d === yest ? 'yesterday ' : d + ' ') + t;
}
export function validTz(tz: unknown) {
  if (typeof tz !== 'string' || tz.length > 64) return 'UTC';
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return 'UTC'; }
}

// a desk's look: only the numbers and names the pixel people know
const STYLES = ['short', 'long', 'bun', 'curly', 'cap', 'buzz'];
const ITEMS = ['plant', 'duck', 'mug', 'cactus', 'tree', 'books', 'none'];
export function cleanLook(v: any) {
  const n = (x: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(x) || 0)));
  return {
    skin: n(v?.skin, 5), hair: n(v?.hair, 7), shirt: n(v?.shirt, 8),
    style: STYLES.includes(v?.style) ? v.style : 'short',
    item: ITEMS.includes(v?.item) ? v.item : 'none',
  };
}

// how a floor's pixel office looks; anything unknown falls back to the standard office
export const OFFICE = {
  wall: ['cream', 'white', 'sage', 'sky', 'blush', 'slate'],
  floor: ['wood', 'dark', 'tile', 'carpet', 'concrete'],
  rug: ['blue', 'green', 'red', 'gray', 'none'],
  view: ['city', 'hills', 'sea', 'forest', 'blinds'],
  decor: ['clock', 'calendar', 'board', 'plant', 'cat', 'lights'],
};
export function cleanOffice(v: any) {
  const o = v && typeof v === 'object' ? v : {};
  const pick = (k: keyof typeof OFFICE, d: string) => (OFFICE[k].includes(o[k]) ? o[k] : d);
  const decor: Record<string, boolean> = {};
  for (const k of OFFICE.decor) decor[k] = !(o.decor && o.decor[k] === false);
  const sign = String(o.sign || '').toUpperCase().replace(/[^A-Z0-9 .!:-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 18);
  return { wall: pick('wall', 'cream'), floor: pick('floor', 'wood'), rug: pick('rug', 'blue'), view: pick('view', 'city'), decor, sign, show: o.show !== false };
}

export const hashKey = (key: string) => sha256('desk:' + key);
export const hashAdmin = (key: string) => sha256('admin:' + key);
export const SLUG = /^[a-z0-9-]{4,60}$/;

export function slugFor(name: string) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'floor';
  const tail = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  return `${base}-${tail}`;
}
// short, readable invite codes (no 0/o, 1/l)
export function inviteCode() {
  return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
}

// Monday of the week a day falls in (days as YYYY-MM-DD)
export function weekOf(day: string) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
export function addDays(day: string, n: number) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const memberRow = (m: any) => ({
  id: num(m.id), name: m.name, look: parse(m.look) || {}, status: m.status, now_text: m.now_text || '', status_at: iso(m.status_at), bot: m.bot || null,
  login: m.login || null,
});
export const noteRow = (n: any) => ({
  id: num(n.id), member_id: num(n.member_id), kind: n.kind, body: n.body, mentions: ints(n.mentions), helpers: ints(n.helpers),
  suggest: n.suggest ? parse(n.suggest) : null, resolved_at: iso(n.resolved_at), resolved_by: n.resolved_by == null ? null : num(n.resolved_by), created_at: iso(n.created_at),
  source: n.source || null, link: n.link || null,
});
