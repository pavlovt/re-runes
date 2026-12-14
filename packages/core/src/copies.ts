// Two copies of a package keep two sets of state: a signal made through one is not seen by
// effects made through the other, and nothing says so. It happens when an app reaches a
// package with `import` and one of its dependencies with `require`, which load the ESM and
// the CommonJS build, or when two versions are installed. Each copy says that it has loaded,
// in a registry on `globalThis`, and a copy that differs from one already there says so.
//
// Copies with the same version and format are not reported: Next.js loads a package once for
// Server Components and once for the rest in one process, on purpose, and they are the same
// build.

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
function isDev(): boolean {
  try {
    return process.env.NODE_ENV !== 'production';
  } catch {
    return true;
  }
}

// The shape of the registry is shared with every version that loads: a later version must not
// reuse this key for another shape, but use a new key.
const REGISTRY = Symbol.for('re-runes.copies');

/**
 * Says that `name` has loaded, as `version` in `format` ('esm' or 'cjs'). Both are put in
 * by the build; with neither, as in the sources of the tests, it does nothing. Development only.
 */
export function registerCopy(name: string, version: string | undefined, format: string | undefined): void {
  if (!version || !format || !isDev()) return;
  const world = globalThis as { [REGISTRY]?: unknown };
  const registry = (world[REGISTRY] ??= new Map<string, [string, string, string]>());
  if (!(registry instanceof Map)) return;
  const key = `${name}|${version}|${format}`;
  // Loaded again, as it is when a development server reloads modules.
  if (registry.has(key)) return;
  registry.set(key, [name, version, format]);
  for (const [, [other, otherVersion, otherFormat]] of registry) {
    if (other !== name || (otherVersion === version && otherFormat === format)) continue;
    console.warn(
      `re-runes: two copies of ${name} are loaded, ${otherVersion} (${otherFormat}) and ${version} (${format}). ` +
        'Each has its own state, so what one makes is not seen by the other, and components and effects ' +
        'stop updating. It happens when your code and a dependency reach the package through import and ' +
        'through require, or when two versions are installed. Make every import resolve to one copy: one ' +
        `version in package.json (\`npm ls ${name}\` shows them), \`resolve.dedupe\` in Vite, or an ` +
        'alias to one build (`resolve.alias` in Vite or webpack).',
    );
  }
}
