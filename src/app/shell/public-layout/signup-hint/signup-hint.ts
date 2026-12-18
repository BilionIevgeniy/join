import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** "Not a Join user? Sign up" prompt shown next to the login form and in the header of the public layout. */
@Component({
  selector: 'app-signup-hint',
  imports: [RouterLink],
  templateUrl: './signup-hint.html',
  styleUrl: './signup-hint.scss',
})
export class SignupHint {}
