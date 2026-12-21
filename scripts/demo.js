// Local practice only: fills a LOCAL database with made-up results and plays live matches, then starts the app.
//   createdb score_demo && FANTASY_DIR=../maravvi-fantansy npm run demo
// Refuses to touch anything that is not on this computer.
const fs = require('fs');
const path = require('path');
const url = process.env.DATABASE_URL || 'postgres://localhost:5432/score_demo';
const u = new URL(url);
if (!['localhost', '127.0.0.1'].includes(u.hostname) || !/demo/.test(u.pathname)) {
  console.error('The demo only runs on a local database with "demo" in its name.'); process.exit(1);
}
process.env.DATABASE_URL = url;
const { query } = require('../src/db');
const NAMES = ['Nyasa Big Bullets', 'Silver Strikers', 'Mighty Wanderers', 'Civil Service United', 'MAFCO FC', 'Moyale Barracks', 'Kamuzu Barracks', 'Blue Eagles', 'Karonga United', 'Creck Sporting Club', 'Mighty Tigers', 'Ekhaya FC', 'Masters FC', 'Red Lions', 'Luanar Mitundu', 'Dedza Dynamos'];
const COL = ['#c8102e', '#8a8f94', '#0050a0', '#1b5e20', '#0d47a1', '#2e7d32', '#1a237e', '#1565c0', '#f57f17', '#6a1b9a', '#ff8f00', '#00897b', '#212121', '#b71c1c', '#33691e', '#4e342e'];
let s = 11; const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; const pick = (a) => a[Math.floor(rnd() * a.length)];
const goals = () => pick([0, 0, 1, 1, 1, 2, 2, 3]);

(async () => {
  await query('DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS score CASCADE; CREATE SCHEMA public');
  await query(fs.readFileSync(path.join(process.env.FANTASY_DIR || '../maravvi-fantansy', 'src/schema.sql'), 'utf8'));
  const squad = {};
  for (let i = 0; i < 16; i++) {
    await query('INSERT INTO clubs (name, short_name, color, ext_id) VALUES ($1,$2,$3,$4)', [NAMES[i], `C${i}`, COL[i], 100 + i]);
    squad[i + 1] = [];
    for (let k = 0; k < 14; k++) {
      const pos = k < 1 ? 'GK' : k < 5 ? 'DEF' : k < 9 ? 'MID' : 'FWD';
      const r = await query("INSERT INTO players (club_id, name, position, price, ext_id) VALUES ($1,$2,$3,5,$4) RETURNING id, name, position", [i + 1, `Demo Player ${i * 14 + k + 1}`, pos, i * 100 + k + 1]);
      squad[i + 1].push(r.rows[0]);
    }
  }
  const now = Date.now(); const ids = [...Array(16)].map((_, i) => i + 1);
  let ext = 1; const live = [];
  for (let g = 1; g <= 8; g++) {
    // Gameweek 6 is today
    const day = new Date(now + (g - 6) * 7 * 864e5);
    const gw = (await query('INSERT INTO gameweeks (number, name, deadline) VALUES ($1,$2,$3) RETURNING id', [g, `Gameweek ${g}`, new Date(+day - 5 * 3600e3)])).rows[0].id;
    for (let j = 0; j < 8; j++) {
      let h = ids[j], a = ids[15 - j]; if (g % 2) [h, a] = [a, h];
      const past = g < 6 || (g === 6 && j > 4), on = g === 6 && j < 3;
      const ko = g === 6 ? new Date(now + (on ? -30 : past ? -150 : 90) * 60000) : new Date(new Date(day).setUTCHours(j < 4 ? 12 : 15, 30, 0, 0));
      const hs = past ? goals() : on ? 0 : null, as = past ? goals() : on ? 0 : null;
      const f = (await query(`INSERT INTO fixtures (gameweek_id, home_club_id, away_club_id, kickoff, venue, home_score, away_score, started, finished, status, elapsed, ext_id, synced_at, events)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),'[]') RETURNING id`, [gw, h, a, ko, 'Demo Stadium', hs, as, past || on, past, past ? 'FT' : on ? '1H' : 'NS', on ? 28 : null, ext++])).rows[0].id;
      if (!past && !on) continue;
      const ev = [];
      for (const [c, n, n2, side] of [[h, hs, as, 'home'], [a, as, hs, 'away']]) {
        const st = squad[c].slice(0, 11).map((p) => ({ p, goals: 0, assists: 0, yellow: 0 }));
        for (let i = 0; i < n; i++) { const x = pick(st.slice(5)), y = pick(st.slice(1).filter((q) => q !== x)); x.goals++; y.assists++; ev.push({ min: 1 + Math.floor(rnd() * 89), club: side, type: 'Goal', detail: 'Normal Goal', player: x.p.name, assist: y.p.name }); }
        if (rnd() > 0.4) { const x = pick(st); x.yellow = 1; ev.push({ min: 1 + Math.floor(rnd() * 89), club: side, type: 'Card', detail: 'Yellow Card', player: x.p.name }); }
        for (const x of st) await query('INSERT INTO player_stats (player_id, fixture_id, minutes, goals, assists, yellow, goals_conceded) VALUES ($1,$2,$3,$4,$5,$6,$7)', [x.p.id, f, past ? 90 : 28, x.goals, x.assists, past ? x.yellow : 0, n2]);
      }
      await query('UPDATE fixtures SET events=$1 WHERE id=$2', [JSON.stringify(past ? ev.sort((x, y) => x.min - y.min) : []), f]);
      if (on) live.push({ f, h, a });
    }
    ids.splice(1, 0, ids.pop()); // next round: everyone meets someone new
  }
  // A generated fixture and a sample player, which must not show up once real matches exist
  await query("INSERT INTO fixtures (gameweek_id, home_club_id, away_club_id, kickoff) VALUES (1,1,1,NOW())");
  await query("INSERT INTO players (club_id, name, position, price, news) VALUES (1,'SHOULD NOT SHOW','GK',5,'Sample player')");
  if (process.env.DEMO_STATIC !== '1') {
    setInterval(async () => {
      const m = pick(live), home = rnd() > 0.45, min = 30 + Math.floor(rnd() * 15), pl = pick(squad[home ? m.h : m.a].slice(5));
      await query(`UPDATE fixtures SET ${home ? 'home_score=home_score' : 'away_score=away_score'}+1, elapsed=$1, synced_at=NOW(), events=events||$2::jsonb WHERE id=$3`,
        [min, JSON.stringify([{ min, club: home ? 'home' : 'away', type: 'Goal', detail: 'Normal Goal', player: pl.name }]), m.f]);
    }, 25000);
  }
  require('../src/server');
})().catch((e) => { console.error(e); process.exit(1); });
