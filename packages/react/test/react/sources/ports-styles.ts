/** As Vitest's stand-in for a CSS module: text for each key, and it takes no symbol. */
export const styles = new Proxy({} as Record<string, string>, {
  get: (_target, key) => `_${key as string}`,
});
