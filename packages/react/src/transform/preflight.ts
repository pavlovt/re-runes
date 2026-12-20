// Checks of the imports and exports of a file, made before anything else.

import * as t from '@babel/types';
import { RuneError } from './errors.ts';
import { PACKAGE, REACTIVITY, WINDOW, RUNE_IMPORT, RUNE_FILE } from './names.ts';

/**
 * The plugin looks for shared state behind `.ts` and `.js` files only, so a
 * component importing from a `.tsx` file that passes state on would go stale.
 */
export function refuseReExports(body: t.Statement[], code: string, filename: string): void {
  if (!/\.[jt]sx$/.test(filename) || RUNE_FILE.test(filename)) return;
  const imported = new Set<string>();
  for (const statement of body) {
    if (!t.isImportDeclaration(statement) || !marksTheFile(statement)) continue;
    if (!RUNE_IMPORT.test(statement.source.value)) continue;
    for (const specifier of statement.specifiers) {
      if (!t.isImportSpecifier(specifier) || specifier.importKind !== 'type') {
        imported.add(specifier.local.name);
      }
    }
  }
  const passesOn = (statement: t.Statement): boolean => {
    if (t.isExportDefaultDeclaration(statement)) {
      return t.isIdentifier(statement.declaration) && imported.has(statement.declaration.name);
    }
    if (t.isExportAllDeclaration(statement)) {
      return statement.exportKind !== 'type' && RUNE_IMPORT.test(statement.source.value);
    }
    if (!t.isExportNamedDeclaration(statement) || statement.exportKind === 'type') return false;
    const values = statement.specifiers.filter(
      (s) => !t.isExportSpecifier(s) || s.exportKind !== 'type',
    );
    if (statement.source) return values.length > 0 && RUNE_IMPORT.test(statement.source.value);
    return values.some((s) => t.isExportSpecifier(s) && imported.has(s.local.name));
  };
  const found = body.find(passesOn);
  if (!found) return;
  throw new RuneError(
    'a .tsx or .jsx file cannot pass on what a *.rune file exports, because importers would not ' +
      'see that it is shared state: re-export it from a .ts or .js file, or import it directly',
    found,
    code,
    filename,
  );
}

/** An import that exists at run time, of re-runes or of a file with shared state. */
export function marksTheFile(statement: t.Statement): boolean {
  if (!t.isImportDeclaration(statement) || statement.importKind === 'type') return false;
  const source = statement.source.value;
  if (source !== PACKAGE && source !== REACTIVITY && source !== WINDOW && !RUNE_IMPORT.test(source)) {
    return false;
  }
  return (
    statement.specifiers.length === 0 ||
    statement.specifiers.some((s) => !t.isImportSpecifier(s) || s.importKind !== 'type')
  );
}

/**
 * An import of `@re-runes/react/query` or `/devtools`. It makes no rune, but a rune
 * file that has only that still runs outside any render and is marked so.
 */
export function importsTheRuntime(statement: t.Statement): boolean {
  if (!t.isImportDeclaration(statement) || statement.importKind === 'type') return false;
  const source = statement.source.value;
  if (source !== `${PACKAGE}/query` && source !== `${PACKAGE}/devtools`) return false;
  return (
    statement.specifiers.length === 0 ||
    statement.specifiers.some((s) => !t.isImportSpecifier(s) || s.importKind !== 'type')
  );
}
