// The weekly report: numbers worked out from the database, and a short write-up from the AI.
// The numbers are always fresh; the write-up is kept per week, and can be rewritten a few times.
import { num, iso, json, oops, teamDay, weekOf, addDays, type Sql } from './db.mts';
import { writeReport, type ReportFacts } from './ai.mts';

export const MAX_REWRITES = 3;

type Place = { scope: 'pen' | 'org'; ref: string; name: string; tz: string; pens: string[] };

const isoDay = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : null);

export async function weekStats(db: Sql, p: Place, week: string) {
  const end = addDays(week, 7);
  const floorName = new Map((await db`SELECT slug, name FROM pens WHERE slug = ANY(${p.pens}::text[])`).map((r: any) => [String(r.slug), String(r.name)]));
  const rows = await db`
    SELECT n.id, n.pen, n.kind, n.body, n.created_at, n.resolved_at, n.member_id, n.helpers, m.name, m.bot
    FROM notes n JOIN members m ON m.id = n.member_id
    WHERE n.pen = ANY(${p.pens}::text[])
      AND n.created_at >= (${week}::date)::timestamp AT TIME ZONE ${p.tz}
      AND n.created_at < (${end}::date)::timestamp AT TIME ZONE ${p.tz}
    ORDER BY n.created_at`;
  const [prev] = await db`
    SELECT count(*)::int AS n FROM notes WHERE pen = ANY(${p.pens}::text[]) AND kind = 'shipped'
      AND created_at >= (${addDays(week, -7)}::date)::timestamp AT TIME ZONE ${p.tz} AND created_at < (${week}::date)::timestamp AT TIME ZONE ${p.tz}`;
  const open = await db`
    SELECT n.id, n.pen, n.kind, n.body, n.created_at, m.name FROM notes n JOIN members m ON m.id = n.member_id
    WHERE n.pen = ANY(${p.pens}::text[]) AND n.kind IN ('stuck', 'ask') AND n.resolved_at IS NULL AND n.created_at > now() - interval '21 days'
    ORDER BY n.created_at`;
  const humans = await db`SELECT m.id, m.name, m.pen FROM members m WHERE m.pen = ANY(${p.pens}::text[]) AND m.removed_at IS NULL AND m.bot IS NULL`;
  const [ups] = await db`SELECT count(*)::int AS n FROM standups WHERE pen = ANY(${p.pens}::text[]) AND day >= ${week}::date AND day < ${end}::date`;
  const plans = await db`
    SELECT m.name, s.today AS text, s.pen FROM standups s JOIN members m ON m.id = s.member_id
    WHERE s.pen = ANY(${p.pens}::text[]) AND s.day >= ${week}::date AND s.day < ${end}::date AND s.today <> '' ORDER BY s.day DESC, s.updated_at DESC LIMIT 12`;

  const multi = p.scope === 'org';
  const days = Array.from({ length: 7 }, (_, i) => ({ day: addDays(week, i), shipped: 0, stuck: 0, notes: 0 }));
  const people = new Map<number, { name: string; floor: string; shipped: number; notes: number; helped: number }>();
  for (const h of humans) people.set(num(h.id), { name: String(h.name), floor: floorName.get(h.pen) || '', shipped: 0, notes: 0, helped: 0 });
  const sortHours: number[] = [];
  let stuck = 0, sorted = 0, asks = 0, helped = 0;
  for (const n of rows) {
    const d = days.find((x) => x.day === teamDay(p.tz, new Date(n.created_at)));
    if (d) { d.notes++; if (n.kind === 'shipped') d.shipped++; if (n.kind === 'stuck') d.stuck++; }
    const who = people.get(num(n.member_id));
    if (who) { who.notes++; if (n.kind === 'shipped') who.shipped++; }
    if (n.kind === 'stuck') { stuck++; if (n.resolved_at) { sorted++; sortHours.push((+new Date(n.resolved_at) - +new Date(n.created_at)) / 36e5); } }
    if (n.kind === 'ask') asks++;
    const hs: number[] = Array.isArray(n.helpers) ? n.helpers.map(Number) : [];
    if (hs.length) helped++;
    for (const h of hs) { const x = people.get(h); if (x) x.helped++; }
  }
  sortHours.sort((a, b) => a - b);
  const median = sortHours.length ? sortHours[Math.floor(sortHours.length / 2)] : null;
  const today = teamDay(p.tz);
  const workdays = days.filter((d) => d.day <= today && ![0, 6].includes(new Date(d.day + 'T12:00:00Z').getUTCDay())).length;
  const shippedList = rows.filter((n: any) => n.kind === 'shipped');
  return {
    week, end: addDays(week, 6), current: week === weekOf(today),
    days,
    totals: { shipped: shippedList.length, stuck, sorted, asks, helped, notes: rows.length, standups: num(ups?.n), standups_possible: humans.length * workdays, people: humans.length },
    last_week_shipped: num(prev?.n),
    median_hours_to_sort: median == null ? null : Math.round(median * 10) / 10,
    people: [...people.values()].filter((x) => x.notes || x.helped).sort((a, b) => b.shipped - a.shipped || b.notes - a.notes),
    shipped: shippedList.slice(-40).reverse().map((n: any) => ({ id: num(n.id), who: String(n.name), floor: multi ? floorName.get(n.pen) : undefined, body: n.body, at: iso(n.created_at) })),
    open: open.map((n: any) => ({ id: num(n.id), kind: n.kind, who: String(n.name), floor: multi ? floorName.get(n.pen) : undefined, body: n.body, at: iso(n.created_at), age_days: Math.floor((Date.now() - +new Date(n.created_at)) / 864e5) })),
    plans: plans.map((r: any) => `${r.name}${multi ? ` (${floorName.get(r.pen)})` : ''}: ${r.text}`),
    notes: rows.map((n: any) => ({ id: num(n.id), by: String(n.name), floor: multi ? floorName.get(n.pen) : undefined, kind: n.kind, text: n.body, open: n.resolved_at == null })),
  };
}

