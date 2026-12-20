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
    expect(Object.keys(rules)).toEqual(['*.ts', '*.tsx', '*.js', '*.jsx', '*.mjs', '*.mts', '*.cjs', '*.cts']);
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

  test.each(['*.cjs', '*.cts'])('leaves a bare list of loaders for %s as it is', (key) => {
    const list = ['their-loader'];
    const rules = turbopackRules({ turbopack: { rules: { [key]: list } } });
    expect(rules[key]).toBe(list);
    expect(rules['*.ts']).toBeDefined();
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

  test('adds the module and its rules when the config has none', () => {
    const result = wrap({}).webpack!({}, { isServer: false });
    expect(result.module.rules).toHaveLength(1);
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

describe('webpack, with a webpack function of its own', () => {
  const base = () => ({ module: { rules: [] as any[] } });
  const ours = (rule: any) => !!rule.use?.[0]?.loader?.endsWith('next-loader.cjs');

  test('adds its rule after what that function adds, so that it runs first', () => {
    const result = wrap({
      webpack(config) {
        config.module.rules.push({ enforce: 'pre', theirs: true });
        return config;
      },
    }).webpack!(base(), {});
    expect(result.module.rules.map(ours)).toEqual([false, true]);
  });

  test('adds its rule to the config that function returns', () => {
    const result = wrap({
      webpack: () => ({ module: { rules: [{ theirs: true }] } }),
    }).webpack!(base(), {});
    expect(result.module.rules).toHaveLength(2);
    expect(ours(result.module.rules[1])).toBe(true);
  });

  test('a function that returns a promise is waited for', async () => {
    const result = await wrap({
      webpack: async (config) => config,
    }).webpack!(base(), {});
    expect(result.module.rules.map(ours)).toEqual([true]);
  });
});

describe('a config function', () => {
  test('is wrapped, and the config it gives gets the setup', () => {
    const wrapped = withReRunes(((phase: string, context: { defaultConfig: object }) => ({
      reactCompiler: phase === 'phase-development-server',
      seen: context.defaultConfig,
    })) as object) as unknown as (phase: string, context: object) => Config & { reactCompiler: boolean };
    const config = wrapped('phase-development-server', { defaultConfig: { a: 1 } });
    expect(config.reactCompiler).toBe(true);
    expect((config as any).seen).toEqual({ a: 1 });
    expect(Object.keys(config.turbopack!.rules!)).toContain('*.tsx');
    expect(typeof config.webpack).toBe('function');
  });

  test('an async one is waited for', async () => {
    const wrapped = withReRunes((async () => ({ reactCompiler: true })) as object) as unknown as () => Promise<Config>;
    const config = await wrapped();
    expect(Object.keys(config.turbopack!.rules!)).toContain('*.tsx');
  });
});

test.each([null, 'config', 3])('refuses %s, which is not a config', (value) => {
  expect(() => withReRunes(value as unknown as object)).toThrow('expects a config object or function');
});
