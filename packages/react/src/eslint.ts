// ESLint rules for mistakes that the compiler cannot see, because it reads one
// file at a time and knows nothing of types.
//
//   import reRunes from '@re-runes/react/eslint';
//   export default [reRunes.configs.recommended];

import type { ESLint, Linter, Rule, Scope } from 'eslint';

// ESLint's node types leave out what TypeScript adds, so nodes are looked at loosely.
type Node = any;

const RUNE_SOURCE = /\.rune(\.[cm]?[jt]sx?)?$/;
const COMPONENT_OR_HOOK = /^([A-Z]|use[A-Z0-9])/;
const FACTORY_NAME = /^(create|make)[A-Z0-9]/;
/** Entries of this package whose classes and factories create state. */
const STATE_ENTRIES = ['@re-runes/react/reactivity', '@re-runes/react/query'];
/** Factories that do not start with `create` or `make`. */
const STATE_FACTORIES = new Set(['persisted', 'searchParam', 'entryState', 'resource']);
/** What the other entries have that creates state. */
const OTHER_FACTORIES: Record<string, ReadonlySet<string>> = {
  '@re-runes/react': new Set(['createContextStore']),
};
/** The functions that a Next.js route file exports, which are capitalized but not components. */
const HTTP_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']);
const ITERATORS = new Set([
  'every',
  'filter',
  'find',
  'findIndex',
  'findLast',
  'findLastIndex',
  'flatMap',
  'forEach',
  'map',
  'reduce',
  'reduceRight',
  'some',
]);
const MUTATORS = new Set([
  'copyWithin',
  'fill',
  'pop',
  'push',
  'reverse',
  'shift',
  'sort',
  'splice',
  'unshift',
]);
/** Array methods that give one of the items. */
const PICKS = new Set(['at', 'find', 'findLast']);

const isFunction = (node: Node) =>
  node.type === 'FunctionDeclaration' ||
  node.type === 'FunctionExpression' ||
  node.type === 'ArrowFunctionExpression';

/** Without the wrappers that mean nothing at run time. */
function bare(node: Node): Node {
  while (node && (node.type === 'ChainExpression' || /^TS(As|Satisfies|NonNull|TypeAssertion)/.test(node.type))) {
    node = node.expression;
  }
  return node;
}

/** `$state`, `$state.raw`, `$derived.by` and so on, as written. */
function calleeName(call: Node): string | null {
  const callee = bare(call.callee);
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type !== 'MemberExpression' || callee.object.type !== 'Identifier') return null;
  return callee.property.type === 'Identifier' ? `${callee.object.name}.${callee.property.name}` : null;
}

function methodName(call: Node): string | null {
  const callee = bare(call.callee);
  if (callee.type !== 'MemberExpression' || callee.computed) return null;
  return callee.property.type === 'Identifier' ? callee.property.name : null;
}

/** The name a function is known by, also through `memo(…)` and `forwardRef(…)`. */
function functionName(fn: Node): string | null {
  if (fn.id) return fn.id.name;
  let current = fn;
  while (current.parent?.type === 'CallExpression') current = current.parent;
  const holder = current.parent;
  return holder?.type === 'VariableDeclarator' && holder.id.type === 'Identifier' ? holder.id.name : null;
}

function isComponentOrHook(fn: Node): boolean {
  for (let p = fn.parent; p; p = p.parent) if (isFunction(p)) return false;
  const name = functionName(fn) ?? '';
  if (HTTP_METHODS.has(name) && fn.parent?.type === 'ExportNamedDeclaration') return false;
  if (HTTP_METHODS.has(name) && fn.parent?.parent?.parent?.type === 'ExportNamedDeclaration') return false;
  return COMPONENT_OR_HOOK.test(name);
}

/** A function that is called while the code around it runs. */
function runsAtOnce(fn: Node, derivedToo: boolean, initialToo = false): boolean {
  const call = fn.parent;
  if (call?.type !== 'CallExpression' || !call.arguments.includes(fn)) return false;
  const name = calleeName(call);
  if (name === 'useMemo' || (derivedToo && name === '$derived.by')) return true;
  if (initialToo && name === 'useState') return true;
  const method = methodName(call);
  return method !== null && ITERATORS.has(method);
}

/** Whether `node` is evaluated while a component or custom hook renders. */
function inRender(node: Node, derivedToo = true, initialToo = false): boolean {
  for (let p = node.parent; p; p = p.parent) {
    if (!isFunction(p)) continue;
    if (isComponentOrHook(p)) return true;
    if (!runsAtOnce(p, derivedToo, initialToo)) return false;
  }
  return false;
}

/** An `async` component is a Server Component: it renders once for its request, so state made in it is not made again. */
function inAsyncComponent(node: Node): boolean {
  for (let p = node.parent; p; p = p.parent) if (isFunction(p) && isComponentOrHook(p)) return !!p.async;
  return false;
}

