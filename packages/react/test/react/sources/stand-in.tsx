import { useLayoutEffect } from 'react';
import { box, fnHolder, frozenHolder, holder, strictBox } from './stand-in-store.rune';

export function HolderView({ tick }: { tick: number }) {
  return (
    <button data-testid="holder" onClick={holder.inc}>
      {tick}:{holder.doubled}
    </button>
  );
}

export function FnHolderView({ tick }: { tick: number }) {
  return (
    <span data-testid="fn-holder">
      {tick}:{fnHolder.getState()}
    </span>
  );
}

export function BoxView() {
  return (
    <div>
      <span data-testid="box-count">{box.count}</span>
      <span data-testid="box-extra">{box.extra ?? 'gone'}</span>
      <span data-testid="box-dyn">{box.dyn ?? 'none'}</span>
      <span data-testid="box-self">{String(box.isSelf())}</span>
      <button onClick={() => box.dropExtra()}>drop</button>
      <button onClick={() => box.addDyn()}>add</button>
    </div>
  );
}

export function StrictBoxView({
  other,
  onRenderFn,
  onCommitFn,
}: {
  other: number;
  onRenderFn: (fn: () => void) => void;
  onCommitFn: (fn: () => void) => void;
}) {
  const bump = strictBox.bump;
  onRenderFn(bump);
  useLayoutEffect(() => {
    onCommitFn(bump);
  });
  return (
    <button data-testid="strict-btn" onClick={bump}>
      {other}:{strictBox.tick}:{strictBox.value}
    </button>
  );
}

export function FrozenView() {
  return (
    <div>
      <span data-testid="frozen-n">{frozenHolder.nested.n}</span>
      <span data-testid="frozen-self">{String(frozenHolder.isSelf())}</span>
      <button onClick={frozenHolder.inc}>inc-frozen</button>
    </div>
  );
}
