-- Maravvi Score keeps its own tables in the "score" schema.
-- Everything in "public" belongs to Maravvi Fantasy and is only ever read.
CREATE SCHEMA IF NOT EXISTS score;
CREATE TABLE IF NOT EXISTS score.settings (key TEXT PRIMARY KEY, value JSONB NOT NULL);
-- One row per phone/browser that turned alerts on
CREATE TABLE IF NOT EXISTS score.subscriptions (
  endpoint   TEXT PRIMARY KEY,
  sub        JSONB NOT NULL,
  clubs      INT[] NOT NULL DEFAULT '{}',
  all_clubs  BOOLEAN NOT NULL DEFAULT FALSE,
  kinds      TEXT[] NOT NULL DEFAULT '{goal,start,end,red}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Last state seen per match, so a restart neither misses nor repeats an alert
CREATE TABLE IF NOT EXISTS score.match_state (fixture_id INT PRIMARY KEY, state JSONB NOT NULL);
-- Player of the match: one vote per browser per match, changeable until voting closes
CREATE TABLE IF NOT EXISTS score.votes (
  fixture_id INT NOT NULL,
  voter      TEXT NOT NULL,
  player_id  INT NOT NULL,
  at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (fixture_id, voter)
);
-- Ratings of finished matches, kept so market values can follow form. sig spots a result changed afterwards.
CREATE TABLE IF NOT EXISTS score.rated (fixture_id INT PRIMARY KEY, sig TEXT NOT NULL, kickoff TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS score.ratings (
  fixture_id INT NOT NULL,
  player_id  INT NOT NULL,
  rating     NUMERIC(3,1) NOT NULL,
  kickoff    TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (fixture_id, player_id)
);
CREATE INDEX IF NOT EXISTS ratings_player ON score.ratings (player_id, kickoff);
-- English Premier League, fetched by pl.js. Ids start at 1,000,000,000 and belong to the service they came from.
CREATE TABLE IF NOT EXISTS score.pl_clubs (
  id INT NOT NULL, source TEXT NOT NULL, season INT NOT NULL, name TEXT NOT NULL, short TEXT NOT NULL, color TEXT, color2 TEXT, logo TEXT,
  PRIMARY KEY (id, source)
);
CREATE TABLE IF NOT EXISTS score.pl_matches (
  id INT NOT NULL, source TEXT NOT NULL, season INT NOT NULL,
  data    JSONB NOT NULL,   -- teams, kick-off, score, status
  page    JSONB,            -- events, line-ups and statistics
  people  JSONB,            -- each player's figures, for the season's lists
  page_at TIMESTAMPTZ,
  changed TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, source)
);
-- "Every match" means the Malawi league; the Premier League has its own choice
ALTER TABLE score.subscriptions ADD COLUMN IF NOT EXISTS all_pl BOOLEAN NOT NULL DEFAULT FALSE;
-- Told once that the Score app became Maravvi App
ALTER TABLE score.subscriptions ADD COLUMN IF NOT EXISTS told_app BOOLEAN NOT NULL DEFAULT FALSE;
-- Once: states kept before simulated matches were followed may be older than their results, and would send late alerts
WITH first AS (INSERT INTO score.settings VALUES ('follow_simulated', 'true') ON CONFLICT (key) DO NOTHING RETURNING 1)
DELETE FROM score.match_state WHERE fixture_id < 1000000000 AND EXISTS (SELECT 1 FROM first);
-- Once: alerts for kick-off and postponement ended, and yellow cards, substitutions and half-time came. Whoever had everything keeps everything.
WITH first AS (INSERT INTO score.settings VALUES ('alert_kinds_2', 'true') ON CONFLICT (key) DO NOTHING RETURNING 1)
UPDATE score.subscriptions SET kinds = CASE WHEN kinds @> '{goal,start,end,red}' THEN '{goal,yellow,red,sub,end}'::text[] WHEN kinds = '{start}' THEN '{end}'::text[] ELSE array_remove(kinds, 'start') END WHERE EXISTS (SELECT 1 FROM first);
ALTER TABLE score.subscriptions ALTER COLUMN kinds SET DEFAULT '{goal,yellow,red,sub,end}';
