// Parts of the generated code that need no React, so the server build has them too.

import type { StateRune } from '../react/runes';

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
