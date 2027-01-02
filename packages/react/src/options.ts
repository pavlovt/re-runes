// The options of the plugin: which files of the app it compiles.

import { posix } from 'node:path';

/** A regular expression for the path, or a path from the project's folder, also of a folder and with `*`, `**` and `{a,b}`. */
type Pattern = string | RegExp;

export interface Options {
  /** Compile only these files. */
  include?: Pattern | readonly Pattern[];
  /** Leave these files as they are. Runes do not work in them, and their components do not follow shared state. */
  exclude?: Pattern | readonly Pattern[];
}

/** The same options where only plain data is taken, as by a loader of Turbopack. */
export interface PlainOptions {
  include?: [source: string, flags: string][];
  exclude?: [source: string, flags: string][];
}

const slashes = (path: string) => path.replaceAll('\\', '/');

/** A path with `*`, `**`, `?` and `{a,b}` as the source of a regular expression. A folder stands for all that is in it. */
function pathSource(path: string, root: string): string {
  let written = slashes(path);
  if (!/^(\/|[A-Za-z]:\/|\*\*)/.test(written)) written = `${slashes(root)}/${written}`;
  // `..` and `.` are of the path that is written, and no file has them in its own.
  written = posix.normalize(written).replace(/\/$/, '');
  let depth = 0;
  const source = written.replace(/\*\*\/|\*\*|\*|\?|[{},]|[.+^$()|[\]\\]/g, (found) => {
    if (found === '**/') return '(?:.*/)?';
    if (found === '**') return '.*';
    if (found === '*') return '[^/]*';
    if (found === '?') return '[^/]';
    if (found === '{') return depth++, '(?:';
    if (found === '}' && depth > 0) return depth--, ')';
    if (found === ',' && depth > 0) return '|';
    return found === ',' ? found : `\\${found}`;
  });
  if (depth) throw new Error(`re-runes: a path of \`include\` or \`exclude\` has a \`{\` with no \`}\`: ${path}`);
  return `^${source}(?:/|$)`;
}

export function plainOptions(options: Options | undefined, root = process.cwd()): PlainOptions {
  const plain: PlainOptions = {};
  for (const name of ['include', 'exclude'] as const) {
    const given = options?.[name];
    if (given === undefined) continue;
    plain[name] = [given].flat().map((pattern: unknown) => {
      if (pattern instanceof RegExp) return [pattern.source, pattern.flags.replace(/[gy]/g, '')];
      // Windows writes the drive, and finds a file, in either case.
      if (typeof pattern === 'string' && pattern) return [pathSource(pattern, root), process.platform === 'win32' ? 'i' : ''];
      throw new Error(`re-runes: \`${name}\` takes a path, a regular expression, or a list of them.`);
    });
  }
  return plain;
}

/** Whether a file is one to compile, given its path in any spelling. */
export function fileFilter({ include, exclude }: PlainOptions = {}): (file: string) => boolean {
  const any = (list: [string, string][]) => {
    const patterns = list.map(([source, flags]) => new RegExp(source, flags));
    return (file: string) => patterns.some((pattern) => pattern.test(file));
  };
  const wanted = include ? any(include) : () => true;
  const unwanted = exclude ? any(exclude) : () => false;
  return (file) => wanted(slashes(file)) && !unwanted(slashes(file));
}
