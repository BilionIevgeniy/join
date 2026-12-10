import {
  Component,
  OnDestroy,
  OnInit,
  input,
  output,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Toast as ToastModel } from '@core/models/toast.model';

const AUTO_CLOSE_DELAY = 3000;

/** A single toast notification with a self-managed auto-close timer. */
@Component({
  selector: 'app-toast',
  templateUrl: './toast.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './toast.scss',
})
export class Toast implements OnInit, OnDestroy {
  toast = input.required<ToastModel>();
  closed = output<string>();

  private timerId?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    // Auto-close after delay — each toast manages its own lifetime
    this.timerId = setTimeout(() => this.handleClose(), AUTO_CLOSE_DELAY);
  }

  ngOnDestroy(): void {
    // Prevent the timer from firing after the component is already gone
    clearTimeout(this.timerId);
  }

  handleClose(): void {
    this.closed.emit(this.toast().id);
  }
}
