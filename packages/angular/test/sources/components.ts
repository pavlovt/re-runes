import { Component, EventEmitter, Input, Output } from '@angular/core';
import { $state, $derived } from '@re-runes/angular';

// The decorators, not `model()`: the JIT of these tests does not read signal inputs. A real
// `model()` is checked in a fresh `ng new` app (see the roadmap, M25).
@Component({ selector: 'app-stepper', template: `<button id="step" (click)="valueChange.emit(value + 1)">step {{ value }}</button>` })
export class Stepper {
  @Input() value = 0;
  @Output() valueChange = new EventEmitter<number>();
}

// A rune field is the target of a two-way binding, and a @defer block reads it.
@Component({
  selector: 'app-host',
  imports: [Stepper],
  template: `
    <app-stepper [(value)]="count" />
    <p id="double">{{ double }}</p>
    @defer (on immediate) {
      <p id="label">{{ label }}</p>
    }
  `,
})
export class Host {
  count = $state(1);
  double = $derived(this.count * 2);
  label = $derived(this.count % 2 ? 'odd' : 'even');
}

// A decorator of a rune field stays, on the accessor that the field becomes.
@Component({ selector: 'app-badge', template: `<i id="badge">{{ value }} doubled is {{ double }}</i>` })
export class Badge {
  @Input() value = $state(0);
  double = $derived(this.value * 2);
}

@Component({ selector: 'app-badge-host', imports: [Badge], template: `<app-badge [value]="n" />` })
export class BadgeHost {
  n = $state(3);
}
