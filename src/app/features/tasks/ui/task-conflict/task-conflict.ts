import { Component, input, output } from '@angular/core';
import { Button } from '@shared/ui/button/button';

/**
 * TaskConflict — tells the user that their save was refused because the task has changed since
 * they opened it: by someone else, or by themselves in another tab. The form keeps the input; loading the other version is the user's choice.
 */
@Component({
  selector: 'app-task-conflict',
  imports: [Button],
  templateUrl: './task-conflict.html',
  styleUrl: './task-conflict.scss',
})
export class TaskConflict {
  /** True while the other version loads. */
  isLoading = input<boolean>(false);
  reloadRequested = output<void>();
}
