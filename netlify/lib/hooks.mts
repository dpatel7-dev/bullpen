// The floor's hook link. One address takes two kinds of messages:
//   Netlify deploy notifications ("HTTP Post Request"): a live production deploy is shipped,
//     a failed one turns the Netlify desk's lamp red until the next good deploy.
//   GitHub webhooks (spotted by the X-GitHub-Event header):
//     pull_request merged -> shipped, posted by the author if they signed in with GitHub, else the GitHub desk
//     release published  -> shipped
//     issues opened or labelled "help wanted", "blocked" or "bullpen" -> an ask
//     workflow_run on the default branch: failed -> stuck (GitHub desk), passed again -> sorted
//   If the GitHub webhook has a secret, it must be the hook key, and the signature is checked.
import type { Context } from '@netlify/functions';
import { num, json, oops, text, type Sql } from './db.mts';
import { hmacHex, same } from './auth.mts';
import { findHelper } from './floor.mts';

const BOTS = { netlify: { name: 'Netlify', doing: 'watching your deploys' }, github: { name: 'GitHub', doing: 'watching your repos' } } as const;
type Bot = keyof typeof BOTS;

async function botDesk(db: Sql, slug: string, bot: Bot) {
  let [row] = await db`SELECT id FROM members WHERE pen = ${slug} AND bot = ${bot}`;
  if (!row) {
    [row] = await db`INSERT INTO members (pen, name, look, status, now_text, bot) VALUES (${slug}, ${BOTS[bot].name}, ${JSON.stringify({ style: 'bot' })}::jsonb, 'free', ${BOTS[bot].doing}, ${bot})
                     ON CONFLICT DO NOTHING RETURNING id`;
    if (!row) [row] = await db`SELECT id FROM members WHERE pen = ${slug} AND bot = ${bot}`;
  }
  // a bot desk an admin removed comes back when its first message arrives again
  await db`UPDATE members SET removed_at = NULL WHERE id = ${num(row.id)} AND removed_at IS NOT NULL`;
  return num(row.id);
}

async function botLamp(db: Sql, botId: number, doing: string) {
  await db`UPDATE members SET now_text = ${text(doing, 80)}, status_at = now(),
             status = CASE WHEN EXISTS (SELECT 1 FROM notes WHERE member_id = ${botId} AND kind = 'stuck' AND resolved_at IS NULL) THEN 'stuck' ELSE 'free' END
           WHERE id = ${botId}`;
}

async function note(db: Sql, slug: string, memberId: number, kind: string, body: string, source: string, link: string | null) {
  const [n] = await db`INSERT INTO notes (pen, member_id, kind, body, source, link) VALUES (${slug}, ${memberId}, ${kind}, ${text(body, 280)}, ${source}, ${link}) RETURNING id`;
  return num(n.id);
}

// open stuck notes from a bot that start the same way get sorted when things work again
async function sortBot(db: Sql, botId: number, prefix: string) {
  await db`UPDATE notes SET resolved_at = now(), resolved_by = ${botId}
           WHERE member_id = ${botId} AND kind = 'stuck' AND resolved_at IS NULL AND left(body, ${prefix.length}) = ${prefix}`;
}

export async function hook(db: Sql, slug: string, key: string, req: Request, context: Context) {
  if (req.method !== 'POST') return oops('Netlify and GitHub post here.', 405);
  const [pen] = await db`SELECT slug, hook_key FROM pens WHERE slug = ${slug}`;
  if (!pen || !pen.hook_key || !same(String(pen.hook_key), key)) return oops('Not a hook.', 404);
  const raw = await req.text();
  const event = req.headers.get('x-github-event');
  if (event) {
    const sig = req.headers.get('x-hub-signature-256');
    if (sig && !same(sig, 'sha256=' + await hmacHex(String(pen.hook_key), raw))) return oops('That signature doesn’t match. The webhook secret should be the hook key.', 401);
  }
  let d: any;
  try { d = JSON.parse(raw); } catch { return oops('Not JSON.'); }
  if (!d || typeof d !== 'object') return oops('Not JSON.');
  return event ? github(db, slug, event, d, context) : netlify(db, slug, d, context);
}

async function netlify(db: Sql, slug: string, d: any, context: Context) {
  const ctx = String(d.context || 'production');
  const state = String(d.state || '');
  if (ctx !== 'production' || !['ready', 'error'].includes(state)) return json({ ok: true, skipped: `${ctx} ${state}` });
  const site = text(d.name || d.site_name || 'a site', 60);
  const botId = await botDesk(db, slug, 'netlify');
  const link = typeof d.admin_url === 'string' && d.id ? `${d.admin_url}/deploys/${d.id}` : null;
  let id;
  if (state === 'ready') {
    const title = text(d.title || d.commit_message || '', 140).split(/\n/)[0];
    id = await note(db, slug, botId, 'shipped', `${site} is live${title ? ': ' + title : '.'}`, 'netlify', link);
    await sortBot(db, botId, `${site} failed to deploy`);
  } else {
    const why = text(d.error_message || '', 160);
    const words = `${site} failed to deploy${why ? ': ' + why : '.'}`;
    id = await note(db, slug, botId, 'stuck', words, 'netlify', link);
    context.waitUntil(findHelper(db, slug, id, { id: botId, name: 'Netlify' }, words, []));
  }
  await botLamp(db, botId, 'last deploy: ' + site);
  return json({ ok: true, note: id });
}

