import { afterRenderEffect, Component, ElementRef, input, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

/** A way out of the page, below its content. */
export interface CardLink {
  label: string;
  route: string;
}

/**
 * AuthCard — the box of a page about the own account: heading, content, links. When the page turns
 * to its next state, the heading changes and takes the focus, so a screen reader reads it.
 */
@Component({
  selector: 'app-auth-card',
  imports: [RouterLink],
  templateUrl: './auth-card.html',
  styleUrl: './auth-card.scss',
})
export class AuthCard {
  heading = input.required<string>();
  links = input<CardLink[]>([]);

  private title = viewChild.required<ElementRef<HTMLElement>>('title');

  constructor() {
    let shown: string | undefined;
    // After the rendering: the focus has to meet the new text.
    afterRenderEffect(() => {
      const heading = this.heading();
      if (shown !== undefined && shown !== heading) this.title().nativeElement.focus();
      shown = heading;
    });
  }
}
