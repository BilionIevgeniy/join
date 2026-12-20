import { describe, expect, it } from 'vitest';
import { returnUrlParams, safeReturnUrl } from './return-url';

describe('safeReturnUrl', () => {
  it.each(['/board', '/board?search=api#top', '/'])('opens %s', (url) => {
    expect(safeReturnUrl(url)).toBe(url);
  });

  it.each([
    null,
    '',
    'board',
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/a\\b',
    '/\t/evil.example',
    'javascript:alert(1)',
  ])('opens the summary instead of %j', (url) => {
    expect(safeReturnUrl(url)).toBe('/summary');
  });
});

describe('returnUrlParams', () => {
  it('names the page, and nothing for the start page', () => {
    expect(returnUrlParams('/board?search=api')).toEqual({ returnUrl: '/board?search=api' });
    expect(returnUrlParams('/board#access_token=abc')).toEqual({ returnUrl: '/board' });
    expect(returnUrlParams('/summary')).toEqual({});
    expect(returnUrlParams('/')).toEqual({});
  });
});
