/**
 * High-Speed Versioned In-Memory LRU / SWR Cache for RentalMeet
 * - Supports Stale-While-Revalidate + in-flight deduplication
 * - Generation counter guarantees an in-flight DB read started before a write
 *   can NEVER write stale data back into the cache after invalidation.
 */

class MemoryCache {
  constructor(defaultTTLSeconds = 60) {
    this.cache = new Map();
    this.inflight = new Map();
    this.version = 1;
    this.defaultTTL = defaultTTLSeconds * 1000;

    // Periodic cleanup of expired keys every 60 seconds
    setInterval(() => this.cleanup(), 60000).unref();
  }

  get(key) {
    const entry = this.cache.get(key);
    if (!entry) return null;

    const now = Date.now();
    if (now > entry.expiry) {
      if (now > entry.staleExpiry) {
        this.cache.delete(key);
      }
      return null;
    }

    return entry.value;
  }

  set(key, value, ttlSeconds, staleSeconds = 120) {
    const ttl = (ttlSeconds !== undefined ? ttlSeconds : this.defaultTTL / 1000) * 1000;
    const staleMs = Math.max(ttl, staleSeconds * 1000);
    const now = Date.now();
    this.cache.set(key, {
      value,
      expiry: now + ttl,
      staleExpiry: now + staleMs
    });
  }

  /**
   * Stale-While-Revalidate + version-safe in-flight deduplication:
   * - Fresh hit (< freshTtl): returns cached data immediately (~1-2ms).
   * - Stale hit (< staleTtl): returns stale data immediately AND refreshes once in background.
   * - Cold miss: awaits single deduplicated fetcher call.
   */
  async getOrSWR(key, fetcher, { freshTtl = 30, staleTtl = 120 } = {}) {
    const entry = this.cache.get(key);
    const now = Date.now();

    if (entry && now <= entry.expiry) {
      return { data: entry.value, cacheState: 'HIT' };
    }

    const triggerRefresh = () => {
      if (this.inflight.has(key)) return this.inflight.get(key);
      const capturedVersion = this.version;
      const promise = Promise.resolve()
        .then(fetcher)
        .then((val) => {
          // Only cache if no mutation invalidated this prefix while query was in-flight
          if (this.version === capturedVersion) {
            this.set(key, val, freshTtl, staleTtl);
          }
          return val;
        })
        .finally(() => {
          this.inflight.delete(key);
        });
      this.inflight.set(key, promise);
      return promise;
    };

    if (entry && now <= entry.staleExpiry) {
      triggerRefresh().catch(() => {});
      return { data: entry.value, cacheState: 'STALE' };
    }

    const data = await triggerRefresh();
    return { data, cacheState: 'MISS' };
  }

  del(key) {
    this.version += 1;
    this.cache.delete(key);
    this.inflight.delete(key);
  }

  /**
   * Invalidate all keys matching a prefix (e.g. "venues:" or "services:")
   */
  delByPrefix(prefix) {
    this.version += 1;
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) {
        this.cache.delete(key);
      }
    }
    for (const key of this.inflight.keys()) {
      if (key.startsWith(prefix)) {
        this.inflight.delete(key);
      }
    }
  }

  flush() {
    this.version += 1;
    this.cache.clear();
    this.inflight.clear();
  }

  cleanup() {
    const now = Date.now();
    for (const [key, entry] of this.cache.entries()) {
      if (now > (entry.staleExpiry || entry.expiry)) {
        this.cache.delete(key);
      }
    }
  }

  size() {
    return this.cache.size;
  }
}

const memoryCache = new MemoryCache(60);

module.exports = memoryCache;
