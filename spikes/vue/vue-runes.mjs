// Spike: Svelte runes for Vue. Rewrites `<script setup>` of .vue files and *.rune.ts files.
import { parse as parseJs } from '@babel/parser';
import _traverse from '@babel/traverse';
import _generate from '@babel/generator';
import * as t from '@babel/types';
import { parse as parseSfc } from '@vue/compiler-sfc';

const traverse = _traverse.default ?? _traverse;
const generate = _generate.default ?? _generate;

const RUNE_FILE = /\.rune\.[cm]?[jt]sx?$/;
const HELPERS = '@spike/vue-runtime';

/** `$state`, `$state.raw`, ... of a call, or null. */
function runeOf(node) {
  if (!t.isCallExpression(node)) return null;
  const c = node.callee;
  if (t.isIdentifier(c) && c.name.startsWith('$')) return c.name;
  if (t.isMemberExpression(c) && t.isIdentifier(c.object) && c.object.name.startsWith('$') && t.isIdentifier(c.property)) {
    return `${c.object.name}.${c.property.name}`;
  }
  return null;
}

const used = new Set();
const use = (name) => {
  used.add(name);
  return t.identifier(`$$${name}`);
};

const isObjectLiteral = (n) => t.isObjectExpression(n) || t.isArrayExpression(n);
const value = (id) => t.memberExpression(id, t.identifier('value'));

export function transformScript(code, { ts = true, filename = 'x.ts', template = false } = {}) {
  used.clear();
  const ast = parseJs(code, { sourceType: 'module', plugins: ts ? ['typescript'] : [], sourceFilename: filename });
  const handles = new Map(); // Binding -> 'ref' | 'computed' | 'shallowRef'

  traverse(ast, {
    // let x = $state(...), const y = $derived(...)
    VariableDeclarator(path) {
      const rune = runeOf(path.node.init);
      if (!rune || !rune.startsWith('$state') && !rune.startsWith('$derived')) return;
      if (rune === '$state.snapshot') return;
      if (!t.isIdentifier(path.node.id)) throw path.buildCodeFrameError(`${rune} needs a variable of its own`);
      const binding = path.scope.getBinding(path.node.id.name);
      // A template can assign too (`v-model`, `@click="n++"`), which the script cannot see:
      // in a component a `let` is always a ref.
      const assigned = binding.constantViolations.length > 0 || (template && path.parentPath.node.kind === 'let');
      const [arg] = path.node.init.arguments;
      let handle;
      if (rune === '$state') {
        if (!assigned && arg && isObjectLiteral(arg)) {
          path.node.init = t.callExpression(use('reactive'), [arg]);
          // read as written
        } else if (!assigned && !(arg && isObjectLiteral(arg)) && arg && (t.isNumericLiteral(arg) || t.isStringLiteral(arg) || t.isBooleanLiteral(arg) || t.isNullLiteral(arg))) {
          path.node.init = arg; // never assigned: a constant
        } else {
          path.node.init = t.callExpression(use('ref'), arg ? [arg] : []);
          handle = 'ref';
        }
      } else if (rune === '$state.raw') {
        path.node.init = t.callExpression(use('shallowRef'), arg ? [arg] : []);
        handle = 'shallowRef';
      } else if (rune === '$derived') {
        path.node.init = t.callExpression(use('computed'), [t.arrowFunctionExpression([], arg)]);
        handle = 'computed';
      } else if (rune === '$derived.by') {
        path.node.init = t.callExpression(use('computed'), [arg]);
        handle = 'computed';
      }
      if (path.parentPath.node.kind === 'let') path.parentPath.node.kind = 'const'; // refs are never reassigned
      if (handle) handles.set(binding, handle);
    },
  });

  // reads and writes of the handles
  for (const [binding, handle] of handles) {
    for (const ref of binding.referencePaths) {
      if (ref.node === binding.identifier) continue;
      const parent = ref.parentPath;
      if (parent.isExportSpecifier()) throw ref.buildCodeFrameError('assigned $state cannot be exported');
      if (parent.isObjectProperty() && parent.node.shorthand && parent.node.value === ref.node) parent.node.shorthand = false;
      ref.replaceWith(value(t.identifier(binding.identifier.name)));
    }
    for (const v of binding.constantViolations) {
      if (v.isAssignmentExpression() && t.isIdentifier(v.node.left)) {
        if (handle === 'computed') throw v.buildCodeFrameError('writable $derived is not in the spike');
        v.node.left = value(t.identifier(binding.identifier.name));
      } else if (v.isUpdateExpression()) {
        v.node.argument = value(t.identifier(binding.identifier.name));
      }
    }
  }

  // statements and expressions that are runes, and classes
  traverse(ast, {
    CallExpression(path) {
      const rune = runeOf(path.node);
      if (!rune) return;
      const args = path.node.arguments;
      if (rune === '$effect') path.replaceWith(t.callExpression(use('effect'), args));
      else if (rune === '$effect.pre') path.replaceWith(t.callExpression(use('effectPre'), args));
      else if (rune === '$effect.root') path.replaceWith(t.callExpression(use('effectRoot'), args));
      else if (rune === '$state.snapshot') path.replaceWith(t.callExpression(use('snapshot'), args));
      else if (rune === '$state' || rune === '$state.raw' || rune === '$derived' || rune === '$derived.by') {
        throw path.buildCodeFrameError(`${rune} must be the initial value of a variable or of a class field`);
      }
    },
    Class(path) {
      transformClass(path);
    },
  });

  if (used.size) {
    const vue = ['ref', 'reactive', 'shallowRef', 'computed', 'markRaw'].filter((n) => used.has(n));
    const own = [...used].filter((n) => !vue.includes(n));
    const decls = [];
    if (vue.length) decls.push(t.importDeclaration(vue.map((n) => t.importSpecifier(t.identifier(`$$${n}`), t.identifier(n))), t.stringLiteral('vue')));
    if (own.length) decls.push(t.importDeclaration(own.map((n) => t.importSpecifier(t.identifier(`$$${n}`), t.identifier(n))), t.stringLiteral(HELPERS)));
    ast.program.body.unshift(...decls);
  }
  return generate(ast, { retainLines: false, sourceMaps: false }, code).code;
}

