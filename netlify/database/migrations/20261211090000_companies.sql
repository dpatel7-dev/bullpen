-- Companies, accounts, standups and weekly reports.
-- users:            people who signed in with GitHub (desk links still work without an account)
-- orgs:             a company: several floors, one admin key (kept scrambled), and its own paper
-- org_admins:       signed-in people who can run the company's admin page
-- standups:         the three-question check-in, one per person per day
-- company_editions: the company-wide paper, one per company per day
-- reports:          the weekly report, for a floor or a whole company

CREATE TABLE users (
  id         SERIAL PRIMARY KEY,
  github_id  BIGINT NOT NULL UNIQUE,
  login      TEXT NOT NULL,
  name       TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  seen_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE orgs (
  slug           TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  tz             TEXT NOT NULL DEFAULT 'UTC',
  admin_key_hash TEXT NOT NULL,
  pretend        BOOLEAN NOT NULL DEFAULT false,
  printing_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE org_admins (
  org        TEXT NOT NULL REFERENCES orgs (slug) ON DELETE CASCADE,
  user_id    INT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org, user_id)
);

-- a floor can belong to a company, and can be locked behind an invite code
ALTER TABLE pens ADD COLUMN org TEXT REFERENCES orgs (slug) ON DELETE CASCADE;
ALTER TABLE pens ADD COLUMN invite_code TEXT;
ALTER TABLE pens ADD COLUMN position INT NOT NULL DEFAULT 0;
CREATE INDEX pens_org_idx ON pens (org);

-- a desk can belong to a GitHub account, and can be removed by an admin (its notes stay)
ALTER TABLE members ADD COLUMN user_id INT REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE members ADD COLUMN removed_at TIMESTAMPTZ;
CREATE UNIQUE INDEX members_pen_user_idx ON members (pen, user_id) WHERE user_id IS NOT NULL AND removed_at IS NULL;

-- where a note came from (github, netlify, standup) and a link to it
ALTER TABLE notes ADD COLUMN source TEXT;
ALTER TABLE notes ADD COLUMN link TEXT;

CREATE TABLE standups (
  id            SERIAL PRIMARY KEY,
  pen           TEXT NOT NULL REFERENCES pens (slug) ON DELETE CASCADE,
  member_id     INT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  day           DATE NOT NULL,
  yesterday     TEXT NOT NULL DEFAULT '',
  today         TEXT NOT NULL DEFAULT '',
  blockers      TEXT NOT NULL DEFAULT '',
  stuck_note_id INT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (member_id, day)
);
CREATE INDEX standups_pen_day_idx ON standups (pen, day);

CREATE TABLE company_editions (
  org        TEXT NOT NULL REFERENCES orgs (slug) ON DELETE CASCADE,
  day        DATE NOT NULL,
  number     INT NOT NULL,
  paper      JSONB NOT NULL,
  notes      JSONB NOT NULL DEFAULT '[]'::jsonb,
  model      TEXT,
  reprints   INT NOT NULL DEFAULT 0,
  printed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org, day)
);

CREATE TABLE reports (
  id         SERIAL PRIMARY KEY,
  scope      TEXT NOT NULL CHECK (scope IN ('pen', 'org')),
  ref        TEXT NOT NULL,
  week       DATE NOT NULL,
  report     JSONB NOT NULL,
  stats      JSONB NOT NULL,
  model      TEXT,
  rewrites   INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (scope, ref, week)
);
