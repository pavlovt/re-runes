// The compiler is `@re-runes/transform`; this says what is Vue's: the package, the module of the
// generated code, and the helpers that come from `vue` itself.
import { RuneError, transform as compile, type TransformOptions as CompileOptions, type TransformResult } from '@re-runes/transform';

export { RuneError };
export type { TransformResult };

export const PACKAGE = '@re-runes/vue';
export const INTERNAL = '@re-runes/vue/internal';

export type TransformOptions = Omit<CompileOptions, 'target'>;

const target: CompileOptions['target'] = {
  package: PACKAGE,
  runtime: INTERNAL,
  framework: 'Vue',
  external: { module: 'vue', names: ['ref', 'reactive', 'shallowRef', 'computed', 'markRaw'] },
  // Vue would make a proxy of an instance, which cannot reach its private fields.
  markRaw: true,
};

/** Transforms a `.vue` file, or a `*.rune.*` and other script. Null when the file has nothing to transform. */
export function transform(code: string, filename: string, options: TransformOptions = {}): TransformResult | null {
  return compile(code, filename, { ...options, target });
}
