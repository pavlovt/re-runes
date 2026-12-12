/**
 * @babel/traverse and @babel/generator are CommonJS: loaded from ES modules, the
 * function sits under one or two `default`s.
 */
export function defaultFunction<T>(module: unknown): T {
  let value = module as { default?: unknown };
  while (typeof value !== 'function') value = value.default as { default?: unknown };
  return value as T;
}
