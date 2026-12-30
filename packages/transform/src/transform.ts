// Rewrites runes into a framework's own reactivity: handles with `.value`, over Vue's refs, Angular's signals and so on. One file at a time. The edits are made on the
// text, at the places of the syntax tree, so that the rest of the file keeps its
// formatting and the source map is exact. `<script setup>` of a `.vue` file is
// transformed in place inside the whole file.

import { parse, type ParserPlugin } from '@babel/parser';
import * as _traverse from '@babel/traverse';
import type { Binding, NodePath } from '@babel/traverse';
import * as t from '@babel/types';
import { MagicString } from 'magic-string';
import { RuneError } from './errors.ts';
import { defaultFunction } from './interop.ts';

export { RuneError };

const traverse = defaultFunction<typeof _traverse.default>(_traverse);

/** The names that the framework package exports for the transform to rewrite. */
const RUNE_IMPORTS = new Set(['$state', '$derived', '$effect', '$inspect']);
/** A file that holds shared state. */
export const RUNE_FILE = /\.rune\.[cm]?[jt]sx?$/;

/**
 * A source map, as bundlers take it. Written out, so that the published types do not import those of
 * `magic-string`, which a CommonJS project on `module: node16` cannot.
 */
export interface SourceMap {
  version: number;
  file?: string;
  sources: string[];
  sourcesContent?: (string | null)[];
  names: string[];
  mappings: string;
  toString(): string;
  toUrl(): string;
}

export interface TransformResult {
  code: string;
  map: SourceMap;
}

type Handle = 'ref' | 'shallowRef' | 'computed' | 'writable';

const STRING_ESCAPES: Record<string, string> = { '\\': '\\\\', "'": "\\'", '\n': '\\n', '\r': '\\r', '\u2028': '\\u2028', '\u2029': '\\u2029' };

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
  /**
   * Mark the body of a whole file as module code, for the request guard of the server: `moduleStart()`
   * after the imports, `moduleEnd()` at the end, and the same around each top-level `await` and `for
   * await`. The runtime exports `moduleStart` and `moduleEnd`. A file that imports only
   * `<package>/reactivity` gets them too, as it makes state without a rune. Never in a `script` of
   * another file or in a `component` (all the state of a `setup` would become shared). Default false.
   */
  moduleMarkers?: boolean;
}

export interface TransformOptions {
  target: Target;
  /** `<script setup>` of a component: a template may assign to what it declares. */
  component?: boolean;
  /** Where the script is in the file, when it is part of a `.vue` file. */
  script?: { start: number; end: number; lang: string };
}

/** The syntax tree of a script. */
export function parseScript(code: string, lang: string, filename: string) {
  const plugins: ParserPlugin[] = ['decorators-legacy', 'decoratorAutoAccessors'];
  if (lang === 'ts' || lang === 'tsx') plugins.push('typescript');
  if (lang === 'jsx' || lang === 'tsx' || /\.[cm]?jsx$/.test(filename)) plugins.push('jsx');
  return parse(code, { sourceType: 'module', plugins, sourceFilename: filename });
}

/** The `lang` that the name of a file says. */
export function langOf(filename: string): string {
  return /\.[cm]?([jt]sx?)$/.exec(filename)?.[1] ?? 'js';
}

/**
 * Transforms a `.vue` file, or a `*.rune.*` and other script. Null when the file has
 * nothing to transform.
 */
export function transform(code: string, filename: string, options: TransformOptions): TransformResult | null {
  const script = options.script ?? { start: 0, end: code.length, lang: langOf(filename) };
  const text = code.slice(script.start, script.end);
  if (!text.includes(options.target.package)) return null;
  const ast = parseScript(text, script.lang, filename);
  const marks = !!options.target.moduleMarkers && !options.script && !options.component;
  const run = new Transform(ast, code, filename, script.start, options.component ?? false, options.target, marks);
  return run.apply();
}

