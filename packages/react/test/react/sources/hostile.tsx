// The readers of the hostile matrix: one component per way of following state.
// Each renders `<p data-reader={kind}>` with what it shows for `shared.n`.
import { use } from 'react';
import { $derived, $effect } from '@re-runes/react';
import { useMaybeSlow, useRenderCount } from '../helpers';
import { shared, theme, view } from './hostile-store.rune';

export type Slow = { log: string[]; during?: () => void };
type Props = { id: string; slow?: Slow };

/** What the effect readers last saw, by id. */
export const effects: Record<string, number> = {};

export function ModuleReader({ id, slow }: Props) {
  useRenderCount(id);
  useMaybeSlow(id, shared.n, slow);
  return <p data-reader="module">{shared.n}</p>;
}

export function DerivedReader({ id, slow }: Props) {
  useRenderCount(id);
  useMaybeSlow(id, view.doubled, slow);
  return <p data-reader="derived">{view.doubled}</p>;
}

export function LocalDerivedReader({ id, slow }: Props) {
  useRenderCount(id);
  const plus = $derived(shared.n + 100);
  useMaybeSlow(id, plus, slow);
  return <p data-reader="localDerived">{plus}</p>;
}

export function EffectReader({ id, slow }: Props) {
  useRenderCount(id);
  $effect(() => {
    effects[id] = shared.n;
  });
  useMaybeSlow(id, shared.n, slow);
  return <p data-reader="effect">{shared.n}</p>;
}

/** Reads state, then suspends if given a promise. */
export function Suspend({ promise }: { promise?: Promise<void> }) {
  const n = shared.n;
  if (promise) use(promise);
  return <p data-testid="suspend">{n}</p>;
}

/** Reads state, then throws when told to. */
export function Thrower({ fail }: { fail: boolean }) {
  const n = shared.n;
  if (fail) throw new Error('boom');
  return <p data-testid="thrower">{n}</p>;
}

export function ThemeText() {
  return <p>{theme.current}</p>;
}
