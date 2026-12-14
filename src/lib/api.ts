import { loadPlayerToken } from './storage';

export interface ApiFailure {
  ok: false;
  status: number;
  error: string;
}

export type ApiResponse<T> = ({ ok: true; status: number } & T) | ApiFailure;

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: Record<string, unknown>;
  token?: string | null;
  timeoutMs?: number;
}

/**
 * All profile and shop changes go through the server.
 * No coin, price or owned item is ever calculated only in the browser.
 */
export async function api<T = Record<string, never>>(
  url: string,
  options: ApiOptions = {},
): Promise<ApiResponse<T>> {
  const { method = 'GET', body, timeoutMs = 10000 } = options;
  const token = options.token === undefined ? loadPlayerToken() : options.token;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      credentials: 'same-origin',
    });

    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      /* A non-JSON error page still gets a useful message below. */
    }
    const record = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    if (!response.ok || record.ok === false) {
      return {
        ok: false,
        status: response.status,
        error:
          typeof record.error === 'string'
            ? record.error
            : 'Das hat nicht geklappt. Bitte versuche es noch einmal.',
      };
    }
    return {
      ok: true,
      status: response.status,
      ...(record as Record<string, unknown>),
    } as ApiResponse<T>;
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error:
        error instanceof DOMException && error.name === 'AbortError'
          ? 'Der Server antwortet nicht. Prüfe dein Internet.'
          : 'Keine Verbindung zum Server. Prüfe dein Internet.',
    };
  } finally {
    window.clearTimeout(timer);
  }
}
