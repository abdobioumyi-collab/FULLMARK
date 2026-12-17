/* ============================================================================
   Telegram login (OIDC) — the second student door, for a student with no Gmail.
   ----------------------------------------------------------------------------
   Flow: /api/tg?start=1&slug=..&back=..  -> oauth.telegram.org/auth (PKCE)
         /api/tg?code=..&state=..        -> token exchange -> id_token check
                                         -> Supabase user (email tg-<sub>@telegram.local)
                                         -> session tokens back to the app
   The app then runs the same student door as Google, so a Telegram account and
   a Google account are the same kind of key.

   Needed in Vercel env before this works (all four, or it answers 503):
     TG_CLIENT_ID       - from @BotFather -> your bot -> Login Widget (Client ID)
     TG_CLIENT_SECRET   - same screen (Client Secret)
     SUPABASE_URL       - https://zjiwomeupvvsvoodubyq.supabase.co
     SUPABASE_SERVICE_KEY - the service role key (server only, never in the page)
   Also: the bot's Allowed URLs in @BotFather must list
     https://academyi.vercel.app
     https://academyi.vercel.app/api/tg
   ========================================================================== */
const crypto = require('crypto');

const AUTH = 'https://oauth.telegram.org/auth';
const TOKEN = 'https://oauth.telegram.org/token';
const JWKS = 'https://oauth.telegram.org/.well-known/jwks.json';
const ISSUER = 'https://oauth.telegram.org';

/* One record per attempt, no secrets: what we sent and what Telegram answered.
   console.log for the Vercel function log, plus a best-effort row in tg_auth_log
   so the record survives even when nobody is watching the logs. */
