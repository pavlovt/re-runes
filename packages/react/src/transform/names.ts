// What the transform calls things: the runes, the packages and the shapes of names.

export const RUNES = ['$state', '$derived', '$effect', '$inspect'] as const;
export const isRuneName = (name: string): name is (typeof RUNES)[number] =>
  (RUNES as readonly string[]).includes(name);
export const PACKAGE = '@re-runes/react';
export const INTERNAL = '@re-runes/react/internal';
export const REACTIVITY = '@re-runes/react/reactivity';
/** Shared state made by the package itself, read like that of a rune file. */
export const WINDOW = '@re-runes/react/reactivity/window';
/** What `@re-runes/react/reactivity` makes by a call, not by `new`: state that is shared at the top level. */
export const MODULE_VALUES: ReadonlySet<string> = new Set([
  'persisted',
  'resource',
  'pages',
  'keyed',
  'searchParam',
  'entryState',
]);
/** What a message calls those whose own name is no noun. */
export const MADE_AS: Readonly<Record<string, string>> = { pages: 'a paged resource', keyed: 'a family of `keyed`' };
/** An import of a file that holds shared state. */
export const RUNE_IMPORT = /\.rune(\.[cm]?[jt]sx?)?$/;
/** The name such a file has. */
export const RUNE_FILE = /\.rune\.[cm]?[jt]sx?$/;
export const HOOK_NAME = /^use[A-Z0-9]/;
export const COMPONENT_NAME = /^[A-Z]/;
export const REACT_PACKAGE = /^react(-dom)?($|\/)/;
/** What Next.js route handlers are named: capitalized, but not components. */
export const HTTP_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']);
