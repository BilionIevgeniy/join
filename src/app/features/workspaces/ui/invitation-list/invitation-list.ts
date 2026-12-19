import { Component, input, output } from '@angular/core';
import { Button } from '@shared/ui/button/button';
import { LongDatePipe } from '@shared/ui/long-date/long-date-pipe';
import { Invitation } from '../../domain/invitation.model';

/** InvitationList — the open invitations to the user, each with its two answers. */
@Component({
  selector: 'app-invitation-list',
  imports: [Button, LongDatePipe],
  templateUrl: './invitation-list.html',
  styleUrl: './invitation-list.scss',
})
export class InvitationList {
  invitations = input.required<readonly Invitation[]>();
  /** True while an answer is on its way. */
  isSaving = input<boolean>(false);

  accepted = output<Invitation>();
  declined = output<Invitation>();
}
