// Rewrites runes into the runtime in `@re-runes/react/internal`. One file at a time:
// everything is decided from the file itself and its name. All checks run before
// the first change to the syntax tree.

import * as _generator from '@babel/generator';
import { parse, type ParserPlugin } from '@babel/parser';
import * as _traverse from '@babel/traverse';
import type { Binding, NodePath, Scope } from '@babel/traverse';
import * as t from '@babel/types';
import { ownImports, type Scripts } from '@re-runes/core/vite';
import { RuneError } from './errors.ts';
import { defaultFunction } from './interop.ts';
import {
  COMPONENT_NAME,
  HOOK_NAME,
  HTTP_METHODS,
  INTERNAL,
  MADE_AS,
  MODULE_VALUES,
  PACKAGE,
  REACT_PACKAGE,
  REACTIVITY,
  RUNE_FILE,
  RUNE_IMPORT,
  RUNES,
  WINDOW,
  isRuneName,
} from './names.ts';
import type { Rune, Effect, Unit, Declaration, Field, Write } from './types.ts';
import {
  located,
  isTypeWrapper,
  unwrapTypes,
  unwrapTypeParent,
  unwrapTypeChild,
  isCall,
  collectNames,
  collectLocalNames,
  inTypePosition,
  isExportReference,
  isExported,
  isReactClass,
  atModuleLevel,
  isPlainlyConstant,
  callsSomething,
  memberName,
  privateUses,
  writesIn,
  privateNames,
  isPlainReference,
  isPatternTarget,
  localFunction,
  madeInRender,
  memberPath,
  pathRead,
  containsJsx,
  inParameters,
  returns,
  addKeys,
  keysArguments,
  inEventHandler,
  inHookCallback,
  componentName,
  functionName,
  nameFromFile,
  isAccessor,
  normalizeAccessorKey,
} from './syntax.ts';
import { refuseReExports, marksTheFile, importsTheRuntime } from './preflight.ts';

export { RuneError };
export { RUNE_FILE, RUNE_IMPORT } from './names.ts';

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
  /** Null when only the name of a package changed, which moves no line. */
  map: SourceMap | null;
}

export interface TransformOptions {
  /** The file is known to reach shared state, whatever its own imports look like. */
  marked?: boolean;
  /** Import paths known to lead there, `*.rune` paths aside, such as a barrel's. */
  shared?: ReadonlySet<string>;
  /** By import path, the exports there that are known to be plain data: they are left as they are written. */
  constants?: ReadonlyMap<string, ReadonlySet<string>>;
  /** Keep statements on their original lines, for tools that lose source maps. */
  retainLines?: boolean;
  /** The source map of `code`, if an earlier tool changed it; the map that comes back goes through it. */
  inputMap?: object | null;
}

/** Whether an expression waits, not counting what is in a function. */
function awaits(path: NodePath): boolean {
  let found = path.isAwaitExpression();
  if (!found) {
    path.traverse({
      AwaitExpression: (p) => {
        found = true;
        p.stop();
      },
      Function: (p) => p.skip(),
    });
  }
  return found;
}

export function parseFile(code: string, filename: string) {
  const plugins: ParserPlugin[] = ['decorators-legacy', 'decoratorAutoAccessors'];
  // `.ts` has no JSX, and in JavaScript `a < b > (c)` is not a generic call.
  if (/\.[cm]?tsx?$/.test(filename)) plugins.push('typescript');
  if (!/\.[cm]?ts$/.test(filename)) plugins.push('jsx');
  return parse(code, { sourceType: 'module', sourceFilename: filename, plugins });
}

/** For `ownImports`. */
export const scripts: Scripts = (code, file) => [{ ast: parseFile(code, file), at: 0 }];

export function transform(source: string, filename: string, options: TransformOptions = {}): TransformResult | null {
  const code = ownImports(source, PACKAGE, filename, scripts);
  return compile(code, filename, options) ?? (code === source ? null : { code, map: null });
}

