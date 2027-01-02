# Maravvi Score

Live scores, fixtures, the league table, player stats and goal alerts for Malawi football (FDH Bank Premiership).
Companion to [Maravvi Fantasy](https://fantasy.maravvi.com).

## How it fits with Maravvi Fantasy

Both apps use **one database**. Fantasy fetches results from API-Football and saves them. Score only reads them, so one API key and one request allowance serve both apps.

- Score never changes Fantasy's tables. Its own data lives in a separate `score` schema.
- **Simulated season:** until the feed brings in real matches, Score shows every game in Fantasy's schedule with a small "Simulated" mark, and alerts say "(simulated)". A simulated match finishes in one step, so it sends one full-time alert with its scorers, also to people who asked for goals. Use *Simulate results* in Fantasy's admin and open Score pages update within seconds.
- **Real season:** as soon as Fantasy imports the season from the feed, Score switches by itself to real matches only and the mark goes away.
- If Fantasy changes the columns of `fixtures`, `clubs`, `players`, `player_stats`, `gameweeks` or `entries`, check `src/data.js`.

## Features

- Matches by day, with live scores that update on the page by themselves
- Match page with seven tabs: Details (momentum, both halves, player of the match vote, table), Commentary, Line-ups (pitch and list, substitutes, coaches, injuries and suspensions), Statistics, Standings (all, home, away), H2H and Media
- Player panel: minutes, heatmap, rating breakdown, match figures, compare, and a strip to move between players
- Table with form, counting matches in progress
- Goals, assists, clean sheets, saves and cards; club and player pages
- Alerts for goals, yellow cards, red cards, substitutions, half-time and full time, by club or for every match. Goals always come with half-time and full time. No account needed.
- Installs on the phone's home screen and shows the last scores without a connection
- Fantasy leaderboard and link

**Match page, simulated or real.** For simulated matches, `src/sim.js` works out minutes, figures, momentum, heatmaps, VAR checks and coach names to fit the saved score, scorers and cards. For real matches only what the feed sends is shown. API-Football has no momentum or heatmaps, so those sections say so.
**Matches entered live.** When an admin enters a match in Fantasy's admin → Live match, its commentary, line-ups, statistics and player figures come from `fixtures.detail.live`, in both kinds of season. Nothing is made up around them.
**Media** comes from Fantasy's admin → News: articles and highlights that name either club.
**Player of the match** votes: one per browser, open from kick-off until 30 minutes after full time.

How fast scores arrive depends on Fantasy's feed: every 5 minutes on the free API-Football plan, every minute on a paid one (`FEED_DAILY_LIMIT` in Fantasy).
On iPhone, alerts need the app added to the Home Screen first.

## English Premier League

Set `FOOTBALL_DATA_KEY` (football-data.org) or `API_FOOTBALL_KEY` (a paid api-football.com plan) and a league switch appears on the
Matches, Table, Stats and Clubs pages. Score fetches this league itself into `score.pl_matches` and `score.pl_clubs`; Fantasy is not involved.

- The whole schedule is read every 3 hours, and matches in play every minute (every 30 seconds with API-Football).
- football-data.org's free plan sends scores late, and has no scorers, cards or line-ups on match pages. Goal alerts are late too.
- Ids start at 1,000,000,000, so they never meet Fantasy's. Changing service gives clubs new ids, and people must star them again.
- "Every match" alerts stay Malawi only; the Premier League has its own box.
- To try it without a key: `node scripts/pl-demo-feed.js`, a made-up season.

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
src/pl.js        Premier League: fetches, saves and reads it (plfeed.js talks to the data services)
src/centre.js    match page data and voting
src/sim.js       story for simulated matches, built around the saved result
src/ratings.js   Maravvi rating
src/alerts.js    decides what deserves an alert
src/table.js     league table
src/push.js      phone notifications
public/          the app
```
