// The readers of the hostile matrix: one component per way of following state.
// Each renders `<p data-reader={kind}>` with what it shows for `shared.n`.
import { use } from 'react';
import { $derived, $effect, useFactory, useKeepPrevious } from '@re-runes/react';
import { useMaybeSlow, useRenderCount } from '../helpers';
import { brief, byKey, createNumberOf, Held, held, holders, members, membersOf, numberOf, shared, theme, view } from './hostile-store.rune';

export type Slow = { log: string[]; during?: () => void };
type Props = { id: string; slow?: Slow };

/** State that is read by a key that the component is given. */
export function ComputedKeyReader({ id, slow, of = 'n' }: Props & { of?: string }) {
  useRenderCount(id);
  const n = (shared as Record<string, number>)[of] ?? 0;
  useMaybeSlow(id, n, slow);
  return <p data-reader="computedKey">{n}</p>;
}

export function MapKeyReader({ id, slow, of = 'n' }: Props & { of?: string }) {
  useRenderCount(id);
  useMaybeSlow(id, byKey.get(of) ?? 0, slow);
  return <p data-reader="mapKey">{byKey.get(of) ?? 0}</p>;
}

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

/** An object with getters in a field of an instance of a module. */
export function HeldFieldReader({ id, slow }: Props) {
  useRenderCount(id);
  useMaybeSlow(id, held.open.n, slow);
  return <p data-reader="heldField">{held.open.n}</p>;
}

/** The same in private fields, through a getter and a `$derived` field, of an instance of the component. */
export function HeldFactoryReader({ id, slow }: Props) {
  useRenderCount(id);
  const own = useFactory(() => new Held());
  useMaybeSlow(id, own.hidden, slow);
  return <p data-reader="heldFactory">{`${own.hidden} ${own.tripled}`}</p>;
}

/**
 * A `$derived` field of the same in a list whose callbacks capture the instance: React Compiler keeps such a list
 * for as long as the view of the instance that it was given is the same.
 */
export function HeldListReader({ id, slow }: Props) {
  useRenderCount(id);
  const own = useFactory(() => new Held());
  useMaybeSlow(id, own.hidden, slow);
  return (
    <p data-reader="heldList">
      {['tripled'].map((key) => (
        <span key={key} onClick={() => void own.open}>
          {own.tripled}
        </span>
      ))}
    </p>
  );
}

/** A member of a family, asked for by a prop. */
export function MemberReader({ id, slow, of = 'n' }: Props & { of?: string }) {
  useRenderCount(id);
  const member = members.of(of);
  useMaybeSlow(id, member.current, slow);
  return <p data-reader="member">{member.current}</p>;
}

/** The same, of a family that an object of the module holds. */
export function MemberInObjectReader({ id, slow, of = 'n' }: Props & { of?: string }) {
  useRenderCount(id);
  const member = holders.page.user.of(of);
  useMaybeSlow(id, member.current, slow);
  return <p data-reader="memberInObject">{member.current}</p>;
}

/** The same, of a family that a function of the module gives. */
export function MemberFromCallReader({ id, slow, of = 'n' }: Props & { of?: string }) {
  useRenderCount(id);
  const member = membersOf().of(of);
  useMaybeSlow(id, member.current, slow);
  return <p data-reader="memberFromCall">{member.current}</p>;
}

/** The same, of a family that keeps none that nothing reads. */
export function MemberBriefReader({ id, slow, of = 'n' }: Props & { of?: string }) {
  useRenderCount(id);
  const member = brief.of(of);
  useMaybeSlow(id, member.current, slow);
  return <p data-reader="memberBrief">{member.current}</p>;
}

/** The same, through the hook that keeps what the key before showed. */
export function MemberKeptReader({ id, slow, of = 'n' }: Props & { of?: string }) {
  useRenderCount(id);
  const member = useKeepPrevious(members.of(of));
  useMaybeSlow(id, member.current, slow);
  return <p data-reader="memberKept">{member.current}</p>;
}

/** An instance that is made anew when a prop changes. */
export function FactoryOfReader({ id, slow, of = 'n' }: Props & { of?: string }) {
  useRenderCount(id);
  const own = useFactory(() => createNumberOf(of), [of]);
  useMaybeSlow(id, own.now, slow);
  return <p data-reader="factoryOf">{own.now}</p>;
}

/** A function of the module, called with a prop. */
export function CallReader({ id, slow, of = 'n' }: Props & { of?: string }) {
  useRenderCount(id);
  const n = numberOf(of);
  useMaybeSlow(id, n, slow);
  return <p data-reader="call">{n}</p>;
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
