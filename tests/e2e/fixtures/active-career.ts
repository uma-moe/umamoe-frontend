import type { Page } from '@playwright/test';

export function mockActiveCareer() {
  const accounts = new Map<string, { revision: number; selection: unknown }>();

  return async (page: Page) => {
    await page.route('**/api/v4/career-plans/*/helper/active', async (route) => {
      const request = route.request();
      const key = new URL(request.url()).pathname;
      const current = accounts.get(key) ?? { revision: 0, selection: null };
      if (request.method() === 'GET') return route.fulfill({ json: current });
      if (request.method() !== 'PUT') return route.fulfill({ status: 405 });

      const body: unknown = request.postDataJSON();
      if (
        !body ||
        typeof body !== 'object' ||
        !('base_revision' in body) ||
        !('selection' in body)
      ) {
        return route.fulfill({ status: 400 });
      }

      if (body.base_revision !== current.revision) {
        return route.fulfill({ status: 409, json: current });
      }

      const next = { revision: current.revision + 1, selection: body.selection };
      accounts.set(key, next);
      return route.fulfill({ json: next });
    });
  };
}
