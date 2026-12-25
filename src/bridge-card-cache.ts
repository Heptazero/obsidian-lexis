interface CacheRecord<T> {
  value: T;
  bytes: number;
  filePath: string;
}

function estimateBytes(value: unknown): number {
  if (typeof value === "string") return value.length * 2;
  if (!value || typeof value !== "object") return 16;
  if (Array.isArray(value)) {
    let total = 32;
    for (const item of value) total += estimateBytes(item);
    return total;
  }
  let total = 32;
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    total += key.length * 2 + estimateBytes(item);
  }
  return total;
}

/**
 * Content-addressed LRU cache with in-flight deduplication for bridge card
 * rendering and embedded vault image data URLs.
 */
export class BridgeCardCache {
  private readonly cards = new Map<string, CacheRecord<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly images = new Map<string, { value: string | null; bytes: number }>();
  private cardBytes = 0;
  private imageBytes = 0;
  private generation = 0;

  constructor(
    private readonly maxCards = 128,
    private readonly maxCardBytes = 8 * 1024 * 1024,
    private readonly maxImages = 48,
    private readonly maxImageBytes = 6 * 1024 * 1024,
  ) {}

  get size(): number {
    return this.cards.size;
  }

  get retainedBytes(): number {
    return this.cardBytes;
  }

  get<T>(cacheKey: string): T | undefined {
    const entry = this.cards.get(cacheKey);
    if (!entry) return undefined;
    this.cards.delete(cacheKey);
    this.cards.set(cacheKey, entry);
    return entry.value as T;
  }

  set<T>(cacheKey: string, filePath: string, value: T): void {
    this.deleteCard(cacheKey);
    const bytes = cacheKey.length * 2 + estimateBytes(value);
    if (bytes > this.maxCardBytes) return;
    this.cards.set(cacheKey, { value, bytes, filePath });
    this.cardBytes += bytes;
    while (this.cards.size > this.maxCards || this.cardBytes > this.maxCardBytes) {
      const oldest = this.cards.keys().next().value;
      if (oldest === undefined) break;
      this.deleteCard(oldest);
    }
  }

  async getOrCompute<T>(cacheKey: string, filePath: string, compute: () => Promise<T>): Promise<T> {
    const hit = this.get<T>(cacheKey);
    if (hit !== undefined) return hit;

    const pending = this.inFlight.get(cacheKey);
    if (pending !== undefined) return pending as Promise<T>;

    const startGeneration = this.generation;
    const task = compute()
      .then((result) => {
        if (this.generation === startGeneration) {
          this.set(cacheKey, filePath, result);
        }
        return result;
      })
      .finally(() => {
        if (this.inFlight.get(cacheKey) === task) {
          this.inFlight.delete(cacheKey);
        }
      });
    this.inFlight.set(cacheKey, task);
    return task;
  }

  async getOrLoadImage(imageKey: string, load: () => Promise<string | null>): Promise<string | null> {
    const hit = this.images.get(imageKey);
    if (hit !== undefined) {
      this.images.delete(imageKey);
      this.images.set(imageKey, hit);
      return hit.value;
    }
    const value = await load();
    const bytes = imageKey.length * 2 + (value ? value.length * 2 : 16);
    if (bytes <= this.maxImageBytes) {
      this.images.set(imageKey, { value, bytes });
      this.imageBytes += bytes;
      while (this.images.size > this.maxImages || this.imageBytes > this.maxImageBytes) {
        const oldest = this.images.keys().next().value;
        if (oldest === undefined) break;
        const removed = this.images.get(oldest);
        if (removed) this.imageBytes -= removed.bytes;
        this.images.delete(oldest);
      }
    }
    return value;
  }

  invalidate(filePath?: string): void {
    this.generation++;
    if (!filePath) {
      this.cards.clear();
      this.cardBytes = 0;
      return;
    }
    for (const [key, entry] of [...this.cards]) {
      if (entry.filePath === filePath) this.deleteCard(key);
    }
    for (const key of [...this.images.keys()]) {
      if (key.startsWith(`${filePath}|`)) {
        const removed = this.images.get(key);
        if (removed) this.imageBytes -= removed.bytes;
        this.images.delete(key);
      }
    }
  }

  clear(): void {
    this.generation++;
    this.cards.clear();
    this.inFlight.clear();
    this.images.clear();
    this.cardBytes = 0;
    this.imageBytes = 0;
  }

  private deleteCard(cacheKey: string): void {
    const entry = this.cards.get(cacheKey);
    if (!entry) return;
    this.cardBytes -= entry.bytes;
    this.cards.delete(cacheKey);
  }
}
