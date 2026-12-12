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

const isObjectLiteral = (node: t.Node | undefined | null) => t.isObjectExpression(node) || t.isArrayExpression(node);

/** `$state`, `$state.raw` and so on of a call to an imported rune, or null. */
function runeName(path: NodePath<t.CallExpression>, imported: ReadonlySet<string>): string | null {
  const callee = path.node.callee;
  let base: t.Identifier;
  let name: string;
  if (t.isIdentifier(callee)) {
    base = callee;
    name = callee.name;
  } else if (t.isMemberExpression(callee) && t.isIdentifier(callee.object) && !callee.computed && t.isIdentifier(callee.property)) {
    base = callee.object;
    name = `${callee.object.name}.${callee.property.name}`;
  } else return null;
  if (!imported.has(base.name)) return null;
  // A parameter or a variable with the same name is not the rune.
  const binding = path.scope.getBinding(base.name);
  if (!binding || binding.kind !== 'module') return null;
  return name;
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
  const script = options.script ?? { start: 0, end: code.length, lang: /\.[cm]?tsx?$/.test(filename) ? 'ts' : 'js' };
  const text = code.slice(script.start, script.end);
  if (!text.includes(options.target.package)) return null;
  const plugins: ParserPlugin[] = ['decorators-legacy'];
  if (script.lang === 'ts' || script.lang === 'tsx') plugins.push('typescript');
  if (script.lang === 'jsx' || script.lang === 'tsx' || /\.[cm]?jsx$/.test(filename)) plugins.push('jsx');
  const ast = parse(text, { sourceType: 'module', plugins, sourceFilename: filename });
  const run = new Transform(ast, code, filename, script.start, options.component ?? false, options.target);
  return run.apply();
}