function inCallOf(node: Node, names: RegExp): boolean {
  for (let p = node.parent; p && !isFunction(p); p = p.parent) {
    if (p.type === 'CallExpression' && names.test(calleeName(p) ?? '')) return true;
  }
  return false;
}

function findVariable(context: Rule.RuleContext, at: Node, name: string): Scope.Variable | null {
  for (let scope: Scope.Scope | null = context.sourceCode.getScope(at); scope; scope = scope.upper) {
    const found = scope.set.get(name);
    if (found) return found;
  }
  return null;
}

/** Where a variable is imported from, if it is imported. */
function importedFrom(variable: Scope.Variable | null): string | null {
  const definition: Node = variable?.defs[0];
  return definition?.type === 'ImportBinding' ? String(definition.parent.source.value) : null;
}

/** The name that an import has in the module it comes from; null for a namespace. */
function importedName(variable: Scope.Variable | null): string | null {
  const definition: Node = variable?.defs[0];
  if (definition?.type !== 'ImportBinding') return null;
  const specifier = definition.node;
  if (specifier.type === 'ImportDefaultSpecifier') return 'default';
  if (specifier.type !== 'ImportSpecifier') return null;
  return specifier.imported.type === 'Identifier' ? specifier.imported.name : String(specifier.imported.value);
}

/** Whether `variable` is `import * as …`. */
function isNamespace(variable: Scope.Variable | null): boolean {
  return (variable?.defs[0] as Node)?.node?.type === 'ImportNamespaceSpecifier';
}

/** The variable that `a.b[0].c`, or `a.find(…)`, starts from. */
function rootOf(node: Node): Node | null {
  node = bare(node);
  if (!node) return null;
  if (node.type === 'Identifier') return node;
  if (node.type === 'MemberExpression') return rootOf(node.object);
  if (node.type === 'CallExpression' && bare(node.callee).type === 'MemberExpression') {
    return rootOf(bare(node.callee).object);
  }
  return null;
}

/** State as it is: declared by a rune, made by useFactory, or from a rune file. */
function isState(variable: Scope.Variable): boolean {
  const from = importedFrom(variable);
  if (from !== null) return RUNE_SOURCE.test(from);
  const definition: Node = variable.defs[0];
  if (definition?.type !== 'Variable') return false;
  const init = bare(definition.node.init);
  if (init?.type !== 'CallExpression') return false;
  return /^(\$state(\.raw)?|\$derived(\.by)?|useFactory)$/.test(calleeName(init) ?? '');
}

/** A part of state that was taken while rendering, which is a read-only copy. */
function isSnapshot(
  context: Rule.RuleContext,
  variable: Scope.Variable,
  seen = new Set<Scope.Variable>(),
): boolean {
  if (seen.has(variable)) return false;
  seen.add(variable);
  const definition: Node = variable.defs[0];
  if (!definition) return false;

  const comesFromState = (expression: Node): boolean => {
    const root = rootOf(expression);
    if (!root) return false;
    const from = findVariable(context, root, root.name);
    return from !== null && (isState(from) || isSnapshot(context, from, seen));
  };

  // The item given to `map` and its like.
  if (definition.type === 'Parameter') {
    const fn = definition.node;
    const call = fn.parent;
    if (call?.type !== 'CallExpression' || !runsAtOnce(fn, false) || !inRender(call)) return false;
    const method = methodName(call);
    if (method === null) return false;
    const item = fn.params[method.startsWith('reduce') ? 1 : 0];
    return contains(item, definition.name) && comesFromState(bare(call.callee).object);
  }

  if (definition.type !== 'Variable' || !definition.node.init) return false;
  const init = bare(definition.node.init);
  const picked = init.type === 'CallExpression' && PICKS.has(methodName(init) ?? '');
  const destructured = definition.node.id.type !== 'Identifier';
  if (init.type !== 'MemberExpression' && !picked && init.type !== 'Identifier') return false;
  const root = rootOf(init);
  const from = root && findVariable(context, root, root.name);
  if (!from) return false;
  // An alias of a snapshot, or a part of it, is one wherever it is taken.
  if (isSnapshot(context, from, seen)) return true;
  // `const items = cart.items` in the body. `const alias = cart` is state itself.
  if (init.type === 'Identifier' && !destructured) return false;
  return inRender(definition.node) && isState(from);
}

function contains(pattern: Node, name: Node): boolean {
  if (!pattern) return false;
  if (pattern === name) return true;
  if (pattern.type === 'ObjectPattern') {
    return pattern.properties.some((p: Node) => contains(p.value ?? p.argument, name));
  }
  if (pattern.type === 'ArrayPattern') return pattern.elements.some((e: Node) => contains(e, name));
  if (pattern.type === 'AssignmentPattern') return contains(pattern.left, name);
  if (pattern.type === 'RestElement') return contains(pattern.argument, name);
  return false;
}

