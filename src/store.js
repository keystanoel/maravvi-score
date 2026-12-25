// Keeps the ratings of finished matches, and works out market values and season averages from them.
const { query, pool } = require('./db');
const D = require('./data');
const B = require('./bio');

const SIG = `f.kickoff::text||'-'||COALESCE(f.home_score,-1)||'-'||COALESCE(f.away_score,-1)||'-'||COALESCE(f.finished_at::text,'')||'-'||COALESCE((SELECT SUM(s.minutes*7+s.goals*3+s.assists+s.yellow) FROM public.player_stats s WHERE s.fixture_id=f.id),0)`;

/** Save a finished match's ratings (from the match page's own workings). */
async function record(c) {
  const m = c.match; if (!m.finished) return;
  const rows = c.players.filter((p) => p.rating);
  const sig = (await query(`SELECT ${SIG} AS s FROM public.fixtures f WHERE f.id=$1`, [m.id])).rows[0].s;
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('DELETE FROM score.ratings WHERE fixture_id=$1', [m.id]);
    if (rows.length) await db.query(`INSERT INTO score.ratings (fixture_id, player_id, rating, kickoff) SELECT $1, x.p, x.r, $2 FROM unnest($3::int[], $4::numeric[]) AS x(p, r)`,
      [m.id, m.kickoff, rows.map((p) => p.id), rows.map((p) => p.rating.total)]);
    await db.query('INSERT INTO score.rated VALUES ($1,$2,$3) ON CONFLICT (fixture_id) DO UPDATE SET sig=EXCLUDED.sig, kickoff=EXCLUDED.kickoff', [m.id, sig, m.kickoff]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
}

/** Finished matches not saved yet, or changed since. A few per call, oldest first, so values build up in order. */
async function catchUp(limit = 20) {
  const C = require('./centre');
  const due = (await query(`SELECT f.id FROM public.fixtures f LEFT JOIN score.rated r ON r.fixture_id = f.id
    WHERE f.finished AND ${D.SHOWN} AND (r.fixture_id IS NULL OR r.sig <> ${SIG}) ORDER BY f.kickoff LIMIT $1`, [limit])).rows;
  for (const { id } of due) { const c = await C.centre(id, { lite: true }); if (c) await record(c); }
  return due.length;
}

/** Market value and season average of each player just before a kickoff. */
async function form(ids, before) {
  const r = (await query(`SELECT player_id AS id, array_agg(rating::float ORDER BY kickoff) AS list FROM score.ratings WHERE player_id = ANY($1) AND kickoff < $2 GROUP BY 1`, [ids, before])).rows;
  return Object.fromEntries(r.map((x) => [x.id, x.list]));
}

/** Season starts: the year of the first match (a January or February start still counts as the year before). */
async function seasonStart() {
  const k = (await query(`SELECT MIN(f.kickoff) k FROM public.fixtures f WHERE ${D.SHOWN}`)).rows[0].k;
  return k ? new Date(k).getUTCFullYear() - (new Date(k).getUTCMonth() < 2 ? 1 : 0) : new Date().getUTCFullYear();
}
const value = (base, list) => (list && list.length ? B.valueTrail(base, list.map((rating, i) => ({ id: i, rating }))).at(-1).value : base);
module.exports = { record, catchUp, form, seasonStart, value };
