const $ = (q) => document.querySelector(q);
const app = $('#app');
const FANTASY = document.body.dataset.fantasy;
// Share buttons (share.js): pictures plus the link to this exact view
window.shareConfig = {
  brand: 'Maravvi Score', site: 'score.maravvi.com', font: 'Barlow, "Arial Narrow", system-ui, sans-serif', targets: [{ sel: '[data-shot]' }],
  line: () => LEAGUES[S.league].name, simulated: () => S.simulated, toast: (m) => toast(m),
  // Club logos come through this site, because a browser may not copy another site's picture into ours
  image: (src) => { const f = /^https:\/\/crests\.football-data\.org\/([\w-]+\.(?:png|svg))$/.exec(src); return f && `/crest/${f[1]}`; },
  get background() { return getComputedStyle(document.body).backgroundColor; }, get color() { return getComputedStyle(document.body).color; },
};
const TZ = 'Africa/Blantyre';
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Two leagues, one set of pages: S holds the league on the screen, LG what the server sent for each.
// Premier League ids start at a billion, so an id alone says which league it belongs to.
const LEAGUES = { mw: { name: 'FDH Premiership', chip: 'FDH Premiership', top: 3, topName: 'CAF qualification' }, pl: { name: 'English Premier League', chip: 'Premier League', top: 4, topName: 'Champions League' } };
const LG = {}, isPl = (id) => Number(id) >= 1e9;
const S = { league: 'mw', clubs: {}, matches: [], table: [], tableHome: [], tableAway: [], simulated: false, loaded: false, offline: false };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };
let follow = new Set(store.get('follow', []));

