// The morning run: every 20 minutes, print the paper for any floor where it's now between
// 6 and 11 in the morning, something was posted in the last day and a half, and today's
// paper isn't out yet. So the paper is on the desks before people get in.
// (Scheduled functions get 30 seconds, so each run prints a couple and the next run carries on.)
import type { Config } from '@netlify/functions';
import { sql, teamDay } from '../lib/db.mts';
import { printPaper } from '../lib/press.mts';

const hourIn = (tz: string) => {
  try { return Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(new Date())) % 24; } catch { return -1; }
};

export default async () => {
  const db = sql();
  if (!db) return;
  const started = Date.now();
  const pens = await db`
    SELECT p.slug, p.tz FROM pens p
    WHERE EXISTS (SELECT 1 FROM notes n WHERE n.pen = p.slug AND n.created_at > now() - interval '30 hours')
    ORDER BY p.created_at DESC LIMIT 400`;
  const due: string[] = [];
  for (const p of pens) {
    const h = hourIn(p.tz);
    if (h < 6 || h > 11) continue;
    const [have] = await db`SELECT 1 AS x FROM editions WHERE pen = ${p.slug} AND day = ${teamDay(p.tz)}::date`;
    if (!have) due.push(p.slug);
  }
  let printed = 0;
  for (const slug of due) {
    if (Date.now() - started > 13_000) break;
    try { const out = await printPaper(db, slug, { fast: true }); if (out.ok && out.fresh) printed++; }
    catch (e) { console.error('[bullpen] morning run,', slug, (e as Error).message); }
  }
  console.log(`[bullpen] morning run: ${due.length} due, ${printed} printed`);
};

// every 20 minutes (in UTC; each floor's own morning is worked out from its time zone above)
export const config: Config = { schedule: '*/20 * * * *' };
