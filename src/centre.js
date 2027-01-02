// Everything the match page shows, from one place. Simulated matches are filled in by sim.js; real matches show only
// what the feed sent, and anything it did not send is left out rather than made up.
const { query } = require('./db');
const D = require('./data');
const sim = require('./sim');
const { rate } = require('./ratings');
const EPL = require('./pl');

// Player of the match voting closes 30 minutes after full time; 1 minute after a simulated match is simulated
const POLL_MINUTES = 30, POLL_MINUTES_SIMULATED = 1;

async function people(m) {
  // to_jsonb: works whether or not Fantasy has added these columns yet
  return (await query(`SELECT p.id, p.name, p.position AS pos, p.club_id AS club, p.price::float AS price, p.status, p.ext_id AS ext,
      to_jsonb(p)->>'reason' AS reason, (to_jsonb(p)->>'chance')::int AS chance,
      (to_jsonb(p)->>'bench_gw')::int AS bench_gw,
      NOT (${D.IN_GAME}) AS gone, p.price::float AS fprice, s.points AS fpts,
      s.minutes, s.goals, s.assists, s.goals_conceded AS conceded, s.saves, s.pens_saved, s.pens_missed, s.yellow, s.red, s.own_goals
    FROM public.players p LEFT JOIN public.player_stats s ON s.player_id = p.id AND s.fixture_id = $1
    WHERE (p.club_id IN ($2,$3) AND ${D.SHOWN_PLAYER}) OR s.id IS NOT NULL ORDER BY p.id`, [m.id, m.home, m.away])).rows;
}

/** Feed events in our shape. The feed names players, so match them within this game. */
function realEvents(m, raw, squad, lineups) {
  const find = (name, side) => name && squad.find((p) => p.name === name && p.club === (side === 'home' ? m.home : m.away)) || squad.find((p) => name && p.name === name);
  const on = new Set(lineups.flatMap((l) => l.xi.map((p) => p.name)));
  const out = [];
  for (const e of raw) {
    const type = String(e.type || '').toLowerCase(), d = e.detail || '', p = find(e.player, e.club), base = { side: e.club, min: e.min, extra: e.extra || 0, pid: p ? p.id : null, name: e.player || null };
    if (type === 'goal') out.push({ ...base, kind: /missed/i.test(d) ? 'penmiss' : /own/i.test(d) ? 'own' : /penalty/i.test(d) ? 'pen' : 'goal', assist: (find(e.assist, e.club) || {}).id || null, assistName: e.assist || null });
    else if (type === 'card') out.push({ ...base, kind: /red|second/i.test(d) ? 'red' : 'yellow' });
    else if (type === 'var') out.push({ ...base, kind: 'var', text: d });
    else if (type === 'subst') {
      // The feed does not say consistently who came on, but only one of the two was on the pitch
      const [off, inn] = on.has(e.assist) && !on.has(e.player) ? [e.assist, e.player] : [e.player, e.assist];
      on.delete(off); on.add(inn);
      out.push({ ...base, kind: 'sub', pid: null, name: null, out: (find(off, e.club) || {}).id || null, outName: off, in: (find(inn, e.club) || {}).id || null, inName: inn });
    }
  }
  // Own goals may be listed under either club: use the reading that adds up to the score
  const goals = (flip) => out.filter((e) => ['goal', 'pen', 'own'].includes(e.kind)).filter((e) => (e.kind === 'own' && flip ? e.side !== 'home' : e.side === 'home')).length;
  if (goals(false) !== m.hs && goals(true) === m.hs) out.filter((e) => e.kind === 'own').forEach((e) => { e.side = e.side === 'home' ? 'away' : 'home'; });
  return out;
}

const num = (v) => (v == null ? undefined : Number(String(v).replace('%', '')));
const STAT = [['Ball Possession', 'Possession', '%'], ['expected_goals', 'Expected goals (xG)'], ['Total Shots', 'Shots'], ['Shots on Goal', 'Shots on target'], ['Corner Kicks', 'Corners'], ['Total passes', 'Passes'], ['Passes %', 'Pass accuracy', '%'], ['Goalkeeper Saves', 'Saves'], ['Fouls', 'Fouls'], ['Offsides', 'Offsides'], ['Yellow Cards', 'Yellow cards'], ['Red Cards', 'Red cards']];
function realPlayerStats(s) {
  const o = { shots: num(s.shots?.total), onTarget: num(s.shots?.on), passes: num(s.passes?.total), passAcc: undefined, keyPasses: num(s.passes?.key), tackles: num(s.tackles?.total), interceptions: num(s.tackles?.interceptions), duelsWon: num(s.duels?.won), dribbles: num(s.dribbles?.success), fouls: num(s.fouls?.committed), offsides: num(s.offsides) };
  const a = num(s.passes?.accuracy); // sometimes a percentage, sometimes a count
  if (a != null && o.passes) o.passAcc = String(s.passes.accuracy).includes('%') || a > o.passes ? a : Math.round((a / o.passes) * 100);
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && !Number.isNaN(v)));
}

