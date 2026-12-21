const $ = (q) => document.querySelector(q);
const app = $('#app');
const FANTASY = document.body.dataset.fantasy;
const TZ = 'Africa/Blantyre';
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { clubs: {}, matches: [], table: [], simulated: false, loaded: false, offline: false };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };
let follow = new Set(store.get('follow', []));

const api = async (path, body) => {
  const r = await fetch(`/api${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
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
const club = (id) => S.clubs[id] || { id, name: 'Club', short: '' };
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

/* ---------- Pages ---------- */
const byDay = () => { const d = {}; S.matches.forEach((m) => (d[dayKey(m.kickoff)] ||= []).push(m)); return d; };
function matchesPage(_, q) {
  if (!S.matches.length) return NONE;
  const days = byDay(), keys = Object.keys(days).sort(), today = dayKey(new Date());
  // Today, else the next matchday, else the last one played
  const pick = days[q.get('day')] ? q.get('day') : days[today] ? today : keys.find((k) => k > today) || keys.at(-1);
  const mine = (m) => follow.has(m.home) || follow.has(m.away);
  const today_ = days[pick], live = S.matches.filter(isLive).filter((m) => dayKey(m.kickoff) !== pick);
  const fav = today_.filter(mine), rest = today_.filter((m) => !mine(m));
  const order = (a) => [...a].sort((x, y) => isLive(y) - isLive(x));
  return `<h1 class="skip">Matches</h1><nav class="days" aria-label="Matchdays">${keys.map((k) => `<a href="/?day=${k}" ${k === pick ? 'aria-current="date"' : ''}>${k === today ? 'Today' : fmt(`${k}T10:00:00Z`, { weekday: 'short' })}<b>${fmt(`${k}T10:00:00Z`, { day: 'numeric', month: 'short' })}</b></a>`).join('')}</nav>
    ${live.length ? `<div class="head"><h2>Live now</h2></div>${list(live)}` : ''}
    <div class="head"><h2>${longDay(pick)}</h2><span class="soft sm">Gameweek ${[...new Set(today_.map((m) => m.gw))].join(', ')}</span></div>
    ${fav.length && rest.length ? `<h3 class="soft" style="margin-bottom:8px">Your clubs</h3>${list(order(fav))}<h3 class="soft" style="margin-bottom:8px">Other matches</h3>${list(order(rest))}` : list(order(today_))}`;
}

function tableHtml(rows = S.table, full = true) {
  return `<div class="card scroll"><table><thead><tr><th>#</th><th class="club">Club</th><th><abbr title="Played">P</abbr></th>${full ? '<th><abbr title="Won">W</abbr></th><th><abbr title="Drawn">D</abbr></th><th><abbr title="Lost">L</abbr></th><th class="wide">Goals</th>' : ''}<th><abbr title="Goal difference">GD</abbr></th><th>Pts</th>${full ? '<th class="wide">Form</th>' : ''}</tr></thead><tbody>
  ${rows.map((r) => { const c = club(r.club); return `<tr class="${r.live ? 'live' : ''} ${follow.has(c.id) ? 'mine' : ''}"><td>${r.pos}</td><td class="club"><a href="/club/${c.id}">${shirt(c)}${esc(c.name)}</a></td><td>${r.p}</td>${full ? `<td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td class="wide">${r.gf}:${r.ga}</td>` : ''}<td>${r.gd > 0 ? '+' : ''}${r.gd}</td><td class="pts">${r.pts}</td>${full ? `<td class="wide"><span class="form">${r.form.map((f) => `<i class="${f.r}">${f.r.toUpperCase()}</i>`).join('')}</span></td>` : ''}</tr>`; }).join('')}</tbody></table></div>`;
}
function tablePage() {
  if (!S.table.length) return `<h1 style="margin-bottom:14px">Table</h1>${NONE}`;
  return `<div class="head"><h1>Table</h1><span class="soft sm">FDH Bank Premiership</span></div>${tableHtml()}${S.table.some((r) => r.live) ? '<p class="soft sm">Highlighted clubs are playing now. Their points count the score as it stands.</p>' : ''}`;
}

async function matchPage([id]) {
  const d = await api(`/match/${Number(id)}`);
  const m = { ...d.match, ...(S.matches.find((x) => x.id === d.match.id) || {}) }; m.events = d.match.events;
  const h = club(m.home), a = club(m.away);
  const ev = (m.events || []).filter((e) => e.player || String(e.type).toLowerCase() !== 'subst');
  const evHtml = ev.map((e) => {
    const t = String(e.type).toLowerCase(), dt = e.detail || '';
    const missed = /missed/i.test(dt), goal = t === 'goal' && !missed;
    const main = goal ? `${esc(e.player || 'Goal')}${/own/i.test(dt) ? ' (own goal)' : /penalty/i.test(dt) ? ' (pen)' : ''}` : t === 'card' ? `<span class="${/red|second/i.test(dt) ? 'rc' : 'yc'}" role="img" aria-label="${/red|second/i.test(dt) ? 'Red' : 'Yellow'} card"></span> ${esc(e.player || '')}` : t === 'goal' ? `${esc(e.player || '')} missed a penalty` : esc(e.player || dt);
    const sub = goal ? (e.assist ? `Assist: ${esc(e.assist)}` : 'Goal') : t === 'subst' ? `Substitution${e.assist ? ` with ${esc(e.assist)}` : ''}` : '';
    return `<div class="ev ${e.club === 'home' ? 'home' : ''} ${goal ? 'goal' : ''}"><span class="min">${e.min ?? ''}${e.extra ? `+${e.extra}` : ''}'</span><span class="x">${main}${sub ? `<small>${sub}</small>` : ''}</span></div>`;
  }).join('');
  // Results without a timeline: list scorers and cards from the player figures, without minutes
  const x = (n) => (n > 1 ? ` ×${n}` : '');
  const tally = d.players.filter((p) => p.goals || p.own_goals || p.yellow || p.red).sort((p, q) => q.goals - p.goals || q.own_goals - p.own_goals).map((p) => `<div class="ev ${p.club === h.id ? 'home' : ''} ${p.goals ? 'goal' : ''}"><span class="min"></span><span class="x">${p.red ? '<span class="rc" role="img" aria-label="Red card"></span> ' : ''}${p.yellow ? '<span class="yc" role="img" aria-label="Yellow card"></span> ' : ''}${esc(p.name)}${p.goals || p.own_goals ? `<small>${[p.goals ? `Goal${x(p.goals)}` : '', p.own_goals ? `Own goal${x(p.own_goals)}` : ''].filter(Boolean).join(', ')}</small>` : ''}</span></div>`);
  const side = (c) => { const ps = d.players.filter((p) => p.club === c.id && p.minutes > 0); return `<div><div class="head"><h3>${esc(c.name)}</h3></div><div class="card">${ps.map((p) => `<a class="pl" href="/player/${p.id}"><span class="pos">${p.pos}</span><span class="n">${esc(p.name)}</span><span class="soft sm">${p.minutes} min</span></a>`).join('') || '<div class="note">Not announced yet.</div>'}</div></div>`; };
  const past = S.matches.filter((x) => x.finished && x.id !== m.id && [x.home, x.away].includes(m.home) && [x.home, x.away].includes(m.away));
  const text = shown(m) ? `${h.name} ${m.hs ?? 0}–${m.as ?? 0} ${a.name} (${stateText(m)})` : `${h.name} v ${a.name}, ${fmt(m.kickoff, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
  return `<section class="board ${isLive(m) ? 'is-live' : ''}" data-m="${m.id}"><h1 class="skip">${esc(h.name)} v ${esc(a.name)}</h1><div class="meta">Gameweek ${m.gw} · ${fmt(m.kickoff, { weekday: 'short', day: 'numeric', month: 'short' })}, ${time(m.kickoff)}${m.venue ? `<br>${esc(m.venue)}` : ''}</div>
    <div class="row"><a href="/club/${h.id}">${shirt(h)}${esc(h.name)}</a><div class="mid">${shown(m) ? tiles(m) : `<span class="ko">${time(m.kickoff)}</span>`}<span class="st">${stateText(m)}</span></div><a href="/club/${a.id}">${shirt(a)}${esc(a.name)}</a></div></section>
    <div class="acts"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`${S.simulated ? 'Simulated match: ' : ''}${text}\n${location.origin}/match/${m.id}`)}">Share on WhatsApp</a>${m.finished ? '' : '<a class="btn main" href="/alerts">Get goal alerts</a>'}</div>
    ${ev.length ? `<div class="head"><h2>Match events</h2></div><div class="card">${evHtml}</div>` : tally.length ? `<div class="head"><h2>Goals and cards</h2></div><div class="card">${tally.join('')}</div>` : shown(m) ? (m.finished ? '' : note('No events yet', 'Goals and cards appear here as they are reported.')) : ''}
    ${d.players.length ? `<div class="head"><h2>Who played</h2></div><div class="two">${side(h)}${side(a)}</div>` : ''}
    ${past.length ? `<div class="head"><h2>Earlier this season</h2></div>${list(past, { date: true })}` : ''}
    <div class="head"><h2>In the table</h2></div>${tableHtml(S.table.filter((r) => r.club === m.home || r.club === m.away), false)}`;
}

const BOARDS = { goals: ['Goals', 'goals'], assists: ['Assists', 'assists'], clean_sheets: ['Clean sheets', 'clean sheets'], saves: ['Saves', 'saves'], yellow: ['Yellow cards', 'yellow cards'], red: ['Red cards', 'red cards'] };
async function statsPage(_, q) {
  const k = BOARDS[q.get('by')] ? q.get('by') : 'goals';
  const all = (await api('/stats')).filter((p) => p[k] > 0 && (k !== 'clean_sheets' || ['GK', 'DEF'].includes(p.pos))).sort((a, b) => b[k] - a[k] || a.minutes - b.minutes || a.name.localeCompare(b.name)).slice(0, 25);
  let rank = 0;
  return `<h1 style="margin-bottom:14px">Player stats</h1><div class="chips" role="group" aria-label="Statistic">${Object.entries(BOARDS).map(([id, [n]]) => `<button data-by="${id}" aria-pressed="${id === k}">${n}</button>`).join('')}</div>
  ${all.length ? `<div class="card">${all.map((p, i) => { if (!i || all[i - 1][k] !== p[k]) rank = i + 1; return `<a class="pl" href="/player/${p.id}"><span class="pos">${rank}</span>${shirt(club(p.club))}<span class="n"><b>${esc(p.name)}</b><br><span class="soft sm">${esc(club(p.club).name)} · ${p.apps} match${p.apps === 1 ? '' : 'es'}</span></span><span class="v">${p[k]}</span></a>`; }).join('')}</div>` : note(`No ${BOARDS[k][1]} recorded`, 'This list fills in as match details arrive.')}`;
}

function clubsPage() {
  const cs = Object.values(S.clubs);
  if (!cs.length) return `<h1 style="margin-bottom:14px">Clubs</h1>${NONE}`;
  return `<h1>Clubs</h1><p class="soft" style="margin:4px 0 14px">Star your clubs to see their matches first.</p><div class="card">${cs.map((c) => `<div class="clubrow"><a href="/club/${c.id}">${shirt(c)}${esc(c.name)}</a>${star(c)}</div>`).join('')}</div>`;
}
async function clubPage([id]) {
  const c = S.clubs[id]; if (!c) return missing();
  const squad = await api(`/squad/${c.id}`);
  const ms = S.matches.filter((m) => m.home === c.id || m.away === c.id), t = S.table.find((r) => r.club === c.id);
  const now = ms.filter(isLive), next = ms.filter((m) => !m.finished && !isLive(m) && !['CANC', 'ABD'].includes(m.status)).slice(0, 5), done = ms.filter((m) => m.finished).reverse();
  return `<div class="title">${shirt(c)}<div><h1>${esc(c.name)}</h1></div>${star(c)}</div>
    ${t ? `<div class="card nums"><div><b>${t.pos}</b>Position</div><div><b>${t.pts}</b>Points</div><div><b>${t.w}-${t.d}-${t.l}</b>Won-drawn-lost</div><div><b>${t.gf}:${t.ga}</b>Goals</div></div>` : ''}
    ${now.length ? `<div class="head"><h2>Playing now</h2></div>${list(now)}` : ''}
    ${next.length ? `<div class="head"><h2>Next matches</h2></div>${list(next, { date: true })}` : ''}
    ${done.length ? `<div class="head"><h2>Results</h2></div>${list(done.slice(0, 10), { date: true })}` : ''}
    <div class="head"><h2>Squad</h2></div>${squad.length ? `<div class="card">${squad.map((p) => `<a class="pl" href="/player/${p.id}"><span class="pos">${p.pos}</span><span class="n">${esc(p.name)}</span><span class="soft sm">${p.apps} match${p.apps === 1 ? '' : 'es'}, ${p.goals} goal${p.goals === 1 ? '' : 's'}</span></a>`).join('')}</div>` : note('Squad not available', 'Players appear once the feed sends this club’s squad.')}`;
}
async function playerPage([id]) {
  const p = await api(`/player/${Number(id)}`), c = club(p.club);
  const log = p.log.map((l) => ({ ...l, m: S.matches.find((m) => m.id === l.match) })).filter((l) => l.m);
  return `<div class="title">${shirt(c)}<div><h1>${esc(p.name)}</h1><a href="/club/${c.id}">${esc(c.name)}</a> <span class="soft">· ${POS[p.pos] || ''}</span></div></div>
    <div class="card nums">${[['apps', 'Matches'], ['minutes', 'Minutes'], ['goals', 'Goals'], ['assists', 'Assists'], ...(p.pos === 'GK' ? [['saves', 'Saves']] : []), ['yellow', 'Yellow'], ['red', 'Red']].map(([k, n]) => `<div><b>${p[k]}</b>${n}</div>`).join('')}</div>
    ${log.length ? `<div class="head"><h2>Match by match</h2></div><div class="card">${log.map((l) => `<a class="pl" href="/match/${l.match}"><span class="n">${esc(club(l.m.home).name)} ${l.m.hs ?? ''}–${l.m.as ?? ''} ${esc(club(l.m.away).name)}<br><span class="soft sm">${fmt(l.m.kickoff, { day: 'numeric', month: 'short' })} · ${l.minutes} min</span></span><span class="v">${[l.goals ? `${l.goals} goal${l.goals > 1 ? 's' : ''}` : '', l.assists ? `${l.assists} assist${l.assists > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ')}</span></a>`).join('')}</div>` : ''}`;
}

