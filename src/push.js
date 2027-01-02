const webpush = require('web-push');
const { query } = require('./db');
const { isPl } = require('./plfeed');

const KINDS = ['goal', 'yellow', 'red', 'sub', 'end']; // end: half-time and full time; goal includes them too (alerts.js)
// What apps before 3.4.0 send when everything is ticked. They have no boxes for yellow cards and substitutions.
const OLD_ALL = ['goal', 'start', 'end', 'red'];
let publicKey = null;

/** Keys are made once and kept in the database, so there is nothing to set up. */
async function init() {
  const fresh = webpush.generateVAPIDKeys();
  await query("INSERT INTO score.settings (key, value) VALUES ('vapid', $1) ON CONFLICT (key) DO NOTHING", [JSON.stringify(fresh)]);
  const keys = (await query("SELECT value FROM score.settings WHERE key = 'vapid'")).rows[0].value;
  webpush.setVapidDetails(process.env.PUSH_CONTACT || 'mailto:info@maravvi.com', keys.publicKey, keys.privateKey);
  publicKey = keys.publicKey;
}

// The server posts to this address later, so accept only the browsers' own push services
const HOSTS = [/^fcm\.googleapis\.com$/, /^([\w-]+\.)*push\.services\.mozilla\.com$/, /^([\w-]+\.)*push\.apple\.com$/, /^([\w-]+\.)*notify\.windows\.com$/];
function validSub(s) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === 'https:' && !u.port && s.endpoint.length < 1000 && HOSTS.some((h) => h.test(u.hostname))
      && typeof s.keys.p256dh === 'string' && s.keys.p256dh.length < 200 && typeof s.keys.auth === 'string' && s.keys.auth.length < 100;
  } catch { return false; }
}

async function save({ sub, clubs, all, allPl, kinds }) {
  const ids = [...new Set((Array.isArray(clubs) ? clubs : []).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 2 ** 31))].slice(0, 40);
  const old = Array.isArray(kinds) && OLD_ALL.every((k) => kinds.includes(k));
  const ks = KINDS.filter((k) => old || !Array.isArray(kinds) || kinds.includes(k));
  const clean = { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
  const r = await query(`INSERT INTO score.subscriptions (endpoint, sub, clubs, all_clubs, kinds, all_pl) VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (endpoint) DO UPDATE SET sub=EXCLUDED.sub, clubs=EXCLUDED.clubs, all_clubs=EXCLUDED.all_clubs, kinds=EXCLUDED.kinds, all_pl=EXCLUDED.all_pl, updated_at=NOW()
    RETURNING (xmax = 0) AS created`, [sub.endpoint, JSON.stringify(clean), ids, !!all, ks, !!allPl]);
  return { created: r.rows[0].created, sub: clean };
}
/** True the first time only: this phone has not been told about Maravvi App yet. */
const tellOnce = async (endpoint) => (await query('UPDATE score.subscriptions SET told_app = TRUE WHERE endpoint = $1 AND NOT told_app', [endpoint])).rowCount > 0;
const remove = (endpoint) => query('DELETE FROM score.subscriptions WHERE endpoint = $1', [String(endpoint)]);

async function send(sub, payload, ttl = 1800) {
  try { await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: ttl, urgency: 'high', timeout: 10000 }); return true; }
  catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) await remove(sub.endpoint); // phone no longer subscribed
    else console.error('[push]', e.statusCode || e.message);
    return false;
  }
}

/** Send one alert to everyone following either club. */
async function broadcast(alert, m) {
  const { rows } = await query('SELECT sub FROM score.subscriptions WHERE kinds && $1::text[] AND (CASE WHEN $3 THEN all_pl ELSE all_clubs END OR clubs && $2::int[])', [alert.kinds || [alert.kind], [m.home, m.away], isPl(m.id)]);
  const payload = { title: alert.title, body: alert.body, url: `/match/${m.id}`, tag: `m${m.id}-${alert.tag || alert.kind}-${m.hs ?? 0}-${m.as ?? 0}` };
  let sent = 0;
  for (let i = 0; i < rows.length; i += 50) sent += (await Promise.all(rows.slice(i, i + 50).map((r) => send(r.sub, payload)))).filter(Boolean).length;
  if (rows.length) console.log(`[push] ${alert.title}: ${sent}/${rows.length} sent`);
}
module.exports = { init, validSub, save, tellOnce, remove, send, broadcast, key: () => publicKey };
