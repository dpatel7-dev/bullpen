-- Netlify deploys on the floor, and a paper that prints itself.
-- pens.hook_key:     the secret part of the floor's deploy-hook address
-- pens.printing_at:  when the presses last started, so two people opening the paper don't print it twice
-- members.bot:       a desk that isn't a person (the Netlify deploy desk)

ALTER TABLE pens ADD COLUMN hook_key TEXT;
ALTER TABLE pens ADD COLUMN printing_at TIMESTAMPTZ;
ALTER TABLE members ADD COLUMN bot TEXT;
CREATE UNIQUE INDEX members_bot_idx ON members (pen, bot) WHERE bot IS NOT NULL;
