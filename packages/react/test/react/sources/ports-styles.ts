/** As Vitest's stand-in for a CSS module: text for each key, and it takes no symbol. */
export const styles = new Proxy({} as Record<string, string>, {
  get: (_target, key) => `_${key as string}`,
});

/** As Vitest's stand-in for a mocked module that is imported with `import * as`. */
export const mocked = new Proxy({ text: 'a' } as Record<string, string>, {
  get(target, key) {
    if (key in target) return target[key as string];
    throw new Error(`No "${String(key)}" export is defined on the mock`);
  },
});

/** As a deep mock: it has something for every key, a symbol too. */
export const stub: Record<PropertyKey, unknown> = new Proxy(
  {},
  { get: (_target, key) => (key === Symbol.toPrimitive ? () => 'text' : stub) },
);