function commentary(m, clubs, events, shots, name) {
  const h = clubs[m.home].name, a = clubs[m.away].name, side = (s) => (s === 'home' ? h : a);
  const list = []; let hs = 0, as = 0;
  const at = (e) => e.min * 100 + (e.extra || 0);
  if (m.started) list.push({ k: 0, min: null, kind: 'whistle', text: `Kick-off: ${h} v ${a}.` });
  for (const e of [...events].sort((x, y) => at(x) - at(y))) {
    const who = name(e.pid) || e.name, score = () => `${h} ${hs}–${as} ${a}.`;
    if (['goal', 'pen', 'own'].includes(e.kind)) { if (e.side === 'home') hs++; else as++; e.score = [hs, as]; }
    const as_ = name(e.assist) || e.assistName, inn = name(e.in) || e.inName, out = name(e.out) || e.outName;
    const text = { goal: `Goal! ${who || side(e.side)} scores for ${side(e.side)}${as_ ? `, set up by ${as_}` : ''}. `, pen: `Goal! ${who || side(e.side)} scores a penalty for ${side(e.side)}. `, own: `Own goal${who ? ` by ${who}` : ''}. It counts for ${side(e.side)}. `,
      penmiss: `${who || side(e.side)} misses a penalty.`, yellow: `Yellow card for ${who || side(e.side)}${who ? ` (${side(e.side)})` : ''}.`, red: `Red card! ${who || 'A player'} is sent off. ${side(e.side)} are a player down.`,
      sub: `Substitution, ${side(e.side)}: ${inn || 'a substitute'} comes on${out ? ` for ${out}` : ''}.`, var: `VAR check, ${side(e.side)}: ${e.text || 'decision reviewed'}.` }[e.kind];
    list.push({ k: at(e), min: e.min, extra: e.extra, kind: e.kind, side: e.side, text: text + (e.score ? score() : '') });
  }
  for (const s of shots || []) list.push({ k: s.min * 100, min: s.min, kind: 'shot', side: s.side, text: s.saved ? `${name(s.pid)} shoots for ${side(s.side)}, and the keeper saves.` : `${name(s.pid)} shoots for ${side(s.side)}, off target.` });
  const goalsFirst = events.filter((e) => e.score && e.min <= 45).at(-1);
  const ht = events.filter((e) => e.score && e.min <= 45).sort((x, y) => at(x) - at(y)).at(-1) || goalsFirst;
  const first = m.started && (m.finished || m.status === 'HT' || m.status === '2H' || (m.elapsed || 0) > 45);
  const half = ht ? ht.score : [0, 0];
  if (first) list.push({ k: 4599, min: null, kind: 'whistle', text: `Half-time: ${h} ${half[0]}–${half[1]} ${a}.` });
  if (m.finished) list.push({ k: 99999, min: null, kind: 'whistle', text: `Full time: ${h} ${m.hs}–${m.as} ${a}.` });
  return { half: first ? half : null, list: list.sort((x, y) => y.k - x.k).map(({ k, ...x }) => x) };
}

const media = async (names) => (await query(`SELECT id, title, image_url AS image, video_url AS video, category, created_at AS at FROM public.news
    WHERE category <> 'fantasy' AND ((title || ' ' || body) ILIKE '%' || $1 || '%' OR (title || ' ' || body) ILIKE '%' || $2 || '%')
    ORDER BY (title || ' ' || body) ILIKE '%' || $1 || '%' AND (title || ' ' || body) ILIKE '%' || $2 || '%' DESC, created_at DESC LIMIT 12`, names)).rows;

