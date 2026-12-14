// A second copy of a package that has other state than the first, which happens when
// an app and one of its dependencies reach it through import and through require.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { registerCopy } from '../src/copies';

const KEY = Symbol.for('re-runes.copies');
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

beforeEach(() => {
  delete (globalThis as any)[KEY];
  warn.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe('copies that are the same', () => {
  test('are not reported, however often they load', () => {
    for (let i = 0; i < 3; i++) registerCopy('@re-runes/core', '1.0.0', 'esm');
    expect(warn).not.toHaveBeenCalled();
  });

  test('the registry does not grow when they load again', () => {
    for (let i = 0; i < 3; i++) registerCopy('@re-runes/core', '1.0.0', 'esm');
    expect((globalThis as any)[KEY].size).toBe(1);
  });
});

describe('copies that differ', () => {
  test('in format are reported, naming both', () => {
    registerCopy('@re-runes/core', '1.0.0', 'esm');
    registerCopy('@re-runes/core', '1.0.0', 'cjs');
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0]![0]);
    expect(message).toContain('two copies of @re-runes/core');
    expect(message).toContain('1.0.0 (esm)');
    expect(message).toContain('1.0.0 (cjs)');
    expect(message).toContain('own state');
    expect(message).not.toContain('transpilePackages');
    expect(message).toContain('resolve.dedupe');
  });

  test('in version are reported, naming both', () => {
    registerCopy('@re-runes/core', '1.0.0', 'esm');
    registerCopy('@re-runes/core', '1.1.0', 'esm');
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0]![0]);
    expect(message).toContain('1.0.0 (esm)');
    expect(message).toContain('1.1.0 (esm)');
  });

  test('are reported once for a pair, not each time one of them loads again', () => {
    registerCopy('@re-runes/core', '1.0.0', 'esm');
    for (let i = 0; i < 3; i++) {
      registerCopy('@re-runes/core', '1.0.0', 'cjs');
      registerCopy('@re-runes/core', '1.0.0', 'esm');
    }
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test('a third one is reported against each of the others', () => {
    registerCopy('@re-runes/core', '1.0.0', 'esm');
    registerCopy('@re-runes/core', '1.0.0', 'cjs');
    registerCopy('@re-runes/core', '1.1.0', 'cjs');
    expect(warn).toHaveBeenCalledTimes(3);
  });

  test('are told apart by package', () => {
    registerCopy('@re-runes/core', '1.0.0', 'esm');
    registerCopy('@re-runes/react', '1.0.0', 'cjs');
    expect(warn).not.toHaveBeenCalled();
    registerCopy('@re-runes/react', '1.0.0', 'esm');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain('two copies of @re-runes/react');
  });
});

describe('where it is silent', () => {
  test('in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    registerCopy('@re-runes/core', '1.0.0', 'esm');
    registerCopy('@re-runes/core', '1.0.0', 'cjs');
    expect(warn).not.toHaveBeenCalled();
    expect((globalThis as any)[KEY]).toBeUndefined();
  });

  test('when the build gave no version or format, as in the sources of the tests', () => {
    registerCopy('@re-runes/core', undefined, undefined);
    registerCopy('@re-runes/core', '1.0.0', 'esm');
    expect(warn).not.toHaveBeenCalled();
  });

  test('in the sources, where the build has put in no version and no format', async () => {
    await import('../src/index');
    expect((globalThis as any)[KEY]).toBeUndefined();
  });

  test('when a registry of something else is in the way', () => {
    (globalThis as any)[KEY] = 'not ours';
    expect(() => registerCopy('@re-runes/core', '1.0.0', 'esm')).not.toThrow();
  });
});