/** class Todo { done = $state(false) } -> private ref with accessors, instance not proxied. */
function transformClass(path) {
  const body = path.node.body.body;
  const out = [];
  let any = false;
  const accessor = (name, handle, writable) => {
    const priv = t.privateName(t.identifier(name));
    const self = () => t.memberExpression(t.thisExpression(), priv);
    const getter = t.classMethod('get', t.identifier(name), [], t.blockStatement([t.returnStatement(value(self()))]));
    const members = [getter];
    if (writable) {
      const p = t.identifier('v');
      members.push(t.classMethod('set', t.identifier(name), [p], t.blockStatement([t.expressionStatement(t.assignmentExpression('=', value(self()), p))])));
    }
    return members;
  };
  const ctorAssignments = [];
  for (const member of body) {
    if (t.isClassProperty(member) && !member.static && t.isIdentifier(member.key) && !member.computed) {
      const rune = runeOf(member.value);
      if (rune && /^\$(state|state\.raw|derived|derived\.by)$/.test(rune)) {
        any = true;
        const [arg] = member.value.arguments;
        const name = member.key.name;
        let init, writable = true;
        if (rune === '$state') init = t.callExpression(use('ref'), arg ? [arg] : []);
        else if (rune === '$state.raw') init = t.callExpression(use('shallowRef'), arg ? [arg] : []);
        else {
          writable = false;
          init = t.callExpression(use('computed'), [rune === '$derived' ? t.arrowFunctionExpression([], arg) : arg]);
        }
        out.push(t.classPrivateProperty(t.privateName(t.identifier(name)), init));
        out.push(...accessor(name, rune, writable));
        continue;
      }
    }
    if (t.isClassMethod(member) && member.kind === 'constructor') {
      for (const st of member.body.body) {
        if (t.isExpressionStatement(st) && t.isAssignmentExpression(st.expression) && t.isMemberExpression(st.expression.left) && t.isThisExpression(st.expression.left.object) && t.isIdentifier(st.expression.left.property)) {
          const rune = runeOf(st.expression.right);
          if (rune === '$state' || rune === '$state.raw') {
            any = true;
            const [arg] = st.expression.right.arguments;
            const name = st.expression.left.property.name;
            st.expression = t.assignmentExpression('=', t.memberExpression(t.thisExpression(), t.privateName(t.identifier(name))), t.callExpression(use(rune === '$state' ? 'ref' : 'shallowRef'), arg ? [arg] : []));
            ctorAssignments.push(name);
          }
        }
      }
    }
    out.push(member);
  }
  for (const name of ctorAssignments) {
    out.unshift(t.classPrivateProperty(t.privateName(t.identifier(name))));
    out.push(...accessor(name, '$state', true));
  }
  if (any) {
    // Vue must not proxy the instance: a proxy cannot reach the private fields.
    const ctor = out.find((m) => t.isClassMethod(m) && m.kind === 'constructor');
    const mark = t.expressionStatement(t.callExpression(use('markRaw'), [t.thisExpression()]));
    if (ctor) {
      const i = ctor.body.body.findIndex((s) => t.isExpressionStatement(s) && t.isCallExpression(s.expression) && t.isSuper(s.expression.callee));
      ctor.body.body.splice(i + 1, 0, mark);
    } else {
      const params = path.node.superClass ? [t.restElement(t.identifier('args'))] : [];
      const stmts = path.node.superClass ? [t.expressionStatement(t.callExpression(t.super(), [t.spreadElement(t.identifier('args'))])), mark] : [mark];
      out.unshift(t.classMethod('constructor', t.identifier('constructor'), params, t.blockStatement(stmts)));
    }
  }
  path.node.body.body = out;
}

