// Which imports of a file reach shared state, also through plain `.ts` or `.js`
// files such as a barrel. The transform sees one file at a time, so each bundler
// hookup finds this out first.

import { realpath } from 'node:fs/promises';
import { isAbsolute, posix, win32 } from 'node:path';
import { ownEntry } from '@re-runes/core/vite';
import { RUNE_FILE, RUNE_IMPORT } from './transform/index.ts';
import { PACKAGE } from './transform/names.ts';

/** What is needed from the bundler. */
export interface Files {
  /** The file that `specifier` means in a file of `folder`; null if there is none. */
  resolve(specifier: string, folder: string, importer: string): Promise<string | null>;
  read(file: string): Promise<string>;
  /** Asks for the first file to be rebuilt when `file` changes. */
  watch(file: string): void;
}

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
/** The entry that another package has for this one, as `torioki/re-runes/react`: what it gives makes shared state. */
const FOR_RUNES = /^(@[\w.-]+\/)?[\w.-]+\/re-runes\/react$/;

/** Only plain files in the app are looked into. */
const PLAIN_FILE = /\.[cm]?[jt]s$/;
const PACKAGE_FILE = /[\\/]node_modules[\\/]/;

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
 * The specifiers of `code`. One like `torioki/re-runes` gets its framework here
 * too: the code may be as the disk has it, and the transform looks for the name
 * that it gets. What was scanned is kept by its content, so that a barrel that
 * many files import is scanned once, and one that changed is not taken for what
 * it was.
 */
const scanned = new Map<string, string[]>();
function specifiersOf(code: string): string[] {
  let found = scanned.get(code);
  if (!found) {
    if (scanned.size >= 500) scanned.clear();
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
async function inPackage(file: string): Promise<boolean> {
  if (!PACKAGE_FILE.test(file)) return false;
  try {
    return PACKAGE_FILE.test(await realpath(file));
  } catch {
    return true;
  }
}

/** The import paths in `code`, found in `file`, that lead to a rune file. */
export async function sharedImports(files: Files, file: string, code: string): Promise<Set<string>> {
  const shared = new Set<string>();
  for (const specifier of specifiersOf(code)) {
    // Its own `seen`: what another path passed through may be on this one too.
    if (await leadsToRune(files, file, specifier, new Set([file]), false)) shared.add(specifier);
  }
  return shared;
}

/**
 * Whether `specifier`, imported by `file`, is a rune file or reaches one through
 * plain files. Every file looked into is watched, also when nothing is found, so
 * that adding an import there rebuilds the first one. Nothing is remembered
 * between calls: bundlers cache what they transform.
 */
async function leadsToRune(
  files: Files,
  file: string,
  specifier: string,
  seen: Set<string>,
  throughFile = true,
): Promise<boolean> {
  if (RUNE_IMPORT.test(specifier)) return true;
  // The transform knows an import of it. Only what a file passes on is news.
  if (throughFile && WINDOW.includes(specifier)) return true;
  // A plain file that uses such an entry may make state with it, as with `bind(api)`.
  if (throughFile && FOR_RUNES.test(specifier)) return true;
  // Read as this package by the transform, and perhaps not installed beside the file.
  if (/^@re-runes\/core\/runes(\/|$)/.test(specifier)) return false;
  const target = await files.resolve(specifier, folderOf(file), file);
  if (!target || seen.has(target) || (await inPackage(target))) return false;
  seen.add(target);
  if (RUNE_FILE.test(target)) return true;
  if (!PLAIN_FILE.test(target) || !onDisk(target)) return false;

  files.watch(target);
  let content: string;
  try {
    content = await files.read(target);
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
  if (BINDS.test(withoutComments(content)) && specifiers.some((one) => REACTIVITY.includes(one))) return true;
  for (const next of specifiers) {
    if (await leadsToRune(files, target, next, seen)) return true;
  }
  return false;
}
