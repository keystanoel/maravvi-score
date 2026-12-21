// Read-only queries on the Maravvi Fantasy tables.
const { query } = require('./db');
const { buildTable } = require('./table');

// Fantasy can hold a generated practice schedule. Only matches from the results feed, or with a
// result entered by an admin, are real, so only those are ever shown here.
const REAL = '(f.ext_id IS NOT NULL OR f.manual)';
const REAL_PLAYER = "NOT (p.ext_id IS NULL AND p.news = 'Sample player')";

const COLS = `f.id, g.number AS gw, f.home_club_id AS home, f.away_club_id AS away, f.kickoff, f.venue,
  f.home_score AS hs, f.away_score AS "as", f.started, f.finished, f.status, f.elapsed, f.synced_at`;
const FROM = 'FROM public.fixtures f JOIN public.gameweeks g ON g.id = f.gameweek_id';

const clubs = async () => (await query('SELECT id, name, short_name AS short, color, color2, logo FROM public.clubs ORDER BY name')).rows;
const matches = async () => (await query(`SELECT ${COLS} ${FROM} WHERE ${REAL} ORDER BY f.kickoff, f.id`)).rows;
/** Matches around now, with their events: what the watcher follows. */
const recent = async () => (await query(`SELECT ${COLS}, f.events ${FROM}
  WHERE ${REAL} AND f.kickoff BETWEEN NOW() - INTERVAL '6 hours' AND NOW() + INTERVAL '1 day'`)).rows;

async function home() {
  const [c, m] = await Promise.all([clubs(), matches()]);
  // Only clubs that really play in this schedule (Fantasy may still hold clubs from the practice one)
  const playing = new Set(m.flatMap((x) => [x.home, x.away]));
  const list = c.filter((x) => playing.has(x.id));
  return { clubs: list, matches: m, table: buildTable(list, m), now: new Date().toISOString() };
}

async function match(id) {
  const m = (await query(`SELECT ${COLS}, f.events ${FROM} WHERE f.id = $1 AND ${REAL}`, [id])).rows[0];
  if (!m) return null;
  const players = (await query(`SELECT p.id, p.name, p.position AS pos, p.club_id AS club, s.minutes, s.goals, s.assists, s.yellow, s.red, s.saves, s.own_goals
    FROM public.player_stats s JOIN public.players p ON p.id = s.player_id WHERE s.fixture_id = $1
    ORDER BY array_position(ARRAY['GK','DEF','MID','FWD'], p.position), s.minutes DESC, p.name`, [id])).rows;
  return { match: m, players };
}

const TOTALS = `COUNT(*) FILTER (WHERE s.minutes > 0)::int AS apps, COALESCE(SUM(s.minutes),0)::int AS minutes,
  COALESCE(SUM(s.goals),0)::int AS goals, COALESCE(SUM(s.assists),0)::int AS assists,
  COUNT(*) FILTER (WHERE s.minutes >= 60 AND s.goals_conceded = 0)::int AS clean_sheets,
  COALESCE(SUM(s.saves),0)::int AS saves, COALESCE(SUM(s.yellow),0)::int AS yellow, COALESCE(SUM(s.red),0)::int AS red`;
const STATS_JOIN = `LEFT JOIN (public.player_stats s JOIN public.fixtures f ON f.id = s.fixture_id AND ${REAL}) ON s.player_id = p.id`;

const stats = async () => (await query(`SELECT p.id, p.name, p.position AS pos, p.club_id AS club, ${TOTALS}
  FROM public.players p ${STATS_JOIN} WHERE ${REAL_PLAYER} GROUP BY p.id HAVING COUNT(s.id) > 0`)).rows;
const squad = async (club) => (await query(`SELECT p.id, p.name, p.position AS pos, p.status, ${TOTALS}
  FROM public.players p ${STATS_JOIN} WHERE p.club_id = $1 AND ${REAL_PLAYER} GROUP BY p.id
  ORDER BY array_position(ARRAY['GK','DEF','MID','FWD'], p.position), p.name`, [club])).rows;
async function player(id) {
  const p = (await query(`SELECT p.id, p.name, p.position AS pos, p.club_id AS club, p.status, ${TOTALS}
    FROM public.players p ${STATS_JOIN} WHERE p.id = $1 AND ${REAL_PLAYER} GROUP BY p.id`, [id])).rows[0];
  if (!p) return null;
  p.log = (await query(`SELECT f.id AS match, s.minutes, s.goals, s.assists, s.yellow, s.red
    FROM public.player_stats s JOIN public.fixtures f ON f.id = s.fixture_id AND ${REAL}
    WHERE s.player_id = $1 ORDER BY f.kickoff DESC`, [id])).rows;
  return p;
}

async function fantasy() {
  const [top, count, gw] = await Promise.all([
    query(`SELECT e.team_name AS team, u.name AS manager, e.total_points AS points
      FROM public.entries e JOIN public.users u ON u.id = e.user_id ORDER BY e.total_points DESC, e.created_at LIMIT 10`),
    query('SELECT COUNT(*)::int n FROM public.entries'),
    query('SELECT number, deadline FROM public.gameweeks WHERE deadline > NOW() ORDER BY number LIMIT 1'),
  ]);
  const real = (await query(`SELECT EXISTS (SELECT 1 ${FROM} WHERE ${REAL}) AS ok`)).rows[0].ok;
  return { top: top.rows, teams: count.rows[0].n, next: real ? gw.rows[0] || null : null };
}
module.exports = { clubs, matches, recent, home, match, stats, squad, player, fantasy };
