import { Component, input, output, signal, ChangeDetectionStrategy } from '@angular/core';

/** SearchInput — controlled text input emitting `searchChange` on every keystroke. */
@Component({
  selector: 'app-search-input',
  templateUrl: './search-input.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './search-input.scss',
})
export class SearchInput {
  placeholder = input<string>('Find Task');
  searchChange = output<string>();

  isFocused = signal(false);
  value = signal('');

  onInput(value: string): void {
    this.value.set(value);
    this.searchChange.emit(value);
  }
}