export default function vueRunes() {
  return {
    name: 'spike-vue-runes',
    enforce: 'pre',
    resolveId(id) {
      if (id === HELPERS) return '\0vue-runtime';
    },
    load(id) {
      if (id === '\0vue-runtime') return RUNTIME;
    },
    transform(code, id) {
      const file = id.split('?')[0];
      if (!/\$(state|derived|effect|inspect)/.test(code)) return null;
      if (RUNE_FILE.test(file)) return { code: transformScript(code, { ts: /\.[cm]?tsx?$/.test(file), filename: file }), map: null };
      if (file.endsWith('.vue') && !id.includes('?')) {
        const { descriptor } = parseSfc(code, { filename: file });
        const block = descriptor.scriptSetup;
        if (!block) return null;
        const out = transformScript(block.content, { ts: block.lang === 'ts' || block.lang === 'tsx', filename: file, template: true });
        return { code: code.slice(0, block.loc.start.offset) + '\n' + out + '\n' + code.slice(block.loc.end.offset), map: null };
      }
      return null;
    },
  };
}

const RUNTIME = `
import { watchEffect, effectScope, toRaw, isRef, isReactive, isProxy } from 'vue';
export function effect(fn) {
  return watchEffect((onCleanup) => { const c = fn(); if (typeof c === 'function') onCleanup(c); }, { flush: 'post' });
}
export function effectPre(fn) {
  return watchEffect((onCleanup) => { const c = fn(); if (typeof c === 'function') onCleanup(c); }, { flush: 'pre' });
}
export function effectRoot(fn) {
  const scope = effectScope(true); let cleanup;
  scope.run(() => { cleanup = fn(); });
  return () => { if (typeof cleanup === 'function') cleanup(); scope.stop(); };
}
export function snapshot(v) {
  const seen = new Map();
  const copy = (x) => {
    x = toRaw(x);
    if (x === null || typeof x !== 'object') return x;
    if (seen.has(x)) return seen.get(x);
    if (typeof x.toJSON === 'function') return x.toJSON();
    const out = Array.isArray(x) ? [] : {};
    seen.set(x, out);
    for (const k of Object.keys(x)) out[k] = copy(isRef(x[k]) ? x[k].value : x[k]);
    return out;
  };
  return copy(v);
}
`;
