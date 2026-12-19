import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NavItem } from './nav-item';
import { RoutesEnum } from '@core/navigation/route-paths';
import { InvitationsStore } from '@features/workspaces';

/** Sidebar — primary navigation of the signed-in pages. */
@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
})
export class Sidebar {
  /** Open invitations to the user; the members page answers them. */
  invitationCount = inject(InvitationsStore).count;
  readonly membersRoute = RoutesEnum.MEMBERS;

  navItems: NavItem[] = [
    {
      label: 'Summary',
      route: RoutesEnum.SUMMARY,
      icon: 'assets/icons/summary-icon.svg',
    },
    {
      label: 'Add Task',
      route: RoutesEnum.ADD_TASK,
      icon: 'assets/icons/add-task-icon.svg',
    },
    {
      label: 'Board',
      route: RoutesEnum.BOARD,
      icon: 'assets/icons/board-icon.svg',
    },
    {
      label: 'Contacts',
      route: RoutesEnum.CONTACTS,
      icon: 'assets/icons/contacts-icon.svg',
    },
    {
      label: 'Members',
      route: RoutesEnum.MEMBERS,
      icon: 'assets/icons/members-icon.svg',
    },
  ];
}
