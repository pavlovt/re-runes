import { effectScope, nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { effect, effectPre, effectRoot } from '../src/internal.ts';

afterEach(() => vi.restoreAllMocks());

const orphanWarnings = (warn: { mock: { calls: unknown[][] } }) =>
  warn.mock.calls.filter((call) => String(call[0]).includes('$effect')).length;

describe('an $effect that no scope owns', () => {
  it('warns in development: it never stops, in an event handler, after an await, or at module level', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    effect(() => {});
    effectPre(() => {});
    expect(orphanWarnings(warn)).toBe(2);
    expect(String(warn.mock.calls[0]![0])).toContain('$effect.root');
  });

  it('does not warn inside a scope, such as a component or $effect.root', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const scope = effectScope();
    scope.run(() => {
      effect(() => {});
      effectPre(() => {});
    });
    const stop = effectRoot(() => {
      effect(() => {});
    });
    expect(orphanWarnings(warn)).toBe(0);
    scope.stop();
    stop();
  });
});

describe('stop() of $effect.root', () => {
  it('stops the effects first, then runs the cleanup of the root, as core does', async () => {
    const log: string[] = [];
    const stop = effectRoot(() => {
      effect(() => () => log.push('effect'));
      return () => log.push('root');
    });
    await nextTick();
    stop();
    stop();
    expect(log).toEqual(['effect', 'root']);
  });
});
