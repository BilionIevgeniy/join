import { Component, ViewEncapsulation, input, ChangeDetectionStrategy } from '@angular/core';

/** Shared button used across the app; styling and icon are fully driven by inputs, no internal state. */
@Component({
  selector: 'app-button',
  imports: [],
  templateUrl: './button.html',
  styleUrl: './button.scss',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  encapsulation: ViewEncapsulation.None,
})
export class Button {
  label = input<string>('');
  /** Accessible name for a button without a visible label (icon only). */
  ariaLabel = input<string>('');
  variant = input<'primary' | 'secondary' | 'outline' | 'text'>('primary');
  /** Filename only, e.g. `'check.svg'` — the `/assets/icons/` path is added in the template. */
  icon = input<string>('');
  /** Filename only, swapped in for `icon` on hover if set. */
  hoverIcon = input<string>('');
  size = input<'xxsmall' | 'xsmall' | 'small' | 'medium' | 'large' | 'xlarge'>('medium');
  iconPosition = input<'left' | 'right'>('right');
  weight = input<'regular' | 'medium' | 'bold'>('bold');
  fontSize = input<'small' | 'medium' | 'large'>('medium');
  disabled = input<boolean>(false);
  /** True while the request the button started runs; screen readers announce it as busy. */
  busy = input<boolean>(false);
  fullWidth = input<boolean>(false);
  type = input<'button' | 'submit' | 'reset'>('button');
}
