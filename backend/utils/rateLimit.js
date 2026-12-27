// A tiny in-memory rate limiter (no extra package needed).
// Good enough for one server process; if you ever run several servers, move this to Redis.
function createLimiter({ max, windowMs }) {
  const entries = new Map(); // key -> { count, resetAt }

  const current = (key) => {
    const entry = entries.get(key);
    if (!entry) return null;
    if (entry.resetAt <= Date.now()) { entries.delete(key); return null; }
    return entry;
  };

  // Forget old entries every few minutes so the map cannot grow forever
  setInterval(() => { for (const key of entries.keys()) current(key); }, 5 * 60 * 1000).unref();

  return {
    // Count one event for this key. Returns false when the key is over its limit.
    hit(key) {
      const entry = current(key) || { count: 0, resetAt: Date.now() + windowMs };
      entry.count += 1;
      entries.set(key, entry);
      return entry.count <= max;
    },
    // Has this key already used up all its allowed events?
    isBlocked(key) {
      return (current(key)?.count ?? 0) >= max;
    },
    reset(key) { entries.delete(key); },
  };
}

module.exports = { createLimiter };
