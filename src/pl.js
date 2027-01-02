// The English Premier League, beside the Malawi league. One running copy fetches it into score.pl_*; every page reads from there.
// Without a key for a data service (see plfeed.js) nothing is fetched and the app shows only the Malawi league.
const { query } = require('./db');
const { buildTable } = require('./table');
const { BASE, isPl, seasonOf, provider } = require('./plfeed');

const KIT = [[/arsenal/i, '#ef0107', '#ffffff'], [/villa/i, '#670e36', '#95bfe5'], [/bournemouth/i, '#da291c', '#000000'], [/brentford/i, '#e30613', '#ffffff'], [/brighton/i, '#0057b8', '#ffffff'],
  [/burnley/i, '#6c1d45', '#99d6ea'], [/chelsea/i, '#034694', '#ffffff'], [/coventry/i, '#59cbe8', '#ffffff'], [/palace/i, '#1b458f', '#c4122e'], [/everton/i, '#003399', '#ffffff'], [/fulham/i, '#ffffff', '#000000'],
  [/hull/i, '#f5a12d', '#000000'], [/ipswich/i, '#3a64a3', '#ffffff'], [/leeds/i, '#ffffff', '#1d428a'], [/leicester/i, '#003090', '#fdbe11'], [/liverpool/i, '#c8102e', '#ffffff'], [/man.*city/i, '#6cabdd', '#ffffff'],
  [/man.*united/i, '#da291c', '#000000'], [/middlesbrough/i, '#e21c38', '#ffffff'], [/newcastle/i, '#241f20', '#ffffff'], [/forest/i, '#dd0000', '#ffffff'], [/southampton/i, '#d71920', '#ffffff'],
  [/sunderland/i, '#eb172b', '#ffffff'], [/tottenham|spurs/i, '#ffffff', '#132257'], [/west ham/i, '#7a263a', '#1bb1e7'], [/wol(ves|verhampton)/i, '#fdb913', '#231f20']];
const kit = (name) => KIT.find(([re]) => re.test(name)) || [0, '#37003c', '#ffffff'];

