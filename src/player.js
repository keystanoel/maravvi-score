// Player profile: details, every match, career, season, media and Fantasy. Ratings and match figures come from the
// match page's own workings (centre.js), so both pages always agree.
const { query } = require('./db');
const D = require('./data');
const C = require('./centre');
const B = require('./bio');

const r2 = (n) => Math.round(n * 100) / 100;
const per90 = (x, min) => (min ? (x / min) * 90 : 0);
const clamp = (v) => Math.max(5, Math.min(99, Math.round(v)));

/** Attribute scores 5–99 from the player's season figures per 90 minutes. */
function attributes(pos, t) {
  if (!t.minutes || !t.withStats) return null;
  const m = t.minutes, s = (k) => per90(t[k] || 0, m), acc = t.passes ? t.passAccSum / t.passes : 0;
  if (pos === 'GK') return [['Saves', clamp((s('saves') / 4) * 80)], ['Shot stopping', clamp(t.saves + t.conceded ? (t.saves / (t.saves + t.conceded)) * 100 : 50)],
    ['Clean sheets', clamp((t.cleanSheets / Math.max(1, t.apps)) * 140)], ['Distribution', clamp(((acc - 55) / 40) * 100)], ['Involvement', clamp((s('passes') / 35) * 70)]];
  return [['Attacking', clamp((s('goals') / 0.6) * 45 + (s('shots') / 3) * 40)], ['Technique', clamp(((acc - 60) / 32) * 60 + (s('dribbles') / 2.5) * 35)],
    ['Creativity', clamp((s('keyPasses') / 2) * 55 + (s('assists') / 0.4) * 35)], ['Tactical', clamp((s('interceptions') / 2.5) * 45 + (s('touches') / 80) * 45)],
    ['Defending', clamp((s('tackles') / 3) * 55 + (s('duelsWon') / 7) * 35)]];
}

/** Where he played in a match, 0–100 across and 0–100 up the pitch from his own goal. */
function spot(p, lineup) {
  if (p.heat && p.heat.length) { const w = p.heat.reduce((t, h) => t + h[2], 0); return [Math.round(p.heat.reduce((t, h) => t + h[0] * h[2], 0) / w), Math.round(p.heat.reduce((t, h) => t + h[1] * h[2], 0) / w)]; }
  const rows = lineup ? lineup.rows : [], i = rows.findIndex((r) => r.includes(p.id));
  if (i < 0) return null;
  return [Math.round(((rows[i].indexOf(p.id) + 0.5) / rows[i].length) * 100), Math.round((i / Math.max(1, rows.length - 1)) * 80 + 6)];
}

