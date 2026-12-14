// Rewrites runes into the runtime in `@re-runes/react/internal`. One file at a time:
// everything is decided from the file itself and its name. All checks run before
// the first change to the syntax tree.

import * as _generator from '@babel/generator';
import { parse, type ParserPlugin } from '@babel/parser';
import * as _traverse from '@babel/traverse';
import type { Binding, NodePath, Scope } from '@babel/traverse';
import * as t from '@babel/types';
import { RuneError } from './errors.ts';
import { defaultFunction } from './interop.ts';

export { RuneError };

const generate = defaultFunction<typeof _generator.default>(_generator);
const traverse = defaultFunction<typeof _traverse.default>(_traverse);

type SourceMap = NonNullable<ReturnType<typeof generate>['map']>;

const ASYNC_COMPONENT =
  'an async component cannot use runes: it renders once on the server, so use plain variables, ' +
  'or move the state into a Client Component';
const NESTED_COMPONENT =
  'components and hooks that use runes must be declared at the top level of the file: move it ' +
  'out of the surrounding function';

export interface TransformResult {
  code: string;
  map: SourceMap;
}

const RUNES = ['$state', '$derived', '$effect', '$inspect'] as const;
const isRuneName = (name: string): name is (typeof RUNES)[number] =>
  (RUNES as readonly string[]).includes(name);
const PACKAGE = '@re-runes/react';
const INTERNAL = '@re-runes/react/internal';
const REACTIVITY = '@re-runes/react/reactivity';
/** Shared state made by the package itself, read like that of a rune file. */
const WINDOW = '@re-runes/react/reactivity/window';
/** An import of a file that holds shared state. */
export const RUNE_IMPORT = /\.rune(\.[cm]?[jt]sx?)?$/;
/** The name such a file has. */
export const RUNE_FILE = /\.rune\.[cm]?[jt]sx?$/;
const HOOK_NAME = /^use[A-Z0-9]/;
const COMPONENT_NAME = /^[A-Z]/;
const REACT_PACKAGE = /^react(-dom)?($|\/)/;
/** What Next.js route handlers are named: capitalized, but not components. */
const HTTP_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']);

export interface TransformOptions {
  /** The file is known to reach shared state, whatever its own imports look like. */
  marked?: boolean;
  /** Import paths known to lead there, `*.rune` paths aside, such as a barrel's. */
  shared?: ReadonlySet<string>;
  /** Keep statements on their original lines, for tools that lose source maps. */
  retainLines?: boolean;
  /** The source map of `code`, if an earlier tool changed it; the map that comes back goes through it. */
  inputMap?: object | null;
}

type Rune = '$state' | '$state.raw' | '$derived' | '$derived.by';

/** An effect, or an `$inspect`, which is one that logs. */
interface Effect {
  rune: '$effect' | '$effect.pre' | '$effect.root' | '$inspect';
  call: NodePath<t.CallExpression>;
  /** `call`, or the `.with(…)` call on it. */
  outer: NodePath<t.CallExpression>;
  /** Set when it is a hook of this component or hook, rather than a plain call. */
  unit: Unit | null;
  /** For such a hook: the values that restart it. */
  inputs: t.Expression[];
}

/** A component or custom hook declared at the top level of the file. */
interface Unit {
  name: string;
  fn: NodePath<t.Function>;
  /** The statement of the program that holds it. */
  statement: NodePath<t.Statement>;
  scopeName: string;
  /** Module bindings it reads, by the name of the local handle. */
  routed: Map<Binding, string>;
  /** Those of them that it calls. */
  called: Set<Binding>;
  /**
   * The keys it reads of each while rendering, or null when it may read any: it
   * passes the value on, iterates it, or reads a key that is not written out.
   */
  keys: Map<Binding, Set<string> | null>;
  used: boolean;
}

interface Declaration {
  rune: Rune;
  call: NodePath<t.CallExpression>;
  declarator: NodePath<t.VariableDeclarator>;
  binding: Binding;
  /** Set when declared in a component or hook. */
  unit: Unit | null;
  /** The function that creates the state, when it is not a component or hook. */
  factory: NodePath<t.Function> | null;
  /** The initial value calls something, so it must not run on every render. */
  lazy: boolean;
  /** For a component's `$derived`: the values that are not state and that it is
   *  computed from. Null if one is declared below it and it is never assigned. */
  inputs: t.Expression[] | null;
}

/** A rune that is a field of a class. */
interface Field {
  rune: Rune;
  call: NodePath<t.CallExpression>;
  owner: NodePath<t.Class>;
  /** The class property it initializes, or the assignment in the constructor. */
  at: NodePath;
  /** The name without `#`. */
  name: string;
  isPrivate: boolean;
  /** Type-only declarations, which would hide the accessors. */
  shadows: NodePath[];
}

/** An assignment to rewrite, with how to reach the signal it writes. */
interface Write {
  path: NodePath;
  handle: () => t.Expression;
}

export function transform(
  code: string,
  filename: string,
  { marked = false, shared = new Set(), retainLines = false, inputMap = null }: TransformOptions = {},
): TransformResult | null {
  if (!marked && !code.includes(PACKAGE) && !code.includes('.rune')) return null;

  const plugins: ParserPlugin[] = ['decorators-legacy', 'decoratorAutoAccessors'];
  // `.ts` has no JSX, and in JavaScript `a < b > (c)` is not a generic call.
  if (/\.[cm]?tsx?$/.test(filename)) plugins.push('typescript');
  if (!/\.[cm]?ts$/.test(filename)) plugins.push('jsx');
  const ast = parse(code, { sourceType: 'module', sourceFilename: filename, plugins });
  const { body } = ast.program;
  // A file that imports the runtime has been transformed already.
  const transformed = body.some((s) => t.isImportDeclaration(s) && s.source.value === INTERNAL);
  if (transformed) return null;
  refuseReExports(body, code, filename);
  if (!marked && !body.some(marksTheFile)) return null;

  const run = new Transform(ast, code, filename, shared);
  if (!run.apply()) return null;
  const out = generate(
    ast,
    {
      sourceMaps: true,
      sourceFileName: filename,
      jsescOption: { minimal: true },
      retainLines,
      ...(inputMap ? { inputSourceMap: inputMap as any } : {}),
    },
    code,
  );
  return { code: out.code, map: out.map! };
}

/**
 * The plugin looks for shared state behind `.ts` and `.js` files only, so a
 * component importing from a `.tsx` file that passes state on would go stale.
 */