/** Who scored in this season's earlier meetings of the two clubs. */
const meetScorers = async (m) => (await query(`SELECT p.id, p.name, s_club.club_id AS club, SUM(s.goals)::int AS goals, COUNT(DISTINCT f.id)::int AS matches
    FROM public.fixtures f JOIN public.player_stats s ON s.fixture_id = f.id AND s.goals > 0 JOIN public.players p ON p.id = s.player_id
    CROSS JOIN LATERAL (SELECT p.club_id) s_club
    WHERE f.finished AND ${D.SHOWN} AND ${D.IN_GAME} AND f.home_club_id IN ($1,$2) AND f.away_club_id IN ($1,$2) GROUP BY p.id, p.name, s_club.club_id ORDER BY goals DESC, p.name`, [m.home, m.away])).rows;

/** Line-ups Fantasy confirmed for a simulated match (players by our own ids). */
function confirmed(detail) {
  const ls = (detail.lineups || []).filter((l) => l.xi && l.xi.length && l.xi[0].id);
  if (ls.length < 2) return null;
  const out = {};
  for (const l of ls) {
    const rows = {}; l.xi.forEach((p) => { (rows[p.grid.split(':')[0]] ||= []).push(p.id); });
    out[l.side] = { rows: Object.keys(rows).sort((a, b) => a - b).map((k) => rows[k]), formation: l.formation, subs: l.subs.map((p) => p.id), coach: l.coach };
  }
  return out;
}
/** The club's eleven in its last match before this one. */
async function lastEleven(club, m) {
  const f = (await query(`SELECT f.id, f.home_club_id = $1 AS home, to_jsonb(f)->'detail' AS detail FROM public.fixtures f
    WHERE (f.home_club_id = $1 OR f.away_club_id = $1) AND f.kickoff < $2 AND f.id <> $3 AND ${D.SHOWN} AND (f.finished OR to_jsonb(f)->'detail' ? 'lineups')
    ORDER BY f.kickoff DESC LIMIT 1`, [club, m.kickoff, m.id])).rows[0];
  if (!f) return null;
  const c = f.detail && confirmed(f.detail), l = c && c[f.home ? 'home' : 'away'];
  if (l) return { ids: l.rows.flat(), formation: l.formation };
  const ids = (await query(`SELECT s.player_id FROM public.player_stats s JOIN public.players p ON p.id = s.player_id
    WHERE s.fixture_id = $1 AND p.club_id = $2 AND s.minutes > 0 ORDER BY s.minutes DESC, p.price DESC LIMIT 11`, [f.id, club])).rows.map((r) => r.player_id);
  return ids.length ? { ids, formation: null } : null;
}

/** Events, line-ups and figures of a real match, as the feed sent them. */
function fromFeed(m, raw, all, detail) {
  const ls = detail.lineups || [], byExt = Object.fromEntries(all.filter((p) => p.ext).map((p) => [p.ext, p]));
  const lineups = {}, extra = {}; let stats = [];
  const events = realEvents(m, raw, all, ls);
  for (const l of ls) {
    const known = l.xi.map((p) => ({ ...p, id: (byExt[p.ext] || {}).id })).filter((p) => p.id), rows = {};
    const letter = { G: 0, D: 1, M: 2, F: 3 };
    known.forEach((p) => { const k = p.grid ? Number(p.grid.split(':')[0]) : letter[p.pos] ?? 2; (rows[k] ||= []).push(p); });
    lineups[l.side] = { formation: l.formation, coach: l.coach, subs: l.subs.map((p) => (byExt[p.ext] || {}).id).filter(Boolean),
      rows: Object.keys(rows).sort((x, y) => x - y).map((k) => rows[k].sort((x, y) => Number((x.grid || '0:0').split(':')[1]) - Number((y.grid || '0:0').split(':')[1])).map((p) => p.id)) };
    [...l.xi, ...l.subs].forEach((p) => { const q = byExt[p.ext]; if (q) extra[q.id] = { num: p.num }; });
  }
  for (const p of detail.players || []) { const q = byExt[p.ext]; if (q) extra[q.id] = { ...extra[q.id], stats: realPlayerStats(p.stats) }; }
  const sh = Object.fromEntries((detail.stats || []).map((s) => [s.side, s.items]));
  if (sh.home && sh.away) stats = STAT.filter(([k]) => sh.home[k] != null || sh.away[k] != null).map(([k, n, u]) => [n, num(sh.home[k]) || 0, num(sh.away[k]) || 0, u].filter((v) => v !== undefined));
  return { events, lineups, stats, extra };
}
const byRating = (a, b) => b.rating.total - a.rating.total || b.goals - a.goals || b.assists - a.assists || b.minutes - a.minutes || a.name.localeCompare(b.name);
const inOrder = (events) => events.sort((a, b) => a.min - b.min || (a.extra || 0) - (b.extra || 0));

