/**
 * Replaces the loading spinner in `<app-root>` with a plain error page, built without
 * Angular because Angular did not start. No technical detail is shown to the user.
 */
export function showStartupError(doc: Document): void {
  const host = doc.querySelector('app-root') ?? doc.body;

  const page = doc.createElement('main');
  page.className = 'startup-error';

  const title = doc.createElement('h1');
  title.className = 'startup-error__title';
  title.textContent = 'JOIN could not start';

  const text = doc.createElement('p');
  text.className = 'startup-error__text';
  text.textContent =
    'Something went wrong while loading the app. Please check your connection and try again.';

  const retry = doc.createElement('button');
  retry.type = 'button';
  retry.className = 'startup-error__button';
  retry.textContent = 'Reload';
  retry.addEventListener('click', () => doc.defaultView?.location.reload());

  page.append(title, text, retry);
  host.replaceChildren(page);
  retry.focus();
}
