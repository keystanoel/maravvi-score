const path = require('path');
const fs = require('fs');
const express = require('express');
const compression = require('compression');
const { migrate, query } = require('./db');
const crypto = require('crypto');
const D = require('./data');
const C = require('./centre');
const PL = require('./player');
const push = require('./push');
const EPL = require('./pl');
const watcher = require('./watcher');

const APP_URL = (process.env.APP_URL || 'https://score.maravvi.com').replace(/\/$/, '');
const FANTASY_URL = (process.env.FANTASY_URL || 'https://fantasy.maravvi.com').replace(/\/$/, '');
const VERSION = (process.env.RAILWAY_GIT_COMMIT_SHA || String(Date.now())).slice(0, 12);
const PUB = path.join(__dirname, '..', 'public');
const page = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8').replaceAll('{{V}}', VERSION).replaceAll('{{FANTASY}}', FANTASY_URL);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DEFAULT = EPL.on() ? { title: 'Maravvi Score — live Malawi and Premier League scores', desc: 'Live scores, fixtures, tables and goal alerts for the FDH Bank Premiership and the English Premier League.' }
  : { title: 'Maravvi Score — live Malawi football scores', desc: 'Live scores, fixtures, the league table and goal alerts for the FDH Bank Premiership.' };

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req, res, next) => { res.set({ 'X-App-Version': VERSION, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' }); next(); });
app.get('/api/live', watcher.stream); // before compression, which would hold events back
app.use(compression());
app.use(express.json({ limit: '10kb' }));

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const id = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0; };
// Many phones asking at once share one database read
const cache = new Map();
function shared(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.p;
  const p = fn();
  if (cache.size > 2000) cache.clear();
  cache.set(key, { p, until: Date.now() + ms });
  p.catch(() => cache.delete(key));
  return p;
}
const json = (res, data) => (data ? res.set('Cache-Control', 'no-cache').json(data) : res.status(404).json({ error: 'Not found.' }));

// Tells Android that the com.maravvi.score app belongs to this site, so it opens full screen and shared links open in it.
// Google Play signs the app again with its own key: add that key's SHA-256 fingerprint in ANDROID_CERT_SHA256 (comma-separated).
const ANDROID_CERTS = ['63:E1:E5:AC:14:EF:8E:D6:A0:37:88:A9:B4:8C:60:71:19:7F:94:47:2A:CF:C7:01:7E:7A:FE:B6:17:85:5A:A1',
  ...(process.env.ANDROID_CERT_SHA256 || '').split(',').map((x) => x.trim().toUpperCase()).filter((x) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(x))];
app.get('/.well-known/assetlinks.json', (req, res) => res.json([{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: { namespace: 'android_app', package_name: 'com.maravvi.score', sha256_cert_fingerprints: ANDROID_CERTS },
}]));

app.get('/healthz', wrap(async (req, res) => { await query('SELECT 1'); res.json({ ok: true }); }));
app.get('/api/home', wrap(async (req, res) => json(res, await shared('home', 3000, D.home))));
app.get('/api/stats', wrap(async (req, res) => json(res, await shared('stats', 15000, D.stats))));
app.get('/api/pl/home', wrap(async (req, res) => json(res, await shared('plhome', 3000, EPL.home))));
app.get('/api/pl/stats', wrap(async (req, res) => json(res, await shared('plstats', 15000, EPL.stats))));
app.get('/api/players', wrap(async (req, res) => json(res, await shared('players', 60000, PL.everyone))));
app.get('/api/fantasy', wrap(async (req, res) => json(res, await shared('fantasy', 30000, D.fantasy))));
app.get('/api/match/:id', wrap(async (req, res) => json(res, await shared(`m${id(req.params.id)}`, 3000, () => C.centre(id(req.params.id))))));
app.get('/api/squad/:id', wrap(async (req, res) => json(res, await shared(`s${id(req.params.id)}`, 30000, () => (EPL.isPl(id(req.params.id)) ? EPL : D).squad(id(req.params.id))))));
app.get('/api/player/:id', wrap(async (req, res) => json(res, await shared(`p${id(req.params.id)}`, 15000, () => PL.profile(id(req.params.id))))));

/* Player of the match: a random id in a cookie allows one vote per browser */
const voterOf = (req) => ((req.headers.cookie || '').match(/(?:^|; )ms_voter=([0-9a-f-]{36})(?:;|$)/) || [])[1] || null;
app.get('/api/poll/:id', wrap(async (req, res) => json(res, await C.poll(id(req.params.id), voterOf(req)))));

/* Alerts */
const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();
const limit = (req, res, next) => {
  const n = (hits.get(req.ip) || 0) + 1; hits.set(req.ip, n);
  return n > 60 ? res.status(429).json({ error: 'Too many changes. Try again in a minute.' }) : next();
};
app.get('/api/alerts/key', (req, res) => res.json({ key: push.key() }));
app.post('/api/alerts', limit, wrap(async (req, res) => {
  const b = req.body || {};
  if (!push.validSub(b.sub)) return res.status(400).json({ error: 'This browser’s alert address was not recognised.' });
  const { created, sub } = await push.save(b);
  if (created) push.send(sub, { title: 'Alerts are on', body: 'You will hear from us when your clubs play.', url: '/alerts', tag: 'welcome' });
  res.json({ ok: true });
}));
app.post('/api/alerts/off', limit, wrap(async (req, res) => { await push.remove((req.body || {}).endpoint); res.json({ ok: true }); }));
app.post('/api/poll/:id', limit, wrap(async (req, res) => {
  let v = voterOf(req);
  if (!v) { v = crypto.randomUUID(); res.cookie('ms_voter', v, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 365 * 864e5 }); }
  const r = await C.vote(id(req.params.id), id((req.body || {}).player), v);
  if (r.error) return res.status(r.status).json({ error: r.error });
  return res.json(await C.poll(id(req.params.id), v));
}));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

/* Pages: every address gets the app, with its own title for WhatsApp and Facebook previews */
function html(res, meta = DEFAULT, status = 200) {
  res.status(status).set('Cache-Control', 'no-cache').type('html').send(page
    .replaceAll('{{TITLE}}', () => esc(meta.title)).replaceAll('{{DESC}}', () => esc(meta.desc))
    .replaceAll('{{URL}}', () => esc(APP_URL + (meta.path || '/'))).replaceAll('{{IMG}}', `${APP_URL}/img/og.png`));
}
const homeOf = (n) => (EPL.isPl(n) ? shared('plhome', 3000, EPL.home) : shared('home', 3000, D.home));
app.get('/match/:id', wrap(async (req, res) => {
  const h = await homeOf(id(req.params.id));
  const m = h.matches.find((x) => x.id === id(req.params.id));
  if (!m) return html(res, DEFAULT, 404);
  const n = (c) => (h.clubs.find((x) => x.id === c) || {}).name;
  const when = new Date(m.kickoff).toLocaleString('en-GB', { timeZone: 'Africa/Blantyre', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const scored = m.started && m.hs !== null;
  html(res, { path: `/match/${m.id}`,
    title: scored ? `${n(m.home)} ${m.hs}–${m.as} ${n(m.away)}` : `${n(m.home)} v ${n(m.away)}`,
    desc: (h.simulated ? 'Simulated match, not a real result. ' : '') + (scored ? `${m.finished ? 'Full time' : 'Live'} on Maravvi Score.` : `${when}${m.venue ? ` · ${m.venue}` : ''}. Follow it live on Maravvi Score.`) });
}));
app.get('/player/:id', wrap(async (req, res) => {
  const p = (await shared('players', 60000, PL.everyone)).find((x) => x.id === id(req.params.id));
  const c = p && (await shared('home', 3000, D.home)).clubs.find((x) => x.id === p.club);
  html(res, p && { path: `/player/${p.id}`, title: `${p.name}${c ? ` — ${c.name}` : ''}`, desc: 'Ratings, matches, career and Fantasy figures on Maravvi Score.' }, p ? 200 : 404);
}));
app.get('/club/:id', wrap(async (req, res) => {
  const c = (await homeOf(id(req.params.id))).clubs.find((x) => x.id === id(req.params.id));
  html(res, c && { path: `/club/${c.id}`, title: `${c.name} — scores, fixtures and squad`, desc: `Follow ${c.name} live on Maravvi Score.` }, c ? 200 : 404);
}));
app.get('/privacy', (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(PUB, 'privacy.html')));
app.get('/index.html', (req, res) => res.redirect('/'));
app.use(express.static(PUB, { index: false, setHeaders: (res, f) => {
  res.set('Cache-Control', /sw\.js$|manifest\.json$/.test(f) ? 'no-cache' : /\.(js|css|woff2)$/.test(f) ? 'public, max-age=31536000, immutable' : 'public, max-age=86400');
} }));
app.get('*', (req, res) => html(res));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const s = err.status || 500;
  if (s >= 500) console.error(err);
  res.status(s).json({ error: s >= 500 ? 'Something went wrong. Please try again.' : 'That request was not understood.' });
});

const PORT = process.env.PORT || 3000;
migrate().then(push.init).then(() => app.listen(PORT, () => {
  console.log(`Maravvi Score running on port ${PORT}`);
  EPL.start();
  watcher.start(() => cache.clear()); // open pages reload at once and must not get the old score
})).catch((e) => { console.error('Could not start:', e.message); process.exit(1); });
