import { proxy } from '@re-runes/core';
import { count, extra } from '../fixtures/store';

export function readCount(): number {
  return count.get();
}

export function readExtra(): number {
  return extra.get();
}

export type BranchMode = 'count' | 'extra' | 'const';

export function readBranch(mode: BranchMode): number {
  if (mode === 'count') return count.get();
  if (mode === 'extra') return extra.get();
  return 99;
}

export const boxState = proxy({ n: 0 });

export function readBoxOrExtra(mode: 'box' | 'extra' | 'const'): number {
  if (mode === 'box') return boxState.n;
  if (mode === 'extra') return extra.get();
  return 99;
}

export let skippedCallReads = 0;

export function resetConcurrencyStore(): void {
  skippedCallReads = 0;
  boxState.n = 0;
}

export function readExtraCounted(): number {
  skippedCallReads++;
  return extra.get();
}
