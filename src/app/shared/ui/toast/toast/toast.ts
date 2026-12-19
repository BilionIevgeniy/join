import { Component, OnDestroy, OnInit, input, output } from '@angular/core';
import { Toast as ToastModel } from '../toast.model';

/** An error needs longer: the user reads it and has to find out what to do. */
const CLOSE_AFTER_MS = { success: 4000, error: 10_000 } as const;

/**
 * A single toast notification. It closes by itself, but not while the pointer or the focus is on
 * it: nobody loses a message they are just reading (WCAG 2.2.1).
 */
@Component({
  selector: 'app-toast',
  templateUrl: './toast.html',
  styleUrl: './toast.scss',
  host: {
    '(mouseenter)': 'stopTimer()',
    '(mouseleave)': 'startTimer()',
    '(focusin)': 'stopTimer()',
    '(focusout)': 'startTimer()',
  },
})
export class Toast implements OnInit, OnDestroy {
  toast = input.required<ToastModel>();
  closed = output<string>();

  private timerId?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    this.startTimer();
  }

  ngOnDestroy(): void {
    this.stopTimer();
  }

  startTimer(): void {
    this.stopTimer();
    this.timerId = setTimeout(() => this.handleClose(), CLOSE_AFTER_MS[this.toast().type]);
  }

  stopTimer(): void {
    clearTimeout(this.timerId);
  }

  handleClose(): void {
    this.closed.emit(this.toast().id);
  }
}
