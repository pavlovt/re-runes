// What is Angular's in the compiler of `@re-runes/transform`.
import { ownImports } from '@re-runes/core/vite';
import { langOf, parseScript, transform as compile, type TransformResult } from '@re-runes/transform';

export const PACKAGE = '@re-runes/angular';
export const INTERNAL = '@re-runes/angular/internal';

/**
 * Rewrites the runes of a `.ts` file. Null when the file does not import this package, or `@re-runes/core/runes`, which is read as this package.
 *
 * The body of the file is marked as module code (`moduleMarkers`), for the request guard of the
 * server: a lazy route is first loaded while a request renders. The markers are in browser builds
 * too, where they have no effect: no write render check is set there, and the server check is off.
 */
export function transform(source: string, filename: string): Pick<TransformResult, 'code'> & { map: TransformResult['map'] | null } | null {
  const code = ownImports(source, PACKAGE, filename, (code, file) => [{ ast: parseScript(code, langOf(file), file), at: 0 }]);
  const out = compile(code, filename, { target: { package: PACKAGE, runtime: INTERNAL, framework: 'Angular', tracking: true, moduleMarkers: true } });
  return out ?? (code === source ? null : { code, map: null });
}
