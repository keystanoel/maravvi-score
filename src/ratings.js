// Maravvi rating: starts at 6.0 and adds or takes away for what is recorded, so every point can be shown.
const r1 = (n) => Math.round(n * 10) / 10;
function rate(p, { scored, conceded }) {
  if (!(p.minutes > 0)) return null;
  const parts = [['Starting mark', 6]];
  const add = (label, v) => { if (v) parts.push([label, r1(v)]); };
  add(`Goals (${p.goals})`, p.goals * 1);
  add(`Assists (${p.assists})`, p.assists * 0.6);
  const back = p.pos === 'GK' || p.pos === 'DEF';
  if (p.minutes >= 60 && back && conceded === 0) add('Clean sheet', 0.7);
  if (back && p.conceded > 1) add(`Goals conceded (${p.conceded})`, -0.2 * (p.conceded - 1));
  add(`Saves (${p.saves})`, p.saves * 0.2);
  add('Penalty saved', (p.pens_saved || 0) * 1);
  add('Penalty missed', (p.pens_missed || 0) * -0.8);
  add('Own goal', (p.own_goals || 0) * -1);
  if (scored > conceded) add('Team won', 0.3);
  if (scored < conceded) add('Team lost', -0.2);
  add('Yellow card', p.yellow ? -0.3 : 0);
  add('Red card', p.red ? -1.5 : 0);
  const s = p.stats || {};
  if (s.passes >= 15 && s.passAcc >= 82) add(`Accurate passing (${s.passAcc}%)`, 0.3);
  if (s.tackles + s.interceptions >= 5) add('Ball winning', 0.3);
  if (s.keyPasses >= 3) add(`Chances created (${s.keyPasses})`, 0.3);
  const raw = parts.reduce((t, [, v]) => t + v, 0);
  return { total: r1(Math.min(10, Math.max(3, raw))), parts };
}
module.exports = { rate };
