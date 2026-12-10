// The Morning Edition, written by AI through Netlify AI Gateway and kept in Netlify Database.
//   GET  /api/pens/:slug/papers        back issues (newest first)
//   GET  /api/pens/:slug/papers/:day   one edition
//   POST /api/pens/:slug/papers        print today's (anyone at a desk). { reprint: true } stops the presses.
import type { Config, Context } from '@netlify/functions';
import { sql, num, json, oops, deskFor } from '../lib/db.mts';
import { printPaper, edition } from '../lib/press.mts';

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
      const out = await printPaper(db, slug, { reprint: body?.reprint === true });
      return out.ok ? json(out.edition, out.fresh ? 201 : 200) : oops(out.error, out.status);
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
