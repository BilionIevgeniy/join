import { afterNextRender, Component, ElementRef, inject, input, output } from '@angular/core';
import { Button } from '@shared/ui/button/button';
import { WorkspaceNameForm } from '../workspace-name-form/workspace-name-form';

/** NewWorkspaceDialog — asks for the name of a new workspace, opened with the ModalService. */
@Component({
  selector: 'app-new-workspace-dialog',
  imports: [Button, WorkspaceNameForm],
  template: `
    <section class="new-workspace" aria-labelledby="new-workspace-heading">
      <h2 id="new-workspace-heading" class="new-workspace__heading">New workspace</h2>
      <p class="new-workspace__text">
        It starts empty, with a board and contacts of its own. You can invite people to it.
      </p>
      <app-workspace-name-form
        submitLabel="Create"
        [isSaving]="isSaving()"
        [refusal]="refusal()"
        (saved)="created.emit($event)"
        (edited)="edited.emit()"
      />
      <app-button
        class="new-workspace__cancel"
        variant="outline"
        size="small"
        label="Cancel"
        [disabled]="isSaving()"
        (click)="cancelled.emit()"
      />
    </section>
  `,
  styleUrl: './new-workspace-dialog.scss',
  host: { '(keydown.escape)': 'onEscape()' },
})
export class NewWorkspaceDialog {
  isSaving = input<boolean>(false);
  /** Why the workspace was not created. */
  refusal = input<string | null>(null);
  /** The name of the workspace to create. */
  created = output<string>();
  edited = output<void>();
  cancelled = output<void>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => host.querySelector('input')?.focus());
  }

  /** Not while the request runs, as "Cancel" could not stop it any more. */
  onEscape(): void {
    if (!this.isSaving()) this.cancelled.emit();
  }
}
