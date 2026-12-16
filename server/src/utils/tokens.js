import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

export const REFRESH_COOKIE = 'refreshToken';

const JWT_ISSUER = 'twins-club-api';
const JWT_AUDIENCE = 'twins-club-client';

export function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role },
    config.jwt.accessSecret,
    {
      expiresIn: config.jwt.accessExpiresIn,
      algorithm: 'HS256',
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }
  );
}

export function signRefreshToken(user) {
  return jwt.sign(
    { sub: user.id, jti: crypto.randomUUID() },
    config.jwt.refreshSecret,
    {
      expiresIn: `${config.jwt.refreshTtlDays}d`,
      algorithm: 'HS256',
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, config.jwt.accessSecret, {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, config.jwt.refreshSecret, {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

const LEGACY_REFRESH_COOKIE_PATHS = ['/api/auth/refresh'];

export function refreshCookieOptions(cookiePath = '/api/auth') {
  const sameSite = config.cookieSameSite || 'strict';
  return {
    httpOnly: true,
    secure: config.isProduction || sameSite === 'none',
    sameSite,
    path: cookiePath,
    maxAge: config.jwt.refreshTtlMs,
  };
}

export function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE, token, refreshCookieOptions('/api/auth'));
  // Purge any leftover shadow cookie on more specific legacy paths so browsers don't send it first
  const { maxAge: _maxAge, ...baseOpts } = refreshCookieOptions('/api/auth');
  for (const legacyPath of LEGACY_REFRESH_COOKIE_PATHS) {
    res.clearCookie(REFRESH_COOKIE, { ...baseOpts, path: legacyPath });
  }
}

export function clearRefreshCookie(res) {
  const { maxAge: _maxAge, ...clearOpts } = refreshCookieOptions('/api/auth');
  res.clearCookie(REFRESH_COOKIE, clearOpts);
  for (const legacyPath of LEGACY_REFRESH_COOKIE_PATHS) {
    res.clearCookie(REFRESH_COOKIE, { ...clearOpts, path: legacyPath });
  }
}

export function extractRefreshTokenCandidates(req) {
  const candidates = [];
  const primary = req.cookies?.[REFRESH_COOKIE];
  if (primary && typeof primary === 'string') {
    candidates.push(primary);
  }

  const rawHeader = req.headers?.cookie;
  if (rawHeader && typeof rawHeader === 'string') {
    for (const part of rawHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const name = part.slice(0, idx).trim();
      if (name !== REFRESH_COOKIE) continue;
      let val = part.slice(idx + 1).trim();
      try {
        val = decodeURIComponent(val);
      } catch {
        // Use raw value if malformed percent-encoding
      }
      if (val && !candidates.includes(val)) {
        candidates.push(val);
      }
    }
  }

  return candidates;
}