async function profile(id) {
  const p = (await query(`SELECT p.id, p.name, p.position AS pos, p.club_id AS club, p.status, p.price::float AS price, p.ext_id AS ext,
      to_jsonb(p)->>'reason' AS reason, (to_jsonb(p)->>'chance')::int AS chance FROM public.players p WHERE p.id = $1 AND ${D.SHOWN_PLAYER}`, [id])).rows[0];
  if (!p) return null;
  const simulated = await D.simulated();
  const clubs = Object.fromEntries((await D.clubs()).map((c) => [c.id, c]));
  const fixtures = (await query(`SELECT f.id FROM public.fixtures f WHERE ${D.SHOWN} AND f.started AND NOT COALESCE(f.status, '') IN ('PST','CANC')
      AND (f.home_club_id = $1 OR f.away_club_id = $1 OR EXISTS (SELECT 1 FROM public.player_stats s WHERE s.fixture_id = f.id AND s.player_id = $2))
    ORDER BY f.kickoff`, [p.club, p.id])).rows;

  const matches = [], team = {}; // team: every club player's ratings, for the squad ranking
  const t = { apps: 0, starts: 0, subApps: 0, unused: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, cleanSheets: 0, saves: 0, conceded: 0, withStats: 0, passes: 0, passAccSum: 0 };
  for (const { id: fid } of fixtures) {
    const c = await C.centre(fid, { lite: true }); if (!c) continue;
    const m = c.match, side = m.home === p.club ? 'home' : m.away === p.club ? 'away' : null;
    const q = c.players.find((x) => x.id === p.id);
    const s0 = side || (q && q.club === m.home ? 'home' : 'away'), l = c.lineups[s0];
    for (const x of c.players) if (x.club === p.club && x.rating) (team[x.id] ||= []).push(x.rating.total);
    const started = !!(l && l.rows.flat().includes(p.id)), onBench = !!(l && l.subs.includes(p.id));
    const subIn = c.events.find((e) => e.kind === 'sub' && e.in === p.id), subOut = c.events.find((e) => e.kind === 'sub' && e.out === p.id);
    const played = q && q.minutes > 0;
    const row = { id: m.id, gw: m.gw, kickoff: m.kickoff, home: m.home, away: m.away, hs: m.hs, as: m.as, finished: m.finished, side: s0,
      state: played ? (started || (!subIn && !l) ? 'started' : 'sub') : onBench ? 'unused' : l ? 'out' : 'none',
      minutes: played ? q.minutes : 0, on: subIn ? subIn.min : played ? (q.on ?? 0) : null, off: subOut ? subOut.min : null,
      rating: played && q.rating ? q.rating.total : null, goals: q ? q.goals : 0, assists: q ? q.assists : 0, yellow: q ? q.yellow : 0, red: q ? q.red : 0,
      spot: played ? spot(q, l) : null };
    matches.push(row);
    if (!played) { if (onBench) t.unused++; continue; }
    t.apps++; if (row.state === 'started') t.starts++; else t.subApps++;
    for (const k of ['minutes', 'goals', 'assists', 'yellow', 'red', 'saves', 'conceded']) t[k] += q[k] || 0;
    if (q.minutes >= 60 && !q.conceded && ['GK', 'DEF'].includes(p.pos)) t.cleanSheets++;
    if (q.stats) { t.withStats++; for (const [k, v] of Object.entries(q.stats)) if (k !== 'passAcc') t[k] = (t[k] || 0) + v; t.passAccSum += (q.stats.passes || 0) * (q.stats.passAcc || 0); }
  }
  const rated = matches.filter((x) => x.rating != null);
  const avg = rated.length ? r2(rated.reduce((s, x) => s + x.rating, 0) / rated.length) : null;
  const best = rated.reduce((b, x) => (!b || x.rating > b.rating ? x : b), null);
  const ranking = Object.entries(team).filter(([, v]) => v.length >= Math.min(3, rated.length || 1)).map(([k, v]) => [Number(k), v.reduce((a, b) => a + b, 0) / v.length]).sort((a, b) => b[1] - a[1]);
  const potm = (await query(`SELECT COUNT(*)::int n FROM (SELECT DISTINCT ON (v.fixture_id) v.fixture_id, v.player_id FROM score.votes v
      JOIN public.fixtures f ON f.id = v.fixture_id AND f.finished_at < NOW() - INTERVAL '30 minutes'
      GROUP BY v.fixture_id, v.player_id ORDER BY v.fixture_id, COUNT(*) DESC, v.player_id) w WHERE w.player_id = $1`, [p.id])).rows[0].n;
  const firstKick = (await query(`SELECT MIN(f.kickoff) k FROM public.fixtures f WHERE ${D.SHOWN}`)).rows[0].k;
  const startYear = firstKick ? new Date(firstKick).getUTCFullYear() - (new Date(firstKick).getUTCMonth() < 2 ? 1 : 0) : new Date().getUTCFullYear();
  const season = `${startYear}/${String((startYear + 1) % 100).padStart(2, '0')}`;

  /* Details only the simulated season can give */
  let details = null;
  if (simulated) {
    const squad = (await query(`SELECT p.id, p.position AS pos FROM public.players p WHERE p.club_id = $1 AND ${D.SHOWN_PLAYER}`, [p.club])).rows;
    const b = B.bio(p, clubs[p.club].name, Object.values(clubs).map((c) => c.name), startYear);
    const trail = B.valueTrail(b.baseValue, rated.map((x) => ({ id: x.id, rating: x.rating })));
    details = { nationality: b.nationality, dob: b.dob, height: b.height, foot: b.foot, number: B.numbers(squad)[p.id], value: trail.length ? trail.at(-1).value : b.baseValue,
      startValue: b.baseValue, valueTrail: trail, transfers: b.transfers, career: b.career };
  }
  const career = [{ season, club: clubs[p.club].name, league: 'FDH Bank Premiership', apps: t.apps, goals: t.goals, assists: t.assists, rating: avg, current: true }, ...((details && details.career) || [])];
  if (details) delete details.career;

  /* Media: articles naming him, and highlights of matches he played in */
  const playedIn = matches.filter((x) => x.minutes > 0);
  const own = (await query(`SELECT id, title, image_url AS image, video_url AS video, category, created_at AS at FROM public.news
    WHERE category <> 'fantasy' AND (title || ' ' || body) ILIKE '%' || $1 || '%' ORDER BY created_at DESC LIMIT 20`, [p.name])).rows;
  const fromMatches = [];
  for (const x of playedIn.slice(-6).reverse()) for (const n of (await C.media([clubs[x.home].name, clubs[x.away].name])).filter((n) => n.category === 'highlight').slice(0, 1)) fromMatches.push({ ...n, match: x.id });
  const media = [...own, ...fromMatches.filter((n) => !own.some((o) => o.id === n.id))];

  /* Fantasy */
  const [pts, prices, sel] = await Promise.all([
    query(`SELECT g.number AS gw, SUM(s.points)::int AS points, SUM(s.minutes)::int AS minutes FROM public.player_stats s JOIN public.fixtures f ON f.id = s.fixture_id
      JOIN public.gameweeks g ON g.id = f.gameweek_id WHERE s.player_id = $1 GROUP BY g.number ORDER BY g.number`, [p.id]),
    query(`SELECT g.number AS gw, c.old_price::float AS old, c.new_price::float AS new FROM public.price_changes c JOIN public.gameweeks g ON g.id = c.gameweek_id WHERE c.player_id = $1 ORDER BY g.number`, [p.id]),
    query(`SELECT (SELECT COUNT(*) FROM public.squad_players WHERE player_id = $1)::int AS picked, (SELECT COUNT(*) FROM public.entries)::int AS teams`, [p.id]),
  ]);
  const gws = pts.rows, last3 = gws.slice(-3);
  const fantasy = { price: p.price, total: gws.reduce((s, g) => s + g.points, 0), form: last3.length ? r2(last3.reduce((s, g) => s + g.points, 0) / last3.length) : 0,
    selected: sel.rows[0].teams ? Math.round((sel.rows[0].picked / sel.rows[0].teams) * 1000) / 10 : 0, picked: sel.rows[0].picked, gameweeks: gws, prices: prices.rows };

  delete p.ext; delete p.price;
  return { simulated, player: p, details, season, totals: { ...t, passAccSum: undefined, avg, best: best && { match: best.id, rating: best.rating }, potm,
    rank: ranking.findIndex(([x]) => x === p.id) + 1 || null, ranked: ranking.length }, attributes: attributes(p.pos, t), matches: matches.reverse(), career, media, fantasy };
}

const everyone = async () => (await query(`SELECT p.id, p.name, p.position AS pos, p.club_id AS club FROM public.players p WHERE ${D.SHOWN_PLAYER} ORDER BY p.name`)).rows;
module.exports = { profile, everyone };
