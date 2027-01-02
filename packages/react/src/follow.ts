// Which imports of a file reach shared state, also through plain `.ts` or `.js`
// files such as a barrel. The transform sees one file at a time, so each bundler
// hookup finds this out first.

import { realpath } from 'node:fs/promises';
import { isAbsolute, posix, win32 } from 'node:path';
import { ownEntry } from '@re-runes/core/vite';
import { exportsOf, type Exports } from './constants.ts';
import { RUNE_FILE, RUNE_IMPORT } from './transform/index.ts';
import { HOOK_NAME, PACKAGE } from './transform/names.ts';

/** What is needed from the bundler. For `scanImportsSync`, nothing of it gives a promise. */
export interface Files {
  /** The file that `specifier` means in a file of `folder`; null if there is none. */
  resolve(specifier: string, folder: string, importer: string): Now<string | null>;
  read(file: string): Now<string>;
  /** Asks for the first file to be rebuilt when `file` changes. */
  watch(file: string): void;
  /** Where a link leads, if it is not for Node's own `realpath` to say. */
  realpath?(file: string): Now<string>;
}

type Now<T> = T | Promise<T>;

/** What a look through imports waits for, one after the other, and gets back: the same code runs with and without promises. */
type Steps<T> = Generator<unknown, T, any>;

async function waited<T>(steps: Steps<T>): Promise<T> {
  let step = steps.next();
  while (!step.done) {
    let value;
    try {
      value = await step.value;
    } catch (error) {
      step = steps.throw(error);
      continue;
    }
    step = steps.next(value);
  }
  return step.value;
}

function atOnce<T>(steps: Steps<T>): T {
  let step = steps.next();
  while (!step.done) step = steps.next(step.value);
  return step.value;
}

/** The same file written as Vite and the scanner write it: slashes, and a lowercase drive. */
export const fileKey = (file: string) =>
  file.replaceAll('\\', '/').replace(/^[A-Za-z]:/, (drive) => drive.toLowerCase());

export const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.mts', '.cjs', '.cts'];

/**
 * The specifier of each static import and re-export, type-only ones aside. A
 * pattern rather than a parser, because it runs on many files, so comments are
 * taken out first: a quote in one would end a match early, and an import in one
 * would count.
 */
