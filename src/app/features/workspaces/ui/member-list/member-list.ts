import { Component, input, output } from '@angular/core';
import { Avatar } from '@shared/ui/avatar/avatar';
import { Button } from '@shared/ui/button/button';
import { Member } from '../../domain/member.model';

/** MemberList — who is in the workspace, with their role. */
@Component({
  selector: 'app-member-list',
  imports: [Avatar, Button],
  templateUrl: './member-list.html',
  styleUrl: './member-list.scss',
})
export class MemberList {
  members = input.required<readonly Member[]>();
  /** The account of the signed-in user. */
  ownId = input.required<string | null>();
  /** Offers to remove everyone but the user themselves. */
  canRemove = input<boolean>(false);

  removed = output<Member>();
}