function compile(
  code: string,
  filename: string,
  { marked = false, shared = new Set(), constants = new Map(), retainLines = false, inputMap = null }: TransformOptions,
): TransformResult | null {
  if (!marked && !code.includes(PACKAGE) && !code.includes('.rune')) return null;

  const ast = parseFile(code, filename);
  const { body } = ast.program;
  // A file that imports the runtime has been transformed already.
  const transformed = body.some((s) => t.isImportDeclaration(s) && s.source.value === INTERNAL);
  if (transformed) return null;
  refuseReExports(body, code, filename);
  if (!marked && !body.some(marksTheFile) && !(RUNE_FILE.test(filename) && body.some(importsTheRuntime))) {
    return null;
  }

  const run = new Transform(ast, code, filename, shared, constants);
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
  /** How many times looking at a function met one that was already being looked at. */
  private cycles = 0;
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
    private readonly constants: ReadonlyMap<string, ReadonlySet<string>>,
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
      // `$inspect` compares them all as a `$derived` does its own.
      if (effect.rune !== '$inspect') {
        effect.derivedInputs = this.effectInputs(effect.rune, effect.call, args, false, true);
      }
    }

    for (const declaration of this.declarations) {
      const { rune, unit, binding, call } = declaration;
      if (!unit || !rune.startsWith('$derived')) continue;
      const args = call.get('arguments') as NodePath[];
      // Only an assigned one has to be declared below what it uses.
      if (binding.constantViolations.length === 0) {
        declaration.inputs = this.effectInputs('$derived', call, args, true);
      } else {
        declaration.assigned = this.assignedInputs(rune, call, args[0]!);
      }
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
    if (call.node.arguments.some((a) => t.isSpreadElement(a))) this.fail(`${written} takes no spread argument`, call.node);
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
      this.effects.push({ rune, call, outer: call, unit: null, inputs: [], derivedInputs: [] });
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
    this.effects.push({ rune: '$inspect', call, outer, unit: null, inputs: [], derivedInputs: [] });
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
    elsewhere = '',
  ): void {
    if (RUNE_FILE.test(this.filename)) return;
    const file = this.filename.split(/[\\/]/).pop()!;
    const renamed = file.replace(/(\.[cm]?[jt]sx?)$/, '.rune$1');
    // A test or story runner finds its files by name, so a renamed one would be lost.
    const advice = /\.(test|spec|stories)\./.test(file)
      ? 'move it into a separate *.rune.ts file and import it'
      : `rename ${file} to ${renamed}`;
    this.fail(`${what} must be in a *.rune file: ${advice}${elsewhere}`, node);
  }

  /**
   * A reactive built-in made outside a component or hook is state that may be
   * shared, so like other such state it has to be in a *.rune file. So is a
   * persisted, resource, list of pages, family, search parameter or entry state made at the top level.
   */
  private checkReactive(): void {
    for (const binding of Object.values(this.program.scope.bindings)) {
      if (binding.kind !== 'module') continue;
      if ((binding.path.parent as t.ImportDeclaration).source.value !== REACTIVITY) continue;
      const specifier = binding.path.node;
      const namespace = t.isImportNamespaceSpecifier(specifier);
      const imported = t.isImportSpecifier(specifier)
        ? t.isIdentifier(specifier.imported)
          ? specifier.imported.name
          : specifier.imported.value
        : binding.identifier.name;
      for (const path of binding.referencePaths) {
        // `R.ReactiveMap` is checked like `ReactiveMap`.
        let name = imported;
        let reference: NodePath = path;
        if (namespace) {
          const member = path.parentPath;
          if (!member?.isMemberExpression() || path.key !== 'object') continue;
          const property = member.node.property;
          if (!member.node.computed && t.isIdentifier(property)) name = property.name;
          else if (member.node.computed && t.isStringLiteral(property)) name = property.value;
          else continue;
          reference = member;
        }
        const callee = unwrapTypeParent(reference);
        if (callee.key !== 'callee') continue;
        const made = callee.parentPath;
        const calls = made?.isCallExpression() || made?.isOptionalCallExpression();
        if (!made?.isNewExpression() && !(calls && MODULE_VALUES.has(name))) continue;
        const written = namespace ? `${binding.identifier.name}.${name}` : binding.identifier.name;
        const expr = unwrapTypeParent(made);
        const holder = expr.parentPath!;
        if (
          made.isNewExpression() &&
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
              `${field} = $state(new ${written}(…))`,
            made.node,
          );
        }
        if (this.unitAround(path)) continue;
        // These are made by a call, and only at the top level are they shared.
        if (!made.isNewExpression() && !atModuleLevel(made)) continue;
        const what = MADE_AS[name] ?? `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
        this.requireRuneFile(
          reference.node,
          `${what} made outside a component or custom hook can be shared between files, so it`,
          made.isNewExpression()
            ? ', or make it inside a component or a hook'
            : ', or make it inside a function, a component or a hook',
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
    let computed: boolean;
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
      const shared = this.runes.has(binding) || (this.isSharedImport(binding) && !COMPONENT_NAME.test(name));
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
   * `$derived` or a local function stands for what it uses in turn. With
   * `throughDerived`, only what is used through a `$derived`.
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
    throughDerived?: boolean,
  ): t.Expression[];
  private effectInputs(
    rune: Effect['rune'] | '$derived',
    call: NodePath<t.CallExpression>,
    code: NodePath[],
    lenient = false,
    throughDerived = false,
  ): t.Expression[] | null {
    const used = this.usedValues(rune, call, code, lenient, throughDerived);
    if (!used) return null;
    return used.map(({ binding, names }) => this.compared(binding, memberPath(names)));
  }

  /** A value to compare with that of the last render: by what is in it, for one that is made while rendering. */
  private compared(binding: Binding, value: t.Expression): t.Expression {
    // Called here, so that the import is added only when it is used.
    return madeInRender(binding) ? t.callExpression(this.helper('fresh'), [value]) : value;
  }

  /**
   * What an assigned `$derived` uses, for `useWritableDerivedRune`: each value with those that lead
   * to it (`a`, `a.b`, `a.b.c`). The variables that only the expression itself uses become its
   * parameters, so that the runtime can run it on the state behind what render sees; `indirect` are
   * the paths of the others.
   */
  private assignedInputs(
    rune: Rune,
    call: NodePath<t.CallExpression>,
    code: NodePath,
  ): NonNullable<Declaration['assigned']> {
    const elsewhere = new Set<Binding>();
    const used = this.usedValues('$derived', call, [code], false, false, elsewhere)!;
    const takes = rune === '$derived' || (code.isArrowFunctionExpression() && code.node.params.length === 0);
    const isParam = ({ binding }: { binding: Binding }) =>
      takes && binding.constantViolations.length === 0 && !elsewhere.has(binding);
    const path = ({ binding, names }: (typeof used)[number]) =>
      t.arrayExpression(
        names.map((_, i) => {
          const value = memberPath(names.slice(0, i + 1));
          return i === names.length - 1 ? this.compared(binding, value) : value;
        }),
      );
    const direct = used.filter(isParam);
    return {
      paths: direct.map(path),
      params: [...new Set(direct.map(({ names }) => names[0]!))],
      indirect: used.filter((each) => !isParam(each)).map(path),
    };
  }

  /** `elsewhere` gets the variables that are used outside `code`: in a function or a `$derived` that it uses. */
  private usedValues(
    rune: Effect['rune'] | '$derived',
    call: NodePath<t.CallExpression>,
    code: NodePath[],
    lenient: boolean,
    throughDerived: boolean,
    elsewhere?: Set<Binding>,
  ): { binding: Binding; names: string[]; at: number }[] | null {
    const found: { binding: Binding; names: string[]; at: number }[] = [];
    // Apart, since one function can be used by the effect and by a `$derived`.
    const seen = { directly: new Set<t.Node>(), throughDerived: new Set<t.Node>() };
    const collect = (code: NodePath, via: keyof typeof seen) => {
      if (seen[via].has(code.node)) return;
      seen[via].add(code.node);
      // Only what is declared around `code`, not inside it.
      let scope: Scope | undefined = code.scope;
      if (scope.path.node === code.node) scope = scope.parent;
      for (; scope && scope !== this.program.scope; scope = scope.parent) {
        for (const binding of Object.values(scope.bindings)) {
          for (const reference of binding.referencePaths) {
            if (reference.node !== code.node && !reference.isDescendant(code)) continue;
            if (!inTypePosition(reference)) use(binding, reference, via);
          }
        }
      }
    };
    const use = (binding: Binding, reference: NodePath, via: keyof typeof seen) => {
      const rune = this.runes.get(binding);
      if (rune) {
        if (rune.rune.startsWith('$derived')) collect(rune.call.get('arguments')[0] as NodePath, 'throughDerived');
        return;
      }
      const fn = localFunction(binding);
      if (fn) return collect(fn, via);
      if (throughDerived && via === 'directly') return;
      if (elsewhere && !code.some((each) => reference.node === each.node || reference.isDescendant(each))) {
        elsewhere.add(binding);
      }
      found.push({ binding, names: pathRead(binding, reference), at: reference.node.start! });
    };
    for (const each of code) collect(each, 'directly');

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
    for (const input of kept) {
      if (!below(input)) continue;
      const name = input.binding.identifier.name;
      this.fail(
        `move the ${rune} below ${name}: it starts again when ${name} changes, so ${name} has ` +
          'to be declared first',
        call.node,
      );
    }
    return kept;
  }

  private rewriteEffect({ rune, call, outer, unit, inputs, derivedInputs }: Effect): void {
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
      if (derivedInputs.length > 0) call.node.arguments.push(t.arrayExpression(derivedInputs));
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
    // What is rewritten where it is read, or may be state: not a key that is known.
    const isState = (binding: Binding) => this.runes.has(binding) || binding.kind === 'module';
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
          // It does not run in a render, and what it reads then is what is there.
          !inEventHandler(path, unit.fn) &&
          this.routes(binding, path);
        if (!route && !this.isHandle(binding)) continue;
        if (path.isJSXIdentifier()) {
          if (path.parentPath.isJSXMemberExpression() && path.key === 'object') {
            const name = route ? this.routedName(unit!, binding) : binding.identifier.name;
            if (route) addKeys(unit!, binding, path, isState);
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
        else if (route) addKeys(unit!, binding, path, isState);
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
    // React Compiler refuses a call where it takes a constant: a `case`, a computed key, a default.
    if (this.isConstantImport(binding)) return false;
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
    if (!fn) return false;
    if (seen.has(binding)) {
      // It is still being looked at, or was looked at: what it reads is not known here.
      this.cycles++;
      return false;
    }
    const outermost = seen.size === 0;
    const cycles = this.cycles;
    seen.add(binding);
    let reads = false;
    fn.traverse({
      Identifier: (path) => {
        if (reads || !path.isReferencedIdentifier()) return;
        const used = path.scope.getBinding(path.node.name);
        if (!used || used.scope !== this.program.scope || used === binding) return;
        if (this.runes.has(used) || this.isStateImport(used) || this.isInstance(used)) reads = true;
        else if (localFunction(used) && this.callReadsState(used, seen)) reads = true;
        if (reads) path.stop();
      },
    });
    // A false answer reached by way of a function that is still being looked at may
    // only be that cycle, so it is kept only by the outermost call, or if no cycle was met.
    if (reads || outermost || this.cycles === cycles) this.readsState.set(binding, reads);
    return reads;
  }

  /**
   * A binding of a rune file made with `new` at the top level, of a class that is
   * imported or declared here: it may hold state, so a function reading it may too.
   */
  private isInstance(binding: Binding): boolean {
    if (!RUNE_FILE.test(this.filename) || !binding.path.isVariableDeclarator()) return false;
    if (!t.isIdentifier(binding.path.node.id)) return false;
    const init = unwrapTypes(binding.path.node.init ?? t.nullLiteral());
    if (!t.isNewExpression(init)) return false;
    // A built-in such as Map or Date has no binding.
    const callee = t.isMemberExpression(init.callee) ? init.callee.object : init.callee;
    return t.isIdentifier(callee) && binding.path.scope.hasBinding(callee.name, true);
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

  /** An import that the scan of the imports found to be plain data. */
  private isConstantImport(binding: Binding): boolean {
    if (binding.kind !== 'module' || this.constants.size === 0) return false;
    const { node, parent } = binding.path;
    const names = this.constants.get((parent as t.ImportDeclaration).source.value);
    if (!names || t.isImportNamespaceSpecifier(node)) return false;
    const imported = t.isImportSpecifier(node) ? node.imported : null;
    return names.has(!imported ? 'default' : t.isIdentifier(imported) ? imported.name : imported.value);
  }

  private isSharedImport(binding: Binding): boolean {
    if (binding.kind !== 'module') return false;
    if (this.isConstantImport(binding)) return false;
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
    const { rune, call, declarator, binding, unit, lazy, inputs, assigned } = declaration;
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

    const derived = () => {
      const params = (assigned?.params ?? []).map((name) => t.identifier(name));
      if (rune !== '$derived.by') return t.arrowFunctionExpression(params, argument!);
      if (params.length > 0) (argument as t.ArrowFunctionExpression).params = params;
      return argument!;
    };
    const usedBy = () => {
      if (!assigned) return inputs ? [t.arrayExpression(inputs)] : [];
      const { paths, params, indirect } = assigned;
      const args = t.arrayExpression(params.map((name) => t.identifier(name)));
      if (indirect.length > 0) return [t.arrayExpression(paths), args, t.arrayExpression(indirect)];
      return params.length > 0 ? [t.arrayExpression(paths), args] : [t.arrayExpression(paths)];
    };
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
                this.hook(assigned ? 'useWritableDerivedRune' : 'useDerivedRune'),
                [scope, derived(), ...usedBy()],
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
      const { args, after } = keysArguments(unit, binding);
      const body = node.body.body;
      const to = after ? { list: body, at: body.indexOf(after) + 1 } : { list: statements, at: statements.length };
      to.list.splice(
        to.at,
        0,
        t.variableDeclaration('const', [
          t.variableDeclarator(
            t.identifier(name),
            t.callExpression(this.hook(unit.called.has(binding) ? 'useModuleFunction' : 'useModuleRune'), [
              t.cloneNode(scope),
              t.identifier(binding.identifier.name),
              ...args,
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
          // TypeScript takes no required parameter after an optional one.
          if (wrapperParams.some((p) => (p as t.Identifier).optional)) id.optional = true;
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
   *
   * A top-level `await` waits outside the body: `moduleResume(await moduleWait(x))` (which also
   * resumes the body when `x` rejects), and so does
   * `for await`, whose body is module code again at each turn.
   */
  private surroundModuleBody(): void {
    if (!RUNE_FILE.test(this.filename)) return;
    const body = this.program.node.body;
    const call = (name: string, args: t.Expression[] = []) => t.callExpression(this.helper(name), args);
    const statement = (name: string) => t.expressionStatement(call(name));
    const first = body.findIndex((node) => !t.isImportDeclaration(node));
    const start = statement('moduleStart');
    if (first < 0) body.push(start);
    else body.splice(first, 0, start);
    body.push(statement('moduleEnd'));
    const done = new WeakSet<t.Node>();
    const enclosed = (node: t.Statement) => t.tryStatement(t.blockStatement([node]), null, t.blockStatement([statement('moduleStart')]));
    this.program.traverse({
      Function: (path) => {
        // The key of a method is not visited with its body, so it is looked at here.
        if ((path.isClassMethod() || path.isObjectMethod()) && path.node.computed && awaits(path.get('key') as NodePath)) {
          this.fail('`await` in a computed key cannot be marked as module code: compute the key before the class or the object', path.node.key);
        }
        path.skip();
      },
      VariableDeclaration: (path) => {
        if (path.node.kind === 'await using') this.fail('`await using` cannot be marked as module code: use `using`, or dispose it in a function', path.node);
      },
      AwaitExpression: (path) => {
        if (done.has(path.node)) return;
        done.add(path.node);
        path.node.argument = call('moduleWait', [path.node.argument]);
        path.replaceWith(call('moduleResume', [path.node]));
      },
      ForOfStatement: (path) => {
        const { node } = path;
        if (!node.await || done.has(node)) return;
        done.add(node);
        node.right = call('moduleEnd', [node.right]);
        const inner = t.isBlockStatement(node.body) ? node.body : t.blockStatement([node.body]);
        node.body = t.blockStatement([
          statement('moduleStart'),
          t.tryStatement(inner, null, t.blockStatement([statement('moduleEnd')])),
        ]);
        // The body goes on after the loop, however the loop is left (`break outer`, a throw, an
        // iterator that rejects). A label belongs to its loop.
        let outer: NodePath = path;
        while (outer.parentPath?.isLabeledStatement()) outer = outer.parentPath;
        outer.replaceWith(enclosed(outer.node as t.Statement));
      },
    });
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
