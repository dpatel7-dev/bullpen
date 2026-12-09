-- bullpen's tables.
-- pens:     a team's floor (the link is its slug)
-- members:  a desk on a floor; key_hash is a scrambled copy of the key kept in that person's browser
-- notes:    what people post on the floor: shipped, stuck, ask, plan, fyi
-- editions: the morning paper, one per floor per day, kept as back issues

CREATE TABLE pens (
  slug       TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  tz         TEXT NOT NULL DEFAULT 'UTC',
  pretend    BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE members (
  id         SERIAL PRIMARY KEY,
  pen        TEXT NOT NULL REFERENCES pens (slug) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  look       JSONB NOT NULL DEFAULT '{}'::jsonb,
  key_hash   TEXT,
  status     TEXT NOT NULL DEFAULT 'free' CHECK (status IN ('focused', 'free', 'stuck', 'away')),
  now_text   TEXT,
  status_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  seen_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX members_pen_idx ON members (pen);
CREATE UNIQUE INDEX members_key_idx ON members (key_hash) WHERE key_hash IS NOT NULL;

CREATE TABLE notes (
  id          SERIAL PRIMARY KEY,
  pen         TEXT NOT NULL REFERENCES pens (slug) ON DELETE CASCADE,
  member_id   INT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('shipped', 'stuck', 'ask', 'plan', 'fyi')),
  body        TEXT NOT NULL,
  mentions    INT[] NOT NULL DEFAULT '{}',
  helpers     INT[] NOT NULL DEFAULT '{}',
  suggest     JSONB,
  resolved_at TIMESTAMPTZ,
  resolved_by INT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notes_pen_time_idx ON notes (pen, created_at DESC);

CREATE TABLE editions (
  pen        TEXT NOT NULL REFERENCES pens (slug) ON DELETE CASCADE,
  day        DATE NOT NULL,
  number     INT NOT NULL,
  paper      JSONB NOT NULL,
  notes      JSONB NOT NULL DEFAULT '[]'::jsonb,
  model      TEXT,
  reprints   INT NOT NULL DEFAULT 0,
  printed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (pen, day)
);
