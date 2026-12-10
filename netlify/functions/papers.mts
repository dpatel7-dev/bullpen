// The writing desk: everything the AI writes, through Netlify AI Gateway, kept in Netlify Database.
//   GET  /api/pens/:slug/papers           a floor's back issues (newest first)
//   GET  /api/pens/:slug/papers/:day      one edition
//   POST /api/pens/:slug/papers           print today's (anyone at a desk). { reprint: true } stops the presses.
//   GET/POST /api/orgs/:org/papers[/:day] the same for the company paper (all open floors)
//   GET  /api/pens/:slug/reports?week=    a floor's weekly numbers, and the write-up if there is one
//   POST /api/pens/:slug/reports          write the week up ({ week, rewrite })
//   GET/POST /api/orgs/:org/reports       the same for the whole company
import type { Config, Context } from '@netlify/functions';
import { sql, num, json, oops, SLUG, type Sql } from '../lib/db.mts';
import { viewerOf, floorAccess, orgAccess } from '../lib/auth.mts';
import { printPaper, edition } from '../lib/press.mts';
import { getReport, makeReport } from '../lib/reports.mts';

async function papers(db: Sql, scope: 'pen' | 'org', slug: string, day: string | undefined, req: Request, canWrite: boolean) {
  if (req.method === 'GET' && day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return oops('That isn’t a date.', 400);
    const [row] = scope === 'pen'
      ? await db`SELECT to_char(day, 'YYYY-MM-DD') AS day, number, paper, notes, model, reprints, printed_at FROM editions WHERE pen = ${slug} AND day = ${day}::date`
      : await db`SELECT to_char(day, 'YYYY-MM-DD') AS day, number, paper, notes, model, reprints, printed_at FROM company_editions WHERE org = ${slug} AND day = ${day}::date`;
    return row ? json(edition(row)) : oops('No paper that day.', 404);
  }
  if (req.method === 'GET') {
    const rows = scope === 'pen'
      ? await db`SELECT to_char(day, 'YYYY-MM-DD') AS day, number FROM editions WHERE pen = ${slug} ORDER BY day DESC LIMIT 60`
      : await db`SELECT to_char(day, 'YYYY-MM-DD') AS day, number FROM company_editions WHERE org = ${slug} ORDER BY day DESC LIMIT 60`;
    return json({ papers: rows.map((r: any) => ({ day: String(r.day).slice(0, 10), number: num(r.number) })) });
  }
  if (req.method === 'POST' && !day) {
    if (!canWrite) return oops('Only people with a desk here can print the paper.', 401);
    const body = await req.json().catch(() => ({}));
    const out = await printPaper(db, slug, { reprint: body?.reprint === true, scope });
    return out.ok ? json(out.edition, out.fresh ? 201 : 200) : oops(out.error, out.status);
  }
  return oops('Not here.', 405);
}

export default async (req: Request, context: Context) => {
  const db = sql();
  if (!db) return oops('The presses are down for a moment (no database). Try again soon.', 503);
  const url = new URL(req.url);
  const [, , top, slug, what, day] = url.pathname.replace(/\/+$/, '').split('/');
  if (!slug || !SLUG.test(slug)) return oops('Nothing here.', 404);
  try {
    const v = await viewerOf(db, req);
    if (top === 'pens') {
      const a = await floorAccess(db, slug, v);
      if (!a) return oops('There’s no floor here.', 404);
      if (!a.canView) return oops('This floor is private.', 403);
      const canWrite = !!a.me || a.admin;
      if (what === 'papers') return await papers(db, 'pen', slug, day, req, canWrite);
      const place = { scope: 'pen' as const, ref: slug, name: a.pen.name, tz: a.pen.tz, pens: [slug] };
      if (what === 'reports' && req.method === 'GET') return await getReport(db, place, url.searchParams.get('week'));
      if (what === 'reports' && req.method === 'POST') {
        if (!canWrite) return oops('Only people with a desk here can write the report.', 401);
        return await makeReport(db, place, await req.json().catch(() => ({})));
      }
    }
    if (top === 'orgs') {
      const a = await orgAccess(db, slug, v);
      if (!a) return oops('There’s no company here.', 404);
      if (!a.member) return oops('Only people at a desk in this company can read this.', 403);
      if (what === 'papers') return await papers(db, 'org', slug, day, req, true);
      // like the company paper, the company report covers the open floors (private floors keep their news to themselves)
      const pens = (await db`SELECT slug FROM pens WHERE org = ${slug} AND invite_code IS NULL`).map((r: any) => String(r.slug));
      const place = { scope: 'org' as const, ref: slug, name: a.org.name, tz: a.org.tz, pens };
      if (what === 'reports' && req.method === 'GET') return await getReport(db, place, url.searchParams.get('week'));
      if (what === 'reports' && req.method === 'POST') return await makeReport(db, place, await req.json().catch(() => ({})));
    }
    return oops('Not here.', 405);
  } catch (e) {
    console.error('[bullpen] papers:', (e as Error).message);
    return oops('The presses jammed. Try again in a moment.', 500);
  }
};

export const config: Config = {
  path: ['/api/pens/:slug/papers', '/api/pens/:slug/papers/:day', '/api/pens/:slug/reports', '/api/orgs/:org/papers', '/api/orgs/:org/papers/:day', '/api/orgs/:org/reports'],
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 30 },
};
