// Which exports of a file are plain data, seen from its code. A component reads what it imports through a hook,
// because any import may be state, and React Compiler refuses that in the places where it takes a constant only.
// When in doubt, one is not: a compile error is seen, and a component that no longer follows its state is not.

import * as t from '@babel/types';
import { parseFile } from './transform/index.ts';
import { unwrapTypes } from './transform/syntax.ts';

export interface Exports {
  /** The names whose value is plain data, and can only be that. */
  constants: ReadonlySet<string>;
  /** All the names that the file exports itself: none of them comes from an `export *`. */
  own: ReadonlySet<string>;
  /** The names that are passed on: from which import path, and the name there. */
  passed: ReadonlyMap<string, { specifier: string; name: string }>;
  /** The import paths of each `export *`. */
  stars: readonly string[];
}

/** What an expression gives: no object at all, an object of such values only, or one with objects in it. */
type Kind = 'primitive' | 'flat' | 'deep' | undefined;

/** Methods that give a string, a number or a boolean (`exec` a list of strings), and keep nothing they are called on. */
const READS = new Set(['includes', 'indexOf', 'lastIndexOf', 'join', 'test', 'exec', 'hasOwnProperty']);

const nameOf = (node: t.Identifier | t.StringLiteral) => (t.isIdentifier(node) ? node.name : node.value);

const isWrapper = (node: t.Node) =>
  t.isTSAsExpression(node) ||
  t.isTSSatisfiesExpression(node) ||
  t.isTSNonNullExpression(node) ||
  t.isTSTypeAssertion(node) ||
  t.isParenthesizedExpression(node);

/** The key of `a.key` or `a['key']`; undefined for one that is computed. */
function keyOf(node: t.MemberExpression | t.OptionalMemberExpression): string | undefined {
  if (!node.computed) return t.isIdentifier(node.property) ? node.property.name : undefined;
  return t.isStringLiteral(node.property) || t.isNumericLiteral(node.property) ? String(node.property.value) : undefined;
}

const isMember = (node: t.Node | undefined): node is t.MemberExpression | t.OptionalMemberExpression =>
  t.isMemberExpression(node) || t.isOptionalMemberExpression(node);

/** Whether `node` calls `Object.name` with a name of `names`. */
const callsObject = (node: t.Node, ...names: string[]): node is t.CallExpression =>
  t.isCallExpression(node) &&
  t.isMemberExpression(node.callee, { computed: false }) &&
  t.isIdentifier(node.callee.object, { name: 'Object' }) &&
  t.isIdentifier(node.callee.property) &&
  names.includes(node.callee.property.name);

