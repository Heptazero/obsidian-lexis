"use strict";

// Bound retained response data, not just the number of cards (formula CSS can be large).
globalThis.LexisWebCache = (() => {
  function dataSize(value) {
    if (typeof value === "string") return value.length * 2;
    if (!value || typeof value !== "object") return 8;
    return Object.entries(value).reduce((size, [key, item]) => size + key.length * 2 + dataSize(item), 32);
  }
  function create({ maxEntries = 32, maxBytes = 4 * 1024 * 1024, ttl = 5 * 60 * 1000, now = Date.now } = {}) {
    const entries = new Map();
    let bytes = 0;
    function remove(key) {
      const entry = entries.get(key);
      if (!entry) return false;
      bytes -= entry.bytes;
      return entries.delete(key);
    }
    function prune() {
      const time = now();
      for (const [key, entry] of entries) if (time - entry.time >= ttl) remove(key);
    }
    return {
      get size() { prune(); return entries.size; },
      get retainedBytes() { prune(); return bytes; },
      get(key) {
        const entry = entries.get(key);
        if (!entry) return undefined;
        if (now() - entry.time >= ttl) { remove(key); return undefined; }
        entries.delete(key);
        entries.set(key, entry);
        return entry.value;
      },
      has(key) { return this.get(key) !== undefined; },
      set(key, value) {
        remove(key);
        prune();
        const size = key.length * 2 + dataSize(value);
        if (size > maxBytes) return this; // Render oversized cards without retaining them.
        entries.set(key, { value, bytes: size, time: now() });
        bytes += size;
        while (entries.size > maxEntries || bytes > maxBytes) remove(entries.keys().next().value);
        return this;
      },
      delete: remove,
      clear() { entries.clear(); bytes = 0; },
    };
  }
  return { create };
})();
