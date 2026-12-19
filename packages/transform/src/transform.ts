// Rewrites runes into a framework's own reactivity: handles with `.value`, over Vue's refs, Angular's signals and so on. One file at a time. The edits are made on the
// text, at the places of the syntax tree, so that the rest of the file keeps its
// formatting and the source map is exact. `<script setup>` of a `.vue` file is
// transformed in place inside the whole file.

import { parse, type ParserPlugin } from '@babel/parser';
import * as _traverse from '@babel/traverse';
import type { Binding, NodePath } from '@babel/traverse';
import * as t from '@babel/types';
import MagicString from 'magic-string';
import { RuneError } from './errors.ts';
import { defaultFunction } from './interop.ts';

export { RuneError };

const traverse = defaultFunction<typeof _traverse.default>(_traverse);

/** The names that the framework package exports for the transform to rewrite. */
const RUNE_IMPORTS = new Set(['$state', '$derived', '$effect', '$inspect']);
/** A file that holds shared state. */
export const RUNE_FILE = /\.rune\.[cm]?[jt]sx?$/;

export interface TransformResult {
  code: string;
  map: ReturnType<MagicString['generateMap']>;
}

type Handle = 'ref' | 'shallowRef' | 'computed' | 'writable';

const isObjectLiteral = (node: t.Node | undefined | null) => {
  const bare = node ? unwrapTypes(node) : null;
  return t.isObjectExpression(bare) || t.isArrayExpression(bare);
};

/** `$state`, `$state.raw` and so on of a call to an imported rune, or null. */
function runeName(path: NodePath<t.CallExpression>, imported: ReadonlyMap<string, string>): string | null {
  const callee = unwrapTypes(path.node.callee);
  let base: t.Identifier;
  let member = '';
  if (t.isIdentifier(callee)) {
    base = callee;
  } else if (t.isMemberExpression(callee) && !callee.computed && t.isIdentifier(callee.property)) {
    const obj = unwrapTypes(callee.object);
    if (!t.isIdentifier(obj)) return null;
    base = obj;
    member = `.${callee.property.name}`;
  } else return null;
  // The rune by the name it is exported under: `import { $state as s }` makes `s` a `$state`.
  const rune = imported.get(base.name);
  if (!rune) return null;
  // A parameter or a variable with the same name is not the rune.
  const binding = path.scope.getBinding(base.name);
  if (!binding || binding.kind !== 'module') return null;
  return rune + member;
}

/** What differs between the frameworks. */
export interface Target {
  /** The package whose runes are rewritten, such as `@re-runes/vue`. Only files that import it are changed. */
  package: string;
  /** The module that generated code imports its runtime from, such as `@re-runes/vue/internal`. */
  runtime: string;
  /** For messages: `Vue`. */
  framework: string;
  /** Helpers that come from the framework itself, not from `runtime` (Vue's `ref`). */
  external?: { module: string; names: readonly string[] };
  /** The runtime exports `tracking()` for `$effect.tracking()`. Default false: it is a compile error. */
  tracking?: boolean;
  /** The runtime exports `trace(label)` for `$inspect.trace()`. Default false: it is a compile error. */
  trace?: boolean;
  /** Make an instance with rune fields opaque to the framework's proxies (Vue's `markRaw`). Default false. */
  markRaw?: boolean;
}

export interface TransformOptions {
  target: Target;
  /** `<script setup>` of a component: a template may assign to what it declares. */
  component?: boolean;
  /** Where the script is in the file, when it is part of a `.vue` file. */
  script?: { start: number; end: number; lang: string };
}

/**
 * Transforms a `.vue` file, or a `*.rune.*` and other script. Null when the file has
 * nothing to transform.
 */
export function transform(code: string, filename: string, options: TransformOptions): TransformResult | null {
  const lang = /\.[cm]?tsx$/.test(filename)
    ? 'tsx'
    : /\.[cm]?ts$/.test(filename)
      ? 'ts'
      : /\.[cm]?jsx$/.test(filename)
        ? 'jsx'
        : 'js';
  const script = options.script ?? { start: 0, end: code.length, lang };
  const text = code.slice(script.start, script.end);
  if (!text.includes(options.target.package)) return null;
  const plugins: ParserPlugin[] = ['decorators-legacy', 'decoratorAutoAccessors'];
  if (script.lang === 'ts' || script.lang === 'tsx') plugins.push('typescript');
  if (script.lang === 'jsx' || script.lang === 'tsx' || /\.[cm]?jsx$/.test(filename)) plugins.push('jsx');
  const ast = parse(text, { sourceType: 'module', plugins, sourceFilename: filename });
  const run = new Transform(ast, code, filename, script.start, options.component ?? false, options.target);
  return run.apply();
}