const firstLine = (s: unknown) => text(String(s || '').split(/\r?\n/)[0], 140);
const HELP_LABELS = /^(help wanted|blocked|bullpen|needs help)$/i;

async function personFor(db: Sql, slug: string, login: unknown) {
  if (typeof login !== 'string' || !login) return null;
  const [m] = await db`SELECT m.id, m.name FROM members m JOIN users u ON u.id = m.user_id
                       WHERE m.pen = ${slug} AND m.removed_at IS NULL AND lower(u.login) = lower(${login}) LIMIT 1`;
  return m ? { id: num(m.id), name: String(m.name) } : null;
}

async function github(db: Sql, slug: string, event: string, d: any, context: Context) {
  const repo = text(d.repository?.name || d.repository?.full_name || 'a repo', 60);
  const skip = (why: string) => json({ ok: true, skipped: why });
  if (event === 'ping') return json({ ok: true, hello: 'bullpen is listening' });

  if (event === 'pull_request') {
    const pr = d.pull_request;
    if (d.action !== 'closed' || !pr?.merged) return skip(`pull_request ${d.action}`);
    const who = await personFor(db, slug, pr.user?.login);
    const botId = await botDesk(db, slug, 'github');
    const body = `Merged ${repo}#${num(pr.number)}: ${firstLine(pr.title)}${who ? '' : ` (${text(pr.user?.login || 'someone', 40)})`}`;
    const id = await note(db, slug, who ? who.id : botId, 'shipped', body, 'github', typeof pr.html_url === 'string' ? pr.html_url : null);
    await botLamp(db, botId, `last merge: ${repo}#${num(pr.number)}`);
    return json({ ok: true, note: id, by: who ? who.name : 'GitHub' });
  }

  if (event === 'release') {
    const r = d.release;
    if (d.action !== 'published' || !r) return skip(`release ${d.action}`);
    const who = await personFor(db, slug, r.author?.login);
    const botId = await botDesk(db, slug, 'github');
    const name = firstLine(r.name || '');
    const id = await note(db, slug, who ? who.id : botId, 'shipped', `Released ${repo} ${text(r.tag_name || '', 40)}${name && name !== r.tag_name ? ': ' + name : ''}`, 'github', typeof r.html_url === 'string' ? r.html_url : null);
    await botLamp(db, botId, `last release: ${repo} ${text(r.tag_name || '', 30)}`);
    return json({ ok: true, note: id });
  }

  if (event === 'issues') {
    const is = d.issue;
    if (!is) return skip('issues');
    const labels: string[] = (Array.isArray(is.labels) ? is.labels : []).map((l: any) => String(l?.name || ''));
    const wanted = labels.some((l) => HELP_LABELS.test(l));
    const fresh = d.action === 'opened' && wanted;
    const tagged = d.action === 'labeled' && HELP_LABELS.test(String(d.label?.name || ''));
    if (!fresh && !tagged) return skip(`issues ${d.action}`);
    const link = typeof is.html_url === 'string' ? is.html_url : null;
    if (link) {
      const [had] = await db`SELECT id FROM notes WHERE pen = ${slug} AND link = ${link} AND kind = 'ask'`;
      if (had) return skip('already on the floor');
    }
    const who = await personFor(db, slug, is.user?.login);
    const botId = await botDesk(db, slug, 'github');
    const id = await note(db, slug, who ? who.id : botId, 'ask', `Needs a hand: ${repo}#${num(is.number)} ${firstLine(is.title)}`, 'github', link);
    return json({ ok: true, note: id });
  }

  if (event === 'workflow_run') {
    const run = d.workflow_run;
    if (d.action !== 'completed' || !run) return skip(`workflow_run ${d.action}`);
    const main = d.repository?.default_branch || 'main';
    if (run.head_branch !== main) return skip('not the default branch');
    const botId = await botDesk(db, slug, 'github');
    const prefix = `CI failed on ${repo} (${text(run.name || 'checks', 40)})`;
    if (run.conclusion === 'success') {
      await sortBot(db, botId, prefix);
      await botLamp(db, botId, `${repo} checks are passing`);
      return json({ ok: true, sorted: true });
    }
    if (run.conclusion !== 'failure') return skip(`workflow ${run.conclusion}`);
    const [open] = await db`SELECT id FROM notes WHERE member_id = ${botId} AND kind = 'stuck' AND resolved_at IS NULL AND left(body, ${prefix.length}) = ${prefix}`;
    if (open) return json({ ok: true, note: num(open.id), still: true });
    const words = `${prefix}: ${firstLine(run.head_commit?.message || run.display_title || '')}`;
    const id = await note(db, slug, botId, 'stuck', words, 'github', typeof run.html_url === 'string' ? run.html_url : null);
    await botLamp(db, botId, `${repo} checks are failing`);
    context.waitUntil(findHelper(db, slug, id, { id: botId, name: 'GitHub' }, words, []));
    return json({ ok: true, note: id });
  }

  return skip(event);
}
