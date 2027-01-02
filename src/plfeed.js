// English Premier League data services. Each adapter returns the same plain shapes, so the rest of the app does not
// care which one is in use. Keys come from the environment and are never stored or logged.
//   API_FOOTBALL_KEY   api-sports.io, paid plan (its free plan has no current season): scores, scorers, cards, line-ups, statistics
//   FOOTBALL_DATA_KEY  football-data.org: fixtures, scores and table; free with delayed scores, live on a paid plan
const BASE = 1e9; // Premier League ids start here, so they never meet Fantasy's own ids
const isPl = (id) => id >= BASE;
const AF = process.env.API_FOOTBALL_BASE || 'https://v3.football.api-sports.io';
const FD = process.env.FOOTBALL_DATA_BASE || 'https://api.football-data.org/v4';
const FINISHED = new Set(['FT', 'AET', 'PEN', 'AWD', 'WO']);
const LIVE = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'SUSP', 'INT', 'LIVE']);

/** Seasons run from August to May and are named by the year they start in. */
const seasonOf = (d = new Date()) => d.getUTCFullYear() - (d.getUTCMonth() < 6 ? 1 : 0);

async function get(url, headers) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${new URL(url).hostname} answered ${r.status}`);
  return r.json();
}

/* ---------- API-Football ---------- */
async function af(path, params) {
  const b = await get(`${AF}${path}?${new URLSearchParams(params)}`, { 'x-apisports-key': process.env.API_FOOTBALL_KEY });
  const errs = Object.values(b.errors || {});
  if (errs.length) throw new Error(`api-football ${path}: ${errs.join('; ')}`);
  return b.response || [];
}
const sideOf = (it, t) => (t && t.id === it.teams.home.id ? 'home' : 'away');
function afMatch(it) {
  const st = it.fixture.status.short, finished = FINISHED.has(st), started = finished || LIVE.has(st);
  return { id: BASE + it.fixture.id, gw: Number((String(it.league.round || '').match(/(\d+)\s*$/) || [])[1]) || 0, home: BASE + it.teams.home.id, away: BASE + it.teams.away.id,
    kickoff: new Date(it.fixture.date).toISOString(), venue: (it.fixture.venue && it.fixture.venue.name) || null, hs: started ? it.goals.home ?? 0 : null, as: started ? it.goals.away ?? 0 : null,
    started, finished, status: st, elapsed: it.fixture.status.elapsed ?? null };
}
/** Events and line-ups in the shape Fantasy saves, so the match page reads both leagues the same way. */
function afPage(it) {
  const man = ({ player: p }) => ({ ext: p.id, name: p.name, num: p.number, pos: p.pos, grid: p.grid });
  return {
    events: (it.events || []).map((e) => ({ min: e.time.elapsed, extra: e.time.extra, club: sideOf(it, e.team), type: e.type, detail: e.detail,
      player: e.player && e.player.name, ext: e.player && e.player.id, assist: e.assist && e.assist.name, assistExt: e.assist && e.assist.id })),
    lineups: (it.lineups || []).filter((l) => (l.startXI || []).length).map((l) => ({ side: sideOf(it, l.team), formation: l.formation || null, coach: (l.coach && l.coach.name) || null,
      xi: l.startXI.filter((x) => x.player && x.player.id).map(man), subs: (l.substitutes || []).filter((x) => x.player && x.player.id).map(man) })),
    stats: (it.statistics || []).map((t) => ({ side: sideOf(it, t.team), items: Object.fromEntries((t.statistics || []).map((s) => [s.type, s.value])) })),
    players: (it.players || []).flatMap((t) => (t.players || []).map((p) => ({ ext: p.player.id, name: p.player.name, side: sideOf(it, t.team), stats: (p.statistics && p.statistics[0]) || {} }))),
  };
}
const POSN = { Goalkeeper: 'GK', Defender: 'DEF', Midfielder: 'MID', Attacker: 'FWD' };
const apiFootball = {
  name: 'api-football', liveSeconds: 30, pages: true,
  async season(season) {
    const list = await af('/fixtures', { league: 39, season });
    const clubs = new Map();
    for (const it of list) for (const t of [it.teams.home, it.teams.away]) clubs.set(t.id, { id: BASE + t.id, name: t.name, logo: t.logo || null });
    return { clubs: [...clubs.values()], matches: list.map(afMatch) };
  },
  /** Up to 20 matches per request, each with events, line-ups and statistics. */
  async matches(ids) {
    return (await af('/fixtures', { ids: ids.map((x) => x - BASE).join('-') })).map((it) => ({ match: afMatch(it), page: afPage(it) }));
  },
  async points(season) {
    const r = await af('/standings', { league: 39, season });
    return ((r[0] && r[0].league.standings[0]) || []).map((x) => ({ club: BASE + x.team.id, p: x.all.played, pts: x.points }));
  },
  async squad(club) {
    const r = await af('/players/squads', { team: club - BASE });
    return ((r[0] && r[0].players) || []).map((p) => ({ id: BASE + p.id, name: p.name, pos: POSN[p.position] || 'MID' }));
  },
};

/* ---------- football-data.org ---------- */
const fd = (path) => get(`${FD}${path}`, { 'X-Auth-Token': process.env.FOOTBALL_DATA_KEY });
const FDS = { SCHEDULED: 'NS', TIMED: 'NS', IN_PLAY: 'LIVE', LIVE: 'LIVE', PAUSED: 'HT', EXTRA_TIME: 'ET', PENALTY_SHOOTOUT: 'P', FINISHED: 'FT', AWARDED: 'AWD', POSTPONED: 'PST', SUSPENDED: 'SUSP', CANCELLED: 'CANC' };
// football-data.org's short names cut these two in an odd place.
const NAMES = { 'Brighton Hove': 'Brighton', Nottingham: 'Nottingham Forest' };
const plain = (n) => {
  const name = String(n || '').replace(/^AFC /, '').replace(/ A?FC$/, '');
  return NAMES[name] || name;
};
function fdMatch(m) {
  const st = FDS[m.status] || 'NS', finished = FINISHED.has(st), started = finished || LIVE.has(st), ft = (m.score && m.score.fullTime) || {};
  return { id: BASE + m.id, gw: m.matchday || 0, home: BASE + m.homeTeam.id, away: BASE + m.awayTeam.id, kickoff: new Date(m.utcDate).toISOString(), venue: m.venue || null,
    hs: started ? ft.home ?? 0 : null, as: started ? ft.away ?? 0 : null, started, finished, status: st, elapsed: m.minute == null ? null : Number(m.minute) || null };
}
const ROLE = { Offence: 'Forward', Defence: 'Defender', Midfield: 'Midfielder' };
/** One line of the scorers list. What the service leaves out about a player is null. */
const fdScorer = (s) => ({ id: BASE + s.player.id, name: s.player.name, pos: '', club: BASE + s.team.id, apps: s.playedMatches || 0, minutes: 0, goals: s.goals || 0, assists: s.assists || 0,
  clean_sheets: 0, saves: 0, yellow: 0, red: 0, penalties: s.penalties ?? null, role: ROLE[s.player.position || s.player.section] || s.player.position || s.player.section || null,
  nationality: s.player.nationality || null, born: s.player.dateOfBirth || null, number: s.player.shirtNumber ?? null });
const footballData = {
  name: 'football-data', liveSeconds: 60, pages: false,
  async season(season) {
    const list = (await fd(`/competitions/PL/matches?season=${season}`)).matches || [];
    const clubs = new Map();
    for (const m of list) for (const t of [m.homeTeam, m.awayTeam]) if (t && t.id) clubs.set(t.id, { id: BASE + t.id, name: plain(t.shortName || t.name), logo: t.crest || null });
    return { clubs: [...clubs.values()], matches: list.filter((m) => m.homeTeam.id && m.awayTeam.id).map(fdMatch) };
  },
  async points(season) {
    const t = ((await fd(`/competitions/PL/standings?season=${season}`)).standings || []).find((x) => x.type === 'TOTAL');
    return ((t && t.table) || []).map((x) => ({ club: BASE + x.team.id, p: x.playedGames, pts: x.points }));
  },
  async scorers(season) {
    return ((await fd(`/competitions/PL/scorers?season=${season}&limit=500`)).scorers || []).map(fdScorer); // everyone with a goal
  },
};
const provider = () => (process.env.PL_OFF === 'true' ? null : process.env.API_FOOTBALL_KEY ? apiFootball : process.env.FOOTBALL_DATA_KEY ? footballData : null);
module.exports = { BASE, isPl, seasonOf, plain, provider, FINISHED, LIVE, afMatch, afPage, fdMatch, fdScorer };
