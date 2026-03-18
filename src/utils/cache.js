const DEFAULT_TTL = Number(process.env.CACHE_TTL_MS) || 5 * 60 * 1000; // 5 min

class MemoryCache {
  constructor(ttl = DEFAULT_TTL) {
    this.ttl = ttl;
    this.store = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key, value) {
    this.store.set(key, { value, expiresAt: Date.now() + this.ttl });
  }

  invalidate(key) {
    this.store.delete(key);
  }

  flush() {
    this.store.clear();
  }

  status() {
    let active = 0;
    let expired = 0;
    const now = Date.now();
    const keys = [];

    for (const [key, entry] of this.store) {
      if (now > entry.expiresAt) {
        expired++;
        this.store.delete(key);
      } else {
        active++;
        keys.push({
          key,
          expires_in_ms: entry.expiresAt - now,
        });
      }
    }

    return { active, expired_cleaned: expired, ttl_ms: this.ttl, entries: keys };
  }
}

module.exports = new MemoryCache();
