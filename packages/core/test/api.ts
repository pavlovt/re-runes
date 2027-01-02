// The public API as `docs/api.md` lists it, compared with what each package exports. Every package's
// `test/api.test.ts` calls `apiTests`. It reads `dist`, so build first.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type TypeScript from 'typescript';
import { describe, expect, test } from 'vitest';

type Kind = 'value' | 'type';

interface Listed {
  section: string;
  /** The names of the `- \`name\`` lines. */
  names: Record<string, Kind>;
  ownUse: string[];
  rules: string[];
  configs: string[];
}

const SECTIONS = ['Public exports', 'Build tools', 'For compiled code only', 'Internal'];
const packages = fileURLToPath(new URL('../../', import.meta.url)).replaceAll('\\', '/');

const spans = (line: string) => [...line.matchAll(/`([^`]+)`/g)].map((match) => match[1]!);
const sorted = <T>(record: Record<string, T>) => Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));

/** The entries the page lists, by specifier. */
export function page(): Map<string, Listed> {
  const entries = new Map<string, Listed>();
  let section = '';
  let current: Listed[] = [];
  const add = (specifier: string) => {
    if (entries.has(specifier)) throw new Error(`docs/api.md lists ${specifier} twice`);
    const listed: Listed = { section, names: {}, ownUse: [], rules: [], configs: [] };
    entries.set(specifier, listed);
    return listed;
  };
  for (const line of readFileSync(`${packages}../docs/api.md`, 'utf8').split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      section = line.slice(3);
      current = [];
    } else if (!SECTIONS.includes(section)) {
      continue;
    } else if (line.startsWith('### ')) {
      current = spans(line).map(add);
    } else if (section === 'Internal') {
      if (line.startsWith('- ')) spans(line).forEach(add);
    } else {
      const name = /^- (type )?`([^`]+)`/.exec(line);
      const list = /^(Own use|Rules|Configs): /.exec(line);
      for (const listed of current) {
        if (name) listed.names[name[2]!] = name[1] ? 'type' : 'value';
        if (list?.[1] === 'Own use') listed.ownUse.push(...spans(line));
        if (list?.[1] === 'Rules') listed.rules.push(...spans(line));
        if (list?.[1] === 'Configs') listed.configs.push(...spans(line));
      }
    }
  }
  return entries;
}

/** Every type file an entry of `exports` names, under any condition. */
function typeFiles(value: unknown): string[] {
  if (typeof value === 'string') return /\.d\.c?ts$/.test(value) ? [value] : [];
  return [...new Set(Object.values(value as object).flatMap(typeFiles))];
}

/** The exports of each file, with what each is: a class that became a type keeps its name. */
function namesOf(ts: typeof TypeScript, files: string[]): Map<string, Record<string, Kind>> {
  const program = ts.createProgram(files, {
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
    skipLibCheck: true,
    noEmit: true,
    types: [],
  });
  const checker = program.getTypeChecker();
  return new Map(
    files.map((file) => {
      const source = checker.getSymbolAtLocation(program.getSourceFile(file)!);
      // An entry that is only imported, as the loader of Node: right if the page lists no name.
      if (!source) return [file, {}];
      const names = checker.getExportsOfModule(source).map((symbol) => {
        const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
        return [symbol.name, target.flags & ts.SymbolFlags.Value ? 'value' : 'type'] as const;
      });
      return [file, sorted<Kind>(Object.fromEntries(names))];
    }),
  );
}

/** `ts` is the TypeScript the package is built with. */
export function apiTests(ts: unknown, name: 'core' | 'transform' | 'react' | 'vue' | 'angular'): void {
  const root = `${packages}${name}/`;
  const listed = page();
  const { exports } = JSON.parse(readFileSync(`${root}package.json`, 'utf8')) as { exports: Record<string, unknown> };
  const entries = Object.entries(exports)
    .filter(([key]) => key !== './package.json')
    .map(([key, value]) => ({ specifier: `@re-runes/${name}${key.slice(1)}`, value }));
  const own = [...listed.keys()].filter((specifier) => `${specifier}/`.startsWith(`@re-runes/${name}/`));

  describe(`docs/api.md and @re-runes/${name}`, () => {
    test('the page lists the entries of package.json, and no other', () => {
      expect(own.sort()).toEqual(entries.map((entry) => entry.specifier).sort());
    });

    const promised = entries.filter((entry) => listed.get(entry.specifier)?.section !== 'Internal');
    const json = promised.filter((entry) => typeof entry.value === 'string');
    const typed = promised.filter((entry) => typeof entry.value !== 'string');

    test.each(json)('$specifier has the listed names', ({ specifier, value }) => {
      const file = JSON.parse(readFileSync(root + (value as string), 'utf8')) as { builders?: object; schematics?: object };
      expect(Object.keys(file.builders ?? file.schematics ?? {}).sort()).toEqual(Object.keys(listed.get(specifier)!.names).sort());
    });

    test.each(typed)('$specifier has the listed names, under every condition', { timeout: 60_000 }, ({ specifier, value }) => {
      const files = typeFiles(value).map((file) => root + file.slice(2));
      for (const file of files) if (!existsSync(file)) throw new Error(`${file} is missing: run npm run build`);
      const { names, ownUse } = listed.get(specifier)!;
      const expected = sorted({ ...names, ...Object.fromEntries(ownUse.map((own) => [own, 'value' as const])) });
      for (const [file, actual] of namesOf(ts as typeof TypeScript, files)) expect(actual, file).toEqual(expected);
    });
  });
}

/**
 * The names that compiled code imports from a re-runes entry under `For compiled code only` must be
 * on the page. In one direction: a name no compiler emits any more stays, older output imports it.
 */
export function compiledNamesTest(name: 'react' | 'vue' | 'angular', outputs: () => string[]): void {
  test(`what compiled code imports from @re-runes/${name} is on docs/api.md`, () => {
    const listed = page();
    const missing = new Set<string>();
    let seen = 0;
    for (const code of outputs()) {
      for (const match of code.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](@re-runes\/[^'"]+)['"]/g)) {
        const entry = listed.get(match[2]!);
        if (entry?.section !== 'For compiled code only') continue;
        for (const part of match[1]!.split(',')) {
          const imported = part.trim().split(/\s+as\s+/)[0]!;
          if (!imported) continue;
          seen++;
          if (!(imported in entry.names)) missing.add(`${match[2]}: ${imported}`);
        }
      }
    }
    expect([...missing]).toEqual([]);
    expect(seen).toBeGreaterThan(10);
  });
}
