// In-Memory LRU Cache Middleware
// In production: Replace with Redis for distributed caching across multiple servers
// This demonstrates the Cache-Aside (Lazy Loading) pattern

class LRUCache {
  constructor(maxSize = 1000, ttlMs = 30000) {
    this.maxSize = maxSize;
    this.ttlMs = ttlMs;       // Time-to-live: 30 seconds default
    this.cache = new Map();   // Map maintains insertion order (used for LRU eviction)
  }

  get(key) {
    const entry = this.cache.get(key);
    if (!entry) return null;

    // Check if entry has expired
    if (Date.now() - entry.timestamp > this.ttlMs) {
      this.cache.delete(key);
      return null;
    }

    // Move to end (most recently used) - LRU eviction strategy
    this.cache.delete(key);
    this.cache.set(key, entry);

    return entry.value;
  }

  set(key, value) {
    // Evict least recently used if at capacity
    if (this.cache.size >= this.maxSize) {
      const oldestKey = this.cache.keys().next().value;
      this.cache.delete(oldestKey);
    }

    this.cache.set(key, { value, timestamp: Date.now() });
  }

  invalidate(pattern) {
    // Invalidate entries matching a pattern (e.g., when booking changes availability)
    for (const key of this.cache.keys()) {
      if (key.includes(pattern)) {
        this.cache.delete(key);
      }
    }
  }

  clear() {
    this.cache.clear();
  }

  get size() {
    return this.cache.size;
  }
}

// Singleton cache instance shared across the app
const searchCache = new LRUCache(1000, 30000); // 1000 entries, 30s TTL

// Express middleware factory for caching search results
function cacheMiddleware(cache) {
  return (req, res, next) => {
    // Only cache GET requests
    if (req.method !== 'GET') return next();

    const cacheKey = `${req.originalUrl}`;
    const cached = cache.get(cacheKey);

    if (cached) {
      // Cache HIT - return cached response
      return res.json({ ...cached, _cache: 'HIT' });
    }

    // Cache MISS - intercept res.json to cache the response
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      // Only cache successful responses (2xx status codes)
      if (res.statusCode >= 200 && res.statusCode < 300) {
        cache.set(cacheKey, body);
        return originalJson({ ...body, _cache: 'MISS' });
      }
      return originalJson(body);
    };

    next();
  };
}

module.exports = { LRUCache, searchCache, cacheMiddleware };
