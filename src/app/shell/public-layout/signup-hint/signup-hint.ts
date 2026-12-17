import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';

/** "Not a Join user? Sign up" prompt shown next to the login form and in the header of the public layout. */
@Component({
  selector: 'app-signup-hint',
  imports: [RouterLink],
  templateUrl: './signup-hint.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './signup-hint.scss',
})
export class SignupHint {}
