// Local practice only: answers like API-Football with a made-up Premier League season, so the pages can be tried without a key.
//   node scripts/pl-demo-feed.js &   then start the app with API_FOOTBALL_BASE=http://localhost:4900 API_FOOTBALL_KEY=demo
// One match is always in play and gains a goal every 40 seconds.
const NAMES = ['Arsenal', 'Aston Villa', 'Bournemouth', 'Brentford', 'Brighton', 'Chelsea', 'Crystal Palace', 'Everton', 'Fulham', 'Leeds', 'Liverpool', 'Manchester City', 'Manchester United', 'Newcastle', 'Nottingham Forest', 'Sunderland', 'Tottenham', 'West Ham', 'Wolves', 'Burnley'];
let s = 7; const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; const pick = (a) => a[Math.floor(rnd() * a.length)];
const now = Date.now(), team = (i) => ({ id: 40 + i, name: NAMES[i], logo: null });
const man = (t, k) => ({ id: 5000 + t * 20 + k, name: `Demo ${NAMES[t].split(' ')[0]} ${k + 1}`, number: k + 1, pos: k === 0 || k === 11 ? 'G' : k < 5 || k === 12 ? 'D' : k < 9 || k < 15 && k > 12 ? 'M' : 'F', grid: k === 0 ? '1:1' : k < 5 ? `2:${k}` : k < 9 ? `3:${k - 4}` : k < 11 ? `4:${k - 8}` : null });
const all = []; const ring = [...Array(20).keys()];
for (let r = 1; r <= 38; r++) {
  for (let j = 0; j < 10; j++) {
    const [h, a] = (r + (r > 19)) % 2 ? [ring[j], ring[19 - j]] : [ring[19 - j], ring[j]];
    const ko = r === 20 ? now + (j < 2 ? -35 : j === 2 ? -125 : j === 3 ? 40 : 240) * 60000 : Math.floor(now / 864e5) * 864e5 + (r - 20) * 7 * 864e5 + 15 * 3600e3;
    const done = r < 20 || (r === 20 && j === 2), on = r === 20 && j < 2, m = { id: 9000 + all.length, r, h, a, ko, done, on, ev: [], hs: 0, as: 0, off: r === 21 && j === 9 };
    if (done) for (const side of ['h', 'a']) for (let g = pick([0, 0, 1, 1, 2, 3]); g > 0; g--) goal(m, side, 1 + Math.floor(rnd() * 89));
    if (done || on) { if (on && j === 0) goal(m, 'h', 12); m.ev.push({ t: m.h, min: 31, type: 'Card', detail: 'Yellow Card', p: 3 }); if (done) { m.ev.push({ t: m.a, min: 60, type: 'subst', detail: 'Substitution 1', p: 9, x: 15 }); } m.ev.sort((x, y) => x.min - y.min); }
    all.push(m);
  }
  ring.splice(1, 0, ring.pop());
}
function goal(m, side, min) { const t = m[side]; m.ev.push({ t, min, type: 'Goal', detail: rnd() > 0.9 ? 'Penalty' : 'Normal Goal', p: pick([5, 6, 7, 8, 9, 10]), x: pick([1, 2, 3, 4]) }); m[side === 'h' ? 'hs' : 'as']++; }
setInterval(() => { const m = all.find((x) => x.on); goal(m, rnd() > 0.5 ? 'h' : 'a', minute(m)); }, 40000).unref();
const minute = (m) => Math.min(45, Math.floor((Date.now() - m.ko) / 60000));
function item(m, full) {
  const p = (t, k) => ({ id: man(t, k).id, name: man(t, k).name });
  const o = { fixture: { id: m.id, date: new Date(m.ko).toISOString(), venue: { name: `${NAMES[m.h]} Stadium` }, status: { short: m.off ? 'PST' : m.done ? 'FT' : m.on ? '1H' : 'NS', elapsed: m.done ? 90 : m.on ? minute(m) : null } },
    league: { round: `Regular Season - ${m.r}` }, teams: { home: team(m.h), away: team(m.a) }, goals: m.done || m.on ? { home: m.hs, away: m.as } : { home: null, away: null } };
  if (!full) return o;
  const named = m.done || m.on || m.ko - Date.now() < 3600e3, end = m.done ? 90 : minute(m);
  return { ...o, events: m.ev.map((e) => ({ time: { elapsed: e.min, extra: null }, team: team(e.t), type: e.type, detail: e.detail, player: p(e.t, e.p), assist: e.x != null ? p(e.t, e.x) : { id: null, name: null } })),
    lineups: named ? [m.h, m.a].map((t) => ({ team: team(t), formation: '4-4-2', coach: { name: `Demo Coach ${t + 1}` }, startXI: [...Array(11).keys()].map((k) => ({ player: man(t, k) })), substitutes: [11, 12, 13, 14, 15].map((k) => ({ player: man(t, k) })) })) : [],
    statistics: m.done || m.on ? [m.h, m.a].map((t, i) => ({ team: team(t), statistics: [['Ball Possession', i ? '44%' : '56%'], ['Total Shots', 9 + i * 2], ['Shots on Goal', 4], ['Corner Kicks', 5 - i], ['expected_goals', i ? '0.84' : '1.62']].map(([type, value]) => ({ type, value })) })) : [],
    players: m.done || m.on ? [m.h, m.a].map((t) => ({ team: team(t), players: [...Array(11).keys()].map((k) => ({ player: p(t, k), statistics: [{ games: { minutes: m.done && m.ev.some((e) => e.type === 'subst' && e.t === t && e.p === k) ? 60 : end, position: man(t, k).pos }, shots: { total: k > 4 ? 2 : 0, on: k > 4 ? 1 : 0 }, goals: { saves: k ? null : 3 }, passes: { total: 30 + k, key: 1, accuracy: '25' }, tackles: { total: 2, interceptions: 1 }, penalty: {} }] })) })) : [] };
}
let count = 0;
require('http').createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), q = u.searchParams; let out = []; count++;
  if (u.pathname === '/fixtures') out = q.get('ids') ? q.get('ids').split('-').map((id) => all.find((m) => m.id === Number(id))).filter(Boolean).map((m) => item(m, true)) : all.map((m) => item(m));
  if (u.pathname === '/players/squads') { const t = Number(q.get('team')) - 40; out = [{ players: [...Array(16).keys()].map((k) => ({ id: man(t, k).id, name: man(t, k).name, position: { G: 'Goalkeeper', D: 'Defender', M: 'Midfielder', F: 'Attacker' }[man(t, k).pos] })) }]; }
  if (u.pathname === '/count') out = [count];
  // The same season as football-data.org sends it: FOOTBALL_DATA_BASE=http://localhost:4900 FOOTBALL_DATA_KEY=demo
  const t = (i) => ({ id: 40 + i, name: `${NAMES[i]} FC`, shortName: NAMES[i], crest: null }), send = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
  if (u.pathname === '/competitions/PL/matches') return send({ matches: all.map((m) => ({ id: m.id, utcDate: new Date(m.ko).toISOString(), status: m.off ? 'POSTPONED' : m.done ? 'FINISHED' : m.on ? 'IN_PLAY' : 'TIMED', matchday: m.r, homeTeam: t(m.h), awayTeam: t(m.a), score: { fullTime: m.done || m.on ? { home: m.hs, away: m.as } : { home: null, away: null } } })) });
  if (u.pathname === '/competitions/PL/standings') return send({ standings: [] });
  if (u.pathname === '/competitions/PL/scorers') return send({ scorers: [5, 6, 7].map((k, i) => ({ player: { id: man(i, k).id, name: man(i, k).name }, team: t(i), playedMatches: 19, goals: 14 - i, assists: i ? i : null })) });
  res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ errors: [], response: out }));
}).listen(4900, () => console.log('Made-up Premier League feed on http://localhost:4900'));
