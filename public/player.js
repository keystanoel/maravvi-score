// Player profile: Details, Matches, Career, Season, Media and Fantasy.
export default function setup(ctx) {
  const { S, esc, shirt, club, api, fmt, note, render, color, fantasy, shareBtn } = ctx;
  const TABS = [['details', 'Details'], ['matches', 'Matches'], ['career', 'Career'], ['season', 'Season'], ['media', 'Media'], ['fantasy', 'Fantasy']];
  const POS = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' };
  const FLAG = { Malawi: '🇲🇼', Zambia: '🇿🇲', Zimbabwe: '🇿🇼', Mozambique: '🇲🇿', Tanzania: '🇹🇿', 'South Africa': '🇿🇦', Nigeria: '🇳🇬', 'DR Congo': '🇨🇩', Burundi: '🇧🇮' };
  let cur = null, other = null, everyone = null, keep = false, seasonPick = 0;
  const head = (t, r = '') => `<div class="head"><h2>${t}</h2>${r ? `<span class="soft sm">${r}</span>` : ''}</div>`;
  const cls = (r) => (r >= 8 ? 'r3' : r >= 7 ? 'r2' : r >= 6 ? 'r1' : 'r0');
  const badge = (r, big) => (r == null ? '' : `<b class="rt ${cls(r)} ${big ? 'big' : ''}">${Number(r).toFixed(1)}</b>`);
  const mk = (v) => `MK ${v >= 10 ? Math.round(v) : v.toFixed(1)}m`;
  const age = (d) => { const b = new Date(d), n = new Date(); return n.getFullYear() - b.getFullYear() - (n < new Date(n.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0); };
  const opp = (x) => club(x.side === 'home' ? x.away : x.home);
  const res = (x) => { const [f, a] = x.side === 'home' ? [x.hs, x.as] : [x.as, x.hs]; return f > a ? 'w' : f < a ? 'l' : 'd'; };
  const when = (x) => fmt(x.kickoff, { day: 'numeric', month: 'short' });

  /** Bars of ratings, oldest on the left. */
  function ratingBars(list, label) {
    if (!list.length) return note('No ratings yet', 'Ratings appear after his first match.');
    const w = Math.max(14, Math.min(34, 340 / list.length)), avg = list.reduce((s, x) => s + x.rating, 0) / list.length, y = (r) => 100 - (r - 3) * (90 / 7);
    return `<div class="card pad"><svg class="rbars" viewBox="0 0 ${list.length * w} 104" preserveAspectRatio="none" role="img" aria-label="${esc(label)}">${list.map((x, i) => `<a href="/match/${x.id}"><rect x="${i * w + 2}" y="${y(x.rating)}" width="${w - 4}" height="${104 - y(x.rating)}" class="${cls(x.rating)}"><title>${esc(`${opp(x).name}, ${when(x)}: ${x.rating.toFixed(1)}`)}</title></rect></a>`).join('')}<line x1="0" x2="${list.length * w}" y1="${y(avg)}" y2="${y(avg)}" class="avg"/></svg>
      <div class="mlabel soft sm"><span>${when(list[0])}</span><span>Average ${avg.toFixed(2)} (dashed line)</span><span>${when(list.at(-1))}</span></div></div>`;
  }
  function radar(a, b) {
    const n = a.length, pt = (v, i) => { const t = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [100 + Math.cos(t) * v * 0.78, 100 + Math.sin(t) * v * 0.78]; };
    const poly = (vals, c) => `<polygon points="${vals.map(([, v], i) => pt(v, i).join(',')).join(' ')}" class="${c}"/>`;
    return `<svg class="radar" viewBox="-30 -8 260 216" role="img" aria-label="Attributes">${[25, 50, 75, 100].map((r) => `<polygon points="${a.map((_, i) => pt(r, i).join(',')).join(' ')}" class="grid"/>`).join('')}
      ${a.map((_, i) => `<line x1="100" y1="100" x2="${pt(100, i)[0]}" y2="${pt(100, i)[1]}" class="grid"/>`).join('')}${b ? poly(b, 'pb') : ''}${poly(a, 'pa')}
      ${a.map(([k, v], i) => { const [x, y] = pt(118, i); return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle">${k} <tspan class="va">${v}</tspan>${b ? `<tspan class="vb"> ${b[i][1]}</tspan>` : ''}</text>`; }).join('')}</svg>`;
  }

  /* ---------- Details ---------- */
  function details() {
    const { player: p, details: d, totals: t } = cur, c = club(p.club);
    const info = [['Team', `<a href="/club/${c.id}">${esc(c.name)}</a>`], ['Position', POS[p.pos]], ...(d ? [['Nationality', `${FLAG[d.nationality] || ''} ${esc(d.nationality)}`], ['Date of birth', `${fmt(`${d.dob}T12:00:00Z`, { day: 'numeric', month: 'short', year: 'numeric' })} <span class="soft">(${age(d.dob)})</span>`],
      ['Shirt number', d.number], ['Height', `${d.height} cm`], ['Preferred foot', d.foot]] : [])];
    const change = d && d.value - d.startValue;
    const value = d ? `${head('Market value')}<div class="card pad mv"><div><b>${mk(d.value)}</b><span class="${change > 0 ? 'up' : change < 0 ? 'dn' : 'soft'}">${change ? `${change > 0 ? '▲' : '▼'} ${mk(Math.abs(change))} this season` : 'No change this season'}</span></div>
      ${d.valueTrail.length > 1 ? (() => { const v = [d.startValue, ...d.valueTrail.map((x) => x.value)], lo = Math.min(...v), hi = Math.max(...v), y = (x) => 46 - ((x - lo) / (hi - lo || 1)) * 40; return `<svg viewBox="0 0 ${(v.length - 1) * 10} 50" preserveAspectRatio="none" class="spark" aria-hidden="true"><polyline points="${v.map((x, i) => `${i * 10},${y(x)}`).join(' ')}"/></svg>`; })() : ''}
      <p class="soft sm">Goes up when he plays well, down when he doesn't: it follows his average rating over his last five matches.</p></div>` : '';
    const year = cur.matches.filter((x) => x.rating != null && new Date(x.kickoff) > Date.now() - 365 * 864e5).reverse();
    const last10 = cur.matches.filter((x) => x.spot).slice(0, 10);
    const ax = (x) => x.spot ? [6 + (x.spot[1] / 100) * 148, 4 + (x.spot[0] / 100) * 92] : null;
    const pitchView = last10.length ? `<div class="card pad"><svg class="heat" viewBox="0 0 160 100" role="img" aria-label="Where he played in his last ${last10.length} matches, attacking to the right"><rect width="160" height="100" rx="3" class="gr"/><path d="M3 3H157V97H3ZM80 3V97M3 27H22V73H3M157 27H138V73H157" class="ln"/><circle cx="80" cy="50" r="12" class="ln"/>
      ${last10.map((x, i) => { const [cx, cy] = ax(x); return `<a href="/match/${x.id}"><circle cx="${cx}" cy="${cy}" r="5.5" class="dotp" style="opacity:${1 - i * 0.07}"><title>${esc(`${opp(x).name}, ${when(x)}`)}</title></circle><text x="${cx}" y="${cy + 0.4}" class="dn2">${i + 1}</text></a>`; }).join('')}</svg>
      <p class="soft sm">Average position in each of his last ${last10.length} matches; 1 is the most recent. Attacking left to right.</p></div>` : note('No matches yet', 'His positions appear after his first match.');
    const tr = d ? `${head('Transfer history')}<div class="card">${d.transfers.map((x) => `<div class="pl"><span class="n"><b>${esc(x.to)}</b><br><span class="soft sm">from ${esc(x.from)} · ${fmt(`${x.date}T12:00:00Z`, { month: 'short', year: 'numeric' })}</span></span><span class="sm">${esc(x.fee)}</span></div>`).join('')}</div>` : '';
    const cmp = !cur.attributes ? '' : radar(cur.attributes, other && other.attributes);
    const opts = everyone ? everyone.filter((x) => x.id !== p.id && (p.pos === 'GK') === (x.pos === 'GK')) : [];
    const attrs = cur.attributes ? `${head('Attribute overview', 'This season')}<div class="card pad">${other ? `<div class="mlabel pad0"><span><i class="mh"></i>${esc(p.name)}</span><span><i class="ma"></i>${esc(other.player.name)}</span></div>` : ''}${cmp}
      <label class="lb" for="cmpp">Compare with</label><select id="cmpp"><option value="">Choose a ${p.pos === 'GK' ? 'goalkeeper' : 'player'}</option>${Object.values(S.clubs).map((k) => `<optgroup label="${esc(k.name)}">${opts.filter((x) => x.club === k.id).map((x) => `<option value="${x.id}" ${other && other.player.id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select>
      ${other ? (() => { const a = cur.totals, b = other.totals, row = (n, x, y, f = (v) => v) => `<div class="pl"><span class="v ${x > y ? 'win' : ''}">${f(x)}</span><span class="n c">${n}</span><span class="v ${y > x ? 'win' : ''}">${f(y)}</span></div>`;
        return `<div class="card cmpt">${row('Average rating', a.avg ?? 0, b.avg ?? 0, (v) => (v ? v.toFixed(2) : '–'))}${row('Matches', a.apps, b.apps)}${row('Minutes', a.minutes, b.minutes)}${row('Goals', a.goals, b.goals)}${row('Assists', a.assists, b.assists)}${p.pos === 'GK' ? row('Saves', a.saves, b.saves) + row('Clean sheets', a.cleanSheets, b.cleanSheets) : ''}<a class="pl" href="/player/${other.player.id}"><span class="n c">Open ${esc(other.player.name)}’s profile</span></a></div>`; })() : ''}</div>` : '';
    return `<div class="card info">${info.map(([k, v]) => `<div><span class="soft sm">${k}</span><b>${v}</b></div>`).join('')}${d ? '' : '<div class="wide2"><span class="soft sm">Nationality, date of birth, height, foot and value</span><b class="soft">Not supplied by the results feed</b></div>'}</div>
      ${value}${head('Ratings, last 12 months', year.length ? `${year.length} match${year.length === 1 ? '' : 'es'}` : '')}${ratingBars(year, 'Match ratings over the last 12 months')}
      ${attrs || `${head('Attribute overview')}${note('No figures yet', 'His attributes appear after his first match.')}`}${head('Positions, last 10 matches')}${pitchView}${tr}`;
  }

  /* ---------- Matches ---------- */
  function matches() {
    if (!cur.matches.length) return note('No matches yet', 'His club’s matches appear here once they kick off.');
    const STATE = { started: (x) => (x.off ? `Started, off ${x.off}'` : `Started · ${x.minutes}'`), sub: (x) => `Came on ${x.on}' · ${x.minutes}'`, unused: () => 'On the bench, did not come on', out: () => 'Not in the squad', none: () => 'Did not play' };
    return `<div class="card">${cur.matches.map((x) => { const o = opp(x), r = res(x); return `<a class="pm" href="/match/${x.id}">
      <span class="dt soft sm">${when(x)}<br>GW ${x.gw}</span>${shirt(o)}<span class="n"><b>${x.side === 'home' ? 'v' : '@'} ${esc(o.name)}</b>${x.motm ? ' <span class="motm" role="img" aria-label="Man of the match" title="Man of the match">★</span>' : ''}<br><span class="soft sm">${STATE[x.state](x)}</span></span>
      <span class="ga">${'⚽'.repeat(Math.min(3, x.goals))}${x.assists ? `<span class="as">A${x.assists > 1 ? `×${x.assists}` : ''}</span>` : ''}${x.yellow ? '<span class="yc"></span>' : ''}${x.red ? '<span class="rc"></span>' : ''}</span>
      <span class="sc2 ${x.finished ? r : ''}">${x.side === 'home' ? `${x.hs}–${x.as}` : `${x.as}–${x.hs}`}</span>${x.rating != null ? badge(x.rating) : '<span class="rt none">–</span>'}</a>`; }).join('')}</div>
      <p class="soft sm">Score shown from his club’s side. ${cur.simulated ? '' : 'Bench and squad details appear only when the results feed supplies line-ups.'}</p>`;
  }

  /* ---------- Career ---------- */
  function career() {
    const all = cur.career, apps = all.reduce((s, x) => s + x.apps, 0), rated = all.filter((x) => x.rating != null);
    const avg = rated.length ? rated.reduce((s, x) => s + x.rating * x.apps, 0) / Math.max(1, rated.reduce((s, x) => s + x.apps, 0)) : null;
    const leagues = [...new Set(all.map((x) => x.league))];
    return `<div class="card nums"><div><b>${all.length}</b>Season${all.length === 1 ? '' : 's'}</div><div><b>${apps}</b>Matches</div><div><b>${all.reduce((s, x) => s + x.goals, 0)}</b>Goals</div><div><b>${avg ? avg.toFixed(2) : '–'}</b>Avg rating</div></div>
      ${head('Leagues played in')}<div class="card">${leagues.map((l) => { const s = all.filter((x) => x.league === l); return `<div class="pl"><span class="n"><b>${esc(l)}</b><br><span class="soft sm">${s.length} season${s.length === 1 ? '' : 's'}, ${s.reduce((t, x) => t + x.apps, 0)} matches, ${s.reduce((t, x) => t + x.goals, 0)} goals</span></span></div>`; }).join('')}</div>
      ${head('Season by season')}<div class="card scroll"><table><thead><tr><th class="club">Season</th><th class="club">Club</th><th><abbr title="Matches">M</abbr></th><th><abbr title="Goals">G</abbr></th><th><abbr title="Assists">A</abbr></th><th>Rating</th></tr></thead><tbody>
      ${all.map((x) => `<tr ${x.current ? 'class="pickd"' : ''}><td class="club"><b>${x.season}</b></td><td class="club">${esc(x.club)}<br><span class="soft sm">${esc(x.league)}</span></td><td>${x.apps}</td><td>${x.goals}</td><td>${x.assists}</td><td>${x.rating != null ? badge(x.rating) : '–'}</td></tr>`).join('')}</tbody></table></div>
      ${cur.simulated ? '<p class="soft sm">Earlier seasons are made up for the simulated season.</p>' : '<p class="soft sm">Only this season so far. Earlier seasons appear as they are played.</p>'}`;
  }

  /* ---------- Season ---------- */
  function season() {
    const list = cur.career, s = list[Math.min(seasonPick, list.length - 1)], t = cur.totals;
    const chips = `<div class="chips" role="group" aria-label="Season">${list.map((x, i) => `<button data-pseason="${i}" aria-pressed="${x === s}">${x.season}</button>`).join('')}</div>`;
    if (!s.current) return `${chips}<div class="card pad"><b>${esc(s.club)}</b> · ${esc(s.league)}</div><div class="card nums"><div><b>${s.apps}</b>Matches</div><div><b>${s.goals}</b>Goals</div><div><b>${s.assists}</b>Assists</div><div><b>${s.rating.toFixed(2)}</b>Avg rating</div></div><p class="soft sm">Only totals are kept for earlier seasons.</p>`;
    const list2 = cur.matches.filter((x) => x.rating != null).reverse();
    const n = (k, v) => `<div><b>${v}</b>${k}</div>`, p90 = (v) => (t.minutes ? ((v / t.minutes) * 90).toFixed(2) : '0');
    return `${chips}<div class="card pad seasonhead"><div>${badge(t.avg, true)}</div><div><b>Average rating ${t.avg != null ? t.avg.toFixed(2) : '–'}</b><br><span class="soft sm">${t.rank ? `${t.rank}${['th', 'st', 'nd', 'rd'][t.rank % 10 > 3 || [11, 12, 13].includes(t.rank % 100) ? 0 : t.rank % 10]} of ${t.ranked} at ${esc(club(cur.player.club).name)}` : 'Not ranked yet'}${t.best ? ` · best <a href="/match/${t.best.match}">${t.best.rating.toFixed(1)}</a>` : ''}</span></div></div>
      ${head('Rating in each match')}${ratingBars(list2, 'Match ratings this season')}
      ${head('Season figures', esc(s.season))}<div class="card nums">${n('Matches', t.apps)}${n('Started', t.starts)}${n('As substitute', t.subApps)}${n('Unused sub', t.unused)}${n('Minutes', t.minutes)}${n('Goals', t.goals)}${n('Assists', t.assists)}${['GK', 'DEF'].includes(cur.player.pos) ? n('Clean sheets', t.cleanSheets) : ''}${cur.player.pos === 'GK' ? n('Saves', t.saves) : ''}${n('Yellow cards', t.yellow)}${n('Red cards', t.red)}${n('Man of the match', t.motm)}${n('Fans’ player of the match', t.potm)}</div>
      ${t.minutes ? `${head('Per 90 minutes')}<div class="card nums">${n('Goals', p90(t.goals))}${n('Assists', p90(t.assists))}${t.withStats ? n('Shots', p90(t.shots || 0)) + n('Passes', p90(t.passes || 0)) + n('Tackles', p90(t.tackles || 0)) : ''}</div>` : ''}`;
  }

  /* ---------- Media ---------- */
  const yt = (u) => (String(u).match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/) || [])[1];
  const web = (u) => /^https:\/\//i.test(u || '');
  function media() {
    if (!cur.media.length) return note('No photos or videos yet', 'News that names him, and highlights of matches he played in, appear here.');
    return `<div class="med">${cur.media.map((n) => { const id = yt(n.video), img = web(n.image) ? n.image : id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : ''; const x = n.match && cur.matches.find((y) => y.id === n.match);
      return `<a class="card" target="_blank" rel="noopener" href="${esc(web(n.video) ? n.video : `${fantasy}/#/news/${n.id}`)}">${img ? `<span class="im"><img src="${esc(img)}" alt="" loading="lazy">${web(n.video) ? '<i aria-hidden="true">▶</i>' : ''}</span>` : ''}<span class="tx"><b>${esc(n.title)}</b><span class="soft sm">${x ? `Match highlights · v ${esc(opp(x).name)}` : web(n.video) ? 'Video' : 'News'} · ${fmt(n.at, { day: 'numeric', month: 'short' })}</span></span></a>`; }).join('')}</div>`;
  }

  /* ---------- Fantasy ---------- */
  function fantasyTab() {
    const f = cur.fantasy, max = Math.max(1, ...f.gameweeks.map((g) => g.points));
    const status = { a: '', d: 'Doubtful', i: 'Injured', s: 'Suspended', u: 'Not in the squad' }[cur.player.status];
    return `<div class="card nums"><div><b>K${f.price.toFixed(1)}m</b>Price</div><div><b>${f.total}</b>Points</div><div><b>${f.form}</b>Form</div><div><b>${f.selected}%</b>Selected by</div></div>
      ${status ? `<p class="lnote"><b>${status}.</b> ${esc(cur.player.reason || '')}${cur.player.status === 'd' && cur.player.chance != null ? ` ${cur.player.chance}% chance of playing.` : ''}</p>` : ''}
      ${head('Points per gameweek')}${f.gameweeks.length ? `<div class="card">${f.gameweeks.slice().reverse().map((g) => `<div class="pl"><span class="pos">GW ${g.gw}</span><span class="n"><span class="bar"><i style="width:${(Math.max(0, g.points) / max) * 100}%"></i></span><span class="soft sm">${g.minutes} min</span></span><span class="v">${g.points}</span></div>`).join('')}</div>` : note('No points yet', 'Points appear after his first gameweek.')}
      ${head('Price changes')}${f.prices.length ? `<div class="card">${f.prices.slice().reverse().map((x) => `<div class="pl"><span class="pos">GW ${x.gw}</span><span class="n">K${x.old.toFixed(1)}m → K${x.new.toFixed(1)}m</span><span class="v ${x.new > x.old ? 'up' : 'dn'}">${x.new > x.old ? '▲' : '▼'}</span></div>`).join('')}</div>` : '<div class="card pad soft">His price has not changed this season.</div>'}
      <div class="acts" style="margin-top:16px"><a class="btn main" href="${esc(fantasy)}/#/stats/players">Pick him in Maravvi Fantasy</a></div>
      <p class="soft sm">Form is his average points over the last three gameweeks. Selected by: share of Fantasy teams with him in their squad (${f.picked}).</p>`;
  }

  /* ---------- Pictures to share ---------- */
  const hero = (p, c, d) => `<section class="phero" style="--kit:${color(c.color)}"><div class="pshirt">${shirt({ ...c, logo: null })}${d ? `<span>${d.number}</span>` : ''}</div><div class="pt"><h1>${esc(p.name)}</h1><a href="/club/${c.id}">${esc(c.name)}</a><span> · ${POS[p.pos]}${d ? ` · ${FLAG[d.nationality] || ''} ${age(d.dob)} yrs` : ''}</span></div>${cur.totals.avg != null ? `<div class="pr">${badge(cur.totals.avg, true)}<span>Season<br>rating</span></div>` : ''}</section>`;
  function pics() {
    const p = cur.player, c = club(p.club), t = cur.totals, n = (k, v) => `<div><b>${v}</b>${k}</div>`, last = cur.matches.length ? matches() : '';
    return { title: p.name, link: `/player/${p.id}`, items: [
      { sub: 'This season', html: `<div>${hero(p, c, cur.details)}<div class="card nums">${n('Matches', t.apps)}${n('Goals', t.goals)}${n('Assists', t.assists)}${n('Minutes', t.minutes)}</div></div>` },
      last && { sub: 'Latest matches', html: last.slice(0, last.lastIndexOf('<p class="soft sm">')), rows: '.pm', first: true },
      cur.attributes && { sub: 'Attributes, this season', html: `<div class="card pad">${radar(cur.attributes)}</div>` }].filter(Boolean) };
  }

  /* ---------- Page ---------- */
  const BODY = { details, matches, career, season, media, fantasy: fantasyTab };
  async function page([id], q) {
    id = Number(id);
    if (!keep || !cur || cur.player.id !== id) { cur = await api(`/player/${id}`); other = null; seasonPick = 0; }
    keep = false;
    const tab = BODY[q.get('tab')] ? q.get('tab') : 'details', p = cur.player, c = club(p.club), d = cur.details;
    if (tab === 'details' && !everyone && cur.attributes) everyone = await api('/players').catch(() => []);
    return `${hero(p, c, d)}<div class="share-row">${shareBtn('player', 'Share player')}</div>
      <nav class="tabs" aria-label="Player sections">${TABS.map(([k, n]) => `<button data-ptab="${k}" ${k === tab ? 'aria-current="page"' : ''}>${n}</button>`).join('')}</nav>${BODY[tab]()}`;
  }
  function after() { const b = document.querySelector('[data-ptab][aria-current]'); if (b) b.parentElement.scrollLeft = b.offsetLeft - b.parentElement.offsetLeft - b.parentElement.clientWidth / 2 + b.offsetWidth / 2; }
  const re = async (sel) => { keep = true; await render(); document.querySelector(sel)?.focus({ preventScroll: true }); };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !location.pathname.startsWith('/player/')) return;
    if (b.dataset.ptab) { history.replaceState(null, '', `${location.pathname}?tab=${b.dataset.ptab}`); return re(`[data-ptab=${b.dataset.ptab}]`); }
    if (b.dataset.pseason) { seasonPick = Number(b.dataset.pseason); return re(`[data-pseason="${seasonPick}"]`); }
  });
  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'cmpp') return;
    other = e.target.value ? await api(`/player/${Number(e.target.value)}`).catch(() => null) : null;
    re('#cmpp');
  });
  return { page, after, pics };
}
