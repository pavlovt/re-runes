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

describe('stop() of $effect.root does what core does (O2, NG-6c to NG-6e)', () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve));

  it('stops the effects first, then runs the cleanup of the root, and both once', async () => {
    const log: string[] = [];
    const stop = effectRoot(() => {
      effect(() => () => log.push('effect'));
      return () => log.push('root');
    });
    await tick();
    stop();
    stop();
    expect(log).toEqual(['effect', 'root']);
  });

  it('stops everything when a cleanup throws, and throws the first error', async () => {
    const source = signal(0);
    const log: string[] = [];
    const stop = effectRoot(() => {
      effect(() => () => {
        throw new Error('first');
      });
      effect(() => {
        source();
        log.push('run');
        return () => log.push('second');
      });
      return () => {
        log.push('root');
        throw new Error('last');
      };
    });
    await tick();
    expect(stop).toThrow('first');
    expect(log).toEqual(['run', 'second', 'root']);
    source.set(1);
    await tick();
    expect(log).toHaveLength(3);
  });

  it('stops the effects that were made when its function throws', async () => {
    const source = signal(0);
    let runs = 0;
    expect(() =>
      effectRoot(() => {
        effect(() => {
          source();
          runs++;
        });
        throw new Error('setup');
      }),
    ).toThrow('setup');
    await tick();
    source.set(1);
    await tick();
    expect(runs).toBe(0);
  });
});

// The low findings that the review of O2 and NG-6 left open, closed in M66.
describe('stop() of $effect.root, called by one of its effects', () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve));

  it('does not run an effect again when its own cleanup stopped the root', async () => {
    const source = signal(0);
    const cleaned: number[] = [];
    let runs = 0;
    const stop: () => void = effectRoot(() => {
      effect(() => {
        source();
        const run = ++runs;
        return () => {
          cleaned.push(run);
          stop();
        };
      });
    });
    await tick();
    source.set(1);
    await tick();
    expect(runs).toBe(1);
    expect(cleaned).toEqual([1]);
  });

  it('runs the cleanup of the run that stopped the root', async () => {
    const source = signal(0);
    const cleaned: number[] = [];
    let runs = 0;
    const stop: () => void = effectRoot(() => {
      effect(() => {
        const run = ++runs;
        if (source() === 1) stop();
        return () => cleaned.push(run);
      });
    });
    await tick();
    source.set(1);
    await tick();
    expect(cleaned).toEqual([1, 2]);
    source.set(2);
    await tick();
    expect(runs).toBe(2);
  });
});
