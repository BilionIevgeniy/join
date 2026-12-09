import { Component, ChangeDetectionStrategy } from '@angular/core';
import { BackButton } from '@shared/back-button/back-button';

/** Static help/documentation page. */
@Component({
  selector: 'app-help',
  standalone: true,
  imports: [BackButton],
  templateUrl: './help.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './help.scss',
})
export class Help {}