export function exportsOf(code: string, file: string): Exports {
  const { program } = parseFile(code, file);
  const values = new Map<string, t.Expression>();
  /** The declarations of `values`. */
  const declared = new Set<t.Node>();
  const enums = new Set<string>();
  /** Exported name to local name. */
  const local = new Map<string, string>();
  const passed = new Map<string, { specifier: string; name: string }>();
  const own = new Set<string>();
  const stars: string[] = [];
  const constants = new Set<string>();

  const declare = (node: t.Node | null | undefined) => {
    if (t.isTSEnumDeclaration(node)) enums.add(node.id.name);
    if (!t.isVariableDeclaration(node, { kind: 'const' })) return;
    for (const one of node.declarations) {
      if (!t.isIdentifier(one.id) || !one.init) continue;
      values.set(one.id.name, one.init);
      declared.add(one);
    }
  };
  const exportAs = (name: string, from: string) => {
    own.add(name);
    local.set(name, from);
  };
  for (const node of program.body) {
    if (t.isExportNamedDeclaration(node)) {
      const { declaration } = node;
      declare(declaration);
      if (t.isVariableDeclaration(declaration)) {
        for (const name of Object.keys(t.getBindingIdentifiers(declaration))) exportAs(name, name);
      } else if (declaration && 'id' in declaration && t.isIdentifier(declaration.id)) {
        exportAs(declaration.id.name, declaration.id.name);
      }
      for (const one of node.specifiers) {
        const name = nameOf(one.exported);
        if (!node.source && t.isExportSpecifier(one)) exportAs(name, nameOf(one.local));
        else own.add(name);
        if (node.source && t.isExportSpecifier(one)) {
          passed.set(name, { specifier: node.source.value, name: nameOf(one.local) });
        }
      }
    } else if (t.isExportAllDeclaration(node)) stars.push(node.source.value);
    else declare(node);
  }

  /** The names of objects that something else may write into. Filled below, and empty until then. */
  let escaped: ReadonlySet<string> = new Set();

  // Each node is looked at once, as many names may lead to one. One that is asked for while it is looked at is in a
  // circle, and gives undefined.
  const literals = new Map<t.Node, t.ObjectExpression | undefined>();
  /** The object that `given` is written as, where that is in this file. */
  const literalOf = (given: t.Node): t.ObjectExpression | undefined => {
    if (!literals.has(given)) {
      literals.set(given, undefined);
      literals.set(given, findLiteral(given));
    }
    return literals.get(given);
  };
  const findLiteral = (given: t.Node): t.ObjectExpression | undefined => {
    const node = unwrapTypes(given as t.Expression);
    if (t.isObjectExpression(node)) return node;
    if (callsObject(node, 'freeze') && node.arguments[0]) return literalOf(node.arguments[0]);
    if (isMember(node)) {
      const held = heldAt(node);
      return held && literalOf(held);
    }
    const value = t.isIdentifier(node) ? values.get(node.name) : undefined;
    return value && literalOf(value);
  };

  const indexed = new Map<t.ObjectExpression, Map<string, t.Node>>();
  /** What `literal` has by key; nothing when a part of it is not certain. */
  const propertiesOf = (literal: t.ObjectExpression) => {
    let known = indexed.get(literal);
    if (known) return known;
    indexed.set(literal, (known = new Map()));
    for (const one of literal.properties) {
      if (!t.isObjectProperty(one) || one.computed) {
        known.clear();
        break;
      }
      const name = t.isIdentifier(one.key) ? one.key.name : 'value' in one.key ? String(one.key.value) : undefined;
      if (name !== undefined) known.set(name, one.value);
    }
    return known;
  };

  /** What the object literal behind `a` in `a.key` has there. Undefined when that is not certain. */
  const heldAt = (node: t.MemberExpression | t.OptionalMemberExpression) => {
    const key = keyOf(node);
    const literal = key === undefined ? undefined : literalOf(node.object);
    return literal && propertiesOf(literal).get(key!);
  };

  /** What `kindOf` found, by its `held`: for the look for what escapes, and new after it. */
  let kinds = { held: new Map<t.Node, Kind>(), bare: new Map<t.Node, Kind>() };
  /**
   * What `given` gives; undefined when that may be anything. In an object (`held`) an empty place may be anything:
   * `{ cart: null }` or `{}` may be there to have state put into it.
   */
  const kindOf = (given: t.Node | null | undefined, held: boolean): Kind => {
    if (!t.isExpression(given)) return undefined;
    const known = held ? kinds.held : kinds.bare;
    if (!known.has(given)) {
      known.set(given, undefined);
      known.set(given, findKind(given, held));
    }
    return known.get(given);
  };
  const findKind = (given: t.Expression, held: boolean): Kind => {
    const node = unwrapTypes(given);
    if (t.isNullLiteral(node)) return held ? undefined : 'primitive';
    if (t.isRegExpLiteral(node)) return 'flat';
    // These give a string, a number or a boolean, whatever is in them.
    if (t.isLiteral(node) || t.isBinaryExpression(node)) return 'primitive';
    if (t.isUnaryExpression(node)) return node.operator === 'void' && held ? undefined : 'primitive';
    if (t.isLogicalExpression(node)) return either(kindOf(node.left, held), kindOf(node.right, held));
    if (t.isConditionalExpression(node)) {
      return either(kindOf(node.consequent, held), kindOf(node.alternate, held));
    }
    if (t.isArrayExpression(node) || t.isObjectExpression(node)) {
      const all = t.isArrayExpression(node) ? node.elements : node.properties;
      let kind: Kind = all.length > 0 ? 'flat' : undefined;
      for (const one of all) {
        const inside = kindOf(
          t.isSpreadElement(one) ? one.argument : t.isObjectProperty(one) ? one.value : one,
          true,
        );
        // Spread, an object of plain values gives those.
        const plain = inside === 'primitive' || (inside === 'flat' && t.isSpreadElement(one));
        kind = either(kind, plain ? 'flat' : inside && 'deep');
      }
      return kind;
    }
    if (t.isIdentifier(node)) {
      const { name } = node;
      const kind = enums.has(name) ? 'flat' : kindOf(values.get(name), held);
      return kind !== 'primitive' && escaped.has(name) ? undefined : kind;
    }
    if (isMember(node)) {
      const { object } = node;
      if (
        t.isMemberExpression(object, { computed: false }) &&
        t.isIdentifier(object.object, { name: 'process' }) &&
        t.isIdentifier(object.property, { name: 'env' })
      ) {
        return 'primitive';
      }
      const kind = kindOf(object, held);
      const key = keyOf(node);
      if (kind === undefined || kind === 'primitive') return undefined;
      // A method, which may write.
      if (key !== undefined && key !== 'length' && (key in [] || key in /a/)) return undefined;
      if (kind === 'flat') return 'primitive';
      const inside = heldAt(node);
      return inside ? kindOf(inside, held) : 'deep';
    }
    return callsObject(node, 'freeze') ? kindOf(node.arguments[0], held) : undefined;
  };

  escaped = escapedIn(program, values, declared, enums, (node) => kindOf(node, false));
  kinds = { held: new Map(), bare: new Map() };

  const isConstant = (node: t.Node) => kindOf(node, false) !== undefined;
  for (const [name, from] of local) if (isConstant(t.identifier(from))) constants.add(name);
  for (const node of program.body) {
    if (t.isExportDefaultDeclaration(node) && isConstant(node.declaration)) constants.add('default');
  }
  return { constants, own, passed, stars };
}