class Transform {
  readonly s: MagicString;
  /** Names the file imports from the package, by local name. */
  readonly imported = new Set<string>();
  readonly needs = new Set<string>();
  readonly handles = new Map<Binding, Handle>();
  /** Positions of identifiers that are already rewritten. */
  readonly done = new Set<number>();
  private readonly externalNames: ReadonlySet<string>;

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
    return `$$${name}`;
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
        (s) => !(t.isImportSpecifier(s) && importedName(s) !== null && RUNE_IMPORTS.has(importedName(s)!)),
      );
      for (const s of statement.specifiers) {
        if (t.isImportSpecifier(s) && RUNE_IMPORTS.has(importedName(s) ?? '')) this.imported.add(s.local.name);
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

  private call(path: NodePath<t.CallExpression>): void {
    const rune = runeName(path, this.imported);
    if (!rune) return;
    const parent = path.parentPath;
    switch (rune) {
      case '$state':
      case '$state.raw':
      case '$derived':
      case '$derived.by': {
        if (parent.isVariableDeclarator() && parent.node.init === path.node) this.declare(rune, path, parent);
        else if ((parent.isClassProperty() || parent.isClassPrivateProperty()) && parent.node.value === path.node) return; // by its class
        else if (parent.isAssignmentExpression() && isConstructorField(parent)) return; // by its class
        else this.fail(`${rune} must be the initial value of a variable or of a class field`, path.node);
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
        this.fail(`$effect.tracking is not available in ${this.target.framework}: it has no way to tell whether something is tracking`, path.node);
        return;
      default:
        if (rune.startsWith('$inspect.') && parent.isMemberExpression()) return;
        this.fail(`unknown rune ${rune}`, path.node);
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

  private declare(rune: string, path: NodePath<t.CallExpression>, declarator: NodePath<t.VariableDeclarator>): void {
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
      if (rune === '$derived') {
        const a = this.at(arg);
        this.s.appendLeft(a.start, '() => (');
        this.s.appendLeft(a.end, ')');
      }
      handle = assigned ? 'writable' : 'computed';
    }
    if (handle) {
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
    const value = (id: t.Identifier) => `${id.name}.value`;
    const rewrite = (id: t.Identifier, parent: t.Node | null | undefined) => {
      if (this.done.has(id.start!)) return;
      this.done.add(id.start!);
      const { start, end } = this.at(id);
      const shorthand = t.isObjectProperty(parent) && parent.shorthand && parent.value === id;
      this.replace(start, end, shorthand ? `${id.name}: ${value(id)}` : value(id));
    };
    for (const reference of binding.referencePaths) {
      const node = reference.node;
      if (!t.isIdentifier(node) || node === binding.identifier) continue;
      if (reference.findParent((p) => p.isTSType())) continue;
      if (isExportReference(reference)) {
        this.fail(`${binding.identifier.name} is a handle and cannot be exported: export an object, or functions`, node);
      }
      rewrite(node, reference.parent);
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
    for (const member of body.body) {
      if ((t.isClassPrivateProperty(member) || t.isClassPrivateMethod(member)) && t.isPrivateName(member.key)) privates.add(member.key.id.name);
    }
    interface Field {
      name: string;
      rune: string;
      call: t.CallExpression;
      member: t.ClassProperty | t.ClassPrivateProperty | null;
      statement: t.ExpressionStatement | null;
      isPrivate: boolean;
    }
    const fields: Field[] = [];
    for (const member of body.body) {
      if ((t.isClassProperty(member) || t.isClassPrivateProperty(member)) && t.isCallExpression(member.value)) {
        const rune = this.runeOfNode(path, member.value);
        if (!rune || !/^\$(state|state\.raw|derived|derived\.by)$/.test(rune)) continue;
        if (member.static) this.fail(`${rune} cannot be a static field`, member);
        let name: string;
        if (t.isClassPrivateProperty(member)) name = member.key.id.name;
        else if (t.isIdentifier(member.key) && !member.computed) name = member.key.name;
        else this.fail(`${rune} cannot be a field with a computed name`, member);
        fields.push({ name, rune, call: member.value, member, statement: null, isPrivate: t.isClassPrivateProperty(member) });
      } else if (t.isClassMethod(member) && member.kind === 'constructor') {
        for (const statement of member.body.body) {
          if (
            t.isExpressionStatement(statement) &&
            t.isAssignmentExpression(statement.expression, { operator: '=' }) &&
            t.isMemberExpression(statement.expression.left) &&
            t.isThisExpression(statement.expression.left.object) &&
            t.isIdentifier(statement.expression.left.property) &&
            !statement.expression.left.computed &&
            t.isCallExpression(statement.expression.right)
          ) {
            const rune = this.runeOfNode(path, statement.expression.right);
            if (!rune || !/^\$(state|state\.raw|derived|derived\.by)$/.test(rune)) continue;
            fields.push({ name: statement.expression.left.property.name, rune, call: statement.expression.right, member: null, statement, isPrivate: false });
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
      if (rune === '$derived') {
        if (!arg) this.fail('$derived needs an expression', call);
        const a = this.at(arg);
        this.s.appendLeft(a.start, '() => (');
        this.s.appendLeft(a.end, ')');
      } else if (rune === '$derived.by' && !arg) this.fail('$derived.by needs a function', call);

      if (field.isPrivate) {
        // `#x = $state(0)`: `this.#x` becomes `this.#x.value` everywhere in the class.
        this.privateUses(path, name);
        continue;
      }
      const accessors =
        ` get ${name}()${typeText ? ': ' + typeText : ''} { return this.#${name}.value; }` +
        (writable ? ` set ${name}(v${typeText ? ': ' + typeText : ''}) { this.#${name}.value = v; }` : '');
      if (field.member) {
        const member = this.at(field.member);
        const key = this.at(field.member.key);
        // Modifiers such as `public` or `readonly` cannot go with a private name.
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
        const left = p.node.left;
        if (t.isMemberExpression(left) && t.isThisExpression(left.object) && t.isIdentifier(left.property) && !left.computed) {
          // The constructor's `this.name = $derived(…)` is the declaration, not a write.
          if (!(t.isCallExpression(p.node.right) && p.node.operator === '=' && this.isRuneCall(p.node.right))) names.add(left.property.name);
        }
      },
      UpdateExpression: (p) => {
        const arg = p.node.argument;
        if (t.isMemberExpression(arg) && t.isThisExpression(arg.object) && t.isIdentifier(arg.property)) names.add(arg.property.name);
      },
    });
    return names;
  }

  private isRuneCall(call: t.CallExpression): boolean {
    const callee = call.callee;
    const base = t.isMemberExpression(callee) ? callee.object : callee;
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

  private privateUses(path: NodePath<t.Class>, name: string): void {
    path.traverse({
      MemberExpression: (p) => {
        const property = p.node.property;
        if (t.isPrivateName(property) && property.id.name === name && !p.node.computed) {
          this.s.appendLeft(this.at(p.node).end, '.value');
        }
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
      names.length ? `import { ${names.map((n) => `${n} as $$${n}`).join(', ')} } from '${from}'; ` : '';
    // On the first line of the script, so that the others keep their line numbers.
    this.s.appendRight(this.base, line(external, this.target.external?.module ?? '') + line(own, this.target.runtime));
  }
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
  return t.isNumericLiteral(node) || t.isStringLiteral(node) || t.isBooleanLiteral(node) || t.isNullLiteral(node) || t.isBigIntLiteral(node);
}

function isExportReference(path: NodePath): boolean {
  return path.isExportDeclaration() || (path.parentPath?.isExportSpecifier() ?? false) || path.parentPath?.isExportDefaultDeclaration() === true;
}

function isExported(binding: Binding): boolean {
  return binding.path.parentPath?.parentPath?.isExportNamedDeclaration() === true;
}
