import { memo, use } from 'react';
import { $derived, $state, useFactory } from '@re-runes/react';
import {
  Deeper,
  Derived,
  Field,
  Getter,
  getterStore,
  HoldsCount,
  Method,
  Outer,
  type Own,
  Page,
  PageWithEffect,
  store,
  Two,
  WithEffect,
} from './outside-held.rune';
import { useRenderCount } from '../helpers';

type Props = { from: Own };

export function ReadsField({ from }: Props) {
  useRenderCount('field');
  const x = useFactory(() => new Field(from));
  return <p data-testid="n">{x.work.n}</p>;
}
export function ReadsDerived({ from }: Props) {
  const x = useFactory(() => new Derived(from));
  return <p data-testid="n">{x.n}</p>;
}
export function ReadsGetter({ from }: Props) {
  const x = useFactory(() => new Getter(from));
  return <p data-testid="n">{x.n}</p>;
}
export function ReadsMethod({ from }: Props) {
  const x = useFactory(() => new Method(from));
  return <p data-testid="n">{x.n()}</p>;
}
export function ReadsWithEffect({ from }: Props) {
  const x = useFactory(() => new WithEffect(from));
  return <p data-testid="n">{x.work.n}</p>;
}
export function ReadsNested({ from }: Props) {
  const x = useFactory(() => new Outer(from));
  return <p data-testid="n">{x.inner.work.n}</p>;
}
export function ReadsDeeper({ from }: Props) {
  const x = useFactory(() => new Deeper(from));
  return <p data-testid="n">{x.api.work.n}</p>;
}
export function ReadsInDerived({ from }: Props) {
  const x = useFactory(() => new Field(from));
  const n = $derived(x.work.n);
  return <p data-testid="n">{n}</p>;
}

const Child = memo(function Child({ of }: { of: Field }) {
  return <p data-testid="n">{of.work.n}</p>;
});
export function ReadsInChild({ from }: Props) {
  const x = useFactory(() => new Field(from));
  return <Child of={x} />;
}

export function ReadsAndSuspends({ from, promise }: Props & { promise: Promise<void> }) {
  const x = useFactory(() => new Field(from));
  const n = x.work.n;
  use(promise);
  return <p data-testid="n">{n}</p>;
}

export function ReadsModule() {
  return <p data-testid="n">{store.work.n}</p>;
}
export function ReadsModuleGetter() {
  return <p data-testid="n">{getterStore.n}</p>;
}

export function ReadsOther({ from }: Props) {
  const x = useFactory(() => new Field(from));
  return <p data-testid="n">{x.other}</p>;
}

export function ReadsLater({ from }: Props) {
  const x = useFactory(() => new Field(from));
  let open = $state(false);
  return (
    <button data-testid="n" onClick={() => (open = true)}>
      {open ? x.work.n : 'closed'}
    </button>
  );
}

export function ReadsOneOfTwo({ a, b }: { a: Own; b: Own }) {
  const x = useFactory(() => new Two(a, b));
  return <p data-testid="n">{x.a.n}</p>;
}

export function Replaces({ a, b }: { a: Own; b: Own }) {
  const x = useFactory(() => new Field(a));
  return (
    <button data-testid="n" onClick={() => x.replace(b)}>
      {x.work.n}
    </button>
  );
}

export function WritesOther({ from }: Props) {
  const x = useFactory(() => new Field(from));
  return (
    <button data-testid="n" onClick={() => x.add()}>
      {`${x.work.n} ${x.other}`}
    </button>
  );
}

export function ReadsCount() {
  const x = useFactory(() => new HoldsCount());
  return (
    <button data-testid="n" onClick={() => x.count.add()}>
      {x.count.n}
    </button>
  );
}

// The readers below are inside what a callback that captures the instance is in: React Compiler keeps such
// a block for as long as the instance it is given is the same.

export function ListsDerived({ from }: Props) {
  const x = useFactory(() => new Page(from));
  return (
    <ul data-testid="n">
      {x.columns.map((column) => (
        <li key={column.name} onClick={() => x.add()}>
          {column.n}
        </li>
      ))}
    </ul>
  );
}
export function ListsField({ from }: Props) {
  const x = useFactory(() => new Page(from));
  return (
    <ul data-testid="n">
      {['a', 'b'].map((name) => (
        <li key={name} onClick={() => x.add()}>
          {x.work.n}
        </li>
      ))}
    </ul>
  );
}
export function ListsCall({ from }: Props) {
  const x = useFactory(() => new Page(from));
  return (
    <ul data-testid="n">
      {['a', 'b'].map((name) => (
        <li key={name} onClick={() => x.add()}>
          {x.count()}
        </li>
      ))}
    </ul>
  );
}
export function ListsSteps({ from }: Props) {
  const x = useFactory(() => new Page(from));
  return (
    <ul data-testid="n">
      {x.steps.map((column) => (
        <li key={column.name} onClick={() => x.add()}>
          {column.n}
        </li>
      ))}
    </ul>
  );
}
export function ListsStep({ from }: Props) {
  const x = useFactory(() => new Page(from));
  return (
    <ul data-testid="n">
      {['a', 'b'].map((name) => (
        <li key={name} onClick={() => x.add()}>
          {x.step}
        </li>
      ))}
    </ul>
  );
}
export function ListsStepCall({ from }: Props) {
  const x = useFactory(() => new Page(from));
  return (
    <ul data-testid="n">
      {['a', 'b'].map((name) => (
        <li key={name} onClick={() => x.add()}>
          {x.stepCount()}
        </li>
      ))}
    </ul>
  );
}

/** As the app had it: the value is read above the list too, so the component hears of it either way. */
export function ListsAfterReading({ from }: Props) {
  const x = useFactory(() => new Page(from));
  if (x.work.n < 0) return null;
  return (
    <ul data-testid="n">
      {x.columns.map((column) => (
        <li key={column.name} onClick={() => x.add()}>
          {column.n}
        </li>
      ))}
    </ul>
  );
}
export function ListsWithEffect({ from }: Props) {
  const x = useFactory(() => new PageWithEffect(from));
  if (x.work.n < 0) return null;
  return (
    <ul data-testid="n">
      {x.columns.map((column) => (
        <li key={column.name} onClick={() => x.add()}>
          {column.n}
        </li>
      ))}
    </ul>
  );
}
