// Match page: tabs, pitch, head-to-head, voting and the player panel.
export default function setup(ctx) {
  const { S, esc, shirt, club, api, fmt, time, tiles, shown, isLive, stateText, note, list, tableHtml, toast, render, color } = ctx;
  const ui = { show: 'rating', lineup: 'pitch', side: 'home', stat: 'rating', table: 'table', h2h: 'meetings', about: 'home' };
  let cur = null, poll = null, keep = false, open = null, versus = null;
  const TABS = [['details', 'Details'], ['commentary', 'Commentary'], ['lineups', 'Line-ups'], ['stats', 'Statistics'], ['standings', 'Standings'], ['h2h', 'H2H'], ['media', 'Media']];
  const pl = () => cur.league === 'pl';
  const P = (id) => cur.players.find((p) => p.id === id);
  const short = (n) => { const w = String(n).split(' '); return w.length > 1 ? w.slice(1).join(' ') : n; };
  const chips = (key, opts) => `<div class="chips" role="group">${opts.map(([v, n]) => `<button data-ui="${key}:${v}" aria-pressed="${ui[key] === v}">${n}</button>`).join('')}</div>`;
  const rateCls = (r) => (r >= 8 ? 'r3' : r >= 7 ? 'r2' : r >= 6 ? 'r1' : 'r0');
  const isTop = (p) => !!(cur && cur.motm && p && cur.motm.id === p.id);
  const topName = () => (cur.motm && cur.motm.final ? 'Man of the match' : 'Top rated so far');
  const STAR = () => `<span class="motm" role="img" aria-label="${topName()}" title="${topName()}">★</span>`;
  const badge = (p) => (p.rating ? `<b class="rt ${rateCls(p.rating.total)}">${p.rating.total.toFixed(1)}</b>${isTop(p) ? STAR() : ''}` : '');
  const who = (id, name) => (id && P(id) ? `<button class="lk" data-p="${id}">${esc(P(id).name)}</button>` : esc(name || ''));
  const head = (t, r = '') => `<div class="head"><h2>${t}</h2>${r ? `<span class="soft sm">${r}</span>` : ''}</div>`;
  const min = (e) => `${e.min}${e.extra ? `+${e.extra}` : ''}'`;

  /* ---------- Details ---------- */
  function momentum(m) {
    if (!cur.momentum) return m.started && !pl() && !cur.entered ? `${head('Match momentum')}${note('Not available', 'The results feed does not supply momentum for this match.')}` : '';
    const bars = cur.momentum.map((v, i) => `<rect x="${i * 4 + (i >= 45 ? 8 : 0)}" y="${v >= 0 ? 50 - v * 0.42 : 50}" width="3" height="${Math.max(1, Math.abs(v) * 0.42)}" class="${v >= 0 ? 'mh' : 'ma'}"/>`).join('');
    const x = (n) => (n - 1) * 4 + (n > 45 ? 8 : 0) + 1.5;
    const goals = cur.events.filter((e) => ['goal', 'pen', 'own'].includes(e.kind)).map((e) => `<circle cx="${x(e.min)}" cy="${e.side === 'home' ? 4 : 96}" r="4" class="mg"/>`).join('');
    return `${head('Match momentum')}<div class="card pad"><div class="mlabel"><span><i class="mh"></i>${esc(club(m.home).name)}</span><span><i class="ma"></i>${esc(club(m.away).name)}</span></div>
      <svg viewBox="0 0 368 100" class="mom" role="img" aria-label="Which side was on top, minute by minute. Home above the line, away below. Dots are goals."><line x1="0" x2="368" y1="50" y2="50"/>${bars}<line x1="184" x2="184" y1="8" y2="92" stroke-dasharray="3 3"/>${goals}</svg>
      <div class="mlabel soft sm"><span>Kick-off</span><span>Half-time</span><span>Full time</span></div></div>`;
  }
  const ICON = { goal: '⚽', pen: '⚽', own: '⚽', penmiss: '✕', yellow: '<span class="yc"></span>', red: '<span class="rc"></span>', sub: '⇄', var: '<span class="vr">VAR</span>' };
  function eventRow(e) {
    const scored = ['goal', 'pen', 'own'].includes(e.kind);
    const main = { goal: who(e.pid, e.name) || 'Goal', pen: `${who(e.pid, e.name)} (pen)`, own: e.pid || e.name ? `${who(e.pid, e.name)} (own goal)` : 'Own goal', penmiss: who(e.pid, e.name), yellow: who(e.pid, e.name), red: who(e.pid, e.name), sub: who(e.in, e.inName), var: 'VAR check' }[e.kind];
    const sub = { goal: e.assist || e.assistName ? `Assist: ${who(e.assist, e.assistName)}` : 'Goal', penmiss: 'Missed penalty', yellow: 'Yellow card', red: 'Red card', sub: e.out || e.outName ? `for ${who(e.out, e.outName)}` : 'Substitution', var: esc(e.text || '') }[e.kind] || '';
    return `<div class="ev ${e.side === 'home' ? 'home' : ''} ${scored ? 'goal' : ''}"><span class="min">${min(e)}</span><span class="x"><span class="ic" aria-hidden="true">${ICON[e.kind]}</span><span>${main}${e.score ? ` <b class="run">${e.score.join('–')}</b>` : ''}${sub ? `<small>${sub}</small>` : ''}</span></span></div>`;
  }
  function halves(m) {
    if (!m.started) return '';
    if (cur.basic) return note('Score only', 'Scorers, cards and line-ups are not available for this match.');
    if (!cur.events.length) return note('No events yet', 'Goals, cards and substitutions appear here as they are reported.');
    const one = cur.events.filter((e) => e.min <= 45), two = cur.events.filter((e) => e.min > 45);
    const block = (t, r, es, none) => `${head(t, r)}<div class="card">${es.map(eventRow).join('') || `<div class="note">${none}</div>`}</div>`;
    return block('First half', cur.half ? cur.half.join('–') : '', one, 'No goals, cards or changes.') + (cur.half || two.length ? block('Second half', m.finished && cur.half ? `${(m.hs || 0) - cur.half[0]}–${(m.as || 0) - cur.half[1]}` : '', two, m.finished ? 'No goals, cards or changes.' : 'Nothing to report yet.') : '');
  }
  const ENDS = () => (!cur.simulated || cur.entered ? '30 minutes after full time' : cur.match.started ? '1 minute after the match is simulated' : 'soon after full time');
  function pollHtml(m) {
    if (!poll || poll.state === 'none') return '';
    const closes = poll.closes && new Date(poll.closes).getFullYear() > 2000 ? new Date(poll.closes) : null;
    const votes = `${poll.total} vote${poll.total === 1 ? '' : 's'}`;
    if (poll.state === 'soon') return `${head('Player of the match')}<div class="card pad soft">Voting opens at kick-off and closes ${ENDS()}.</div>`;
    if (poll.state === 'closed') {
      if (!poll.results.length) return `${head('Player of the match')}<div class="card pad soft">Voting has closed. Nobody voted in this match.</div>`;
      const top = poll.results[0].votes;
      return `${head('Player of the match', votes)}<div class="card">${poll.results.slice(0, 5).map((r) => `<div class="pv"><span class="n">${r.votes === top ? '★ ' : ''}${who(r.id, r.name)}${poll.mine === r.id ? ' <span class="soft sm">your vote</span>' : ''}</span><span class="bar"><i style="width:${Math.round((r.votes / poll.total) * 100)}%"></i></span><b>${Math.round((r.votes / poll.total) * 100)}%</b></div>`).join('')}</div>`;
    }
    const opts = (side) => cur.players.filter((p) => p.club === m[side] && p.minutes > 0).sort((a, b) => (b.rating?.total || 0) - (a.rating?.total || 0)).map((p) => `<option value="${p.id}" ${poll.mine === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    return `${head('Player of the match', votes)}<form class="card pad" id="vote"><label for="pick" class="lb">${poll.mine ? 'Your vote is in. You can change it until voting closes.' : 'Who was the best player?'}</label><div class="row2"><select id="pick" name="player" required><option value="">Choose a player</option><optgroup label="${esc(club(m.home).name)}">${opts('home')}</optgroup><optgroup label="${esc(club(m.away).name)}">${opts('away')}</optgroup></select><button class="btn main">${poll.mine ? 'Change vote' : 'Vote'}</button></div>
      <p class="soft sm">${closes ? `Voting closes at ${time(closes)}, then the result appears here.` : `Voting closes ${ENDS()}, then the result appears here.`}</p></form>`;
  }
  const two = (m) => `${head('In the table')}${tableHtml(S.table.filter((r) => r.club === m.home || r.club === m.away), false)}`;
  function motmCard() {
    const p = cur.motm && P(cur.motm.id); if (!p) return '';
    const bits = [p.goals ? `${p.goals} goal${p.goals > 1 ? 's' : ''}` : '', p.assists ? `${p.assists} assist${p.assists > 1 ? 's' : ''}` : '', p.pos === 'GK' && p.saves ? `${p.saves} save${p.saves > 1 ? 's' : ''}` : '', ['GK', 'DEF'].includes(p.pos) && p.minutes >= 60 && !p.conceded ? 'clean sheet' : ''].filter(Boolean);
    return `${head(topName(), cur.motm.final ? 'Highest Maravvi rating' : 'Changes as the match goes on')}<button class="card motmcard" data-p="${p.id}">${shirt(club(p.club))}<span class="n"><b>${esc(p.name)}</b> <span class="motm" aria-hidden="true">★</span><br><span class="soft sm">${esc(club(p.club).name)}${bits.length ? ` · ${bits.join(', ')}` : ''}</span></span><b class="rt big ${rateCls(p.rating.total)}">${p.rating.total.toFixed(1)}</b></button>`;
  }
  const details = (m) => motmCard() + pollHtml(m) + momentum(m) + halves(m) + two(m);

  /* ---------- Commentary ---------- */
  function commentary(m) {
    if (cur.basic) return note('No commentary', 'Match events are not available for this match.');
    if (!cur.commentary.length) return note('Commentary starts at kick-off', `${fmt(m.kickoff, { weekday: 'long', day: 'numeric', month: 'long' })}, ${time(m.kickoff)}`);
    return `<div class="card">${cur.commentary.map((c) => `<div class="cm ${['goal', 'pen', 'own', 'red', 'whistle'].includes(c.kind) ? 'big' : ''}"><span class="min">${c.min ? min(c) : ''}</span><span class="ic" aria-hidden="true">${ICON[c.kind] || ''}</span><span>${esc(c.text)}</span></div>`).join('')}</div>`;
  }

  /* ---------- Line-ups ---------- */
  const marks = (p) => `${'⚽'.repeat(Math.min(3, p.goals))}${p.yellow ? '<span class="yc"></span>' : ''}${p.red ? '<span class="rc"></span>' : ''}${cur.events.some((e) => e.kind === 'sub' && e.out === p.id) ? '<span class="off">↓</span>' : ''}${cur.events.some((e) => e.kind === 'sub' && e.in === p.id) ? '<span class="in">↑</span>' : ''}`;
  function pitch(m) {
    if (!shows().some(([x]) => x === ui.show)) ui.show = 'rating';
    const half = (side) => {
      const l = cur.lineups[side], n = l.rows.length;
      return l.rows.map((row, i) => { const y = ((i + 0.55) / n) * 48; return row.map((id, k) => { const p = P(id); if (!p) return ''; const x = ((k + 0.5) / row.length) * 100;
        return `<button class="pp" data-p="${id}" style="left:${side === 'home' ? x : 100 - x}%;top:${side === 'home' ? y : 100 - y}%">${shirt({ ...club(p.club), logo: null })}${tag(p)}${isTop(p) ? `<span class="pstar">${STAR()}</span>` : ''}<span class="mk">${marks(p)}</span><span class="nm">${p.num ? `${p.num} ` : ''}${esc(short(p.name))}</span></button>`; }).join(''); }).join('');
    };
    return `<div data-shot="lineup"><div class="pitchbar"><b>${esc(club(m.home).name)}</b><span>${esc(cur.lineups.home.formation || '')}</span></div><div class="pitch"><svg viewBox="0 0 100 150" preserveAspectRatio="none" aria-hidden="true"><path d="M2 2H98V148H2ZM2 75H98M25 2V22H75V2M25 148V128H75V148M38 2V9H62V2M38 148V141H62V148"/><ellipse cx="50" cy="75" rx="14" ry="13"/></svg>${half('home')}${half('away')}</div><div class="pitchbar"><b>${esc(club(m.away).name)}</b><span>${esc(cur.lineups.away.formation || '')}</span></div></div>`;
  }
  /* What each player shows: the same choice for the pitch and the list */
  const FLAG = { Malawi: '🇲🇼', Zambia: '🇿🇲', Zimbabwe: '🇿🇼', Mozambique: '🇲🇿', Tanzania: '🇹🇿', 'South Africa': '🇿🇦', Nigeria: '🇳🇬', 'DR Congo': '🇨🇩', Burundi: '🇧🇮' };
  const SHOW = [['rating', 'Ratings'], ['height', 'Height'], ['age', 'Age'], ['nationality', 'Nationality'], ['distance', 'Distance covered'], ['value', 'Market value'], ['fantasy', 'Fantasy']];
  // Premier League players have ratings and match figures only
  const shows = () => (pl() ? SHOW.slice(0, 1) : cur.entered ? SHOW.filter(([k]) => k !== 'distance') : SHOW);
  const LIST = [...SHOW, ['minutes', 'Minutes'], ['goals', 'Goals'], ['assists', 'Assists'], ['shots', 'Shots'], ['passes', 'Passes'], ['tackles', 'Tackles'], ['saves', 'Saves'], ['fouls', 'Fouls']];
  const started = () => cur.match.started;
  const val = (p, k) => ({ rating: started() ? p.rating?.total : p.avg, height: p.bio?.height, age: p.bio?.age, nationality: p.bio?.nationality, distance: p.stats?.distance, value: p.bio?.value,
    fantasy: started() ? p.fantasy?.points : p.fantasy?.price }[k] ?? (['minutes', 'goals', 'assists', 'saves'].includes(k) ? p[k] : p.stats?.[k]));
  const text = (p, k) => { const v = val(p, k); if (v == null) return '–';
    return { rating: () => v.toFixed(1), height: () => `${v} cm`, age: () => `${v}`, nationality: () => `${FLAG[v] || ''} ${k === ui.show && ui.lineup === 'pitch' ? '' : v}`.trim(), distance: () => `${v.toFixed(1)} km`, value: () => `MK ${v >= 10 ? Math.round(v) : v.toFixed(1)}m`, fantasy: () => (started() ? `${v} pts` : `K${v.toFixed(1)}m`) }[k]?.() ?? `${v}`; };
  const tag = (p) => { const k = ui.show; if (k === 'rating') { const v = val(p, k); return v == null ? '' : `<b class="rt ${rateCls(v)} ${started() ? '' : 'avg'}">${v.toFixed(1)}</b>`; } const t = text(p, k); return t === '–' ? '' : `<b class="tg ${k === 'nationality' ? 'fl' : ''}">${t}</b>`; };
  const WHY = { rating: () => (started() ? '' : 'Before kick-off: each player’s average rating this season.'), fantasy: () => (started() ? 'Fantasy points scored in this match.' : 'Fantasy price.'), distance: () => (cur.players.some((p) => p.stats?.distance != null) ? 'Kilometres run in this match.' : started() ? 'Distance covered is not available for this match.' : 'Distance covered appears once the match starts.'),
    value: () => (cur.simulated ? 'Market value going into this match.' : ''), height: () => '', age: () => '', nationality: () => '' };
  const showChips = () => pl() && ui.lineup === 'pitch' ? '' : `<div class="chips tight" role="group" aria-label="Show on players">${shows().map(([v, n]) => `<button data-ui="show:${v}" aria-pressed="${v === ui.show}">${n}</button>`).join('')}</div>${WHY[ui.show]() ? `<p class="soft sm">${WHY[ui.show]()}</p>` : ''}${!cur.simulated && ['height', 'age', 'nationality', 'value'].includes(ui.show) ? '<p class="soft sm">The results feed does not supply this.</p>' : ''}`;
  function playerList(m) {
    const k = ui.show, num = k !== 'nationality';
    const named = new Set(Object.values(cur.lineups).flatMap((l) => [...l.rows.flat(), ...l.subs]));
    const ps = cur.players.filter((p) => (started() ? p.minutes > 0 : named.has(p.id))).sort((a, b) => (num ? (val(b, k) ?? -1) - (val(a, k) ?? -1) : String(val(a, k) ?? '~').localeCompare(String(val(b, k) ?? '~'))) || a.name.localeCompare(b.name)), max = Math.max(1, ...ps.map((p) => (num ? val(p, k) || 0 : 0)));
    if (!ps.length) return note('Nothing to show yet', 'Players appear here once the line-ups are out.');
    const extra = LIST.slice(SHOW.length).filter(([x]) => cur.players.some((p) => val(p, x) != null));
    return `${extra.length ? `<div class="chips tight" role="group" aria-label="Match figures">${extra.map(([v, n]) => `<button data-ui="show:${v}" aria-pressed="${v === k}">${n}</button>`).join('')}</div>` : ''}<div class="card">${ps.map((p) => `<button class="pl bt" data-p="${p.id}">${shirt(club(p.club))}<span class="n">${esc(p.name)}${isTop(p) ? ` ${STAR()}` : ''}<span class="bar ${p.club === m.home ? '' : 'aw'}"><i style="width:${num ? ((val(p, k) || 0) / max) * 100 : 0}%"></i></span></span><span class="v">${text(p, k)}</span></button>`).join('')}</div>`;
  }
  function lineups(m) {
    const l = cur.lineups, ready = l.home?.rows.length && l.away?.rows.length;
    const STATUS = { i: 'Injured', s: 'Suspended', u: 'Not in the squad', d: 'Doubtful' };
    const bench = (side) => `<div><div class="head"><h3>${esc(club(m[side]).name)}</h3></div><div class="card"><div class="pl"><span class="pos">Coach</span><span class="n">${l[side]?.coach ? `<b>${esc(l[side].coach)}</b>` : '<span class="soft">Not supplied</span>'}</span></div>${(l[side]?.subs || []).map((id) => { const p = P(id); if (!p) return ''; const on = cur.events.find((e) => e.kind === 'sub' && e.in === id); return `<button class="pl bt" data-p="${id}"><span class="pos">${p.pos}</span><span class="n">${esc(p.name)}</span><span class="soft sm">${on ? `on ${min(on)}` : ''}</span>${badge(p)}</button>`; }).join('')}</div></div>`;
    const away = (side) => { const ps = cur.absent.filter((p) => p.club === m[side]).sort((a, b) => 'isud'.indexOf(a.status) - 'isud'.indexOf(b.status)); return `<div><div class="head"><h3>${esc(club(m[side]).name)}</h3></div><div class="card">${ps.map((p) => `<a class="pl" href="/player/${p.id}"><span class="pos">${p.pos}</span><span class="n">${esc(p.name)}<br><span class="soft sm">${STATUS[p.status]}${p.status === 'd' && p.chance != null ? `, ${p.chance}% chance` : ''}${p.reason ? ` · ${esc(p.reason)}` : ''}</span></span><span class="dot ${p.status}"></span></a>`).join('') || '<div class="note">Everyone is available.</div>'}</div></div>`; };
    return `${ready ? `${l.home.expected ? `<p class="lnote"><b>Expected line-ups.</b> Confirmed line-ups appear 1 hour before kick-off, at ${time(new Date(+new Date(m.kickoff) - 3600e3))}.</p>` : !m.started ? '<p class="lnote ok"><b>Confirmed line-ups.</b></p>' : ''}${chips('lineup', [['pitch', 'Pitch'], ['list', 'Player list']])}${showChips()}${ui.lineup === 'list' ? playerList(m) : `${pitch(m)}<p class="soft sm">Tap a player for details.</p>`}` : cur.basic ? note('Line-ups not available', 'The results service does not supply them for this match.') : note('Line-ups not announced', 'They appear here when the clubs name their teams, about 1 hour before kick-off.')}
      ${ready || l.home || l.away ? `${head('Coaches and substitutes')}<div class="two">${bench('home')}${bench('away')}</div>` : ''}
      ${m.finished || pl() ? '' : `${head('Injuries and suspensions')}<div class="two">${away('home')}${away('away')}</div>`}`;
  }

  /* ---------- Statistics ---------- */
  const split = (n, a, b, u = '') => { const t = a + b || 1; return `<div class="sp"><div><b class="${a > b ? 'up' : ''}">${a}${u}</b><span>${n}</span><b class="${b > a ? 'up' : ''}">${b}${u}</b></div><span class="duo"><i style="width:${(a / t) * 100}%"></i><i style="width:${(b / t) * 100}%"></i></span></div>`; };
  function stats(m) {
    const names = `<div class="mlabel pad0"><span><i class="mh"></i>${esc(club(m.home).name)}</span><span><i class="ma"></i>${esc(club(m.away).name)}</span></div>`;
    if (cur.stats.length) return `<div class="card pad">${names}${cur.stats.map((s) => split(...s)).join('')}</div>`;
    const [a, b] = [m.home, m.away].map((c) => S.table.find((r) => r.club === c)), per = (r, k) => (r.p ? Math.round((r[k] / r.p) * 10) / 10 : 0);
    if (m.started) return note('No statistics for this match', 'They appear after full time if the results feed supplies them.');
    if (!a?.p && !b?.p) return note('Statistics start at kick-off', 'Neither club has played yet this season.');
    return `${head('Season so far')}<div class="card pad">${names}${split('Points', a.pts, b.pts)}${split('Wins', a.w, b.w)}${split('Goals per match', per(a, 'gf'), per(b, 'gf'))}${split('Conceded per match', per(a, 'ga'), per(b, 'ga'))}</div>`;
  }

  /* ---------- Standings ---------- */
  const standings = (m) => `${chips('table', [['table', 'All'], ['tableHome', 'Home'], ['tableAway', 'Away']])}${tableHtml(S[ui.table], true, [m.home, m.away])}`;

  /* ---------- H2H ---------- */
  const scoreOf = (x, c) => (x.home === c ? [x.hs, x.as] : [x.as, x.hs]);
  function h2h(m) {
    const done = S.matches.filter((x) => x.finished && x.hs != null && !['ABD', 'CANC', 'PST'].includes(x.status) && x.id !== m.id), has = (x, c) => x.home === c || x.away === c;
    const meet = S.matches.filter((x) => has(x, m.home) && has(x, m.away) && x.id !== m.id), played = (m.finished ? [m] : []).concat(meet.filter((x) => x.finished && x.hs != null)).sort((a, b) => new Date(b.kickoff) - new Date(a.kickoff));
    const A = esc(club(m.home).name), B = esc(club(m.away).name);
    let body = '';
    if (ui.h2h === 'meetings') {
      const w = played.filter((x) => { const [f, g] = scoreOf(x, m.home); return f > g; }).length, l = played.filter((x) => { const [f, g] = scoreOf(x, m.home); return f < g; }).length, next = meet.filter((x) => !x.finished);
      body = `<div class="card nums three"><div><b>${w}</b>${A} wins</div><div><b>${played.length - w - l}</b>Draws</div><div><b>${l}</b>${B} wins</div></div>${played.length ? list(played, { date: true }) : note('They have not met yet this season', 'Results appear here after their first match.')}${next.length ? `${head('Next meeting')}${list(next, { date: true })}` : ''}`;
    } else if (ui.h2h === 'streaks') {
      const run = (games, test) => { let n = 0; for (const x of games) { if (!test(x)) break; n++; } return n; };
      const rows = [];
      const TEST = [['wins in a row', (f, g) => f > g], ['matches unbeaten', (f, g) => f >= g], ['matches without a win', (f, g) => f <= g], ['defeats in a row', (f, g) => f < g], ['matches scoring in a row', (f) => f > 0], ['clean sheets in a row', (f, g) => g === 0]];
      for (const c of [m.home, m.away]) { const games = done.concat(m.finished ? [m] : []).filter((x) => has(x, c)).sort((a, b) => new Date(b.kickoff) - new Date(a.kickoff)); for (const [n, t] of TEST) { const k = run(games, (x) => t(...scoreOf(x, c))); if (k >= 2) rows.push([c, k, n]); } }
      const both = [['both clubs scored', (x) => x.hs > 0 && x.as > 0], ['over 2.5 goals', (x) => x.hs + x.as > 2]].map(([n, t]) => [played.filter(t).length, n]);
      const seen = rows.filter(([c, k, n]) => !(n === 'matches unbeaten' && rows.some((r) => r[0] === c && r[2] === 'wins in a row' && r[1] === k)) && !(n === 'matches without a win' && rows.some((r) => r[0] === c && r[2] === 'defeats in a row' && r[1] === k)));
      body = `${seen.length ? `<div class="card">${seen.map(([c, k, n]) => `<div class="pl">${shirt(club(c))}<span class="n">${esc(club(c).name)}<br><span class="soft sm">${n}</span></span><span class="v">${k}</span></div>`).join('')}</div>` : note('No streaks yet', 'A streak shows here from two matches in a row.')}${played.length ? `${head('When they meet')}<div class="card">${both.map(([k, n]) => `<div class="pl"><span class="n">${n[0].toUpperCase() + n.slice(1)}</span><span class="v">${k} of ${played.length}</span></div>`).join('')}</div>` : ''}`;
    } else if (ui.h2h === 'goals') {
      body = cur.scorers.length ? `<div class="two">${[m.home, m.away].map((c) => `<div><div class="head"><h3>${esc(club(c).name)}</h3><span class="soft sm">${played.reduce((t, x) => t + scoreOf(x, c)[0], 0)} goals</span></div><div class="card">${cur.scorers.filter((s) => s.club === c).map((s) => `<${pl() ? 'div' : 'a'} class="pl" ${pl() ? '' : `href="/player/${s.id}"`}><span class="n">${esc(s.name)}</span><span class="v">${s.goals}</span></${pl() ? 'div' : 'a'}>`).join('') || '<div class="note">No scorers.</div>'}</div></div>`).join('')}</div>` : note('No goals between them yet', 'Scorers from this season’s meetings are listed here.');
    } else {
      body = [m.home, m.away].map((c) => { const g = done.filter((x) => has(x, c)).sort((a, b) => new Date(b.kickoff) - new Date(a.kickoff)).slice(0, 5), n = S.matches.filter((x) => has(x, c) && !x.finished && x.id !== m.id).slice(0, 3); return `${head(esc(club(c).name))}${g.length ? list(g, { date: true }) : ''}${n.length ? list(n, { date: true }) : ''}`; }).join('');
    }
    return `${chips('h2h', [['meetings', 'H2H'], ['streaks', 'Streaks'], ['goals', 'Goals against each other'], ['other', 'Other matches']])}${body}<p class="soft sm">This season only.</p>`;
  }

  /* ---------- Media ---------- */
  const yt = (u) => (String(u).match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/) || [])[1];
  const web = (u) => /^https:\/\//i.test(u || '');
  function media() {
    if (!cur.media.length) return note('No photos or videos yet', 'News and highlights that name either club appear here.');
    return `<div class="med">${cur.media.map((n) => { const id = yt(n.video), img = web(n.image) ? n.image : id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : ''; return `<a class="card" target="_blank" rel="noopener" href="${esc(web(n.video) ? n.video : `${ctx.fantasy}/#/news/${n.id}`)}">${img ? `<span class="im"><img src="${esc(img)}" alt="" loading="lazy">${web(n.video) ? '<i aria-hidden="true">▶</i>' : ''}</span>` : ''}<span class="tx"><b>${esc(n.title)}</b><span class="soft sm">${web(n.video) ? 'Video' : 'News'} · ${fmt(n.at, { day: 'numeric', month: 'short' })}</span></span></a>`; }).join('')}</div>`;
  }

  /* ---------- Page ---------- */
  const BODY = { details, commentary, lineups, stats, standings, h2h, media };
  function board(m, h, a) {
    const scorers = (side) => { const g = {}; cur.events.filter((e) => e.side === side && ['goal', 'pen', 'own'].includes(e.kind)).forEach((e) => { const n = e.kind === 'own' ? (e.pid ? `${short(P(e.pid)?.name || '')} (og)` : 'Own goal') : short(P(e.pid)?.name || e.name || 'Goal'); (g[n] ||= []).push(`${min(e)}${e.kind === 'pen' ? ' (pen)' : ''}`); }); return Object.entries(g).map(([n, t]) => `${esc(n)} ${t.join(', ')}`).join('<br>'); };
    return `<section class="board ${isLive(m) ? 'is-live' : ''}" data-m="${m.id}"><h1 class="skip">${esc(h.name)} v ${esc(a.name)}</h1><div class="meta">Gameweek ${m.gw} · ${fmt(m.kickoff, { weekday: 'short', day: 'numeric', month: 'short' })}, ${time(m.kickoff)}${m.venue ? `<br>${esc(m.venue)}` : ''}</div>
      <div class="row"><a href="/club/${h.id}">${shirt(h)}${esc(h.name)}</a><div class="mid">${shown(m) ? tiles(m) : `<span class="ko">${time(m.kickoff)}</span>`}<span class="st">${stateText(m)}</span></div><a href="/club/${a.id}">${shirt(a)}${esc(a.name)}</a></div>
      ${cur.events.some((e) => ['goal', 'pen', 'own'].includes(e.kind)) ? `<div class="sc"><span>${scorers('home')}</span><span aria-hidden="true">⚽</span><span>${scorers('away')}</span></div>` : ''}</section>`;
  }
  /** The match in pictures: the score, then whatever is known of it. */
  function pics() {
    const m = cur.match, h = club(m.home), a = club(m.away), two = S.table.filter((r) => r.club === m.home || r.club === m.away), l = cur.lineups;
    const met = S.matches.filter((x) => x.id !== m.id && x.finished && x.hs != null && [x.home, x.away].includes(m.home) && [x.home, x.away].includes(m.away));
    const best = m.started ? cur.players.filter((p) => p.minutes > 0 && p.rating?.total != null).sort((x, y) => y.rating.total - x.rating.total).slice(0, 10) : [];
    return { title: `${h.name} v ${a.name}`, link: `/match/${m.id}`, items: [
      { sub: shown(m) ? '' : 'Coming up', html: `<div>${board(m, h, a)}<div style="height:12px"></div>${two.length === 2 ? tableHtml(two, false) : ''}</div>` },
      m.started && cur.events.length && { sub: 'Match events', html: `<div class="card">${cur.events.map(eventRow).join('')}</div>`, rows: '.ev' },
      l.home?.rows.length && l.away?.rows.length && { sub: l.home.expected ? 'Expected line-ups' : 'Line-ups', html: pitch(m) },
      cur.stats.length && { sub: 'Statistics', html: stats(m), rows: '.sp' },
      best.length && { sub: 'Best ratings', html: `<div class="card">${best.map((p) => `<div class="pl">${shirt(club(p.club))}<span class="n"><b>${esc(p.name)}</b><br><span class="soft sm">${esc(club(p.club).name)}</span></span>${badge(p)}</div>`).join('')}</div>` },
      met.length && { sub: 'Earlier this season', html: list(met, { date: true }), rows: '.m' }].filter(Boolean) };
  }
  async function page([id], q) {
    id = Number(id);
    if (!keep || !cur || cur.match.id !== id) { [cur, poll] = await Promise.all([api(`/match/${id}`), api(`/poll/${id}`).catch(() => null)]); if (open && !P(open)) close(); }
    keep = false;
    const m = Object.assign(cur.match, S.matches.find((x) => x.id === id) || {}), h = club(m.home), a = club(m.away), tab = BODY[q.get('tab')] ? q.get('tab') : 'details';
    const text = shown(m) ? `${h.name} ${m.hs ?? 0}–${m.as ?? 0} ${a.name} (${stateText(m)})` : `${h.name} v ${a.name}, ${fmt(m.kickoff, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
    return `${board(m, h, a)}
      <div class="acts"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`${S.simulated ? 'Simulated match: ' : ''}${text}\n${location.origin}/match/${m.id}`)}">Share on WhatsApp</a>${m.finished ? '' : '<a class="btn main" href="/alerts">Get match alerts</a>'}${ctx.shareBtn('match', 'Share pictures')}</div>
      <nav class="tabs" aria-label="Match sections">${TABS.map(([k, n]) => `<button data-mtab="${k}" ${k === tab ? 'aria-current="page"' : ''}>${n}</button>`).join('')}</nav>${BODY[tab](m)}`;
  }
  function after() { const b = document.querySelector('.tabs [aria-current]'); if (b) b.parentElement.scrollLeft = b.offsetLeft - b.parentElement.offsetLeft - b.parentElement.clientWidth / 2 + b.offsetWidth / 2; }

  /* ---------- Player panel ---------- */
  const dlg = document.createElement('dialog'); dlg.className = 'sheet'; dlg.setAttribute('aria-label', 'Player'); document.body.append(dlg);
  const FIG = [['distance', 'Distance covered', ' km'], ['shots', 'Shots'], ['onTarget', 'Shots on target'], ['passes', 'Passes'], ['passAcc', 'Pass accuracy', '%'], ['keyPasses', 'Chances created'], ['touches', 'Touches'], ['dribbles', 'Dribbles'], ['tackles', 'Tackles'], ['interceptions', 'Interceptions'], ['clearances', 'Clearances'], ['crosses', 'Crosses'], ['fouled', 'Times fouled'], ['duelsWon', 'Duels won'], ['fouls', 'Fouls'], ['offsides', 'Offsides']];
  const figures = (p) => [['Goals', p.goals], ['Assists', p.assists], ...(p.pos === 'GK' ? [['Saves', p.saves]] : []), ...FIG.filter(([k]) => p.stats?.[k] != null).map(([k, n, u]) => [n, p.stats[k], u])];
  function heat(p) {
    if (!p.heat) return '<p class="soft sm">The results feed does not supply player positions, so there is no heatmap for this match.</p>';
    const gid = `hg${p.id}`;
    return `<svg class="heat" viewBox="0 0 150 100" role="img" aria-label="Where ${esc(p.name)} played, attacking to the right"><defs><radialGradient id="${gid}"><stop offset="0" stop-color="#ffb020" stop-opacity=".62"/><stop offset=".5" stop-color="#ff5a1f" stop-opacity=".26"/><stop offset="1" stop-color="#ff5a1f" stop-opacity="0"/></radialGradient></defs><rect width="150" height="100" rx="3" class="gr"/><path d="M3 3H147V97H3ZM75 3V97M3 27H22V73H3M147 27H128V73H147" class="ln"/><circle cx="75" cy="50" r="12" class="ln"/>${p.heat.map(([x, y, w]) => `<circle cx="${3 + y * 1.44}" cy="${3 + x * 0.94}" r="${Math.round(9 + w * 7)}" fill="url(#${gid})"/>`).join('')}</svg><p class="soft sm">Attacking left to right.</p>`;
  }
  function panel() {
    const p = P(open); if (!p) return close();
    const c = club(p.club), m = cur.match, mates = cur.players.filter((x) => x.id !== p.id && (p.minutes > 0 ? x.minutes > 0 : true));
    const v = versus && versus !== 'pick' ? P(versus) : null, played = p.minutes > 0;
    let body;
    if (versus) {
      const fa = figures(p), fb = v ? figures(v) : [];
      const rows = v ? [...(p.rating && v.rating ? [['Rating', p.rating.total, v.rating.total]] : []), ['Minutes', p.minutes, v.minutes], ...fa.map(([n, x, u]) => { const o = fb.find((y) => y[0] === n); return o ? [n, x, o[1], u] : null; }).filter(Boolean)] : [];
      body = `<label class="lb" for="vs">Compare ${esc(p.name)} with</label><select id="vs"><option value="">Choose a player</option>${[m.home, m.away].map((t) => `<optgroup label="${esc(club(t).name)}">${mates.filter((x) => x.club === t).map((x) => `<option value="${x.id}" ${versus === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select>
        ${v ? `<div class="card pad cmp"><div class="mlabel pad0"><span><i class="mh"></i>${esc(p.name)}</span><span><i class="ma"></i>${esc(v.name)}</span></div>${rows.map((r) => split(...r)).join('')}</div>` : ''}`;
    } else if (!played) body = '<div class="note">Match figures appear here once this player has played.</div>';
    else {
      const subOn = cur.events.find((e) => e.kind === 'sub' && e.in === p.id), subOff = cur.events.find((e) => e.kind === 'sub' && e.out === p.id), on = p.on ?? subOn?.min ?? 0, off = p.off ?? subOff?.min ?? on + p.minutes, end = Math.max(90, off);
      body = `<h3>Minutes played</h3><div class="mins"><span class="trk"><i style="left:${(on / end) * 100}%;width:${((off - on) / end) * 100}%"></i></span><b>${p.minutes}'</b></div><p class="soft sm">${subOn ? `Came on ${min(subOn)}` : 'Started'}${subOff ? `, went off ${min(subOff)}` : m.finished && !p.red ? ', played to the end' : p.red ? ', sent off' : ''}.</p>
        ${pl() || (cur.entered && !p.heat) ? '' : `<h3>Heatmap</h3>${heat(p)}`}
        ${p.rating ? `<h3>Rating breakdown</h3><div class="card">${p.rating.parts.map(([n, x], i) => `<div class="rb"><span>${esc(n)}</span><b class="${i && x > 0 ? 'pos' : x < 0 ? 'neg' : ''}">${i && x > 0 ? '+' : ''}${x.toFixed(1)}</b></div>`).join('')}<div class="rb tot"><span>Maravvi rating${p.rating.total === 10 || p.rating.total === 3 ? ' (limits are 3 and 10)' : ''}</span><b>${p.rating.total.toFixed(1)}</b></div></div>` : ''}
        <h3>Match statistics</h3><div class="card nums">${figures(p).map(([n, x, u]) => `<div><b>${x}${u || ''}</b>${n}</div>`).join('')}</div>`;
    }
    const strip = cur.players.filter((x) => (played ? x.minutes > 0 : true)).sort((x, y) => (x.club === p.club ? 0 : 1) - (y.club === p.club ? 0 : 1) || (y.rating?.total || 0) - (x.rating?.total || 0));
    const at = dlg.querySelector('.strip')?.scrollLeft || 0;
    dlg.innerHTML = `<header><div class="who">${shirt(c)}<div><h2>${esc(p.name)}</h2>${isTop(p) ? `<span class="motmlabel">★ ${topName()}</span>` : ''}<span class="sm">${p.num ? `${p.num} · ` : ''}${{ GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' }[p.pos]} · ${esc(c.name)}</span></div>${badge(p)}<button class="xx" data-close aria-label="Close">✕</button></div>
      <div class="row2">${pl() ? '' : `<a class="btn" href="/player/${p.id}">View profile</a>`}<button class="btn ${versus ? 'main' : ''}" data-vs aria-pressed="${!!versus}">Compare</button></div></header>
      <div class="bd" tabindex="0">${body}</div>
      <div class="strip" aria-label="Other players">${strip.map((x) => `<button data-p="${x.id}" ${x.id === p.id ? 'aria-current="true"' : ''}><span class="vb"><i class="${x.rating ? rateCls(x.rating.total) : 'r1'}" style="height:${x.rating ? (x.rating.total - 2) * 12.5 : 20}%;"></i></span><b>${x.rating ? x.rating.total.toFixed(1) : x.pos}${isTop(x) ? ' <span class="motm" aria-hidden="true">★</span>' : ''}</b><span style="border-color:${color(club(x.club).color)}">${esc(short(x.name))}</span></button>`).join('')}</div>`;
    dlg.querySelector('.strip').scrollLeft = at;
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.strip [aria-current]').scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  function close() { open = null; versus = null; if (dlg.open) dlg.close(); }
  dlg.addEventListener('close', () => { open = null; versus = null; });
  dlg.addEventListener('change', (e) => { if (e.target.id === 'vs') { versus = Number(e.target.value) || 'pick'; panel(); dlg.querySelector('#vs').focus(); } });

  document.addEventListener('click', async (e) => {
    if (e.target === dlg) return close();
    const b = e.target.closest('button'), a = e.target.closest('a');
    if (a && dlg.contains(a)) return close(); // the app then follows the link
    if (!b) return;
    if ('close' in b.dataset) return close();
    if ('vs' in b.dataset) { versus = versus ? null : 'pick'; return panel(); }
    if (b.dataset.p) { open = Number(b.dataset.p); if (versus !== 'pick' && versus === open) versus = 'pick'; panel(); if (dlg.querySelector('.bd')) dlg.querySelector('.bd').scrollTop = 0; return; }
    const re = async (sel) => { keep = true; await render(); document.querySelector(sel)?.focus({ preventScroll: true }); };
    if (b.dataset.mtab) { history.replaceState(null, '', `${location.pathname}?tab=${b.dataset.mtab}`); return re(`[data-mtab=${b.dataset.mtab}]`); }
    if (b.dataset.ui) { const [k, v] = b.dataset.ui.split(':'); ui[k] = v; return re(`[data-ui="${k}:${v}"]`); }
  });
  document.addEventListener('submit', async (e) => {
    if (e.target.id !== 'vote') return;
    e.preventDefault(); const btn = e.target.querySelector('button'); btn.disabled = true;
    try { poll = await api(`/poll/${cur.match.id}`, { player: Number(e.target.player.value) }); toast('Your vote is in.'); }
    catch (err) { toast(err.message); poll = await api(`/poll/${cur.match.id}`).catch(() => poll); }
    keep = true; render();
  });
  // Show the result the moment voting closes
  setInterval(() => { if (document.hidden || !poll?.closes || poll.state !== 'open' || !location.pathname.startsWith('/match/') || new Date(poll.closes) > Date.now() - 2000 || document.activeElement?.id === 'pick') return; poll = { ...poll, state: 'wait' }; render(); }, 5000);
  return { page, pics, after, close, refresh: () => { if (open && P(open)) panel(); } };
}
