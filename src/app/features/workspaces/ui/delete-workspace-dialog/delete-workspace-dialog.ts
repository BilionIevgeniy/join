import {
  afterNextRender,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { form, FormField, FormRoot, validate } from '@angular/forms/signals';
import { Button } from '@shared/ui/button/button';
import { FormError } from '@shared/ui/form-error/form-error';

/** A browser shows several spaces as one, so the user cannot see how many to type. */
const asShown = (name: string) => name.trim().replace(/\s+/g, ' ');

/**
 * DeleteWorkspaceDialog — deletes only after the user has typed the name of the workspace, as
 * nothing brings it back. Opened with the ModalService.
 */
@Component({
  selector: 'app-delete-workspace-dialog',
  imports: [Button, FormError, FormField, FormRoot],
  templateUrl: './delete-workspace-dialog.html',
  styleUrl: './delete-workspace-dialog.scss',
  host: { '(keydown.escape)': 'onEscape()' },
})
export class DeleteWorkspaceDialog {
  name = input.required<string>();
  /** Who and what goes with it. */
  text = input.required<string>();
  isBusy = input<boolean>(false);
  /** Why it was not deleted. */
  refusal = input<string | null>(null);
  confirmed = output<void>();
  edited = output<void>();
  cancelled = output<void>();

  private model = signal({ name: '' });
  protected form = form(
    this.model,
    (path) =>
      validate(path.name, ({ value }) =>
        asShown(value()) === asShown(this.name())
          ? undefined
          : { kind: 'name', message: 'This is not the name of the workspace.' },
      ),
    {
      submission: {
        action: async () => {
          if (!this.isBusy()) this.confirmed.emit();
          return undefined;
        },
        onInvalid: (field) => field.name().focusBoundControl(),
      },
    },
  );

  constructor() {
    effect(() => {
      this.model();
      this.edited.emit();
    });
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => host.querySelector('input')?.focus());
  }

  /** Not while the request runs, as "Cancel" could not stop it any more. */
  onEscape(): void {
    if (!this.isBusy()) this.cancelled.emit();
  }
}
