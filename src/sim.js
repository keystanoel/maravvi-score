// Fills in a SIMULATED match around the result Fantasy saved: minutes, line-ups, figures and commentary that agree with
// its score, scorers, cards and minutes played. The same match always gives the same story. Never used for real matches.
function rng(seed) { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const FIRST = ['Chifundo', 'Dalitso', 'Kondwani', 'Mayamiko', 'Tiyamike', 'Wongani', 'Zikomo', 'Lusungu'];
const LAST = ['Chisale', 'Kalua', 'Makwakwa', 'Nkhata', 'Soko', 'Zulu', 'Chavula', 'Mtonga'];
const coach = (club) => { const r = rng(club * 97 + 5); return `${FIRST[Math.floor(r() * 8)]} ${LAST[Math.floor(r() * 8)]}`; };
const ORDER = ['GK', 'DEF', 'MID', 'FWD'];
const byPos = (a, b) => ORDER.indexOf(a.pos) - ORDER.indexOf(b.pos) || a.id - b.id;
/** Eleven players in rows, keeper first. */
function shape(xi) {
  const rows = ORDER.map((k) => xi.filter((p) => p.pos === k).sort(byPos).map((p) => p.id)).filter((r) => r.length);
  return { rows, formation: rows.slice(xi.some((p) => p.pos === 'GK') ? 1 : 0).map((r) => r.length).join('-') };
}

// Same formations and first choices as Fantasy's line-ups (src/lineups.js there)
const FORMS = ['4-4-2', '4-3-3', '3-5-2', '4-5-1', '5-3-2', '3-4-3'];
const preferred = (club) => FORMS[(club * 7) % FORMS.length];

/**
 * Expected eleven, until the confirmed one is out: last match's eleven minus anyone injured, suspended, out or rested,
 * gaps filled by the best available. No random changes: those are the coach's surprise on the day.
 */
function expected(squad, club, gw, prev) {
  const fit = squad.filter((p) => (p.status === 'a' && p.bench_gw !== gw) || (p.status === 'd' && (p.chance ?? 50) >= 50));
  const n = (pos) => fit.filter((p) => p.pos === pos).length;
  const can = (f) => { const [d, m, w] = f.split('-').map(Number); return n('GK') >= 1 && n('DEF') >= d && n('MID') >= m && n('FWD') >= w; };
  const form = [prev && prev.formation, preferred(club), ...FORMS].filter(Boolean).find(can) || '4-4-2';
  const [d, m, w] = form.split('-').map(Number), need = { GK: 1, DEF: d, MID: m, FWD: w };
  const kept = new Set(prev ? prev.ids : []);
  const xi = ORDER.flatMap((pos) => fit.filter((p) => p.pos === pos).sort((a, b) => kept.has(b.id) - kept.has(a.id) || b.price - a.price || a.id - b.id).slice(0, need[pos]));
  const rows = ORDER.map((k) => xi.filter((p) => p.pos === k).map((p) => p.id)).filter((r) => r.length);
  const rest = squad.filter((p) => !xi.includes(p) && (fit.includes(p) || (p.status === 'a' && p.bench_gw === gw))).sort((a, b) => b.price - a.price);
  const gk = rest.find((p) => p.pos === 'GK');
  return { rows, formation: form, subs: [...(gk ? [gk] : []), ...rest.filter((p) => p !== gk)].slice(0, 9).map((p) => p.id), coach: coach(club), expected: true };
}

function play(m, players, fixed = {}) {
  const r = rng(m.id + 31);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const pick = (list, w) => { const t = list.reduce((s, x) => s + w(x), 0); let k = r() * t; for (const x of list) { k -= w(x); if (k <= 0) return x; } return list.at(-1); };
  const used = new Set();
  const minute = (a, b) => { let lo = Math.max(1, Math.min(a, 90)), hi = Math.max(lo, Math.min(b, 90)); for (let i = 0; i < 40; i++) { const n = int(lo, hi); if (!used.has(n)) { used.add(n); return n; } } return int(lo, hi); };
  const events = [], sides = {};
  for (const [side, club] of [['home', m.home], ['away', m.away]]) {
    const ps = players.filter((p) => p.club === club && p.minutes > 0).map((p) => ({ ...p })).sort((a, b) => b.minutes - a.minutes || byPos(a, b));
    const named = fixed[side] ? fixed[side].rows.flat() : null;
    const xi = named ? ps.filter((p) => named.includes(p.id)) : ps.slice(0, 11), subs = ps.filter((p) => !xi.includes(p));
    xi.forEach((p) => { p.on = 0; p.off = p.minutes >= 90 ? 90 : p.minutes; });
    const goingOff = xi.filter((p) => p.off < 90);
    subs.forEach((p) => {
      p.on = Math.max(1, 90 - p.minutes); p.off = 90;
      const i = goingOff.findIndex((o) => o.off === p.on);
      const out = i >= 0 ? goingOff.splice(i, 1)[0] : null;
      events.push({ kind: 'sub', side, min: p.on, in: p.id, out: out ? out.id : null });
    });
    const sh = fixed[side] ? { rows: fixed[side].rows.map((r) => r.filter((id) => xi.some((p) => p.id === id))).filter((r) => r.length), formation: fixed[side].formation } : shape(xi);
    sides[side] = { ps, xi, ...sh, subs: subs.map((p) => p.id), coach: coach(club) };
  }
  /* Goals: every scorer and assist Fantasy recorded gets a minute when both were on the pitch */
  for (const [side, total] of [['home', m.hs || 0], ['away', m.as || 0]]) {
    const { ps } = sides[side]; let n = 0;
    const helpers = ps.flatMap((p) => Array(p.assists).fill(p));
    for (const p of ps) for (let g = 0; g < p.goals && n < total; g++, n++) {
      const i = helpers.findIndex((h) => h.id !== p.id && Math.min(h.off, p.off) - Math.max(h.on, p.on) > 1);
      const h = i >= 0 ? helpers.splice(i, 1)[0] : null;
      const min = minute(Math.max(p.on, h ? h.on : 0) + 1, Math.min(p.off, h ? h.off : 90));
      p.last = Math.max(p.last || 0, min);
      events.push({ kind: 'goal', side, min, pid: p.id, assist: h ? h.id : null });
    }
    for (; n < total; n++) events.push({ kind: 'own', side, min: minute(3, 90), pid: null }); // Fantasy leaves these without a scorer
  }
  for (const side of ['home', 'away']) for (const p of sides[side].ps) {
    if (p.red) events.push({ kind: 'red', side, min: minute(Math.max(84, (p.last || 0) + 1), 90), pid: p.id });
    if (p.yellow) events.push({ kind: 'yellow', side, min: minute(p.on + 4, p.red ? 82 : p.off), pid: p.id });
    for (let i = 0; i < (p.pens_missed || 0); i++) events.push({ kind: 'penmiss', side, min: minute(p.on + 2, p.off), pid: p.id });
  }
  if (r() < 0.45) {
    const side = r() < 0.5 ? 'home' : 'away';
    events.push({ kind: 'var', side, min: minute(8, 88), pid: null, text: ['Goal disallowed, offside', 'Penalty check, no penalty', 'Possible red card, no action'][int(0, 2)] });
  }
  /* Player figures */
  const base = { GK: [26, 1, 0, 0], DEF: [44, 5, 0.4, 0.4], MID: [50, 4, 1.1, 1.4], FWD: [25, 2, 2.2, 1.1] };
  for (const side of ['home', 'away']) for (const p of sides[side].ps) {
    const [pass, win, , key] = base[p.pos] || base.MID, f = p.minutes / 90, v = () => 0.7 + r() * 0.6;
    const passes = Math.round(pass * f * v());
    p.stats = { shots: p.goals, onTarget: p.goals, passes, passAcc: int(68, 90), keyPasses: Math.max(p.assists, Math.round(key * f * v())), tackles: Math.round(win * 0.55 * f * v()), interceptions: Math.round(win * 0.45 * f * v()),
      duelsWon: Math.round((p.pos === 'GK' ? 1 : 6) * f * v()), dribbles: Math.round((p.pos === 'FWD' || p.pos === 'MID' ? 2 : 0.3) * f * v()), fouls: Math.max(p.yellow || p.red ? 1 : 0, Math.round((p.pos === 'GK' ? 0 : 1.1) * f * r() * 1.6)), offsides: p.pos === 'FWD' ? int(0, 2) : 0, touches: 0 };
    p.stats.touches = Math.round(passes * 1.35) + int(4, 12);
    p.stats.distance = Math.round(({ GK: 5.3, DEF: 9.9, MID: 11.0, FWD: 9.7 }[p.pos] || 10) * f * (0.9 + r() * 0.2) * 10) / 10; // km
  }
  /* Shots: those on target match the goals plus the other keeper's saves */
  const shots = [];
  for (const [side, other] of [['home', 'away'], ['away', 'home']]) {
    const { ps } = sides[side], saves = sides[other].ps.reduce((t, p) => t + (p.saves || 0), 0);
    const w = (p) => (base[p.pos] || base.MID)[2] * (p.minutes / 90) + 0.01;
    for (let i = 0; i < saves + int(2, 7); i++) {
      const p = pick(ps, w); if (!p) break;
      p.stats.shots++; if (i < saves) p.stats.onTarget++;
      shots.push({ side, pid: p.id, saved: i < saves, min: int(p.on + 1, p.off) });
    }
  }
  /* Team figures */
  const sum = (side, k) => sides[side].ps.reduce((t, p) => t + (p.stats[k] || 0), 0);
  const passes = [sum('home', 'passes'), sum('away', 'passes')], poss = Math.round((passes[0] / (passes[0] + passes[1] || 1)) * 100) || 50;
  const both = (k) => [sum('home', k), sum('away', k)];
  const card = (k) => ['home', 'away'].map((s) => sides[s].ps.filter((p) => p[k]).length);
  const sh = both('shots'), ot = both('onTarget');
  const acc = ['home', 'away'].map((s) => Math.round(sides[s].ps.reduce((t, p) => t + p.stats.passes * p.stats.passAcc, 0) / (sum(s, 'passes') || 1)));
  const stats = [['Possession', poss, 100 - poss, '%'], ['Expected goals (xG)', ...[0, 1].map((i) => Math.round((ot[i] * 0.27 + (sh[i] - ot[i]) * 0.06) * 100) / 100)], ['Shots', ...sh], ['Shots on target', ...ot], ['Corners', int(1, 9), int(1, 9)],
    ['Passes', ...passes], ['Pass accuracy', ...acc, '%'], ['Tackles', ...both('tackles')], ['Interceptions', ...both('interceptions')], ['Saves', ...['home', 'away'].map((s) => sides[s].ps.reduce((t, p) => t + (p.saves || 0), 0))], ['Fouls', ...both('fouls')], ['Offsides', ...both('offsides')], ['Yellow cards', ...card('yellow')], ['Red cards', ...card('red')]];
  /* Momentum, minute by minute: above zero the home side is on top */
  const goals = events.filter((e) => e.kind === 'goal' || e.kind === 'own'), sign = (s) => (s === 'home' ? 1 : -1);
  let drift = 0;
  const momentum = Array.from({ length: 90 }, (_, i) => {
    drift = drift * 0.82 + (r() - 0.5) * 34;
    let v = (poss - 50) * 1.2 + drift;
    for (const s of shots) { const d = s.min - (i + 1); if (d >= 0 && d < 3) v += sign(s.side) * (18 - d * 5); }
    for (const g of goals) { const d = g.min - (i + 1); if (d >= 0 && d < 5) v += sign(g.side) * (70 - d * 12); }
    return Math.max(-100, Math.min(100, Math.round(v)));
  });
  /* Where each player was, as [across, up the pitch, weight] with their own goal at 0 */
  for (const side of ['home', 'away']) {
    const { ps, rows } = sides[side];
    for (const p of ps) {
      const row = rows.find((x) => x.includes(p.id)), n = row ? row.length : 2, i = row ? row.indexOf(p.id) : int(0, 1);
      const cx = ((i + 0.5) / n) * 100, cy = { GK: 6, DEF: 30, MID: 52, FWD: 74 }[p.pos] || 50, s = p.pos === 'GK' ? 5 : 15;
      p.heat = Array.from({ length: 22 }, () => [cx + (r() + r() - 1) * s * 1.4, cy + (r() + r() - 1) * s * 1.6, 0.4 + r() * 0.6].map((v, k) => (k < 2 ? Math.round(Math.max(2, Math.min(98, v))) : Math.round(v * 10) / 10)));
    }
  }
  return { sides, events, shots, stats, momentum };
}
module.exports = { expected, play, coach, preferred };
