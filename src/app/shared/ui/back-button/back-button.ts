import { Component, inject } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';

/**
 * BackButton — one step back in the browser history. When there is no earlier JOIN page in this
 * tab (a link opened in a new tab), or the browser cannot tell, it leads to the start page: the
 * login, or the summary for a signed-in user. `previousNavigation` of the router would not do:
 * it is set after a browser Back too, when nothing is left to go back to.
 */
@Component({
  selector: 'app-back-button',
  templateUrl: './back-button.html',
  styleUrl: './back-button.scss',
})
export class BackButton {
  private location = inject(Location);
  private router = inject(Router);

  goBack(): void {
    if (window.navigation?.canGoBack) this.location.back();
    else this.router.navigateByUrl('/');
  }
}
