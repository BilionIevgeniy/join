import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { APP_CONFIG } from './app/core/config/app-config';
import { loadAppConfig } from './app/core/config/load-app-config';
import { showStartupError } from './app/core/config/show-startup-error';

// The config is loaded before Angular starts (ADR 0003): APP_CONFIG is then a plain
// value that every service can inject, and no app initializer has to run first.
loadAppConfig((input, init) => fetch(input, init), document.baseURI)
  .then((config) =>
    bootstrapApplication(App, {
      providers: [{ provide: APP_CONFIG, useValue: config }, ...appConfig.providers],
    }),
  )
  .catch((error: unknown) => {
    showStartupError(document);
    // eslint-disable-next-line no-console -- Angular failed to start, so no Logger exists; the Logger of feature 13 takes this over (context/features/plan/13.data-states-errors-monitoring.md)
    console.error(error);
  });