async function fantasyPage() {
  const f = await api('/fantasy');
  return `<section class="promo"><h1>Manage your own team</h1><p>Pick 15 players from the league, choose a captain and score points from the same matches you follow here. Start a private league with friends.</p>
    <a class="btn main" href="${esc(FANTASY)}">Open Maravvi Fantasy</a>${f.next ? `<p style="margin:14px 0 0" class="sm">Gameweek ${f.next.number} deadline: ${fmt(f.next.deadline, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>` : ''}</section>
    <div class="head"><h2>Leaderboard</h2><span class="soft sm">${f.teams} team${f.teams === 1 ? '' : 's'}</span></div>
    ${f.top.length ? `<div class="card">${f.top.map((t, i) => `<div class="pl"><span class="pos">${i + 1}</span><span class="n"><b>${esc(t.team)}</b><br><span class="soft sm">${esc(t.manager)}</span></span><span class="v">${t.points}</span></div>`).join('')}</div>` : note('Nobody has picked a team yet', 'Be the first on the leaderboard.')}`;
}

/* ---------- Alerts ---------- */
const KIND = { goal: 'Goals', start: 'Kick-off and postponements', end: 'Full time', red: 'Red cards' };
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const iOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const currentSub = async () => { if (!canPush) return null; const r = await navigator.serviceWorker.getRegistration(); return r ? r.pushManager.getSubscription() : null; };
async function alertsPage() {
  if (!canPush) return `<h1 style="margin-bottom:14px">Goal alerts</h1>${iOS ? note('Add Maravvi Score to your Home Screen first', 'On iPhone, alerts work from the Home Screen app. In Safari, tap Share, then Add to Home Screen. Open it from there and come back to this page.') : note('This browser cannot show alerts', 'Open Maravvi Score in Chrome, Edge or Firefox to turn them on.')}`;
  const on = !!(await currentSub()), kinds = store.get('kinds', Object.keys(KIND)), all = store.get('all', false);
  return `<h1>Goal alerts</h1><p class="soft" style="margin:4px 0 16px">Get a notification when something happens, even with the app closed.</p>
    ${Notification.permission === 'denied' ? note('Notifications are blocked', 'Allow notifications for this site in your browser settings, then reload this page.') : ''}
    <form id="alerts"><div class="head"><h2>Tell me about</h2></div><div class="card">${Object.entries(KIND).map(([k, n]) => `<label class="check"><input type="checkbox" name="kind" value="${k}" ${kinds.includes(k) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
    <div class="head"><h2>For these clubs</h2></div><div class="card"><label class="check"><input type="checkbox" name="all" ${all ? 'checked' : ''}><span><b>Every match</b></span></label>${Object.values(S.clubs).map((c) => `<label class="check"><input type="checkbox" name="club" value="${c.id}" ${follow.has(c.id) ? 'checked' : ''}>${shirt(c)}<span>${esc(c.name)}</span></label>`).join('')}</div>
    <div class="acts"><button class="btn main" type="submit">${on ? 'Save changes' : 'Turn on alerts'}</button>${on ? '<button class="btn" type="button" id="off">Turn off alerts</button>' : ''}</div></form>`;
}
const b64 = (s) => Uint8Array.from(atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function saveAlerts(form) {
  const f = new FormData(form), kinds = f.getAll('kind'), all = f.has('all'), clubs = f.getAll('club').map(Number);
  if (!kinds.length) return toast('Choose at least one kind of alert.');
  if (!all && !clubs.length) return toast('Choose a club, or every match.');
  if (await Notification.requestPermission() !== 'granted') { toast('Notifications were not allowed.'); return render(); }
  const reg = await navigator.serviceWorker.ready;
  const key = b64((await api('/alerts/key')).key);
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api('/alerts', { sub: sub.toJSON(), clubs, all, kinds });
  follow = new Set(clubs); store.set('follow', clubs); store.set('kinds', kinds); store.set('all', all);
  toast('Alerts saved.'); render();
}
/** Starring a club later also updates the alerts already switched on. */
async function syncAlerts() {
  const sub = await currentSub(); if (!sub) return;
  await api('/alerts', { sub: sub.toJSON(), clubs: [...follow], all: store.get('all', false), kinds: store.get('kinds', Object.keys(KIND)) });
}

/* ---------- Routing ---------- */
const missing = () => note('Page not found', 'That match, club or player is not here.', '<a href="/">See all matches</a>');
const I = (p) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const NAV = [['/', 'Matches', I('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14M7 10v4M17 10v4"/>')], ['/table', 'Table', I('<path d="M4 6h16M4 12h16M4 18h16"/>')], ['/stats', 'Stats', I('<path d="M5 20v-7M12 20V4M19 20v-11"/>')], ['/clubs', 'Clubs', I('<path d="M12 3 4 6v6c0 5 4 8 8 9 4-1 8-4 8-9V6Z"/>')], ['/fantasy', 'Fantasy', I('<path d="M7 4h10v5a5 5 0 0 1-10 0ZM7 6H4c0 3 1 4 3 4M17 6h3c0 3-1 4-3 4M12 14v4M8 20h8"/>')]];
const ROUTES = [[/^\/$/, matchesPage, 'Matches', '/'], [/^\/table$/, tablePage, 'Table', '/table'], [/^\/match\/(\d+)$/, matchPage, 'Match', '/'], [/^\/stats$/, statsPage, 'Player stats', '/stats'], [/^\/clubs$/, clubsPage, 'Clubs', '/clubs'], [/^\/club\/(\d+)$/, clubPage, 'Club', '/clubs'], [/^\/player\/(\d+)$/, playerPage, 'Player', '/stats'], [/^\/fantasy$/, fantasyPage, 'Fantasy', '/fantasy'], [/^\/alerts$/, alertsPage, 'Goal alerts', '']];
let turn = 0;
async function render({ moved = false } = {}) {
  const my = ++turn, url = new URL(location.href);
  const r = ROUTES.find(([re]) => re.test(url.pathname));
  $('#nav').innerHTML = NAV.map(([h, n, i]) => `<a href="${h}" ${r && r[3] === h ? 'aria-current="page"' : ''}>${i}${n}</a>`).join('');
  let html;
  try { html = r ? await r[1](url.pathname.match(r[0]).slice(1), url.searchParams) : missing(); }
  catch (e) { html = e.status === 404 ? missing() : note('Could not load this page', 'Check your connection and try again.', '<button class="btn" data-retry>Try again</button>'); }
  if (my !== turn) return; // the person has already moved on
  const strip = $('.days')?.scrollLeft;
  app.innerHTML = (S.simulated ? '<p class="sim"><b>Simulated season.</b> Fixtures, players and results are made up for testing. They are not real matches.</p>' : '') + (S.offline ? '<p class="soft sm">No connection. These are the last scores we have.</p>' : '') + html;
  const h1 = $('#app h1');
  document.title = `${h1 && url.pathname !== '/' ? h1.textContent : r ? r[2] : 'Not found'} — Maravvi Score`;
  const sel = $('.days [aria-current]');
  if (sel) { const box = sel.parentElement; box.scrollLeft = moved || strip == null ? sel.offsetLeft - box.offsetLeft - box.clientWidth / 2 + sel.offsetWidth / 2 : strip; }
  if (moved) { scrollTo(0, 0); app.focus({ preventScroll: true }); }
}
const go = (href) => { history.pushState(null, '', href); render({ moved: true }); };

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (b?.dataset.star) {
    const id = Number(b.dataset.star), on = !follow.has(id);
    if (on) follow.add(id); else follow.delete(id);
    store.set('follow', [...follow]); b.setAttribute('aria-pressed', on);
    toast(on ? `Following ${club(id).name}` : `Stopped following ${club(id).name}`);
    return syncAlerts().catch(() => toast('Your alerts could not be updated. Open Alerts and save again.'));
  }
  if (b?.dataset.by) { history.replaceState(null, '', `/stats?by=${b.dataset.by}`); await render(); return $(`[data-by=${b.dataset.by}]`)?.focus(); }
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
function take(d) { S.clubs = Object.fromEntries(d.clubs.map((c) => [c.id, c])); S.matches = d.matches; S.table = d.table; S.simulated = !!d.simulated; S.loaded = true; }
async function load() {
  try { take(await api('/home')); S.offline = !navigator.onLine; } catch { S.offline = true; }
  if (!S.loaded) { app.innerHTML = note('Could not load the scores', 'Check your connection and try again.', '<button class="btn" data-retry>Try again</button>'); return; }
  if (location.pathname !== '/alerts' || !$('#alerts')) await render(); // never wipe a half-filled form
}
async function refresh() {
  const before = Object.fromEntries(S.matches.map((m) => [m.id, `${m.hs}-${m.as}`]));
  await load();
  S.matches.filter((m) => m.started && before[m.id] && before[m.id] !== `${m.hs}-${m.as}`).forEach((m) => document.querySelectorAll(`[data-m="${m.id}"]`).forEach((el) => el.classList.add('scored')));
}
let es, last = 0;
function connect() {
  es?.close(); es = new EventSource('/api/live');
  es.addEventListener('matches', () => { last = Date.now(); setTimeout(refresh, Math.random() * 1500); }); // spread the load
}
// Hidden pages cost no data; coming back catches up at once
document.addEventListener('visibilitychange', () => { if (document.hidden) es?.close(); else { connect(); refresh(); } });
addEventListener('online', refresh); addEventListener('offline', () => { S.offline = true; render(); });
setInterval(() => {
  if (document.hidden) return;
  if (es?.readyState !== 1 && Date.now() - last > 60000) { last = Date.now(); if (es?.readyState === 2) connect(); refresh(); }
  document.querySelectorAll('.is-live[data-m]').forEach((el) => { const m = S.matches.find((x) => x.id === Number(el.dataset.m)); const st = el.querySelector('.st'); if (m && st && isLive(m)) st.textContent = minuteOf(m); });
}, 20000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
load().then(connect);
