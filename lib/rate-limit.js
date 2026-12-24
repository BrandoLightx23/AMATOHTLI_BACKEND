'use strict';

const DEFAULT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_RATE_LIMIT_MAX = 300;

function readPositiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function getDefaultRateLimitOptions(env = process.env) {
  return {
    windowMs: readPositiveInt(env.RATE_LIMIT_WINDOW_MS, DEFAULT_RATE_LIMIT_WINDOW_MS),
    max: readPositiveInt(env.RATE_LIMIT_MAX, DEFAULT_RATE_LIMIT_MAX),
  };
}

function createRateLimiter(options = {}) {
  const defaults = getDefaultRateLimitOptions();
  const windowMs = options.windowMs ?? defaults.windowMs;
  const max = options.max ?? defaults.max;
  const now = options.now ?? Date.now;
  const keyGenerator = options.keyGenerator
    ?? ((req) => req.ip || req.socket?.remoteAddress || 'unknown');

  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    throw new RangeError('windowMs debe ser un número positivo');
  }
  if (!Number.isInteger(max) || max <= 0) {
    throw new RangeError('max debe ser un entero positivo');
  }

  const hits = new Map();
  let lastCleanup = now();

  function cleanup(current) {
    if (current - lastCleanup < windowMs) return;
    for (const [key, entry] of hits) {
      if (entry.resetAt <= current) hits.delete(key);
    }
    lastCleanup = current;
  }

  function middleware(req, res, next) {
    const current = now();
    cleanup(current);

    const key = String(keyGenerator(req));
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= current) {
      entry = { count: 0, resetAt: current + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - current) / 1000));

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (entry.count > max) {
      res.setHeader('Retry-After', String(resetSeconds));
      res.status(429).json({ error: 'Too Many Requests', message: 'Too Many Requests' });
      return;
    }

    next();
  }

  middleware.reset = () => {
    hits.clear();
    lastCleanup = now();
  };
  middleware.stats = () => ({ entries: hits.size, windowMs, max });

  return middleware;
}

module.exports = {
  DEFAULT_RATE_LIMIT_WINDOW_MS,
  DEFAULT_RATE_LIMIT_MAX,
  getDefaultRateLimitOptions,
  createRateLimiter,
};
