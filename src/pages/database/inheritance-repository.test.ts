import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyInheritanceFilters } from '@/lib/inheritance/search/inheritance-search';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/services/http/app-http', () => ({ appHttp: { request } }));

const emptyPage = { items: [], total: 0, page: 0, limit: 12, total_pages: 0 };
const firstPage = () => ({ filters: emptyInheritanceFilters(), page: 0, limit: 12 });

async function freshRepository() {
  vi.resetModules();
  return (await import('./inheritance-repository')).inheritanceRepository;
}

beforeEach(() => request.mockReset());

describe('inheritance search cache', () => {
  it('lets the page reuse a hover preload instead of sending its own search', async () => {
    request.mockResolvedValue(emptyPage);
    const repository = await freshRepository();

    const preload = repository.preloadSearch(firstPage());
    const pageSearch = repository.search(firstPage(), new AbortController().signal);
    await Promise.all([preload, pageSearch]);

    expect(request).toHaveBeenCalledTimes(1);
    expect(repository.cachedSearch(firstPage())).toBeDefined();
  });

  it('keeps a shared preload running when one waiting page search is aborted', async () => {
    let respond!: (value: unknown) => void;
    request.mockReturnValue(new Promise((resolve) => (respond = resolve)));
    const repository = await freshRepository();
    const controller = new AbortController();

    const preload = repository.preloadSearch(firstPage());
    const abortedSearch = repository.search(firstPage(), controller.signal);
    controller.abort();
    respond(emptyPage);

    await expect(abortedSearch).rejects.toBeDefined();
    await expect(preload).resolves.toMatchObject({ total: 0 });
  });

  it('reloads only the pages that contain a reported account', async () => {
    const repository = await freshRepository();
    const first = firstPage();
    const second = { ...first, page: 1 };
    const item = {
      account_id: '123',
      trainer_name: 'Akira',
      inheritance: { inheritance_id: 7, main_parent_id: 1010 }
    };
    request.mockResolvedValueOnce({ ...emptyPage, total: 1, items: [item] });
    request.mockResolvedValueOnce(emptyPage);
    await repository.search(first);
    await repository.search(second);

    await repository.reportUnavailable(item.account_id);

    expect(repository.cachedSearch(first)).toBeUndefined();
    expect(repository.cachedSearch(second)).toBeDefined();
  });

  it('sends a new search for a different page', async () => {
    request.mockResolvedValue(emptyPage);
    const repository = await freshRepository();

    await repository.search(firstPage());
    await repository.search({ ...firstPage(), page: 1 });

    expect(request).toHaveBeenCalledTimes(2);
  });
});
