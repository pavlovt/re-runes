// A value that `createSubscriber` follows, in the fields of a class. The same in packages/react/test/react.
import { $derived, $state } from '@re-runes/angular';
import { createSubscriber } from '@re-runes/angular/reactivity';

export function own() {
  let n = 0;
  let update: (() => void) | undefined;
  const log = { starts: 0, stops: 0 };
  const subscribe = createSubscriber((changed) => {
    log.starts++;
    update = changed;
    return () => {
      log.stops++;
      update = undefined;
    };
  });
  const value = {
    get n() {
      subscribe();
      return n;
    },
  };
  return {
    value,
    log,
    write(next: number) {
      n = next;
      update?.();
    },
  };
}

export class Holder {
  readonly from = own();
  work = $state.raw(this.from.value);
  deep = $state(this.from.value);
  n = $derived(this.work.n);
  get got() {
    return this.work.n;
  }
  called() {
    return this.work.n;
  }
  get all() {
    return [this.work.n, this.deep.n, this.n, this.got, this.called()].join();
  }
}

export const store = new Holder();
