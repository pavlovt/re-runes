// Parts of the generated code that need no framework, so the server build has them too.

/** What generated code holds for a variable of `$state`: read and write through it. */
export interface StateRune<T> {
  get(): T;
  set(value: T): T;
}

/** The same for a value that is only read, such as a `$derived`. */
export interface DerivedRune<T> {
  get(): T;
}

/** For object literals with accessors, which React Compiler does not accept. */
export function accessors<T extends object>(target: T, definitions: PropertyDescriptorMap): T {
  for (const key of Reflect.ownKeys(definitions)) {
    const definition = definitions[key as string]!;
    Object.defineProperty(target, key, { ...definition, enumerable: true, configurable: true });
  }
  return target;
}

type Numeric = number | bigint;

function step(rune: StateRune<Numeric>, by: 1 | -1): [before: Numeric, after: Numeric] {
  const value = rune.get();
  const before = typeof value === 'bigint' ? value : Number(value);
  const after = typeof before === 'bigint' ? before + BigInt(by) : before + by;
  rune.set(after);
  return [before, after];
}

/** `x++` and `x--` where the value is used. */
export function update(rune: StateRune<Numeric>, by: 1 | -1): Numeric {
  return step(rune, by)[0];
}

/** `++x` and `--x` where the value is used. */
export function updatePre(rune: StateRune<Numeric>, by: 1 | -1): Numeric {
  return step(rune, by)[1];
}
