// M68 (A-8 of the audit of 0.17.1): a server that renders with no request guard says so, once, in
// development. The guard is `provideRunesServer()`, and without it a write to the state of a rune
// file while a request renders is not refused. This file runs with no `document`, as a server.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const later = () => new Promise((resolve) => setTimeout(resolve, 5));
const FLAG = Symbol.for('re-runes.angular.server');

describe('a server with no request guard', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetModules();
    delete (globalThis as Record<symbol, unknown>)[FLAG];
    // A unit test without a DOM looks like a server: under a test runner nothing is said.
    vi.stubEnv('VITEST', '');
    vi.stubEnv('JEST_WORKER_ID', '');
    vi.stubEnv('NODE_ENV', 'development');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    warn.mockRestore();
    delete (globalThis as Record<symbol, unknown>)[FLAG];
  });

  it('warns once, after the first rune file has loaded, and names the line to add', async () => {
    const { moduleStart, moduleEnd } = await import('../src/internal.ts');
    moduleStart();
    moduleEnd();
    moduleStart();
    moduleEnd();
    expect(warn).not.toHaveBeenCalled();
    await later();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toMatch(/provideRunesServer\(\)/);
    expect(warn.mock.calls[0]![0]).toMatch(/@re-runes\/angular\/server/);
    moduleStart();
    moduleEnd();
    await later();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('says nothing when the config that is loaded after the rune file has provideRunesServer()', async () => {
    const { moduleStart, moduleEnd } = await import('../src/internal.ts');
    const { provideRunesServer } = await import('../src/server.ts');
    moduleStart();
    moduleEnd();
    provideRunesServer();
    await later();
    expect(warn).not.toHaveBeenCalled();
  });

  it('says nothing in a production build', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const { moduleStart, moduleEnd } = await import('../src/internal.ts');
    moduleStart();
    moduleEnd();
    await later();
    expect(warn).not.toHaveBeenCalled();
  });

  it('says nothing under a test runner', async () => {
    vi.stubEnv('VITEST', 'true');
    const { moduleStart, moduleEnd } = await import('../src/internal.ts');
    moduleStart();
    moduleEnd();
    await later();
    expect(warn).not.toHaveBeenCalled();
  });

  it('still marks the body as module code, and gives its argument back', async () => {
    const { moduleStart, moduleEnd } = await import('../src/internal.ts');
    const { inModule } = await import('../../core/src/guard.ts');
    expect(moduleStart('a')).toBe('a');
    expect(inModule()).toBe(true);
    moduleEnd();
    expect(inModule()).toBe(false);
  });
});
