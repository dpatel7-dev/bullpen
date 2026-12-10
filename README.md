# bullpen

**A small office for your team, and a paper that prints itself every morning.**
Made by [Dhruv](https://djp7.pythonanywhere.com) for Netlify Unwrapped 2026 (week 2, *work tools*).

Live at **https://bullpen-floor.netlify.app**

## What it is

**The floor** is your team's office, drawn in pixels. Everyone has a desk with a lamp:

| Lamp | Means |
| --- | --- |
| amber | focused, headphones on |
| green | free, come over |
| red | stuck, hand up |
| dark | away |

You post short notes as you go: *shipped*, *stuck*, *ask*, *plan* or *FYI*. Shipping something rings the bell and adds a tally mark to the whiteboard. When you post that you're stuck, your lamp goes red and the floor works out which teammate is most likely to know the answer, from what they've posted, and draws a line from their desk to yours.

**The Morning Edition** is a one-page newspaper the floor prints every morning from the last day's notes (a scheduled function goes round between 6 and 11 in each team's own time zone, so it's on the desks before people get in): a front-page story, what shipped, who's still stuck (and who might help), open asks as classified ads, a quote of the day, and a "Waiting on you" box that's different for each reader. Old editions stay as back issues.

**Your deploys get a desk.** Each floor has a deploy link. Paste it into a Netlify site's deploy notifications (*Project configuration → Notifications → Deploy notifications → HTTP Post Request*, once for *Deploy succeeded* and once for *Deploy failed*) and a little server sits down at its own desk. A live production deploy rings the bell and goes in tomorrow's paper. A failed one turns its lamp red, and the floor points at the teammate most likely to know why. The next good deploy sorts the red note by itself. There's a "pretend a deploy" button on your desk if you want to see it without a real site.

No accounts. You share one link with your team. Your desk is tied to your browser with a key, and you can copy a private link to take it to another device.

## The two Netlify primitives

**Netlify AI Gateway** (`netlify/lib/ai.mts`), through the official Anthropic SDK with no keys of its own:
- writes the morning paper from the notes, with a forced tool call so the page always comes back in the same shape. Every reference it makes (a stuck note, an ad, the quote) is checked against the real notes before printing.
- picks who can help when someone is stuck, from each teammate's recent posts.

Both have a plain fallback, so the paper still prints and the floor still points somewhere if the AI can't be reached.

**Netlify Database** (`netlify/database/migrations/`) holds the whole office: floors, desks, lamps, notes, who's helping whom, and every edition of the paper.

## Files

```
public/                 the pages (no build step)
  index.html, team.html the front page, and a team's floor (/p/<floor>)
  js/floor.js           the pixel office
  js/paper.js           the newspaper
  js/team.js            your desk, the notes, the paper, keeping live
netlify/functions/      pens (the floor and the deploy hook), papers (the Morning Edition),
                        morning (the scheduled run that prints each floor's paper)
netlify/lib/            the database helper, the AI, and the press (prints one paper, once)
netlify/database/       the migrations
```

## Putting it online

1. Put this folder in a GitHub repository.
2. In Netlify, import the repository as a new project. `netlify.toml` already has the settings.
3. The `@netlify/database` package makes Netlify set up the database on the first deploy. AI Gateway turns on after the first production deploy; if the first paper says it was put together without AI, trigger one more deploy.
