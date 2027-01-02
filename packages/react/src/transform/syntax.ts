// Helpers about syntax: questions about nodes and bindings that do not depend on
// what the transform has collected so far.

import type { Binding, NodePath, Scope } from '@babel/traverse';
import * as t from '@babel/types';
import { HOOK_NAME, COMPONENT_NAME } from './names.ts';
import type { KeysRead, KnownKey, Unit } from './types.ts';

/** Gives a new node the position of the one it stands for, for source maps. */
export function located<T extends t.Node>(node: T, from: t.Node): T {
  node.loc = from.loc;
  return node;
}

export function isTypeWrapper(node: t.Node): boolean {
  return (
    t.isTSAsExpression(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isTSNonNullExpression(node) ||
    t.isTSTypeAssertion(node)
  );
}

export function unwrapTypes(node: t.Node): t.Node {
  return isTypeWrapper(node) ? unwrapTypes((node as t.TSAsExpression).expression) : node;
}

export function unwrapTypeParent(path: NodePath): NodePath {
  let current = path;
  while (
    current.parentPath &&
    isTypeWrapper(current.parentPath.node) &&
    current.key === 'expression'
  ) {
    current = current.parentPath;
  }
  return current;
}

export function unwrapTypeChild(path: NodePath): NodePath {
  let current = path;
  while (current.node && isTypeWrapper(current.node)) {
    current = current.get('expression') as NodePath;
  }
  return current;
}

export function isCall(path: NodePath): boolean {
  const parent = path.parentPath;
  return (
    path.key === 'callee' &&
    !!parent &&
    (parent.isCallExpression() || parent.isOptionalCallExpression())
  );
}

export function collectNames(root: NodePath): Set<string> {
  const names = new Set<string>();
  const addScope = (scope: Scope) => {
    for (const name of Object.keys(scope.bindings)) names.add(name);
    for (const name of Object.keys(scope.references)) names.add(name);
    for (const name of Object.keys(scope.globals)) names.add(name);
  };
  addScope(root.scope);
  root.traverse({
    Scopable: (p) => addScope(p.scope),
    Identifier: (p) => {
      const path = p as NodePath;
      if (path.isReferencedIdentifier() || path.isBindingIdentifier()) names.add(p.node.name);
    },
    JSXIdentifier: (p) => {
      const path = p as NodePath;
      if (path.isReferencedIdentifier() || path.isBindingIdentifier()) names.add(p.node.name);
    },
  });
  return names;
}

export function collectLocalNames(fn: NodePath<t.Function>): Set<string> {
  const names = new Set<string>();
  const addBindings = (scope: Scope) => {
    for (const name of Object.keys(scope.bindings)) names.add(name);
  };
  addBindings(fn.scope);
  fn.traverse({
    Scopable: (p) => addBindings(p.scope),
    Identifier: (p) => {
      const path = p as NodePath;
      if (path.isReferencedIdentifier() || path.isBindingIdentifier()) names.add(p.node.name);
    },
    JSXIdentifier: (p) => {
      const path = p as NodePath;
      if (path.isReferencedIdentifier() || path.isBindingIdentifier()) names.add(p.node.name);
    },
  });
  return names;
}

export function inTypePosition(path: NodePath): boolean {
  return path.findParent((p) => p.isTSType()) !== null;
}

/**
 * Whether this runs when the module does: not inside a function, nor in the
 * field of a class that is made later. A static field and a static block do.
 */
export function atModuleLevel(path: NodePath): boolean {
  for (let p = path.parentPath; p; p = p.parentPath) {
    if (p.isFunction()) {
      // A function called where it stands runs with the module.
      const call = p.parentPath;
      if (p.key === 'callee' && call && (call.isCallExpression() || call.isOptionalCallExpression())) continue;
      return false;
    }
    if (
      (p.isClassProperty() || p.isClassPrivateProperty() || p.isClassAccessorProperty()) &&
      !p.node.static
    ) {
      return false;
    }
  }
  return true;
}

export function isExportReference(path: NodePath): boolean {
  return path.isExportDeclaration() || (path.parentPath?.isExportSpecifier() ?? false);
}

function isTypeExport(path: NodePath): boolean {
  const parent = path.parentPath;
  if (parent?.isExportSpecifier()) {
    return (
      parent.node.exportKind === 'type' ||
      (parent.parentPath.isExportNamedDeclaration() && parent.parentPath.node.exportKind === 'type')
    );
  }
  if (path.isExportNamedDeclaration()) return path.node.exportKind === 'type';
  return false;
}

export function isExported(binding: Binding): boolean {
  return (
    binding.path.parentPath?.parentPath?.isExportNamedDeclaration() === true ||
    binding.referencePaths.some(
      (path) =>
        !isTypeExport(path) &&
        (isExportReference(path) || path.parentPath?.isExportDefaultDeclaration() === true),
    )
  );
}

/** `extends Component` or `PureComponent`, with or without `React.`. */
export function isReactClass(node: t.Class): boolean {
  let base = node.superClass;
  if (t.isMemberExpression(base)) base = base.property as t.Expression;
  return t.isIdentifier(base) && (base.name === 'Component' || base.name === 'PureComponent');
}

/** A module binding that cannot be reactive state. */
export function isPlainlyConstant(binding: Binding): boolean {
  const { path } = binding;
  if (path.isFunctionDeclaration() || path.isClassDeclaration() || path.isTSEnumDeclaration()) {
    return true;
  }
  if (!path.isVariableDeclarator() || !path.node.init) return false;
  const init = unwrapTypes(path.node.init);
  return t.isFunction(init) || t.isClass(init) || (t.isLiteral(init) && !t.isTemplateLiteral(init));
}

/**
 * Whether evaluating `node` calls a function or a constructor. Not if one of the
 * calls is a hook, which has to run on every render.
 */
export function callsSomething(node: t.Node): boolean {
  let calls = false;
  let hooks = false;
  const visit = (current: t.Node): void => {
    if (t.isFunction(current) || t.isClass(current)) return;
    const callee =
      t.isCallExpression(current) || t.isOptionalCallExpression(current) || t.isNewExpression(current)
        ? current.callee
        : t.isTaggedTemplateExpression(current)
          ? current.tag
          : null;
    if (callee) {
      calls = true;
      const unwrapped = unwrapTypes(callee);
      const name =
        t.isMemberExpression(unwrapped) || t.isOptionalMemberExpression(unwrapped)
          ? unwrapTypes(unwrapped.property)
          : unwrapped;
      if (t.isIdentifier(name) && (name.name === 'use' || HOOK_NAME.test(name.name))) hooks = true;
    }
    for (const key of t.VISITOR_KEYS[current.type] ?? []) {
      const child = (current as unknown as Record<string, t.Node | (t.Node | null)[] | null>)[key];
      for (const each of Array.isArray(child) ? child : [child]) if (each) visit(each);
    }
  };
  visit(node);
  return calls && !hooks;
}

export function memberName(node: t.Node): string | null {
  const { computed } = node as t.ClassProperty;
  const key = (node as t.ClassProperty).key as t.Node | undefined;
  if (!key || computed) return null;
  if (t.isPrivateName(key)) return `#${key.id.name}`;
  return t.isIdentifier(key) ? key.name : t.isStringLiteral(key) ? key.value : null;
}

/** Every `something.#name` that means the `#name` of this class. */
export function privateUses(owner: NodePath<t.Class>, name: string): NodePath[] {
  const found: NodePath[] = [];
  const add = (path: NodePath) => {
    const { property } = path.node as t.MemberExpression;
    if (t.isPrivateName(property) && (property as t.PrivateName).id.name === name) found.push(path);
  };
  owner.traverse({
    // A class inside may have its own.
    Class: (inner) => {
      if (inner.node.body.body.some((m) => memberName(m) === `#${name}`)) inner.skip();
    },
    MemberExpression: add,
    OptionalMemberExpression: add,
  });
  return found;
}

/** The assignments and updates in a class of `this.name`, or of `#name`. */
export function writesIn(owner: NodePath<t.Class>, name: string, isPrivate: boolean): NodePath[] {
  const written = (path: NodePath) => {
    const outer = unwrapTypeParent(path);
    const parent = outer.parentPath!;
    return parent.isUpdateExpression()
      ? parent
      : outer.key === 'left' && parent.isAssignmentExpression()
        ? parent
        : null;
  };
  let uses: NodePath[];
  if (isPrivate) {
    uses = privateUses(owner, name);
  } else {
    uses = [];
    owner.traverse({
      MemberExpression: (path) => {
        const { object, property, computed } = path.node;
        if (computed || !t.isThisExpression(object)) return;
        if (t.isIdentifier(property) && property.name === name) uses.push(path);
      },
    });
  }
  return uses.flatMap((path) => written(path) ?? []);
}

export function privateNames(node: t.Class): Set<string> {
  const names = new Set<string>();
  t.traverseFast(node, (inner) => {
    const found = inner as t.Node;
    if (t.isPrivateName(found)) names.add(found.id.name);
  });
  return names;
}

/** `this`, a variable or properties of one: the same object each time. */
export function isPlainReference(node: t.Node): boolean {
  const bare = unwrapTypes(node);
  if (t.isThisExpression(bare) || t.isIdentifier(bare)) return true;
  return t.isMemberExpression(bare) && !bare.computed && isPlainReference(bare.object);
}

/** Written by destructuring or by a for loop. */
export function isPatternTarget(path: NodePath): boolean {
  const outer = unwrapTypeParent(path);
  const parent = outer.parentPath!;
  return (
    parent.isArrayPattern() ||
    parent.isRestElement() ||
    (parent.isAssignmentPattern() && outer.key === 'left') ||
    (parent.isObjectProperty() && outer.key === 'value' && parent.parentPath.isObjectPattern()) ||
    ((parent.isForOfStatement() || parent.isForInStatement()) && outer.key === 'left')
  );
}

/** The function that a never-reassigned local name stands for, if it does. */
export function localFunction(binding: Binding): NodePath | null {
  const { path } = binding;
  if (binding.constantViolations.length > 0) return null;
  if (path.isFunctionDeclaration()) return path;
  if (!path.isVariableDeclarator() || !t.isIdentifier(path.node.id)) return null;
  const init = path.get('init') as NodePath;
  if (!init.node) return null;
  const unwrapped = unwrapTypeChild(init);
  return unwrapped.isArrowFunctionExpression() || unwrapped.isFunctionExpression() ? unwrapped : null;
}

/**
 * Whether the value of a name can be a new object on every render: it is built
 * there, by a literal, a call, a rest element or a default. What a hook returns
 * or a prop holds is compared as React compares it.
 */
export function madeInRender(binding: Binding): boolean {
  const { path } = binding;
  const declarator = path.isVariableDeclarator() ? path.node : undefined;
  const init = declarator?.init;
  if (declarator && binding.constantViolations.length > 0) return true;
  if (declarator && t.isIdentifier(declarator.id)) return !!init && makesNew(init);
  // A pattern, of a declaration or a parameter.
  let found = !!init && makesNew(init);
  t.traverseFast(declarator ? declarator.id : path.node, (node) => {
    if (t.isRestElement(node) && node.argument === binding.identifier) found = true;
    if (t.isAssignmentPattern(node) && node.left === binding.identifier && makesNew(node.right)) found = true;
  });
  return found;
}

/** Not a name, a property of one, or an expression that gives a primitive. */
function makesNew(node: t.Expression): boolean {
  const bare = unwrapTypes(node) as t.Expression;
  if (t.isMemberExpression(bare) || t.isOptionalMemberExpression(bare)) return makesNew(bare.object as t.Expression);
  if (t.isIdentifier(bare) || t.isThisExpression(bare)) return false;
  if (t.isCallExpression(bare) || t.isOptionalCallExpression(bare)) {
    const callee = unwrapTypes(bare.callee);
    const name =
      t.isMemberExpression(callee) || t.isOptionalMemberExpression(callee)
        ? unwrapTypes(callee.property)
        : callee;
    return !(t.isIdentifier(name) && (name.name === 'use' || HOOK_NAME.test(name.name)));
  }
  // `a ?? b` and `c ? a : b` give one of the two.
  if (t.isLogicalExpression(bare)) return makesNew(bare.left) || makesNew(bare.right);
  if (t.isConditionalExpression(bare)) return makesNew(bare.consequent) || makesNew(bare.alternate);
  if (t.isUnaryExpression(bare) || t.isBinaryExpression(bare) || t.isTemplateLiteral(bare)) return false;
  return !t.isLiteral(bare) || t.isRegExpLiteral(bare);
}

/**
 * The names in `a.b.c` as far as it makes a dependency, starting at the
 * reference to `a`. It stops before `.current`, which is not for deps.
 */
export function pathRead(binding: Binding, reference: NodePath): string[] {
  const names = [binding.identifier.name];
  let path = unwrapTypeParent(reference);
  for (;;) {
    const parent = path.parentPath!;
    if (!parent.isMemberExpression() && !parent.isOptionalMemberExpression()) break;
    const { property, computed } = parent.node;
    if (path.key !== 'object' || computed || !t.isIdentifier(property)) break;
    if (property.name === 'current') break;
    names.push(property.name);
    path = unwrapTypeParent(parent);
  }
  // A method can be the same for every value, as `items.map` is, and what is
  // written to need not be read: both depend on the object.
  const parent = path.parentPath!;
  const called =
    path.key === 'callee' &&
    (parent.isCallExpression() || parent.isOptionalCallExpression() || parent.isNewExpression());
  const written =
    (path.key === 'left' && parent.isAssignmentExpression()) ||
    parent.isUpdateExpression() ||
    parent.isUnaryExpression({ operator: 'delete' });
  const tag = path.key === 'tag' && parent.isTaggedTemplateExpression();
  if (names.length > 1 && (called || written || tag)) names.pop();
  return names;
}

/** `a?.b?.c` for the names that `pathRead` gives. */
export function memberPath(names: string[]): t.Expression {
  return names
    .slice(1)
    .reduce<t.Expression>(
      (object, name) => t.optionalMemberExpression(object, t.identifier(name), false, true),
      t.identifier(names[0]!),
    );
}

export function containsJsx(path: NodePath): boolean {
  let found = false;
  path.traverse({
    JSX(inner) {
      found = true;
      inner.stop();
    },
  });
  return found;
}

export function inParameters(path: NodePath, fn: NodePath<t.Function>): boolean {
  return path.findParent((p) => p.parentPath === fn && p.listKey === 'params') !== null ||
    (path.parentPath === fn && path.listKey === 'params');
}

export function returns(node: t.Node): boolean {
  if (t.isReturnStatement(node)) return true;
  if (t.isFunction(node) || t.isClass(node)) return false;
  return (t.VISITOR_KEYS[node.type] ?? []).some((key) => {
    const child = (node as unknown as Record<string, t.Node | t.Node[] | null>)[key];
    return Array.isArray(child) ? child.some((c) => c && returns(c)) : !!child && returns(child);
  });
}

/**
 * Notes which keys of a module binding this reference reads. A read inside an
 * event handler (`onClick={() => …}`) does not count: it is not part of rendering.
 */
export function addKeys(unit: Unit, binding: Binding, path: NodePath, isState: (binding: Binding) => boolean): void {
  const known = unit.keys.get(binding);
  if (known === null) return;
  const keys = known ?? { names: new Set(), computed: [], asked: [] };
  unit.keys.set(binding, readKeys(path, keys, (key) => knownKey(key, unit, isState)) ? keys : null);
}

const addKey = (to: KnownKey[], key: KnownKey) => {
  if (!to.some((one) => t.isNodesEquivalent(one.node, key.node))) to.push(key);
};

/** Adds the keys that a reference reads. False when it may read any. */
function readKeys(path: NodePath, keys: KeysRead, known: (key: NodePath) => KnownKey | null): boolean {
  const outer = unwrapTypeParent(path);
  const parent = outer.parentPath!;
  if (parent.isJSXMemberExpression() && outer.key === 'object') {
    keys.names.add(parent.node.property.name);
    return true;
  }
  if ((parent.isMemberExpression() || parent.isOptionalMemberExpression()) && outer.key === 'object') {
    const { property, computed } = parent.node;
    if (t.isStringLiteral(property) || t.isNumericLiteral(property)) {
      keys.names.add(String(property.value));
      if (property.value === 'get' || property.value === 'has') keys.asked = null;
      return true;
    }
    if (computed) {
      const key = known(parent.get('property') as NodePath);
      if (key) addKey(keys.computed, key);
      return !!key;
    }
    if (!t.isIdentifier(property)) return false;
    keys.names.add(property.name);
    if (property.name === 'get' || property.name === 'has') {
      // Of a `ReactiveMap` or a `ReactiveSet`, if it is one.
      const method = unwrapTypeParent(parent);
      const call = method.parentPath!;
      const isCall = (call.isCallExpression() || call.isOptionalCallExpression()) && method.key === 'callee';
      const args = isCall ? (call.get('arguments') as NodePath[]) : [];
      const key = args.length === 1 ? known(args[0]!) : null;
      if (key && keys.asked) addKey(keys.asked, key);
      else keys.asked = null;
    }
    return true;
  }
  if (parent.isVariableDeclarator() && outer.key === 'init' && t.isObjectPattern(parent.node.id)) {
    for (const property of parent.node.id.properties) {
      if (!t.isObjectProperty(property) || property.computed) return false;
      const { key } = property;
      if (!t.isIdentifier(key) && !t.isStringLiteral(key)) return false;
      const name = t.isIdentifier(key) ? key.name : key.value;
      if (name === 'get' || name === 'has') keys.asked = null;
      keys.names.add(name);
    }
    return true;
  }
  return false;
}

/**
 * A key that can be told before the component reads anything by it: a literal, a constant of the module, a parameter
 * or a field of one, a variable of the component's own body, and a template of these. Null for any other, such as the
 * item of a loop.
 */
function knownKey(path: NodePath, unit: Unit, isState: (binding: Binding) => boolean): KnownKey | null {
  const node = unwrapTypes(path.node);
  if (t.isStringLiteral(node) || t.isNumericLiteral(node)) return { node: t.cloneNode(node), after: null };
  if (t.isIdentifier(node)) {
    const binding = path.scope.getBinding(node.name);
    if (!binding || binding.constantViolations.length > 0 || isState(binding)) return null;
    const key = (after: KnownKey['after']) => ({ node: t.identifier(node.name), after });
    if (binding.kind === 'param') return binding.scope === unit.fn.scope ? key(null) : null;
    const declarator = binding.path;
    if (!declarator.isVariableDeclarator()) return null;
    const declaration = declarator.parentPath as NodePath<t.VariableDeclaration>;
    if (binding.scope.path.isProgram()) {
      const init = declarator.node.init && unwrapTypes(declarator.node.init);
      return t.isStringLiteral(init) || t.isNumericLiteral(init) ? key(null) : null;
    }
    return declaration.parentPath === unit.fn.get('body') ? key(declaration) : null;
  }
  if (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) {
    // `current` is that of a ref, which React Compiler lets no render read.
    const { object, property, computed } = node;
    if (computed || !t.isIdentifier(property) || property.name === 'current') return null;
    let inner = path;
    while (isTypeWrapper(inner.node)) inner = inner.get('expression') as NodePath;
    const of = knownKey(inner.get('object') as NodePath, unit, isState);
    // Read before the code that checks for it, so without one it is no error. Of a parameter alone: what a hook gave
    // may mind what is read of it.
    if (!of || of.after || t.isLiteral(unwrapTypes(object)) || !isPath(of.node)) return null;
    return { node: t.optionalMemberExpression(of.node, t.identifier(property.name), false, true), after: null };
  }
  if (t.isTemplateLiteral(node)) {
    let inner = path;
    while (isTypeWrapper(inner.node)) inner = inner.get('expression') as NodePath;
    const parts = (inner.get('expressions') as NodePath[]).map((part) => knownKey(part, unit, isState));
    let after: KnownKey['after'] = null;
    for (const part of parts) {
      if (!part) return null;
      if (part.after && (!after || part.after.node.start! > after.node.start!)) after = part.after;
    }
    return {
      node: t.templateLiteral(
        node.quasis.map((quasi) => t.cloneNode(quasi)),
        parts.map((part) => part!.node),
      ),
      after,
    };
  }
  return null;
}

const isPath = (node: t.Node): boolean =>
  t.isIdentifier(node) || (t.isOptionalMemberExpression(node) && isPath(node.object));

/** Whether `path` is the value of an `on…` prop. `onRender` is the name of one that runs in a render. */
function isHandlerProp(path: NodePath): boolean {
  const container = unwrapTypeParent(path).parentPath;
  const attribute = container?.parentPath;
  return (
    !!container?.isJSXExpressionContainer() &&
    !!attribute?.isJSXAttribute() &&
    t.isJSXIdentifier(attribute.node.name) &&
    /^on(?!Render)[A-Z]/.test(attribute.node.name.name)
  );
}

/** Whether `path` is in a function inside `unit` that is only ever given as an `on…` prop, also by its name. */
export function inEventHandler(path: NodePath, unit: NodePath): boolean {
  for (let p = path.getFunctionParent(); p && p !== unit; p = p.parentPath.getFunctionParent()) {
    if (containsJsx(p)) continue;
    if (isHandlerProp(p)) return true;
    const holder = p.isFunctionDeclaration() ? p : unwrapTypeParent(p).parentPath!;
    const id = holder.isFunctionDeclaration() || holder.isVariableDeclarator() ? holder.node.id : null;
    const binding = t.isIdentifier(id) ? holder.parentPath!.scope.getBinding(id.name) : undefined;
    if (!binding || binding.path.node !== holder.node || binding.constantViolations.length > 0) continue;
    const uses = binding.referencePaths;
    if (uses.length > 0 && uses.every((use) => isHandlerProp(use))) return true;
  }
  return false;
}

/**
 * `useModuleRune`'s third and fourth arguments: the keys the component reads, and those that it asks a map for, when
 * known. `after` is the statement that has to come first.
 */
export function keysArguments(unit: Unit, binding: Binding): { args: t.Expression[]; after: t.Statement | null } {
  const all = { args: [], after: null };
  if (unit.called.has(binding)) return all;
  const keys = unit.keys.get(binding);
  if (keys === null) return all;
  const { names = new Set<string>(), computed = [], asked = null } = keys ?? {};
  const list = (known: KnownKey[]) => known.map((key) => t.cloneNode(key.node, true));
  const args = [
    t.arrayExpression([...[...names].sort().map((name) => t.stringLiteral(name)), ...list(computed)]),
    ...(asked?.length ? [t.arrayExpression(list(asked))] : []),
  ];
  let after: KnownKey['after'] = null;
  for (const key of [...computed, ...(asked ?? [])]) {
    if (key.after && (!after || key.after.node.start! > after.node.start!)) after = key.after;
  }
  if (!after) return { args, after: null };
  // A hook cannot be called after a `return`, and nothing may use the value before it is there.
  const body = (unit.fn.node.body as t.BlockStatement).body;
  const at = body.indexOf(after.node);
  const end = after.node.end!;
  // A function declaration may be called above the line that it is on.
  const hoisted = (path: NodePath) => path.findParent((p) => p === unit.fn || p.isFunctionDeclaration()) !== unit.fn;
  const early = binding.referencePaths.some(
    (path) => path.isDescendant(unit.fn) && (path.node.start! < end || hoisted(path)),
  );
  if (at === -1 || early || body.slice(0, at + 1).some(returns)) return all;
  return { args, after: after.node };
}

/** Whether `path` is in a function given to a hook, inside `unit`. */
export function inHookCallback(path: NodePath, unit: NodePath): boolean {
  for (let p = path.getFunctionParent(); p && p !== unit; p = p.parentPath.getFunctionParent()) {
    const outer = unwrapTypeParent(p);
    const call = outer.parentPath;
    if (!call?.isCallExpression() || outer.listKey !== 'arguments') continue;
    const callee = unwrapTypes(call.node.callee);
    const prop =
      t.isMemberExpression(callee) || t.isOptionalMemberExpression(callee)
        ? unwrapTypes(callee.property)
        : callee;
    const name = t.isIdentifier(prop) ? prop.name : '';
    if (HOOK_NAME.test(name)) return true;
  }
  return false;
}

/** The capitalized name a function is known by, if it has one. */
export function componentName(fn: NodePath<t.Function>): string | null {
  const own = t.isObjectMethod(fn.node)
    ? !fn.node.computed && t.isIdentifier(fn.node.key) && fn.node.key.name
    : (fn.node as t.FunctionDeclaration).id?.name;
  if (own) return COMPONENT_NAME.test(own) ? own : null;
  let at: NodePath = fn;
  // Through memo(…), forwardRef(…) and type assertions.
  while (
    at.parentPath &&
    (at.parentPath.isCallExpression() ||
      (isTypeWrapper(at.parentPath.node) && at.key === 'expression'))
  ) {
    if (at.parentPath.isCallExpression() && at.key !== 0) return null;
    at = at.parentPath;
  }
  const holder = at.parentPath?.node;
  const key =
    t.isVariableDeclarator(holder) && at.key === 'init'
      ? holder.id
      : (t.isObjectProperty(holder) || t.isClassProperty(holder)) && at.key === 'value' && !holder.computed
        ? holder.key
        : t.isAssignmentExpression(holder) && at.key === 'right'
          ? t.isMemberExpression(holder.left) && !holder.left.computed
            ? holder.left.property
            : holder.left
          : null;
  return t.isIdentifier(key) && COMPONENT_NAME.test(key.name) ? key.name : null;
}

export function functionName(fn: NodePath<t.Function>): string | null {
  const node = fn.node;
  if ((t.isFunctionDeclaration(node) || t.isFunctionExpression(node)) && node.id) {
    return node.id.name;
  }
  if (t.isObjectMethod(node) || t.isClassMethod(node)) {
    return t.isIdentifier(node.key) ? node.key.name : null;
  }
  const outer = unwrapTypeParent(fn);
  const parent = outer.parentPath?.node;
  if (!parent) return null;
  if (t.isVariableDeclarator(parent) && outer.key === 'init' && t.isIdentifier(parent.id)) return parent.id.name;
  if (t.isObjectProperty(parent) && outer.key === 'value' && t.isIdentifier(parent.key)) return parent.key.name;
  return null;
}

/** `my-cart.tsx` is `MyCart`; `use-cart.ts` is `useCart`. */
export function nameFromFile(filename: string): string {
  const base = filename.split(/[\\/]/).pop()!.split('.')[0]!;
  const words = base.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const name = words.map((word) => word[0]!.toUpperCase() + word.slice(1)).join('');
  if (/^Use[A-Z0-9]/.test(name)) return `u${name.slice(1)}`;
  return COMPONENT_NAME.test(name) ? name : 'Component';
}

export function isAccessor(node: t.Node): node is t.ObjectMethod {
  return t.isObjectMethod(node) && (node.kind === 'get' || node.kind === 'set');
}

type AccessorKey = { kind: 'static' | 'pure'; id: string } | null;

function staticMemberKey(node: t.Node): string | null {
  if (t.isIdentifier(node)) return node.name;
  if (t.isMemberExpression(node) && !node.computed && t.isIdentifier(node.property)) {
    const base = staticMemberKey(node.object);
    return base ? `${base}.${node.property.name}` : null;
  }
  return null;
}

export function normalizeAccessorKey(property: t.ObjectMethod): AccessorKey {
  const { key, computed } = property;
  if (!computed) {
    if (t.isIdentifier(key)) return { kind: 'static', id: `s:${key.name}` };
    if (t.isStringLiteral(key)) return { kind: 'static', id: `s:${key.value}` };
    if (t.isNumericLiteral(key)) return { kind: 'static', id: `s:${key.value}` };
    return null;
  }
  if (t.isStringLiteral(key)) return { kind: 'static', id: `s:${key.value}` };
  if (t.isNumericLiteral(key)) return { kind: 'static', id: `s:${key.value}` };
  if (t.isIdentifier(key)) return { kind: 'pure', id: `id:${key.name}` };
  const member = staticMemberKey(key);
  return member ? { kind: 'pure', id: `m:${member}` } : null;
}
