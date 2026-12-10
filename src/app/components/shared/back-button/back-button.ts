import { Component, input, inject, ChangeDetectionStrategy } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';

/** BackButton — navigates to browser history back, or to a fixed fallback route if provided. */
@Component({
  selector: 'app-back-button',
  templateUrl: './back-button.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './back-button.scss',
})
export class BackButton {
  fallbackRoute = input<string | null>(null);

  private location = inject(Location);
  private router = inject(Router);

  goBack(): void {
    const fallbackRoute = this.fallbackRoute();
    if (fallbackRoute) {
      this.router.navigateByUrl(fallbackRoute);
      return;
    }
    this.location.back();
  }
}
