// The Next.js setup: `export default withReRunes({ reactCompiler: true })`.
// It makes webpack and Turbopack run the loader on the app's source files.

import { fileURLToPath } from 'node:url';

// A file path, not a package name: Turbopack resolves loaders from the app.
// tsup gives the CommonJS build an `import.meta.url` of its own.
const LOADER = fileURLToPath(new URL('./next-loader.cjs', import.meta.url));

const TURBOPACK_FILES = ['*.ts', '*.tsx', '*.js', '*.jsx', '*.mjs', '*.mts'];

/** The parts of a Next.js config that change; the rest passes through. */
interface NextConfig {
  webpack?: ((config: any, context: any) => any) | null;
  turbopack?: { rules?: Record<string, any> };
}

/** Adds re-runes to a Next.js config object. */
export function withReRunes<C extends object>(config: C): C {
  if (typeof config !== 'object' || config === null) {
    throw new Error(
      're-runes: withReRunes expects a config object. With a config function, call it on the object that the function returns.',
    );
  }
  const { webpack, turbopack } = config as NextConfig;

  const rules = { ...turbopack?.rules };
  for (const files of TURBOPACK_FILES) {
    rules[files] = addRule(files, rules[files]);
  }

  return {
    ...config,
    turbopack: { ...turbopack, rules },
    webpack(webpackConfig: any, context: any) {
      webpackConfig.module.rules.push({
        test: /\.[cm]?[jt]sx?$/,
        exclude: /[\\/]node_modules[\\/]/,
        // Before any other loader: the transform reads source as it was written.
        enforce: 'pre',
        use: [{ loader: LOADER, options: {} }],
      });
      return webpack ? webpack(webpackConfig, context) : webpackConfig;
    },
  };
}

/** The Turbopack rule for `files`, ahead of any the config already has. */
function addRule(files: string, theirs: any): unknown {
  const ours = {
    condition: { not: 'foreign' },
    loaders: [{ loader: LOADER, options: {} }],
  };
  if (!theirs) return ours;

  const list: any[] = Array.isArray(theirs) ? theirs : [theirs];
  if (list.some((item) => typeof item === 'string' || 'loader' in item)) {
    throw new Error(
      `re-runes: turbopack.rules["${files}"] is a list of loaders, which cannot be combined with another rule. Write it as { loaders: [...] }.`,
    );
  }
  return [ours, ...list];
}