class Transform {
  readonly s: MagicString;
  /** The runes the file imports from the package: the local name, and the name of the rune. */
  readonly imported = new Map<string, string>();
  readonly needs = new Set<string>();
  readonly handles = new Map<Binding, Handle>();
  /** Positions of identifiers that are already rewritten. */
  readonly done = new Set<number>();
  private readonly externalNames: ReadonlySet<string>;
  private usedNames = new Set<string>();
  private readonly aliases = new Map<string, string>();

  constructor(
    readonly ast: t.File,
    readonly code: string,
    readonly filename: string,
    readonly base: number,
    readonly component: boolean,
    readonly target: Target,
  ) {
    this.externalNames = new Set(target.external?.names);
    this.s = new MagicString(code);
  }

  fail(message: string, node: t.Node): never {
    throw new RuneError(message, this.base + (node.start ?? 0), this.code, this.filename);
  }

  private at = (node: t.Node) => ({ start: this.base + node.start!, end: this.base + node.end! });
  private use(name: string): string {
    this.needs.add(name);
    let alias = this.aliases.get(name);
    if (!alias) {
      alias = `$$${name}`;
      const taken = new Set(this.aliases.values());
      if (this.usedNames.has(alias) || taken.has(alias)) {
        let i = 2;
        while (this.usedNames.has(`$$${name}${i}`) || taken.has(`$$${name}${i}`)) i++;
        alias = `$$${name}${i}`;
      }
      this.aliases.set(name, alias);
    }
    return alias;
  }
  private source(node: t.Node): string {
    const { start, end } = this.at(node);
    return this.code.slice(start, end);
  }
  /** Replaces text that may hold edits already. */
  private replace(start: number, end: number, text: string): void {
    this.s.overwrite(start, end, text, { contentOnly: true });
  }

  apply(): TransformResult | null {
    this.findImports();
    if (this.imported.size === 0) return null;
    this.unwrapRuneTargets();
    this.usedNames = collectNames(this.ast);
    traverse(this.ast, {
      CallExpression: (path) => this.call(path),
      Class: (path) => this.rewriteClass(path),
    });
    // Reads and writes go last: the declarations have decided what is a handle.
    for (const [binding, handle] of this.handles) this.rewriteUses(binding, handle);
    this.addImports();
    return {
      code: this.s.toString(),
      map: this.s.generateMap({ hires: 'boundary', source: this.filename, includeContent: true }),
    };
  }

  /** `import { $state } from '@re-runes/<framework>'`: removed, the names are known by the calls. */
  private findImports(): void {
    for (const statement of this.ast.program.body) {
      if (!t.isImportDeclaration(statement) || statement.source.value !== this.target.package) continue;
      if (statement.importKind === 'type') continue;
      const keep = statement.specifiers.filter(
        (s) =>
          !(
            t.isImportSpecifier(s) &&
            s.importKind !== 'type' &&
            importedName(s) !== null &&
            RUNE_IMPORTS.has(importedName(s)!)
          ),
      );
      for (const s of statement.specifiers) {
        if (t.isImportSpecifier(s) && s.importKind !== 'type' && RUNE_IMPORTS.has(importedName(s) ?? '')) {
          this.imported.set(s.local.name, importedName(s)!);
        }
      }
      if (keep.length === statement.specifiers.length) continue;
      const { start, end } = this.at(statement);
      if (keep.length === 0) this.s.remove(start, end);
      else {
        const names = keep.map((s) => this.source(s)).join(', ');
        this.replace(start, end, `import { ${names} } from '${this.target.package}';`);
      }
    }
  }