/** A Premier League match: the same page, from what the data service sent. What it never sends is null, and the page leaves it out. */
async function plCentre(id) {
  const r = await EPL.one(id); if (!r) return null;
  const m = r.match, page = r.page || { events: [], lineups: [], stats: [], players: [] }, all = EPL.people(m, page);
  const clubs = Object.fromEntries((await EPL.clubs()).map((c) => [c.id, c]));
  // One name per player: the feed shortens names in some lists and not in others
  const name = Object.fromEntries(all.map((p) => [p.ext, p.name])), raw = page.events.map((e) => ({ ...e, player: name[e.ext] || e.player, assist: name[e.assistExt] || e.assist }));
  const { events, lineups, stats, extra } = fromFeed(m, raw, all, page);
  const told = commentary(m, clubs, events, [], (pid) => (all.find((p) => p.id === pid) || {}).name);
  const players = all.map(({ ext, side, on, off, ...p }) => {
    const q = { ...p, ...extra[p.id] }, home = p.club === m.home;
    return { ...q, fantasy: null, avg: null, rating: m.started && r.page ? rate(q, { scored: (home ? m.hs : m.as) || 0, conceded: (home ? m.as : m.hs) || 0 }) : null };
  });
  const top = players.filter((p) => p.rating).sort(byRating)[0];
  return { league: 'pl', basic: !r.page && m.started, match: m, motm: top ? { id: top.id, final: !!m.finished } : null, simulated: false, players, lineups, events: inOrder(events), half: r.page ? told.half : null,
    commentary: r.page ? told.list : [], stats, momentum: null, absent: [], scorers: await EPL.meetScorers(m), media: await media([clubs[m.home].name, clubs[m.away].name]) };
}

/** Events and line-ups without the given players: goals, cards and changes stay, so they still agree with the score and figures. */
function withoutPlayers(gone, events, lineups) {
  const A = 'A player', keep = (id) => !gone.has(id);
  return {
    events: events.filter((e) => e.kind !== 'sub' || !(gone.has(e.in) && (e.out == null || gone.has(e.out)))).map((e) => {
      const x = { ...e };
      if (gone.has(e.pid)) Object.assign(x, { pid: null, name: ['goal', 'own'].includes(e.kind) ? null : A });
      if (gone.has(e.assist)) Object.assign(x, { assist: null, assistName: null });
      if (gone.has(e.in)) Object.assign(x, { in: null, inName: A });
      if (gone.has(e.out)) Object.assign(x, { out: null, outName: A });
      return x;
    }),
    lineups: Object.fromEntries(Object.entries(lineups).map(([s, l]) => [s, { ...l, rows: l.rows.map((r) => r.filter(keep)), subs: l.subs.filter(keep) }])),
  };
}

/**
 * A match an admin enters live in Fantasy (src/live.js there). Everything was worked out from the entries; the commentary has marks
 * where names belong: {home}, {away} and {p12} for player 12.
 */
function fromLive(m, live, clubs, lineups, all) {
  const names = Object.fromEntries(all.filter((p) => !p.gone).map((p) => [p.id, p.name]));
  const fill = (t) => t.replace(/\{(home|away|p(\d+))\}/g, (_, k, pid) => (pid ? names[pid] || 'A player' : clubs[m[k]].name));
  return { lineups, events: live.events.map((e) => ({ ...e })), stats: live.stats, told: { half: live.half, list: live.commentary.map((c) => ({ ...c, text: fill(c.text) })) },
    extra: Object.fromEntries(Object.entries(live.players || {}).map(([pid, { on, off, ...stats }]) => [pid, { stats, ...(on == null ? {} : { on, off }) }])) };
}

