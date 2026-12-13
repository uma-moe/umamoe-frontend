const CACHE_NAME = 'umamoe-setup-cm-v1';

interface CachedCmEntry<T> {
  cachedAt: number;
  value: T;
}

function cacheUrl(key: string): string {
  return `https://cm-cache.local/${encodeURIComponent(key)}`;
}

function hasCacheStorage(): boolean {
  return typeof globalThis !== 'undefined' && typeof globalThis.caches !== 'undefined';
}

export async function readCachedCmJson<T>(key: string, maxAgeMs: number): Promise<T | null> {
  if (!hasCacheStorage()) return null;
  try {
    const cache = await globalThis.caches.open(CACHE_NAME);
    const match = await cache.match(cacheUrl(key));
    if (!match) return null;
    const entry = (await match.json()) as CachedCmEntry<T>;
    if (!entry || typeof entry.cachedAt !== 'number') return null;
    if (Date.now() - entry.cachedAt > maxAgeMs) return null;
    return entry.value;
  } catch {
    return null;
  }
}

export async function writeCachedCmJson(key: string, value: unknown): Promise<void> {
  if (!hasCacheStorage()) return;
  try {
    const cache = await globalThis.caches.open(CACHE_NAME);
    const body = JSON.stringify({ cachedAt: Date.now(), value });
    await cache.put(
      cacheUrl(key),
      new Response(body, { headers: { 'Content-Type': 'application/json' } })
    );
  } catch {
    return;
  }
}
