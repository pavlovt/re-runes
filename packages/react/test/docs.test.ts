// Every code sample in docs/ and README.md is type-checked, and compiled as the
// bundler plugin would. The files of one page make a small project, so that its
// samples can import each other. After the language, a fence may say:
//   file=cart.rune.ts   the name the sample has, for imports and for the transform
//   error="..."         the transform refuses it with this text in the message
//   type-error          TypeScript refuses it
// Samples in other languages than these are for a shell or are output. Samples that
// import Vue or Angular are left to `packages/vue` and `packages/angular`.
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';
import { sharedImports } from '../src/follow';
import { transform } from '../src/transform';

// The repository, where docs/ and README.md are, and the package they describe.
const ROOT = fileURLToPath(new URL('../../../', import.meta.url)).replaceAll('\\', '/');
const PACKAGE = fileURLToPath(new URL('../', import.meta.url)).replaceAll('\\', '/');
const CHECKED = ['ts', 'tsx', 'js', 'jsx'];
const OTHER = ['', 'powershell', 'sh', 'text'];

interface Sample {
  file: string;
  code: string;
  line: number;
  error: string | undefined;
  typeError: boolean;
}

interface Page {
  name: string;
  text: string;
  samples: Sample[];
}

const read = (file: string) => ts.sys.readFile(file)!.replaceAll('\r\n', '\n');

function parsePage(path: string): Page {
  const name = path.slice(ROOT.length);
  const text = read(path);
  const samples: Sample[] = [];
  for (const match of text.matchAll(/^```([\w-]*)[ \t]*(.*)\n([\s\S]*?)^```[ \t]*$/gm)) {
    const [, language, info, code] = match as unknown as [string, string, string, string];
    const line = text.slice(0, match.index).split('\n').length;
    // Samples for Vue and Angular are checked by the tests of those packages.
    if (language === 'vue' || /@re-runes\/(vue|angular)|@vitejs\/plugin-vue|@angular\//.test(code)) continue;
    if (!CHECKED.includes(language)) {
      if (!OTHER.includes(language)) throw new Error(`${name}:${line}: unchecked language ${language}`);
      continue;
    }
    samples.push({
      file: /\bfile=(\S+)/.exec(info)?.[1] ?? `sample-${line}.${language}`,
      code,
      line,
      error: /\berror="([^"]+)"/.exec(info)?.[1],
      typeError: /\btype-error\b/.test(info),
    });
  }
  return { name, text, samples };
}

const pages = [`${ROOT}README.md`, `${ROOT}packages/react/README.md`, ...ts.sys.readDirectory(`${ROOT}docs`, ['.md'])].map(parsePage);

/** Where a page's samples are, as far as TypeScript knows. */
const folder = (page: Page) => `${ROOT}.samples/${page.name.replace(/\W/g, '-')}/`;

