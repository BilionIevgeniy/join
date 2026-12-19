import { Component, input } from '@angular/core';

/**
 * FormError — why a form was refused, inside the form and above its buttons. It stays until the
 * user changes the input or tries again; a toast is gone before they have read and corrected it.
 * The alert region is there before the message, so a screen reader reads it out.
 */
@Component({
  selector: 'app-form-error',
  template: `
    <div role="alert">
      @if (message()) {
        <p class="form-error">{{ message() }}</p>
      }
    </div>
  `,
  styleUrl: './form-error.scss',
})
export class FormError {
  message = input.required<string | null>();
}
