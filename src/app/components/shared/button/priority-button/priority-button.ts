import {
  Component,
  ViewEncapsulation,
  input,
  output,
  ChangeDetectionStrategy,
} from '@angular/core';
import { TaskPriority } from '@core/models/task.model';

const PRIORITY_CONFIG: Record<TaskPriority, { label: string; color: string }> = {
  urgent: { label: 'Urgent', color: '#FF3D00' },
  medium: { label: 'Medium', color: '#FFA800' },
  low: { label: 'Low', color: '#7AE229' },
};

/** One priority option (urgent/medium/low) in the priority picker; label and color come from {@link PRIORITY_CONFIG}. */
@Component({
  selector: 'app-priority-button',
  imports: [],
  templateUrl: './priority-button.html',
  styleUrl: './priority-button.scss',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  encapsulation: ViewEncapsulation.None,
})
export class PriorityButton {
  priority = input.required<TaskPriority>();
  selected = input<boolean>(false);
  priorityChange = output<TaskPriority>();

  get config() {
    return PRIORITY_CONFIG[this.priority()];
  }

  onClick() {
    this.priorityChange.emit(this.priority());
  }
}
