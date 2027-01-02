// Checks the shared database every few seconds, streams changes to open pages and sends alerts.
const { pool, query } = require('./db');
const D = require('./data');
const { diff, atOnce, same } = require('./alerts');
const push = require('./push');
const EPL = require('./pl');

const EVERY = Number(process.env.WATCH_SECONDS || 10) * 1000;
const clients = new Set();
let lastSeen = null; // fingerprint per match, for the live stream

function stream(req, res) {
  if (clients.size >= 5000) return res.status(503).end(); // pages fall back to checking every minute
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 5000\n\n');
  clients.add(res);
  req.on('close', () => clients.delete(res));
}
const emit = (event, data) => { const s = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`; clients.forEach((c) => c.write(s)); };

let changedHook = () => {};
async function check() {
  // Every match, not only today's: a simulated gameweek finishes before its dates
  const list = await D.matches();
  const seen = new Map(list.map((m) => [m.id, JSON.stringify([m.hs, m.as, m.status, m.started, m.finished, m.elapsed, m.kickoff, m.synced_at, m.lineups])]));
  const pl = await EPL.matches(); pl.forEach((m) => seen.set(m.id, EPL.mark(m)));
  if (lastSeen) {
    const changed = [...list, ...pl].filter((m) => lastSeen.get(m.id) !== seen.get(m.id)).map((m) => m.id);
    if (changed.length || lastSeen.size !== seen.size) { changedHook(); emit('matches', changed.slice(0, 50)); }
  }
  lastSeen = seen;
  const sim = await D.simulated();
  await alerts([...await D.recent(sim), ...await EPL.recent()], sim);
  await require('./store').catchUp(); // ratings of newly finished matches, for market values
}

async function alerts(list, sim) {
  // Only one running copy sends alerts, even while a new deployment overlaps the old one
  const c = await pool.connect();
  const out = [];
  try {
    await c.query('BEGIN');
    if (!(await c.query('SELECT pg_try_advisory_xact_lock(7302027) AS ok')).rows[0].ok) { await c.query('ROLLBACK'); return; }
    const clubs = Object.fromEntries([...await D.clubs(), ...await EPL.clubs()].map((x) => [x.id, x]));
    const prev = Object.fromEntries((await c.query('SELECT fixture_id, state FROM score.match_state WHERE fixture_id = ANY($1)', [list.map((m) => m.id)])).rows.map((r) => [r.fixture_id, r.state]));
    for (const m of list) {
      const r = diff(prev[m.id], m, clubs[m.home], clubs[m.away]);
      const made = sim && !EPL.isPl(m.id), was = prev[m.id];
      if (made && was && !was.started && m.finished) out.push([null, m, clubs]);
      else r.alerts.forEach((a) => out.push([made ? { ...a, title: `${a.title} (simulated)` } : a, m]));
      if (!same(was, r.state)) await c.query('INSERT INTO score.match_state VALUES ($1,$2) ON CONFLICT (fixture_id) DO UPDATE SET state=EXCLUDED.state WHERE score.match_state.state <> EXCLUDED.state', [m.id, JSON.stringify(r.state)]);
    }
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
  for (const [a, m, clubs] of out) await push.broadcast(a || await simulatedResult(m, clubs), m);
}
async function simulatedResult(m, clubs) {
  const page = await require('./centre').centre(m.id, { lite: true }).catch((e) => { console.error('[watch] scorers:', e.message); return null; });
  const names = Object.fromEntries(((page && page.players) || []).map((p) => [p.id, p.name]));
  const a = atOnce(m, clubs[m.home], clubs[m.away], page ? page.events : [], (pid) => names[pid]);
  return { ...a, title: `${a.title} (simulated)` };
}

function start(onChange) {
  changedHook = onChange;
  const loop = async () => {
    try { await check(); } catch (e) { console.error('[watch]', e.message); }
    setTimeout(loop, EVERY);
  };
  loop();
  setInterval(() => clients.forEach((c) => c.write(': hi\n\n')), 25000);
  setInterval(() => query("DELETE FROM score.match_state s WHERE NOT EXISTS (SELECT 1 FROM public.fixtures f WHERE f.id = s.fixture_id AND f.kickoff > NOW() - INTERVAL '7 days') AND NOT EXISTS (SELECT 1 FROM score.pl_matches f WHERE f.id = s.fixture_id AND (f.data->>'kickoff')::timestamptz > NOW() - INTERVAL '7 days')").catch(() => {}), 24 * 3600e3);
}
module.exports = { start, stream, check };
