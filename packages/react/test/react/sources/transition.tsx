import { useLayoutEffect } from 'react';
import { $effect } from '@re-runes/react';
import { shared } from './transition-store.rune';

export function Reader({ id }: { id: string }) {
  return <i data-id={id}>{shared.n}</i>;
}

export function OtherReader() {
  return <u>{shared.other}</u>;
}

/** Copies `n` into `other` in an effect. */
export function Copier() {
  $effect(() => {
    shared.other = shared.n;
  });
  return null;
}

export function Input({ onRender }: { onRender?: () => void }) {
  useLayoutEffect(() => onRender?.());
  return <input value={shared.n} onChange={(event) => (shared.n = Number(event.target.value))} />;
}