function refuseReExports(body: t.Statement[], code: string, filename: string): void {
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
function marksTheFile(statement: t.Statement): boolean {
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

class Transform {
  private program!: NodePath<t.Program>;
  private readonly units: Unit[] = [];
  private readonly unitOf = new Map<t.Node, Unit>();
  private readonly declarations: Declaration[] = [];
  /** Module and factory bindings that hold a signal or computed. */
  private readonly handles = new Set<Binding>();
  /** All bindings declared by a rune. */
  private readonly runes = new Map<Binding, Declaration>();
  private readonly snapshots: NodePath<t.CallExpression>[] = [];
  /** Calls of `$effect.tracking()`. */
  private readonly questions: NodePath<t.CallExpression>[] = [];
  /** Calls of `$inspect.trace`, with the label each gets. */
  private readonly traces: { call: NodePath<t.CallExpression>; label: t.Expression }[] = [];
  private readonly effects: Effect[] = [];
  private readonly fields: Field[] = [];
  /** Whether calling a function of this file may read module state. */
  private readonly readsState = new Map<Binding, boolean>();
  private factoryHook: Binding | null = null;
  private readonly helpers = new Map<string, t.Identifier>();
  /** All bound, referenced, and global names across the file. */
  private allNames = new Set<string>();
  /** Scope variable names chosen per unit so helpers and routed handles avoid them. */
  private readonly unitScopes = new Set<string>();
  /** The names handed out by freeName, imported, routedName, and member tags. */
  private readonly taken = new Set<string>();
  private changed = false;

  constructor(
    ast: t.File,
    private readonly code: string,
    private readonly filename: string,
    private readonly shared: ReadonlySet<string>,
  ) {
    traverse(ast, {
      Program: (path) => {
        this.program = path;
        path.stop();
      },
    });
  }

  private fail(message: string, node: t.Node): never {
    throw new RuneError(message, node, this.code, this.filename);
  }

  /** Returns false if there was nothing to rewrite. */
  apply(): boolean {
    this.unwrapRuneTargets();
    this.allNames = collectNames(this.program);
    this.findUnits();
    this.findRunes();
    this.checkReactive();
    this.checkExports();
    const reads: { path: NodePath<t.Identifier>; name: string }[] = [];
    const memberTags: { path: NodePath<t.JSXIdentifier>; name: string }[] = [];
    const writes: Write[] = [];
    const privateReads: NodePath[] = [];
    this.findReads(reads, memberTags);
    this.findWrites(writes);
    this.findPrivateUses(privateReads, writes);
    this.findFactoryHookCalls();
    this.findOwnCalls();
    const accessorObjects = this.findAccessorObjects();
    for (const effect of this.effects) {
      if (!effect.unit) continue;
      const args = effect.call.get('arguments') as NodePath[];
      effect.inputs = this.effectInputs(effect.rune, effect.call, args);
    }

    for (const declaration of this.declarations) {
      const { rune, unit, binding, call } = declaration;
      if (!unit || !rune.startsWith('$derived')) continue;
      const args = call.get('arguments') as NodePath[];
      // Only an assigned one has to be declared below what it uses.
      const assigned = binding.constantViolations.length > 0;
      declaration.inputs = this.effectInputs('$derived', call, args, !assigned);
    }

    // Changes start here. Inner expressions come before the ones around them.
    for (const { path, name } of reads) this.rewriteRead(path, name);
    this.rewriteMemberTags(memberTags);
    for (const path of privateReads) this.rewritePrivateRead(path);
    writes.sort((a, b) => b.path.node.start! - a.path.node.start!);
    for (const write of writes) this.rewriteWrite(write);
    for (const call of this.snapshots) {
      call.node.callee = this.helper('snapshot');
      this.changed = true;
    }
    for (const call of this.questions) {
      call.node.callee = this.helper('isTracking');
      this.changed = true;
    }
    for (const { call, label } of this.traces) {
      call.node.callee = this.helper('trace');
      call.node.arguments = [label];
      this.changed = true;
    }
    for (const object of accessorObjects) this.rewriteAccessors(object);
    for (const declaration of this.declarations) this.rewriteDeclaration(declaration);
    for (const field of this.fields) this.rewriteField(field);
    for (const effect of this.effects) this.rewriteEffect(effect);
    this.addAssertions();
    this.rewriteUnits();
    this.surroundModuleBody();
    this.rewriteImports();
    return this.changed;
  }

  /**
   * Collects bindings initialized directly by `$state`/`$derived` so type wrappers on
   * assignments/updates/patterns are only unwrapped on rune targets.
   */
  private findRuneBindings(): Set<Binding> {
    const bindings = new Set<Binding>();
    for (const statement of this.program.get('body')) {
      if (!statement.isImportDeclaration() || statement.node.source.value !== PACKAGE) continue;
      if (statement.node.importKind === 'type') continue;
      for (const specifier of statement.get('specifiers')) {
        if (!specifier.isImportSpecifier() || specifier.node.importKind === 'type') continue;
        const { imported, local } = specifier.node;
        const name = t.isIdentifier(imported) ? imported.name : imported.value;
        if (name !== '$state' && name !== '$derived') continue;
        const binding = this.program.scope.getBinding(local.name);
        if (!binding) continue;
        for (const reference of binding.referencePaths) {
          if (inTypePosition(reference)) continue;
          let callee = unwrapTypeParent(reference);
          if (callee.parentPath?.isMemberExpression() && callee.key === 'object') {
            callee = unwrapTypeParent(callee.parentPath);
          }
          if (!callee.parentPath?.isCallExpression() || callee.key !== 'callee') continue;
          const value = unwrapTypeParent(callee.parentPath);
          const declarator = value.parentPath;
          if (
            declarator?.isVariableDeclarator() &&
            value.key === 'init' &&
            t.isIdentifier(declarator.node.id)
          ) {
            const target = declarator.scope.getBinding(declarator.node.id.name);
            if (target) bindings.add(target);
          }
        }
      }
    }
    return bindings;
  }

  private unwrapRuneTargets(): void {
    const runeBindings = this.findRuneBindings();
    if (runeBindings.size === 0) return;
    const hasRuneTarget = (path: NodePath): boolean => {
      const inner = unwrapTypeChild(path);
      if (inner.isIdentifier()) {
        const b = inner.scope.getBinding(inner.node.name);
        return !!b && runeBindings.has(b);
      }
      if (inner.isAssignmentPattern()) return hasRuneTarget(inner.get('left') as NodePath);
      if (inner.isRestElement()) return hasRuneTarget(inner.get('argument') as NodePath);
      if (inner.isArrayPattern()) {
        return inner.get('elements').some((el) => !!el.node && hasRuneTarget(el as NodePath));
      }
      if (inner.isObjectPattern()) {
        return inner.get('properties').some((prop) => {
          if (prop.isRestElement()) return hasRuneTarget(prop.get('argument') as NodePath);
          if (prop.isObjectProperty()) return hasRuneTarget(prop.get('value') as NodePath);
          return false;
        });
      }
      return false;
    };
    let unwrapped = false;
    const unwrap = (targetPath: NodePath) => {
      if (targetPath.node && isTypeWrapper(targetPath.node) && hasRuneTarget(targetPath)) {
        targetPath.replaceWith(unwrapTypes(targetPath.node));
        unwrapped = true;
      }
    };
    this.program.traverse({
      AssignmentExpression: (p) => unwrap(p.get('left')),
      AssignmentPattern: (p) => unwrap(p.get('left')),
      ForOfStatement: (p) => unwrap(p.get('left')),
      ForInStatement: (p) => unwrap(p.get('left')),
      UpdateExpression: (p) => unwrap(p.get('argument')),
      RestElement: (p) => unwrap(p.get('argument')),
      ArrayPattern: (p) => {
        for (const el of p.get('elements')) {
          if (el.node) unwrap(el as NodePath);
        }
      },
      ObjectPattern: (p) => {
        for (const prop of p.get('properties')) {
          if (prop.isObjectProperty()) unwrap(prop.get('value') as NodePath);
        }
      },
    });
    if (unwrapped) this.program.scope.crawl();
  }

  // Components and hooks

  private findUnits(): void {
    for (const statement of this.program.get('body')) {
      let declaration: NodePath = statement;
      const isDefault = statement.isExportDefaultDeclaration();
      if (statement.isExportNamedDeclaration() || statement.isExportDefaultDeclaration()) {
        const inner = statement.get('declaration') as NodePath;
        if (!inner.node) continue;
        declaration = inner;
      }

      if (declaration.isFunctionDeclaration()) {
        this.addUnit(declaration, declaration.node.id?.name, statement);
      } else if (declaration.isVariableDeclaration()) {
        for (const declarator of declaration.get('declarations')) {
          const id = declarator.node.id;
          const init = declarator.get('init');
          if (!t.isIdentifier(id) || !init.node) continue;
          const found = this.functionIn(init as NodePath<t.Expression>);
          if (found) this.addUnit(found, id.name, statement);
        }
      } else if (isDefault) {
        const found = this.functionIn(declaration as NodePath<t.Expression>);
        if (!found) continue;
        const own = found.isFunctionExpression() ? found.node.id?.name : undefined;
        this.addUnit(found, own, statement);
      }
    }
  }

  /** The function in `x`, `memo(forwardRef(x))` or `withSomething(x)`. */
  private functionIn(expression: NodePath<t.Expression>): NodePath<t.Function> | null {
    let current: NodePath = expression;
    let wrappedByOther = false;
    for (;;) {
      if (current.isArrowFunctionExpression() || current.isFunctionExpression()) {
        // Another wrapper may take any function, so require something to render.
        return wrappedByOther && !containsJsx(current) ? null : current;
      }
      if (isTypeWrapper(current.node)) {
        current = current.get('expression') as NodePath;
        continue;
      }
      if (!current.isCallExpression()) return null;
      const callee = unwrapTypeChild(current.get('callee') as NodePath);
      if (!this.isReactWrapper(callee)) {
        if (!callee.isIdentifier()) return null;
        wrappedByOther = true;
      }
      const first = current.get('arguments')[0];
      if (!first) return null;
      current = first as NodePath;
    }
  }

  /** `memo` or `forwardRef`, imported from React. */
  private isReactWrapper(rawCallee: NodePath): boolean {
    const callee = unwrapTypeChild(rawCallee);
    const isImport = (name: string, imported: (specifier: t.Node) => boolean) => {
      const binding = this.program.scope.getBinding(name);
      if (binding?.kind !== 'module') return false;
      const source = (binding.path.parent as t.ImportDeclaration).source.value;
      return source === 'react' && imported(binding.path.node);
    };
    const wraps = (name: string) => name === 'memo' || name === 'forwardRef';
    if (callee.isIdentifier()) {
      return isImport(
        callee.node.name,
        (s) => t.isImportSpecifier(s) && t.isIdentifier(s.imported) && wraps(s.imported.name),
      );
    }
    if (!callee.isMemberExpression()) return false;
    const object = unwrapTypes(callee.node.object);
    const { property } = callee.node;
    return (
      t.isIdentifier(object) &&
      t.isIdentifier(property) &&
      wraps(property.name) &&
      isImport(object.name, (s) => !t.isImportSpecifier(s))
    );
  }

  private addUnit(
    fn: NodePath<t.Function>,
    given: string | undefined,
    statement: NodePath<t.Statement>,
  ): void {
    let name = given;
    if (!name) {
      // An anonymous default export is named after its file.
      const fromFile = nameFromFile(this.filename);
      if (!HOOK_NAME.test(fromFile) && !containsJsx(fn)) return;
      name = this.freeName(fromFile);
    }
    if (HTTP_METHODS.has(name)) return;
    if (!COMPONENT_NAME.test(name) && !HOOK_NAME.test(name)) return;
    // Async functions are Server Components; hooks can't run there.
    if (fn.node.async || fn.node.generator) return;
    const localNames = collectLocalNames(fn);
    const scopeTaken = (candidate: string) =>
      localNames.has(candidate) || this.taken.has(candidate);
    let scopeName = '$$scope';
    if (scopeTaken(scopeName) || fn.scope.hasBinding(scopeName)) {
      do {
        scopeName = fn.scope.generateUid('scope');
      } while (scopeTaken(scopeName));
    }
    this.unitScopes.add(scopeName);
    const unit: Unit = {
      name,
      fn,
      statement,
      scopeName,
      routed: new Map(),
      called: new Set(),
      keys: new Map(),
      used: false,
    };
    this.units.push(unit);
    this.unitOf.set(fn.node, unit);
  }

  private unitAround(path: NodePath): Unit | null {
    for (let p: NodePath | null = path; p; p = p.parentPath) {
      const unit = this.unitOf.get(p.node);
      if (unit) return unit;
    }
    return null;
  }

  // Runes

  private findRunes(): void {
    for (const statement of this.program.get('body')) {
      if (!statement.isImportDeclaration() || statement.node.source.value !== PACKAGE) continue;
      if (statement.node.importKind === 'type') continue;
      for (const specifier of statement.get('specifiers')) {
        if (specifier.isImportSpecifier() && specifier.node.importKind === 'type') continue;
        if (!specifier.isImportSpecifier()) {
          this.fail(`import the runes by name: import { $state } from '${PACKAGE}'`, specifier.node);
        }
        const { imported, local } = specifier.node;
        const name = t.isIdentifier(imported) ? imported.name : imported.value;
        const binding = this.program.scope.getBinding(local.name)!;
        if (name === 'useFactory') this.factoryHook = binding;
        if (!isRuneName(name)) continue;
        for (const reference of binding.referencePaths) {
          if (!inTypePosition(reference)) this.findRune(name, reference);
        }
      }
    }
    // In source order, whichever import they came from.
    this.declarations.sort((a, b) => a.call.node.start! - b.call.node.start!);
    this.fields.sort((a, b) => a.call.node.start! - b.call.node.start!);
    // What a field may be depends on the rest of its class, and on module state.
    for (const field of this.fields) this.checkField(field);
    // Where an effect may be depends on the other effects around it.
    const calls = new Set<t.Node>(
      this.effects.flatMap((effect) => (effect.rune === '$inspect' ? [] : [effect.call.node])),
    );
    for (const effect of this.effects) this.placeEffect(effect, calls);
  }

  /** `$inspect.trace(label?)`, which must open a function's body. */
  private findTrace(call: NodePath): void {
    const outer = unwrapTypeParent(call);
    const statement = outer.parentPath;
    const body = statement?.parentPath;
    const fn = body?.parentPath;
    const first =
      call.isCallExpression() &&
      !!statement?.isExpressionStatement() &&
      !!body?.isBlockStatement() &&
      !!fn?.isFunction() &&
      body.node.body[0] === statement.node;
    if (!first) {
      this.fail(
        '$inspect.trace must be the first statement of a function, such as the one given to ' +
          '$effect or $derived.by',
        call.node,
      );
    }
    const node = call.node as t.CallExpression;
    if (node.arguments.length > 1 || t.isSpreadElement(node.arguments[0])) {
      this.fail('$inspect.trace takes one label at most', node);
    }
    let label = node.arguments[0] as t.Expression | undefined;
    if (!label) {
      // The rune it is given to, or the function's own name.
      const fnOuter = unwrapTypeParent(fn!);
      const around = fnOuter.parentPath!;
      const callee =
        around.isCallExpression() && fnOuter.listKey === 'arguments'
          ? unwrapTypes(around.node.callee)
          : null;
      const rune = callee ? this.code.slice(callee.start!, callee.end!) : null;
      const owner =
        rune && /^\$(effect|derived)/.test(rune)
          ? rune
          : (functionName(fn as NodePath<t.Function>) ?? 'a function');
      label = t.stringLiteral(`${owner} at line ${node.loc?.start.line ?? '?'}`);
    }
    this.traces.push({ call: call as NodePath<t.CallExpression>, label });
  }

  private findRune(base: (typeof RUNES)[number], reference: NodePath): void {
    let callee = unwrapTypeParent(reference);
    let property: string | null = null;
    const parent = callee.parentPath!;
    if (parent.isMemberExpression() && callee.key === 'object') {
      const { property: key, computed } = parent.node;
      if (computed || !t.isIdentifier(key)) this.fail(`unknown use of ${base}: write the name out, as in ${base}(…)`, parent.node);
      property = key.name;
      callee = unwrapTypeParent(parent);
    }
    const written = property ? `${base}.${property}` : base;
    const call = callee.parentPath!;
    if (written === '$inspect.trace') {
      this.findTrace(call);
      return;
    }
    if (base === '$inspect') {
      if (property) {
        this.fail(
          `unknown rune ${written}: there are $inspect(…) and $inspect(…).with(…)`,
          reference.node,
        );
      }
      if (!call.isCallExpression() || callee.key !== 'callee') {
        this.fail('$inspect can only be called, as in `$inspect(value)`', reference.node);
      }
      this.findInspect(call);
      return;
    }
    if (!call.isCallExpression() || callee.key !== 'callee') {
      const example = base === '$effect' ? `${written}(() => …)` : `let x = ${written}(…)`;
      this.fail(`${written} can only be called, as in \`${example}\``, reference.node);
    }
    if (written === '$effect.tracking') {
      // It only asks, so it can be anywhere.
      if (call.node.arguments.length > 0) this.fail(`${written} takes nothing`, call.node);
      this.questions.push(call);
      return;
    }
    if (base === '$effect') {
      if (!['$effect', '$effect.pre', '$effect.root'].includes(written)) {
        this.fail(
          `unknown rune ${written}: there are $effect.tracking(), $effect(…), ` +
            '$effect.pre(…) and $effect.root(…)',
          reference.node,
        );
      }
      if (call.node.arguments.length !== 1) {
        this.fail(`${written} needs a function and nothing else: \`${written}(() => …)\``, call.node);
      }
      const rune = written as Effect['rune'];
      this.effects.push({ rune, call, outer: call, unit: null, inputs: [] });
      return;
    }
    if (written === '$state.snapshot') {
      this.snapshots.push(call);
      return;
    }
    if (!['$state', '$state.raw', '$derived', '$derived.by'].includes(written)) {
      const forms =
        base === '$state'
          ? '$state(…), $state.raw(…) and $state.snapshot(…)'
          : '$derived(…) and $derived.by(…)';
      this.fail(`unknown rune ${written}: there are ${forms}`, reference.node);
    }
    const rune = written as Rune;
    if (rune.startsWith('$derived') && call.node.arguments.length === 0) {
      const needs =
        rune === '$derived' ? 'an expression: `$derived(a + b)`' : 'a function: `$derived.by(() => …)`';
      this.fail(`${rune} needs ${needs}`, call.node);
    }
    const field = this.findField(rune, call);
    if (field) this.fields.push(field);
    else this.declarations.push(this.declare(rune, call));
  }

  /** `$inspect(…)`, with the `.with(…)` that may follow it. */
  private findInspect(call: NodePath<t.CallExpression>): void {
    if (call.node.arguments.length === 0) {
      this.fail('$inspect needs at least one value: `$inspect(count)`', call.node);
    }
    let outer = call;
    const outerCall = unwrapTypeParent(call);
    const member = outerCall.parentPath;
    if (member?.isMemberExpression() && outerCall.key === 'object') {
      const { property, computed } = member.node;
      const named = !computed && t.isIdentifier(property) && property.name === 'with';
      const outerMember = unwrapTypeParent(member);
      const applied = outerMember.parentPath;
      if (!named || !applied?.isCallExpression() || outerMember.key !== 'callee') {
        this.fail('there is only .with(…) after $inspect(…)', member.node);
      }
      if (applied.node.arguments.length !== 1) {
        this.fail(
          '.with needs a function and nothing else: `$inspect(x).with(console.trace)`',
          applied.node,
        );
      }
      outer = applied;
    }
    this.effects.push({ rune: '$inspect', call, outer, unit: null, inputs: [] });
  }

  /** Checks where a rune is, and works out what kind of code declares it. */
  private declare(rune: Rune, call: NodePath<t.CallExpression>): Declaration {
    const value = unwrapTypeParent(call);
    const declarator = value.parentPath!;
    const statement = declarator.parentPath;
    if (
      !declarator.isVariableDeclarator() ||
      value.key !== 'init' ||
      !t.isIdentifier(declarator.node.id) ||
      !statement?.isVariableDeclaration() ||
      (statement.node.kind !== 'const' && statement.node.kind !== 'let') ||
      statement.parentPath.isFor()
    ) {
      this.fail(
        `${rune} can only initialize a variable of its own: \`let x = ${rune}(…)\``,
        call.node,
      );
    }
    if (declarator.findParent((p) => p.isClass() && isReactClass(p.node))) {
      this.fail('class components cannot use runes: write a function component', call.node);
    }
    if (declarator.findParent((p) => p.isClass())) {
      this.fail(
        `${rune} cannot declare a variable inside a class: use a class field, or ` +
          `this.name = ${rune}(…) in the constructor`,
        call.node,
      );
    }
    const binding = declarator.scope.getBinding((declarator.node.id as t.Identifier).name)!;
    const found: Declaration = {
      rune,
      call,
      declarator,
      binding,
      unit: null,
      factory: null,
      lazy: false,
      inputs: null,
    };

    const fn = declarator.getFunctionParent() as NodePath<t.Function> | null;
    if (!fn) {
      const holder = statement.parentPath!;
      if (!holder.isProgram() && !holder.isExportNamedDeclaration()) {
        this.fail(`${rune} must be at the top level of the module: move it out of the block`, call.node);
      }
      this.requireRuneFile(call.node);
    } else {
      found.unit = this.unitOf.get(fn.node) ?? null;
      if (found.unit) {
        this.checkHookRules(statement, fn, call.node);
        found.unit.used = true;
        // Decided now: later, reads of state are calls too.
        const [initial] = call.node.arguments;
        found.lazy = rune.startsWith('$state') && !!initial && callsSomething(initial);
      } else {
        if (this.unitAround(fn)) {
          this.fail(
            `${rune} must be at the top level of a component or hook, not in a function inside it: ` +
              'declare it at the top of the component or hook and use the variable in the function',
            call.node,
          );
        }
        const name = functionName(fn);
        if (name && (COMPONENT_NAME.test(name) || HOOK_NAME.test(name))) {
          this.fail(
            fn.node.async
              ? ASYNC_COMPONENT
              : NESTED_COMPONENT,
            call.node,
          );
        }
        found.factory = fn;
        this.requireRuneFile(call.node);
      }
    }
    this.runes.set(binding, found);
    return found;
  }

  private requireRuneFile(
    node: t.Node,
    what = 'state declared outside a component or custom hook can be shared between files, so it',
  ): void {
    if (RUNE_FILE.test(this.filename)) return;
    const file = this.filename.split(/[\\/]/).pop()!;
    const renamed = file.replace(/(\.[cm]?[jt]sx?)$/, '.rune$1');
    this.fail(`${what} must be in a *.rune file: rename ${file} to ${renamed}`, node);
  }

  /**
   * A reactive built-in made outside a component or hook is state that may be
   * shared, so like other such state it has to be in a *.rune file.
   */
  private checkReactive(): void {
    for (const binding of Object.values(this.program.scope.bindings)) {
      if (binding.kind !== 'module') continue;
      if ((binding.path.parent as t.ImportDeclaration).source.value !== REACTIVITY) continue;
      for (const path of binding.referencePaths) {
        const callee = unwrapTypeParent(path);
        if (callee.key !== 'callee' || !callee.parentPath?.isNewExpression()) continue;
        const name = binding.identifier.name;
        const expr = unwrapTypeParent(callee.parentPath);
        const holder = expr.parentPath!;
        if (
          (holder.isClassProperty() || holder.isClassPrivateProperty()) &&
          expr.key === 'value' &&
          !holder.node.static &&
          this.fields.some((f) => f.owner.node === holder.parentPath!.parentPath!.node)
        ) {
          const field = t.isPrivateName(holder.node.key)
            ? `#${holder.node.key.id.name}`
            : t.isIdentifier(holder.node.key)
              ? holder.node.key.name
              : 'the field';
          this.fail(
            `a ${name} in a plain field is not seen by components that hold the instance: write ` +
              `${field} = $state(new ${name}(…))`,
            callee.parentPath.node,
          );
        }
        if (this.unitAround(path)) continue;
        this.requireRuneFile(
          path.node,
          `a ${name} made outside a component or custom hook can be shared between files, so it`,
        );
      }
    }
  }

  // Class fields

  /** The class field that this rune is, if it is one. */
  private findField(rune: Rune, call: NodePath<t.CallExpression>): Field | null {
    const value = unwrapTypeParent(call);
    const at = value.parentPath!;
    const { node } = at;
    let key: t.Node;
    let computed = false;
    if (
      (t.isClassProperty(node) || t.isClassPrivateProperty(node) || t.isClassAccessorProperty(node)) &&
      value.key === 'value'
    ) {
      if (t.isClassAccessorProperty(node)) {
        this.fail('an accessor field cannot hold a rune: leave out `accessor`', call.node);
      }
      if (node.static) this.fail('a static field cannot hold a rune: keep the state at module level instead', call.node);
      if ((node as t.ClassProperty).decorators?.length) {
        this.fail('a field with a rune cannot have a decorator: remove the decorator', call.node);
      }
      key = node.key;
      computed = !!(node as t.ClassProperty).computed;
    } else if (
      t.isAssignmentExpression(node) &&
      value.key === 'right' &&
      t.isMemberExpression(node.left) &&
      t.isThisExpression(node.left.object)
    ) {
      key = node.left.property;
      computed = node.left.computed;
      const statement = at.parentPath!;
      const method = statement.parentPath?.parentPath;
      if (
        node.operator !== '=' ||
        !statement.isExpressionStatement() ||
        !method?.isClassMethod({ kind: 'constructor' })
      ) {
        this.fail(
          `${rune} can be assigned to a field only by a statement at the top level of the constructor`,
          call.node,
        );
      }
    } else {
      return null;
    }
    if (computed || !(t.isIdentifier(key) || t.isPrivateName(key))) {
      this.fail('a field with a rune needs a plain name, as in `done = $state(false)`', call.node);
    }
    const owner = at.findParent((p) => p.isClass()) as NodePath<t.Class>;
    if (isReactClass(owner.node)) {
      this.fail('class components cannot use runes: write a function component', call.node);
    }
    if (owner.getFunctionParent()) {
      this.fail(
        'a class with runes must be declared at the top level of the module: move the class out of ' +
          'the function or block',
        call.node,
      );
    }
    this.requireRuneFile(call.node, 'a class with runes');
    const isPrivate = t.isPrivateName(key);
    const name = t.isPrivateName(key) ? key.id.name : (key as t.Identifier).name;
    return { rune, call, owner, at, name, isPrivate, shadows: [] };
  }

  private checkField(field: Field): void {
    const { rune, call, owner, at, name, isPrivate } = field;
    const shown = isPrivate ? `#${name}` : name;
    const assigned = at.isAssignmentExpression();
    for (const member of owner.get('body').get('body') as NodePath[]) {
      const node = member.node as t.ClassProperty;
      if (member.node === at.node || node.static || memberName(node) !== shown) continue;
      const property = t.isClassProperty(node) || t.isClassPrivateProperty(node);
      if (!assigned || !property) this.fail(`${shown} is declared twice in this class: remove one of them`, call.node);
      if (node.value) {
        this.fail(
          `${shown} already has a value: leave it out, the constructor gives it with ${rune}`,
          call.node,
        );
      }
      // A private one is where the signal goes.
      if (!isPrivate) field.shadows.push(member);
    }

    if (!isPrivate) {
      const ctor = owner.node.body.body.find(
        (m): m is t.ClassMethod => t.isClassMethod(m) && m.kind === 'constructor',
      );
      for (const param of ctor?.params ?? []) {
        if (!t.isTSParameterProperty(param)) continue;
        const inner = t.isAssignmentPattern(param.parameter) ? param.parameter.left : param.parameter;
        if (t.isIdentifier(inner) && inner.name === name) {
          this.fail(
            `${name} is a parameter property of the constructor and cannot also hold ${rune}: ` +
              'use a plain constructor parameter instead',
            call.node,
          );
        }
      }
    }

    const writes = writesIn(owner, name, isPrivate).filter((write) => write.node !== at.node);
    if (assigned) {
      const constructor = at.getFunctionParent()!;
      const early = writes.some(
        (write) => write.node.start! < at.node.start! && write.isDescendant(constructor),
      );
      if (early) {
        this.fail(`give ${shown} its ${rune} before anything else writes it`, call.node);
      }
    }
    if (rune.startsWith('$derived')) this.checkDerivedField(call);
  }

  /**
   * A component hears of an instance's own fields. A `$derived` field that reads
   * other state would change without the component knowing.
   */
  private checkDerivedField(call: NodePath<t.CallExpression>): void {
    const argument = call.get('arguments')[0] as NodePath;
    for (const binding of Object.values(this.program.scope.bindings)) {
      const name = binding.identifier.name;
      // A capitalized import is a class, in the way these things are named.
      const shared = this.runes.has(binding) || (isRuneImport(binding) && !COMPONENT_NAME.test(name));
      if (!shared) continue;
      for (const path of binding.referencePaths) {
        if (path.node !== argument.node && !path.isDescendant(argument)) continue;
        if (inTypePosition(path) || isCall(unwrapTypeParent(path))) continue;
        this.fail(
          `a $derived field cannot read ${name}: it is state outside this object, so a component ` +
            'that shows the object would not update when it changes. Keep it in a $state field ' +
            'of the class, or compute this with $derived in the component',
          path.node,
        );
      }
    }
  }

  /** Reads and writes of `#name` where `#name` holds a signal. */
  private findPrivateUses(reads: NodePath[], writes: Write[]): void {
    for (const { owner, name, isPrivate, at } of this.fields) {
      if (!isPrivate) continue;
      for (const path of privateUses(owner, name)) {
        const outer = unwrapTypeParent(path);
        const parent = outer.parentPath!;
        const assigned = outer.key === 'left' && parent.isAssignmentExpression();
        if (assigned && parent.node === at.node) continue;
        if (assigned || parent.isUpdateExpression()) {
          const node = parent.node as t.AssignmentExpression | t.UpdateExpression;
          const target = path.node as t.MemberExpression;
          const once = t.isAssignmentExpression(node) && node.operator === '=';
          // Other writes also read, which evaluates the object a second time.
          if (!once && !isPlainReference(target.object)) {
            this.fail(`write to #${name} through \`this\` or a variable: keep the object in one first`, target);
          }
          writes.push({ path: parent, handle: () => t.cloneNode(target) });
        } else if (isPatternTarget(outer)) {
          this.fail(
            `assign to #${name} on its own: destructuring assignment and for loops cannot write state`,
            path.node,
          );
        } else {
          reads.push(path);
        }
      }
    }
  }

  private rewritePrivateRead(path: NodePath): void {
    const node = path.node as t.MemberExpression | t.OptionalMemberExpression;
    const get = t.identifier('get');
    const call = t.isOptionalMemberExpression(node)
      ? t.optionalCallExpression(t.optionalMemberExpression(node, get, false, false), [], false)
      : t.callExpression(t.memberExpression(node, get), []);
    path.replaceWith(located(call, node));
    this.changed = true;
  }

  /**
   * A private field holds its signal itself. A public one becomes accessors over
   * a private field, as Svelte does it.
   */
  private rewriteField({ rune, call, owner, at, name, isPrivate, shadows }: Field): void {
    const node = call.node;
    const argument = node.arguments[0] as t.Expression | undefined;
    const helper =
      rune === '$state' ? 'field' : rune === '$state.raw' ? 'rawField' : 'derivedField';
    const value =
      rune === '$derived'
        ? t.arrowFunctionExpression([], argument!)
        : (argument ?? t.identifier('undefined'));
    const created = t.callExpression(this.helper(helper), [
      t.thisExpression(),
      t.stringLiteral(isPrivate ? `#${name}` : name),
      value,
    ]);
    created.typeParameters = node.typeParameters;
    located(created, node);
    this.changed = true;

    if (isPrivate) {
      if (at.isAssignmentExpression()) at.get('right').replaceWith(created);
      else {
        (at.get('value') as NodePath).replaceWith(created);
        (at.node as t.ClassPrivateProperty).typeAnnotation = null;
      }
      return;
    }

    let slot = name;
    const taken = privateNames(owner.node);
    while (taken.has(slot)) slot += '_';
    const hidden = () => t.privateName(t.identifier(slot));
    const signal = () => t.memberExpression(t.thisExpression(), hidden());
    const onSignal = (method: string, args: t.Expression[]) =>
      t.callExpression(t.memberExpression(signal(), t.identifier(method)), args);
    const accessor = (kind: 'get' | 'set', params: t.Identifier[], body: t.Statement) =>
      located(
        t.classMethod(kind, t.identifier(name), params, t.blockStatement([body])),
        at.node,
      );
    const next = t.identifier('value');
    const members: t.ClassBody['body'] = [
      accessor('get', [], t.returnStatement(onSignal('get', []))),
      accessor('set', [next], t.expressionStatement(onSignal('set', [t.cloneNode(next)]))),
    ];
    const property = (initial: t.Expression | null) =>
      located(t.classPrivateProperty(hidden(), initial), at.node);

    if (!at.isAssignmentExpression()) {
      at.replaceWithMultiple([property(created), ...members]);
      return;
    }
    (at.node as t.AssignmentExpression).left = located(signal(), (at.node as t.AssignmentExpression).left);
    at.get('right').replaceWith(created);
    for (const shadow of shadows) shadow.remove();
    const body = owner.node.body.body;
    const constructor = body.findIndex((m) => t.isClassMethod(m) && m.kind === 'constructor');
    body.splice(constructor, 0, property(null), ...members);
  }

  // Effects

  /**
   * In the body of a component or hook an effect is a React hook. Anywhere else it
   * belongs to the effect, root or factory that is running when it is created.
   */
  private placeEffect(effect: Effect, effectCalls: Set<t.Node>): void {
    const { rune, call, outer } = effect;
    const { node } = call;
    if (call.findParent((p) => p.isClass() && isReactClass(p.node))) {
      this.fail('class components cannot use runes: write a function component', node);
    }
    const fn = call.getFunctionParent() as NodePath<t.Function> | null;
    const unit = (fn && this.unitOf.get(fn.node)) ?? null;
    const nested = call.findParent((p) => effectCalls.has(p.node)) !== null;
    const outside = 'an effect outside a component or custom hook';

    if (rune === '$effect.root') {
      if (unit) {
        this.fail(
          '$effect.root here would make a new root on every render: use $effect in a component or hook',
          node,
        );
      }
      if (!nested && !this.unitAround(call)) this.requireRuneFile(node, outside);
      return;
    }
    const statement = unwrapTypeParent(outer).parentPath;
    if (!statement?.isExpressionStatement()) {
      const returns = rune === '$inspect' ? 'has no value' : 'returns nothing';
      this.fail(`${rune} ${returns}: write it as a statement of its own`, node);
    }
    if (nested) return;
    if (unit) {
      this.checkHookRules(statement, fn!, node);
      unit.used = true;
      effect.unit = unit;
      return;
    }
    if (this.unitAround(call)) {
      this.fail(
        `${rune} must be at the top level of a component or hook, not in a function inside it: ` +
          'move the effect to the top of the component or hook',
        node,
      );
    }
    if (!fn) {
      // Logging at module level needs nothing to stop it.
      if (rune === '$inspect') return this.requireRuneFile(node, outside);
      this.fail(
        `${rune} has no component to belong to here: wrap it in $effect.root(() => { … })`,
        node,
      );
    }
    const name = functionName(fn);
    if (name && (COMPONENT_NAME.test(name) || HOOK_NAME.test(name))) {
      this.fail(
        fn.node.async
          ? ASYNC_COMPONENT
          : NESTED_COMPONENT,
        node,
      );
    }
    this.requireRuneFile(node, outside);
  }

  /**
   * The values, other than state, that a component's effect uses: its deps. State
   * is left out because the effect follows what it reads of it while running. A
   * `$derived` or a local function stands for what it uses in turn.
   */
  private effectInputs(
    rune: Effect['rune'] | '$derived',
    call: NodePath<t.CallExpression>,
    code: NodePath[],
    lenient: true,
  ): t.Expression[] | null;
  private effectInputs(
    rune: Effect['rune'] | '$derived',
    call: NodePath<t.CallExpression>,
    code: NodePath[],
    lenient?: boolean,
  ): t.Expression[];
  private effectInputs(
    rune: Effect['rune'] | '$derived',
    call: NodePath<t.CallExpression>,
    code: NodePath[],
    lenient = false,
  ): t.Expression[] | null {
    const found: { binding: Binding; names: string[]; at: number }[] = [];
    const seen = new Set<t.Node>();
    const collect = (code: NodePath) => {
      if (seen.has(code.node)) return;
      seen.add(code.node);
      // Only what is declared around `code`, not inside it.
      let scope: Scope | undefined = code.scope;
      if (scope.path.node === code.node) scope = scope.parent;
      for (; scope && scope !== this.program.scope; scope = scope.parent) {
        for (const binding of Object.values(scope.bindings)) {
          for (const reference of binding.referencePaths) {
            if (reference.node !== code.node && !reference.isDescendant(code)) continue;
            if (!inTypePosition(reference)) use(binding, reference);
          }
        }
      }
    };
    const use = (binding: Binding, reference: NodePath) => {
      const rune = this.runes.get(binding);
      if (rune) {
        if (rune.rune.startsWith('$derived')) collect(rune.call.get('arguments')[0] as NodePath);
        return;
      }
      const fn = localFunction(binding);
      if (fn) return collect(fn);
      found.push({ binding, names: pathRead(binding, reference), at: reference.node.start! });
    };
    for (const each of code) collect(each);

    // `a` covers `a.b`; of two equal paths the first one stays.
    found.sort((a, b) => a.at - b.at);
    const covers = (a: (typeof found)[number], b: (typeof found)[number]) =>
      a.binding === b.binding && a.names.every((name, i) => name === b.names[i]);
    const kept = found.filter(
      (input, i) =>
        !found.some(
          (other, j) =>
            j !== i && covers(other, input) && (other.names.length < input.names.length || j < i),
        ),
    );

    const below = ({ binding: { path, kind } }: (typeof found)[number]) =>
      kind !== 'param' && !path.isFunctionDeclaration() && path.node.start! > call.node.start!;
    if (lenient && kept.some(below)) return null;
    return kept.map((input) => {
      const { binding, names } = input;
      // Called here, so that the import is added only when it is used.
      const compared = (input: t.Expression) =>
        madeInRender(binding) ? t.callExpression(this.helper('fresh'), [input]) : input;
      if (below(input)) {
        const name = binding.identifier.name;
        this.fail(
          `move the ${rune} below ${name}: it starts again when ${name} changes, so ${name} has ` +
            'to be declared first',
          call.node,
        );
      }
      return compared(
        names
          .slice(1)
          .reduce<t.Expression>(
            (object, name) => t.optionalMemberExpression(object, t.identifier(name), false, true),
            t.identifier(names[0]!),
          ),
      );
    });
  }

  private rewriteEffect({ rune, call, outer, unit, inputs }: Effect): void {
    if (rune === '$inspect') {
      // The values are read each time, by the effect that logs them.
      const values = t.arrayExpression(call.node.arguments as t.Expression[]);
      const read = t.arrowFunctionExpression([], values);
      const inspector = outer === call ? [] : outer.node.arguments;
      outer.node.callee = unit ? this.hook('useInspectRune') : this.helper('inspect');
      outer.node.arguments = unit
        ? [read, t.arrayExpression(inputs), ...inspector]
        : [read, ...inspector];
    } else if (unit) {
      call.node.callee = this.hook(rune === '$effect.pre' ? 'usePreEffectRune' : 'useEffectRune');
      call.node.arguments.push(t.arrayExpression(inputs));
    } else {
      call.node.callee = this.helper(rune === '$effect.root' ? 'effectRoot' : 'effect');
    }
    this.changed = true;
  }

  private checkHookRules(
    statement: NodePath,
    fn: NodePath<t.Function>,
    node: t.Node,
  ): void {
    const body = fn.get('body') as NodePath;
    if (statement.parentPath !== body) {
      this.fail(
        'a rune must be at the top level of the component or hook, not in a condition, loop or ' +
          'block: move it to the top of the function',
        node,
      );
    }
    for (const before of (body.node as t.BlockStatement).body) {
      if (before === statement.node) return;
      if (returns(before)) {
        this.fail(
          'a rune cannot come after a return: it would not run on every render, so move it above ' +
            'the return',
          node,
        );
      }
    }
  }

  /** Whether the binding is a signal or computed, read with `.get()`. */
  private isHandle(binding: Binding): boolean {
    return this.handles.has(binding);
  }

  private checkExports(): void {
    for (const declaration of this.declarations) {
      const { binding, rune, unit, call } = declaration;
      const reassigned = binding.constantViolations.length > 0;
      if (reassigned && binding.kind === 'const') {
        this.fail(
          `${binding.identifier.name} is a const: declare it with let to assign to it`,
          binding.constantViolations[0]!.node,
        );
      }
      if (unit || rune.startsWith('$derived') || reassigned) this.handles.add(binding);
      if (unit || !isExported(binding)) continue;
      const name = binding.identifier.name;
      if (rune.startsWith('$derived')) {
        this.fail(
          `${name} is a $derived value and cannot be exported, because an importer could not tell. ` +
            `Export a $state object with a getter, or an object such as ` +
            `{ get ${name}() { return ${name}; } }`,
          call.node,
        );
      }
      if (reassigned) {
        this.fail(
          `${name} is assigned to, so it cannot be exported: an importer would not see the new ` +
            'value. Put it in an exported $state object and assign to its property',
          call.node,
        );
      }
    }
  }

  // Reads and writes

  private findReads(
    reads: { path: NodePath<t.Identifier>; name: string }[],
    memberTags: { path: NodePath<t.JSXIdentifier>; name: string }[],
  ): void {
    const add = (binding: Binding) => {
      const declaration = this.runes.get(binding);
      const moduleLevel = binding.scope === this.program.scope;
      for (const path of binding.referencePaths) {
        if (inTypePosition(path) || isExportReference(path)) continue;
        const outer = unwrapTypeParent(path);
        const call = isCall(outer);
        const callee = call || (outer.key === 'callee' && !!outer.parentPath?.isNewExpression());
        const unit = moduleLevel ? this.unitAround(path) : null;
        // A factory or class of shared state, used while rendering (also in a
        // callback such as useMemo's), must find a render scope to be able to complain.
        if (unit && this.isSharedImport(binding) && callee) {
          unit.used = true;
        }
        if (!unit && moduleLevel && (declaration || this.isStateImport(binding))) {
          this.checkNotInNestedComponent(binding, path);
        }
        const route =
          unit !== null &&
          !inParameters(path, unit.fn) &&
          !this.inInitialValue(path) &&
          // A hook such as useMemo or useCallback keeps a call by its own deps.
          !(call && inHookCallback(outer, unit.fn)) &&
          this.routes(binding, path);
        if (!route && !this.isHandle(binding)) continue;
        if (path.isJSXIdentifier()) {
          if (path.parentPath.isJSXMemberExpression() && path.key === 'object') {
            const name = route ? this.routedName(unit!, binding) : binding.identifier.name;
            if (route) addKeys(unit!, binding, path);
            memberTags.push({ path, name });
            continue;
          }
          if (!declaration) continue;
          this.fail(
            `${binding.identifier.name} cannot be used as a tag: copy it to a plain const first`,
            path.node,
          );
        }
        const name = route ? this.routedName(unit!, binding) : binding.identifier.name;
        if (route && call) unit!.called.add(binding);
        else if (route) addKeys(unit!, binding, path);
        reads.push({ path: path as NodePath<t.Identifier>, name });
      }
    };

    for (const binding of Object.values(this.program.scope.bindings)) add(binding);
    for (const { binding } of this.declarations) {
      if (binding.scope !== this.program.scope) add(binding);
    }
  }

  private enclosingBlockStatement(path: NodePath): NodePath<t.Statement> {
    let current: NodePath | null = path;
    while (current) {
      if (
        current.isStatement() &&
        (current.parentPath?.isBlockStatement() ||
          current.parentPath?.isSwitchCase() ||
          current.parentPath?.isProgram())
      ) {
        return current;
      }
      if (current.parentPath?.isArrowFunctionExpression() && current.key === 'body') {
        const arrow = current.parentPath;
        if (!t.isBlockStatement(arrow.node.body)) {
          const expr = arrow.node.body;
          arrow
            .get('body')
            .replaceWith(t.blockStatement([located(t.returnStatement(expr), expr)]));
        }
        const stmts = arrow.get('body').get('body') as NodePath<t.Statement>[];
        return stmts[stmts.length - 1]!;
      }
      current = current.parentPath;
    }
    throw new Error('unreachable: no enclosing statement');
  }

  private rewriteMemberTags(tags: { path: NodePath<t.JSXIdentifier>; name: string }[]): void {
    const byStmt = new Map<t.Statement, Map<string, string>>();
    for (const { path, name } of tags) {
      const statement = this.enclosingBlockStatement(path);
      let map = byStmt.get(statement.node);
      if (!map) byStmt.set(statement.node, (map = new Map()));
      let local = map.get(name);
      if (!local) {
        const unit = this.unitAround(path);
        const scope = unit ? unit.fn.scope : statement.scope;
        const localTaken = new Set<string>(unit ? unit.routed.values() : []);
        if (unit) localTaken.add(unit.scopeName);
        do {
          local = scope.generateUid(name);
        } while (this.allNames.has(local) || this.taken.has(local) || localTaken.has(local));
        this.taken.add(local);
        map.set(name, local);
        statement.insertBefore(
          t.variableDeclaration('const', [
            t.variableDeclarator(
              t.identifier(local),
              t.callExpression(t.memberExpression(t.identifier(name), t.identifier('get')), []),
            ),
          ]),
        );
      }
      path.replaceWith(located(t.jsxIdentifier(local), path.node));
      this.changed = true;
    }
  }

  /**
   * Whether this is part of what a component's `$state` starts with. That is read
   * once, and has to be the state itself rather than the snapshot a hook gives.
   */
  private inInitialValue(path: NodePath): boolean {
    return this.declarations.some(
      (d) => d.unit && d.rune.startsWith('$state') && path.isDescendant(d.call),
    );
  }

  /**
   * Whether a component reads this module binding through a hook. React Compiler
   * treats module bindings as constants, and any of them may be reactive.
   */
  private routes(binding: Binding, reference: NodePath): boolean {
    if (this.runes.has(binding)) return true;
    // A plain variable that is assigned somewhere is left alone.
    if (binding.constantViolations.length > 0) return false;
    // React Compiler rejects a hook that is passed around as a value.
    if (HOOK_NAME.test(binding.identifier.name)) return false;

    const outer = unwrapTypeParent(reference);
    const parent = outer.parentPath!;
    if (reference.isJSXIdentifier()) {
      if (!parent.isJSXMemberExpression() || outer.key !== 'object') return false;
      if (
        binding.kind === 'module' &&
        t.isImportNamespaceSpecifier(binding.path.node) &&
        !this.isSharedImport(binding)
      ) {
        return false;
      }
      if (binding.kind === 'module') {
        const source = (binding.path.parent as t.ImportDeclaration).source.value;
        if (source === PACKAGE || source === REACTIVITY || REACT_PACKAGE.test(source)) return false;
      }
      return true;
    }

    const callee = outer.key === 'callee';
    // A call can read state, which the component then hears of only through a hook.
    if (callee && (parent.isCallExpression() || parent.isOptionalCallExpression())) {
      return this.callReadsState(binding);
    }
    if (callee || (parent.isTaggedTemplateExpression() && outer.key === 'tag')) return false;

    if (binding.kind === 'module') {
      const source = (binding.path.parent as t.ImportDeclaration).source.value;
      if (source === PACKAGE || source === REACTIVITY || REACT_PACKAGE.test(source)) return false;
    } else if (isPlainlyConstant(binding)) {
      return false;
    }
    // `Hooks.useThing()` must stay a call that React can recognize.
    if (
      parent.isMemberExpression() &&
      outer.key === 'object' &&
      t.isIdentifier(parent.node.property) &&
      HOOK_NAME.test(parent.node.property.name)
    ) {
      return false;
    }
    return true;
  }

  /**
   * Whether calling this module binding may read state: it comes from shared
   * state, or it is a function of this file that reads module state, also
   * through other such functions.
   */
  private callReadsState(binding: Binding, seen = new Set<Binding>()): boolean {
    const name = binding.identifier.name;
    if (COMPONENT_NAME.test(name) || binding.scope !== this.program.scope) return false;
    if (this.isStateImport(binding)) return true;
    const known = this.readsState.get(binding);
    if (known !== undefined) return known;
    const fn = localFunction(binding);
    if (!fn || seen.has(binding)) return false;
    seen.add(binding);
    let reads = false;
    fn.traverse({
      Identifier: (path) => {
        if (reads || !path.isReferencedIdentifier()) return;
        const used = path.scope.getBinding(path.node.name);
        if (!used || used.scope !== this.program.scope || used === binding) return;
        if (this.runes.has(used) || this.isStateImport(used)) reads = true;
        else if (localFunction(used) && this.callReadsState(used, seen)) reads = true;
        if (reads) path.stop();
      },
    });
    this.readsState.set(binding, reads);
    return reads;
  }

  private routedName(unit: Unit, binding: Binding): string {
    let name = unit.routed.get(binding);
    if (!name) {
      const local = collectLocalNames(unit.fn);
      const used = new Set(unit.routed.values());
      do {
        name = this.program.scope.generateUid(binding.identifier.name);
      } while (
        local.has(name) ||
        used.has(name) ||
        name === unit.scopeName ||
        this.taken.has(name)
      );
      this.taken.add(name);
      unit.routed.set(binding, name);
      unit.used = true;
    }
    return name;
  }

  private findWrites(writes: Write[]): void {
    for (const binding of this.handles) {
      for (const path of binding.constantViolations) {
        const target = path.isAssignmentExpression()
          ? path.node.left
          : path.isUpdateExpression()
            ? path.node.argument
            : null;
        if (!target || !t.isIdentifier(target)) {
          this.fail(
            `assign to ${binding.identifier.name} on its own: destructuring assignment and for ` +
              'loops cannot write state',
            path.node,
          );
        }
        const moduleLevel = binding.scope === this.program.scope;
        const unit = moduleLevel ? this.unitAround(path) : null;
        if (unit) this.routedName(unit, binding);
        const name = () => (unit ? unit.routed.get(binding)! : binding.identifier.name);
        writes.push({ path, handle: () => located(t.identifier(name()), target) });
      }
    }
  }

  private rewriteRead(path: NodePath<t.Identifier>, name: string): void {
    const parent = path.parent;
    if (t.isObjectProperty(parent) && parent.shorthand) {
      parent.shorthand = false;
      if (parent.extra) delete parent.extra.shorthand;
    }
    const id = t.cloneNode(path.node);
    id.name = name;
    path.replaceWith(located(t.callExpression(t.memberExpression(id, t.identifier('get')), []), id));
    this.changed = true;
  }

  private rewriteWrite({ path, handle }: Write): void {
    const node = path.node as t.AssignmentExpression | t.UpdateExpression;
    const method = (key: string, args: t.Expression[]) =>
      located(t.callExpression(t.memberExpression(handle(), t.identifier(key)), args), node);
    const get = () => method('get', []);
    const set = (value: t.Expression) => method('set', [value]);

    let next: t.Expression;
    if (t.isUpdateExpression(node)) {
      const by = node.operator === '++' ? 1 : -1;
      const helper = this.helper(node.prefix ? 'updatePre' : 'update');
      const amount = by === 1 ? t.numericLiteral(1) : t.unaryExpression('-', t.numericLiteral(1));
      next = located(t.callExpression(helper, [handle(), amount]), node);
    } else if (node.operator === '=') {
      next = set(node.right);
    } else if (['??=', '||=', '&&='].includes(node.operator)) {
      const operator = node.operator.slice(0, -1) as t.LogicalExpression['operator'];
      next = t.logicalExpression(operator, get(), set(node.right));
    } else {
      const operator = node.operator.slice(0, -1) as t.BinaryExpression['operator'];
      next = set(t.binaryExpression(operator, get(), node.right));
    }
    path.replaceWith(next);
    this.changed = true;
  }

  private findFactoryHookCalls(): void {
    for (const reference of this.factoryHook?.referencePaths ?? []) {
      if (!isCall(unwrapTypeParent(reference))) continue;
      const unit = this.unitAround(reference);
      if (unit) unit.used = true;
    }
  }

  /** An import of shared state, rather than of a class or component. */
  private isStateImport(binding: Binding): boolean {
    return (
      this.isSharedImport(binding) &&
      !COMPONENT_NAME.test(binding.identifier.name) &&
      !HOOK_NAME.test(binding.identifier.name)
    );
  }

  /**
   * A component that is not at the top level of the file reads module state
   * directly, without a hook, so it would never update.
   */
  private checkNotInNestedComponent(binding: Binding, reference: NodePath): void {
    for (let fn = reference.getFunctionParent(); fn; fn = fn.parentPath.getFunctionParent()) {
      if (fn.node.async || fn.node.generator) continue;
      const name = componentName(fn);
      if (!name || !containsJsx(fn)) continue;
      this.fail(
        `${name} reads ${binding.identifier.name}, which is shared state, but it is not declared at ` +
          'the top level of the file, so it would not update when the state changes. Move it to ' +
          'the top level',
        reference.node,
      );
    }
  }

  private isSharedImport(binding: Binding): boolean {
    if (binding.kind !== 'module') return false;
    const source = (binding.path.parent as t.ImportDeclaration).source.value;
    return (
      source === REACTIVITY || source === WINDOW || RUNE_IMPORT.test(source) || this.shared.has(source)
    );
  }

  /**
   * The same for what this file itself declares. If it creates state in a class or
   * a function, or has a helper that calls into shared state, any of its classes
   * and functions may lead there.
   */
  private findOwnCalls(): void {
    const leads =
      this.fields.length > 0 ||
      this.declarations.some((d) => d.factory) ||
      Object.values(this.program.scope.bindings).some(
        (binding) =>
          this.isSharedImport(binding) &&
          binding.referencePaths.some(
            (path) => unwrapTypeParent(path).key === 'callee' && !this.unitAround(path),
          ),
      );
    if (!leads) return;
    for (const binding of Object.values(this.program.scope.bindings)) {
      const { node } = binding.path;
      const value = t.isVariableDeclarator(node) && node.init ? unwrapTypes(node.init) : node;
      if (!t.isClass(value) && !t.isFunction(value)) continue;
      // A hook with runes has a scope of its own.
      if (HOOK_NAME.test(binding.identifier.name)) continue;
      for (const reference of binding.referencePaths) {
        if (unwrapTypeParent(reference).key !== 'callee') continue;
        const unit = this.unitAround(reference);
        if (unit) unit.used = true;
      }
    }
  }

  // Object accessors

  /** Object literals with get or set in components and hooks, inner ones first. */
  private findAccessorObjects(): NodePath<t.ObjectExpression>[] {
    const found: NodePath<t.ObjectExpression>[] = [];
    for (const unit of this.units) {
      if (!unit.used) continue;
      unit.fn.traverse({
        ObjectExpression: (path) => {
          let accessor = false;
          for (const property of path.get('properties')) {
            if (isAccessor(property.node)) {
              accessor = true;
              this.checkAccessor(property as NodePath<t.ObjectMethod>);
            } else if (accessor && property.isSpreadElement()) {
              this.fail('a spread cannot follow a getter or setter in the same object: put the spread first', property.node);
            }
          }
          if (accessor) found.push(path);
        },
      });
    }
    return found.sort((a, b) => b.node.start! - a.node.start!);
  }

  private checkAccessor(method: NodePath<t.ObjectMethod>): void {
    const refuse = (path: NodePath) =>
      this.fail(
        'a getter or setter in a component or hook cannot use `this` or `super`: refer to the ' +
          'variables directly',
        path.node,
      );
    method.traverse({
      ThisExpression: refuse,
      Super: refuse,
      // Their `this` is their own.
      Function: (path) => {
        if (!path.isArrowFunctionExpression()) path.skip();
      },
      Class: (path) => path.skip(),
    });
  }

  private rewriteAccessors(path: NodePath<t.ObjectExpression>): void {
    const plain: t.ObjectExpression['properties'] = [];
    interface Layer {
      kind: 'static' | 'pure' | 'impure';
      pureId?: string;
      definitions: t.ObjectProperty[];
      byKey: Map<string, t.ObjectExpression>;
    }
    const layers: Layer[] = [];
    const pushLayer = (kind: Layer['kind'], pureId?: string): Layer => {
      const layer: Layer = { kind, pureId, definitions: [], byKey: new Map() };
      layers.push(layer);
      return layer;
    };

    for (const property of path.node.properties) {
      if (!isAccessor(property)) {
        plain.push(property);
        continue;
      }
      const norm = normalizeAccessorKey(property);
      const last = layers.at(-1);
      let layer: Layer;
      if (!norm) {
        layer = pushLayer('impure');
      } else if (norm.kind === 'static') {
        layer = last?.kind === 'static' ? last : pushLayer('static');
      } else {
        layer =
          last?.kind === 'pure' && last.pureId === norm.id
            ? last
            : pushLayer('pure', norm.id);
      }

      let definition = norm ? layer.byKey.get(norm.id) : undefined;
      if (!definition) {
        definition = t.objectExpression([]);
        if (norm) layer.byKey.set(norm.id, definition);
        layer.definitions.push(
          t.objectProperty(property.key as t.Expression, definition, property.computed),
        );
      }
      const method = t.objectMethod(
        'method',
        t.identifier(property.kind),
        property.params,
        property.body,
      );
      method.returnType = property.returnType;
      definition.properties.push(located(method, property));
    }

    let expr: t.Expression = t.objectExpression(plain);
    for (const layer of layers) {
      expr = t.callExpression(this.helper('accessors'), [
        expr,
        t.objectExpression(layer.definitions),
      ]);
    }
    path.replaceWith(located(expr, path.node));
    this.changed = true;
  }

  // Declarations

  private rewriteDeclaration(declaration: Declaration): void {
    const { rune, call, declarator, binding, unit, lazy, inputs } = declaration;
    const node = call.node;
    const id = declarator.node.id as t.Identifier;
    const annotation = t.isTSTypeAnnotation(id.typeAnnotation)
      ? id.typeAnnotation.typeAnnotation
      : null;
    let [argument] = node.arguments as [t.Expression | undefined];

    // `$state(x) as T` asserts something about x, not about what replaces the call.
    let wrapper: NodePath = call;
    while (wrapper.parentPath !== declarator) wrapper = wrapper.parentPath!;
    for (let w = wrapper.node; w !== node; w = (w as t.TSAsExpression).expression) {
      const copy = t.cloneNode(w, false) as t.TSAsExpression;
      copy.expression = argument ?? t.identifier('undefined');
      argument = copy;
    }

    let typeArguments = node.typeParameters ?? null;
    if (!typeArguments && annotation && this.isHandle(binding)) {
      const type =
        node.arguments.length === 0 && rune.startsWith('$state')
          ? t.tsUnionType([annotation, t.tsUndefinedKeyword()])
          : annotation;
      typeArguments = t.tsTypeParameterInstantiation([type]);
    }

    const derived = () =>
      rune === '$derived.by' ? argument! : t.arrowFunctionExpression([], argument!);
    const value = () => argument ?? t.identifier('undefined');
    const initial = () =>
      lazy
        ? t.callExpression(this.helper('lazy'), [t.arrowFunctionExpression([], value())])
        : value();
    const create = (callee: t.Expression, args: t.Expression[]) => {
      const created = t.callExpression(callee, args);
      created.typeParameters = typeArguments;
      return located(created, node);
    };

    let init: t.Expression;
    if (unit) {
      const scope = t.identifier(unit.scopeName);
      init =
        rune === '$state'
          ? create(this.hook('useStateRune'), [scope, initial()])
          : rune === '$state.raw'
            ? create(this.hook('useRawRune'), [scope, initial()])
            : create(
                this.hook(
                  binding.constantViolations.length > 0 ? 'useWritableDerivedRune' : 'useDerivedRune',
                ),
                [scope, derived(), ...(inputs ? [t.arrayExpression(inputs)] : [])],
              );
    } else if (rune.startsWith('$derived')) {
      init = create(this.helper('computed'), [derived()]);
    } else if (this.isHandle(binding)) {
      init = create(this.helper(rune === '$state' ? 'state' : 'raw'), [value()]);
    } else {
      init = rune === '$state' ? create(this.helper('proxy'), [value()]) : value();
    }
    declarator.get('init').replaceWith(init);

    if (this.isHandle(binding)) {
      id.typeAnnotation = null;
      // The handle itself is never assigned.
      const statement = declarator.parentPath.node as t.VariableDeclaration;
      if (statement.declarations.length === 1) statement.kind = 'const';
    }
    this.changed = true;
  }

  private addAssertions(): void {
    const factories = new Set(this.declarations.flatMap((d) => (d.factory ? [d.factory] : [])));
    for (const factory of factories) {
      const body = factory.node.body as t.BlockStatement;
      const name = functionName(factory) ?? 'a factory';
      body.body.unshift(
        t.expressionStatement(
          t.callExpression(this.helper('assertNotRendering'), [t.stringLiteral(name)]),
        ),
      );
    }
  }

  // The shape of components and hooks

  private rewriteUnits(): void {
    // Wrappers of function declarations go before the other code, so that code
    // above a declaration can still use the component.
    const early: t.Statement[] = [];
    // Last statement first, so that replacing one leaves the others in place.
    const rewritten = new Set<NodePath>();
    for (const unit of [...this.units].reverse()) {
      if (!unit.used) continue;
      if (rewritten.has(unit.statement)) {
        this.fail('declare each component in a statement of its own', unit.fn.node);
      }
      rewritten.add(unit.statement);
      this.changed = true;
      this.addScope(unit);
      this.hoist(unit, early);
    }
    // Imports are hoisted, so this is before anything that runs.
    const body = this.program.node.body;
    const first = body.findIndex((statement) => !t.isImportDeclaration(statement));
    body.splice(first === -1 ? body.length : first, 0, ...early);
  }

  private addScope(unit: Unit): void {
    const node = unit.fn.node;
    if (!t.isBlockStatement(node.body)) {
      node.body = t.blockStatement([located(t.returnStatement(node.body), node.body)]);
    }
    const scope = t.identifier(unit.scopeName);
    const statements: t.Statement[] = [
      t.variableDeclaration('const', [
        t.variableDeclarator(scope, t.callExpression(this.hook('useRuneScope'), [])),
      ]),
    ];
    for (const [binding, name] of unit.routed) {
      statements.push(
        t.variableDeclaration('const', [
          t.variableDeclarator(
            t.identifier(name),
            t.callExpression(this.hook(unit.called.has(binding) ? 'useModuleFunction' : 'useModuleRune'), [
              t.cloneNode(scope),
              t.identifier(binding.identifier.name),
              ...keysArgument(unit, binding),
            ]),
          ),
        ]),
      );
    }
    node.body.body.unshift(...statements);
  }

  /**
   * Makes `function Name$` a statement of its own, exported through withRunes.
   *
   * The exported function calls it under a hook's name. That is how Fast Refresh
   * learns that other hooks in `Name$` mean a changed `Name`, which must start
   * over: it signs a function for the hooks that the function calls.
   */
  private hoist(unit: Unit, early: t.Statement[]): void {
    const { name, fn, statement } = unit;
    const node = fn.node;
    // The expression's own name disappears, so uses of it take the outer one.
    if (t.isFunctionExpression(node) && node.id && node.id.name !== name) {
      fn.scope.rename(node.id.name, name);
    }
    const inner = this.freeName(`${name}$`);
    const declared = t.functionDeclaration(
      located(t.identifier(inner), (node as t.FunctionDeclaration).id ?? node),
      node.params as t.FunctionDeclaration['params'],
      node.body as t.BlockStatement,
    );
    declared.typeParameters = node.typeParameters;
    declared.returnType = node.returnType;
    declared.loc = node.loc;
    const declare = (id: string, value: t.Expression) =>
      t.variableDeclaration('const', [t.variableDeclarator(t.identifier(id), value)]);
    const constant = (value: t.Expression) => declare(name, value);
    // A hook has a hook's name already; a component's function gets one.
    const isHook = HOOK_NAME.test(name);
    const called = isHook ? inner : this.freeName(`use${name}$`);
    const wrapperParams: t.FunctionParameter[] = [];
    const callArgs: (t.Expression | t.SpreadElement)[] = [];
    const usedInWrapper = new Set<string>([called, name]);
    for (const param of node.params) {
      if (t.isIdentifier(param)) usedInWrapper.add(param.name);
      else if (t.isRestElement(param) && t.isIdentifier(param.argument)) {
        usedInWrapper.add(param.argument.name);
      }
    }
    const nextArgName = (index: number) => {
      let candidate = `$$arg${index}`;
      while (usedInWrapper.has(candidate) || this.allNames.has(candidate)) {
        candidate = fn.scope.generateUid(`arg${index}`);
      }
      usedInWrapper.add(candidate);
      return candidate;
    };
    const isRequiredParam = (p: t.FunctionParameter | t.TSParameterProperty) =>
      (t.isIdentifier(p) && !p.optional && p.name !== 'this') ||
      (t.isPattern(p) && !(p as t.ObjectPattern).optional);

    for (let i = 0; i < node.params.length; i++) {
      const param = node.params[i]!;
      if (t.isIdentifier(param)) {
        const copy = t.identifier(param.name);
        copy.optional = param.optional;
        copy.typeAnnotation = param.typeAnnotation ? t.cloneNode(param.typeAnnotation, true) : null;
        wrapperParams.push(copy);
        if (param.name !== 'this') callArgs.push(t.identifier(param.name));
      } else if (t.isRestElement(param)) {
        const argName = t.isIdentifier(param.argument) ? param.argument.name : nextArgName(i);
        const rest = t.restElement(t.identifier(argName));
        rest.typeAnnotation = param.typeAnnotation ? t.cloneNode(param.typeAnnotation, true) : null;
        wrapperParams.push(rest);
        callArgs.push(t.spreadElement(t.identifier(argName)));
      } else {
        const argName = nextArgName(i);
        const id = t.identifier(argName);
        if (t.isAssignmentPattern(param)) {
          const ann = (param.left as t.Identifier).typeAnnotation;
          if (ann) {
            const cloned = t.cloneNode(ann, true) as t.TSTypeAnnotation;
            if (node.params.slice(i + 1).some(isRequiredParam)) {
              cloned.typeAnnotation = t.tsUnionType([
                cloned.typeAnnotation,
                t.tsUndefinedKeyword(),
              ]);
            } else {
              id.optional = true;
            }
            id.typeAnnotation = cloned;
          }
        } else {
          const pat = param as t.ObjectPattern | t.ArrayPattern;
          id.optional = pat.optional;
          id.typeAnnotation = pat.typeAnnotation ? t.cloneNode(pat.typeAnnotation, true) : null;
        }
        wrapperParams.push(id);
        callArgs.push(t.identifier(argName));
      }
    }

    const forwardCall = t.callExpression(t.identifier(called), callArgs);
    if (t.isTSTypeParameterDeclaration(node.typeParameters)) {
      forwardCall.typeParameters = t.tsTypeParameterInstantiation(
        node.typeParameters.params.map((p) => t.tsTypeReference(t.identifier(p.name))),
      );
    }
    const wrapperFn = t.functionExpression(
      t.identifier(name),
      wrapperParams,
      t.blockStatement([t.returnStatement(forwardCall)]),
    );
    wrapperFn.typeParameters = node.typeParameters ? t.cloneNode(node.typeParameters, true) : null;
    wrapperFn.returnType = node.returnType ? t.cloneNode(node.returnType, true) : null;
    const wrapper = () =>
      t.callExpression(this.helper('withRunes'), [t.cloneNode(wrapperFn, true)]);
    // `before` is what the wrapped value needs declared ahead of it. Fast Refresh
    // signs what withRunes returns only under a capitalized name, so a hook's
    // wrapper is held in one first.
    const holder = isHook ? this.freeName(`U${name.slice(1)}$`) : null;
    const before = [holder ? declare(holder, wrapper()) : declare(called, t.identifier(inner))];
    const wrapped = holder ? () => t.identifier(holder) : wrapper;

    const exported = statement.node;
    if (fn.isFunctionDeclaration()) {
      declared.leadingComments = exported.leadingComments;
      if (t.isExportNamedDeclaration(exported)) {
        early.unshift(...before, t.exportNamedDeclaration(constant(wrapped())));
        statement.replaceWith(declared);
      } else if (t.isExportDefaultDeclaration(exported)) {
        early.unshift(...before, constant(wrapped()));
        statement.replaceWithMultiple([declared, t.exportDefaultDeclaration(t.identifier(name))]);
      } else {
        early.unshift(...before, constant(wrapped()));
        statement.replaceWith(declared);
      }
      return;
    }

    // A function expression: the wrappers around it stay where they are.
    declared.leadingComments = exported.leadingComments;
    exported.leadingComments = null;
    const replaceIn = (expression: t.Expression): t.Expression => {
      if (expression === (node as t.Node)) return wrapped();
      if (t.isCallExpression(expression)) {
        expression.arguments[0] = replaceIn(expression.arguments[0] as t.Expression);
      } else if (isTypeWrapper(expression)) {
        const typed = expression as t.TSAsExpression;
        typed.expression = replaceIn(typed.expression);
      }
      return expression;
    };

    if (t.isExportDefaultDeclaration(exported)) {
      const value = replaceIn(exported.declaration as t.Expression);
      statement.replaceWithMultiple([
        declared,
        ...before,
        constant(value),
        t.exportDefaultDeclaration(t.identifier(name)),
      ]);
      return;
    }

    // One statement per declarator, with the function before the one using it.
    const named = t.isExportNamedDeclaration(exported);
    const variables = (named ? exported.declaration : exported) as t.VariableDeclaration;
    const statements: t.Statement[] = [];
    for (const declarator of variables.declarations) {
      const mine = t.isIdentifier(declarator.id) && declarator.id.name === name;
      if (mine) {
        declarator.init = replaceIn(declarator.init!);
        (declarator.id as t.Identifier).typeAnnotation = null;
        statements.push(declared, ...before);
      }
      const single = t.variableDeclaration(variables.kind, [declarator]);
      statements.push(named ? t.exportNamedDeclaration(single) : single);
    }
    statement.replaceWithMultiple(statements);
  }

  // Imports and names

  private freeName(wanted: string): string {
    const scope: Scope = this.program.scope;
    let name = wanted;
    // `useName$` can be wanted twice, by `Name` and by `useName`.
    while (
      scope.hasBinding(name) ||
      scope.hasGlobal(name) ||
      this.allNames.has(name) ||
      this.taken.has(name) ||
      this.unitScopes.has(name)
    ) {
      name += '$';
    }
    this.taken.add(name);
    return name;
  }

  /** A runtime hook, under a name React tools recognize as a hook. */
  private hook(name: string): t.Identifier {
    return this.imported(name, name, true);
  }

  /** Any other part of the runtime. */
  private helper(name: string): t.Identifier {
    return this.imported(name, `$$${name}`, false);
  }

  private imported(name: string, wanted: string, isHook: boolean): t.Identifier {
    let local = this.helpers.get(name);
    if (!local) {
      const collidesLocal = (candidate: string) =>
        this.allNames.has(candidate) ||
        this.taken.has(candidate) ||
        this.unitScopes.has(candidate);
      const collides = (candidate: string) =>
        collidesLocal(candidate) ||
        this.program.scope.hasBinding(candidate) ||
        this.program.scope.hasGlobal(candidate);
      let free = wanted;
      if (collides(free)) {
        if (isHook) {
          let i = 2;
          while (collides(`${wanted}${i}`)) i++;
          free = `${wanted}${i}`;
        } else {
          do {
            free = this.program.scope.generateUid(name);
          } while (collidesLocal(free));
        }
      }
      this.taken.add(free);
      this.helpers.set(name, (local = t.identifier(free)));
    }
    return t.cloneNode(local);
  }

  /**
   * The body of a *.rune file is module code. A bundler may still run it for the first
   * time while a component renders, so it is marked as not part of that render.
   * Imports run before the start, so what they pull in is not covered.
   */
  private surroundModuleBody(): void {
    if (!RUNE_FILE.test(this.filename)) return;
    const body = this.program.node.body;
    const call = (name: string) => t.expressionStatement(t.callExpression(this.helper(name), []));
    const first = body.findIndex((statement) => !t.isImportDeclaration(statement));
    const start = call('moduleStart');
    if (first < 0) body.push(start);
    else body.splice(first, 0, start);
    body.push(call('moduleEnd'));
    this.changed = true;
  }

  private rewriteImports(): void {
    for (const statement of this.program.get('body')) {
      if (!statement.isImportDeclaration() || statement.node.source.value !== PACKAGE) continue;
      const node = statement.node;
      if (node.importKind === 'type') continue;
      const kept = node.specifiers.filter((specifier) => {
        if (!t.isImportSpecifier(specifier) || specifier.importKind === 'type') return true;
        const imported = specifier.imported;
        const name = t.isIdentifier(imported) ? imported.name : imported.value;
        return !isRuneName(name);
      });
      if (kept.length === node.specifiers.length && kept.length > 0) continue;
      this.changed = true;
      node.specifiers = kept;
      if (kept.length === 0) statement.remove();
    }
    if (this.helpers.size === 0) return;
    const specifiers = [...this.helpers].map(([name, local]) =>
      t.importSpecifier(t.cloneNode(local), t.identifier(name)),
    );
    this.program.node.body.unshift(t.importDeclaration(specifiers, t.stringLiteral(INTERNAL)));
  }
}

// Helpers about syntax

/** Gives a new node the position of the one it stands for, for source maps. */
function located<T extends t.Node>(node: T, from: t.Node): T {
  node.loc = from.loc;
  return node;
}

function isTypeWrapper(node: t.Node): boolean {
  return (
    t.isTSAsExpression(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isTSNonNullExpression(node) ||
    t.isTSTypeAssertion(node)
  );
}

function unwrapTypes(node: t.Node): t.Node {
  return isTypeWrapper(node) ? unwrapTypes((node as t.TSAsExpression).expression) : node;
}

function unwrapTypeParent(path: NodePath): NodePath {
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

function unwrapTypeChild(path: NodePath): NodePath {
  let current = path;
  while (current.node && isTypeWrapper(current.node)) {
    current = current.get('expression') as NodePath;
  }
  return current;
}

function isCall(path: NodePath): boolean {
  const parent = path.parentPath;
  return (
    path.key === 'callee' &&
    !!parent &&
    (parent.isCallExpression() || parent.isOptionalCallExpression())
  );
}

function collectNames(root: NodePath): Set<string> {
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

function collectLocalNames(fn: NodePath<t.Function>): Set<string> {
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

function inTypePosition(path: NodePath): boolean {
  return path.findParent((p) => p.isTSType()) !== null;
}

function isExportReference(path: NodePath): boolean {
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

function isExported(binding: Binding): boolean {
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
function isReactClass(node: t.Class): boolean {
  let base = node.superClass;
  if (t.isMemberExpression(base)) base = base.property as t.Expression;
  return t.isIdentifier(base) && (base.name === 'Component' || base.name === 'PureComponent');
}

/** An import of a `*.rune` path. */
function isRuneImport(binding: Binding): boolean {
  return (
    binding.kind === 'module' &&
    RUNE_IMPORT.test((binding.path.parent as t.ImportDeclaration).source.value)
  );
}

/** A module binding that cannot be reactive state. */
function isPlainlyConstant(binding: Binding): boolean {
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
function callsSomething(node: t.Node): boolean {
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

function memberName(node: t.Node): string | null {
  const { computed } = node as t.ClassProperty;
  const key = (node as t.ClassProperty).key as t.Node | undefined;
  if (!key || computed) return null;
  if (t.isPrivateName(key)) return `#${key.id.name}`;
  return t.isIdentifier(key) ? key.name : t.isStringLiteral(key) ? key.value : null;
}

/** Every `something.#name` that means the `#name` of this class. */
function privateUses(owner: NodePath<t.Class>, name: string): NodePath[] {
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
function writesIn(owner: NodePath<t.Class>, name: string, isPrivate: boolean): NodePath[] {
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

function privateNames(node: t.Class): Set<string> {
  const names = new Set<string>();
  t.traverseFast(node, (inner) => {
    const found = inner as t.Node;
    if (t.isPrivateName(found)) names.add(found.id.name);
  });
  return names;
}

/** `this`, a variable or properties of one: the same object each time. */
function isPlainReference(node: t.Node): boolean {
  const bare = unwrapTypes(node);
  if (t.isThisExpression(bare) || t.isIdentifier(bare)) return true;
  return t.isMemberExpression(bare) && !bare.computed && isPlainReference(bare.object);
}

/** Written by destructuring or by a for loop. */
function isPatternTarget(path: NodePath): boolean {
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
function localFunction(binding: Binding): NodePath | null {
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
function madeInRender(binding: Binding): boolean {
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
function pathRead(binding: Binding, reference: NodePath): string[] {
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

function containsJsx(path: NodePath): boolean {
  let found = false;
  path.traverse({
    JSX(inner) {
      found = true;
      inner.stop();
    },
  });
  return found;
}

function inParameters(path: NodePath, fn: NodePath<t.Function>): boolean {
  return path.findParent((p) => p.parentPath === fn && p.listKey === 'params') !== null ||
    (path.parentPath === fn && path.listKey === 'params');
}

function returns(node: t.Node): boolean {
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
function addKeys(unit: Unit, binding: Binding, path: NodePath): void {
  if (inEventHandler(path, unit.fn)) return;
  const read = keysRead(path);
  const known = unit.keys.get(binding);
  if (known === null) return;
  if (read === null) {
    unit.keys.set(binding, null);
    return;
  }
  const keys = known ?? new Set<string>();
  for (const key of read) keys.add(key);
  unit.keys.set(binding, keys);
}

/** The keys a reference reads, or null when it may read any. */
function keysRead(path: NodePath): string[] | null {
  const outer = unwrapTypeParent(path);
  const parent = outer.parentPath!;
  if (parent.isJSXMemberExpression() && outer.key === 'object') {
    return [parent.node.property.name];
  }
  if ((parent.isMemberExpression() || parent.isOptionalMemberExpression()) && outer.key === 'object') {
    const { property, computed } = parent.node;
    if (!computed && t.isIdentifier(property)) return [property.name];
    if (t.isStringLiteral(property)) return [property.value];
    if (t.isNumericLiteral(property)) return [String(property.value)];
    return null;
  }
  if (parent.isVariableDeclarator() && outer.key === 'init' && t.isObjectPattern(parent.node.id)) {
    const keys: string[] = [];
    for (const property of parent.node.id.properties) {
      if (!t.isObjectProperty(property) || property.computed) return null;
      if (t.isIdentifier(property.key)) keys.push(property.key.name);
      else if (t.isStringLiteral(property.key)) keys.push(property.key.value);
      else return null;
    }
    return keys;
  }
  return null;
}

/** Whether `path` is in a function given as an `on…` prop, inside `unit`. */
function inEventHandler(path: NodePath, unit: NodePath): boolean {
  for (let p = path.getFunctionParent(); p && p !== unit; p = p.parentPath.getFunctionParent()) {
    const outer = unwrapTypeParent(p);
    const container = outer.parentPath;
    const attribute = container?.parentPath;
    if (
      container?.isJSXExpressionContainer() &&
      attribute?.isJSXAttribute() &&
      t.isJSXIdentifier(attribute.node.name) &&
      /^on[A-Z]/.test(attribute.node.name.name) &&
      !containsJsx(p)
    ) {
      return true;
    }
  }
  return false;
}

/** `useModuleRune`'s third argument: the keys the component reads, when known. */
function keysArgument(unit: Unit, binding: Binding): t.Expression[] {
  if (unit.called.has(binding)) return [];
  const keys = unit.keys.get(binding);
  if (keys === null) return [];
  return [t.arrayExpression([...(keys ?? [])].sort().map((key) => t.stringLiteral(key)))];
}

/** Whether `path` is in a function given to a hook, inside `unit`. */
function inHookCallback(path: NodePath, unit: NodePath): boolean {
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
function componentName(fn: NodePath<t.Function>): string | null {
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

function functionName(fn: NodePath<t.Function>): string | null {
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
function nameFromFile(filename: string): string {
  const base = filename.split(/[\\/]/).pop()!.split('.')[0]!;
  const words = base.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const name = words.map((word) => word[0]!.toUpperCase() + word.slice(1)).join('');
  if (/^Use[A-Z0-9]/.test(name)) return `u${name.slice(1)}`;
  return COMPONENT_NAME.test(name) ? name : 'Component';
}

function isAccessor(node: t.Node): node is t.ObjectMethod {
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

function normalizeAccessorKey(property: t.ObjectMethod): AccessorKey {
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
