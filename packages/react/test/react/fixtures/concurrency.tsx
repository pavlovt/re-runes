import type { ReactNode } from 'react';
import { getAbortSignal } from '../../../src/index';
import {
  fresh,
  useDerivedRune,
  useEffectRune,
  useModuleFunction,
  useModuleRune,
  useRuneScope,
  withRunes,
} from '../../../src/internal';
import { useRenderCount, useRenderLog, useSlowRender } from '../helpers';
import {
  type BranchMode,
  boxState,
  readBoxOrExtra,
  readBranch,
  readCount,
  readExtra,
  readExtraCounted,
} from '../sources/concurrency-store.rune';
import { count, extra } from './store';

function NewlyFirst$({
  readNew,
  log,
  during,
}: {
  readNew: boolean;
  log: string[];
  during?: () => void;
}) {
  const $$scope = useRuneScope();
  const value = useDerivedRune($$scope, () => (readNew ? extra.get() : count.get()), [readNew]).get();
  useSlowRender('First', value, log, during);
  return <span data-testid="first">{value}</span>;
}
export const NewlyFirst = withRunes(NewlyFirst$);

function NewlyFirstFn$({
  readNew,
  log,
  during,
}: {
  readNew: boolean;
  log: string[];
  during?: () => void;
}) {
  const $$scope = useRuneScope();
  const countFn = useModuleFunction($$scope, readCount);
  const extraFn = useModuleFunction($$scope, readExtra);
  const value = readNew ? (extraFn.get() as () => number)() : (countFn.get() as () => number)();
  useSlowRender('First', value, log, during);
  return <span data-testid="first">{value}</span>;
}
export const NewlyFirstFn = withRunes(NewlyFirstFn$);

function NewlySecond$({ log }: { log: string[] }) {
  const $$scope = useRuneScope();
  const extraFn = useModuleFunction($$scope, readExtra);
  const value = (extraFn.get() as () => number)();
  useRenderLog('Second', value, log);
  return <span data-testid="second">{value}</span>;
}
export const NewlySecond = withRunes(NewlySecond$);

function PlainSlot({ renderItem }: { renderItem: () => ReactNode }) {
  return <div data-testid="slot">{renderItem()}</div>;
}

function RenderPropFn$() {
  const $$scope = useRuneScope();
  const extraFn = useModuleFunction($$scope, readExtra);
  return <PlainSlot renderItem={() => <span>{(extraFn.get() as () => number)()}</span>} />;
}
export const RenderPropFn = withRunes(RenderPropFn$);

function useExtraReader$() {
  const $$scope = useRuneScope();
  const extraFn = useModuleFunction($$scope, readExtra);
  return () => (extraFn.get() as () => number)();
}
const useExtraReader = withRunes(useExtraReader$);

export function HookReturnedFn() {
  const getExtra = useExtraReader();
  return <span data-testid="hook-fn">{getExtra()}</span>;
}

function ConcurrentReader$({
  readExtra: useExtra,
  during,
}: {
  readExtra: boolean;
  during?: () => void;
}) {
  useRenderCount('ConcurrentReader');
  const $$scope = useRuneScope();
  const value = useDerivedRune($$scope, () => (useExtra ? extra.get() : count.get()), [useExtra]).get();
  if (during) during();
  return <span data-testid="reader">{value}</span>;
}
export const ConcurrentReader = withRunes(ConcurrentReader$);

function ConcurrentReaderFn$({
  readExtra: useExtra,
  during,
}: {
  readExtra: boolean;
  during?: () => void;
}) {
  useRenderCount('ConcurrentReader');
  const $$scope = useRuneScope();
  const countFn = useModuleFunction($$scope, readCount);
  const extraFn = useModuleFunction($$scope, readExtra);
  const value = useExtra ? (extraFn.get() as () => number)() : (countFn.get() as () => number)();
  if (during) during();
  return <span data-testid="reader">{value}</span>;
}
export const ConcurrentReaderFn = withRunes(ConcurrentReaderFn$);

export interface StagedHooks {
  onDerivedRun: () => void;
  onSignal: (signal: AbortSignal) => void;
  onEffectRun: () => void;
  onEffectCleanup: () => void;
}

function StagedInputs$({ n, tag, hooks }: { n: number; tag: string; hooks: StagedHooks }) {
  const $$scope = useRuneScope();
  const items = [n];
  const derived = useDerivedRune(
    $$scope,
    () => {
      hooks.onSignal(getAbortSignal());
      hooks.onDerivedRun();
      return items[0]! * 10;
    },
    [fresh(items), hooks],
  );
  useEffectRune(() => {
    void items[0];
    hooks.onEffectRun();
    return () => hooks.onEffectCleanup();
  }, [fresh(items), hooks]);
  return (
    <span data-testid="staged">
      {derived.get()} {tag}
    </span>
  );
}
export const StagedInputs = withRunes(StagedInputs$);

function BranchFn$({ mode }: { mode: BranchMode }) {
  useRenderCount('BranchFn');
  const $$scope = useRuneScope();
  const branch = useModuleFunction($$scope, readBranch);
  const value = (branch.get() as (m: BranchMode) => number)(mode);
  return <span data-testid="branch">{value}</span>;
}
export const BranchFn = withRunes(BranchFn$);

function DirectAndBranchFn$({ mode }: { mode: 'box' | 'extra' | 'const' }) {
  useRenderCount('DirectAndBranchFn');
  const $$scope = useRuneScope();
  const box = useModuleRune($$scope, boxState, ['n']);
  const branch = useModuleFunction($$scope, readBoxOrExtra);
  const value = (branch.get() as (m: 'box' | 'extra' | 'const') => number)(mode);
  return (
    <span data-testid="direct-branch">
      {(box.get() as { n: number }).n}:{value}
    </span>
  );
}
export const DirectAndBranchFn = withRunes(DirectAndBranchFn$);

function CompilerSkippedFn$({ tick }: { tick: number }) {
  useRenderCount('CompilerSkippedFn');
  const $$scope = useRuneScope();
  const extraFn = useModuleFunction($$scope, readExtraCounted);
  const value = (extraFn.get() as () => number)();
  return (
    <span data-testid="skipped">
      {tick}:{value}
    </span>
  );
}
export const CompilerSkippedFn = withRunes(CompilerSkippedFn$);
