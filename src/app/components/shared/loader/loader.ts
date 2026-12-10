import { Component, ChangeDetectionStrategy } from '@angular/core';

/** Full-overlay spinner. Visibility is controlled by the parent via `@if`, driven by a service's `isLoading` signal. */
@Component({
  selector: 'app-loader',
  template: `
    <div class="loader-overlay">
      <div class="loader-spinner"></div>
    </div>
  `,
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './loader.scss',
})
export class Loader {}
