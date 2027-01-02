// Works out which alerts a change in a match deserves. Pure functions, no database.
const OVER = new Set(['PST', 'CANC', 'ABD']);
const isGoal = (e) => String(e.type).toLowerCase() === 'goal' && !/missed/i.test(e.detail || '');
const isRed = (e) => String(e.type).toLowerCase() === 'card' && /red|second/i.test(e.detail || '');
const minute = (e) => `${e.min ?? ''}${e.extra ? `+${e.extra}` : ''}'`;

/** What we remember about a match between checks. */
function snapshot(m, waited = 0) {
  const ev = m.events || [];
  return { started: !!m.started, finished: !!m.finished, status: m.status || null, hs: m.hs, as: m.as, reds: ev.filter(isRed).length, waited };
}

/**
 * Compare a match with its last state.
 * Returns { alerts, state }. The feed saves the score a few seconds before the scorer's name, so a goal
 * waits up to `patience` checks for the name before it goes out without it.
 */
function diff(prev, m, home, away, { patience = 2 } = {}) {
  const next = snapshot(m);
  if (!prev) return { alerts: [], state: next }; // first sight: remember, stay quiet
  const alerts = [];
  const ev = m.events || [];
  const line = `${home.name} ${m.hs ?? 0}–${m.as ?? 0} ${away.name}`;
  const add = (kind, title, body) => alerts.push({ kind, title, body });

  if (!prev.started && m.started && !m.finished) add('start', 'Kick-off', `${home.name} v ${away.name}${m.venue ? ` · ${m.venue}` : ''}`);
  if (prev.status !== m.status && OVER.has(m.status)) {
    add('start', { PST: 'Match postponed', CANC: 'Match cancelled', ABD: 'Match abandoned' }[m.status], `${home.name} v ${away.name}`);
  }
  const before = (prev.hs ?? 0) + (prev.as ?? 0), after = (m.hs ?? 0) + (m.as ?? 0);
  if (m.started && after > before && !m.finished) {
    const goals = ev.filter(isGoal);
    const named = goals.length >= after;
    if (!named && (prev.waited || 0) < patience) return { alerts, state: { ...next, hs: prev.hs, as: prev.as, reds: prev.reds, waited: (prev.waited || 0) + 1 } };
    const homeUp = (m.hs ?? 0) > (prev.hs ?? 0), awayUp = (m.as ?? 0) > (prev.as ?? 0);
    const who = homeUp && awayUp ? 'Goals!' : `Goal! ${homeUp ? home.name : away.name}`;
    const last = named ? goals.slice(before).filter((g) => g.player).map((g) => `${g.player} ${minute(g)}${/own/i.test(g.detail || '') ? ' (og)' : /penalty/i.test(g.detail || '') ? ' (pen)' : ''}`).join(', ') : '';
    add('goal', who, last ? `${line}\n${last}` : line);
  } else if (m.started && after < before) add('goal', 'Score corrected', line);

  if (next.reds > prev.reds && !m.finished) {
    for (const e of ev.filter(isRed).slice(prev.reds)) add('red', 'Red card', `${e.player ? `${e.player} (${(e.club === 'home' ? home : away).name})` : (e.club === 'home' ? home : away).name} ${minute(e)}\n${line}`);
  }
  if (!prev.finished && m.finished) add('end', 'Full time', line);
  return { alerts, state: next };
}

/**
 * A simulated match goes from not started to finished in one step, so it gets one alert that tells it all. Everyone who
 * asked for full time gets it, and also those who asked only for goals or red cards when there were any.
 * `events` are the match page's own (centre.js), `name` finds a player by id.
 */
function atOnce(m, home, away, events = [], name = () => null) {
  const goals = events.filter((e) => ['goal', 'pen', 'own'].includes(e.kind)), reds = events.filter((e) => e.kind === 'red');
  const who = (e) => { const n = name(e.pid) || e.name; return n && `${n} ${minute(e)}${e.kind === 'own' ? ' (og)' : e.kind === 'pen' ? ' (pen)' : ''}`; };
  const side = (s) => goals.filter((e) => e.side === s).map(who).filter(Boolean).join(', ');
  const lines = [`${home.name} ${m.hs ?? 0}–${m.as ?? 0} ${away.name}`, ...[[home, side('home')], [away, side('away')]].filter(([, t]) => t).map(([c, t]) => `${c.name}: ${t}`)];
  if (reds.length) lines.push(`Red card: ${reds.map((e) => who(e) || minute(e)).join(', ')}`);
  return { kind: 'end', kinds: ['end', ...((m.hs || 0) + (m.as || 0) ? ['goal'] : []), ...(reds.length ? ['red'] : [])], title: 'Full time', body: lines.join('\n') };
}
const same = (a, b) => !!a && Object.keys(b).every((k) => a[k] === b[k]);
module.exports = { atOnce, same, diff, snapshot, isGoal, isRed };
