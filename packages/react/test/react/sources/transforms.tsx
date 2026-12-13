import { forwardRef, type ReactNode } from 'react';
import { $state } from '@re-runes/react';
import { appState, uiState } from './transforms-store.rune';

// Bug 4: forwardRef arity, default param evaluation, generics
export const ForwardField = forwardRef<HTMLInputElement, { label: string }>(({ label }, ref) => {
  const n = $state(1);
  return <input ref={ref} data-testid="forward" defaultValue={`${label}:${n}`} />;
});

export const defaultCalls = { count: 0 };
function nextDefault() {
  defaultCalls.count++;
  return 'def';
}

export function useDefaulted(value: string = nextDefault()) {
  const n = $state(1);
  return `${value}:${n}`;
}

export function DefaultedProp() {
  const text = useDefaulted();
  return <span data-testid="defaulted">{text}</span>;
}

export function GenericBox<T extends { text: string }>({ item }: { item: T }) {
  const n = $state(0);
  return (
    <span data-testid="generic">
      {item.text}:{n}
    </span>
  );
}

// Bug 5: on* render prop returning JSX
function List({ onRenderItem, onClick }: { onRenderItem: () => ReactNode; onClick: () => void }) {
  return (
    <div>
      {onRenderItem()}
      <button onClick={onClick}>click</button>
    </div>
  );
}

export const renderPropRenders = { count: 0 };

export function RenderPropView() {
  renderPropRenders.count++;
  return (
    <List
      onRenderItem={() => <span data-testid="rp-title">{appState.title}</span>}
      onClick={() => {
        appState.clicks++;
      }}
    />
  );
}

// Bug 6: <ui.Button />
const TagA = ({ children }: { children?: ReactNode }) => <em data-testid="local-tag">A:{children}</em>;
const TagB = ({ children }: { children?: ReactNode }) => <strong data-testid="local-tag">B:{children}</strong>;

export function MemberTagView() {
  const local = $state({ Tag: TagA });
  return (
    <div>
      <uiState.Button label="ok" />
      <local.Tag>x</local.Tag>
      <button onClick={() => (local.Tag = local.Tag === TagA ? TagB : TagA)}>swap-local</button>
    </div>
  );
}

// Bug 11: Computed accessor pairs
function useComputedAccessors(k: string, k1: string, k2: string) {
  let count = $state(0);
  const same: Record<string, number> = {
    get [k]() {
      return count;
    },
    set [k](v: number) {
      count = v;
    },
  };
  const distinct: Record<string, number> = {
    get [k1]() {
      return count;
    },
    set [k2](v: number) {
      count = v;
    },
  };
  return {
    sameVal: same[k],
    distinctVal: distinct[k1],
    incSame: () => {
      same[k] = same[k]! + 1;
    },
    incDistinct: () => {
      distinct[k2] = distinct[k1]! + 10;
    },
  };
}

export function ComputedAccessors({ k, k1, k2 }: { k: string; k1: string; k2: string }) {
  const acc = useComputedAccessors(k, k1, k2);
  return (
    <div>
      <span data-testid="acc-same">{acc.sameVal}</span>
      <span data-testid="acc-distinct">{acc.distinctVal}</span>
      <button onClick={acc.incSame}>inc-same</button>
      <button onClick={acc.incDistinct}>inc-distinct</button>
    </div>
  );
}

// Bug 12: BigInt n++
export function BigIntCounter() {
  let count = $state(BigInt(0));
  return (
    <button data-testid="bigint" onClick={() => { count++; }}>
      {String(count)}
    </button>
  );
}
