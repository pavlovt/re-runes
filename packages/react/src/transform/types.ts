// The shapes the transform collects while it reads a file.

import type { Binding, NodePath } from '@babel/traverse';
import type * as t from '@babel/types';

export type Rune = '$state' | '$state.raw' | '$derived' | '$derived.by';

/** An effect, or an `$inspect`, which is one that logs. */
export interface Effect {
  rune: '$effect' | '$effect.pre' | '$effect.root' | '$inspect';
  call: NodePath<t.CallExpression>;
  /** `call`, or the `.with(…)` call on it. */
  outer: NodePath<t.CallExpression>;
  /** Set when it is a hook of this component or hook, rather than a plain call. */
  unit: Unit | null;
  /** For such a hook: the values that restart it. */
  inputs: t.Expression[];
  /** Those that it uses through a `$derived`. */
  derivedInputs: t.Expression[];
}

/** A component or custom hook declared at the top level of the file. */
export interface KeysRead {
  names: Set<string>;
  /** Those that are computed, as in `record[id]`. */
  computed: KnownKey[];
  /** What `get` and `has` are called with, or null if that is not known of each use of them. */
  asked: KnownKey[] | null;
}

/** A key that is the same where the scope of a component begins, or after one of its declarations. */
export interface KnownKey {
  node: t.Expression;
  after: NodePath<t.VariableDeclaration> | null;
}

export interface Unit {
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
   * passes the value on, iterates it, or reads a key that is not known in time.
   */
  keys: Map<Binding, KeysRead | null>;
  used: boolean;
}

export interface Declaration {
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
  /** For one that is assigned, in place of `inputs`: what `useWritableDerivedRune` is given. */
  assigned?: { paths: t.Expression[]; params: string[]; indirect: t.Expression[] };
}

/** A rune that is a field of a class. */
export interface Field {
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
export interface Write {
  path: NodePath;
  handle: () => t.Expression;
}
