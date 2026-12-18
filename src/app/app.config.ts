import { ApplicationConfig, inject, provideAppInitializer } from '@angular/core';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { routes } from './app.routes';
import { AuthStore } from '@features/auth';

export const appConfig: ApplicationConfig = {
  providers: [
    // The public pages scroll the window: a new page starts at its top, Back returns to the place.
    provideRouter(routes, withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })),
    // provideAppInitializer - for initial data loading, called before app starts
    provideAppInitializer(() => {
      const auth = inject(AuthStore);
      return auth.loadSession();
    }),
  ],
};
