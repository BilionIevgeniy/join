import { Component, input, output } from '@angular/core';
import { Button } from '@shared/ui/button/button';
import { LongDatePipe } from '@shared/ui/long-date/long-date-pipe';
import { PendingInvitation } from '../../domain/invitation.model';

/** PendingInvitationList — who has been invited and has not answered yet, for the owner. */
@Component({
  selector: 'app-pending-invitation-list',
  imports: [Button, LongDatePipe],
  template: `
    <ul class="pending-list">
      @for (invitation of invitations(); track invitation.id) {
        <li class="pending-list__item">
          <div class="pending-list__text">
            <strong>{{ invitation.email }}</strong>
            <span>Open until {{ invitation.expiresAt | longDate }}</span>
          </div>
          <app-button
            variant="outline"
            size="small"
            label="Withdraw"
            [ariaLabel]="'Withdraw the invitation for ' + invitation.email"
            (click)="revoked.emit(invitation)"
          />
        </li>
      }
    </ul>
  `,
  styleUrl: './pending-invitation-list.scss',
})
export class PendingInvitationList {
  invitations = input.required<readonly PendingInvitation[]>();
  revoked = output<PendingInvitation>();
}
