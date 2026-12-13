import { $derived, $effect, $state } from '@re-runes/react';

export class Product {
  price = $state(10);
  label = $derived(`price ${this.price}`);
  #shown = $derived(this.price);

  get shown() {
    return this.#shown;
  }
  guess(value: number) {
    this.#shown = value;
  }
}

export const product = new Product();

let base = $state(1);
let doubled = $derived(base * 2);
export const raise = () => base++;
export const override = (value: number) => (doubled = value);

export function ModuleDerived() {
  return <button onClick={() => doubled++}>module {doubled}</button>;
}

export function Likes({ saved }: { saved: number }) {
  let extra = $state(0);
  let likes = $derived(saved + extra);
  const next = $derived(likes + 1);

  return (
    <div>
      <button onClick={() => (likes = 100)}>
        likes {likes} next {next}
      </button>
      <button onClick={() => likes++}>more</button>
      <button onClick={() => extra++}>extra</button>
    </div>
  );
}

export function Choice({ options, log }: { options: string[]; log: (line: string) => void }) {
  let chosen = $derived.by(() => options[0]!);

  $effect(() => {
    log(chosen);
  });

  return <button onClick={() => (chosen = options.at(-1)!)}>chosen {chosen}</button>;
}

export function Instance() {
  return (
    <button onClick={() => (product.label = 'sale')}>
      {product.label} / {product.shown}
    </button>
  );
}

function Picked({ initial, candidate }: { initial: { name: string }; candidate: { name: string } }) {
  let picked = $derived(initial);
  return (
    <div>
      <span data-testid="picked">{picked.name}</span>
      <button onClick={() => (picked = candidate)}>pick</button>
      <button onClick={() => (picked.name = 'edited')}>edit</button>
    </div>
  );
}

export function PickedParent() {
  const initial = $state({ name: 'first' });
  const candidate = $state({ name: 'second' });
  return (
    <div>
      <Picked initial={initial} candidate={candidate} />
      <button onClick={() => (candidate.name = 'updated')}>external</button>
    </div>
  );
}
