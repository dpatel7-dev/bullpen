# bullpen

**See how your team is doing, at a glance.**
Made by [Dhruv](https://djp7.pythonanywhere.com).

Live at **https://bullpen-floor.netlify.app**

## What it is

bullpen is a simple team dashboard: who's at their desk, who needs help, what got done, and a short summary every morning. Each team also gets a little pixel office that shows everyone's status. It works for one team, and for a company with many teams.

**Today.** The team's home page. At the top: how many people are at their desk, what got finished today, who's stuck, and who did their standup. Everyone sets one of four statuses with one click:

| Status | Means |
| --- | --- |
| Focused | heads down, please don't interrupt |
| Free | happy to chat or help |
| Stuck | I need a hand |
| Away | not at my desk |

You post short updates as you go: *Done*, *Stuck*, *Question*, *Plan* or *Note*. When you're stuck, bullpen works out which teammate is most likely to know the answer from what they've posted, and points you to them. Anything that's waiting on you shows up in its own box.

**The office.** Each team's status, drawn as a pixel office with a desk and a lamp for everyone. Admins can change how it looks: wall colour, floor, rug, the view out the window, the clock, whiteboard, plant, cat and lights, and a sign over the windows. They can do it for one team or for every team at once, or hide the office.

**Standup.** Three questions a day: what you got done, what you're doing, what's in your way. If you write something in the last one, the team sees you need help; clear it and it's sorted.

**Daily summary.** A short page every morning, written by AI from the last day's updates and standups: what happened, what got finished, who needs help (and who might know), open questions, plans for today, and a "Waiting on you" box that's different for each person. A scheduled job writes it between 6 and 11 in each team's own time zone. Older summaries stay in the day picker.

**Weekly report.** The week's numbers straight from the database (what got done each day, how often people got stuck and how quickly it was sorted, standups done, who helped whom) and a short write-up from the AI for whoever runs the team.

**Companies.** A company has as many teams as it needs, one overview page that shows every team, a company summary and report covering the open teams, and an admin page: add, rename and delete teams, make a team private (invite link only), change a team's office, see everyone, remove people, hand out admin.

**GitHub and Netlify.** Each team has one connection link, and each service shows up as a helper desk in the office:
- *Netlify* deploy notifications: a live production deploy is posted as done; a failed one marks the Netlify desk stuck until the next good deploy.
- *GitHub* webhooks: a merged pull request is posted as done (under the author's name, if they signed in here with GitHub); a release is done; an issue labelled *help wanted*, *blocked* or *bullpen* becomes a question; a failing check on the default branch marks the GitHub desk stuck until it passes.

**Search.** Every update, standup and summary you can see, by word, person, kind and date, on one team or across a company.

**Getting in.** No account is needed: your desk is tied to your browser with a key, and has a private link to take it to another device. The person who starts a company gets an admin link. If the site has GitHub sign-in set up, signing in makes your desks follow you everywhere, and lets admins run the admin page from any device.

## Built on Netlify

- **Netlify Database** (`netlify/database/migrations/`): companies, teams, desks, updates, standups, every summary and report.
- **Netlify AI Gateway** (`netlify/lib/ai.mts`), through the official Anthropic SDK: writes the daily summary and the weekly report (with a forced tool call so they always come back in the same shape, and every reference checked against the real updates), and picks who can help when someone is stuck. Each has a plain fallback if the AI can't be reached.
- **Netlify Functions**: `api` (everything but the writing), `papers` (the writing), and `morning` (the scheduled run).

## Files

```
public/                  the pages (no build step)
  index.html             the front page
  app.html               the app, for /p/<team> and /c/<company>
  js/app.js              the app shell: sidebar, tabs, joining, staying live
  js/views/*.js          today, standup, summary, report, search, settings, company, admin
  js/floor.js            the pixel office (and its look: walls, floor, rug, view, decor)
  js/paper.js            the daily summary
netlify/functions/       api, papers, morning
netlify/lib/             the database, sign-in, teams, companies, standups, hooks, search, reports, summaries, the AI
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
