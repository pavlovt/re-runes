// The Next.js setup: `export default withReRunes({ reactCompiler: true })`.
// It makes webpack and Turbopack run the loader on the app's source files.

import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plainOptions, type Options, type PlainOptions } from './options.ts';

// A file path, not a package name: Turbopack resolves loaders from the app.
// tsup gives the CommonJS build an `import.meta.url` of its own.
const LOADER = fileURLToPath(new URL('./next-loader.cjs', import.meta.url));

const TURBOPACK_FILES = ['*.ts', '*.tsx', '*.js', '*.jsx', '*.mjs', '*.mts', '*.cjs', '*.cts'];
// Added later: a config that already has these as a plain list of loaders worked
// before, so it is left as it is.
const LEFT_ALONE = new Set(['*.cjs', '*.cts']);

/** The parts of a Next.js config that change; the rest passes through. */
interface NextConfig {
  webpack?: ((config: any, context: any) => any) | null;
  turbopack?: { rules?: Record<string, any> };
  experimental?: { turbo?: { rules?: Record<string, any> } };
}

/**
 * Whether the app's Next.js reads Turbopack's settings from `experimental.turbo`,
 * as 15.0 to 15.2 do; 15.3 has `turbopack`. A version that cannot be found, or
 * read, counts as a recent one.
 */
function readsExperimentalTurbo(): boolean {
  for (const from of [join(process.cwd(), 'package.json'), fileURLToPath(import.meta.url)]) {
    try {
      const { version } = createRequire(from)('next/package.json') as { version: string };
      const [major = 0, minor = 0] = version.split('.').map(Number);
      return major === 15 && minor < 3;
    } catch {
      // Not found from here; try the next place.
    }
  }
  return false;
}

const isThenable = (value: any): value is PromiseLike<any> => typeof value?.then === 'function';

/** Adds re-runes to a Next.js config object, or to what a config function gives. */
export function withReRunes<C extends object>(config: C, options?: Options): C {
  const plain = plainOptions(options);
  if (typeof config === 'function') {
    return ((...args: unknown[]) => {
      const result = (config as (...args: unknown[]) => unknown)(...args);
      return isThenable(result) ? result.then((given) => setUp(given, plain)) : setUp(result as object, plain);
    }) as unknown as C;
  }
  if (typeof config !== 'object' || config === null) {
    throw new Error('re-runes: withReRunes expects a config object or function.');
  }
  return setUp(config, plain);
}

function setUp<C extends object>(config: C, options: PlainOptions): C {
  const { webpack, turbopack, experimental } = config as NextConfig;
  const legacy = readsExperimentalTurbo();

  const rules = { ...(legacy ? experimental?.turbo?.rules : turbopack?.rules) };
  for (const files of TURBOPACK_FILES) {
    rules[files] = addRule(files, rules[files], legacy, options);
  }

  return {
    ...config,
    ...(legacy
      ? { experimental: { ...experimental, turbo: { ...experimental?.turbo, rules } } }
      : { turbopack: { ...turbopack, rules } }),
    webpack(webpackConfig: any, context: any) {
      // After the config's own function, so that this runs before the loaders that
      // function adds: loaders of one kind run from the last rule to the first.
      const add = (result: any) => {
        const target = result ?? webpackConfig;
        ((target.module ??= {}).rules ??= []).push({
          test: /\.[cm]?[jt]sx?$/,
          exclude: /[\\/]node_modules[\\/]/,
          // Before any other loader: the transform reads source as it was written.
          enforce: 'pre',
          use: [{ loader: LOADER, options }],
        });
        return target;
      };
      const result = webpack ? webpack(webpackConfig, context) : webpackConfig;
      return isThenable(result) ? result.then(add) : add(result);
    },
  };
}

/** The Turbopack rule for `files`, ahead of any the config already has. */
function addRule(files: string, theirs: any, legacy: boolean, options: PlainOptions): unknown {
  const ours = {
    // Next.js before 15.3 has no conditions: the loader skips what is in a package.
    ...(legacy ? {} : { condition: { not: 'foreign' } }),
    loaders: [{ loader: LOADER, options }],
  };
  if (!theirs) return ours;

  const list: any[] = Array.isArray(theirs) ? theirs : [theirs];
  if (list.some((item) => typeof item === 'string' || 'loader' in item)) {
    if (LEFT_ALONE.has(files)) return theirs;
    throw new Error(
      `re-runes: ${legacy ? 'experimental.turbo' : 'turbopack'}.rules["${files}"] is a list of loaders, which cannot be combined with another rule. Write it as { loaders: [...] }.`,
    );
  }
  // Next.js before 15.3 takes one rule for a pattern and refuses a list of them, so their loaders and
  // ours go into one. Loaders run from the last to the first: ours is last, to see the source as written.
  if (legacy && Array.isArray(theirs.loaders)) return { ...theirs, loaders: [...theirs.loaders, ...ours.loaders] };
  return [ours, ...list];
}
