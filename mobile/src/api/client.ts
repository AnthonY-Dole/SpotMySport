export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const DEFAULT_TIMEOUT_MS = 10_000;
const TIMEOUT_MESSAGE = 'Le délai de réponse est dépassé. Réessayez.';
const ABORT_MESSAGE = 'Requête annulée.';
const UNREACHABLE_MESSAGE = 'Le serveur est injoignable. Réessayez.';
const INVALID_BODY_MESSAGE = 'Réponse invalide du serveur.';

export function apiBaseUrl(): string {
  const raw = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000';
  return `${raw.replace(/\/+$/, '')}/api/v1`;
}

type QueryValue = string | number | boolean | undefined;

type FetchOptions = {
  signal?: AbortSignal;
  timeoutMs?: number;
};

export async function fetchJson<T>(
  path: string,
  params?: Record<string, QueryValue>,
  options: FetchOptions = {},
): Promise<T> {
  const search = new URLSearchParams();
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        search.set(key, String(value));
      }
    }
  }
  const query = search.toString();
  const url = `${apiBaseUrl()}${path}${query ? `?${query}` : ''}`;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  const external = options.signal;
  const onExternalAbort = () => controller.abort();
  if (external) {
    if (external.aborted) {
      controller.abort();
    } else {
      external.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      let detail: unknown;
      try {
        const body: unknown = await response.json();
        if (body && typeof body === 'object' && 'detail' in body) {
          detail = (body as { detail: unknown }).detail;
        }
      } catch {
        detail = undefined;
      }
      const message = typeof detail === 'string' && detail ? detail : UNREACHABLE_MESSAGE;
      throw new ApiError(response.status, message);
    }
    try {
      return (await response.json()) as T;
    } catch {
      throw new ApiError(response.status, INVALID_BODY_MESSAGE);
    }
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (timedOut) {
      throw new ApiError(0, TIMEOUT_MESSAGE);
    }
    if (external?.aborted || controller.signal.aborted) {
      throw new ApiError(0, ABORT_MESSAGE);
    }
    throw new ApiError(0, UNREACHABLE_MESSAGE);
  } finally {
    clearTimeout(timer);
    external?.removeEventListener('abort', onExternalAbort);
  }
}