// What samples import that this repository does not have installed.
const STUBS = `
declare module 'next' {
  export type NextConfig = { [option: string]: unknown };
}
declare module '@vitejs/plugin-react' {
  const react: () => import('vite').Plugin;
  export default react;
  export const reactCompilerPreset: () => unknown;
}
declare module '@rolldown/plugin-babel' {
  const babel: (options: unknown) => import('vite').Plugin;
  export default babel;
}
declare module 'next/navigation' {
  export function useRouter(): {
    refresh(): void;
    push(url: string, options?: { scroll?: boolean }): void;
    replace(url: string, options?: { scroll?: boolean }): void;
  };
  export function useSearchParams(): { toString(): string };
  export function usePathname(): string;
}
// The other libraries on the comparison page.
declare module 'zustand' {
  type Set<T> = (partial: Partial<T> | ((state: T) => Partial<T>)) => void;
  export function create<T>(): (init: (set: Set<T>, get: () => T) => T) => <U>(selector: (state: T) => U) => U;
}
declare module 'idb-keyval' {
  export function get<T>(key: string): Promise<T | undefined>;
  export function set(key: string, value: unknown): Promise<void>;
}
declare module 'jotai' {
  export interface Atom<T> { init: T }
  export function atom<T>(initial: T): Atom<T>;
  export function useAtom<T>(atom: Atom<T>): [T, (update: T | ((value: T) => T)) => void];
}
declare module '@reduxjs/toolkit' {
  export type PayloadAction<P> = { type: string; payload: P };
  type Action = { type: string };
  interface Builder<S> {
    addCase(creator: { type: string }, reducer: (state: S, action: any) => void): Builder<S>;
  }
  export function createSlice<S, R extends Record<string, (state: S, action: PayloadAction<any>) => void>>(options: {
    name: string;
    initialState: S;
    reducers: R;
    extraReducers?: (builder: Builder<S>) => void;
  }): {
    reducer: (state: S | undefined, action: Action) => S;
    actions: { [K in keyof R]: R[K] extends (state: S, action: PayloadAction<infer P>) => void ? (payload: P) => PayloadAction<P> : never };
  };
  export type Middleware = () => (next: (action: unknown) => unknown) => (action: unknown) => unknown;
  export function createAction<P = void>(type: string): ((payload: P) => PayloadAction<P>) & {
    match(action: unknown): action is PayloadAction<P>;
  };
  export function createAsyncThunk<R>(type: string, payloadCreator: () => Promise<R>): (() => Action) & {
    pending: { type: string };
    fulfilled: { type: string };
    rejected: { type: string };
  };
  export function configureStore<M extends Record<string, (state: any, action: Action) => unknown>>(options: {
    reducer: M;
    middleware?: (getDefault: () => { concat(...middleware: Middleware[]): unknown }) => unknown;
  }): { getState(): { [K in keyof M]: ReturnType<M[K]> }; dispatch(action: Action): void };
}
declare module 'react-redux' {
  export function useSelector<S, U>(selector: (state: S) => U): U;
  export function useDispatch(): (action: { type: string }) => void;
}
// The GraphQL client and the types of queries of the GraphQL page.
declare module 'hinojs/client' {
  export function createGraphqlClient(options: { path: string }): {
    send<D, V>(document: { types?: [D, V] }, variables: V, options?: { signal?: AbortSignal }): Promise<D>;
  };
}
declare module 'gql.tada' {
  export function graphql(query: string): { types?: [{ [field: string]: any }, { [name: string]: unknown }] };
}
// The HTTP clients of the resource page.
declare module 'ky' {
  const ky: (url: string, options?: { [option: string]: unknown }) => { json(): Promise<unknown> };
  export default ky;
}
declare module 'axios' {
  const axios: {
    create(options: { baseURL: string }): { request(call: { [option: string]: unknown }): Promise<{ data: unknown }> };
  };
  export default axios;
}
declare module 'getby.js' {
  export interface Client {
    post(url: string, body?: unknown): Promise<unknown>;
  }
  export function createClient(options?: { baseURL?: string }): Client;
}
declare module 'getby.js/re-runes/react' {
  type Call = string | { url: string; query?: { [name: string]: string | number | boolean | null | undefined } };
  export function bind(api: import('getby.js').Client): {
    resource: import('@re-runes/react/reactivity').BoundResource<Call>;
    action<Input = void, Out = unknown>(
      write: (input: Input) => Out | PromiseLike<Out>,
    ): { run(input: Input): Promise<Out | undefined>; readonly pending: boolean; readonly error: unknown };
  };
}
// The entry for every framework: the compiler reads it as the one above.
declare module 'getby.js/re-runes' {
  export * from 'getby.js/re-runes/react';
}
declare module 'mobx' {
  export function makeAutoObservable<T extends object>(target: T): T;
}
declare module 'mobx-react-lite' {
  export function observer<P extends object>(
    component: (props: P) => import('react').ReactNode,
  ): (props: P) => import('react').ReactNode;
}
declare module 'valtio' {
  export function proxy<T extends object>(value: T): T;
  export function useSnapshot<T extends object>(value: T): Readonly<T>;
}
declare module '@preact/signals-react' {
  export interface Signal<T> { value: T }
  export function signal<T>(value: T): Signal<T>;
}
`;

