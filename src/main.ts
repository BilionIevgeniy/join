import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

// eslint-disable-next-line no-console -- Angular failed to start, so no Logger exists; the Logger of feature 13 takes this over (context/features/plan/13.data-states-errors-monitoring.md)
bootstrapApplication(App, appConfig).catch((err) => console.error(err));