const reportRow = (r: any) => r && ({ week: String(r.week).slice(0, 10), report: typeof r.report === 'string' ? JSON.parse(r.report) : r.report, model: r.model, rewrites: num(r.rewrites), created_at: iso(r.created_at) });

export async function getReport(db: Sql, p: Place, weekParam: string | null) {
  const current = weekOf(teamDay(p.tz));
  const week = isoDay(weekParam) ? weekOf(weekParam!) : current;
  const stats = await weekStats(db, p, week);
  const [r] = await db`SELECT to_char(week, 'YYYY-MM-DD') AS week, report, model, rewrites, created_at FROM reports WHERE scope = ${p.scope} AND ref = ${p.ref} AND week = ${week}::date`;
  const weeks = await db`SELECT to_char(week, 'YYYY-MM-DD') AS week FROM reports WHERE scope = ${p.scope} AND ref = ${p.ref} ORDER BY week DESC LIMIT 26`;
  const { notes, ...rest } = stats;
  return json({ week, current_week: current, weeks: weeks.map((w: any) => w.week), stats: rest, report: reportRow(r) || null });
}

export async function makeReport(db: Sql, p: Place, body: any) {
  const current = weekOf(teamDay(p.tz));
  const week = isoDay(body?.week) ? weekOf(body.week) : current;
  if (week > current) return oops('That week hasn’t happened yet.');
  const [had] = await db`SELECT to_char(week, 'YYYY-MM-DD') AS week, report, model, rewrites, created_at FROM reports WHERE scope = ${p.scope} AND ref = ${p.ref} AND week = ${week}::date`;
  const rewrite = body?.rewrite === true;
  if (had && !rewrite) return json({ report: reportRow(had) });
  if (had && num(had.rewrites) >= MAX_REWRITES) return oops('This week’s report has been rewritten three times already.', 429);
  const stats = await weekStats(db, p, week);
  const facts: ReportFacts = {
    team: p.scope === 'org' ? `${p.name} (every open floor)` : p.name,
    week: `${week} to ${stats.end}${stats.current ? ' (the week so far)' : ''}`,
    totals: stats.totals, last_week_shipped: stats.last_week_shipped,
    notes: [
      ...stats.notes.map((n) => ({ ...n, age_days: 0 })),
      // open things from before this week still count as "needs a look"
      ...stats.open.filter((o) => !stats.notes.some((n) => n.id === o.id)).map((o) => ({ id: o.id, by: o.who, floor: o.floor, kind: o.kind, text: o.body, open: true, age_days: o.age_days })),
    ].map((n) => ({ ...n, age_days: stats.open.find((o) => o.id === n.id)?.age_days ?? 0 })),
    plans: stats.plans,
  };
  const { report, model } = await writeReport(facts);
  const [r] = await db`
    INSERT INTO reports (scope, ref, week, report, stats, model) VALUES (${p.scope}, ${p.ref}, ${week}::date, ${JSON.stringify(report)}::jsonb, ${JSON.stringify(stats.totals)}::jsonb, ${model})
    ON CONFLICT (scope, ref, week) DO UPDATE SET report = EXCLUDED.report, stats = EXCLUDED.stats, model = EXCLUDED.model, rewrites = reports.rewrites + 1, created_at = now()
    RETURNING to_char(week, 'YYYY-MM-DD') AS week, report, model, rewrites, created_at`;
  return json({ report: reportRow(r) }, had ? 200 : 201);
}
