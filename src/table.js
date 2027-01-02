// League table from match rows. Matches in progress count with the score as it stands.
// side: 'home' or 'away' counts only those matches for each club. minus: points the league took away, per club.
function buildTable(clubs, matches, side, minus = {}) {
  const rows = new Map(clubs.map((c) => [c.id, { club: c.id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0, form: [], live: false }]));
  const counted = matches.filter((m) => m.started && m.hs !== null && m.as !== null && !['ABD', 'CANC', 'PST'].includes(m.status))
    .sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff));
  for (const m of counted) {
    for (const [id, f, a, where] of [[m.home, m.hs, m.as, 'home'], [m.away, m.as, m.hs, 'away']]) {
      if (side && where !== side) continue;
      const r = rows.get(id);
      if (!r) continue;
      r.p++; r.gf += f; r.ga += a;
      const res = f > a ? 'w' : f < a ? 'l' : 'd';
      r[res]++; r.pts += res === 'w' ? 3 : res === 'd' ? 1 : 0;
      if (m.finished) r.form.push({ r: res, m: m.id }); else r.live = true;
    }
  }
  const name = Object.fromEntries(clubs.map((c) => [c.id, c.name]));
  const out = [...rows.values()];
  out.forEach((r) => { r.gd = r.gf - r.ga; r.pts -= minus[r.club] || 0; r.form = r.form.slice(-5); });
  out.sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || name[a.club].localeCompare(name[b.club]));
  out.forEach((r, i) => { r.pos = i + 1; });
  return out;
}
module.exports = { buildTable };
