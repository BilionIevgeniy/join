import { Component, input, output, signal, ChangeDetectionStrategy } from '@angular/core';

/** CheckboxButton — icon-based checkbox that briefly flags `justChecked` to trigger a check animation. */
@Component({
  selector: 'app-checkbox-button',
  templateUrl: './checkbox-button.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './checkbox-button.scss',
})
export class CheckboxButton {
  checked = input<boolean>(false);
  label = input<string>('');
  /** id of an external element (e.g. adjacent text) that names this control, for callers with no visible `label`. */
  ariaLabelledby = input<string>('');
  toggled = output<boolean>();

  justChecked = signal(false);

  toggle(): void {
    const next = !this.checked();
    this.toggled.emit(next);
    if (next) {
      this.justChecked.set(false);
      requestAnimationFrame(() => this.justChecked.set(true));
    }
  }

  get icon(): string {
    return this.checked() ? 'ckeck-button-active-default.svg' : 'choice-quarder-icon.svg';
  }
}