let stale = false;
const api = async (path, body) => {
  const r = await fetch(`/api${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  // A newer version is live: load it at the next page change (or now, if nothing is being typed)
  const v = r.headers.get('X-App-Version');
  if (v && v !== document.body.dataset.v) stale = true;
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'No connection. Try again.'), { status: r.status });
  return d;
};
let tt; const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); };

/* ---------- Small pieces ---------- */
const fmt = (d, o) => new Date(d).toLocaleString('en-GB', { timeZone: TZ, ...o });
const dayKey = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
const time = (d) => fmt(d, { hour: '2-digit', minute: '2-digit' });
const longDay = (k) => { const t = dayKey(new Date()), y = dayKey(Date.now() - 864e5), n = dayKey(Date.now() + 864e5); const l = fmt(`${k}T10:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' }); return k === t ? `Today, ${l}` : k === n ? `Tomorrow, ${l}` : k === y ? `Yesterday, ${l}` : l; };
const color = (c) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#0e4d4a');
const shirt = (c) => (c.logo && /^https:\/\//.test(c.logo)
  ? `<img class="shirt" src="${esc(c.logo)}" alt="" loading="lazy" width="24" height="24">`
  : `<svg class="shirt" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2.5 2 6l2 5 2.5-1V21.5h11V10l2.5 1 2-5-6-3.5c-1 2-2.500 2.500-4 2.500s-3-.5-4-2.500Z" fill="${color(c.color)}" stroke="#8fa3a0" stroke-width=".9" stroke-linejoin="round"/><path d="M8 2.500c1 2 2.500 2.500 4 2.500s3-.5 4-2.500" fill="none" stroke="${color(c.color2)}" stroke-width="1.600"/></svg>`);
const OFF = { PST: 'Postponed', CANC: 'Cancelled', ABD: 'Abandoned', SUSP: 'Suspended', INT: 'Interrupted' };
const isLive = (m) => m.started && !m.finished && !['PST', 'CANC', 'ABD'].includes(m.status);
/** The feed gives the minute at its last check; keep counting from there. */
function minuteOf(m) {
  if (m.status === 'HT') return 'Half-time';
  if (m.status === 'P') return 'Penalties';
  if (OFF[m.status]) return OFF[m.status];
  if (m.elapsed == null) return 'Live';
  const cap = m.status === '1H' ? 45 : m.status === '2H' ? 90 : m.status === 'ET' ? 120 : 0;
  if (!cap) return `${m.elapsed}'`;
  const now = m.elapsed + (m.synced_at ? Math.max(0, Math.floor((Date.now() - new Date(m.synced_at)) / 60000)) : 0);
  return now > cap ? `${cap}+'` : `${now}'`;
}
const stateText = (m) => (isLive(m) ? minuteOf(m) : OFF[m.status] || (m.finished ? 'Full time' : ''));
const tiles = (m) => `<span class="tiles"><span>${m.hs ?? 0}</span><span>${m.as ?? 0}</span></span>`;
const shown = (m) => m.started && !['PST', 'CANC'].includes(m.status);
const club = (id) => S.clubs[id] || LG[isPl(id) ? 'pl' : 'mw']?.clubs[id] || { id, name: 'Club', short: '' };
const label = (m) => (shown(m) ? `${club(m.home).name} ${m.hs ?? 0}, ${club(m.away).name} ${m.as ?? 0}, ${stateText(m)}` : `${club(m.home).name} against ${club(m.away).name}, ${OFF[m.status] || time(m.kickoff)}`);
const row = (m, { date } = {}) => `<a class="m ${isLive(m) ? 'is-live' : ''}" href="/match/${m.id}" data-m="${m.id}" aria-label="${esc(label(m))}">
  <span class="t h">${esc(club(m.home).name)} ${shirt(club(m.home))}</span>
  <span class="mid">${shown(m) ? tiles(m) : `<span class="ko">${time(m.kickoff)}</span>`}<span class="st">${date ? `${fmt(m.kickoff, { day: 'numeric', month: 'short' })}${stateText(m) && !m.finished ? ` · ${stateText(m)}` : ''}` : stateText(m)}</span></span>
  <span class="t">${shirt(club(m.away))} ${esc(club(m.away).name)}</span></a>`;
const list = (ms, o) => `<div class="card">${ms.map((m) => row(m, o)).join('')}</div>`;
const note = (title, text, extra = '') => `<div class="card"><div class="note"><b>${title}</b>${text}${extra ? `<p>${extra}</p>` : ''}</div></div>`;
const starIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.700 5.700 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3 1.200-6.200L3 9.500l6.300-.8Z" stroke-linejoin="round"/></svg>';
const star = (c) => `<button class="star" data-star="${c.id}" aria-pressed="${follow.has(c.id)}" aria-label="Follow ${esc(c.name)}">${starIcon}</button>`;
const POS = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' };
const NONE = note('No matches yet', 'The schedule appears here as soon as it is ready.');

/* ---------- Leagues ---------- */
/** Put one league on the screen. */
function use(lg) { const d = LG[lg] || LG.mw; if (d) Object.assign(S, d, { league: LG[lg] ? lg : 'mw' }); }
/** The address decides where it can (a match, a club, ?league=), then the last choice. */
function leagueFor(url) {
  const id = (url.pathname.match(/^\/(?:match|club|player)\/(\d+)$/) || [])[1];
  if (id) return isPl(id) ? 'pl' : 'mw';
  if (url.pathname === '/fantasy') return 'mw';
  const asked = url.searchParams.get('league');
  if (LEAGUES[asked]) store.set('league', asked); // a shared link keeps its league while the person looks around
  return LEAGUES[asked] ? asked : store.get('league', 'mw');
}
function leagueBar() {
  if (!LG.pl) return '';
  return `<div class="chips lgs" role="group" aria-label="League">${Object.entries(LEAGUES).map(([k, l]) => { const n = LG[k] ? LG[k].matches.filter(isLive).length : 0; return `<button data-lg="${k}" aria-pressed="${k === S.league}">${l.chip}${n ? ` <span class="ln">${n} live</span>` : ''}</button>`; }).join('')}</div>`;
}

/* ---------- Pictures to share ---------- */
const shareBtn = (what, label) => window.shareButton?.(label, `data-pics="${what}"`) || '';
const shareRow = (...b) => `<div class="share-row">${b.join('')}</div>`;
const q = () => (S.league === 'pl' ? 'league=pl' : '');
const PICS = {
  day: (k) => { const ms = byDay()[k]; return { title: fmt(`${k}T10:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' }), link: `/?day=${k}&${q()}`, items: [{ html: list(ms), rows: '.m', sub: `Gameweek ${[...new Set(ms.map((m) => m.gw))].join(', ')}` }] }; },
  gw: (n) => {
    const ms = S.matches.filter((m) => m.gw === Number(n)), day = (m) => fmt(m.kickoff, { day: 'numeric', month: 'short' }), [a, b] = [day(ms[0]), day(ms.at(-1))];
    return { title: `Gameweek ${n}`, link: `/?day=${dayKey(ms[0].kickoff)}&${q()}`, items: [{ html: list(ms, { date: true }), rows: '.m', sub: a === b ? a : `${a} – ${b}` }] };
  },
  club: (id) => clubPics(Number(id)), plplayer: (id) => plPlayerPics(Number(id)), player: () => profile.pics(), match: () => match.pics(),
};

/* ---------- Pages ---------- */
const byDay = () => { const d = {}; S.matches.forEach((m) => (d[dayKey(m.kickoff)] ||= []).push(m)); return d; };
function matchesPage(_, q) {
  if (!S.matches.length) return leagueBar() + NONE;
  const days = byDay(), keys = Object.keys(days).sort(), today = dayKey(new Date());
  // Today, else the next matchday, else the last one played
  const pick = days[q.get('day')] ? q.get('day') : days[today] ? today : keys.find((k) => k > today) || keys.at(-1);
  const mine = (m) => follow.has(m.home) || follow.has(m.away);
  const today_ = days[pick], live = S.matches.filter(isLive).filter((m) => dayKey(m.kickoff) !== pick);
  const gws = [...new Set(today_.map((m) => m.gw))];
  const fav = today_.filter(mine), rest = today_.filter((m) => !mine(m));
  const order = (a) => [...a].sort((x, y) => isLive(y) - isLive(x));
  return `<h1 class="skip">Matches</h1>${leagueBar()}<nav class="days" aria-label="Matchdays">${keys.map((k) => `<a href="/?day=${k}${S.league === 'pl' ? '&league=pl' : ''}" ${k === pick ? 'aria-current="date"' : ''}>${k === today ? 'Today' : fmt(`${k}T10:00:00Z`, { weekday: 'short' })}<b>${fmt(`${k}T10:00:00Z`, { day: 'numeric', month: 'short' })}</b></a>`).join('')}</nav>
    ${live.length ? `<div class="head"><h2>Live now</h2></div>${list(live)}` : ''}
    <div class="head"><h2>${longDay(pick)}</h2><span class="soft sm">Gameweek ${gws.join(', ')}</span></div>
    ${shareRow(shareBtn(`day:${pick}`, 'Share day'), ...gws.map((g) => shareBtn(`gw:${g}`, `Share gameweek ${g}`)))}
    ${fav.length && rest.length ? `<h3 class="soft" style="margin-bottom:8px">Your clubs</h3>${list(order(fav))}<h3 class="soft" style="margin-bottom:8px">Other matches</h3>${list(order(rest))}` : list(order(today_))}`;
}

// Malawi: top 3 qualify for CAF competitions. England: top 4 for the Champions League. Bottom 3 are relegated in both.
// Only the overall table has zones (not home or away).
const RELEGATED = 3;
// Number 1: champions once every match is played, leaders until then
const seasonOver = () => S.matches.length > 0 && S.matches.every((m) => m.finished || ['CANC', 'ABD'].includes(m.status));
const title = (r) => (S.table.includes(r) && r.pos === 1 && r.p > 0 ? `<span class="champ">🏆 ${seasonOver() ? 'Champions' : 'Leaders'}</span>` : '');
const zoneOf = (r) => (!S.table.includes(r) ? '' : r.pos <= LEAGUES[S.league].top ? 'zcaf' : r.pos > S.table.length - RELEGATED ? 'zrel' : '');
const zoneKey = () => `<p class="zkey soft sm">🏆 1st: champions <span class="zk caf"></span>Top ${LEAGUES[S.league].top}: ${LEAGUES[S.league].topName} <span class="zk rel"></span>Bottom 3: relegation</p>`;
function tableHtml(rows = S.table, full = true, mark = []) {
  const zoned = rows.some((r) => zoneOf(r));
  return `<div data-shot="table" data-shot-title="League table${rows === S.tableHome ? ', home' : rows === S.tableAway ? ', away' : ''}" data-shot-sub="${fmt(new Date(), { day: 'numeric', month: 'long', year: 'numeric' })}" data-shot-rows="tr:has(td)"><div class="card scroll"><table><thead><tr><th>#</th><th class="club">Club</th><th><abbr title="Played">P</abbr></th>${full ? '<th><abbr title="Won">W</abbr></th><th><abbr title="Drawn">D</abbr></th><th><abbr title="Lost">L</abbr></th><th class="wide">Goals</th>' : ''}<th><abbr title="Goal difference">GD</abbr></th><th>Pts</th>${full ? '<th class="wide">Form</th>' : ''}</tr></thead><tbody>
  ${rows.map((r) => { const c = club(r.club); return `<tr class="${zoneOf(r)} ${r.live ? 'live' : ''} ${mark.length ? (mark.includes(c.id) ? 'pickd' : '') : follow.has(c.id) ? 'mine' : ''}"><td>${r.pos}</td><td class="club"><a href="/club/${c.id}">${shirt(c)}<span>${esc(c.name)}${title(r)}</span></a></td><td>${r.p}</td>${full ? `<td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td class="wide">${r.gf}:${r.ga}</td>` : ''}<td>${r.gd > 0 ? '+' : ''}${r.gd}</td><td class="pts">${r.pts}</td>${full ? `<td class="wide"><span class="form">${r.form.map((f) => `<i class="${f.r}">${f.r.toUpperCase()}</i>`).join('')}</span></td>` : ''}</tr>`; }).join('')}</tbody></table></div>${zoned ? zoneKey() : ''}</div>`;
}
const SIDES = [['table', 'All'], ['tableHome', 'Home'], ['tableAway', 'Away']];
function tablePage(_, q) {
  const by = SIDES.some(([k]) => k === q.get('by')) ? q.get('by') : 'table';
  if (!S.table.length) return `<h1 style="margin-bottom:14px">Table</h1>${leagueBar()}${NONE}`;
  return `<div class="head"><h1>Table</h1><span class="soft sm">${LEAGUES[S.league].name}</span></div>${leagueBar()}<div class="chips" role="group" aria-label="Matches counted">${SIDES.map(([k, n]) => `<button data-tb="${k}" aria-pressed="${k === by}">${n}</button>`).join('')}</div>${tableHtml(S[by])}${S.table.some((r) => r.live) ? '<p class="soft sm">Highlighted clubs are playing now. Their points count the score as it stands.</p>' : ''}`;
}

// The match page is loaded when first needed, with the same version tag as this file
let match;
async function matchPage(args, q) {
  if (!match) window.loading?.start();
  try { match ||= (await import(`./match.js${new URL(import.meta.url).search}`)).default({ S, esc, shirt, club, api, fmt, time, tiles, shown, isLive, stateText, note, list, tableHtml, toast, render, color, fantasy: FANTASY, shareBtn }); } finally { window.loading?.stop(); }
  return match.page(args, q);
}

const BOARDS = { goals: ['Goals', 'goals'], assists: ['Assists', 'assists'], clean_sheets: ['Clean sheets', 'clean sheets'], saves: ['Saves', 'saves'], yellow: ['Yellow cards', 'yellow cards'], red: ['Red cards', 'red cards'] };
async function statsPage(_, q) {
  const pl = S.league === 'pl', got = await api(pl ? '/pl/stats' : '/stats');
  // The Premier League service may not send every figure: offer only the lists that have something in them
  const boards = Object.entries(BOARDS).filter(([b]) => !pl || b === 'goals' || got.some((p) => p[b] > 0));
  const k = boards.some(([b]) => b === q.get('by')) ? q.get('by') : 'goals';
  const all = got.filter((p) => p[k] > 0 && (k !== 'clean_sheets' || ['GK', 'DEF'].includes(p.pos))).sort((a, b) => b[k] - a[k] || a.minutes - b.minutes || a.name.localeCompare(b.name)).slice(0, 25);
  let rank = 0;
  return `<h1 style="margin-bottom:14px">Player stats</h1>${leagueBar()}<div class="chips" role="group" aria-label="Statistic">${boards.map(([id, [n]]) => `<button data-by="${id}" aria-pressed="${id === k}">${n}</button>`).join('')}</div>
  ${all.length ? `<div class="card" data-shot="stats" data-shot-rows=".pl" data-shot-title="${esc(BOARDS[k][0])}" data-shot-sub="Top players">${all.map((p, i) => { if (!i || all[i - 1][k] !== p[k]) rank = i + 1; return `<a class="pl" href="/player/${p.id}"><span class="pos">${rank}</span>${shirt(club(p.club))}<span class="n"><b>${esc(p.name)}</b><br><span class="soft sm">${esc(club(p.club).name)} · ${p.apps} match${p.apps === 1 ? '' : 'es'}</span></span><span class="v">${p[k]}</span></a>`; }).join('')}</div>` : note(`No ${BOARDS[k][1]} recorded`, 'This list fills in as match details arrive.')}`;
}

function clubsPage() {
  const cs = Object.values(S.clubs);
  if (!cs.length) return `<h1 style="margin-bottom:14px">Clubs</h1>${leagueBar()}${NONE}`;
  return `<h1>Clubs</h1><p class="soft" style="margin:4px 0 14px">Star your clubs to see their matches first.</p>${leagueBar()}<div class="card">${cs.map((c) => `<div class="clubrow"><a href="/club/${c.id}">${shirt(c)}${esc(c.name)}</a>${star(c)}</div>`).join('')}</div>`;
}
const squadRows = (squad) => `<div class="card">${squad.map((p) => `<${isPl(p.id) ? 'div' : 'a'} class="pl" ${isPl(p.id) ? '' : `href="/player/${p.id}"`}><span class="pos">${p.pos}</span><span class="n">${esc(p.name)}</span><span class="soft sm">${p.apps} match${p.apps === 1 ? '' : 'es'}, ${p.goals} goal${p.goals === 1 ? '' : 's'}</span></${isPl(p.id) ? 'div' : 'a'}>`).join('')}</div>`;
const clubNums = (t) => (t ? `<div class="card nums"><div><b>${t.pos}</b>Position</div><div><b>${t.pts}</b>Points</div><div><b>${t.w}-${t.d}-${t.l}</b>Won-drawn-lost</div><div><b>${t.gf}:${t.ga}</b>Goals</div></div>` : '');
const clubMatches = (id) => { const ms = S.matches.filter((m) => m.home === id || m.away === id); return { now: ms.filter(isLive), next: ms.filter((m) => !m.finished && !isLive(m) && !['CANC', 'ABD'].includes(m.status)).slice(0, 5), done: ms.filter((m) => m.finished).reverse().slice(0, 10) }; };
async function clubPics(id) {
  const c = S.clubs[id], squad = await api(`/squad/${id}`), { now, next, done } = clubMatches(id), soon = [...now, ...next], t = S.table.find((r) => r.club === id);
  return { title: c.name, link: `/club/${id}`, items: [
    { sub: 'This season', html: `<div><div class="title">${shirt(c)}<div><h1>${esc(c.name)}</h1></div></div>${clubNums(t)}${soon.length ? `<div class="head"><h2>Next matches</h2></div>${list(soon, { date: true })}` : ''}</div>` },
    done.length && { sub: 'Latest results', html: list(done, { date: true }), rows: '.m' }, squad.length && { sub: 'Squad', html: squadRows(squad), rows: '.pl' }].filter(Boolean) };
}
async function clubPage([id]) {
  const c = S.clubs[id]; if (!c) return missing();
  const squad = await api(`/squad/${c.id}`);
  const { now, next, done } = clubMatches(c.id), t = S.table.find((r) => r.club === c.id);
  return `<div class="title">${shirt(c)}<div><h1>${esc(c.name)}</h1></div>${star(c)}</div>
    ${clubNums(t)}${shareRow(shareBtn(`club:${c.id}`, 'Share club'))}
    ${now.length ? `<div class="head"><h2>Playing now</h2></div>${list(now)}` : ''}
    ${next.length ? `<div class="head"><h2>Next matches</h2></div>${list(next, { date: true })}` : ''}
    ${done.length ? `<div class="head"><h2>Results</h2></div>${list(done, { date: true })}` : ''}
    <div class="head"><h2>Squad</h2></div>${squad.length ? squadRows(squad) : note('Squad not available', 'Players appear once the feed sends this club’s squad.')}`;
}
let profile;
/** A Premier League player: the season figures the data service sends, and the club's matches. */
async function plPlayerPics(id) {
  const box = document.createElement('div'); box.innerHTML = await plPlayerPage(id);
  const p = box.querySelector('h1').textContent, heads = [...box.querySelectorAll(':scope > .head')], after = (h) => h.nextElementSibling.outerHTML;
  return { title: p, link: `/player/${id}`, items: [{ sub: 'This season', html: `<div>${box.querySelector('.title').outerHTML}${heads.slice(0, 2).map(after).join('')}</div>` },
    heads.length > 2 && { sub: 'Club matches', html: `<div>${heads.slice(2).map((h) => h.outerHTML + after(h)).join('')}</div>` }].filter(Boolean) };
}
async function plPlayerPage(id) {
  const all = await api('/pl/stats'), p = all.find((x) => x.id === id);
  if (!p) return `<h1 style="margin-bottom:14px">Player</h1>${note('No figures for this player', 'Premier League players appear here once they have scored this season.', '<a class="btn" href="/stats?league=pl">Player stats</a>')}`;
  const c = club(p.club), POS = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' };
  const place = (k) => { const above = all.filter((x) => x[k] > p[k]).length + 1; return p[k] ? `${above}${all.some((x) => x !== p && x[k] === p[k]) ? ' (level)' : ''}` : ''; };
  const age = (d) => { const b = new Date(d), n = new Date(); return n.getFullYear() - b.getFullYear() - (n < new Date(n.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0); };
  const figures = [[p.goals, 'Goals'], [p.assists, 'Assists'], [p.apps, 'Matches'], p.penalties != null && [p.penalties, 'Penalties scored'], p.apps && [(p.goals / p.apps).toFixed(2), 'Goals per match'],
    p.minutes && [p.minutes, 'Minutes'], ...['clean_sheets', 'saves', 'yellow', 'red'].map((k) => p[k] && [p[k], BOARDS[k][0]])].filter(Boolean);
  const info = [['Team', `<a href="/club/${c.id}">${esc(c.name)}</a>`], ['Position', esc(p.role || POS[p.pos] || '')], ['Nationality', esc(p.nationality || '')],
    ['Date of birth', p.born ? `${fmt(`${p.born}T12:00:00Z`, { day: 'numeric', month: 'short', year: 'numeric' })} <span class="soft">(${age(p.born)})</span>` : ''], ['Shirt number', p.number], ['Place among scorers', place('goals')]].filter(([, v]) => v);
  const ms = S.matches.filter((m) => m.home === c.id || m.away === c.id), done = ms.filter((m) => m.finished).slice(-5).reverse(), next = ms.filter((m) => !m.finished && !['CANC', 'ABD'].includes(m.status)).slice(0, 3);
  return `<div class="title">${shirt(c)}<div><h1>${esc(p.name)}</h1><span class="soft">${esc(c.name)}</span></div></div>${shareRow(shareBtn(`plplayer:${id}`, 'Share player'))}
    <div class="head"><h2>This season</h2><span class="soft sm">Premier League</span></div><div class="card nums three">${figures.map(([v, n]) => `<div><b>${v}</b>${n}</div>`).join('')}</div>
    <div class="head"><h2>About</h2></div><div class="card info">${info.map(([k, v]) => `<div><span class="soft sm">${k}</span><b>${v}</b></div>`).join('')}</div>
    ${next.length ? `<div class="head"><h2>${esc(c.name)}: next matches</h2></div>${list(next, { date: true })}` : ''}${done.length ? `<div class="head"><h2>${esc(c.name)}: last results</h2></div>${list(done, { date: true })}` : ''}`;
}
async function playerPage(args, q) {
  if (isPl(Number(args[0]))) return plPlayerPage(Number(args[0]));
  if (!profile) window.loading?.start();
  try { profile ||= (await import(`./player.js${new URL(import.meta.url).search}`)).default({ S, esc, shirt, club, api, fmt, note, render, color, fantasy: FANTASY, shareBtn }); } finally { window.loading?.stop(); }
  return profile.page(args, q);
}

async function fantasyPage() {
  const f = await api('/fantasy');
  return `<section class="promo"><h1>Manage your own team</h1><p>Pick 15 players from the league, choose a captain and score points from the same matches you follow here. Start a private league with friends.</p>
    <a class="btn main" href="${esc(FANTASY)}">Open Maravvi Fantasy</a>${f.next ? `<p style="margin:14px 0 0" class="sm">Gameweek ${f.next.number} deadline: ${fmt(f.next.deadline, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>` : ''}</section>
    <div class="head"><h2>Leaderboard</h2><span class="soft sm">${f.teams} team${f.teams === 1 ? '' : 's'}</span></div>
    ${f.top.length ? `<div class="card">${f.top.map((t, i) => `<div class="pl"><span class="pos">${i + 1}</span><span class="n"><b>${esc(t.team)}</b><br><span class="soft sm">${esc(t.manager)}</span></span><span class="v">${t.points}</span></div>`).join('')}</div>` : note('Nobody has picked a team yet', 'Be the first on the leaderboard.')}`;
}

/* ---------- Alerts ---------- */
const KIND = { goal: 'Goals, with half-time and full time', yellow: 'Yellow cards', red: 'Red cards', sub: 'Substitutions', end: 'Half-time and full time' };
// Choices saved before yellow cards and substitutions existed: everything stays everything, and kick-off is gone
const myKinds = () => { const k = store.get('kinds', Object.keys(KIND)); return k.includes('start') ? (k.length === 4 ? Object.keys(KIND) : k.filter((x) => x !== 'start')) : k; };
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const iOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const currentSub = async () => { if (!canPush) return null; const r = await navigator.serviceWorker.getRegistration(); return r ? r.pushManager.getSubscription() : null; };
async function alertsPage() {
  if (!canPush) return `<h1 style="margin-bottom:14px">Match alerts</h1>${iOS ? note('Add Maravvi Score to your Home Screen first', 'On iPhone, alerts work from the Home Screen app. In Safari, tap Share, then Add to Home Screen. Open it from there and come back to this page.') : note('This browser cannot show alerts', 'Open Maravvi Score in Chrome, Edge or Firefox to turn them on.')}`;
  const on = !!(await currentSub()), kinds = myKinds(), all = store.get('all', false), allPl = store.get('allPl', false), two = !!LG.pl;
  const pick = (lg, name, on, label) => `${two ? `<h3 class="soft" style="margin-bottom:8px">${LEAGUES[lg].name}</h3>` : ''}<div class="card"><label class="check"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span><b>${label}</b></span></label>${Object.values(LG[lg]?.clubs || {}).map((c) => `<label class="check"><input type="checkbox" name="club" value="${c.id}" ${follow.has(c.id) ? 'checked' : ''}>${shirt(c)}<span>${esc(c.name)}</span></label>`).join('')}</div>`;
  return `<h1>Match alerts</h1><p class="soft" style="margin:4px 0 16px">Get a notification when something happens, even with the app closed.</p>
    ${Notification.permission === 'denied' ? note('Notifications are blocked', 'Allow notifications for this site in your browser settings, then reload this page.') : ''}
    <form id="alerts"><div class="head"><h2>Tell me about</h2></div><div class="card">${Object.entries(KIND).map(([k, n]) => `<label class="check"><input type="checkbox" name="kind" value="${k}" ${kinds.includes(k) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
    <div class="head"><h2>For these clubs</h2></div>${pick('mw', 'all', all, two ? 'Every FDH Premiership match' : 'Every match')}${two ? pick('pl', 'allPl', allPl, 'Every Premier League match') : ''}
    <div class="acts"><button class="btn main" type="submit">${on ? 'Save changes' : 'Turn on alerts'}</button>${on ? '<button class="btn" type="button" id="off">Turn off alerts</button>' : ''}</div></form>`;
}
const b64 = (s) => Uint8Array.from(atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function saveAlerts(form) {
  const f = new FormData(form), kinds = f.getAll('kind'), all = f.has('all'), allPl = f.has('allPl'), clubs = f.getAll('club').map(Number);
  if (!kinds.length) return toast('Choose at least one kind of alert.');
  if (!all && !allPl && !clubs.length) return toast('Choose a club, or every match.');
  if (await Notification.requestPermission() !== 'granted') { toast('Notifications were not allowed.'); return render(); }
  const reg = await navigator.serviceWorker.ready;
  const key = b64((await api('/alerts/key')).key);
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api('/alerts', { sub: sub.toJSON(), clubs, all, allPl, kinds });
  follow = new Set(clubs); store.set('follow', clubs); store.set('kinds', kinds); store.set('all', all); store.set('allPl', allPl);
  toast('Alerts saved.'); render();
}
/** Starring a club later also updates the alerts already switched on. */
async function syncAlerts() {
  const sub = await currentSub(); if (!sub) return;
  await api('/alerts', { sub: sub.toJSON(), clubs: [...follow], all: store.get('all', false), allPl: store.get('allPl', false), kinds: myKinds() });
}

/* ---------- Routing ---------- */
const missing = () => note('Page not found', 'That match, club or player is not here.', '<a href="/">See all matches</a>');
const I = (p) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const NAV = [['/', 'Matches', I('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14M7 10v4M17 10v4"/>')], ['/table', 'Table', I('<path d="M4 6h16M4 12h16M4 18h16"/>')], ['/stats', 'Stats', I('<path d="M5 20v-7M12 20V4M19 20v-11"/>')], ['/clubs', 'Clubs', I('<path d="M12 3 4 6v6c0 5 4 8 8 9 4-1 8-4 8-9V6Z"/>')], ['/fantasy', 'Fantasy', I('<path d="M7 4h10v5a5 5 0 0 1-10 0ZM7 6H4c0 3 1 4 3 4M17 6h3c0 3-1 4-3 4M12 14v4M8 20h8"/>')]];
const ROUTES = [[/^\/$/, matchesPage, 'Matches', '/'], [/^\/table$/, tablePage, 'Table', '/table'], [/^\/match\/(\d+)$/, matchPage, 'Match', '/'], [/^\/stats$/, statsPage, 'Player stats', '/stats'], [/^\/clubs$/, clubsPage, 'Clubs', '/clubs'], [/^\/club\/(\d+)$/, clubPage, 'Club', '/clubs'], [/^\/player\/(\d+)$/, playerPage, 'Player', '/stats'], [/^\/fantasy$/, fantasyPage, 'Fantasy', '/fantasy'], [/^\/alerts$/, alertsPage, 'Match alerts', '']];
let turn = 0;
async function render({ moved = false } = {}) {
  const my = ++turn, url = new URL(location.href);
  const r = ROUTES.find(([re]) => re.test(url.pathname));
  $('#nav').innerHTML = NAV.map(([h, n, i]) => `<a href="${h}" ${r && r[3] === h ? 'aria-current="page"' : ''}>${i}${n}</a>`).join('');
  use(leagueFor(url));
  let html;
  try { html = r ? await r[1](url.pathname.match(r[0]).slice(1), url.searchParams) : missing(); }
  catch (e) { console.error(e); html = e.status === 404 ? missing() : note('Could not load this page', 'Check your connection and try again.', '<button class="btn" data-retry>Try again</button>'); }
  if (my !== turn) return; // the person has already moved on
  const strip = $('.days')?.scrollLeft;
  app.innerHTML = (S.simulated ? '<p class="soft sm mark">Simulated</p>' : '') + (S.offline ? '<p class="soft sm">No connection. These are the last scores we have.</p>' : '') + html;
  const h1 = $('#app h1');
  document.title = `${h1 && url.pathname !== '/' ? h1.textContent : r ? r[2] : 'Not found'} — Maravvi Score`;
  const sel = $('.days [aria-current]');
  if (sel) { const box = sel.parentElement; box.scrollLeft = moved || strip == null ? sel.offsetLeft - box.offsetLeft - box.clientWidth / 2 + sel.offsetWidth / 2 : strip; }
  if (/^\/player\/\d{1,9}$/.test(url.pathname)) profile?.after();
  match?.after(); if (!url.pathname.startsWith('/match/')) match?.close(); else match?.refresh();
  if (moved) { scrollTo(0, 0); app.focus({ preventScroll: true }); }
}
const go = (href) => { if (stale) { location.href = href; return; } history.pushState(null, '', href); render({ moved: true }); };

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (b?.dataset.pics) {
    if (b.classList.contains('is-busy')) return;
    const [what, arg] = b.dataset.pics.split(':');
    try { return await window.sharePictures(b, await PICS[what](arg)); } catch (err) { console.error(err); return toast('Could not make the picture.'); }
  }
  if (b?.dataset.star) {
    const id = Number(b.dataset.star), on = !follow.has(id);
    if (on) follow.add(id); else follow.delete(id);
    store.set('follow', [...follow]); b.setAttribute('aria-pressed', on);
    toast(on ? `Following ${club(id).name}` : `Stopped following ${club(id).name}`);
    return syncAlerts().catch(() => toast('Your alerts could not be updated. Open Alerts and save again.'));
  }
  if (b?.dataset.lg) { const lg = b.dataset.lg; store.set('league', lg); history.replaceState(null, '', `${location.pathname}${lg === 'pl' ? '?league=pl' : ''}`); await render({ moved: true }); return $(`[data-lg=${lg}]`)?.focus(); }
  const inPl = S.league === 'pl' ? '&league=pl' : '';
  if (b?.dataset.by) { history.replaceState(null, '', `/stats?by=${b.dataset.by}${inPl}`); await render(); return $(`[data-by=${b.dataset.by}]`)?.focus(); }
  if (b?.dataset.tb) { history.replaceState(null, '', `/table?by=${b.dataset.tb}${inPl}`); await render(); return $(`[data-tb=${b.dataset.tb}]`)?.focus(); }
  if (b && 'retry' in b.dataset) return load();
  if (b?.id === 'off') {
    b.disabled = true;
    try { const s = await currentSub(); if (s) { await api('/alerts/off', { endpoint: s.endpoint }); await s.unsubscribe(); } toast('Alerts are off.'); render(); }
    catch (err) { toast(err.message); b.disabled = false; }
    return;
  }
  const a = e.target.closest('a');
  if (!a || a.target || a.origin !== location.origin || e.ctrlKey || e.metaKey || e.shiftKey || a.hash) return;
  e.preventDefault(); go(a.pathname + a.search);
});
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'alerts') return;
  e.preventDefault(); const b = e.target.querySelector('[type=submit]'); b.disabled = true;
  try { await saveAlerts(e.target); } catch (err) { toast(err.message); } finally { b.disabled = false; }
});
addEventListener('popstate', () => render({ moved: true }));

/* ---------- Data and live updates ---------- */
function take(lg, d) { LG[lg] = { clubs: Object.fromEntries(d.clubs.map((c) => [c.id, c])), matches: d.matches, table: d.table, tableHome: d.tableHome, tableAway: d.tableAway, simulated: !!d.simulated, source: d.source }; }
async function load(only = ['mw', 'pl']) {
  const get = { mw: async () => { take('mw', await api('/home')); S.loaded = true; }, pl: async () => { const d = await api('/pl/home'); if (d.matches.length) take('pl', d); else delete LG.pl; } };
  const r = await Promise.allSettled(only.map((lg) => get[lg]()));
  S.offline = r.some((x) => x.status === 'rejected') || !navigator.onLine;
  if (!S.loaded) { app.innerHTML = note('Could not load the scores', 'Check your connection and try again.', '<button class="btn" data-retry>Try again</button>'); return; }
  if (location.pathname !== '/alerts' || !$('#alerts')) await render(); // never wipe a half-filled form
}
/** ids: the matches that changed, so only their league is fetched again. */
async function refresh(ids) {
  const only = Array.isArray(ids) && ids.length ? ['mw', 'pl'].filter((lg) => ids.some((x) => isPl(x) === (lg === 'pl'))) : undefined;
  const before = Object.fromEntries(S.matches.map((m) => [m.id, `${m.hs}-${m.as}`]));
  await load(only);
  S.matches.filter((m) => m.started && before[m.id] && before[m.id] !== `${m.hs}-${m.as}`).forEach((m) => document.querySelectorAll(`[data-m="${m.id}"]`).forEach((el) => el.classList.add('scored')));
}
let es, last = 0;
function connect() {
  es?.close(); es = new EventSource('/api/live');
  es.addEventListener('matches', (e) => { last = Date.now(); const ids = JSON.parse(e.data); setTimeout(() => refresh(ids), Math.random() * 1500); }); // spread the load
}
// Hidden pages cost no data; coming back catches up at once
document.addEventListener('visibilitychange', () => { if (document.hidden) es?.close(); else if (stale && !document.querySelector('form:focus-within, dialog[open]')) location.reload(); else { connect(); refresh(); } });
addEventListener('online', () => refresh()); addEventListener('offline', () => { S.offline = true; render(); });
setInterval(() => {
  if (document.hidden) return;
  if (es?.readyState !== 1 && Date.now() - last > 60000) { last = Date.now(); if (es?.readyState === 2) connect(); refresh(); }
  document.querySelectorAll('.is-live[data-m]').forEach((el) => { const m = S.matches.find((x) => x.id === Number(el.dataset.m)); const st = el.querySelector('.st'); if (m && st && isLive(m)) st.textContent = minuteOf(m); });
}, 20000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
load().then(connect);
