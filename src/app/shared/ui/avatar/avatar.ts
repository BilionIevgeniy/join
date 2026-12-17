import { Component, input, ChangeDetectionStrategy } from '@angular/core';

/** Avatar — renders initials on a colored badge, or a default person icon when there are none. */
@Component({
  selector: 'app-avatar',
  template: `
    @if (initials()) {
      <div
        class="user-avatar"
        [class.small]="size() === 'small'"
        [class.medium]="size() === 'medium'"
        [class.large]="size() === 'large'"
        [style.background]="color()"
        [style.border]="border()"
        [style.color]="textColor()"
      >
        {{ initials() }}
      </div>
    } @else {
      <div
        class="user-avatar user-avatar--default"
        [class.small]="size() === 'small'"
        [class.medium]="size() === 'medium'"
        [class.large]="size() === 'large'"
      >
        <img src="assets/icons/person.svg" alt="avatar" class="user-avatar__icon" />
      </div>
    }
  `,
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './avatar.scss',
})
export class Avatar {
  initials = input<string>('');
  border = input<string>('1px solid transparent');
  size = input<'small' | 'medium' | 'large'>('medium');
  color = input<string>('linear-gradient(135deg, #3498db 0%, #2980b9 100%)');
  textColor = input<string>('#ffffff');
}
