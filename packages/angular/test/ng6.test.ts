// Audit M49 (NG-6): the effects of `$effect.root` followed the signals that their cleanups read.
import { ApplicationRef, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { effect, effectPre, effectRoot, getAbortSignal } from '../src/internal.ts';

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

describe('stop() of $effect.root (NG-6)', () => {
  it('runs the cleanups untracked, so that a computed that calls it does not follow them', () => {
    const other = signal(0);
    const seen = { cleaned: 0 };
    const stop = effectRoot(() => {
      effect(() => () => {
        other();
      });
      return () => {
        other();
        seen.cleaned++;
      };
    });
    let runs = 0;
    const c = computed(() => {
      runs++;
      stop();
    });
    c();
    other.set(1);
    c();
    expect(seen.cleaned).toBe(1);
    expect(runs).toBe(1);
  });
});

describe('the abort signal of an effect (NG-6)', () => {
  it('is aborted when the cleanup of $effect and $effect.pre runs', () => {
    const s = signal(0);
    const seen: Record<string, boolean> = {};
    TestBed.runInInjectionContext(() => {
      for (const [name, fx] of [['effect', effect], ['pre', effectPre]] as const) {
        fx(() => {
          s();
          const signal = getAbortSignal();
          return () => {
            seen[name] = signal.aborted;
          };
        });
      }
    });
    TestBed.inject(ApplicationRef).tick();
    s.set(1);
    TestBed.inject(ApplicationRef).tick();
    expect(seen).toEqual({ effect: true, pre: true });
  });
});
