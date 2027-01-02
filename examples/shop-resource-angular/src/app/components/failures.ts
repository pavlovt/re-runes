import { ChangeDetectionStrategy, Component } from '@angular/core';
import { dismiss, failures } from '../shop/failures.rune';

@Component({
  selector: 'app-failures',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (failures.message) {
      <p role="alert">{{ failures.message }} <button (click)="dismiss()">Dismiss</button></p>
    }
  `,
})
export class Failures {
  failures = failures;
  dismiss = dismiss;
}
