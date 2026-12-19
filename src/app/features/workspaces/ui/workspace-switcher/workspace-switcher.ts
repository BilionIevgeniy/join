import { Component, input, output } from '@angular/core';
import { Workspace } from '../../domain/workspace.model';

/** WorkspaceSwitcher — opens another workspace of the user. */
@Component({
  selector: 'app-workspace-switcher',
  template: `
    <label class="visually-hidden" for="workspace-switcher">Workspace</label>
    <select id="workspace-switcher" class="workspace-switcher" (change)="onChange($event)">
      @for (workspace of workspaces(); track workspace.id) {
        <option [value]="workspace.id" [selected]="workspace.id === currentId()">
          {{ workspace.name }}
        </option>
      }
    </select>
  `,
  styleUrl: './workspace-switcher.scss',
})
export class WorkspaceSwitcher {
  workspaces = input.required<readonly Workspace[]>();
  currentId = input.required<string | null>();
  /** The id of the workspace to open. */
  opened = output<string>();

  onChange(event: Event): void {
    this.opened.emit((event.target as HTMLSelectElement).value);
  }
}
