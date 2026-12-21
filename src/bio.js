// Player details for the SIMULATED season: nationality, birth date, height, foot, shirt number, transfer history and
// earlier seasons. All made up, the same every time for the same player. Real players get none of this from here.
function rng(seed) { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, list) => list[Math.floor(r() * list.length)];
const weighted = (r, list) => { let k = r() * list.reduce((t, [, w]) => t + w, 0); for (const [v, w] of list) { if ((k -= w) < 0) return v; } return list[0][0]; };
const NATIONS = [['Malawi', 84], ['Zambia', 4], ['Zimbabwe', 3], ['Mozambique', 3], ['Tanzania', 2], ['South Africa', 1], ['Nigeria', 1], ['DR Congo', 1], ['Burundi', 1]];
const LOWER = ['Ntopwa FC', 'Bangwe All Stars', 'Chitipa United', 'Ekwendeni Hammers', 'Mitundu Baptist', 'Songwe Border United', 'Extreme FC', 'Baka City', 'Mzuzu City Hammers', 'Chintheche United'];
const REGION = { 'Ntopwa FC': 'Southern', 'Bangwe All Stars': 'Southern', 'Extreme FC': 'Southern', 'Chitipa United': 'Northern', 'Ekwendeni Hammers': 'Northern', 'Songwe Border United': 'Northern', 'Baka City': 'Northern', 'Mzuzu City Hammers': 'Northern', 'Chintheche United': 'Northern', 'Mitundu Baptist': 'Central' };
const REF = Date.UTC(2026, 11, 1); // ages are worked out from a fixed date, so they never jump around

/** Shirt numbers for a squad: keepers 1, 16, 30; defenders 2–6; midfielders 8, 10, 7…; forwards 9, 11… */
function numbers(squad) {
  const pools = { GK: [1, 16, 30, 40], DEF: [2, 3, 4, 5, 6, 12, 15, 22, 24, 26], MID: [8, 10, 7, 14, 18, 20, 21, 23, 25, 28], FWD: [9, 11, 17, 19, 27, 29, 33, 35] };
  const used = new Set(), out = {};
  for (const p of [...squad].sort((a, b) => a.id - b.id)) {
    let n = (pools[p.pos] || []).find((x) => !used.has(x));
    for (let k = 31; !n; k++) if (!used.has(k)) n = k;
    used.add(n); out[p.id] = n;
  }
  return out;
}

function bio(p, clubName, otherClubs, seasonStart) {
  const r = rng(p.id * 7919 + 13);
  const age = 18 + Math.round(((r() + r() + r()) / 3) * 16);
  const dob = new Date(REF - age * 365.25 * 864e5 - Math.floor(r() * 365) * 864e5);
  const [lo, hi] = { GK: [180, 195], DEF: [172, 190], MID: [164, 182], FWD: [167, 188] }[p.pos] || [168, 185];
  const talent = Math.max(0, Math.min(1, (Number(p.price) - 4) / 6 * 0.7 + r() * 0.3));
  /* Clubs before this one, newest last */
  const moves = [], seasons = [];
  const first = seasonStart - (age - 18); // first senior season
  const n = Math.min(4, Math.floor(r() * Math.max(0, age - 17) / 3));
  const pool = [...LOWER, ...otherClubs.filter((c) => c !== clubName)];
  let year = Math.max(first, seasonStart - 1 - Math.floor(r() * 3)), clubs = [];
  for (let i = 0; i < n; i++) { const c = pick(r, pool); if (!clubs.includes(c)) clubs.unshift(c); }
  // Spread the moves over the career, ending at the current club
  const span = Math.max(1, year - first), joins = clubs.map((_, i) => first + Math.floor((span * i) / Math.max(1, clubs.length)));
  const fee = (big) => weighted(r, [['Free transfer', 4], ['Loan', 1], ['Undisclosed', 2], [`MK ${(1 + r() * (big ? 9 : 3)).toFixed(1)}m`, 3]]);
  let prev = `${clubName} youth team`;
  clubs.forEach((c, i) => { moves.push({ date: new Date(Date.UTC(joins[i], weighted(r, [[0, 1], [2, 2], [6, 1]]), 1 + Math.floor(r() * 27))).toISOString().slice(0, 10), from: i ? clubs[i - 1] : 'Youth football', to: c, fee: i ? fee(false) : '–' }); prev = c; });
  moves.push({ date: new Date(Date.UTC(year, weighted(r, [[0, 1], [2, 2], [6, 1]]), 1 + Math.floor(r() * 27))).toISOString().slice(0, 10), from: clubs.length ? prev : `${clubName} youth team`, to: clubName, fee: clubs.length ? fee(true) : 'Promoted from youth team' });
  /* Earlier seasons, at whichever club he was with */
  for (let y = Math.max(first, seasonStart - 6); y < seasonStart; y++) {
    const m = [...moves].reverse().find((x) => Number(x.date.slice(0, 4)) <= y) || moves[0];
    const club = m.to, top = !LOWER.includes(club), lvl = top ? talent : Math.min(1, talent + 0.25);
    const apps = 6 + Math.floor(r() * 22), g = { GK: 0, DEF: 0.05, MID: 0.15, FWD: 0.38 }[p.pos] || 0.1;
    seasons.push({ season: `${y}/${String((y + 1) % 100).padStart(2, '0')}`, club, league: top ? 'Super League of Malawi' : `${REGION[club]} Region Football League`, apps,
      goals: Math.round(apps * g * (0.5 + lvl) * (0.6 + r() * 0.8)), assists: Math.round(apps * g * 0.6 * (0.5 + lvl) * (0.6 + r() * 0.8)), rating: Math.round((6.25 + lvl * 0.7 + (r() - 0.5) * 0.4) * 100) / 100 });
  }
  return { nationality: weighted(r, NATIONS), dob: dob.toISOString().slice(0, 10), height: lo + Math.floor(r() * (hi - lo + 1)), foot: weighted(r, [['Right', 70], ['Left', 25], ['Both', 5]]),
    talent, baseValue: Math.round((2.5 + talent * 40) * (age < 21 ? 0.9 : age <= 28 ? 1 : age <= 31 ? 0.75 : 0.5) * 10) / 10, transfers: moves.reverse(), career: seasons.reverse() };
}

/** Market value after each match: the base value, moved by the average rating of the last five matches. */
function valueTrail(base, ratings) {
  const out = [], last = [];
  for (const { id, rating } of ratings) {
    last.push(rating); if (last.length > 5) last.shift();
    const form = last.reduce((t, x) => t + x, 0) / last.length;
    out.push({ match: id, value: Math.round(base * Math.max(0.6, Math.min(1.7, 1 + (form - 6.6) * 0.3)) * 10) / 10 });
  }
  return out;
}
module.exports = { bio, numbers, valueTrail };
