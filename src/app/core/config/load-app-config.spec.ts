import { describe, expect, it, vi } from 'vitest';
import { FetchFn, loadAppConfig } from './load-app-config';
import { AppConfigError } from './parse-app-config';

const valid = {
  supabaseUrl: 'https://project.supabase.co',
  supabasePublishableKey: 'sb_publishable_test',
  sentryDsn: null,
  environment: 'production',
  version: 'abc1234',
};

const BASE = 'https://join.example/';

function respondWith(body: string, status = 200): FetchFn {
  return vi.fn<FetchFn>().mockResolvedValue(new Response(body, { status }));
}

describe('loadAppConfig', () => {
  it('loads config.json next to index.html, bypassing the cache', async () => {
    const fetchFn = respondWith(JSON.stringify(valid));

    const config = await loadAppConfig(fetchFn, BASE);

    expect(config).toEqual(valid);
    const [url, init] = vi.mocked(fetchFn).mock.calls[0];
    expect(url.href).toBe('https://join.example/config.json');
    expect(init.cache).toBe('no-store');
  });

  it('resolves config.json against a base href below the root', async () => {
    const fetchFn = respondWith(JSON.stringify(valid));

    await loadAppConfig(fetchFn, 'https://join.example/app/');

    expect(vi.mocked(fetchFn).mock.calls[0][0].href).toBe('https://join.example/app/config.json');
  });

  it('fails when the file is missing', async () => {
    await expect(loadAppConfig(respondWith('Not found', 404), BASE)).rejects.toThrow(
      'Loading /config.json failed with status 404',
    );
  });

  it('fails when the network fails', async () => {
    const fetchFn = vi.fn<FetchFn>().mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(loadAppConfig(fetchFn, BASE)).rejects.toThrow('Loading /config.json failed');
  });

  it('fails when the request takes longer than the timeout', async () => {
    // A fetch that only settles when its signal aborts, as a hanging request does.
    const fetchFn: FetchFn = (_input, init) =>
      new Promise((_resolve, reject) =>
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
      );

    await expect(loadAppConfig(fetchFn, BASE, 10)).rejects.toThrow(
      'Loading /config.json timed out',
    );
  });

  it('fails when the file is not JSON', async () => {
    await expect(loadAppConfig(respondWith('<html>'), BASE)).rejects.toThrow(
      '/config.json is not valid JSON',
    );
  });

  it('fails when the file does not pass validation', async () => {
    const fetchFn = respondWith(JSON.stringify({ ...valid, version: '' }));

    await expect(loadAppConfig(fetchFn, BASE)).rejects.toBeInstanceOf(AppConfigError);
  });
});
