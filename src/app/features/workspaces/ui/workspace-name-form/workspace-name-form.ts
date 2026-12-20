import { Component, effect, input, linkedSignal, output, untracked } from '@angular/core';
import { form, FormField, FormRoot, maxLength, pattern, validate } from '@angular/forms/signals';
import { Button } from '@shared/ui/button/button';
import { FormError } from '@shared/ui/form-error/form-error';

let instances = 0;

/** WorkspaceNameForm — asks for the name of a new workspace, or a new name for an existing one. */
@Component({
  selector: 'app-workspace-name-form',
  imports: [Button, FormError, FormField, FormRoot],
  templateUrl: './workspace-name-form.html',
  styleUrl: './workspace-name-form.scss',
})
export class WorkspaceNameForm {
  /** Of its own: the dialog for a new workspace can open over the page that renames one. */
  protected readonly id = `workspace-name-${instances++}`;

  /** The workspace to rename; `null` for a new one. */
  workspaceId = input<string | null>(null);
  /** Its name today. */
  name = input<string>('');
  /** The action: "Create", "Save". */
  submitLabel = input.required<string>();
  /** True while the name is on its way. */
  isSaving = input<boolean>(false);
  /** Why the last name was refused. */
  refusal = input<string | null>(null);
  /** The name, without spaces around it. */
  saved = output<string>();
  /** The user has changed the name, so the refusal is no longer about it. */
  edited = output<void>();

  /** Follows the workspace and not its name: a load in the background must keep what is typed. */
  private model = linkedSignal({
    source: this.workspaceId,
    computation: () => ({ name: untracked(this.name) }),
  });
  /** The rules of the database (`workspaces_name_valid`). */
  protected form = form(
    this.model,
    (path) => {
      // Not `required`, which takes spaces for a name.
      validate(path.name, ({ value }) =>
        value().trim() ? undefined : { kind: 'required', message: 'Enter a name.' },
      );
      maxLength(path.name, 80, { message: 'At most 80 characters.' });
      pattern(path.name, /^[^<>]*$/, { message: 'The characters < and > are not allowed.' });
    },
    {
      submission: {
        action: async () => {
          if (!this.isSaving()) this.saved.emit(this.model().name.trim());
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
  }
}