/* ---------- Reading ---------- */
const setting = async (k) => ((await query('SELECT value FROM score.settings WHERE key=$1', [k])).rows[0] || {}).value;
const save = (k, v) => query('INSERT INTO score.settings VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [k, JSON.stringify(v)]);
/** Only what the service in use sent, for this season: switching service starts afresh. */
const MINE = 'season = $1 AND source = $2';
const scope = () => { const p = provider(); return p ? [seasonOf(), p.name] : null; };

const clubs = async () => { const s = scope(); return s ? (await query(`SELECT id, name, short, color, color2, logo FROM score.pl_clubs WHERE ${MINE} ORDER BY name`, s)).rows : []; };
const matches = async () => { const s = scope(); return s ? (await query(`SELECT data FROM score.pl_matches WHERE ${MINE} ORDER BY (data->>'kickoff'), id`, s)).rows.map((r) => r.data) : []; };
const recent = async () => {
  const s = scope(); if (!s) return [];
  return (await query(`SELECT data, page->'events' AS events FROM score.pl_matches WHERE ${MINE} AND (data->>'kickoff')::timestamptz BETWEEN NOW() - INTERVAL '6 hours' AND NOW() + INTERVAL '1 day'`, s)).rows.map((r) => ({ ...r.data, events: r.events || [] }));
};
async function home() {
  const [list, ms, minus] = await Promise.all([clubs(), matches(), setting('pl:minus')]);
  if (!ms.length) return { league: 'pl', simulated: false, clubs: [], matches: [], table: [], tableHome: [], tableAway: [] };
  // football-data.org's free plan sends scores late, and the pages say so. Set FOOTBALL_DATA_LIVE=true after paying for live scores.
  const late = !provider().pages && process.env.FOOTBALL_DATA_LIVE !== 'true';
  return { league: 'pl', simulated: false, late, source: provider().name, clubs: list, matches: ms, table: buildTable(list, ms, null, minus || {}), tableHome: buildTable(list, ms, 'home'), tableAway: buildTable(list, ms, 'away'), now: new Date().toISOString() };
}
const one = async (id) => { const s = scope(); const r = s && (await query(`SELECT data, page FROM score.pl_matches WHERE ${MINE} AND id = $3`, [...s, id])).rows[0]; return r ? { match: r.data, page: r.page } : null; };

/** Everyone in a match, from line-ups, events and player statistics. */
function people(m, page) {
  const out = new Map(), posOf = { G: 'GK', D: 'DEF', M: 'MID', F: 'FWD' }, end = m.finished ? 90 : Math.max(1, Math.min(m.elapsed || 1, 90));
  const add = (ext, name, side, pos) => {
    if (!ext) return null;
    if (!out.has(ext)) out.set(ext, { id: BASE + ext, ext, name, side, club: m[side], pos: posOf[pos] || null, on: null, off: null, minutes: 0, goals: 0, assists: 0, conceded: 0, saves: 0, pens_saved: 0, pens_missed: 0, yellow: 0, red: 0, own_goals: 0 });
    const p = out.get(ext); p.pos ||= posOf[pos] || null; return p;
  };
  for (const l of page.lineups || []) { l.xi.forEach((x) => { const p = add(x.ext, x.name, l.side, x.pos); p.on = 0; p.off = end; }); l.subs.forEach((x) => add(x.ext, x.name, l.side, x.pos)); }
  for (const x of page.players || []) add(x.ext, x.name, x.side, x.stats.games && x.stats.games.position);
  const against = { home: [], away: [] };
  for (const e of page.events || []) {
    const p = add(e.ext, e.player, e.club), a = add(e.assistExt, e.assist, e.club), type = String(e.type || '').toLowerCase(), d = String(e.detail || '').toLowerCase(), at = Math.min(e.min, 90);
    if (type === 'subst') {
      const [off, on] = p && p.on !== null && p.off === end && !(a && a.on !== null) ? [p, a] : [a, p]; // the feed does not say consistently who came on
      if (off) off.off = at; if (on) { on.on = at; on.off = end; }
    } else if (type === 'goal' && !d.includes('missed')) {
      if (d.includes('own')) { if (p) { p.own_goals++; against[p.side].push(at); } } else { if (p) p.goals++; if (a) a.assists++; against[e.club === 'home' ? 'away' : 'home'].push(at); }
    } else if (type === 'goal') { if (p) p.pens_missed++; } else if (type === 'card' && p) { if (/red|second/.test(d)) { p.red = 1; if (p.on !== null) p.off = at; } else p.yellow = 1; }
  }
  for (const p of out.values()) if (p.on !== null) { p.minutes = Math.max(1, p.off - p.on); p.conceded = against[p.side].filter((t) => t >= p.on && t <= p.off).length; }
  for (const x of page.players || []) {
    const p = out.get(x.ext), s = x.stats, g = s.goals || {}, pen = s.penalty || {};
    if (!p) continue;
    if (s.games && s.games.minutes) p.minutes = s.games.minutes;
    for (const [k, v] of [['goals', g.total], ['assists', g.assists], ['saves', g.saves], ['pens_saved', pen.saved], ['pens_missed', pen.missed]]) if (v != null) p[k] = v;
  }
  return [...out.values()].map((p) => ({ ...p, pos: p.pos || 'MID' }));
}

/* Season figures come from the saved matches, read again only when one of them changes */
let memo = { key: '' };
async function season() {
  const s = scope(); if (!s) return { stats: [], people: [] };
  const key = JSON.stringify([s, (await query(`SELECT MAX(changed) AS c, COUNT(*) AS n FROM score.pl_matches WHERE ${MINE} AND people IS NOT NULL`, s)).rows[0]]);
  if (memo.key === key) return memo;
  const by = new Map(), rows = (await query(`SELECT people FROM score.pl_matches WHERE ${MINE} AND people IS NOT NULL ORDER BY (data->>'kickoff')`, s)).rows;
  for (const { people: ps } of rows) for (const p of ps) {
    if (!by.has(p.id)) by.set(p.id, { id: p.id, apps: 0, minutes: 0, goals: 0, assists: 0, clean_sheets: 0, saves: 0, yellow: 0, red: 0 });
    const t = by.get(p.id); t.name = p.name; t.pos = p.pos; t.club = p.club; // the latest match knows best
    if (p.minutes > 0) t.apps++;
    if (p.minutes >= 60 && !p.conceded) t.clean_sheets++;
    for (const k of ['minutes', 'goals', 'assists', 'saves', 'yellow', 'red']) t[k] += p[k] || 0;
  }
  return (memo = { key, stats: [...by.values()] });
}
async function stats() {
  const p = provider(); if (!p) return [];
  return p.pages ? (await season()).stats : (await setting('pl:scorers')) || [];
}
async function squad(club) {
  const p = provider(); if (!p || !p.squad || !(await clubs()).some((c) => c.id === club)) return [];
  const k = `pl:squad:${club}`;
  if (await claim(`${k}:at`, 24 * 3600)) await p.squad(club).then((l) => save(k, l)).catch((e) => console.error('[pl]', e.message));
  const t = Object.fromEntries((await season()).stats.map((x) => [x.id, x])), order = ['GK', 'DEF', 'MID', 'FWD'];
  return ((await setting(k)) || []).map((x) => ({ ...x, status: 'a', apps: (t[x.id] || {}).apps || 0, goals: (t[x.id] || {}).goals || 0 }))
    .sort((a, b) => order.indexOf(a.pos) - order.indexOf(b.pos) || a.name.localeCompare(b.name));
}
/** Who scored in this season's earlier meetings of the two clubs. */
async function meetScorers(m) {
  const s = scope(), by = new Map();
  const rows = (await query(`SELECT people FROM score.pl_matches WHERE ${MINE} AND people IS NOT NULL AND (data->>'finished')::boolean AND (data->>'home')::int = ANY($3) AND (data->>'away')::int = ANY($3)`, [...s, [m.home, m.away]])).rows;
  for (const { people: ps } of rows) for (const p of ps) if (p.goals) { const t = by.get(p.id) || { id: p.id, name: p.name, club: p.club, goals: 0, matches: 0 }; t.goals += p.goals; t.matches++; by.set(p.id, t); }
  return [...by.values()].sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name));
}

