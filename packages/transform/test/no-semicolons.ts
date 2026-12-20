// A twin of a compiler for the tests: it compiles every input a second time with the semicolons
// taken off the ends of the lines, and the output has to mean the same as the output of the input
// as it was written. A compiler that edits the text by position can join two statements when it
// does not look at what comes before the place it writes at.
import { parse, type ParserPlugin } from '@babel/parser';
import { expect } from 'vitest';

function pluginsFor(filename: string): ParserPlugin[] {
  const plugins: ParserPlugin[] = ['decorators-legacy', 'decoratorAutoAccessors'];
  if (/\.[cm]?tsx?$/.test(filename)) plugins.push('typescript');
  if (!/\.[cm]?ts$/.test(filename)) plugins.push('jsx');
  return plugins;
}

// What a line that follows a statement can start with, so that the statement goes on without its `;`.
const CONTINUES = new Set(['(', '[', '`', '+', '-', '/', '<', '*', ',', '.', '?.', '=>', '=', '?', ':', '%', '|', '&', '^', 'in']);

interface Tok {
  type: { label: string };
  start: number;
  end: number;
  loc: { start: { line: number }; end: { line: number } };
}

/** The ranges of the heads of `for` statements, whose `;` are not the end of a statement. */
function forHeads(node: unknown, found: [number, number][]): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) forHeads(child, found);
    return;
  }
  const n = node as { type?: string; start?: number; body?: { start: number } };
  if (n.type === 'ForStatement' && typeof n.start === 'number' && n.body) found.push([n.start, n.body.start]);
  for (const [key, value] of Object.entries(n)) if (key !== 'loc' && key !== 'extra') forHeads(value, found);
}

/**
 * `code` without the `;` at the end of a line, where the next line cannot go on from it. Null when
 * the code does not parse, has nothing to take off, or does not read the same without them.
 */
export function withoutSemicolons(code: string, filename: string): string | null {
  const options = { sourceType: 'module', plugins: pluginsFor(filename), tokens: true, sourceFilename: filename } as const;
  let ast;
  try {
    ast = parse(code, options);
  } catch {
    return null;
  }
  const tokens = ast.tokens as unknown as Tok[];
  const heads: [number, number][] = [];
  forHeads(ast.program, heads);
  const cut: Tok[] = [];
  tokens.forEach((token, i) => {
    if (token.type.label !== ';') return;
    if (heads.some(([from, to]) => token.start >= from && token.start < to)) return;
    const next = tokens[i + 1];
    if (next && next.type.label !== 'eof') {
      if (next.loc.start.line === token.loc.end.line) return;
      const text = code.slice(next.start, next.end);
      if (CONTINUES.has(next.type.label) || CONTINUES.has(text) || next.type.label === 'template' || next.type.label === '`') return;
    }
    cut.push(token);
  });
  if (!cut.length) return null;
  let out = code;
  for (const token of cut.reverse()) out = out.slice(0, token.start) + out.slice(token.end);
  // A different reading, or none, means that this input cannot go without its semicolons.
  try {
    if (shape(parse(out, options)) !== shape(ast)) return null;
  } catch {
    return null;
  }
  return out;
}

const NOISE = new Set(['start', 'end', 'loc', 'range', 'extra', 'tokens', 'comments', 'leadingComments', 'trailingComments', 'innerComments', 'errors']);

/** The tree of `code` without its places, comments and empty statements, as a string to compare. */
export function shape(ast: unknown): string {
  return JSON.stringify(ast, function (key, value: unknown) {
    if (NOISE.has(key)) return undefined;
    if (Array.isArray(value)) return value.filter((v) => !(v && (v as { type?: string }).type === 'EmptyStatement'));
    return value;
  });
}

function sameMeaning(a: string, b: string, filename: string): boolean {
  const options = { sourceType: 'module', plugins: pluginsFor(filename) } as const;
  return shape(parse(a, options)) === shape(parse(b, options));
}

type Compile<A extends unknown[]> = (code: string, filename: string, ...rest: A) => { code: string } | null;

/**
 * `compile`, which also runs on the input without its semicolons. It gives back what it gives for
 * the input as written, so that the assertions of a test stay as they are, and it throws when the
 * other output does not parse or does not mean the same. A test whose name matches `except` counts
 * the work of the compiler, which a second run would double: it gets one run only.
 */
export function withTwin<A extends unknown[]>(compile: Compile<A>, except?: RegExp): Compile<A> {
  return (code, filename, ...rest) => {
    const result = compile(code, filename, ...rest);
    const options = rest[0] as { script?: unknown } | undefined;
    // A range of a larger file (a Vue SFC) would have to move with the text.
    if (!result || options?.script) return result;
    if (except?.test(expect.getState().currentTestName ?? '')) return result;
    const bare = withoutSemicolons(code, filename);
    if (bare === null) return result;
    const twin = compile(bare, filename, ...rest);
    if (!twin) throw new Error(`without its semicolons, the input was left alone:\n${bare}`);
    if (!sameMeaning(result.code, twin.code, filename)) {
      throw new Error(`without its semicolons, the output means something else.\n--- input\n${bare}\n--- with\n${result.code}\n--- without\n${twin.code}`);
    }
    return result;
  };
}