async function centre(id, { lite = false } = {}) {
  if (EPL.isPl(id)) return plCentre(id);
  const m = await D.oneMatch(id);
  if (!m) return null;
  let [all, clubList, simulated, scorers] = await Promise.all([people(m), D.clubs(), D.simulated(), lite ? [] : meetScorers(m)]);
  const clubs = Object.fromEntries(clubList.map((c) => [c.id, c])), detail = m.detail || {}, raw = m.events || [];
  const news = lite ? [] : await media([clubs[m.home].name, clubs[m.away].name]);
  delete m.detail; delete m.events;
  const played = all.filter((p) => p.minutes > 0);
  let events = [], lineups = {}, stats = [], momentum = null, shots = [], extra = {}, entered = null;
  const live = detail.live, named = confirmed(detail);
  if (named && simulated) for (const s of ['home', 'away']) named[s].coach ||= sim.coach(m[s]);
  if (live) {
    entered = fromLive(m, live, clubs, named || {}, all);
    ({ events, lineups, stats, extra } = entered);
  } else if (!m.started && (simulated || named)) {
    if (named) lineups = named;
    else for (const s of ['home', 'away']) lineups[s] = sim.expected(all.filter((p) => p.club === m[s]), m[s], m.gw, await lastEleven(m[s], m));
  } else if (simulated && !raw.length) {
    const g = sim.play(m, played, named || {});
    ({ events, stats, momentum, shots } = g);
    for (const s of ['home', 'away']) { const { rows, formation, subs, coach, ps } = g.sides[s]; lineups[s] = { rows, formation, subs: named ? named[s].subs : subs, coach }; ps.forEach((p) => { extra[p.id] = { stats: p.stats, heat: p.heat, on: p.on, off: p.off }; }); }
  } else {
    ({ events, lineups, stats, extra } = fromFeed(m, raw, all, detail));
  }
  // Players taken out of the game still shaped the result above, but nothing below shows them
  const gone = new Set(all.filter((p) => p.gone).map((p) => p.id));
  all = all.filter((p) => !p.gone);
  const here = new Set(all.map((p) => p.id)); // an unused substitute who left the game is only known from the line-up
  for (const l of Object.values(lineups)) for (const x of [...l.rows.flat(), ...l.subs]) if (!here.has(x)) gone.add(x);
  if (gone.size) {
    shots = shots.filter((s) => !gone.has(s.pid));
    ({ events, lineups } = withoutPlayers(gone, events, lineups));
  }
  // Simulated players get shirt numbers too
  if (simulated) for (const c of [m.home, m.away]) { const no = require('./bio').numbers(all.filter((p) => p.club === c)); for (const [pid, n] of Object.entries(no)) extra[pid] = { ...extra[pid], num: extra[pid]?.num ?? n }; }
  const nameOf = (pid) => (all.find((p) => p.id === pid) || {}).name;
  const told = entered ? entered.told : commentary(m, clubs, events, shots, nameOf);
  const inLineup = new Set(Object.values(lineups).flatMap((l) => [...l.rows.flat(), ...l.subs]));
  const players = all.filter((p) => p.minutes > 0 || inLineup.has(p.id)).map((p) => {
    const q = { id: p.id, name: p.name, pos: p.pos, club: p.club, ...extra[p.id] };
    for (const k of ['minutes', 'goals', 'assists', 'conceded', 'saves', 'pens_saved', 'pens_missed', 'yellow', 'red', 'own_goals']) q[k] = p[k] || 0;
    const home = p.club === m.home;
    q.rating = m.started ? rate(q, { scored: (home ? m.hs : m.as) || 0, conceded: (home ? m.as : m.hs) || 0 }) : null;
    q.fantasy = { price: p.fprice, points: p.minutes > 0 || p.fpts ? p.fpts : null };
    return q;
  });
  /* For the line-up filters: details, market value and season average going into this match */
  const S = require('./store'), B = require('./bio');
  const before = await S.form(players.map((p) => p.id), m.kickoff), year = simulated ? await S.seasonStart() : null, names = clubList.map((c) => c.name);
  for (const q of players) {
    const list = before[q.id] || [];
    q.avg = list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 100) / 100 : null;
    if (!simulated) continue;
    const b = B.bio({ id: q.id, pos: q.pos, price: all.find((p) => p.id === q.id).fprice }, clubs[q.club].name, names, year);
    const born = new Date(`${b.dob}T00:00:00Z`), at = new Date(m.kickoff);
    q.bio = { nationality: b.nationality, height: b.height, age: at.getUTCFullYear() - born.getUTCFullYear() - (at < new Date(Date.UTC(at.getUTCFullYear(), born.getUTCMonth(), born.getUTCDate())) ? 1 : 0), value: S.value(b.baseValue, list) };
  }
  if (m.finished && !lite) S.record({ match: m, players }).catch((e) => console.error('[ratings]', e.message));
  const out = all.filter((p) => ['i', 's', 'u', 'd'].includes(p.status)).map((p) => ({ id: p.id, name: p.name, pos: p.pos, club: p.club, status: p.status, reason: p.reason, chance: p.chance }));
  // Top-rated player: a star during the match, man of the match at full time.
  // Level ratings go to more goals, then assists, then minutes played.
  const top = players.filter((p) => p.rating).sort(byRating)[0];
  const motm = top ? { id: top.id, final: !!m.finished } : null;
  return { match: m, motm, simulated, entered: !!entered, players, lineups, events: inOrder(events), half: told.half, commentary: told.list, stats, momentum, absent: m.finished ? [] : out, scorers, media: news };
}

