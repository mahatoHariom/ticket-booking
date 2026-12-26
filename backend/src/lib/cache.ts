/** Short TTL cache that also collapses concurrent misses into one query. */
export function cached<T>(ttlMs: number, load: () => Promise<T>) {
  let value: Promise<T> | null = null;
  let expires = 0;
  return {
    get() {
      if (!value || Date.now() >= expires) {
        expires = Date.now() + ttlMs;
        value = load().catch((e) => { value = null; throw e; });
      }
      return value;
    },
    clear() { value = null; },
  };
}
