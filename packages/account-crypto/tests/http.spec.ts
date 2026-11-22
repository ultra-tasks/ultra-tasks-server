import { afterEach, expect, it, vi } from 'vitest';
import { AccountTransportTimeoutError, httpTransport } from '../src/account-client';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('bounds stalled account requests with a typed timeout compatible with cached offline unlock', async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url: string, options: RequestInit): Promise<Response> =>
        new Promise((_resolve, reject) => {
          options.signal!.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    ),
  );
  const result = httpTransport('https://sync.example.test')('/capabilities').catch(
    (error: unknown) => error,
  );
  await vi.advanceTimersByTimeAsync(30000);
  const error = await result;
  expect(error).toBeInstanceOf(TypeError);
  expect(error).toBeInstanceOf(AccountTransportTimeoutError);
  expect(error).toMatchObject({ code: 'ACCOUNT_HTTP_TIMEOUT' });
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps the same deadline while downloading and parsing a larger snapshot body', async () => {
  vi.useFakeTimers();
  const snapshot = {
    heads: Array.from({ length: 512 }, (_, index) => ({
      id: index,
      encrypted: 'x'.repeat(4096),
    })),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  const transport = httpTransport('https://sync.example.test', 100);
  const path = '/sync/scopes/personal/snapshot';
  const get = (finishAfterMs: number) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, { signal }: RequestInit) => {
        let timer: ReturnType<typeof setTimeout>;
        return new Response(
          new ReadableStream({
            start(controller) {
              const halfway = bytes.length >> 1;
              controller.enqueue(bytes.subarray(0, halfway));
              timer = setTimeout(() => {
                controller.enqueue(bytes.subarray(halfway));
                controller.close();
              }, finishAfterMs);
              signal!.addEventListener(
                'abort',
                () => {
                  clearTimeout(timer);
                  controller.error(signal!.reason);
                },
                { once: true },
              );
            },
          }),
          { headers: { 'content-type': 'application/json' } },
        );
      }),
    );
    return transport(path).catch((error: unknown) => error);
  };

  const interrupted = get(150);
  await vi.advanceTimersByTimeAsync(100);
  expect(await interrupted).toBeInstanceOf(AccountTransportTimeoutError);
  const completed = get(50);
  await vi.advanceTimersByTimeAsync(50);
  expect(await completed).toEqual(snapshot);
  expect(vi.getTimerCount()).toBe(0);
});

it('does not reclassify a transport disconnection as a deadline', async () => {
  const offline = new TypeError('Failed to fetch');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(offline));
  await expect(httpTransport('https://sync.example.test')('/capabilities')).rejects.toBe(
    offline,
  );
});