/** The first `this.name` in `node`, for a name in `names`, outside the functions and classes in it, which have a `this` or a time of their own. */
function thisRead(node: t.Node, names: Set<string>): t.Identifier | undefined {
  if (t.isFunction(node) || t.isClass(node)) return;
  if ((t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) && t.isThisExpression(node.object) && !node.computed && names.has((node.property as t.Identifier).name)) return node.property as t.Identifier;
  for (const key of t.VISITOR_KEYS[node.type]!) {
    for (const child of [(node as unknown as Record<string, t.Node | t.Node[] | null>)[key]].flat()) {
      const found = child && thisRead(child, names);
      if (found) return found;
    }
  }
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
    private readonly marks = false,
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
    // A file that makes state through `<package>/reactivity` has no rune, but is a module body too.
    const mark = this.marks && (this.imported.size > 0 || this.importsReactivity());
    if (this.imported.size === 0 && !mark) return null;
    if (this.imported.size > 0) {
      this.unwrapRuneTargets();
      this.checkReferences();
      this.usedNames = collectNames(this.ast);
      traverse(this.ast, {
        CallExpression: (path) => this.call(path),
        Class: (path) => this.rewriteClass(path),
      });
      // Reads and writes go last: the declarations have decided what is a handle.
      for (const [binding, handle] of this.handles) this.rewriteUses(binding, handle);
      if (this.handles.size > 0) this.rewriteTypeQueries();
    } else this.usedNames = collectNames(this.ast);
    this.addImports(mark ? this.markModule() : '');
    const { s, filename } = this;
    let map: TransformResult['map'] | undefined;
    return {
      code: s.toString(),
      // Made when read: the Angular builders take only the code, and the map is a tenth of the work.
      get map() {
        return (map ??= s.generateMap({ hires: 'boundary', source: filename, includeContent: true }));
      },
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
        // What is not a rune stays as it was: a default import (`import def, { $state }`) is still one.
        const named = keep.filter((s) => t.isImportSpecifier(s)).map((s) => this.source(s));
        const parts = [
          ...keep.filter((s) => !t.isImportSpecifier(s)).map((s) => this.source(s)),
          ...(named.length ? [`{ ${named.join(', ')} }`] : []),
        ];
        this.replace(start, end, `import ${parts.join(', ')} from '${this.target.package}';`);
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

  /**
   * A rune that is not called. `$state.snapshot` as a value (`items.map($state.snapshot)`) is the
   * snapshot helper; any other would be left with its import removed, and fail when it runs.
   */
  private checkReferences(): void {
    traverse(this.ast, {
      Program: (program) => {
        for (const local of this.imported.keys()) {
          for (const reference of program.scope.getBinding(local)?.referencePaths ?? []) this.checkReference(reference, local);
        }
        program.skip();
      },
    });
  }

  private checkReference(reference: NodePath, local: string): void {
    if (reference.findParent((p) => p.isTSType())) return;
    let current = unwrapTypeParent(reference);
    const parent = current.parentPath;
    const member =
      parent?.isMemberExpression() && parent.node.object === current.node && !parent.node.computed && t.isIdentifier(parent.node.property) ? parent : null;
    if (member) current = unwrapTypeParent(member);
    const call = current.parentPath;
    if (call?.isCallExpression() && call.node.callee === current.node && runeName(call, this.imported)) return;
    const rune = this.imported.get(local)!;
    if (member && rune === '$state' && (member.node.property as t.Identifier).name === 'snapshot') {
      const { start, end } = this.at(member.node);
      this.replace(start, end, this.use('snapshot'));
      return;
    }
    const name = member ? `${rune}.${(member.node.property as t.Identifier).name}` : rune;
    this.fail(`${name} is a rune: it can only be called, as ${name}(…)`, reference.node);
  }

  private call(path: NodePath<t.CallExpression>): void {
    const rune = runeName(path, this.imported);
    if (!rune) return;
    if (path.node.arguments.some((a) => t.isSpreadElement(a))) this.fail(`${rune} takes no spread`, path.node);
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
      // A file name can hold a newline: in a string it must be written out.
      const label = `${file}:${line}`.replace(/[\\'\n\r\u2028\u2029]/g, (c) => STRING_ESCAPES[c]!);
      this.s.appendLeft(call.end - 1, `'${label}'`);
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
    const call = this.at(path.node);
    const callee = this.at(path.node.callee);
    this.replace(callee.start, callee.end, this.use('inspect'));
    // `$inspect(a).with(fn)`: the logging is replaced by `fn`.
    let fn: t.Node | null = null;
    const outer = path.parentPath;
    if (outer.isMemberExpression() && outer.node.object === path.node && !outer.node.computed && t.isIdentifier(outer.node.property, { name: 'with' })) {
      const withCall = outer.parentPath;
      if (!withCall.isCallExpression() || withCall.node.callee !== outer.node) {
        this.fail('$inspect(…).with must be called with a function: $inspect(…).with(fn)', outer.node);
      }
      fn = withCall.node.arguments[0] ?? null;
      if (!fn || t.isSpreadElement(fn)) this.fail('$inspect(…).with needs a function', withCall.node);
    }
    // The end of the arguments, or the closing parenthesis when there are none.
    const end = args.length ? this.at(args[args.length - 1]!).end : call.end - 1;
    if (args.length) this.s.appendLeft(this.at(args[0]!).start, '() => [');
    if (fn) {
      // `$$inspect(() => [a], fn)`. The function stays where it is, and only the text up to it is
      // replaced (`).with(`, and a trailing comma): what was done inside it holds. Its lines stay.
      const between = this.code.slice(end, this.at(fn).start);
      this.replace(end, this.at(fn).start, (args.length ? '], ' : '() => [], ') + '\n'.repeat(between.split('\n').length - 1));
    } else this.s.appendLeft(end, args.length ? ']' : '() => []');
  }

  private relocateWrappers(
    callNode: t.CallExpression,
    outerNode: t.Node,
    isDerivedExpr: boolean,
    isDerivedBy: boolean,
  ): void {
    const [arg] = callNode.arguments;
    const callAt = this.at(callNode);
    if (outerNode === callNode) {
      if (isDerivedExpr && arg) {
        const a = this.at(arg);
        this.s.appendLeft(a.start, '() => (');
        this.s.appendLeft(a.end, ')');
      }
      // A helper takes a value, also when it is `undefined`.
      if (!arg && !isDerivedExpr && !isDerivedBy) {
        this.s.appendLeft(callAt.end - 1, 'undefined');
        this.widenType(callNode);
      }
      return;
    }
    const outerAt = this.at(outerNode);
    const hasPrefix = outerAt.start < callAt.start;
    const hasSuffix = callAt.end < outerAt.end;
    if (!arg) {
      // `$state() as T`: the wrappers move into the call, around `undefined` (moved, as below).
      const inside = callAt.end - 1;
      if (hasPrefix) {
        this.s.appendLeft(callAt.start, 'undefined');
        this.s.move(outerAt.start, callAt.start, inside);
      } else this.s.appendLeft(inside, 'undefined');
      if (hasSuffix) this.s.move(callAt.end, outerAt.end, inside);
      this.widenType(callNode);
      return;
    }
    // The wrappers (`!`, `as T`) move into the call, around the argument. They are moved, not copied:
    // a type can hold a `typeof` of a rune, which is edited later.
    const a = this.at(arg);
    const wrappers: t.Node[] = [];
    for (let node = outerNode; node !== callNode; node = (node as t.TSAsExpression).expression) wrappers.push(node);
    const parens = isDerivedBy || ((hasPrefix || hasSuffix) && needsParens(arg, wrappers));
    // In order: what opens the function, the moved prefix, the parenthesis; the argument; the
    // parenthesis, the moved suffix, what closes the function.
    this.s.appendLeft(a.start, isDerivedExpr || isDerivedBy ? '() => (' : '');
    if (hasPrefix) this.s.move(outerAt.start, callAt.start, a.start);
    this.s.appendRight(a.start, parens ? '(' : '');
    this.s.appendLeft(a.end, isDerivedBy ? ')()' : parens ? ')' : '');
    if (hasSuffix) this.s.move(callAt.end, outerAt.end, a.end);
    this.s.appendRight(a.end, isDerivedExpr || isDerivedBy ? ')' : '');
  }

  /** `$state<T>()` holds `T | undefined`, as the declared type of the rune says: the argument that is added is `undefined`. */
  private widenType(call: t.CallExpression): void {
    const params = call.typeParameters?.params;
    if (params?.length !== 1) return;
    const type = this.at(params[0]!);
    const group = t.isTSFunctionType(params[0]!) || t.isTSConditionalType(params[0]!) || t.isTSConstructorType(params[0]!);
    if (group) this.s.appendRight(type.start, '(');
    this.s.appendLeft(type.end, `${group ? ')' : ''} | undefined`);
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
      // As with `$state`, a template can assign to a `let` of <script setup>.
      const writable = assigned || (this.component && declaration.node.kind === 'let');
      this.replace(callee.start, callee.end, this.use(writable ? 'writableDerived' : 'computed'));
      handle = writable ? 'writable' : 'computed';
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

  /**
   * `typeof n` in an annotation, a parameter or a return type. Babel's scope lists a reference in a type
   * alias or a type argument, and none under a type annotation, so those are found here, by the
   * binding that the name has where the query stands: a parameter of the same name is left alone.
   */
  private rewriteTypeQueries(): void {
    traverse(this.ast, {
      TSTypeQuery: (path) => {
        let root: t.Node = path.node.exprName;
        while (t.isTSQualifiedName(root)) root = root.left;
        if (!t.isIdentifier(root) || this.done.has(root.start!)) return;
        const binding = path.scope.getBinding(root.name);
        if (!binding || !this.handles.has(binding)) return;
        this.done.add(root.start!);
        const { start, end } = this.at(root);
        this.replace(start, end, `${root.name}.value`);
      },
    });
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
    const seen = new Set<string>();
    for (const field of fields) {
      const key = (field.isPrivate ? '#' : '') + field.name;
      if (seen.has(key)) this.fail(`${key} is given a rune twice, as a field and in the constructor, or twice in it: keep one`, field.call);
      seen.add(key);
    }

    const writes = this.writtenFields(path);
    let added = '';
    for (const field of fields) {
      const { name, rune, call } = field;
      if (!field.isPrivate && privates.has(name)) this.fail(`the class already has a private #${name}, which ${rune} would use`, call);
      if (!field.isPrivate && paramProps.has(name)) {
        this.fail(`${name} is a parameter property of the constructor and cannot also hold ${rune}`, call);
      }
      // TypeScript sets a parameter property after the fields, so `$state(this.svc.x)` reads it too early.
      // Only what runs there is looked at: a function, and what `$derived` makes when it is first read, come later.
      const early = field.member && rune.startsWith('$state') ? thisRead(call, paramProps) : null;
      if (early) this.fail(`${rune} reads this.${early.name} before it is set: assign the field in the constructor, or inject() in Angular`, early);
      const [arg] = call.arguments;
      const callee = this.at(call.callee);
      const written = writes.has((field.isPrivate ? '#' : '') + name);
      const writable = rune.startsWith('$state') || written;
      let helper: string;
      if (rune === '$state') helper = 'ref';
      else if (rune === '$state.raw') helper = 'shallowRef';
      else helper = written ? 'writableDerived' : 'computed';
      // A declared type goes to the accessors, and to the helper as its type argument: what the
      // private field holds is a handle, and a type-checked output (Angular) must still fit. A field
      // that only the constructor sets has it on a declaration of its own, which the accessors replace.
      const declared =
        field.member ??
        body.body.find(
          (m): m is t.ClassProperty | t.ClassPrivateProperty =>
            (t.isClassProperty(m) || t.isClassPrivateProperty(m)) &&
            !m.value &&
            !m.static &&
            (field.isPrivate
              ? t.isClassPrivateProperty(m) && m.key.id.name === name
              : t.isClassProperty(m) && t.isIdentifier(m.key) && m.key.name === name && !m.computed),
        ) ??
        null;
      const ann = declared && t.isTSTypeAnnotation(declared.typeAnnotation) ? declared.typeAnnotation : null;
      const type = ann ? this.at(ann.typeAnnotation) : null;
      let typeText = type ? this.code.slice(type.start, type.end) : '';
      // `x?: number` is `number | undefined`.
      if (typeText && declared?.optional) typeText = `${t.isTSFunctionType(ann!.typeAnnotation) || t.isTSConditionalType(ann!.typeAnnotation) || t.isTSConstructorType(ann!.typeAnnotation) ? `(${typeText})` : typeText} | undefined`;
      if (ann && field.member) {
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
          if (ann && declared && !field.member) {
            const a = this.at(ann);
            this.s.remove(a.start, a.end);
          }
          this.privateUses(path, name, (field.statement.expression as t.AssignmentExpression).left);
        } else this.privateUses(path, name);
        continue;
      }
      // `override`, `private` and `protected` go to the accessors, as they were on the field.
      const modified = declared as t.ClassProperty | null;
      const mods = (modified?.accessibility && modified.accessibility !== 'public' ? `${modified.accessibility} ` : '') + (modified?.override ? 'override ' : '');
      const typed = typeText ? `: ${typeText}` : '';
      // On a field the modifiers stay where they are, in front of the getter.
      const getter = `${field.member ? '' : mods}get ${name}()${typed} { return this.#${name}.value; }`;
      const setter = writable ? ` ${mods}set ${name}(v${typed}) { this.#${name}.value = v; }` : '';
      if (field.member) {
        const member = this.at(field.member);
        const key = this.at(field.member.key);
        // The decorators and the modifiers go with the getter. What the decorators hold may be edited
        // (a rune they read), so they are moved there, and not copied. Modifiers cannot go with a
        // private name, and `readonly` and `public` cannot go on an accessor: those are replaced by the ones that can.
        const decorators = field.member.decorators ?? [];
        const decoratorsEnd = decorators.length ? this.at(decorators[decorators.length - 1]!).end : member.start;
        const modifiers = decorators.length && mods ? ` ${mods}` : decorators.length ? ' ' : mods;
        if (decoratorsEnd < key.start) {
          if (modifiers) this.replace(decoratorsEnd, key.start, modifiers);
          else this.s.remove(decoratorsEnd, key.start);
        }
        this.replace(key.start, key.end, `#${name}`);
        // `x?` and `x!` are for a declaration without a value.
        const mark = /^\s*[?!]/.exec(this.code.slice(key.end, key.end + 16));
        if (mark) this.s.remove(key.end, key.end + mark[0].length);
        // Code without semicolons: the field may end without one.
        const end = this.code[member.end - 1] === ';' ? '' : ';';
        if (decorators.length > 0 || mods) {
          // Not at `member.end`: what ends there may be a wrapper (`as T`) that was moved into the call.
          this.s.appendRight(member.start, `${end} `);
          this.s.move(member.start, key.start, member.end);
          this.s.appendLeft(key.start, getter + setter);
        } else this.s.appendRight(member.end, `${end} ${getter}${setter}`);
        // A type-only `name: T;` elsewhere in the class would hide the accessors.
        this.removeShadows(path, name, field.member);
      } else if (field.statement) {
        const left = field.statement.expression as t.AssignmentExpression;
        const property = this.at((left.left as t.MemberExpression).property);
        this.replace(property.start, property.end, `#${name}`);
        added += ` #${name}; ${getter}${setter}`;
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

  /** Names of the fields that the class assigns, as `this.name = …`, `this.#name++` or `[this.name] = …`. A private one is `#name`. */
  private writtenFields(path: NodePath<t.Class>): Set<string> {
    const names = new Set<string>();
    const written = (node: t.Node | null | undefined): void => {
      if (!node) return;
      const target = unwrapTypes(node);
      if (t.isMemberExpression(target)) {
        const { object, property } = target;
        if (!t.isThisExpression(object) || target.computed) return;
        if (t.isIdentifier(property)) names.add(property.name);
        else if (t.isPrivateName(property)) names.add(`#${property.id.name}`);
      } else if (t.isArrayPattern(target)) target.elements.forEach(written);
      else if (t.isObjectPattern(target)) target.properties.forEach((prop) => written(t.isRestElement(prop) ? prop.argument : prop.value));
      else if (t.isRestElement(target)) written(target.argument);
      else if (t.isAssignmentPattern(target)) written(target.left);
    };
    path.traverse({
      // Another class, and a function with a `this` of its own, write to another object; an arrow function writes to this one.
      Class: (p) => p.skip(),
      Function: (p) => {
        if (p.isArrowFunctionExpression() || ((p.isClassMethod() || p.isClassPrivateMethod()) && !p.node.static)) return;
        p.skip();
      },
      // In a static member `this` is the class.
      StaticBlock: (p) => p.skip(),
      ClassProperty: (p) => {
        if (p.node.static) p.skip();
      },
      ClassPrivateProperty: (p) => {
        if (p.node.static) p.skip();
      },
      AssignmentExpression: (p) => {
        // The constructor's `this.name = $derived(…)` is the declaration, not a write. Any other call is one.
        const right = unwrapTypeChild(p.get('right'));
        if (p.node.operator === '=' && right.isCallExpression() && /^\$(state|state\.raw|derived|derived\.by)$/.test(runeName(right, this.imported) ?? '')) return;
        written(p.node.left);
      },
      UpdateExpression: (p) => written(p.node.argument),
      ForOfStatement: (p) => written(p.node.left),
      ForInStatement: (p) => written(p.node.left),
    });
    return names;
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
    const mark = `${this.use('markRaw')}(this)`;
    const ctor = path.get('body').get('body').find((m) => m.isClassMethod({ kind: 'constructor' }));
    if (ctor) {
      // `this` is there after each `super(...)`, and not before: the call may be in a branch or in an expression.
      const supers: NodePath<t.CallExpression>[] = [];
      ctor.traverse({
        Class: (p) => p.skip(),
        Function: (p) => {
          if (!p.isArrowFunctionExpression()) p.skip();
        },
        CallExpression: (p) => {
          if (t.isSuper(p.node.callee)) supers.push(p);
        },
      });
      for (const call of supers) {
        const statement = call.parentPath;
        if (statement.isExpressionStatement() && (statement.parentPath.isBlockStatement() || statement.parentPath.isSwitchCase())) {
          // The semicolon is the statement's, or ours (code without them).
          const end = this.at(statement.node).end;
          this.s.appendLeft(end, `${this.code[end - 1] === ';' ? '' : ';'} ${mark};`);
        } else {
          const { start, end } = this.at(call.node);
          // A call that starts its statement must not join the line before: `console.log(k)\n(super(), …)`.
          const owner = call.findParent((p) => p.isStatement());
          const list = owner?.parentPath?.isBlockStatement() || owner?.parentPath?.isSwitchCase() || owner?.parentPath?.isProgram();
          const before = this.code.slice(0, start).trimEnd().slice(-1);
          const lead = owner && list && this.at(owner.node).start === start && before !== ';' && before !== '{' ? ';' : '';
          this.s.appendLeft(start, `${lead}(`);
          this.s.appendLeft(end, `, ${mark})`);
        }
      }
      if (supers.length === 0) this.s.appendLeft(this.base + (ctor.node as t.ClassMethod).body.start! + 1, ` ${mark};`);
      return;
    }
    const text = path.node.superClass ? `constructor(...args) { super(...args); ${mark}; }` : `constructor() { ${mark}; }`;
    this.s.appendLeft(this.base + body.start! + 1, ` ${text}`);
  }

  /** Whether the file imports from `<package>/reactivity`, the state that needs no rune. */
  private importsReactivity(): boolean {
    const reactivity = `${this.target.package}/reactivity`;
    return this.ast.program.body.some(
      (statement) =>
        t.isImportDeclaration(statement) &&
        statement.importKind !== 'type' &&
        (statement.source.value === reactivity || statement.source.value.startsWith(`${reactivity}/`)),
    );
  }

  /**
   * The body of the file is module code, also when it is first run while a request renders (a lazy
   * route): `moduleStart()` after the imports, which are hoisted, so that it is the start of the
   * body, and `moduleEnd()` at the end. A body cannot be put in a function or a `try` (it has
   * `export` declarations). A top-level `await` waits outside the body: `moduleStart(await
   * moduleEnd(x))`, and so does what `for await` waits for. Returns what goes after the imports.
   */
  private markModule(): string {
    const start = this.use('moduleStart');
    const end = this.use('moduleEnd');
    traverse(this.ast, {
      AwaitExpression: (path) => {
        const { start: from, end: to } = this.at(path.node);
        // `await` is 5 characters, and the argument may be in parentheses: they stay inside the call.
        this.s.appendRight(from, `${this.use('moduleResume')}(`);
        this.s.appendRight(from + 5, ` ${this.use('moduleWait')}(`);
        this.s.appendLeft(to, '))');
      },
      ForOfStatement: (path) => {
        if (path.node.await) this.markForAwait(path, start, end);
      },
      VariableDeclaration: (path) => {
        if (path.node.kind === 'await using') this.fail('`await using` cannot be marked as module code: use `using`, or dispose it in a function', path.node);
      },
      Function: (path) => {
        // The key of a method is not visited with its body, so it is looked at here.
        if ((path.isClassMethod() || path.isObjectMethod()) && path.node.computed && awaits(path.get('key') as NodePath)) {
          this.fail('`await` in a computed key cannot be marked as module code: compute the key before the class or the object', path.node.key);
        }
        path.skip();
      },
    });
    // A newline first: the last line of the file may be a comment.
    this.s.append(`\n;${end}();\n`);
    return `${start}(); `;
  }

  private markForAwait(path: NodePath<t.ForOfStatement>, start: string, end: string): void {
    const { right, body } = path.node;
    // What the loop waits for is awaited outside the body, and each turn of the body is module code.
    // A sequence has parentheses of its own, as an argument.
    const group = t.isSequenceExpression(right) ? '(' : '';
    const r = this.at(right);
    this.s.appendRight(r.start, `${end}(${group}`);
    this.s.appendLeft(r.end, `${group ? '))' : ')'}`);
    const b = this.at(body);
    const block = t.isBlockStatement(body);
    this.s.appendRight(b.start, `{ ${start}(); try ${block ? '' : '{ '}`);
    this.s.appendLeft(b.end, `${block ? '' : ' }'} finally { ${end}(); } }`);
    // The body goes on after the loop, however the loop is left (`break outer`, `continue outer`, a
    // throw, an iterator that rejects). A label belongs to its loop, so the labeled statement is the unit.
    let outer: NodePath = path;
    while (outer.parentPath?.isLabeledStatement()) outer = outer.parentPath;
    const o = this.at(outer.node);
    this.s.appendRight(o.start, 'try { ');
    this.s.appendLeft(o.end, ` } finally { ${start}(); }`);
  }

  private addImports(marked = ''): void {
    if (this.needs.size === 0) return;
    const external = [...this.needs].filter((n) => this.externalNames.has(n));
    const own = [...this.needs].filter((n) => !this.externalNames.has(n));
    const line = (names: string[], from: string) =>
      names.length ? `import { ${names.map((n) => `${n} as ${this.aliases.get(n)!}`).join(', ')} } from '${from}'; ` : '';
    const imports = line(external, this.target.external?.module ?? '') + line(own, this.target.runtime) + marked;
    // On the first line of the script, so that the others keep their line numbers: after a
    // shebang and the directives (`'use client'`), which must stay first.
    const { interpreter, directives } = this.ast.program;
    const last = directives[directives.length - 1] ?? interpreter;
    if (!last) {
      this.s.appendRight(this.base, imports);
    } else if (last === interpreter) {
      const end = this.base + last.end!;
      this.s.appendRight(end + (this.code.startsWith('\r\n', end) ? 2 : 1), imports);
    } else {
      const end = this.base + last.end!;
      this.s.appendLeft(end, `${this.code[end - 1] === ';' ? '' : ';'} ${imports}`);
    }
  }
}

/** Whether an argument that is moved under `!`, `as T` or `<T>` needs parentheses to keep its meaning. */
function needsParens(arg: t.Node, wrappers: t.Node[]): boolean {
  if (
    t.isIdentifier(arg) ||
    t.isLiteral(arg) ||
    t.isThisExpression(arg) ||
    t.isMemberExpression(arg) ||
    t.isOptionalMemberExpression(arg) ||
    t.isCallExpression(arg) ||
    t.isOptionalCallExpression(arg) ||
    t.isNewExpression(arg) ||
    t.isArrayExpression(arg) ||
    t.isObjectExpression(arg) ||
    t.isFunctionExpression(arg) ||
    t.isClassExpression(arg) ||
    t.isTaggedTemplateExpression(arg) ||
    t.isTSNonNullExpression(arg)
  ) {
    return false;
  }
  // `!` and `<T>` bind tighter than any operator. `as` and `satisfies` bind like the relational ones, so only a looser operator needs the parentheses.
  const tight = wrappers.some((w) => t.isTSNonNullExpression(w) || t.isTSTypeAssertion(w));
  if (tight) return true;
  if (t.isUnaryExpression(arg) || t.isUpdateExpression(arg) || t.isAwaitExpression(arg)) return false;
  return !(t.isBinaryExpression(arg) && !['==', '!=', '===', '!==', '&', '^', '|'].includes(arg.operator));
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

/** Whether an expression waits, not counting what is in a function. */
function awaits(path: NodePath): boolean {
  let found = path.isAwaitExpression();
  if (!found) path.traverse({ AwaitExpression: (p) => { found = true; p.stop(); }, Function: (p) => p.skip() });
  return found;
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
