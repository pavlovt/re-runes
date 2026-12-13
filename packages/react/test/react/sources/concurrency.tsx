import type { ReactNode } from 'react';
import { $derived, $effect, getAbortSignal } from '@re-runes/react';
import { useRenderCount, useRenderLog, useSlowRender } from '../helpers';
import { readCount, readExtra } from './concurrency-store.rune';

export function NewlyFirst({
  readNew,
  log,
  during,
}: {
  readNew: boolean;
  log: string[];
  during?: () => void;
}) {
  const value = $derived(readNew ? readExtra() : readCount());
  useSlowRender('First', value, log, during);
  return <span data-testid="first">{value}</span>;
}

export function NewlyFirstFn({
  readNew,
  log,
  during,
}: {
  readNew: boolean;
  log: string[];
  during?: () => void;
}) {
  const value = readNew ? readExtra() : readCount();
  useSlowRender('First', value, log, during);
  return <span data-testid="first">{value}</span>;
}

export function NewlySecond({ log }: { log: string[] }) {
  const value = readExtra();
  useRenderLog('Second', value, log);
  return <span data-testid="second">{value}</span>;
}

function PlainSlot({ renderItem }: { renderItem: () => ReactNode }) {
  return <div data-testid="slot">{renderItem()}</div>;
}

export function RenderPropFn() {
  return <PlainSlot renderItem={() => <span>{readExtra()}</span>} />;
}

function useExtraReader() {
  return () => readExtra();
}

export function HookReturnedFn() {
  const getExtra = useExtraReader();
  return <span data-testid="hook-fn">{getExtra()}</span>;
}

export function ConcurrentReader({
  readExtra: useExtra,
  during,
}: {
  readExtra: boolean;
  during?: () => void;
}) {
  useRenderCount('ConcurrentReader');
  const value = $derived(useExtra ? readExtra() : readCount());
  if (during) during();
  return <span data-testid="reader">{value}</span>;
}

export function ConcurrentReaderFn({
  readExtra: useExtra,
  during,
}: {
  readExtra: boolean;
  during?: () => void;
}) {
  useRenderCount('ConcurrentReader');
  const value = useExtra ? readExtra() : readCount();
  if (during) during();
  return <span data-testid="reader">{value}</span>;
}

export interface StagedHooks {
  onDerivedRun: () => void;
  onSignal: (signal: AbortSignal) => void;
  onEffectRun: () => void;
  onEffectCleanup: () => void;
}

export function StagedInputs({ n, tag, hooks }: { n: number; tag: string; hooks: StagedHooks }) {
  const items = [n];
  const derived = $derived.by(() => {
    hooks.onSignal(getAbortSignal());
    hooks.onDerivedRun();
    return items[0]! * 10;
  });
  $effect(() => {
    void items[0];
    hooks.onEffectRun();
    return () => hooks.onEffectCleanup();
  });
  return (
    <span data-testid="staged">
      {derived} {tag}
    </span>
  );
}