const SPECIFIER =
  /(?:^|;)[ \t]*(?:import|export)\b(?!\s+type\s+[\w{*])[^'"`;()=]*?['"]([^'"\n]+)['"]/gm;

/** What a file with shared state is imported as, from outside the app. */
const WINDOW = ['@re-runes/react/reactivity/window', '@re-runes/core/runes/reactivity/window'];

/** Where `bindResource` and `bindPages` are from, and a call of one. */
const REACTIVITY = ['@re-runes/react/reactivity', '@re-runes/core/runes/reactivity'];
const BINDS = /\bbind(?:Resource|Pages)\s*(<[^()]*>)?\s*\(/;
/** The entry that another package has for this one, as `getby.js/re-runes/react`: what it gives makes shared state. */
const FOR_RUNES = /^(@[\w.-]+\/)?[\w.-]+\/re-runes\/react$/;

/** Only plain files in the app are looked into. */
const PLAIN_FILE = /\.[cm]?[jt]s$/;
const PACKAGE_FILE = /[\\/]node_modules[\\/]/;
/** What a bundler makes plain data of. */
const DATA_FILE = /\.(css|pcss|postcss|scss|sass|less|styl|stylus|json)$/;

/**
 * `code` with its comments blanked out. Strings and template literals are kept
 * whole, a backslash escapes what follows (so `/\/*\/` is not a comment), and a
 * quote left open ends with its line, which keeps a regular expression that
 * holds a quote from hiding more than that line.
 */
export function withoutComments(code: string): string {
  let out = '';
  let i = 0;
  while (i < code.length) {
    const char = code[i]!;
    const next = code[i + 1];
    if (char === '/' && next === '/') {
      const end = code.indexOf('\n', i);
      i = end < 0 ? code.length : end;
    } else if (char === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2);
      out += ' ';
      i = end < 0 ? code.length : end + 2;
    } else if (char === '"' || char === "'" || char === '`') {
      let j = i + 1;
      while (j < code.length && code[j] !== char && (char === '`' || code[j] !== '\n')) {
        j += code[j] === '\\' ? 2 : 1;
      }
      out += code.slice(i, j + 1);
      i = j + 1;
    } else if (char === '\\') {
      out += code.slice(i, i + 2);
      i += 2;
    } else {
      out += char;
      i++;
    }
  }
  return out;
}

/**
 * The specifiers of `code`. One like `getby.js/re-runes` gets its framework here
 * too: the code may be as the disk has it, and the transform looks for the name
 * that it gets. What was scanned is kept by its content, so that a barrel that
 * many files import is scanned once, and one that changed is not taken for what
 * it was.
 */
const scanned = new Map<string, string[]>();
function specifiersOf(code: string): string[] {
  let found = scanned.get(code);
  if (!found) {
    // More than an app has: each file may look through all of them.
    if (scanned.size >= 5000) scanned.clear();
    found = [...withoutComments(code).matchAll(SPECIFIER)].map((match) => ownEntry(match[1]!, PACKAGE));
    scanned.set(code, found);
  }
  return found;
}

/** The folder of `file`, which for the root of a drive is the root. */
function folderOf(file: string): string {
  return /^[A-Za-z]:|\\/.test(file) ? win32.dirname(file) : posix.dirname(file);
}

/** Whether `id` can name a file: virtual ids start with `\0` or are not paths at all. */
const onDisk = (id: string) => !id.startsWith('\0') && (isAbsolute(id) || win32.isAbsolute(id));

/** Whether `file` is in an installed package, and not a symlink to a workspace. */
function* inPackage(files: Files, file: string): Steps<boolean> {
  if (!PACKAGE_FILE.test(file)) return false;
  try {
    return PACKAGE_FILE.test(yield (files.realpath ?? realpath)(file));
  } catch {
    return true;
  }
}

/** What the transform is told of the imports of a file (`TransformOptions`). */
export interface Imports {
  shared: Set<string>;
  constants: Map<string, Set<string>>;
}

/**
 * What was resolved and read, for all files of one build: each of them looks through what it imports, which may be all
 * of the app. Whoever keeps one says what changed, before anything is transformed again.
 */
export class Looks {
  private readonly resolved = new Map<string, Now<string | null>>();
  private readonly contents = new Map<string, Now<string>>();

  resolve(files: Files, specifier: string, folder: string, importer: string): Now<string | null> {
    return kept(this.resolved, `${fileKey(importer)}\0${specifier}`, () => files.resolve(specifier, folder, importer));
  }

  read(files: Files, file: string): Now<string> {
    return kept(this.contents, fileKey(file), () => files.read(file));
  }

  /** `file` was written. Any other change, such as a new file or a path in `tsconfig.json`, may resolve imports anew. */
  changed(file: string, event: string): void {
    this.contents.delete(fileKey(file));
    if (event !== 'update' || !EXTENSIONS.some((extension) => file.endsWith(extension))) this.resolved.clear();
    // What it imports is looked up again: no event may have told of a new file there.
    for (const key of this.resolved.keys()) if (key.startsWith(`${fileKey(file)}\0`)) this.resolved.delete(key);
  }
}

/** One that failed or found nothing is not kept: a busy file system, or a file that is there later, which nobody may say. */
function kept<T extends string | null>(all: Map<string, Now<T>>, key: string, make: () => Now<T>): Now<T> {
  if (all.has(key)) return all.get(key)!;
  const made = make();
  if (made === null) return made;
  all.set(key, made);
  if (typeof made === 'object') {
    const forget = () => all.get(key) === made && all.delete(key);
    made.then((found) => found === null && forget(), forget);
  }
  return made;
}

/** Looks through what `code`, found in `file`, imports. */
export function scanImports(files: Files, file: string, code: string, looks?: Looks): Promise<Imports> {
  return waited(scan(files, file, code, looks));
}

/** The same without waiting, for a loader that cannot. */
export function scanImportsSync(files: Files, file: string, code: string, looks?: Looks): Imports {
  return atOnce(scan(files, file, code, looks));
}

function* scan(files: Files, file: string, code: string, looks = new Looks()): Steps<Imports> {
  const watched = new Set<string>();
  const once: Files = {
    resolve: (specifier, folder, importer) => looks.resolve(files, specifier, folder, importer),
    read: (target) => looks.read(files, target),
    realpath: files.realpath,
    watch(target) {
      if (!watched.has(target)) files.watch(target);
      watched.add(target);
    },
  };
  const shared = yield* sharedSteps(once, file, code);
  // Nothing else is rewritten.
  const rewritten = shared.size > 0 || code.includes('re-runes') || code.includes('.rune');
  return { shared, constants: rewritten ? yield* constantSteps(once, file, code) : new Map() };
}

/** One half of `scanImports`: the import paths in `code` that lead to a rune file. */
export const sharedImports = (files: Files, file: string, code: string) => waited(sharedSteps(files, file, code));
/** The other half: by import path, the names there that are plain data. */
export const constantImports = (files: Files, file: string, code: string) => waited(constantSteps(files, file, code));

/** An import with names, type-only ones aside: what stands before `from`, and the path. */
const NAMED = /(?:^|;)[ \t]*import\b(?!\s+type\s+[\w{*])([^'"`;()=]*?)\bfrom\s*['"]([^'"\n]+)['"]/gm;

/** The names of a module that the part of an import before `from` takes. */
function namesIn(clause: string): string[] {
  const [before, braces] = clause.split(/[{}]/) as [string, string?];
  const names = (braces ?? '')
    .split(',')
    .map((one) => one.trim())
    .filter((one) => one && !/^type\s+[\w$]/.test(one))
    .map((one) => one.split(/\s+as\s+/)[0]!);
  if (/^\s*[\w$]/.test(before)) names.push('default');
  return names.filter((name) => !HOOK_NAME.test(name));
}

/**
 * By import path in `code`, the names there that are plain data, as far as their files show it. A name that is not
 * among them may be state, and is read as if it were.
 */
function* constantSteps(files: Files, file: string, code: string): Steps<Map<string, Set<string>>> {
  const found = new Map<string, Set<string>>();
  for (const [, clause, specifier] of withoutComments(code).matchAll(NAMED)) {
    for (const name of namesIn(clause!)) {
      if (!(yield* isConstant(files, file, specifier!, name, new Set()))) continue;
      found.set(specifier!, (found.get(specifier!) ?? new Set()).add(name));
    }
  }
  return found;
}

const parsed = new Map<string, Exports | null>();
/** Null for a file that cannot be parsed: whoever compiles that one says so. Kept by content, as `scanned` is. */
function parsedExports(code: string, file: string): Exports | null {
  const key = `${file.slice(file.lastIndexOf('.'))}\0${code}`;
  let known = parsed.get(key);
  if (known === undefined) {
    try {
      known = exportsOf(code, file);
    } catch {
      known = null;
    }
    if (parsed.size >= 500) parsed.clear();
    parsed.set(key, known);
  }
  return known;
}

/** Whether the export `name` of what `specifier` means in `file` is plain data, also passed on by other files. */
function* isConstant(files: Files, file: string, specifier: string, name: string, seen: Set<string>): Steps<boolean> {
  const target = (yield files.resolve(specifier, folderOf(file), file)) as string | null;
  // Files may pass a name on to each other in a circle.
  if (!target || seen.has(`${target}\0${name}`)) return false;
  seen.add(`${target}\0${name}`);
  if (DATA_FILE.test(target)) return true;
  // An importer is not built again for each change of a rune file.
  if (RUNE_FILE.test(target)) return false;
  if (!PLAIN_FILE.test(target) || !onDisk(target) || (yield* inPackage(files, target))) return false;
  files.watch(target);
  let content: string;
  try {
    content = yield files.read(target);
  } catch {
    // The look for shared state, which reads the same file, reports what is worth it.
    return false;
  }
  // Most files are not worth the parser.
  if (!/\bexport\s*(?:const|default|enum|\{|\*)/.test(content)) return false;
  if (!content.includes(name) && !/\bexport\s*\*/.test(content)) return false;
  const known = parsedExports(content, target);
  if (!known) return false;
  if (known.constants.has(name)) return true;
  const passed = known.passed.get(name);
  if (passed) return yield* isConstant(files, target, passed.specifier, passed.name, seen);
  // A name that the file exports itself is not the one of an `export *`.
  if (name === 'default' || known.own.has(name)) return false;
  for (const star of known.stars) {
    // Whether a data file has the name is not known.
    if (!DATA_FILE.test(star) && (yield* isConstant(files, target, star, name, seen))) return true;
  }
  return false;
}

/** The import paths in `code`, found in `file`, that lead to a rune file. */
function* sharedSteps(files: Files, file: string, code: string): Steps<Set<string>> {
  const shared = new Set<string>();
  for (const specifier of specifiersOf(code)) {
    // Its own `seen`: what another path passed through may be on this one too.
    if (yield* leadsToRune(files, file, specifier, new Set([file]), false)) shared.add(specifier);
  }
  return shared;
}

/**
 * Whether `specifier`, imported by `file`, is a rune file or reaches one through
 * plain files. Every file looked into is watched, also when nothing is found, so
 * that adding an import there rebuilds the first one. The answer is not
 * remembered between calls, only what was resolved and read (`Looks`).
 */
function* leadsToRune(
  files: Files,
  file: string,
  specifier: string,
  seen: Set<string>,
  throughFile = true,
): Steps<boolean> {
  if (RUNE_IMPORT.test(specifier)) return true;
  // The transform knows an import of it. Only what a file passes on is news.
  if (throughFile && WINDOW.includes(specifier)) return true;
  // A plain file that uses such an entry may make state with it, as with `bind(api)`.
  if (throughFile && FOR_RUNES.test(specifier)) return true;
  // Read as this package by the transform, and perhaps not installed beside the file.
  if (/^@re-runes\/core\/runes(\/|$)/.test(specifier)) return false;
  const target = (yield files.resolve(specifier, folderOf(file), file)) as string | null;
  if (!target || seen.has(target) || (yield* inPackage(files, target))) return false;
  seen.add(target);
  if (RUNE_FILE.test(target)) return true;
  if (!PLAIN_FILE.test(target) || !onDisk(target)) return false;

  files.watch(target);
  let content: string;
  try {
    content = yield files.read(target);
  } catch (error) {
    // A module that no file holds, as a plugin's virtual one: it imports no runes.
    // Another failure (a busy file system, no right to read) is not a missing file,
    // and a wrong answer there would compile a component with no error. A bundler's
    // own file system may give an error with no code, which counts as missing.
    const code = (error as { code?: unknown } | null)?.code;
    if (typeof code === 'string' && code !== 'ENOENT' && code !== 'ENOTDIR') throw error;
    return false;
  }
  const specifiers = specifiersOf(content);
  // What `bindResource` or `bindPages` gives makes shared state wherever it is called, and no name says so. A file
  // that binds one is taken for a rune file, and so is what imports it.
  if (specifiers.some((one) => REACTIVITY.includes(one)) && BINDS.test(withoutComments(content))) return true;
  for (const next of specifiers) {
    if (yield* leadsToRune(files, target, next, seen)) return true;
  }
  return false;
}
