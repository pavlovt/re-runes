import { useStateRune, useRuneScope, withRunes as $$withRunes } from "re-runes/internal";
import * as React from 'react';
import { forwardRef, memo } from 'react';
import { withTitle } from './with-title';
const Plain = $$withRunes(Plain$);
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
export const Arrow = $$withRunes(Arrow$);
function Generic$<T>(props: {
  value: T;
}) {
  const $$scope = useRuneScope();
  const v = useStateRune($$scope, props.value);
  return <p>{String(v.get())}</p>;
}
export const Generic = $$withRunes(Generic$);
function Memo$() {
  const $$scope = useRuneScope();
  const n = useStateRune($$scope, 2);
  return <p>{n.get()}</p>;
}
export const Memo = memo($$withRunes(Memo$));
function Both$(props, ref) {
  const $$scope = useRuneScope();
  const text = useStateRune($$scope, props.label);
  return <input ref={ref} value={text.get()} readOnly />;
}
export const Both = React.memo(forwardRef<HTMLInputElement, {
  label: string;
}>($$withRunes(Both$)));
function Titled$() {
  const $$scope = useRuneScope();
  const title = useStateRune($$scope, 'x');
  return <h1>{title.get()}</h1>;
}
export const Titled = withTitle($$withRunes(Titled$));
export const version = 1;
function Case$() {
  const $$scope = useRuneScope();
  const n = useStateRune($$scope, 3);
  return <p>{n.get()}</p>;
}
const Case = memo($$withRunes(Case$));
export default Case;
