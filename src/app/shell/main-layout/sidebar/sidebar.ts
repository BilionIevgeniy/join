import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NavItem } from './nav-item';
import { RoutesEnum } from '@core/navigation/route-paths';

/** Sidebar — primary navigation of the signed-in pages. */
@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './sidebar.scss',
})
export class Sidebar {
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
  ];
}
