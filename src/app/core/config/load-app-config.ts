import { AppConfig } from './app-config';
import { AppConfigError, parseAppConfig } from './parse-app-config';

/** The `fetch` signature the loader needs; tests pass a stub. */
export type FetchFn = (input: URL, init: RequestInit) => Promise<Response>;

/** A hanging request (captive portal, stalled network) must end in the error page, not a blank one. */
export const CONFIG_TIMEOUT_MS = 10_000;

/**
 * Fetches and validates `config.json` next to `index.html`. Bypasses the HTTP cache,
 * because the file is not content-hashed and changes with every deployment.
 * @throws {AppConfigError} for a failed request, a timeout or an invalid file.
 */
export async function loadAppConfig(
  fetchFn: FetchFn,
  baseUri: string,
  timeoutMs = CONFIG_TIMEOUT_MS,
): Promise<AppConfig> {
  const url = new URL('config.json', baseUri);
  let response: Response;
  try {
    response = await fetchFn(url, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
  } catch (error: unknown) {
    const reason = isTimeout(error) ? 'timed out' : 'failed';
    throw new AppConfigError(`Loading ${url.pathname} ${reason}`, { cause: error });
  }
  if (!response.ok) {
    throw new AppConfigError(`Loading ${url.pathname} failed with status ${response.status}`);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch (error: unknown) {
    throw new AppConfigError(`${url.pathname} is not valid JSON`, { cause: error });
  }
  return parseAppConfig(body);
}

/**
 * `AbortSignal.timeout()` rejects with a DOMException named `TimeoutError`. Checked by
 * name, not `instanceof DOMException`: test DOMs (jsdom) bring their own DOMException class.
 */
function isTimeout(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'name' in error && error.name === 'TimeoutError'
  );
}
