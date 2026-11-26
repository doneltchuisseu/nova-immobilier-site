'use strict';

const crypto = require('node:crypto');

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const COOKIE_NAME = 'nova_sid';

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

// Hash factice utilisé quand l'email n'existe pas, pour garder un temps de réponse constant.
const DUMMY_HASH = hashPassword(crypto.randomBytes(12).toString('hex'));

function verifyPassword(password, stored) {
  const [scheme, saltB64, keyB64] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const actual = crypto.scryptSync(String(password), Buffer.from(saltB64, 'base64'), expected.length, {
    N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p,
  });
  return crypto.timingSafeEqual(actual, expected);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (!name) continue;
    try {
      out[name] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      out[name] = '';
    }
  }
  return out;
}

function sessionCookie(token, { secure, maxAgeSec }) {
  return [
    `${COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAgeSec}`,
    secure ? 'Secure' : '',
  ].filter(Boolean).join('; ');
}

function createAuth({ db, config }) {
  const findSession = db.prepare(
    'SELECT s.admin_id AS adminId, s.expires_at AS expiresAt FROM sessions s WHERE s.token_hash = ?'
  );

  function requireAdmin(req, res, next) {
    const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
    if (!token) return res.status(401).json({ error: 'Connexion requise.' });
    const row = findSession.get(sha256(token));
    if (!row || row.expiresAt < Date.now()) {
      return res.status(401).json({ error: 'Session expirée, reconnectez-vous.' });
    }
    req.adminId = row.adminId;
    next();
  }

  // Bloque les requêtes d'écriture qui ne viennent pas de notre interface (protection CSRF).
  function requireFetchHeader(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.get('X-Requested-With') !== 'fetch') {
      return res.status(403).json({ error: 'Requête refusée.' });
    }
    next();
  }

  function startSession(res, adminId) {
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
    const token = crypto.randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO sessions (token_hash, admin_id, expires_at) VALUES (?, ?, ?)')
      .run(sha256(token), adminId, Date.now() + config.SESSION_TTL_MS);
    res.setHeader('Set-Cookie', sessionCookie(token, {
      secure: config.IS_PROD,
      maxAgeSec: Math.floor(config.SESSION_TTL_MS / 1000),
    }));
  }

  function endSession(req, res) {
    const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
    res.setHeader('Set-Cookie', sessionCookie('', { secure: config.IS_PROD, maxAgeSec: 0 }));
  }

  return { requireAdmin, requireFetchHeader, startSession, endSession };
}

module.exports = { createAuth, hashPassword, verifyPassword, DUMMY_HASH, parseCookies };