/* ---------- Player of the match ---------- */
async function pollTimes(id) {
  const pl = EPL.isPl(id) && await EPL.one(id);
  if (EPL.isPl(id) && !(pl && pl.page)) return pl ? { state: 'none', closes: null } : null; // no players to choose from
  const m = pl ? { ...pl.match, now: new Date() } : (await query(`SELECT f.started, f.finished, f.finished_at, f.status, COALESCE(to_jsonb(f)->'detail' ? 'live', FALSE) AS entered, NOW() AS now FROM public.fixtures f WHERE f.id = $1 AND ${D.SHOWN}`, [id])).rows[0];
  if (!m) return null;
  // Without a finishing time we cannot tell when to close, so stay closed
  const mins = !pl && !m.entered && (await D.simulated()) ? POLL_MINUTES_SIMULATED : POLL_MINUTES;
  const closes = m.finished ? new Date(m.finished_at ? +new Date(m.finished_at) + mins * 60000 : 0) : null;
  const off = ['PST', 'CANC', 'ABD'].includes(m.status);
  return { state: off ? 'none' : !m.started ? 'soon' : closes && closes <= m.now ? 'closed' : 'open', closes };
}
async function plResults(id) {
  const r = await EPL.one(id), by = Object.fromEntries(EPL.people(r.match, r.page).map((p) => [p.id, p]));
  return (await query('SELECT player_id AS id, COUNT(*)::int AS votes FROM score.votes WHERE fixture_id=$1 GROUP BY 1 ORDER BY votes DESC', [id])).rows.filter((v) => by[v.id]).map((v) => ({ ...v, name: by[v.id].name, club: by[v.id].club }));
}
async function poll(id, voter) {
  const t = await pollTimes(id); if (!t) return null;
  const total = (await query('SELECT COUNT(*)::int n FROM score.votes WHERE fixture_id=$1', [id])).rows[0].n;
  const mine = voter ? (await query('SELECT player_id FROM score.votes WHERE fixture_id=$1 AND voter=$2', [id, voter])).rows[0] : null;
  const res = t.state === 'closed' ? EPL.isPl(id) ? await plResults(id) : (await query(`SELECT v.player_id AS id, p.name, p.club_id AS club, COUNT(*)::int AS votes FROM score.votes v JOIN public.players p ON p.id=v.player_id WHERE v.fixture_id=$1 AND ${D.IN_GAME} GROUP BY 1,2,3 ORDER BY votes DESC, p.name`, [id])).rows : null;
  return { ...t, total, mine: mine ? mine.player_id : null, results: res };
}
async function vote(id, player, voter) {
  const t = await pollTimes(id);
  if (!t) return { status: 404, error: 'Match not found.' };
  if (t.state !== 'open') return { status: 409, error: t.state === 'soon' ? 'Voting opens at kick-off.' : 'Voting has closed.' };
  const pl = EPL.isPl(id) && await EPL.one(id);
  const ok = pl ? EPL.people(pl.match, pl.page).some((p) => p.id === player && p.minutes > 0) : (await query(`SELECT 1 FROM public.player_stats s JOIN public.players p ON p.id=s.player_id WHERE s.fixture_id=$1 AND p.id=$2 AND s.minutes > 0 AND ${D.IN_GAME}`, [id, player])).rowCount;
  if (!ok) return { status: 400, error: 'Choose a player who played in this match.' };
  await query('INSERT INTO score.votes (fixture_id, voter, player_id) VALUES ($1,$2,$3) ON CONFLICT (fixture_id, voter) DO UPDATE SET player_id=EXCLUDED.player_id, at=NOW()', [id, voter, player]);
  return { status: 200 };
}
module.exports = { withoutPlayers, centre, poll, vote, media };
