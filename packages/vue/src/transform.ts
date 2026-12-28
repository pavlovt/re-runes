// The compiler is `@re-runes/transform`; this says what is Vue's: the package, the module of the
// generated code, and the helpers that come from `vue` itself.
import { RuneError, transform as compile, type TransformOptions as CompileOptions, type TransformResult } from '@re-runes/transform';

export { RuneError };
export type { TransformResult };

export const PACKAGE = '@re-runes/vue';
export const INTERNAL = '@re-runes/vue/internal';

export const GUARDED = '@re-runes/vue/internal/guarded';

export interface TransformOptions extends Omit<CompileOptions, 'target'> {
  /** A build for the server: state is made with a check on every write (the request guard). */
  ssr?: boolean;
}

const NAMES = ['ref', 'reactive', 'shallowRef', 'computed', 'markRaw'];
// The server build also marks the body of each module, so that state made while a request first loads a module is shared.
const MARKS = ['moduleStart', 'moduleEnd', 'moduleWait', 'moduleResume'];
const target = (module: string, names: string[], moduleMarkers: boolean): CompileOptions['target'] => ({
  package: PACKAGE,
  runtime: INTERNAL,
  framework: 'Vue',
  external: { module, names },
  moduleMarkers,
  // Vue would make a proxy of an instance, which cannot reach its private fields.
  markRaw: true,
  tracking: true,
  trace: true,
});
const client = target('vue', NAMES, false);
const server = target(GUARDED, [...NAMES, ...MARKS], true);

/** Transforms a `.vue` file, or a `*.rune.*` and other script. Null when the file has nothing to transform. */
export function transform(code: string, filename: string, { ssr, ...options }: TransformOptions = {}): TransformResult | null {
  return compile(code, filename, { ...options, target: ssr ? server : client });
}
