type CacheEntry<Value> = {
  expiresAt: number;
  tags: ReadonlySet<string>;
  value: Value;
};

type PendingEntry<Value> = {
  invalidated: boolean;
  promise: Promise<Value>;
  tags: ReadonlySet<string>;
};

export class BoundedTtlCache<Key, Value> {
  private readonly entries = new Map<Key, CacheEntry<Value>>();
  private readonly pending = new Map<Key, PendingEntry<Value>>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries: number,
  ) {}

  async getOrLoad(
    key: Key,
    load: () => Promise<Value>,
    tags: ReadonlyArray<string> = [],
  ): Promise<Value> {
    const now = Date.now();
    const cached = this.entries.get(key);

    if (cached && cached.expiresAt > now) {
      this.entries.delete(key);
      this.entries.set(key, cached);
      return cached.value;
    }

    if (cached) {
      this.entries.delete(key);
    }

    const inFlight = this.pending.get(key);
    if (inFlight) {
      return inFlight.promise;
    }

    const tagSet = new Set(tags);
    const pendingEntry: PendingEntry<Value> = {
      invalidated: false,
      promise: Promise.resolve(undefined as Value),
      tags: tagSet,
    };
    const promise = load()
      .then((value) => {
        if (!pendingEntry.invalidated) this.set(key, value, tagSet);
        return value;
      })
      .finally(() => {
        if (this.pending.get(key) === pendingEntry) this.pending.delete(key);
      });

    pendingEntry.promise = promise;
    this.pending.set(key, pendingEntry);
    return promise;
  }

  set(key: Key, value: Value, tags: ReadonlySet<string> = new Set()): void {
    this.entries.delete(key);
    this.entries.set(key, {
      expiresAt: Date.now() + this.ttlMs,
      tags,
      value,
    });
    this.prune();
  }

  invalidateTag(tag: string): void {
    for (const [key, entry] of this.entries) {
      if (entry.tags.has(tag)) {
        this.entries.delete(key);
      }
    }

    for (const [key, entry] of this.pending) {
      if (entry.tags.has(tag)) {
        entry.invalidated = true;
        this.pending.delete(key);
      }
    }
  }

  clear(): void {
    this.entries.clear();
    this.pending.clear();
  }

  private prune(): void {
    const now = Date.now();

    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) {
        this.entries.delete(key);
      }
    }

    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value as Key | undefined;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }
  }
}

export const PUBLIC_CACHE_TTL_MS = 60_000;
