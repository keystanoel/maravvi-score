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
