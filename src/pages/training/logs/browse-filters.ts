import { comparisonPath } from './log-repository';

function id(value: unknown) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? String(n) : '';
}

export function browseFilters(search: Record<string, unknown>) {
  const region = search.region;
  return {
    card: id(search.card),
    support: id(search.support),
    scenario: id(search.scenario),
    region: region === 'global' || region === 'jp' ? region : '',
    order: search.order === 'best' ? 'best' : 'recent'
  };
}

// Only carry public game filters into shareable comparisons.
export function browseSearch(filters: ReturnType<typeof browseFilters>) {
  const search = new URLSearchParams();
  if (filters.card) search.set('card', filters.card);
  if (filters.support) search.set('support', filters.support);
  if (filters.scenario) search.set('scenario', filters.scenario);
  if (filters.region) search.set('region', filters.region);
  if (filters.order === 'best') search.set('order', 'best');

  return search.toString();
}

export function browsePath(filters: ReturnType<typeof browseFilters>, a?: string, b?: string) {
  const path = comparisonPath(a, b);
  const search = browseSearch(filters);

  return search ? path + (path.includes('?') ? '&' : '?') + search : path;
}
