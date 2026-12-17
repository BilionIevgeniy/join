import {
  Component,
  ElementRef,
  ViewChild,
  ViewEncapsulation,
  effect,
  input,
  output,
  ChangeDetectionStrategy,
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
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  encapsulation: ViewEncapsulation.None,
})
export class Modal {
  isOpen = input.required<boolean>();
  isClosing = input.required<boolean>();
  hostElement = input.required<HTMLElement | null>();

  backdropClicked = output<void>();

  /**
   * A direct reference to the #host <div> in the template.
   *
   * @ViewChild('host') means: find the element marked with #host in the template
   * and give me a JS reference to it. This is the Angular equivalent of
   * document.querySelector('[data-host]') — but type-safe and lifecycle-aware.
   *
   * ElementRef<HTMLDivElement> wraps the raw DOM element.
   * Access the actual node via hostRef.nativeElement.
   */
  @ViewChild('host') hostRef?: ElementRef<HTMLDivElement>;

  constructor() {
    /**
     * Reactive listener: runs every time the `hostElement` input changes.
     *
     * queueMicrotask defers the DOM operation by one microtask tick.
     * This ensures @ViewChild('host') hostRef is already resolved before
     * we try to append into it (ViewChild is set after the first render).
     */
    effect(() => {
      const element = this.hostElement();
      queueMicrotask(() => this.renderElement(element));
    });
  }

  /** Called when the user clicks the dark backdrop outside the panel. */
  onBackdropClick(): void {
    this.backdropClicked.emit();
  }

  /**
   * Clears the #host container and appends the new component's DOM node.
   * If element is null (modal closed), the container is simply emptied.
   */
  private renderElement(element: HTMLElement | null): void {
    if (!this.hostRef) return;
    this.hostRef.nativeElement.innerHTML = '';
    if (element) this.hostRef.nativeElement.appendChild(element);
  }
}
