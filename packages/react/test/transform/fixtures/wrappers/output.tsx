import { useStateRune, useRuneScope, withRunes as $$withRunes } from "@re-runes/react/internal";
import * as React from 'react';
import { forwardRef, memo } from 'react';
import { withTitle } from './with-title';
const usePlain$ = Plain$;
const Plain = $$withRunes(function Plain() {
  return usePlain$();
});
export const registry = [Plain];
function Plain$() {
  const $$scope = useRuneScope();
  const on = useStateRune($$scope, false);
  return <button onClick={() => on.set(!on.get())}>{String(on.get())}</button>;
}
Plain.displayName = 'PlainToggle';
function Arrow$() {
  const $$scope = useRuneScope();
  const n = useStateRune($$scope, 1);
  return <p>{n.get()}</p>;
}
const useArrow$ = Arrow$;
export const Arrow = $$withRunes(function Arrow() {
  return useArrow$();
});
function Generic$<T>(props: {
  value: T;
}) {
  const $$scope = useRuneScope();
  const v = useStateRune($$scope, props.value);
  return <p>{String(v.get())}</p>;
}
const useGeneric$ = Generic$;
export const Generic = $$withRunes(function Generic<T>(props: {
  value: T;
}) {
  return useGeneric$<T>(props);
});
function Memo$() {
  const $$scope = useRuneScope();
  const n = useStateRune($$scope, 2);
  return <p>{n.get()}</p>;
}
const useMemo$ = Memo$;
export const Memo = memo($$withRunes(function Memo() {
  return useMemo$();
}));
function Both$(props, ref) {
  const $$scope = useRuneScope();
  const text = useStateRune($$scope, props.label);
  return <input ref={ref} value={text.get()} readOnly />;
}
const useBoth$ = Both$;
export const Both = React.memo(forwardRef<HTMLInputElement, {
  label: string;
}>($$withRunes(function Both(props, ref) {
  return useBoth$(props, ref);
})));
function Titled$() {
  const $$scope = useRuneScope();
  const title = useStateRune($$scope, 'x');
  return <h1>{title.get()}</h1>;
}
const useTitled$ = Titled$;
export const Titled = withTitle($$withRunes(function Titled() {
  return useTitled$();
}));
export const version = 1;
function Case$() {
  const $$scope = useRuneScope();
  const n = useStateRune($$scope, 3);
  return <p>{n.get()}</p>;
}
const useCase$ = Case$;
const Case = memo($$withRunes(function Case() {
  return useCase$();
}));
export default Case;
