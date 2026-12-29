/** Stands for `name` in a file that was not compiled, and says so when it is used: a call, `new` or a read of a member. */
export function refused<T>(name: string, members?: readonly string[]): T {
  const refuse = (path: string) =>
    function () {
      throw new Error(
        `re-runes: ${path} of @re-runes/core/runes ran in a file that was not compiled. The plugin of @re-runes/react or ` +
          '@re-runes/vue, or the builder of @re-runes/angular, puts its own in its place: set it up, or check that it ' +
          'processes this file (it leaves out what is in node_modules) and that the import has the name written out.',
      );
    };
  return Object.assign(refuse(name), Object.fromEntries((members ?? []).map((member) => [member, refuse(`${name}.${member}`)]))) as T;
}

/** The same for an object that is read and not called, such as `innerWidth`. */
export function refusedObject<T>(name: string): T {
  const refuse = refused<() => never>(name);
  return new Proxy({}, { get: () => refuse() }) as T;
}
