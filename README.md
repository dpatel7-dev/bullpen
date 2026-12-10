# bullpen

**A small office for your team, and a paper that prints itself every morning.**
Made by [Dhruv](https://djp7.pythonanywhere.com).

Live at **https://bullpen-floor.netlify.app**

## What it is

bullpen is a status board, a standup and a newsletter in one, drawn as a pixel office. It works for one team, and for a company with many teams.

**The floor.** Everyone has a desk with a lamp:

| Lamp | Means |
| --- | --- |
| amber | focused, headphones on |
| green | free, come over |
| red | stuck, hand up |
| dark | away |

You post short notes as you go: *shipped*, *stuck*, *ask*, *plan* or *FYI*. Shipping rings a bell. When you're stuck, your lamp goes red and the floor works out which teammate is most likely to know the answer, from what they've posted, and draws a line from their desk to yours.

**The standup.** Three questions a day: what you got done, what you're doing, what's in your way. A blocker turns your lamp red and becomes a stuck note, so the floor looks for help; clear it and the note is sorted.

**The Morning Edition.** A one-page paper printed every morning from the last day's notes and standups: a front-page story, what shipped, who's stuck (and who might help), open asks as classified ads, and a "Waiting on you" box that's different for each reader. A scheduled job prints it between 6 and 11 in each team's own time zone. Old editions stay as back issues.

**The weekly report.** The week's numbers straight from the database (what shipped each day, blockers raised and sorted, how long people stay stuck, standups done, who helped whom) and a short write-up from the AI for whoever runs the team.

**Companies.** A company has as many floors as it needs, one page that shows every floor's lamps, a company paper and a company report covering the open floors, and an admin page: add, rename and delete floors, make a floor private (invite link only) and change its code, see everyone, remove people, hand out admin.

**GitHub and Netlify.** Each floor has one hook link:
- *Netlify* deploy notifications: a live production deploy is shipped; a failed one turns the Netlify desk red until the next good deploy.
- *GitHub* webhooks: a merged pull request is shipped (under the author's name, if they signed in here with GitHub); a release is shipped; an issue labelled *help wanted*, *blocked* or *bullpen* becomes an ask; a failing check on the default branch turns the GitHub desk red until it passes.

**Search and history.** Every note, standup and paper you can see, by word, person, kind and date, on one floor or across a company.

**Getting in.** No account is needed: your desk is tied to your browser with a key, and has a private link to take it to another device. The person who starts a company gets an admin link. If the site has GitHub sign-in set up, signing in makes your desks follow you everywhere, and lets admins run the admin page from any device.

## Built on Netlify

- **Netlify Database** (`netlify/database/migrations/`): companies, floors, desks, notes, standups, every paper and report.
- **Netlify AI Gateway** (`netlify/lib/ai.mts`), through the official Anthropic SDK: writes the paper and the weekly report (with a forced tool call so they always come back in the same shape, and every reference checked against the real notes), and picks who can help when someone is stuck. Each has a plain fallback if the AI can't be reached.
- **Netlify Functions**: `api` (everything but the writing), `papers` (the writing), and `morning` (the scheduled run).

## Files

```
public/                  the pages (no build step)
  index.html             the front page
  app.html               the app, for /p/<floor> and /c/<company>
  js/app.js              the app shell: sidebar, tabs, joining, staying live
  js/views/*.js          floor, standup, paper, report, search, settings, company, admin
  js/floor.js            the pixel office
  js/paper.js            the newspaper
netlify/functions/       api, papers, morning
netlify/lib/             the database, sign-in, floors, companies, standups, hooks, search, reports, the press, the AI
netlify/database/        the migrations
```

## Putting it online

1. Put this folder in a GitHub repository.
2. In Netlify, import the repository as a new project. `netlify.toml` already has the settings.
3. The `@netlify/database` package makes Netlify set up the database on the first deploy, and the migrations run on every deploy. AI Gateway turns on after the first production deploy.

### Optional: Sign in with GitHub

1. On GitHub, go to **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Homepage URL: your site's address. Authorization callback URL: your site's address followed by `/api/auth/callback`.
3. Create it, then **Generate a new client secret**.
4. In Netlify, go to **Project configuration → Environment variables** and add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. You can also add `SESSION_SECRET` (any long random text) to sign sessions with something other than the client secret.
5. Deploy again. The "Sign in with GitHub" buttons appear by themselves.
