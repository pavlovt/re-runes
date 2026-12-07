// Which effects stop together, without React.
import { describe, expect, test } from 'vitest';
import { signal } from '../src/core/graph';
import { deferred, effect, effectRoot } from '../src/core/owner';

describe('$effect.root', () => {
  test('runs its effects at once and stops them when disposed', () => {
    const count = signal(0);
    const log: string[] = [];
    const dispose = effectRoot(() => {
      effect(() => {
        log.push(`run ${count.get()}`);
        return () => log.push('cleanup');
      });
      return () => log.push('root cleanup');
    });
    expect(log).toEqual(['run 0']);

    count.set(1);
    expect(log).toEqual(['run 0', 'cleanup', 'run 1']);

    log.length = 0;
    dispose();
    count.set(2);
    dispose();
    expect(log).toEqual(['cleanup', 'root cleanup']);
  });

  test('does not make the effect around it depend on what it reads', () => {
    const outer = signal(0);
    const inner = signal(0);
    let runs = 0;
    const dispose = effectRoot(() => {
      effect(() => {
        runs++;
        outer.get();
        effectRoot(() => void inner.get())();
      });
    });
    inner.set(1);
    expect(runs).toBe(1);
    dispose();
  });

  test('stops what it had started when it throws', () => {
    const count = signal(0);
    let runs = 0;
    expect(() =>
      effectRoot(() => {
        effect(() => void (runs++, count.get()));
        throw new Error('boom');
      }),
    ).toThrow('boom');
    count.set(1);
    expect(runs).toBe(1);
  });
});

describe('an effect inside an effect', () => {
  test('is stopped before the outer one runs again', () => {
    const outer = signal('a');
    const inner = signal(0);
    const log: string[] = [];
    const dispose = effectRoot(() => {
      effect(() => {
        const name = outer.get();
        effect(() => {
          log.push(`${name} sees ${inner.get()}`);
          return () => log.push(`${name} inner cleanup`);
        });
        return () => log.push(`${name} outer cleanup`);
      });
    });
    log.length = 0;
    outer.set('b');
    expect(log).toEqual(['a inner cleanup', 'a outer cleanup', 'b sees 0']);

    log.length = 0;
    inner.set(1);
    expect(log).toEqual(['b inner cleanup', 'b sees 1']);

    log.length = 0;
    dispose();
    inner.set(2);
    expect(log).toEqual(['b inner cleanup', 'b outer cleanup']);
  });

  test('is stopped when the outer one throws', () => {
    const count = signal(0);
    let runs = 0;
    expect(() =>
      effectRoot(() => {
        effect(() => {
          effect(() => void (runs++, count.get()));
          throw new Error('boom');
        });
      }),
    ).toThrow('boom');
    count.set(1);
    expect(runs).toBe(1);
  });

  test('does not keep its siblings when one cleanup throws', () => {
    const log: string[] = [];
    const dispose = effectRoot(() => {
      effect(() => () => {
        throw new Error('bad cleanup');
      });
      effect(() => () => log.push('second'));
    });
    expect(dispose).toThrow('bad cleanup');
    expect(log).toEqual(['second']);
  });
});

test('an effect without an owner says how to give it one', () => {
  expect(() => effect(() => {})).toThrow(/needs an owner.*\$effect\.root/s);
});

describe('effects kept for later', () => {
  test('start, stop and start again', () => {
    const count = signal(0);
    const log: string[] = [];
    const made = deferred(() => {
      effect(() => {
        log.push(`run ${count.get()}`);
        return () => log.push('cleanup');
      });
      return 'value';
    });
    expect(made.value).toBe('value');
    expect(log).toEqual([]);

    const stop = made.start();
    stop();
    count.set(1);
    const stopAgain = made.start();
    expect(log).toEqual(['run 0', 'cleanup', 'run 1']);
    stopAgain();
  });

  test('re-run through the scheduler that they were started with, nested ones too', () => {
    const count = signal(0);
    const log: string[] = [];
    const waiting: (() => void)[] = [];
    const made = deferred(() => {
      effect(() => {
        effect(() => void log.push(`inner ${count.get()}`));
      });
    });
    const stop = made.start((run) => waiting.push(run));
    count.set(1);
    expect(log).toEqual(['inner 0']);
    for (const run of waiting.splice(0)) run();
    expect(log).toEqual(['inner 0', 'inner 1']);
    stop();
  });
});
