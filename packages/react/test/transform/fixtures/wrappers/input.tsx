import * as React from 'react';
import { forwardRef, memo } from 'react';
import { $state } from '@re-runes/react';
import { withTitle } from './with-title';

export const registry = [Plain];

function Plain() {
  let on = $state(false);
  return <button onClick={() => (on = !on)}>{String(on)}</button>;
}
Plain.displayName = 'PlainToggle';

export const Arrow: React.FC = () => {
  const n = $state(1);
  return <p>{n}</p>;
};

export const Generic = <T,>(props: { value: T }) => {
  const v = $state(props.value);
  return <p>{String(v)}</p>;
};

export const Memo = memo(() => {
  const n = $state(2);
  return <p>{n}</p>;
});

export const Both = React.memo(
  forwardRef<HTMLInputElement, { label: string }>(function Field(props, ref) {
    const text = $state(props.label);
    return <input ref={ref} value={text} readOnly />;
  }),
);

export const Titled = withTitle(() => {
  const title = $state('x');
  return <h1>{title}</h1>;
}),
  version = 1;

export default memo(() => {
  const n = $state(3);
  return <p>{n}</p>;
});