const noSnapshotMutation: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow writing to a part of state that was taken while rendering' },
    messages: {
      snapshot:
        '`{{name}}` was taken while rendering, so it is a read-only snapshot and this write ' +
        'throws. Change the state itself, for example `todos[index].done = true`.',
    },
    schema: [],
  },
  create(context) {
    const check = (node: Node, target: Node) => {
      const root = rootOf(target);
      if (!root) return;
      const variable = findVariable(context, root, root.name);
      if (!variable || !isSnapshot(context, variable)) return;
      context.report({ node, messageId: 'snapshot', data: { name: root.name } });
    };
    /** A property of something, as opposed to a variable. */
    const property = (node: Node, target: Node) => {
      if (bare(target).type === 'MemberExpression') check(node, target);
    };
    return {
      AssignmentExpression: (node: Node) => property(node, node.left),
      UpdateExpression: (node: Node) => property(node, node.argument),
      UnaryExpression: (node: Node) => {
        if (node.operator === 'delete') property(node, node.argument);
      },
      CallExpression: (node: Node) => {
        if (MUTATORS.has(methodName(node) ?? '')) check(node, bare(node.callee).object);
      },
    };
  },
};

const noFactoryInRender: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow creating shared state while rendering' },
    messages: {
      call:
        '`{{name}}()` creates state, so this makes new state on every render. Use ' +
        '`useFactory({{name}})`, or call it at module level.',
      callWith:
        '`{{name}}(…)` creates state, so this makes new state on every render. Use ' +
        '`useFactory(() => {{name}}(…))`, or call it at module level.',
      construct:
        '`new {{name}}()` creates state, so this makes new state on every render. Use ' +
        '`useFactory(() => new {{name}}())`, or create it at module level.',
    },
    schema: [],
  },
  create(context) {
    /** What a callee or class is, if it comes from a place that creates state: `a`, or `ns.a`. */
    const stateName = (callee: Node, isClass: boolean): string | null => {
      let variable: Scope.Variable | null;
      let name: string | null;
      let shown: string;
      if (callee.type === 'Identifier') {
        variable = findVariable(context, callee, callee.name);
        name = importedName(variable);
        shown = callee.name;
      } else if (
        callee.type === 'MemberExpression' &&
        !callee.computed &&
        callee.object.type === 'Identifier' &&
        callee.property.type === 'Identifier'
      ) {
        variable = findVariable(context, callee.object, callee.object.name);
        if (!isNamespace(variable)) return null;
        name = callee.property.name;
        shown = `${callee.object.name}.${callee.property.name}`;
      } else {
        return null;
      }
      const from = importedFrom(variable);
      if (from === null) return null;
      const known = RUNE_SOURCE.test(from) || STATE_ENTRIES.includes(from);
      if (isClass) return known ? shown : null;
      if (name === null) return null;
      const creates =
        (known && (FACTORY_NAME.test(name) || STATE_FACTORIES.has(name))) || (Object.hasOwn(OTHER_FACTORIES, from) && OTHER_FACTORIES[from]!.has(name));
      return creates ? shown : null;
    };
    // What a `$state` of a component starts with is made once.
    // What `useState(() => …)` creates is made while rendering too.
    const checked = (node: Node) =>
      inRender(node, true, true) && !inCallOf(node, /^\$state(\.raw)?$/) && !inAsyncComponent(node);
    return {
      NewExpression: (node: Node) => {
        const name = stateName(bare(node.callee), true);
        if (name === null || !checked(node)) return;
        context.report({ node, messageId: 'construct', data: { name } });
      },
      CallExpression: (node: Node) => {
        const name = stateName(bare(node.callee), false);
        if (name === null || !checked(node)) return;
        const messageId = node.arguments.length > 0 ? 'callWith' : 'call';
        context.report({ node, messageId, data: { name } });
      },
    };
  },
};

// Components now hear of what such calls read. The rule stays, reporting nothing,
// so that configs that name it keep working.
const noSharedCallInRender: Rule.RuleModule = {
  meta: {
    type: 'problem',
    deprecated: true,
    docs: {
      description: 'Deprecated: components now update with what the calls they make read',
    },
    schema: [],
  },
  create: () => ({}),
};

const rules = {
  'no-factory-in-render': noFactoryInRender,
  'no-shared-call-in-render': noSharedCallInRender,
  'no-snapshot-mutation': noSnapshotMutation,
};

const recommended: Linter.Config = {
  name: 're-runes/recommended',
  rules: {
    're-runes/no-factory-in-render': 'error',
    // It can be wrong about a class instance, which may be written to.
    're-runes/no-snapshot-mutation': 'warn',
  },
};

const plugin: ESLint.Plugin & { configs: { recommended: Linter.Config } } = {
  meta: { name: '@re-runes/react' },
  rules,
  configs: { recommended },
};
recommended.plugins = { 're-runes': plugin };

export default plugin;
