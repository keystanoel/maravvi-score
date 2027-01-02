const test = require('node:test');
const assert = require('node:assert');
const F = require('../src/plfeed');
const { people, mark, isPl } = require('../src/pl');
const { buildTable } = require('../src/table');

const T = { home: { id: 42, name: 'Arsenal' }, away: { id: 33, name: 'Manchester United' } };
const man = (id, pos, name = `P${id}`) => ({ player: { id, name, number: id, pos, grid: null } });
const ev = (elapsed, team, type, detail, player, assist) => ({ time: { elapsed, extra: null }, team, type, detail, player: { id: player, name: `X${player}` }, assist: { id: assist || null, name: assist ? `X${assist}` : null } });
const item = (o = {}) => ({ fixture: { id: 7, date: '2027-01-02T15:00:00+00:00', venue: { name: 'Ground' }, status: { short: 'FT', elapsed: 90 } }, league: { round: 'Regular Season - 20' }, teams: T, goals: { home: 2, away: 1 },
  events: [ev(10, T.home, 'Goal', 'Normal Goal', 9, 8), ev(50, T.away, 'Goal', 'Penalty', 29), ev(60, T.home, 'subst', 'Substitution 1', 9, 12), ev(70, T.home, 'Goal', 'Own Goal', 24), ev(80, T.away, 'Card', 'Red Card', 25)],
  lineups: [{ team: T.home, formation: '4-4-2', coach: { name: 'C' }, startXI: [man(1, 'G'), man(8, 'M'), man(9, 'F')], substitutes: [man(12, 'F')] }, { team: T.away, formation: '4-4-2', coach: null, startXI: [man(21, 'G'), man(24, 'D'), man(25, 'D'), man(29, 'F')], substitutes: [] }],
  statistics: [], players: [], ...o });

test('a match from API-Football, in our shape', () => {
  const m = F.afMatch(item());
  assert.deepEqual([m.id, m.gw, m.home, m.away, m.hs, m.as, m.started, m.finished, m.status], [1000000007, 20, 1000000042, 1000000033, 2, 1, true, true, 'FT']);
  assert.ok(isPl(m.id) && !isPl(240));
  const n = F.afMatch(item({ fixture: { id: 8, date: '2027-01-09T15:00:00Z', status: { short: 'NS', elapsed: null } }, goals: { home: null, away: null } }));
  assert.deepEqual([n.hs, n.as, n.started, n.venue], [null, null, false, null]);
});
test('minutes, goals, own goals and goals conceded come from events and line-ups', () => {
  const p = Object.fromEntries(people(F.afMatch(item()), F.afPage(item())).map((x) => [x.ext, x]));
  assert.deepEqual([p[9].goals, p[9].minutes, p[12].minutes, p[8].assists], [1, 60, 30, 1]);
  assert.deepEqual([p[24].own_goals, p[24].goals, p[25].red, p[25].minutes, p[29].goals], [1, 0, 1, 80, 1]);
  assert.deepEqual([p[1].conceded, p[21].conceded, p[1].pos, p[24].pos], [1, 2, 'GK', 'DEF']);
});
test('a match from football-data.org, in our shape', () => {
  const m = F.fdMatch({ id: 5, utcDate: '2027-01-02T15:00:00Z', status: 'PAUSED', matchday: 20, homeTeam: { id: 57 }, awayTeam: { id: 66 }, score: { fullTime: { home: 1, away: 0 } } });
  assert.deepEqual([m.status, m.started, m.finished, m.hs, m.as, m.elapsed], ['HT', true, false, 1, 0, null]);
  assert.equal(F.fdMatch({ id: 5, utcDate: '2027-01-02T15:00:00Z', status: 'TIMED', homeTeam: { id: 57 }, awayTeam: { id: 66 }, score: { fullTime: { home: null, away: null } } }).hs, null);
});
test('seasons start in the summer', () => {
  assert.equal(F.seasonOf(new Date('2027-01-02')), 2026); assert.equal(F.seasonOf(new Date('2026-08-15')), 2026); assert.equal(F.seasonOf(new Date('2027-07-01')), 2027);
});
test('points taken away by the league move a club down', () => {
  const g = (home, away, hs, as) => ({ home, away, hs, as, started: true, finished: true, kickoff: '2026-09-01' });
  const t = buildTable([{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }], [g(1, 2, 1, 0), g(2, 3, 1, 1)], null, { 1: 4 });
  assert.deepEqual(t.map((r) => [r.club, r.pts]), [[3, 1], [2, 1], [1, -1]]);
});
test('open pages reload for a goal, not for each minute', () => {
  const m = { hs: 0, as: 0, status: '1H', started: true, finished: false, elapsed: 30 };
  assert.equal(mark(m), mark({ ...m, elapsed: 31, synced_at: 'x' })); assert.notEqual(mark(m), mark({ ...m, hs: 1 }));
});
test('club names read the way people say them', () => {
  assert.deepEqual(['Brighton Hove', 'Nottingham', 'Arsenal FC', 'AFC Bournemouth', 'Man United'].map(F.plain), ['Brighton', 'Nottingham Forest', 'Arsenal', 'Bournemouth', 'Man United']);
});
test('a scorer from football-data.org, with what it leaves out as null', () => {
  const s = F.fdScorer({ player: { id: 9, name: 'A', section: 'Offence', nationality: 'Norway', dateOfBirth: '2000-07-21' }, team: { id: 65 }, goals: 3, assists: null, penalties: null, playedMatches: 4 });
  assert.deepEqual([s.id, s.club, s.goals, s.assists, s.apps, s.penalties, s.role, s.nationality, s.born, s.number], [1000000009, 1000000065, 3, 0, 4, null, 'Forward', 'Norway', '2000-07-21', null]);
});
