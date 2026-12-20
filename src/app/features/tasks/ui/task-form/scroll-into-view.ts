import { afterNextRender, Directive, ElementRef, inject } from '@angular/core';

/**
 * Scrolls an element into view once it has appeared, and only as far as needed.
 * For a list that opens inside a scrolling form, which would cut it off at its edge.
 */
@Directive({ selector: '[appScrollIntoView]' })
export class ScrollIntoView {
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => host.scrollIntoView({ block: 'nearest' }));
  }
}