async function diag(cfg, step, data) {
  try {
    var line = '[mztg] ' + JSON.stringify(Object.assign({ step: step, at: new Date().toISOString() }, data));
    console.log(line);
    if (cfg && cfg.sb && cfg.key) {
      /* awaited: a serverless instance is frozen as soon as the response goes out */
      try {
        await fetch(cfg.sb.replace(/\/$/, '') + '/rest/v1/tg_auth_log', {
          method: 'POST',
          headers: { apikey: cfg.key, Authorization: 'Bearer ' + cfg.key, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({ step: step, detail: data })
        });
      } catch (e) {}
    }
  } catch (e) {}
}

function env() {
  return {
    id: process.env.TG_CLIENT_ID || '',
    secret: process.env.TG_CLIENT_SECRET || '',
    sb: process.env.SUPABASE_URL || '',
    key: process.env.SUPABASE_SERVICE_KEY || ''
  };
}
function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function cookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function setCookie(res, name, value, maxAge) {
  res.setHeader('Set-Cookie', `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}
function back(res, url, hash) {
  res.statusCode = 302;
  res.setHeader('Location', url + (hash || ''));
  res.end();
}

async function jwks() {
  const r = await fetch(JWKS);
  if (!r.ok) throw new Error('jwks');
  return r.json();
}
async function verifyIdToken(idToken, clientId) {
  const [h, p, s] = String(idToken || '').split('.');
  if (!h || !p || !s) throw new Error('bad_token');
  const header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
  const set = await jwks();
  const jwk = (set.keys || []).find(k => k.kid === header.kid) || (set.keys || [])[0];
  if (!jwk) throw new Error('no_key');
  const pub = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const ok = crypto.verify('RSA-SHA256', Buffer.from(h + '.' + p), pub, Buffer.from(s, 'base64url'));
  if (!ok) throw new Error('bad_signature');
  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== ISSUER) throw new Error('bad_issuer');
  if (String(payload.aud) !== String(clientId)) throw new Error('bad_audience');
  if (!payload.exp || payload.exp < now - 60) throw new Error('expired');
  return payload;
}

async function sbAdmin(path, body, cfg, method) {
  const r = await fetch(cfg.sb.replace(/\/$/, '') + path, {
    method: method || 'POST',
    headers: { apikey: cfg.key, Authorization: 'Bearer ' + cfg.key, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) {}
  return { ok: r.ok, status: r.status, json, text };
}

module.exports = async (req, res) => {
  const cfg = env();
  const q = req.query || {};
  const origin = 'https://' + (req.headers['x-forwarded-host'] || req.headers.host || 'academyi.vercel.app');

  /* a Telegram Client ID is the bot's numeric id; a handle (@name) or a bot
     token in this variable would only send the student to a dead Telegram page */
  var idLooksRight = /^\d{5,}$/.test(String(cfg.id || ''));
  if (cfg.id && !idLooksRight) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<meta charset="utf-8"><body style="font:800 16px Cairo,sans-serif;padding:28px;direction:rtl">'
      + 'إعداد تيليجرام ناقص: TG_CLIENT_ID لازم يكون رقم الـ Client ID من BotFather (شاشة Login Widget)، مش اسم البوت ولا توكن البوت.'
      + '</body>');
    return;
  }
  if (!cfg.id || !cfg.secret || !cfg.sb || !cfg.key) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<meta charset="utf-8"><body style="font:800 16px Cairo,sans-serif;padding:28px;direction:rtl">'
      + 'دخول تيليجرام لسه متظبطش.<br><br>ناقص: '
      + [!cfg.id && 'TG_CLIENT_ID', !cfg.secret && 'TG_CLIENT_SECRET', !cfg.sb && 'SUPABASE_URL', !cfg.key && 'SUPABASE_SERVICE_KEY'].filter(Boolean).join(', ')
      + '</body>');
    return;
  }

  const backTo = String(q.back || '/') .replace(/^\/+/, '/');
  const safeBack = /^\/(?!\/)/.test(backTo) ? backTo : '/';

  try {
    /* ---- step 1: start ---- */
    if (q.start) {
      const verifier = b64url(crypto.randomBytes(32));
      const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
      const nonce = b64url(crypto.randomBytes(12));
      /* the verifier travels inside state: a cookie can be dropped by an in-app
         browser, and a lost verifier makes Telegram answer invalid_grant */
      const state = nonce + '.' + verifier + '.' + b64url(safeBack);
      setCookie(res, 'mztg_v', verifier, 600);
      setCookie(res, 'mztg_s', nonce + '|' + safeBack, 600);
      const u = new URL(AUTH);
      u.searchParams.set('client_id', cfg.id);
      u.searchParams.set('redirect_uri', origin + '/api/tg');
      u.searchParams.set('response_type', 'code');
      u.searchParams.set('scope', 'openid profile phone');
      u.searchParams.set('state', state);
      u.searchParams.set('code_challenge', challenge);
      u.searchParams.set('code_challenge_method', 'S256');
      return back(res, u.toString());
    }

    /* ---- step 2: return ---- */
    const ck = cookies(req);
    const parts = String(q.state || '').split('.');
    const nonce = parts[0] || '';
    const verifier = parts[1] || ck.mztg_v || '';
    let savedBack = '/';
    try { savedBack = decodeURIComponent(Buffer.from(parts[2] || '', 'base64url').toString('utf8')) || '/'; } catch (e) { savedBack = '/'; }
    if (!savedBack || savedBack[0] !== '/') savedBack = '/';
    if (q.error) throw new Error('telegram: ' + String(q.error));
    if (!q.code || !nonce) throw new Error('state');
    if (ck.mztg_s && String(ck.mztg_s).split('|')[0] !== nonce) throw new Error('state_mismatch');

    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code: String(q.code),
      redirect_uri: origin + '/api/tg',
      client_id: cfg.id,
      client_secret: cfg.secret,
      code_verifier: verifier
    });
    const basic = Buffer.from(cfg.id + ':' + cfg.secret).toString('base64');
    const tr = await fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + basic }, body: form.toString() });
    let tj = null;
    try { tj = await tr.json(); } catch (e) { tj = null; }
    if (!tr.ok || !tj || !tj.id_token) {
      const why = tj && (tj.error_description || tj.error) ? String(tj.error_description || tj.error) : 'no_body';
      await diag(cfg, 'exchange_failed', {
        status: tr.status,
        body: String(JSON.stringify(tj || {})).slice(0, 400),
        redirect_uri: origin + '/api/tg',
        code_len: String(q.code || '').length,
        verifier_len: String(verifier || '').length,
        verifier_source: (parts[1] ? 'state' : (ck.mztg_v ? 'cookie' : 'none')),
        client_id: cfg.id
      });
      throw new Error('token_exchange ' + tr.status + ' ' + why);
    }
    await diag(cfg, 'exchange_ok', { status: tr.status, redirect_uri: origin + '/api/tg', verifier_source: (parts[1] ? 'state' : 'cookie') });

    let claims;
    try { claims = await verifyIdToken(tj.id_token, cfg.id); }
    catch (ve) { await diag(cfg, 'id_token_invalid', { error: String(ve && ve.message || ve) }); throw ve; }
    const sub = String(claims.sub || claims.id || '');
    const phone = String(claims.phone_number || '');
    if (!sub) throw new Error('no_sub');

    /* one Supabase user per Telegram account, so the app treats it as a key.
       The session is minted with a throwaway password: a fresh random one is
       set on the account at every login and exchanged for a session straight
       away. Nothing is stored, and generate_link+verify does not work for
       magic links through the admin API (GoTrue rejects it with
       "Only an email address or phone number should be provided on verify"). */
    const email = 'tg-' + sub.replace(/[^0-9a-zA-Z]/g, '') + '@telegram.local';
    const password = crypto.randomBytes(32).toString('base64url');

    let known = await sbAdmin('/rest/v1/tg_users?telegram_id=eq.' + encodeURIComponent(sub) + '&select=user_id', null, cfg, 'GET');
    let userId = Array.isArray(known.json) && known.json[0] ? known.json[0].user_id : null;

    if (!userId) {
      const made = await sbAdmin('/auth/v1/admin/users', {
        email, password, email_confirm: true,
        user_metadata: { telegram_id: sub, telegram_phone: phone, name: claims.name || '' }
      }, cfg);
      if (!made.ok || !made.json || !made.json.id) {
        await diag(cfg, 'user_create_failed', { status: made.status, body: String(made.text || '').slice(0, 200) });
        throw new Error('user_create ' + made.status);
      }
      userId = made.json.id;
      await sbAdmin('/rest/v1/tg_users', { telegram_id: sub, user_id: userId, email, phone }, cfg);
    } else {
      const upd = await sbAdmin('/auth/v1/admin/users/' + userId, { password }, cfg, 'PUT');
      if (!upd.ok) { await diag(cfg, 'password_reset_failed', { status: upd.status }); throw new Error('password_reset ' + upd.status); }
    }

    const sess = await sbAdmin('/auth/v1/token?grant_type=password', { email, password }, cfg);
    if (!sess.ok || !sess.json || !sess.json.access_token) {
      await diag(cfg, 'session_failed', { status: sess.status, body: String(sess.text || '').slice(0, 200) });
      throw new Error('session ' + sess.status);
    }

    setCookie(res, 'mztg_v', '', 0);
    setCookie(res, 'mztg_s', '', 0);
    const hash = '#access_token=' + encodeURIComponent(sess.access_token)
      + '&refresh_token=' + encodeURIComponent(sess.refresh_token || '')
      + '&token_type=bearer&type=magiclink';
    return back(res, origin + (savedBack || safeBack), hash);
  } catch (e) {
    try { await diag(env(), 'failed', { error: String(e && e.message || e) }); } catch (x) {}
    res.statusCode = 400;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<meta charset="utf-8"><body style="font:800 16px Cairo,sans-serif;padding:28px;direction:rtl">'
      + 'تعذّر الدخول بتيليجرام. جرّب تاني، أو ادخل بحساب جوجل.<br><small>' + String(e && e.message || e) + '</small></body>');
  }
};
