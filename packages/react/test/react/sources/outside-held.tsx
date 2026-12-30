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
