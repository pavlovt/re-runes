// withReRunes for Next.js 15.0 to 15.2, which read Turbopack's rules from
// `experimental.turbo`; `turbopack` came with 15.3.
import { describe, expect, test, vi } from 'vitest';

const version = vi.hoisted(() => ({ current: '15.2.4' as string | null }));
vi.mock('node:module', async (original) => ({
  ...(await original<typeof import('node:module')>()),
  createRequire: () => (id: string) => {
    if (id === 'next/package.json' && version.current) return { version: version.current };
    throw new Error(`Cannot find module '${id}'`);
  },
}));

const { withReRunes } = await import('../../src/next');

type Config = {
  turbopack?: { rules?: Record<string, unknown> };
  experimental?: { turbo?: { rules?: Record<string, any> }; other?: boolean };
};
const wrap = (config: Config) => withReRunes(config) as Config;

describe.each(['15.0.0', '15.1.8', '15.2.4'])('Next.js %s', (next) => {
  test('the rules are in experimental.turbo, and there is no turbopack key', () => {
    version.current = next;
    const config = wrap({});
    expect(config.turbopack).toBeUndefined();
    const rules = config.experimental!.turbo!.rules!;
    expect(Object.keys(rules)).toEqual(['*.ts', '*.tsx', '*.js', '*.jsx', '*.mjs', '*.mts', '*.cjs', '*.cts']);
    // A condition is not known to this version.
    expect(rules['*.tsx']).toEqual({ loaders: [{ loader: expect.stringMatching(/next-loader\.cjs$/), options: {} }] });
  });

  test('keeps its own rules and other experimental settings', () => {
    version.current = next;
    const theirs = { loaders: ['their-loader'] };
    const config = wrap({ experimental: { other: true, turbo: { rules: { '*.ts': theirs } } } });
    expect(config.experimental!.other).toBe(true);
    expect(config.experimental!.turbo!.rules!['*.ts']).toEqual([config.experimental!.turbo!.rules!['*.tsx'], theirs]);
  });
});

describe('from Next.js 15.3', () => {
  test.each(['15.3.0', '15.5.2', '16.0.0'])('%s uses turbopack, as before', (next) => {
    version.current = next;
    const config = wrap({});
    expect(config.experimental).toBeUndefined();
    expect(config.turbopack!.rules!['*.tsx']).toMatchObject({ condition: { not: 'foreign' } });
  });

  test('a version that cannot be found is taken for a recent one', () => {
    version.current = null;
    expect(wrap({}).turbopack!.rules).toBeDefined();
  });
});
