import { beforeEach, describe, expect, it } from 'vitest';
import { showStartupError } from './show-startup-error';

describe('showStartupError', () => {
  beforeEach(() => {
    document.body.innerHTML = '<app-root><div class="app-init-loader"></div></app-root>';
  });

  it('replaces the loading spinner with a heading, a message and a reload button', () => {
    showStartupError(document);

    const root = document.querySelector('app-root');
    expect(root?.querySelector('.app-init-loader')).toBeNull();
    expect(root?.querySelector('h1')?.textContent).toBe('JOIN could not start');
    expect(root?.querySelector('p')?.textContent).toContain('try again');
    expect(root?.querySelector('button')?.textContent).toBe('Reload');
  });

  it('moves the focus to the reload button, so keyboard users can act at once', () => {
    showStartupError(document);

    expect(document.activeElement?.textContent).toBe('Reload');
  });
});
