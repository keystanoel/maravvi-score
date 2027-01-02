// Works out which alerts a change in a match deserves. Pure functions, no database.
// Alerts are sent for goals, yellow cards, red cards, substitutions, half-time and full time, and for nothing else.
// People who asked for goals also get half-time and full time (KINDS_OF.end).
const type = (e) => String(e.type).toLowerCase();
const isGoal = (e) => type(e) === 'goal' && !/missed/i.test(e.detail || '');
const isRed = (e) => type(e) === 'card' && /red|second/i.test(e.detail || '');
const isYellow = (e) => type(e) === 'card' && !isRed(e);
const isSub = (e) => type(e) === 'subst';
const minute = (e) => `${e.min ?? ''}${e.extra ? `+${e.extra}` : ''}'`;
const KINDS_OF = { end: ['end', 'goal'] };

/** One name for each goal, card and substitution, so an entry added late or taken back is never mixed up with another. */
function marks(events) {
  const n = {};
  return events.map((e) => { const k = [isGoal(e) ? 'goal' : isRed(e) ? 'red' : isYellow(e) ? 'yellow' : isSub(e) ? 'sub' : 'x', e.club, e.player, isSub(e) ? e.assist : ''].join('|'); n[k] = (n[k] || 0) + 1; return `${k}|${n[k]}`; });
}
/** What we remember about a match between checks. */
function snapshot(m, waited = 0) {
  return { started: !!m.started, finished: !!m.finished, status: m.status || null, hs: m.hs, as: m.as, seen: marks(m.events || []).filter((k) => !k.startsWith('x|')).sort(), waited };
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
  const ev = m.events || [], names = marks(ev), seen = prev.seen && new Set(prev.seen);
  const fresh = (is) => (seen ? ev.filter((e, i) => is(e) && !seen.has(names[i])) : []);
  const line = `${home.name} ${m.hs ?? 0}–${m.as ?? 0} ${away.name}`, team = (e) => (e.club === 'home' ? home : away).name;
  const add = (kind, title, body, tag) => alerts.push({ kind, kinds: KINDS_OF[kind] || [kind], title, body, ...(tag ? { tag } : {}) });

  const before = (prev.hs ?? 0) + (prev.as ?? 0), after = (m.hs ?? 0) + (m.as ?? 0);
  if (m.started && after > before && !m.finished) {
    const goals = ev.filter(isGoal);
    const named = goals.length >= after;
    if (!named && (prev.waited || 0) < patience) return { alerts, state: { ...next, status: prev.status, hs: prev.hs, as: prev.as, seen: prev.seen || next.seen, waited: (prev.waited || 0) + 1 } };
    const homeUp = (m.hs ?? 0) > (prev.hs ?? 0), awayUp = (m.as ?? 0) > (prev.as ?? 0);
    const who = homeUp && awayUp ? 'Goals!' : `Goal! ${homeUp ? home.name : away.name}`;
    const last = named ? (seen ? fresh(isGoal) : goals.slice(before)).filter((g) => g.player).map((g) => `${g.player} ${minute(g)}${/own/i.test(g.detail || '') ? ' (og)' : /penalty/i.test(g.detail || '') ? ' (pen)' : ''}`).join(', ') : '';
    add('goal', who, last ? `${line}\n${last}` : line);
  } else if (m.started && after < before) add('goal', 'Score corrected', line);

  if (m.started && !m.finished) {
    // The tag keeps two cards at the same score from replacing each other on the phone
    for (const e of fresh(isRed)) add('red', 'Red card', `${e.player ? `${e.player} (${team(e)})` : team(e)} ${minute(e)}${/second/i.test(e.detail || '') ? ', second yellow card' : ''}\n${line}`, `red-${e.player || e.min}`);
    for (const e of fresh(isYellow)) add('yellow', 'Yellow card', `${e.player ? `${e.player} (${team(e)})` : team(e)} ${minute(e)}\n${line}`, `yellow-${e.player || e.min}`);
    // Changes a club makes together are one alert
    for (const side of ['home', 'away']) {
      const subs = fresh(isSub).filter((e) => e.club === side); if (!subs.length) continue;
      add('sub', `Substitution: ${team(subs[0])}`, `${subs.map((e) => (e.on && e.off ? `${e.on} on for ${e.off} ${minute(e)}` : `${[e.player, e.assist].filter(Boolean).join(' and ')} ${minute(e)}`)).join('\n')}\n${line}`, `sub-${side}-${subs.at(-1).min}-${subs.at(-1).player}`);
    }
    if (m.status === 'HT' && prev.status !== 'HT') add('end', 'Half-time', line, 'half');
  }
  if (!prev.finished && m.finished) add('end', 'Full time', line);
  return { alerts, state: next };
}

/**
 * A simulated match goes from not started to finished in one step, so it gets one alert that tells it all. Everyone who
 * asked for goals or full time gets it, and those who asked only for red cards when there was one.
 * `events` are the match page's own (centre.js), `name` finds a player by id.
 */
function atOnce(m, home, away, events = [], name = () => null) {
  const goals = events.filter((e) => ['goal', 'pen', 'own'].includes(e.kind)), reds = events.filter((e) => e.kind === 'red');
  const who = (e) => { const n = name(e.pid) || e.name; return n && `${n} ${minute(e)}${e.kind === 'own' ? ' (og)' : e.kind === 'pen' ? ' (pen)' : ''}`; };
  const side = (s) => goals.filter((e) => e.side === s).map(who).filter(Boolean).join(', ');
  const lines = [`${home.name} ${m.hs ?? 0}–${m.as ?? 0} ${away.name}`, ...[[home, side('home')], [away, side('away')]].filter(([, t]) => t).map(([c, t]) => `${c.name}: ${t}`)];
  if (reds.length) lines.push(`Red card: ${reds.map((e) => who(e) || minute(e)).join(', ')}`);
  return { kind: 'end', kinds: [...KINDS_OF.end, ...(reds.length ? ['red'] : [])], title: 'Full time', body: lines.join('\n') };
}
const same = (a, b) => !!a && Object.keys(b).every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
module.exports = { atOnce, same, diff, snapshot };
