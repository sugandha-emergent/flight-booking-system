import time
from collections import OrderedDict
from functools import wraps
from flask import request, jsonify


# In-Memory LRU Cache
# In production: Replace with Redis for distributed caching across multiple servers
# Demonstrates the Cache-Aside (Lazy Loading) pattern


class LRUCache:
    def __init__(self, max_size=1000, ttl_seconds=30):
        self.max_size = max_size
        self.ttl = ttl_seconds
        self.cache = OrderedDict()  # Maintains insertion order for LRU eviction

    def get(self, key):
        if key not in self.cache:
            return None

        entry = self.cache[key]

        # Check if entry has expired
        if time.time() - entry["timestamp"] > self.ttl:
            del self.cache[key]
            return None

        # Move to end (most recently used)
        self.cache.move_to_end(key)
        return entry["value"]

    def set(self, key, value):
        # Evict least recently used if at capacity
        if len(self.cache) >= self.max_size:
            self.cache.popitem(last=False)  # Remove oldest

        self.cache[key] = {"value": value, "timestamp": time.time()}

    def invalidate(self, pattern):
        """Invalidate entries matching a pattern (e.g., when booking changes availability)."""
        keys_to_delete = [k for k in self.cache if pattern in k]
        for k in keys_to_delete:
            del self.cache[k]

    def clear(self):
        self.cache.clear()


# Singleton cache instance
search_cache = LRUCache(max_size=1000, ttl_seconds=30)


def cache_search(f):
    """Decorator for caching search results (Cache-Aside pattern)."""
    @wraps(f)
    def decorated(*args, **kwargs):
        cache_key = request.full_path  # URL + query params

        cached = search_cache.get(cache_key)
        if cached is not None:
            return jsonify({**cached, "_cache": "HIT"})

        response = f(*args, **kwargs)

        # Only cache successful responses
        if response.status_code == 200:
            data = response.get_json()
            search_cache.set(cache_key, data)
            data["_cache"] = "MISS"
            return jsonify(data)

        return response

    return decorated