  private unwrapRuneTargets(): void {
    const runeBindings = new Set<Binding>();
    let program!: NodePath<t.Program>;
    traverse(this.ast, {
      Program: (path) => {
        program = path;
      },
      CallExpression: (path) => {
        const rune = runeName(path, this.imported);
        if (rune !== '$state' && rune !== '$state.raw' && rune !== '$derived' && rune !== '$derived.by') return;
        const outer = unwrapTypeParent(path);
        const parent = outer.parentPath;
        if (parent?.isVariableDeclarator() && parent.node.init === outer.node && t.isIdentifier(parent.node.id)) {
          const b = parent.scope.getBinding(parent.node.id.name);
          if (b) runeBindings.add(b);
        }
      },
    });
    if (runeBindings.size === 0) return;

    const hasRuneTarget = (path: NodePath): boolean => {
      const inner = unwrapTypeChild(path);
      if (inner.isIdentifier()) {
        const b = inner.scope.getBinding(inner.node.name);
        return !!b && runeBindings.has(b);
      }
      if (inner.isAssignmentPattern()) return hasRuneTarget(inner.get('left') as NodePath);
      if (inner.isRestElement()) return hasRuneTarget(inner.get('argument') as NodePath);
      if (inner.isArrayPattern()) return inner.get('elements').some((el) => !!el.node && hasRuneTarget(el as NodePath));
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
    traverse(this.ast, {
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
    if (unwrapped) program.scope.crawl();
  }

  private call(path: NodePath<t.CallExpression>): void {
    const rune = runeName(path, this.imported);
    if (!rune) return;
    const outer = unwrapTypeParent(path);
    const parent = outer.parentPath!;
    switch (rune) {
      case '$state':
      case '$state.raw':
      case '$derived':
      case '$derived.by': {
        if (parent.isVariableDeclarator() && parent.node.init === outer.node) {
          this.declare(rune, path, parent, outer.node);
        } else if (parent.isClassAccessorProperty() && parent.node.value === outer.node) {
          this.fail(`an accessor field cannot hold ${rune}: leave out \`accessor\``, path.node);
        } else if ((parent.isClassProperty() || parent.isClassPrivateProperty()) && parent.node.value === outer.node) {
          return; // by its class
        } else if (parent.isAssignmentExpression() && isConstructorField(parent) && parent.node.right === outer.node) {
          // The class takes `this.name = …` only. Anything else would stay as it is, calling a rune that is not there.
          const left = parent.node.left as t.MemberExpression;
          if (parent.node.operator !== '=' || left.computed || !(t.isIdentifier(left.property) || t.isPrivateName(left.property))) {
            this.fail(`${rune} in a constructor must be assigned as \`this.name = ${rune}(…)\`, with a plain name and \`=\``, path.node);
          }
          return; // by its class
        } else {
          this.fail(`${rune} must be the initial value of a variable or of a class field`, path.node);
        }
        return;
      }
      case '$state.snapshot':
        this.rename(path, this.use('snapshot'));
        return;
      case '$effect':
        this.rename(path, this.use('effect'));
        return;
      case '$effect.pre':
        this.rename(path, this.use('effectPre'));
        return;
      case '$effect.root':
        this.rename(path, this.use('effectRoot'));
        return;
      case '$inspect':
        this.inspect(path);
        return;
      case '$effect.tracking':
        if (!this.target.tracking) {
          this.fail(`$effect.tracking is not available in ${this.target.framework}: it has no way to tell whether something is tracking`, path.node);
        }
        if (path.node.arguments.length > 0) this.fail('$effect.tracking takes nothing', path.node);
        this.rename(path, this.use('tracking'));
        return;
      case '$inspect.trace':
        this.trace(path, parent);
        return;
      default:
        if (rune.startsWith('$inspect.') && parent.isMemberExpression()) return;
        this.fail(`unknown rune ${rune}`, path.node);
    }
  }

  /** `$inspect.trace(label?)` opens the function that is given to `$effect` or `$effect.pre`. */
  private trace(path: NodePath<t.CallExpression>, parent: NodePath): void {
    if (!this.target.trace) {
      this.fail(`$inspect.trace is not available in ${this.target.framework}: it has no way to tell what made an effect run`, path.node);
    }
    const args = path.node.arguments;
    if (args.length > 1) this.fail('$inspect.trace takes one label at most', path.node);
    const statement = parent;
    const body = statement.parentPath;
    const fn = body?.parentPath;
    const owner = fn?.parentPath;
    const opens =
      statement.isExpressionStatement() &&
      body?.isBlockStatement() &&
      body.node.body[0] === statement.node &&
      (fn?.isArrowFunctionExpression() || fn?.isFunctionExpression()) &&
      owner?.isCallExpression() &&
      owner.node.arguments[0] === fn.node &&
      ['$effect', '$effect.pre'].includes(runeName(owner, this.imported) ?? '');
    if (!opens) {
      this.fail(
        '$inspect.trace must be the first statement of the function given to $effect or $effect.pre' +
          (this.target.framework === 'Vue' ? ' ($derived.by is not traced in Vue)' : ''),
        path.node,
      );
    }
    this.rename(path, this.use('trace'));
    if (args.length === 0) {
      // Labelled with its file and line.
      const line = this.code.slice(0, this.base + path.node.start!).split('\n').length;
      const file = this.filename.split(/[\\/]/).pop();
      const call = this.at(path.node);
      this.s.appendLeft(call.end - 1, `'${`${file}:${line}`.replace(/[\\']/g, '\\$&')}'`);
    }
  }

  /** Replaces the name of the rune that is called, keeping the arguments. */
  private rename(path: NodePath<t.CallExpression>, to: string): void {
    const { start, end } = this.at(path.node.callee);
    this.replace(start, end, to);
  }

  /** `$inspect(a, b)` is `$$inspect(() => [a, b])`; `.with(fn)` gets the function. */
  private inspect(path: NodePath<t.CallExpression>): void {
    const args = path.node.arguments;
    const callee = this.at(path.node.callee);
    this.replace(callee.start, callee.end, this.use('inspect'));
    if (args.length === 0) {
      this.s.appendLeft(callee.end + 1, '() => []');
      return;
    }
    const first = this.at(args[0]!);
    const last = this.at(args[args.length - 1]!);
    this.s.appendLeft(first.start, '() => [');
    this.s.appendLeft(last.end, ']');
    // `$inspect(a).with(fn)`: the logging is replaced by `fn`.
    const outer = path.parentPath;
    if (outer.isMemberExpression() && outer.parentPath.isCallExpression() && t.isIdentifier(outer.node.property, { name: 'with' })) {
      const call = outer.parentPath;
      const fn = call.node.arguments[0];
      if (!fn) this.fail('$inspect(…).with needs a function', call.node);
      const memberEnd = this.at(outer.node).end;
      const inspectEnd = this.at(path.node).end;
      // $$inspect(() => [a], fn)
      const fnSource = this.source(fn);
      this.s.remove(inspectEnd, this.at(call.node).end);
      this.s.appendLeft(inspectEnd - 1, `, ${fnSource}`);
      void memberEnd;
    }
  }

  private relocateWrappers(
    callNode: t.CallExpression,
    outerNode: t.Node,
    isDerivedExpr: boolean,
    isDerivedBy: boolean,
  ): void {
    const [arg] = callNode.arguments;
    if (outerNode === callNode) {
      if (isDerivedExpr && arg) {
        const a = this.at(arg);
        this.s.appendLeft(a.start, '() => (');
        this.s.appendLeft(a.end, ')');
      }
      return;
    }
    const callAt = this.at(callNode);
    const outerAt = this.at(outerNode);
    const prefix = this.code.slice(outerAt.start, callAt.start);
    const suffix = this.code.slice(callAt.end, outerAt.end);
    if (prefix) this.s.remove(outerAt.start, callAt.start);
    if (suffix) this.s.remove(callAt.end, outerAt.end);
    if (!arg) {
      this.s.appendLeft(callAt.end - 1, `${prefix}undefined${suffix}`);
      return;
    }
    const a = this.at(arg);
    if (isDerivedExpr) {
      this.s.appendLeft(a.start, `() => (${prefix}`);
      this.s.appendLeft(a.end, `${suffix})`);
    } else if (isDerivedBy) {
      this.s.appendLeft(a.start, `() => (${prefix}(`);
      this.s.appendLeft(a.end, `)()${suffix})`);
    } else {
      if (prefix) this.s.appendLeft(a.start, prefix);
      if (suffix) this.s.appendLeft(a.end, suffix);
    }
  }

  private declare(
    rune: string,
    path: NodePath<t.CallExpression>,
    declarator: NodePath<t.VariableDeclarator>,
    outerNode: t.Node,
  ): void {
    const id = declarator.node.id;
    if (!t.isIdentifier(id)) this.fail(`${rune} needs a variable of its own: it cannot be destructured`, id);
    const declaration = declarator.parentPath as NodePath<t.VariableDeclaration>;
    if (declaration.node.declarations.length > 1) this.fail(`${rune} must be declared on its own, in a statement with one variable`, declaration.node);
    if (declaration.node.kind === 'var') this.fail(`${rune} needs let or const, not var`, declaration.node);
    const binding = declarator.scope.getBinding(id.name)!;
    const [arg] = path.node.arguments;
    const assigned = binding.constantViolations.length > 0;
    const exported = isExported(binding);
    const callee = this.at(path.node.callee);
    let handle: Handle | undefined;

    if (rune === '$state') {
      // A template can assign too (`v-model`, `@click="n++"`), which the script cannot see.
      const maybeAssigned = assigned || (this.component && declaration.node.kind === 'let');
      if (!maybeAssigned && isObjectLiteral(arg)) this.replace(callee.start, callee.end, this.use('reactive'));
      else if (!maybeAssigned && arg && isConstant(arg)) this.unwrap(path);
      else {
        this.replace(callee.start, callee.end, this.use('ref'));
        handle = 'ref';
      }
    } else if (rune === '$state.raw') {
      this.replace(callee.start, callee.end, this.use('shallowRef'));
      handle = 'shallowRef';
    } else if (rune === '$derived' || rune === '$derived.by') {
      if (!arg) this.fail(`${rune} needs ${rune === '$derived' ? 'an expression' : 'a function'}`, path.node);
      const name = assigned ? 'writableDerived' : 'computed';
      this.replace(callee.start, callee.end, this.use(name));
      handle = assigned ? 'writable' : 'computed';
    }
    if (handle) {
      this.relocateWrappers(path.node, outerNode, rune === '$derived', rune === '$derived.by');
      this.handles.set(binding, handle);
      if (exported) {
        this.fail(
          `${handle === 'computed' ? '$derived' : '$state'} that is a handle cannot be exported: an importer would get the ref, not the value. ` +
            'Export an object with getters (or a $state object), or functions',
          declaration.node,
        );
      }
      if (declaration.node.kind === 'let') {
        const { start } = this.at(declaration.node);
        this.replace(start, start + 3, 'const');
      }
    }
  }

  /** `$state(1)` that is never assigned is `1`. */
  private unwrap(path: NodePath<t.CallExpression>): void {
    const call = this.at(path.node);
    const arg = this.at(path.node.arguments[0]!);
    this.s.remove(call.start, arg.start);
    this.s.remove(arg.end, call.end);
  }

  private rewriteUses(binding: Binding, handle: Handle): void {
    const value = (id: t.Identifier | t.JSXIdentifier) => `${id.name}.value`;
    const rewrite = (id: t.Identifier | t.JSXIdentifier, parent: t.Node | null | undefined) => {
      if (this.done.has(id.start!)) return;
      this.done.add(id.start!);
      const { start, end } = this.at(id);
      const shorthand = t.isObjectProperty(parent) && parent.shorthand && parent.value === id;
      this.replace(start, end, shorthand ? `${id.name}: ${value(id)}` : value(id));
    };
    for (const reference of binding.referencePaths) {
      const node = reference.node;
      if ((!t.isIdentifier(node) && !t.isJSXIdentifier(node)) || node === binding.identifier) continue;
      if (reference.findParent((p) => p.isTSType())) {
        // `typeof n` is the type of the value, not of the handle: `typeof n.value`, and `typeof n.a` is `typeof n.value.a`.
        if (isTypeQueryRoot(reference)) rewrite(node as t.Identifier, reference.parent);
        continue;
      }
      if (isTypeExport(reference)) continue;
      if (isExportReference(reference)) {
        this.fail(`${binding.identifier.name} is a handle and cannot be exported: export an object, or functions`, node);
      }
      rewrite(node, reference.parent);
      if (t.isJSXIdentifier(node)) {
        const jsxEl = reference.findParent((p) => p.isJSXElement()) as NodePath<t.JSXElement> | null;
        const closing = jsxEl?.node.closingElement?.name;
        if (closing) {
          let target: t.JSXNamespacedName | t.JSXMemberExpression | t.JSXIdentifier = closing;
          while (t.isJSXMemberExpression(target)) target = target.object;
          if (t.isJSXIdentifier(target) && target.name === node.name) {
            rewrite(target, null);
          }
        }
      }
    }
    for (const violation of binding.constantViolations) {
      let target: t.Node | null = null;
      if (violation.isAssignmentExpression()) target = violation.node.left;
      else if (violation.isUpdateExpression()) target = violation.node.argument;
      if (!target || !t.isIdentifier(target)) {
        this.fail(`${binding.identifier.name} cannot be assigned through destructuring or in a loop head: assign it in a statement of its own`, violation.node);
      }
      if (handle === 'computed') this.fail(`${binding.identifier.name} is a $derived: it cannot be assigned`, violation.node);
      rewrite(target, violation.node);
    }
  }

  // ---- classes ----

  private rewriteClass(path: NodePath<t.Class>): void {
    const body = path.node.body;
    const privates = new Set<string>();
    const paramProps = new Set<string>();
    for (const member of body.body) {
      if ((t.isClassPrivateProperty(member) || t.isClassPrivateMethod(member)) && t.isPrivateName(member.key)) privates.add(member.key.id.name);
      if (t.isClassMethod(member) && member.kind === 'constructor') {
        for (const param of member.params) {
          if (!t.isTSParameterProperty(param)) continue;
          const inner = t.isAssignmentPattern(param.parameter) ? param.parameter.left : param.parameter;
          if (t.isIdentifier(inner)) paramProps.add(inner.name);
        }
      }
    }
    interface Field {
      name: string;
      rune: string;
      call: t.CallExpression;
      valueNode: t.Node;
      member: t.ClassProperty | t.ClassPrivateProperty | null;
      statement: t.ExpressionStatement | null;
      isPrivate: boolean;
    }
    const fields: Field[] = [];
    for (const member of body.body) {
      if (t.isClassProperty(member) || t.isClassPrivateProperty(member)) {
        const inner = member.value ? unwrapTypes(member.value) : null;
        if (!t.isCallExpression(inner)) continue;
        const rune = this.runeOfNode(path, inner);
        if (!rune || !/^\$(state|state\.raw|derived|derived\.by)$/.test(rune)) continue;
        if (member.static) this.fail(`${rune} cannot be a static field`, member);
        let name: string;
        if (t.isClassPrivateProperty(member)) name = member.key.id.name;
        else if (t.isIdentifier(member.key) && !member.computed) name = member.key.name;
        else this.fail(`${rune} cannot be a field with a computed name`, member);
        fields.push({ name, rune, call: inner, valueNode: member.value!, member, statement: null, isPrivate: t.isClassPrivateProperty(member) });
      } else if (t.isClassMethod(member) && member.kind === 'constructor') {
        for (const statement of member.body.body) {
          if (
            t.isExpressionStatement(statement) &&
            t.isAssignmentExpression(statement.expression, { operator: '=' }) &&
            t.isMemberExpression(statement.expression.left) &&
            t.isThisExpression(statement.expression.left.object) &&
            (t.isIdentifier(statement.expression.left.property) || t.isPrivateName(statement.expression.left.property)) &&
            !statement.expression.left.computed
          ) {
            const inner = unwrapTypes(statement.expression.right);
            if (!t.isCallExpression(inner)) continue;
            const rune = this.runeOfNode(path, inner);
            if (!rune || !/^\$(state|state\.raw|derived|derived\.by)$/.test(rune)) continue;
            const property = statement.expression.left.property;
            fields.push({
              name: t.isPrivateName(property) ? property.id.name : property.name,
              rune,
              call: inner,
              valueNode: statement.expression.right,
              member: null,
              statement,
              isPrivate: t.isPrivateName(property),
            });
          }
        }
      }
    }
    if (fields.length === 0) return;

    const writes = this.writtenFields(path);
    let added = '';
    for (const field of fields) {
      const { name, rune, call } = field;
      if (!field.isPrivate && privates.has(name)) this.fail(`the class already has a private #${name}, which ${rune} would use`, call);
      if (!field.isPrivate && paramProps.has(name)) {
        this.fail(`${name} is a parameter property of the constructor and cannot also hold ${rune}`, call);
      }
      const [arg] = call.arguments;
      const callee = this.at(call.callee);
      const writable = rune.startsWith('$state') || writes.has(name);
      let helper: string;
      if (rune === '$state') helper = 'ref';
      else if (rune === '$state.raw') helper = 'shallowRef';
      else helper = writes.has(name) ? 'writableDerived' : 'computed';
      // A declared type goes to the accessors, and to the helper as its type argument: what the
      // private field holds is a handle, and a type-checked output (Angular) must still fit.
      const ann = field.member && t.isTSTypeAnnotation(field.member.typeAnnotation) ? field.member.typeAnnotation : null;
      const type = ann ? this.at(ann.typeAnnotation) : null;
      const typeText = type ? this.code.slice(type.start, type.end) : '';
      if (ann) {
        const a = this.at(ann);
        this.s.remove(a.start, a.end);
      }
      this.replace(callee.start, callee.end, this.use(helper) + (typeText && !call.typeParameters ? `<${typeText}>` : ''));
      if (rune === '$derived' && !arg) this.fail('$derived needs an expression', call);
      else if (rune === '$derived.by' && !arg) this.fail('$derived.by needs a function', call);
      this.relocateWrappers(call, field.valueNode, rune === '$derived', rune === '$derived.by');

      if (field.isPrivate) {
        // `#x = $state(0)`: `this.#x` becomes `this.#x.value` everywhere in the class.
        // Declared in the constructor (`this.#x = $state(0)`), that statement is the one place
        // that is not, and the declaration `#x: T;` loses its type: it holds a handle.
        if (field.statement) {
          const declared = body.body.find((m): m is t.ClassPrivateProperty => t.isClassPrivateProperty(m) && m.key.id.name === name && !m.value);
          if (declared && t.isTSTypeAnnotation(declared.typeAnnotation)) {
            const a = this.at(declared.typeAnnotation);
            this.s.remove(a.start, a.end);
          }
          this.privateUses(path, name, (field.statement.expression as t.AssignmentExpression).left);
        } else this.privateUses(path, name);
        continue;
      }
      // A decorator of the field goes on the getter: the field itself becomes private, where it could not stay.
      const decorators = (field.member?.decorators ?? []).map((d) => this.source(d) + ' ').join('');
      const accessors =
        ` ${decorators}get ${name}()${typeText ? ': ' + typeText : ''} { return this.#${name}.value; }` +
        (writable ? ` set ${name}(v${typeText ? ': ' + typeText : ''}) { this.#${name}.value = v; }` : '');
      if (field.member) {
        const member = this.at(field.member);
        const key = this.at(field.member.key);
        // Modifiers such as `public` or `readonly` cannot go with a private name, and the decorators have moved.
        if (key.start > member.start) this.s.remove(member.start, key.start);
        this.replace(key.start, key.end, `#${name}`);
        this.s.appendLeft(member.end, accessors);
        // A type-only `name: T;` elsewhere in the class would hide the accessors.
        this.removeShadows(path, name, field.member);
      } else if (field.statement) {
        const left = field.statement.expression as t.AssignmentExpression;
        const property = this.at((left.left as t.MemberExpression).property);
        this.replace(property.start, property.end, `#${name}`);
        added += ` #${name};${accessors}`;
        this.removeShadows(path, name, null);
      }
    }
    if (added) this.s.appendLeft(this.base + body.start! + 1, added);
    if (this.target.markRaw) this.markRaw(path);
  }

  private runeOfNode(classPath: NodePath<t.Class>, call: t.CallExpression): string | null {
    let found: string | null = null;
    classPath.traverse({
      CallExpression: (p) => {
        if (p.node === call) {
          found = runeName(p, this.imported);
          p.stop();
        }
      },
    });
    return found;
  }

  /** Names of the fields that the class assigns, as `this.name = …` or `this.name++`. */
  private writtenFields(path: NodePath<t.Class>): Set<string> {
    const names = new Set<string>();
    path.traverse({
      AssignmentExpression: (p) => {
        const left = unwrapTypes(p.node.left);
        const right = unwrapTypes(p.node.right);
        if (t.isMemberExpression(left) && t.isThisExpression(left.object) && t.isIdentifier(left.property) && !left.computed) {
          // The constructor's `this.name = $derived(…)` is the declaration, not a write.
          if (!(t.isCallExpression(right) && p.node.operator === '=' && this.isRuneCall(right))) names.add(left.property.name);
        }
      },
      UpdateExpression: (p) => {
        const arg = unwrapTypes(p.node.argument);
        if (t.isMemberExpression(arg) && t.isThisExpression(arg.object) && t.isIdentifier(arg.property) && !arg.computed) names.add(arg.property.name);
      },
    });
    return names;
  }

  private isRuneCall(call: t.CallExpression): boolean {
    const callee = unwrapTypes(call.callee);
    const base = t.isMemberExpression(callee) ? unwrapTypes(callee.object) : callee;
    return t.isIdentifier(base) && this.imported.has(base.name);
  }

  private removeShadows(path: NodePath<t.Class>, name: string, except: t.ClassProperty | t.ClassPrivateProperty | null): void {
    for (const member of path.node.body.body) {
      if (member === except || !t.isClassProperty(member) || member.value || member.static) continue;
      if (t.isIdentifier(member.key) && member.key.name === name && !member.computed) {
        const { start, end } = this.at(member);
        this.s.remove(start, end);
      }
    }
  }

  private privateUses(path: NodePath<t.Class>, name: string, except?: t.Node): void {
    const use = (p: NodePath<t.MemberExpression | t.OptionalMemberExpression>) => {
      const property = p.node.property;
      if (p.node !== except && t.isPrivateName(property) && property.id.name === name && !p.node.computed) {
        this.s.appendLeft(this.at(p.node).end, '.value');
      }
    };
    path.traverse({
      MemberExpression: use,
      // `other?.#x`
      OptionalMemberExpression: use,
      // A class inside this one with a `#name` of its own: there the name is that one.
      Class: (p) => {
        const own = p.node.body.body.some(
          (m) => (t.isClassPrivateProperty(m) || t.isClassPrivateMethod(m)) && m.key.id.name === name,
        );
        if (own) p.skip();
      },
    });
  }

  /** Vue must not make a proxy of an instance: a proxy cannot reach its private fields. */
  private markRaw(path: NodePath<t.Class>): void {
    const body = path.node.body;
    const mark = `${this.use('markRaw')}(this);`;
    const ctor = body.body.find((m): m is t.ClassMethod => t.isClassMethod(m) && m.kind === 'constructor');
    if (ctor) {
      const sup = ctor.body.body.find((s) => t.isExpressionStatement(s) && t.isCallExpression(s.expression) && t.isSuper(s.expression.callee));
      if (sup) this.s.appendLeft(this.at(sup).end, ` ${mark}`);
      else this.s.appendLeft(this.base + ctor.body.start! + 1, ` ${mark}`);
      return;
    }
    const text = path.node.superClass ? `constructor(...args) { super(...args); ${mark} }` : `constructor() { ${mark} }`;
    this.s.appendLeft(this.base + body.start! + 1, ` ${text}`);
  }

  private addImports(): void {
    if (this.needs.size === 0) return;
    const external = [...this.needs].filter((n) => this.externalNames.has(n));
    const own = [...this.needs].filter((n) => !this.externalNames.has(n));
    const line = (names: string[], from: string) =>
      names.length ? `import { ${names.map((n) => `${n} as ${this.aliases.get(n)!}`).join(', ')} } from '${from}'; ` : '';
    // On the first line of the script, so that the others keep their line numbers.
    this.s.appendRight(this.base, line(external, this.target.external?.module ?? '') + line(own, this.target.runtime));
  }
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
  while (current.parentPath && isTypeWrapper(current.parentPath.node) && current.key === 'expression') {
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

function collectNames(ast: t.File): Set<string> {
  const names = new Set<string>();
  traverse(ast, {
    Scopable: (p) => {
      for (const name of Object.keys(p.scope.bindings)) names.add(name);
      for (const name of Object.keys(p.scope.references)) names.add(name);
      for (const name of Object.keys(p.scope.globals)) names.add(name);
    },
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

function importedName(s: t.ImportSpecifier): string | null {
  return t.isIdentifier(s.imported) ? s.imported.name : s.imported.value;
}

function isConstructorField(assignment: NodePath<t.AssignmentExpression>): boolean {
  const left = assignment.node.left;
  return (
    t.isMemberExpression(left) &&
    t.isThisExpression(left.object) &&
    assignment.parentPath.isExpressionStatement() &&
    assignment.parentPath.parentPath.isBlockStatement() &&
    assignment.parentPath.parentPath.parentPath.isClassMethod({ kind: 'constructor' })
  );
}

function isConstant(node: t.Node): boolean {
  const bare = unwrapTypes(node);
  return t.isNumericLiteral(bare) || t.isStringLiteral(bare) || t.isBooleanLiteral(bare) || t.isNullLiteral(bare) || t.isBigIntLiteral(bare);
}

function isExportReference(path: NodePath): boolean {
  return path.isExportDeclaration() || (path.parentPath?.isExportSpecifier() ?? false) || path.parentPath?.isExportDefaultDeclaration() === true;
}

/** The variable at the start of a `typeof name` or `typeof name.a.b` type query. */
function isTypeQueryRoot(path: NodePath): boolean {
  let current: NodePath = path;
  while (current.parentPath?.isTSQualifiedName() && current.parentPath.node.left === current.node) current = current.parentPath;
  const parent = current.parentPath;
  return !!parent?.isTSTypeQuery() && parent.node.exprName === current.node;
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
  return binding.path.parentPath?.parentPath?.isExportNamedDeclaration() === true;
}
