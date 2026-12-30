// The four low findings that the review of O2 and NG-6 left open (the plan of the audit of 0.13.0,
// section 9), closed in M66: `stop()` of `$effect.root` does what core does.
import { computed, nextTick, ref } from 'vue';
import { describe, expect, it } from 'vitest';
import { effect, effectRoot } from '../src/internal.ts';

const tick = async () => {
  await nextTick();
  await nextTick();
};

describe('stop() of $effect.root does what core does', () => {
  it('stops everything when a cleanup throws, and throws the first error', async () => {
    const source = ref(0);
    const log: string[] = [];
    const stop = effectRoot(() => {
      effect(() => () => {
        throw new Error('first');
      });
      effect(() => {
        void source.value;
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
    source.value = 1;
    await tick();
    expect(log).toHaveLength(3);
    expect(stop).not.toThrow();
  });

  it('does not run an effect again when its own cleanup stopped the root', async () => {
    const source = ref(0);
    const cleaned: number[] = [];
    let runs = 0;
    const stop: () => void = effectRoot(() => {
      effect(() => {
        void source.value;
        const run = ++runs;
        return () => {
          cleaned.push(run);
          stop();
        };
      });
    });
    await tick();
    source.value = 1;
    await tick();
    expect(runs).toBe(1);
    expect(cleaned).toEqual([1]);
  });

  it('runs the cleanup of the run that stopped the root', async () => {
    const source = ref(0);
    const cleaned: number[] = [];
    let runs = 0;
    const stop: () => void = effectRoot(() => {
      effect(() => {
        const run = ++runs;
        if (source.value === 1) stop();
        return () => cleaned.push(run);
      });
    });
    await tick();
    source.value = 1;
    await tick();
    expect(cleaned).toEqual([1, 2]);
    source.value = 2;
    await tick();
    expect(runs).toBe(2);
  });

  it('runs the cleanup of the root untracked, so that a computed that stops it does not follow it', () => {
    const other = ref(0);
    let cleaned = 0;
    const stop = effectRoot(() => () => {
      void other.value;
      cleaned++;
    });
    let runs = 0;
    const c = computed(() => {
      runs++;
      stop();
      return runs;
    });
    void c.value;
    other.value = 1;
    void c.value;
    expect(cleaned).toBe(1);
    expect(runs).toBe(1);
  });
});
