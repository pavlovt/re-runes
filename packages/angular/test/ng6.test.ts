// Audit M49 (NG-6): the effects of `$effect.root` followed the signals that their cleanups read.
import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { effect, effectRoot } from '../src/internal.ts';

const wait = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

describe('an effect in $effect.root (NG-6)', () => {
  it('does not run again for a signal that only its cleanup reads', async () => {
    const dep = signal(0);
    const other = signal(0);
    let runs = 0;
    const stop = effectRoot(() => {
      effect(() => {
        runs++;
        dep();
        return () => {
          other();
        };
      });
    });
    await wait();
    dep.set(1);
    await wait();
    expect(runs).toBe(2);
    other.set(1);
    await wait();
    expect(runs).toBe(2);
    dep.set(2);
    await wait();
    expect(runs).toBe(3);
    stop();
  });
});
