import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { ToastService } from '@core/services/toast.service';
import { Toast } from './toast/toast';

/** Renders the queued {@link ToastService} notifications as a stack of {@link Toast} components. */
@Component({
  selector: 'app-toast-container',
  imports: [Toast],
  templateUrl: './toast-container.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './toast-container.scss',
})
export class ToastContainer {
  private toastService = inject(ToastService);

  // Read-only signal from the service — newest on top
  toasts = this.toastService.toastsForDisplay;

  onClose(id: string): void {
    this.toastService.remove(id);
  }
}