/** The kind of a value that is one of the two. */
function either(a: Kind, b: Kind): Kind {
  if (!a || !b) return undefined;
  if (a === b) return a;
  return a === 'deep' || b === 'deep' ? 'deep' : 'flat';
}

/**
 * The names of `values` and `enums` that `program` does more with than read what is in them: from there anything may
 * write into the object. Each use has to be one that is known to be harmless. A name in an inner scope that is the
 * same counts as a use too.
 */
function escapedIn(
  program: t.Program,
  values: ReadonlyMap<string, t.Expression>,
  declared: ReadonlySet<t.Node>,
  enums: ReadonlySet<string>,
  kindOf: (node: t.Node) => Kind,
): Set<string> {
  const escaped = new Set<string>();
  /** For the name of a constant, the names of the objects that are in it. */
  const holds = new Map<string, Set<string>>();
  /** From the program to the node that is looked at. */
  const path: t.Node[] = [];

  /** Whether the use of `name` at the end of `path` only reads. */
  const isRead = (name: string): boolean => {
    let node = path[path.length - 1]!;
    for (let i = path.length - 2; i >= 0; i--) {
      const parent = path[i]!;
      if (isWrapper(parent) || (callsObject(parent, 'freeze') && parent.arguments[0] === node)) {
        node = parent;
        continue;
      }
      if (isTarget(node, parent, path[i - 1])) return false;
      const kind = kindOf(node);
      if (kind === 'primitive') return true;
      if (isMember(parent) && parent.object === node) {
        const call = path[i - 1];
        const key = keyOf(parent);
        if (t.isCallExpression(call) && call.callee === parent) return key !== undefined && READS.has(key);
        node = parent;
        continue;
      }
      // Used as a key, compared, or asked for its truth.
      if (isMember(parent) || t.isBinaryExpression(parent) || t.isUnaryExpression(parent)) return true;
      if (t.isTemplateLiteral(parent) || t.isIfStatement(parent) || t.isForInStatement(parent)) return true;
      // `Object.freeze(X);` alone.
      if (t.isExpressionStatement(parent)) return true;
      if (t.isConditionalExpression(parent) && parent.test === node) return true;
      if (t.isObjectProperty(parent) && parent.key === node) return true;
      // A copy, or a list of what is in it.
      if (kind === 'flat' && (t.isSpreadElement(parent) || callsObject(parent, 'values', 'entries'))) return true;
      if (callsObject(parent, 'keys')) return true;
      if (t.isExportDefaultDeclaration(parent) || t.isExportSpecifier(parent)) return true;
      if (t.isVariableDeclarator(parent) && declared.has(parent)) {
        const holder = (parent.id as t.Identifier).name;
        holds.set(holder, (holds.get(holder) ?? new Set()).add(name));
        return true;
      }
      const isPart =
        t.isObjectProperty(parent) ||
        t.isObjectExpression(parent) ||
        t.isArrayExpression(parent) ||
        t.isSpreadElement(parent) ||
        t.isConditionalExpression(parent) ||
        t.isLogicalExpression(parent);
      if (!isPart) return false;
      node = parent;
    }
    return false;
  };

  const visit = (node: t.Node) => {
    // A type is gone when the code runs.
    if (t.isTSType(node) || t.isTSTypeAnnotation(node) || t.isTSTypeParameterInstantiation(node)) return;
    if (t.isTSTypeAliasDeclaration(node) || t.isTSInterfaceDeclaration(node)) return;
    if (t.isTSModuleDeclaration(node) && t.isIdentifier(node.id)) escaped.add(node.id.name);
    const parent = path[path.length - 1];
    path.push(node);
    if (t.isIdentifier(node) && (values.has(node.name) || enums.has(node.name)) && !escaped.has(node.name)) {
      const isUse = parent && !t.isTSEnumDeclaration(parent) && t.isReferenced(node, parent, path[path.length - 3]);
      if (isUse && !isRead(node.name)) escaped.add(node.name);
    }
    for (const key of t.VISITOR_KEYS[node.type] ?? []) {
      const child = (node as unknown as Record<string, t.Node | (t.Node | null)[] | null | undefined>)[key];
      for (const one of Array.isArray(child) ? child : [child]) if (one) visit(one);
    }
    path.pop();
  };
  visit(program);

  // Whoever has an object has what is in it.
  for (const name of escaped) for (const inside of holds.get(name) ?? []) escaped.add(inside);
  // Nothing can write into these.
  for (const [name, value] of values) {
    const node = unwrapTypes(value);
    if (!callsObject(node, 'freeze') || !node.arguments[0]) continue;
    const frozen = unwrapTypes(node.arguments[0] as t.Expression);
    if ((t.isObjectExpression(frozen) || t.isArrayExpression(frozen)) && kindOf(frozen) === 'flat') escaped.delete(name);
  }
  return escaped;
}

/** Whether `parent` writes to `node`, or calls it. */
function isTarget(node: t.Node, parent: t.Node, above: t.Node | undefined): boolean {
  if (t.isAssignmentExpression(parent) || t.isAssignmentPattern(parent) || t.isForXStatement(parent)) {
    return parent.left === node;
  }
  if (t.isCallExpression(parent) || t.isOptionalCallExpression(parent) || t.isNewExpression(parent)) {
    return parent.callee === node;
  }
  if (t.isTaggedTemplateExpression(parent)) return parent.tag === node;
  if (t.isUnaryExpression(parent)) return parent.operator === 'delete';
  if (t.isObjectProperty(parent)) return parent.value === node && t.isObjectPattern(above);
  return t.isUpdateExpression(parent) || t.isArrayPattern(parent) || t.isRestElement(parent);
}
