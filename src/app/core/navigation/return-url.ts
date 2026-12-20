import { RoutesEnum } from './route-paths';

/** The query parameter of the login that names the page to open afterwards. */
export const RETURN_URL = 'returnUrl';

const START = `/${RoutesEnum.SUMMARY}`;

/**
 * The query parameters of a login that leads back to `url`; none for the start page. Without the
 * fragment: it can hold the token of a link, and a query reaches the server.
 */
export function returnUrlParams(url: string): Record<string, string> {
  const page = url.split('#')[0];
  return page === START || page === '/' ? {} : { [RETURN_URL]: page };
}

/**
 * The page to open after a sign-in. The parameter can come from a link somebody sent, so anything
 * but a path inside the app (`//host`, a backslash, a control character) opens the start page.
 */
export function safeReturnUrl(value: string | null): string {
  return value && /^\/(?![/\\])[^\\\p{Cc}]*$/u.test(value) ? value : START;
}
