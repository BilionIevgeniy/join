import { Component, input, linkedSignal, output } from '@angular/core';
import { form, FormField, FormRoot, required } from '@angular/forms/signals';
import { Button } from '@shared/ui/button/button';
import { Member } from '../../domain/member.model';

/** TransferForm — asks who becomes the owner of the workspace. The page confirms and sends it. */
@Component({
  selector: 'app-transfer-form',
  imports: [Button, FormField, FormRoot],
  templateUrl: './transfer-form.html',
  styleUrl: './transfer-form.scss',
})
export class TransferForm {
  /** The members without the owner. */
  candidates = input.required<readonly Member[]>();
  isSaving = input<boolean>(false);
  chosen = output<Member>();
  /**
   * The user has picked somebody else, so a refusal is no longer about them. Not when the choice
   * goes with a member who has left: that is what the refusal says.
   */
  edited = output<void>();

  /** Keeps the choice while that person is a member. */
  private model = linkedSignal<readonly Member[], { memberId: string }>({
    source: this.candidates,
    computation: (candidates, previous) => {
      const id = previous?.value.memberId;
      return { memberId: candidates.some((member) => member.id === id) ? id! : '' };
    },
  });
  protected form = form(
    this.model,
    (path) => required(path.memberId, { message: 'Choose the new owner.' }),
    {
      submission: {
        action: async () => {
          const member = this.candidates().find(({ id }) => id === this.model().memberId);
          if (member && !this.isSaving()) this.chosen.emit(member);
          return undefined;
        },
        onInvalid: (field) => field.memberId().focusBoundControl(),
      },
    },
  );
}