/* ---------- Fetching ---------- */
/** True for one caller, once per so many seconds, also while two copies of the server run during a deployment. */
async function claim(key, seconds) {
  return (await query(`INSERT INTO score.settings VALUES ($1, to_jsonb(EXTRACT(EPOCH FROM NOW()))) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value
    WHERE (score.settings.value #>> '{}')::float < EXTRACT(EPOCH FROM NOW()) - $2 RETURNING 1`, [key, seconds])).rowCount > 0;
}
/** Let a failed job try again in five minutes instead of after its whole interval. */
const retrySoon = (key, seconds) => query(`UPDATE score.settings SET value = to_jsonb(EXTRACT(EPOCH FROM NOW()) - $2::float + 300) WHERE key = $1`, [key, seconds]);

async function put(m, page) {
  const [season_, source] = scope(), old = (await query('SELECT data FROM score.pl_matches WHERE id=$1 AND source=$2', [m.id, source])).rows[0];
  const was = old ? old.data : {};
  // A minute without its time would make the clock on the page jump, so they always travel together
  const data = { ...m, lineups: !!(page ? page.lineups.length : was.lineups), synced_at: new Date().toISOString(), finished_at: m.finished ? was.finished_at || (was.id && !was.finished ? new Date().toISOString() : new Date(+new Date(m.kickoff) + 2 * 3600e3).toISOString()) : null };
  const ps = page ? people(m, page).filter((p) => p.minutes > 0 || p.yellow || p.red).map(({ id, name, pos, club, minutes, goals, assists, conceded, saves, yellow, red }) => ({ id, name, pos, club, minutes, goals, assists, conceded, saves, yellow, red })) : null;
  await query(`INSERT INTO score.pl_matches (id, source, season, data, page, people, page_at) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb, CASE WHEN $5::jsonb IS NULL THEN NULL ELSE NOW() END)
    ON CONFLICT (id, source) DO UPDATE SET season=EXCLUDED.season, data=EXCLUDED.data, page=COALESCE(EXCLUDED.page, score.pl_matches.page), people=COALESCE(EXCLUDED.people, score.pl_matches.people), page_at=COALESCE(EXCLUDED.page_at, score.pl_matches.page_at),
      changed = CASE WHEN EXCLUDED.people IS NOT NULL THEN NOW() ELSE score.pl_matches.changed END`, [m.id, source, season_, JSON.stringify(data), page ? JSON.stringify(page) : null, ps ? JSON.stringify(ps) : null]);
}
async function syncSeason(p) {
  const year = seasonOf(), r = await p.season(year);
  if (!r.matches.length) return; // the new season's schedule is not out yet
  for (const c of r.clubs) { const [, a, b] = kit(c.name); await query(`INSERT INTO score.pl_clubs (id, source, season, name, short, color, color2, logo) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (id, source) DO UPDATE SET season=EXCLUDED.season, name=EXCLUDED.name, logo=EXCLUDED.logo, color=EXCLUDED.color, color2=EXCLUDED.color2`, [c.id, p.name, year, c.name, c.name.slice(0, 3).toUpperCase(), a, b, c.logo]); }
  for (const m of r.matches) await put(m, null);
  // Points taken away by the league show up as a gap between its table and the results
  const mine = Object.fromEntries(buildTable(r.clubs, r.matches.filter((m) => m.finished)).map((x) => [x.club, x])), minus = {};
  for (const o of await p.points(year)) { const x = mine[o.club]; if (x && x.p === o.p && x.pts > o.pts) minus[o.club] = x.pts - o.pts; }
  await save('pl:minus', minus);
  if (p.scorers) await p.scorers(year).then((l) => save('pl:scorers', l)).catch((e) => console.error('[pl] scorers:', e.message)); // not on every plan
}
const PLAYING = `NOT (data->>'finished')::boolean AND data->>'status' NOT IN ('PST','CANC','ABD') AND (data->>'kickoff')::timestamptz BETWEEN NOW() - INTERVAL '5 hours' AND NOW() + INTERVAL '75 minutes'`;
async function step(p) {
  const s = scope(), LIST = 3 * 3600;
  // The whole schedule every 3 hours: new dates, postponements and anything missed
  if (await claim(`pl:season:${p.name}`, LIST)) { try { await syncSeason(p); } catch (e) { await retrySoon(`pl:season:${p.name}`, LIST); throw e; } }
  const on = (await query(`SELECT id FROM score.pl_matches WHERE ${MINE} AND ${PLAYING} ORDER BY id LIMIT 20`, s)).rows.map((r) => r.id);
  if (on.length && await claim('pl:live', Math.max(15, Number(process.env.PL_LIVE_SECONDS) || p.liveSeconds) - 2)) {
    if (p.pages) for (const x of await p.matches(on)) await put(x.match, x.page);
    else { const want = new Set(on); for (const m of (await p.season(seasonOf())).matches) if (want.has(m.id)) await put(m, null); }
  }
  // Finished matches without details, and each match once more half an hour later, when figures are final
  if (p.pages && await claim('pl:fill', 20)) {
    const due = (await query(`SELECT id FROM score.pl_matches WHERE ${MINE} AND (data->>'finished')::boolean AND (page_at IS NULL OR page_at < LEAST(NOW(), (data->>'finished_at')::timestamptz + INTERVAL '30 minutes')
      AND NOW() > (data->>'finished_at')::timestamptz + INTERVAL '30 minutes') ORDER BY (data->>'kickoff') DESC LIMIT 20`, s)).rows.map((r) => r.id);
    if (due.length) {
      try { for (const x of await p.matches(due)) await put(x.match, x.page); } catch (e) { await retrySoon('pl:fill', 20); throw e; }
      await query('UPDATE score.pl_matches SET page_at=NOW() WHERE source=$1 AND id = ANY($2)', [p.name, due]); // also those the service does not know, so they are not asked for again and again
    }
  }
}
function start() {
  const p = provider();
  if (!p) return console.log('Premier League: off (no API_FOOTBALL_KEY or FOOTBALL_DATA_KEY)');
  console.log(`Premier League: on, from ${p.name}`);
  const loop = async () => { try { await step(p); } catch (e) { console.error('[pl]', e.message); } setTimeout(loop, 5000); };
  return loop();
}
/** What makes open pages reload: not every tick of the clock. */
const mark = (m) => JSON.stringify([m.hs, m.as, m.status, m.finished, m.kickoff, m.lineups, m.started && !m.finished ? Math.floor((m.elapsed || 0) / 3) : 0]);
module.exports = { isPl, clubs, matches, recent, home, one, people, stats, squad, meetScorers, start, step, mark, on: () => !!provider() };
