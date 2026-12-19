import { afterNextRender, Component, ElementRef, inject, input, output } from '@angular/core';
import { Button } from '../button/button';

/**
 * ConfirmDialog — asks before something that cannot be undone, opened with the ModalService. The
 * focus starts on "Cancel", so a key pressed too early does no harm. The kit dialog of feature 11
 * replaces it (context/features/plan/11.design-tokens-and-ui-kit.md).
 */
@Component({
  selector: 'app-confirm-dialog',
  imports: [Button],
  templateUrl: './confirm-dialog.html',
  styleUrl: './confirm-dialog.scss',
  host: { '(keydown.escape)': 'onEscape()' },
})
export class ConfirmDialog {
  heading = input.required<string>();
  /** What happens, in one or two sentences. */
  text = input.required<string>();
  /** The action itself ("Remove"), not "OK". */
  confirmLabel = input.required<string>();
  /** True while the confirmed action runs. */
  isBusy = input<boolean>(false);

  confirmed = output<void>();
  cancelled = output<void>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => host.querySelector('button')?.focus());
  }

  /** Not while the action runs, as "Cancel" could not stop it any more. */
  onEscape(): void {
    if (!this.isBusy()) this.cancelled.emit();
  }
}