function typeCheck(): Map<string, string[]> {
  const files = new Map<string, string>([[`${ROOT}.samples/stubs.d.ts`, STUBS]]);
  for (const page of pages) {
    for (const sample of page.samples) {
      // Without an import or export, a file would share its names with the others.
      const module = /^(import|export)\b/m.test(sample.code) ? '' : '\nexport {};\n';
      files.set(folder(page) + sample.file, sample.code + module);
    }
  }

  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    jsx: ts.JsxEmit.ReactJSX,
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    allowJs: true,
    checkJs: true,
    allowImportingTsExtensions: true,
    types: [],
    baseUrl: PACKAGE,
    paths: {
      '@re-runes/core': ['../core/src/index.ts'],
      '@re-runes/core/reactivity': ['../core/src/reactivity.ts'],
      '@re-runes/core/reactivity/window': ['../core/src/window.ts'],
      '@re-runes/core/devtools': ['../core/src/devtools.ts'],
      '@re-runes/core/testing': ['../core/src/testing.ts'],
      '@re-runes/core/runes': ['../core/src/runes.ts'],
      '@re-runes/core/runes/reactivity': ['../core/src/runes-reactivity.ts'],
      '@re-runes/core/runes/reactivity/window': ['../core/src/runes-window.ts'],
      '@re-runes/react': ['src/index.ts'],
      '@re-runes/react/reactivity': ['src/reactivity.ts'],
      '@re-runes/react/query': ['src/query.ts'],
      '@re-runes/react/devtools': ['src/devtools.ts'],
      '@re-runes/react/next/navigation': ['src/next-navigation.ts'],
      '@re-runes/react/eslint': ['src/eslint.ts'],
      '@re-runes/react/next': ['src/next.ts'],
      '@re-runes/react/vite': ['src/vite.ts'],
    },
  };
  const host = ts.createCompilerHost(options);
  const real = { ...host };
  host.fileExists = (file) => files.has(file) || real.fileExists(file);
  host.readFile = (file) => files.get(file) ?? real.readFile(file);
  host.directoryExists = (path) =>
    [...files.keys()].some((file) => file.startsWith(`${path}/`)) || ts.sys.directoryExists(path);
  host.getSourceFile = (file, language, ...rest) => {
    const text = files.get(file);
    return text === undefined
      ? real.getSourceFile(file, language, ...rest)
      : ts.createSourceFile(file, text, language);
  };

  const program = ts.createProgram([...files.keys(), `${PACKAGE}src/node.d.ts`], options, host);
  const found = new Map<string, string[]>();
  for (const diagnostic of ts.getPreEmitDiagnostics(program)) {
    const file = diagnostic.file?.fileName ?? '';
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n  ');
    const line = diagnostic.file && diagnostic.start !== undefined
      ? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line + 1
      : 0;
    found.set(file, [...(found.get(file) ?? []), `line ${line}: ${message}`]);
  }
  return found;
}

/** Compiles a sample with the others of its page around it. */
async function compile(page: Page, sample: Sample): Promise<void> {
  const files = new Map(page.samples.map((other) => [folder(page) + other.file, other.code]));
  const shared = await sharedImports(
    {
      async resolve(specifier, from) {
        if (!specifier.startsWith('.')) return null;
        const base = from.replace(/\/$/, '') + specifier.slice(1);
        return ['', '.ts', '.tsx', '.js'].map((end) => base + end).find((f) => files.has(f)) ?? null;
      },
      read: async (file) => files.get(file)!,
      watch: () => {},
    },
    folder(page) + sample.file,
    sample.code,
  );
  transform(sample.code, folder(page) + sample.file, { marked: shared.size > 0, shared });
}

const diagnostics = typeCheck();

describe.each(pages.filter((page) => page.samples.length > 0))('$name', (page) => {
  test('names its files once', () => {
    const names = page.samples.map((sample) => sample.file);
    expect(names).toEqual([...new Set(names)]);
  });

  test.each(page.samples)('line $line, $file', async (sample) => {
    const errors = diagnostics.get(folder(page) + sample.file) ?? [];
    if (sample.typeError) expect(errors).not.toEqual([]);
    else expect(errors).toEqual([]);

    if (sample.error) await expect(compile(page, sample)).rejects.toThrow(sample.error);
    else await compile(page, sample);
  });
});

test('the checker finds no problem outside the samples', () => {
  const outside = [...diagnostics].filter(([file]) => !file.startsWith(`${ROOT}.samples/`));
  expect(outside).toEqual([]);
});

// Links between pages are also what the website is generated from.
describe('links', () => {
  test.each(pages)('$name', (page) => {
    const here = page.name.includes('/') ? page.name.replace(/\/[^/]*$/, '/') : '';
    const prose = page.text.replace(/^```[\s\S]*?^```/gm, '');
    const broken: string[] = [];
    for (const [, target] of prose.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/.test(target!)) continue;
      const [path, anchor] = target!.split('#');
      const url = new URL(path || page.name.slice(here.length), `file:///${here}`);
      const file = path ? decodeURI(url.pathname.slice(1)) : page.name;
      if (!ts.sys.fileExists(ROOT + file)) broken.push(`${target}: no such file`);
      else if (anchor && !anchors(read(ROOT + file)).includes(anchor)) {
        broken.push(`${target}: no such heading`);
      }
    }
    expect(broken).toEqual([]);
  });
});

/** The ids that GitHub gives headings. */
function anchors(text: string): string[] {
  return [...text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/^#{1,6} +(.+)$/gm)].map(([, title]) =>
    title!
      .toLowerCase()
      .replace(/[^\w\- ]/g, '')
      .replaceAll(' ', '-'),
  );
}
