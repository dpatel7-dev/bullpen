// The daily standup: three short answers, once a day. A blocker becomes a stuck note on the floor,
// so the same "who can help" machinery picks it up, and clearing the blocker sorts the note.
import type { Context } from '@netlify/functions';
import { num, json, oops, text, iso, teamDay, type Sql } from './db.mts';
import { findHelper, relight } from './floor.mts';
import type { Me } from './auth.mts';

const row = (s: any) => ({
  member_id: num(s.member_id), day: String(s.day).slice(0, 10),
  yesterday: s.yesterday || '', today: s.today || '', blockers: s.blockers || '',
  stuck_note_id: s.stuck_note_id == null ? null : num(s.stuck_note_id), updated_at: iso(s.updated_at),
});

export async function standupsOn(db: Sql, slug: string, tz: string, dayParam: string | null) {
  const day = dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? dayParam : teamDay(tz);
  const rows = await db`SELECT member_id, to_char(day, 'YYYY-MM-DD') AS day, yesterday, today, blockers, stuck_note_id, updated_at
                        FROM standups WHERE pen = ${slug} AND day = ${day}::date ORDER BY updated_at`;
  // the days that have standups, for the history picker
  const days = await db`SELECT to_char(day, 'YYYY-MM-DD') AS day, count(*)::int AS n FROM standups WHERE pen = ${slug} GROUP BY day ORDER BY day DESC LIMIT 30`;
  return json({ day, standups: rows.map(row), days: days.map((d: any) => ({ day: d.day, n: num(d.n) })) });
}

export async function postStandup(db: Sql, slug: string, tz: string, me: Me, body: any, context: Context) {
  const yesterday = text(body?.yesterday, 400), today = text(body?.today, 400), blockers = text(body?.blockers, 280);
  if (!yesterday && !today && !blockers) return oops('Write at least one line.');
  const day = teamDay(tz);
  const [had] = await db`SELECT id, blockers, stuck_note_id FROM standups WHERE member_id = ${me.id} AND day = ${day}::date`;
  let stuckId: number | null = had?.stuck_note_id == null ? null : num(had.stuck_note_id);
  const changed = (had?.blockers || '') !== blockers;

  if (changed && stuckId) {
    // the blocker changed or went away: the old stuck note is sorted
    await db`UPDATE notes SET resolved_at = now(), resolved_by = ${me.id} WHERE id = ${stuckId} AND resolved_at IS NULL`;
    await relight(db, me.id);
    stuckId = null;
  }
  if (blockers && (changed || !stuckId)) {
    const [n] = await db`INSERT INTO notes (pen, member_id, kind, body, source) VALUES (${slug}, ${me.id}, 'stuck', ${blockers}, 'standup') RETURNING id`;
    stuckId = num(n.id);
    await db`UPDATE members SET status = 'stuck', status_at = now() WHERE id = ${me.id}`;
    context.waitUntil(findHelper(db, slug, stuckId, me, blockers, []));
  }
  const [s] = await db`
    INSERT INTO standups (pen, member_id, day, yesterday, today, blockers, stuck_note_id) VALUES (${slug}, ${me.id}, ${day}::date, ${yesterday}, ${today}, ${blockers}, ${stuckId})
    ON CONFLICT (member_id, day) DO UPDATE SET yesterday = EXCLUDED.yesterday, today = EXCLUDED.today, blockers = EXCLUDED.blockers,
      stuck_note_id = EXCLUDED.stuck_note_id, updated_at = now()
    RETURNING member_id, to_char(day, 'YYYY-MM-DD') AS day, yesterday, today, blockers, stuck_note_id, updated_at`;
  // what you said you'd do today goes on your desk, if the desk was blank
  if (today) await db`UPDATE members SET now_text = ${text(today, 80)}, seen_at = now() WHERE id = ${me.id} AND coalesce(now_text, '') = ''`;
  return json({ standup: row(s) }, had ? 200 : 201);
}
