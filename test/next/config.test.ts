// What withReRunes adds to a Next.js config.
import { describe, expect, test } from 'vitest';
import { withReRunes } from '../../src/next';

type Rule = { condition: unknown; loaders: { loader: string }[] };
type Config = Parameters<typeof withReRunes>[0] & {
  reactCompiler?: boolean;
  turbopack?: { root?: string; rules?: Record<string, unknown> };
  webpack?: (config: any, context: any) => any;
};

const wrap = (config: Config) => withReRunes(config) as Config;
const turbopackRules = (config: Config) => wrap(config).turbopack!.rules!;

describe('Turbopack', () => {
  test('runs the loader on the source files of the app, not of packages', () => {
    const rules = turbopackRules({});
    expect(Object.keys(rules)).toEqual(['*.ts', '*.tsx', '*.js', '*.jsx', '*.mjs', '*.mts']);
    const rule = rules['*.tsx'] as Rule;
    expect(rule.condition).toEqual({ not: 'foreign' });
    expect(rule.loaders[0]!.loader).toMatch(/next-loader\.cjs$/);
  });

  test('keeps a rule of the same name', () => {
    const theirs = { loaders: ['their-loader'], condition: 'browser' };
    const rules = turbopackRules({ turbopack: { rules: { '*.ts': theirs, '*.svg': theirs } } });
    expect(rules['*.ts']).toEqual([rules['*.tsx'], theirs]);
    expect(rules['*.svg']).toBe(theirs);
  });

  test('adds to a list of rules', () => {
    const theirs = [{ loaders: ['a'] }, { loaders: ['b'] }];
    const rules = turbopackRules({ turbopack: { rules: { '*.ts': theirs } } });
    expect(rules['*.ts']).toEqual([rules['*.tsx'], ...theirs]);
  });

  test.each([
    ['names', ['their-loader']],
    ['objects', [{ loader: 'their-loader', options: {} }]],
  ])('refuses a bare list of loader %s, which it cannot combine', (_, list) => {
    expect(() => withReRunes({ turbopack: { rules: { '*.ts': list } } })).toThrow(
      'turbopack.rules["*.ts"]',
    );
  });

  test('keeps other settings', () => {
    const config = wrap({ reactCompiler: true, turbopack: { root: '/app' } });
    expect(config.reactCompiler).toBe(true);
    expect(config.turbopack!.root).toBe('/app');
  });
});

describe('webpack', () => {
  const run = (config: Config) =>
    wrap(config).webpack!({ module: { rules: [] as any[] } }, { isServer: true });

  test('runs the loader before the others, on the source files of the app', () => {
    const [rule] = run({}).module.rules;
    expect(rule.enforce).toBe('pre');
    expect(rule.use[0].loader).toMatch(/next-loader\.cjs$/);
    for (const file of ['a.ts', 'a.tsx', 'a.js', 'a.jsx', 'a.mjs', 'a.cts']) {
      expect(rule.test.test(file)).toBe(true);
    }
    expect(rule.test.test('a.css')).toBe(false);
    expect(rule.exclude.test('/app/node_modules/x/a.js')).toBe(true);
    expect(rule.exclude.test('C:\\app\\node_modules\\x\\a.js')).toBe(true);
    expect(rule.exclude.test('/app/stores/a.ts')).toBe(false);
  });

  test("calls the config's own webpack function", () => {
    const result = run({
      webpack: (config, context) => ({ ...config, theirs: context.isServer }),
    });
    expect(result.theirs).toBe(true);
    expect(result.module.rules).toHaveLength(1);
  });

  test('does not change the config it is given', () => {
    const rules = { '*.ts': { loaders: ['their-loader'] } };
    const theirs = { reactCompiler: true, turbopack: { rules } };
    wrap(theirs);
    expect(theirs).toEqual({
      reactCompiler: true,
      turbopack: { rules: { '*.ts': { loaders: ['their-loader'] } } },
    });
  });
});

test('refuses a config function', () => {
  expect(() => withReRunes((() => ({})) as object)).toThrow('expects a config object');
});
