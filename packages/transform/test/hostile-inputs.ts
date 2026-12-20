// Inputs that are valid TypeScript and that a compiler of runes has to meet with care. The list is
// shared by the tests of both compilers: for each one, the output parses, or a RuneError says why not.
// `$PKG` is the package of the framework, which the file imports its runes from.
export interface Hostile {
  name: string;
  code: string;
}

const RUNES = `import { $state, $derived, $effect } from '$PKG';\n`;
const c = (name: string, body: string): Hostile => ({ name, code: RUNES + body });

export const HOSTILE: Hostile[] = [
  // decorators
  c('a decorated class with a rune field', `declare const dec: any;\n@dec export class C { @dec n = $state(0); @dec() m() { return this.n; } }`),
  c('a decorated derived field', `declare const dec: any;\nexport class C { n = $state(1); @dec d = $derived(this.n * 2); }`),
  c('an auto accessor with a rune', `export class C { accessor n = $state(1); static accessor s = $state(2); }`),
  // casts
  c('nested casts on a rune call', `export let a = (($state(0) as any) as number)!;`),
  c('an angle-bracket cast on a rune call', `export let a = <number>$state(0);`),
  c('a non-null assertion on a rune call', `export const a = $state({ n: 1 })!;`),
  c('a rune name cast before the call', `export let a = ($state as any)(0);`),
  c('casts around a write', `let n = $state(0);\n(<any>n)++;\n((n as any) as number) = 2;\nn! += 1;\nexport const f = () => n;`),
  c('a satisfies on a derived', `export const d = $derived(1 satisfies number);`),
  // spread
  c('a spread argument to $state', `declare const args: [number];\nexport let a = $state(...args);`),
  c('a spread argument to $derived', `declare const fns: [() => number];\nexport const d = $derived(...fns);`),
  c('a spread argument to $effect', `declare const fns: [() => void];\n$effect(...fns);`),
  c('a spread inside the value', `declare const rest: number[];\nexport let a = $state([1, ...rest]);\nexport const o = $state({ ...{ x: 1 } });`),
  // parameter defaults
  c('a parameter default that is a rune call', `export function f(a = $state(1)) { return a; }`),
  c('an arrow parameter default that is a derived', `export const g = (a = $derived(1)) => a;`),
  c('a constructor parameter default', `export class C { n = $state(0); constructor(a = $state(1), public b = 2) { this.n = a; } }`),
  c('a rune field that reads a parameter property', `export class C { constructor(readonly start: number) {} n = $state(this.start); }`),
  c('a destructured default that reads a rune', `let n = $state(1);\nexport function f({ a = n } = {}) { return a; }`),
  // modifiers
  c('private, protected, override, readonly on rune fields', `class B { protected k = 0; }\nexport class C extends B {\n  private p = $state(0);\n  protected q = $state(1);\n  override k = $state(2);\n  readonly r = $state(3);\n  public static s = $state(4);\n  declare d: number;\n}`),
  c('a declare field next to a rune field', `export class C { declare x: number; n = $state(1); declare readonly y: string; }`),
  c('a typed rune field with a modifier', `export class C { private readonly items: string[] = $state([]); protected total: number = $derived(this.items.length); }`),
  c('an optional and a definite field', `export class C { a?: number = $state(1); b!: number; n = $state(2); }`),
  c('an abstract class', `export abstract class C { abstract x: number; n = $state(1); abstract m(): void; }`),
  // shebang and directives
  { name: 'a shebang', code: `#!/usr/bin/env node\n${RUNES}let a = $state(1);\nexport const f = () => a;` },
  { name: 'a use client directive', code: `'use client';\n${RUNES}export let a = $state(1);` },
  { name: 'directives with and without semicolons', code: `'use strict'\n'use client'\n${RUNES}export const d = $derived(1)` },
  // #private fields
  c('a #private rune field', `export class C { #p = $state(1); get p() { return this.#p; } inc() { this.#p++; } }`),
  c('a #private derived that reads another', `export class C { #q = $state(1); #p = $derived(this.#q * 2); get p() { return this.#p; } }`),
  c('a static #private rune field', `export class C { static #s = $state(1); static get s() { return C.#s; } }`),
  c('an #in check', `export class C { #p = $state(1); static is(o: object) { return #p in o; } }`),
  // accessors
  c('a getter and setter next to a rune field', `export class C { n = $state(1); get a() { return this.n; } set a(v: number) { this.n = v; } static get s() { return 1; } }`),
  c('a getter with the name of a rune field', `export class C { #n = $state(1); get n() { return this.#n; } set n(v: number) { this.#n = v; } }`),
  c('a computed key', `declare const k: string;\nexport class C { [k] = $state(1); [\`a\${k}\`] = $state(2); }`),
  // generics
  c('generics on $state', `export let a = $state<Map<string, number[]>>(new Map());\nexport const b = $state<number | undefined>();`),
  c('generics on $state.raw and $derived', `export const a = $state.raw<Array<string>>([]);\nexport const d = $derived<number>(a.length);`),
  c('a generic field type with a generic call', `export class C<T> { items: Array<T> = $state<Array<T>>([]); first = $derived<T | undefined>(this.items[0]); }`),
  c('a call that looks like a comparison', `declare const a: number, b: number;\nexport let x = $state(a < b);\nexport const y = $derived(a < b > (1));`),
  c('an arrow with a generic and a rune', `export const f = <T,>(v: T) => { let a = $state<T>(v); return () => a; };`),
];
