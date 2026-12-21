# Maravvi Score

Live scores, fixtures, the league table, player stats and goal alerts for Malawi football (FDH Bank Premiership).
Companion to [Maravvi Fantasy](https://fantasy.maravvi.com).

## How it fits with Maravvi Fantasy

Both apps use **one database**. Fantasy fetches results from API-Football and saves them. Score only reads them, so one API key and one request allowance serve both apps.

- Score never changes Fantasy's tables. Its own data lives in a separate `score` schema.
- **Simulated season:** until the feed brings in real matches, Score shows every game in Fantasy's schedule under a "Simulated season" notice, and alerts say "(simulated)". Use *Simulate results* in Fantasy's admin and open Score pages update within seconds.
- **Real season:** as soon as Fantasy imports the season from the feed, Score switches by itself to real matches only and the notice goes away.
- If Fantasy changes the columns of `fixtures`, `clubs`, `players`, `player_stats`, `gameweeks` or `entries`, check `src/data.js`.

## Features

- Matches by day, with live scores that update on the page by themselves
- Match page: events, who played, earlier meeting, WhatsApp sharing with a score preview
- Table with form, counting matches in progress
- Goals, assists, clean sheets, saves and cards; club and player pages
- Alerts for goals, kick-off, full time, red cards and postponements, by club or for every match. No account needed.
- Installs on the phone's home screen and shows the last scores without a connection
- Fantasy leaderboard and link

How fast scores arrive depends on Fantasy's feed: every 5 minutes on the free API-Football plan, every minute on a paid one (`FEED_DAILY_LIMIT` in Fantasy).
On iPhone, alerts need the app added to the Home Screen first.

## Deploy on Railway

1. In the project that holds Maravvi Fantasy: **New → GitHub Repo → maravvi-score**.
2. Variables: `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `NODE_ENV=production`, `APP_URL=https://score.maravvi.com`.
3. Settings → Networking → custom domain `score.maravvi.com`, then add the DNS record Railway shows.

Tables and alert keys are created on the first start. Other settings are in `.env.example`.

## On your computer

```bash
npm install
npm test
createdb score_demo
FANTASY_DIR=../maravvi-fantansy npm run demo   # made-up results with live goals, local database only
```

## Files

```
src/server.js    pages, API, link previews
src/data.js      reads matches, clubs, players and stats
src/watcher.js   spots changes, updates open pages, sends alerts
src/alerts.js    decides what deserves an alert
src/table.js     league table
src/push.js      phone notifications
public/          the app
```
