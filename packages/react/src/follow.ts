// Which imports of a file reach shared state, also through plain `.ts` or `.js`
// files such as a barrel. The transform sees one file at a time, so each bundler
// hookup finds this out first.

import { RUNE_FILE, RUNE_IMPORT } from './transform/index.ts';

/** What is needed from the bundler. */
export interface Files {
  /** The file that `specifier` means in a file of `folder`; null if there is none. */
  resolve(specifier: string, folder: string, importer: string): Promise<string | null>;
  read(file: string): Promise<string>;
  /** Asks for the first file to be rebuilt when `file` changes. */
  watch(file: string): void;
}

export const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.mts'];

/**
 * The specifier of each static import and re-export, type-only ones aside. A
 * pattern rather than a parser, because it runs on many files; a match inside a
 * comment only means a component gets a scope it did not need.
 */
const SPECIFIER =
  /(?:^|;)[ \t]*(?:import|export)\b(?!\s+type\s+[\w{*])[^'"`;()=]*?['"]([^'"\n]+)['"]/gm;

/** Only plain files in the app are looked into. */
const PLAIN_FILE = /\.[cm]?[jt]s$/;
const PACKAGE_FILE = /[\\/]node_modules[\\/]/;

/** The import paths in `code`, found in `file`, that lead to a rune file. */
export async function sharedImports(files: Files, file: string, code: string): Promise<Set<string>> {
  const shared = new Set<string>();
  for (const [, specifier] of code.matchAll(SPECIFIER)) {
    // Its own `seen`: what another path passed through may be on this one too.
    if (await leadsToRune(files, file, specifier!, new Set([file]))) shared.add(specifier!);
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
): Promise<boolean> {
  if (RUNE_IMPORT.test(specifier)) return true;
  const folder = file.replace(/[\\/][^\\/]*$/, '');
  const target = await files.resolve(specifier, folder, file);
  if (!target || seen.has(target) || PACKAGE_FILE.test(target)) return false;
  seen.add(target);
  if (RUNE_FILE.test(target)) return true;
  if (!PLAIN_FILE.test(target)) return false;

  files.watch(target);
  const content = await files.read(target);
  for (const [, next] of content.matchAll(SPECIFIER)) {
    if (await leadsToRune(files, target, next!, seen)) return true;
  }
  return false;
}
