const test = require('node:test');
const assert = require('node:assert');
const { play, expected } = require('../src/sim');
const { rate } = require('../src/ratings');
const { buildTable } = require('../src/table');

const team = (club, o) => ['GK', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'MID', 'FWD', 'FWD', 'MID', 'FWD'].map((pos, i) => ({ id: club * 100 + i, club, pos, name: `P${i}`, minutes: i === 10 ? 60 : i === 5 ? 72 : i === 11 ? 18 : i === 12 ? 30 : 90, goals: 0, assists: 0, saves: i ? 0 : 3, yellow: 0, red: 0, ...(o[i] || {}) }));

test('a simulated story always agrees with the saved result', () => {
  for (let id = 1; id <= 300; id++) {
    const ps = [...team(1, { 9: { goals: 2 }, 12: { goals: 1, assists: 1 }, 3: { yellow: 1, red: 1 } }), ...team(2, { 9: { goals: 1 }, 6: { assists: 1, yellow: 1 } })];
    const m = { id, home: 1, away: 2, hs: 4, as: 1 }, g = play(m, ps), by = (k, s) => g.events.filter((e) => k.includes(e.kind) && e.side === s);
    assert.equal(by(['goal', 'own'], 'home').length, 4); assert.equal(by(['own'], 'home').length, 1); assert.equal(by(['goal', 'own'], 'away').length, 1);
    const all = [...g.sides.home.ps, ...g.sides.away.ps], who = (x) => all.find((p) => p.id === x);
    for (const e of g.events) { assert.ok(e.min >= 1 && e.min <= 90); if (e.kind === 'goal') for (const x of [e.pid, e.assist].filter(Boolean)) assert.ok(e.min >= who(x).on && e.min <= who(x).off, `minute ${e.min}`); }
    assert.equal(g.events.filter((e) => e.kind === 'sub' && e.in && e.out).length, 4);
    assert.equal(g.sides.home.formation, '4-4-2'); assert.equal(g.sides.home.rows.flat().length, 11);
    const s = Object.fromEntries(g.stats.map(([n, h, a]) => [n, [h, a]]));
    assert.deepEqual(s['Shots on target'], [3 + 3, 1 + 3]); assert.equal(s.Possession[0] + s.Possession[1], 100);
    assert.equal(g.momentum.length, 90);
    assert.deepEqual(play(m, ps), g);
  }
});
test('expected eleven: keeps last eleven, drops the unavailable, uses the club formation', () => {
  const sq = team(1, {}).map((p) => ({ ...p, price: 5, status: 'a' })); sq[1].status = 'i'; sq[5].bench_gw = 3;
  const extra = { id: 199, pos: 'DEF', price: 4, status: 'a' }, prev = { ids: sq.slice(0, 11).map((p) => p.id), formation: '4-4-2' };
  const l = expected([...sq, extra], 1, 3, prev), xi = l.rows.flat();
  assert.equal(xi.length, 11); assert.equal(l.formation, '4-4-2'); assert.ok(l.expected);
  assert.ok(!xi.includes(101) && !l.subs.includes(101) && !xi.includes(105) && l.subs.includes(105) && xi.includes(199));
  assert.ok(prev.ids.filter((x) => x !== 101 && x !== 105).every((x) => xi.includes(x)));
});
test('rating parts add up', () => {
  const r = rate({ minutes: 90, pos: 'FWD', goals: 2, assists: 1, saves: 0, yellow: 1 }, { scored: 2, conceded: 1 });
  assert.equal(r.total, 8.6); assert.equal(rate({ minutes: 0 }, {}), null);
});
test('home and away tables', () => {
  const c = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }], m = [{ home: 1, away: 2, hs: 2, as: 0, started: true, finished: true, kickoff: '2026-01-01' }];
  assert.equal(buildTable(c, m, 'home').find((r) => r.club === 1).pts, 3); assert.equal(buildTable(c, m, 'home').find((r) => r.club === 2).p, 0); assert.equal(buildTable(c, m, 'away').find((r) => r.club === 2).l, 1);
});
test('players taken out of the game leave no name, and every goal stays', () => {
  const { withoutPlayers } = require('../src/centre');
  const { events, lineups } = withoutPlayers(new Set([1, 2]), [{ kind: 'goal', side: 'home', pid: 1, assist: 3 }, { kind: 'goal', side: 'home', pid: 3, assist: 2 }, { kind: 'yellow', pid: 2 }, { kind: 'sub', in: 1, out: 2 }, { kind: 'sub', in: 1, out: 4 }],
    { home: { rows: [[1], [3, 2, 4]], subs: [2, 5], formation: '3' } });
  assert.deepEqual(events.map((e) => e.kind), ['goal', 'goal', 'yellow', 'sub']);
  assert.ok(!events.some((e) => [e.pid, e.assist, e.in, e.out].some((x) => x === 1 || x === 2)));
  assert.deepEqual(lineups.home.rows, [[], [3, 4]]); assert.deepEqual(lineups.home.subs, [5]);
});
