import { Component, computed, input, signal } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';

/**
 * AuthField — a labelled text field of a Signal Form with its error. A password can be shown.
 * The UI kit of feature 11 replaces it.
 */
@Component({
  selector: 'app-auth-field',
  imports: [FormField],
  templateUrl: './auth-field.html',
  styleUrl: './auth-field.scss',
})
export class AuthField {
  field = input.required<FieldTree<string>>();
  /** Id of the input; the error and the hint take theirs from it. */
  fieldId = input.required<string>();
  label = input.required<string>();
  type = input<'email' | 'password'>('email');
  autocomplete = input.required<string>();
  /** The rule of the field, readable before the first mistake. */
  hint = input<string>('');

  protected isRevealed = signal(false);
  protected inputType = computed(() => (this.isRevealed() ? 'text' : this.type()));
  protected error = computed(() => {
    const state = this.field()();
    return state.touched() ? state.errors()[0]?.message : undefined;
  });

  protected toggle(): void {
    this.isRevealed.update((isRevealed) => !isRevealed);
  }
}
