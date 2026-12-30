import { ApiError, apiBaseUrl, fetchJson } from '@/api/client';

const fetchMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  process.env.EXPO_PUBLIC_API_URL = 'http://192.168.1.10:8000/';
});

afterEach(() => {
  jest.useRealTimers();
});

describe('apiBaseUrl', () => {
  it('appends the versioned prefix and strips trailing slashes', () => {
    expect(apiBaseUrl()).toBe('http://192.168.1.10:8000/api/v1');
    delete process.env.EXPO_PUBLIC_API_URL;
    expect(apiBaseUrl()).toBe('http://localhost:8000/api/v1');
  });
});

describe('fetchJson', () => {
  it('builds the URL with params, sends JSON accept header and returns parsed JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ items: [], total: 0 }),
    });
    const result = await fetchJson<{ items: unknown[]; total: number }>('/places', {
      q: 'stade',
      page: 2,
      access_free: false,
      empty: undefined,
    });
    expect(result).toEqual({ items: [], total: 0 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'http://192.168.1.10:8000/api/v1/places?q=stade&page=2&access_free=false',
    );
    expect((init.headers as Record<string, string>).Accept).toBe('application/json');
  });

  it('throws ApiError with the backend detail on 404', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ detail: 'Place not found' }),
    });
    await expect(fetchJson('/places/999')).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      message: 'Place not found',
    });
    await expect(fetchJson('/places/999')).rejects.toBeInstanceOf(ApiError);
  });

  it('throws a readable ApiError on non-JSON error bodies', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });
    await expect(fetchJson('/places')).rejects.toMatchObject({
      status: 500,
      message: 'Le serveur est injoignable. Réessayez.',
    });
  });

  it('throws a readable ApiError when a success body is not JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });
    await expect(fetchJson('/places')).rejects.toMatchObject({
      status: 200,
      message: 'Réponse invalide du serveur.',
    });
  });

  it('times out with ApiError status 0 after 10 seconds by default', async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    const promise = fetchJson('/places');
    const assertion = expect(promise).rejects.toMatchObject({
      status: 0,
      message: 'Le délai de réponse est dépassé. Réessayez.',
    });
    await jest.advanceTimersByTimeAsync(10_000);
    await assertion;
  });

  it('rejects with ApiError when the external signal aborts', async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    const controller = new AbortController();
    const promise = fetchJson('/places', undefined, { signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toBeInstanceOf(ApiError);
    await expect(promise).rejects.toMatchObject({
      status: 0,
      message: 'Requête annulée.',
    });
  });
});
