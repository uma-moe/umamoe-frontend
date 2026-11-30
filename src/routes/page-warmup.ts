const STORAGE_KEY = 'uma.page-code-warmed';

/** After this long the browser may have dropped the cached page code, so it is warmed again. */
const WARM_FOR_MS = 7 * 24 * 60 * 60 * 1000;

type WarmStorage = Pick<Storage, 'getItem' | 'setItem'>;

interface WarmRecord {
  build: string;
  at: number;
}

function isWarmRecord(value: unknown): value is WarmRecord {
  if (typeof value !== 'object' || value === null) return false;

  const record = value as Record<string, unknown>;
  return typeof record.build === 'string' && typeof record.at === 'number';
}

/** Private windows and blocked site data make storage throw; the warm-up then simply runs again. */
function browserStorage(): WarmStorage | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Whether this browser already fetched every page's code of this build. Its HTTP cache then serves a page the moment
 * it is opened, so importing all of them again on each page load would only repeat requests.
 */
export function pagesAlreadyWarmed(
  build: string,
  now = Date.now(),
  storage = browserStorage()
): boolean {
  try {
    const record: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null');
    if (!isWarmRecord(record)) return false;

    const age = now - record.at;
    return record.build === build && age >= 0 && age < WARM_FOR_MS;
  } catch {
    return false;
  }
}

export function rememberPagesWarmed(
  build: string,
  now = Date.now(),
  storage = browserStorage()
): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify({ build, at: now } satisfies WarmRecord));
  } catch {
    // A full or blocked store only means the next page load warms the pages again.
  }
}
