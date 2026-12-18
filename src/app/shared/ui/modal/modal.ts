import {
  Component,
  ElementRef,
  viewChild,
  ViewEncapsulation,
  effect,
  input,
  output,
} from '@angular/core';

/**
 * Modal — the visual shell that wraps any dynamically created modal component.
 *
 * Place this once in the main layout: <app-modal [isOpen]="..." [isClosing]="..."
 * [hostElement]="..." (backdropClicked)="..." />
 * Do NOT put content inside it — content is injected by ModalService automatically.
 *
 * This shell is a dumb component — it knows nothing about ModalService. The
 * parent (main layout) injects ModalService and passes its state down as
 * inputs, then reacts to (backdropClicked) to close the modal.
 *
 * --- HOW IT WORKS ---
 *
 * ModalService.open() creates a component in memory and stores its DOM node
 * in the `hostElement` signal. This shell watches the `hostElement` input via
 * effect() and physically appends the node into the #host div, making it
 * appear on screen.
 *
 * --- WHY ViewEncapsulation.None ---
 *
 * The injected component's DOM node is created outside of this component's
 * view hierarchy. Angular's default style encapsulation adds unique attribute
 * selectors (e.g. [_nghost-xxx]) that would prevent this component's SCSS
 * from styling the injected content. ViewEncapsulation.None disables that,
 * making styles global so they reach the dynamically appended node.
 */
@Component({
  selector: 'app-modal',
  templateUrl: './modal.html',
  styleUrl: './modal.scss',
  encapsulation: ViewEncapsulation.None,
})
export class Modal {
  isOpen = input.required<boolean>();
  isClosing = input.required<boolean>();
  hostElement = input.required<HTMLElement | null>();

  backdropClicked = output<void>();

  /** The panel; it exists only while the modal is open. */
  private host = viewChild<ElementRef<HTMLElement>>('host');

  constructor() {
    // Puts the dialog into the panel: runs again once the panel has rendered, and for every new
    // dialog that replaces it.
    effect(() => {
      const element = this.hostElement();
      this.host()?.nativeElement.replaceChildren(...(element ? [element] : []));
    });
  }

  /** Called when the user clicks the dark backdrop outside the panel. */
  onBackdropClick(): void {
    this.backdropClicked.emit();
  }
}
