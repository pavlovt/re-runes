// What is Angular's in the compiler of `@re-runes/transform`.
import { transform as compile, type TransformResult } from '@re-runes/transform';

export const PACKAGE = '@re-runes/angular';
export const INTERNAL = '@re-runes/angular/internal';

/**
 * Rewrites the runes of a `.ts` file. Null when the file does not import this package.
 *
 * The body of the file is marked as module code (`moduleMarkers`), for the request guard of the
 * server: a lazy route is first loaded while a request renders. The markers are in browser builds
 * too, where they have no effect: no write render check is set there, and the server check is off.
 */
export function transform(code: string, filename: string): TransformResult | null {
  return compile(code, filename, { target: { package: PACKAGE, runtime: INTERNAL, framework: 'Angular', tracking: true, moduleMarkers: true } });
}
