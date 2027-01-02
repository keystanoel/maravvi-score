const test = require('node:test');
const assert = require('node:assert');
const { diff, snapshot, atOnce, same } = require('../src/alerts');
const { buildTable } = require('../src/table');
const H = { name: 'Bullets' }, A = { name: 'Wanderers' };
const m = (o) => ({ id: 1, hs: null, as: null, started: false, finished: false, status: 'NS', events: [], ...o });
const goal = (player, min, detail = 'Normal Goal', club = 'home') => ({ type: 'Goal', detail, player, min, club });

test('first sight of a match is silent', () => assert.deepEqual(diff(null, m({ started: true, hs: 3, as: 0 }), H, A).alerts, []));
test('kick-off and postponement send nothing', () => {
  assert.deepEqual(diff(snapshot(m()), m({ started: true, hs: 0, as: 0, status: '1H' }), H, A).alerts, []);
  assert.deepEqual(diff(snapshot(m()), m({ status: 'PST' }), H, A).alerts, []);
});
test('goal waits for the scorer, then names them once', () => {
  let s = snapshot(m({ started: true, hs: 0, as: 0, status: '1H' }));
  let r = diff(s, m({ started: true, hs: 1, as: 0, status: '1H' }), H, A);
  assert.equal(r.alerts.length, 0);
  const now = m({ started: true, hs: 1, as: 0, status: '1H', events: [goal('Phiri', 12)] });
  r = diff(r.state, now, H, A);
  assert.equal(r.alerts.length, 1);
  assert.equal(r.alerts[0].title, 'Goal! Bullets');
  assert.match(r.alerts[0].body, /Bullets 1–0 Wanderers\nPhiri 12'/);
  assert.equal(diff(r.state, now, H, A).alerts.length, 0);
});
test('goal still goes out when no scorer ever arrives', () => {
  const now = m({ started: true, hs: 0, as: 1, status: '1H' });
  let s = snapshot(m({ started: true, hs: 0, as: 0, status: '1H' })), sent = [];
  for (let i = 0; i < 5; i++) { const r = diff(s, now, H, A); sent.push(...r.alerts); s = r.state; }
  assert.deepEqual(sent.map((x) => x.title), ['Goal! Wanderers']);
});
test('a missed penalty is not a goal', () => {
  const r = diff(snapshot(m({ started: true, hs: 0, as: 0 })), m({ started: true, hs: 0, as: 0, events: [goal('Banda', 40, 'Missed Penalty')] }), H, A);
  assert.equal(r.alerts.length, 0);
});
test('score corrected, red card, full time', () => {
  const live = { started: true, hs: 1, as: 0, status: '2H' };
  assert.equal(diff(snapshot(m(live)), m({ ...live, hs: 0 }), H, A).alerts[0].title, 'Score corrected');
  assert.match(diff(snapshot(m(live)), m({ ...live, events: [{ type: 'Card', detail: 'Red Card', player: 'Mwale', min: 70, club: 'away' }] }), H, A).alerts[0].body, /Mwale \(Wanderers\) 70'/);
  assert.deepEqual(diff(snapshot(m(live)), m({ ...live, hs: 2, finished: true, status: 'FT' }), H, A).alerts.map((a) => a.title), ['Full time']);
});
test('table: points, goal difference, live matches count, abandoned do not', () => {
  const c = [1, 2, 3].map((id) => ({ id, name: `C${id}` }));
  const g = (home, away, hs, as, o = {}) => ({ home, away, hs, as, started: true, finished: true, status: 'FT', kickoff: '2026-01-01', ...o });
  const t = buildTable(c, [g(1, 2, 2, 0), g(2, 3, 1, 1), g(3, 1, 1, 0, { finished: false, status: '1H' }), g(2, 1, 9, 0, { status: 'ABD' })]);
  assert.deepEqual(t.map((r) => [r.club, r.p, r.pts, r.gd]), [[3, 2, 4, 1], [1, 2, 3, 1], [2, 2, 1, -2]]);
  assert.equal(t[0].live, true);
});
test('a simulated match sends one alert with its scorers', () => {
  const a = atOnce(m({ started: true, finished: true, hs: 2, as: 1 }), H, A, [{ kind: 'goal', side: 'home', pid: 1, min: 12 }, { kind: 'pen', side: 'away', pid: 2, min: 50 }, { kind: 'own', side: 'home', pid: null, min: 80 }, { kind: 'red', side: 'away', pid: 2, min: 85 }], (id) => ({ 1: 'Banda', 2: 'Phiri' })[id]);
  assert.equal(a.body, "Bullets 2–1 Wanderers\nBullets: Banda 12'\nWanderers: Phiri 50' (pen)\nRed card: Phiri 85'");
  assert.deepEqual(a.kinds, ['end', 'goal', 'red']);
  assert.deepEqual(atOnce(m({ started: true, finished: true, hs: 0, as: 0 }), H, A).kinds, ['end', 'goal']);
});
test('half-time and full time also go to people who asked only for goals', () => {
  const live = { started: true, hs: 1, as: 0, events: [goal('Phiri', 12)] }, was = snapshot(m({ ...live, status: '1H' }));
  const r = diff(was, m({ ...live, status: 'HT' }), H, A); assert.deepEqual(r.alerts.map((a) => [a.title, a.kinds]), [['Half-time', ['end', 'goal']]]);
  assert.deepEqual(diff(r.state, m({ ...live, status: 'HT' }), H, A).alerts, []); assert.deepEqual(diff(r.state, m({ ...live, status: '2H' }), H, A).alerts, []);
});
test('yellow cards and substitutions: once each, also when entered late or after one was taken back', () => {
  const live = { started: true, hs: 0, as: 0, status: '2H' }, y = (player, min) => ({ type: 'Card', detail: 'Yellow Card', player, min, club: 'away' });
  const sub = (off, on, min) => ({ type: 'subst', detail: 'Substitution', player: off, assist: on, off, on, min, club: 'home' });
  const s0 = snapshot(m({ ...live, events: [y('Banda', 50)] }));
  const r = diff(s0, m({ ...live, events: [y('Moyo', 20), y('Banda', 50), sub('A', 'B', 60), sub('C', 'D', 60)] }), H, A);
  assert.deepEqual(r.alerts.map((a) => [a.kind, a.body]), [['yellow', "Moyo (Wanderers) 20'\nBullets 0–0 Wanderers"], ['sub', "B on for A 60'\nD on for C 60'\nBullets 0–0 Wanderers"]]);
  const back = diff(r.state, m({ ...live, events: [y('Moyo', 20), sub('A', 'B', 60), sub('C', 'D', 60)] }), H, A); assert.equal(back.alerts.length, 0);
  const red = diff(back.state, m({ ...live, events: [y('Moyo', 20), sub('A', 'B', 60), sub('C', 'D', 60), { type: 'Card', detail: 'Second Yellow card', player: 'Moyo', min: 70, club: 'away' }] }), H, A);
  assert.deepEqual(red.alerts.map((a) => [a.kind, a.body]), [['red', "Moyo (Wanderers) 70', second yellow card\nBullets 0–0 Wanderers"]]);
});
test('a goal entered late names its own scorer', () => {
  const live = { started: true, as: 0, status: '1H' }, r = diff(snapshot(m({ ...live, hs: 1, events: [goal('Phiri', 30)] })), m({ ...live, hs: 2, events: [goal('Banda', 10), goal('Phiri', 30)] }), H, A);
  assert.match(r.alerts[0].body, /\nBanda 10'$/);
});
test('a saved state is compared whatever the order of its keys', () => {
  const s = snapshot(m()); assert.ok(same(Object.fromEntries(Object.entries(s).reverse()), s)); assert.ok(!same({ ...s, hs: 1 }, s)); assert.ok(!same(undefined, s));
});
