import { HttpError } from '@/services/http/http-client';
import { gzipJsonPayload } from './companion-gzip';

export interface BatchIngestItem {
  id?: string;
  account_id?: string;
  type: string;
  payload: unknown;
}

export interface BatchIngestItemResult {
  index: number;
  id?: string;
  type: string;
  ok: boolean;
  status: number;
  code?: string;
  error?: string;
  account_id?: string;
  response?: unknown;
}

export interface BatchIngestResponse {
  status: 'ok' | 'partial' | 'error';
  total: number;
  succeeded: number;
  skipped: number;
  failed: number;
  results: BatchIngestItemResult[];
}

export interface DirectBatchOptions {
  companionToken?: string | null;
  bearerToken?: string | null;
  fetcher?: typeof fetch;
}

export async function parseErrorBody(response: Response): Promise<unknown> {
  const text = await response.text().catch(() => '');
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function buildGzipRequestInit(
  payload: unknown,
  headersInit: Record<string, string> = {}
): Promise<{ body: BodyInit; headers: Record<string, string> }> {
  return gzipJsonPayload(payload).then(({ body, compressed }) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...headersInit
    };
    if (compressed) {
      headers['Content-Encoding'] = 'gzip';
    }
    const requestBody: BodyInit =
      typeof body === 'string'
        ? body
        : new Blob([body as Uint8Array<ArrayBuffer>], { type: 'application/json' });
    return { body: requestBody, headers };
  });
}

/**
 * Worker-safe direct batch uploader (zero `window`/`document` dependencies).
 */
export async function postIngestBatchDirect(
  items: BatchIngestItem[],
  accountId?: string,
  options: DirectBatchOptions = {}
): Promise<BatchIngestResponse> {
  const authHeaders: Record<string, string> = {};
  const companionToken = options.companionToken?.trim();
  const bearerToken = options.bearerToken?.trim();

  if (companionToken) {
    authHeaders['X-Companion-Token'] = companionToken;
  } else if (bearerToken) {
    authHeaders['Authorization'] = `Bearer ${bearerToken}`;
  }

  const { body, headers } = await buildGzipRequestInit({ items }, authHeaders);
  const query = accountId ? `?account_id=${encodeURIComponent(accountId)}` : '';
  const fetcher = options.fetcher ?? fetch;

  const response = await fetcher(`/ingest/batch${query}`, {
    method: 'POST',
    headers,
    body,
    credentials: 'omit',
    keepalive: items.length <= 4
  });

  if (!response.ok) {
    const errorBody = await parseErrorBody(response);
    throw new HttpError(
      response.status,
      response.statusText,
      response.url || `/ingest/batch${query}`,
      errorBody,
      response
    );
  }

  return (await response.json()) as BatchIngestResponse;
}
