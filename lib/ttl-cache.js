'use strict';

function createTtlCache({ ttlMs, now = Date.now } = {}) {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new RangeError('ttlMs debe ser un número positivo');
  }

  const entries = new Map();
  let hits = 0;
  let misses = 0;

  function get(key) {
    const entry = entries.get(key);
    if (!entry) {
      misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= now()) {
      entries.delete(key);
      misses += 1;
      return undefined;
    }
    hits += 1;
    return entry.value;
  }

  function set(key, value) {
    entries.set(key, { value, expiresAt: now() + ttlMs });
    return value;
  }

  function remove(key) {
    return entries.delete(key);
  }

  function clear() {
    entries.clear();
    hits = 0;
    misses = 0;
  }

  function stats() {
    return { size: entries.size, hits, misses, ttlMs };
  }

  return { get, set, delete: remove, clear, stats };
}

module.exports = { createTtlCache };
