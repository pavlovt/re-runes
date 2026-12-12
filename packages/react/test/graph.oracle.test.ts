// An oracle for the signal graph in src/core/graph.ts: what is read, what effects
// see, and what the graph keeps subscribed.
//
// The model recomputes every node from the signals alone. Production caches,
// subscribes lazily and re-runs only what changed, so any disagreement is a stale
// read, a missed or extra effect run, an effect that saw a half-applied batch, or
// a subscription that was kept or lost.
//
// graph-effects.oracle.test.ts has the effect lifecycle (cleanups, abort signals,
// untrack, failures, schedulers); graph-watched.oracle.test.ts has WatchedSignal.
import fc from 'fast-check';
import { oracleProperty, differs, pass, type Observation } from '@tanstack/oracles';
import { batch, computed, effect, getAbortSignal, signal, type Cleanup, type Computed, type Source } from '../src/core/graph';

const SIGNALS = 3;
const SLOTS = 3;
/** What a node that threw is shown as, and what one that reads itself is shown as. */
const ERR = 'ERR';
const CYCLE = 'CYCLE';

type Fail = typeof ERR | typeof CYCLE;
type Val = number | Fail;
type Kind = 'sum' | 'pick' | 'sign' | 'fail' | 'self';
type Deps = [number, number, number];

type Raw =
  | { t: 'set'; s: number; v: number }
  | { t: 'batch'; sets: Array<[number, number]> }
  | { t: 'read'; n: number }
  | { t: 'assign'; n: number; v: number }
  | { t: 'watch'; slot: number; n: number }
  | { t: 'unwatch'; slot: number };

interface History {
  init: number[];
  nodes: Array<{ kind: Kind; deps: Deps; abort: boolean }>;
  steps: Raw[];
}

interface Plan {
  init: number[];
  /** Computed nodes, numbered after the signals. A dependency is always an earlier node. `abort`: it asks for an abort signal when it runs. */
  nodes: Array<{ kind: Kind; deps: Deps; abort: boolean }>;
  /** `n` is a node that exists. `assign` is only for a computed that reads signals alone. */
  steps: Raw[];
}

/** What the model owes after a step: every node's value and how many subscribers it has. */
interface Expected {
  initial: Val[];
  after: Array<{ values: Val[]; subs: number[] }>;
}

const value = fc.integer({ min: 0, max: 3 });
const stepArb: fc.Arbitrary<Raw> = fc.oneof(
  fc.record({ t: fc.constant('set' as const), s: fc.nat(SIGNALS - 1), v: value }),
  fc.record({
    t: fc.constant('batch' as const),
    sets: fc.array(fc.tuple(fc.nat(SIGNALS - 1), value), { minLength: 1, maxLength: 4 }),
  }),
  fc.record({ t: fc.constant('read' as const), n: fc.nat(99) }),
  fc.record({ t: fc.constant('assign' as const), n: fc.nat(99), v: value }),
  fc.record({ t: fc.constant('watch' as const), slot: fc.nat(SLOTS - 1), n: fc.nat(99) }),
  fc.record({ t: fc.constant('unwatch' as const), slot: fc.nat(SLOTS - 1) }),
);
const historyArb: fc.Arbitrary<History> = fc.record({
  init: fc.array(value, { minLength: SIGNALS, maxLength: SIGNALS }),
  nodes: fc.array(
    fc.record({
      kind: fc.constantFrom('sum' as const, 'pick' as const, 'sign' as const, 'fail' as const, 'self' as const),
      deps: fc.tuple(fc.nat(99), fc.nat(99), fc.nat(99)),
      abort: fc.boolean(),
    }),
    { minLength: 1, maxLength: 5 },
  ),
  steps: fc.array(stepArb, { minLength: 1, maxLength: 16 }),
});

/** Points every index at a node that exists, and drops steps that are not legal now. */
function resolve(h: History): Plan {
  const total = SIGNALS + h.nodes.length;
  const nodes = h.nodes.map((node, i) => ({
    kind: node.kind,
    abort: node.abort,
    deps: node.deps.map((d) => d % (SIGNALS + i)) as Deps,
  }));
  const active = new Set<number>();
  const steps: Raw[] = [];
  for (const raw of h.steps) {
    if (raw.t === 'read') steps.push({ t: 'read', n: raw.n % total });
    else if (raw.t === 'assign') {
      const n = SIGNALS + (raw.n % h.nodes.length);
      if (nodes[n - SIGNALS]!.deps.every((d) => d < SIGNALS)) steps.push({ ...raw, n });
    } else if (raw.t === 'watch') {
      if (active.has(raw.slot)) continue;
      active.add(raw.slot);
      steps.push({ t: 'watch', slot: raw.slot, n: raw.n % total });
    } else if (raw.t === 'unwatch') {
      if (!active.delete(raw.slot)) continue;
      steps.push(raw);
    } else steps.push(raw);
  }
  return { init: h.init, nodes, steps };
}

interface Evaluated {
  values: Val[];
  /** What each node read on its latest run, in order, up to the read that threw. */
  reads: number[][];
}

/** An assigned value stands until a signal that the computed read is written. */
type Overrides = Map<number, { value: number; reads: number[] }>;

function evaluate(plan: Plan, signals: number[], overrides: Overrides): Evaluated {
  const values: Val[] = [...signals];
  const reads: number[][] = signals.map(() => []);
  plan.nodes.forEach(({ kind, deps: [a, b, c] }, i) => {
    const at = SIGNALS + i;
    const held = overrides.get(at);
    if (held) {
      values.push(held.value);
      reads.push(held.reads);
      return;
    }
    const seen: number[] = [];
    reads.push(seen);
    const read = (j: number): Val => (seen.push(j), values[j]!);
    if (kind === 'self') return void values.push(CYCLE);
    const x = read(a);
    if (typeof x === 'string') return void values.push(x);
    if (kind === 'sign') return void values.push(x > 1 ? 1 : 0);
    if (kind === 'fail') return void values.push(x > 2 ? ERR : x);
    const y = read(kind === 'sum' || x > 1 ? b : c);
    values.push(typeof y === 'string' ? y : kind === 'sum' ? x + y : y);
  });
  return { values, reads };
}

/** Subscribers, from what the effects watch: a computed subscribes to what it read only while watched. */
function subscribers(plan: Plan, reads: number[][], watching: Map<number, number>): number[] {
  const subs = reads.map(() => 0);
  const watched = new Set<number>();
  const pending = [...watching.values()];
  for (const n of pending) subs[n]!++;
  while (pending.length) {
    const n = pending.pop()!;
    if (n < SIGNALS || watched.has(n)) continue;
    watched.add(n);
    for (const dep of new Set(reads[n])) {
      subs[dep]!++;
      pending.push(dep);
    }
  }
  return subs;
}

function model(plan: Plan): Expected {
  const signals = [...plan.init];
  const overrides: Overrides = new Map();
  const watching = new Map<number, number>();
  const write = (s: number, v: number) => {
    if (signals[s] === v) return;
    signals[s] = v;
    for (const [n, held] of overrides) if (held.reads.includes(s)) overrides.delete(n);
  };
  const after: Expected['after'] = [];
  for (const step of plan.steps) {
    if (step.t === 'set') write(step.s, step.v);
    if (step.t === 'batch') for (const [s, v] of step.sets) write(s, v);
    if (step.t === 'assign') {
      const now = evaluate(plan, signals, overrides);
      if (now.values[step.n] !== step.v) overrides.set(step.n, { value: step.v, reads: now.reads[step.n]! });
    }
    if (step.t === 'watch') watching.set(step.slot, step.n);
    if (step.t === 'unwatch') watching.delete(step.slot);
    const { values, reads } = evaluate(plan, signals, overrides);
    after.push({ values, subs: subscribers(plan, reads, watching) });
  }
  const initial = evaluate(plan, plan.init, new Map()).values;
  return { initial, after };
}

type Log = Val[];

function drive(plan: Plan, observe: (checkpoint: string, value: unknown) => void): void {
  const nodes: Array<Source<number>> = plan.init.map((v) => signal(v));
  const signals = [...nodes] as Array<ReturnType<typeof signal<number>>>;
  /** How often each node's function ran, and the abort signals that it asked for. */
  const ran: number[] = nodes.map(() => 0);
  const asked: AbortSignal[][] = nodes.map(() => []);
  plan.nodes.forEach(({ kind, deps, abort }, i) => {
    const at = SIGNALS + i;
    ran.push(0);
    asked.push([]);
    const [a, b, c] = deps.map((d) => nodes[d]!) as [Source<number>, Source<number>, Source<number>];
    const me: Computed<number> = computed(() => {
      ran[at]!++;
      if (abort) asked[at]!.push(getAbortSignal());
      if (kind === 'self') return me.get();
      const x = a.get();
      if (kind === 'sign') return x > 1 ? 1 : 0;
      if (kind === 'fail') {
        if (x > 2) throw new Error('boom');
        return x;
      }
      const y = (kind === 'sum' || x > 1 ? b : c).get();
      return kind === 'sum' ? x + y : y;
    });
    nodes.push(me);
  });
  /** What a read gives: the value, or what failed. An error of another kind is shown as itself. */
  const show = (read: () => number): Val => {
    try {
      return read();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message === 'boom') return ERR;
      return (message.includes('depends on itself') ? CYCLE : `unexpected: ${message}`.slice(0, 80)) as Val;
    }
  };
  const logs = new Map<number, Log>();
  const stops = new Map<number, Cleanup>();
  try {
    plan.steps.forEach((step, i) => {
      let read: Val | null = null;
      let returned: number | null = null;
      let failed: string | null = null;
      const before = [...ran];
      try {
        if (step.t === 'set') returned = signals[step.s]!.set(step.v);
        else if (step.t === 'batch') batch(() => step.sets.forEach(([s, v]) => signals[s]!.set(v)));
        else if (step.t === 'read') read = show(() => nodes[step.n]!.get());
        else if (step.t === 'assign') returned = (nodes[step.n] as Computed<number>).set(step.v);
        else if (step.t === 'watch') {
          const log: Log = [];
          logs.set(step.slot, log);
          stops.set(step.slot, effect(() => void log.push(show(() => nodes[step.n]!.get()))));
        } else {
          stops.get(step.slot)!();
          stops.delete(step.slot);
        }
      } catch (error) {
        failed = error instanceof Error ? error.message : String(error);
      }
      observe('step', {
        i,
        failed,
        read,
        returned,
        logs: Object.fromEntries([...logs].map(([slot, log]) => [slot, [...log]])),
        subs: nodes.map((n) => n.subs.size),
        computes: ran.map((count, n) => count - before[n]!),
        aborted: Object.fromEntries(asked.flatMap((list, n) => (list.length ? [[n, list.map((signal) => signal.aborted)]] : []))),
      });
    });
    observe('final', nodes.map((n) => show(() => n.peek())));
  } finally {
    for (const stop of stops.values()) stop();
  }
}

interface Seen {
  i: number;
  /** What a step threw: no step should, as every error here is caught where it is read. */
  failed: string | null;
  read: Val | null;
  returned: number | null;
  logs: Record<string, Log>;
  subs: number[];
  computes: number[];
  aborted: Record<string, boolean[]>;
}

function check(plan: Plan, trace: ReadonlyArray<Observation>, expected: Expected) {
  const seen = trace.filter((o) => o.checkpoint === 'step').map((o) => o.value as Seen);
  const watching = new Map<number, { node: number; length: number }>();
  const gone = new Map<number, number>();
  for (const [i, step] of plan.steps.entries()) {
    const now = seen[i]!;
    const owed = expected.after[i]!;
    const before = i === 0 ? expected.initial : expected.after[i - 1]!.values;
    const where = `step ${i} (${step.t})`;

    {
      const bad = differs(where, 'no failure', now.failed, null, 'a write, read or effect threw where only a read of a failing node may');
      if (bad) return bad;
    }
    if (step.t === 'read') {
      const bad = differs(where, 'read freshness', now.read, owed.values[step.n], 'a read gave a stale value');
      if (bad) return bad;
    }
    if (step.t === 'set' || step.t === 'assign') {
      const bad = differs(where, 'set returns', now.returned, step.v, 'set should hand back the value it was given');
      if (bad) return bad;
    }
    {
      const bad =
        differs(where, 'compute once', now.computes.map((n) => Math.min(n, 2)), now.computes.map((n) => Math.min(n, 1)), 'a computed ran its function twice in one step') ??
        differs(where, 'abort signals', now.aborted, liveOnly(now.aborted), 'only the latest run of a computed may hold a live abort signal');
      if (bad) return bad;
    }
    // Effects that were already watching before this step.
    for (const [slot, w] of watching) {
      const log = now.logs[slot]!;
      const added = log.slice(w.length);
      w.length = log.length;
      const was = before[w.node];
      const is = owed.values[w.node];
      const isSignal = w.node < SIGNALS;
      let bad;
      if (was !== is) {
        bad = differs(where, 'effect value', added, [is], `effect ${slot} should run once with the new value`);
      } else if (typeof is === 'string') {
        // Whether a node that keeps failing tells its readers again is not settled.
        bad = added.length > 1 || (added.length === 1 && added[0] !== is)
          ? differs(where, 'effect reruns', added, [], `effect ${slot} re-ran more than once for one write`)
          : undefined;
      } else if (isSignal && step.t === 'batch' && added.length === 1) {
        // A signal written twice in a batch counts as changed for whoever read it directly.
        bad = differs(where, 'effect value', added, [is]);
      } else {
        bad = differs(where, 'effect reruns', added, [], `effect ${slot} re-ran though its value did not change`);
      }
      if (bad) return bad;
    }
    // A disposed effect stays quiet, until its slot is taken again.
    if (step.t === 'watch') gone.delete(step.slot);
    for (const [slot, length] of gone) {
      const bad = differs(where, 'effect after dispose', now.logs[slot]?.length, length, `effect ${slot} ran after it was disposed`);
      if (bad) return bad;
    }
    if (step.t === 'watch') {
      const bad = differs(where, 'effect first run', now.logs[step.slot], [owed.values[step.n]]);
      if (bad) return bad;
      watching.set(step.slot, { node: step.n, length: 1 });
    }
    if (step.t === 'unwatch') {
      gone.set(step.slot, watching.get(step.slot)!.length);
      watching.delete(step.slot);
    }
    const bad = differs(where, 'subscriptions', now.subs, owed.subs, 'a source has more or fewer subscribers than the effects that watch it');
    if (bad) return bad;
  }
  const last = trace.find((o) => o.checkpoint === 'final');
  const end = expected.after.at(-1)?.values ?? expected.initial;
  return differs('final', 'read freshness', last?.value, end) ?? pass;
}

/** Every run of a computed but the latest has had its signal aborted. */
function liveOnly(aborted: Record<string, boolean[]>): Record<string, boolean[]> {
  return Object.fromEntries(Object.entries(aborted).map(([n, flags]) => [n, flags.map((_, k) => k < flags.length - 1)]));
}

/** The first step after which a watching effect's log grew, and which effect. */
function firstRerun(trace: ReadonlyArray<Observation>) {
  let previous: Record<string, Log> = {};
  for (const [at, o] of trace.entries()) {
    if (o.checkpoint !== 'step') continue;
    const { logs } = o.value as Seen;
    for (const slot of Object.keys(logs)) {
      if (previous[slot] && logs[slot]!.length > previous[slot]!.length) return { at, slot };
    }
    previous = logs;
  }
  return undefined;
}

/** A copy of the trace with `change` applied to one effect's log from the step `at` on. */
function withLog(
  trace: ReadonlyArray<Observation>,
  at: number,
  slot: string,
  change: (log: Log) => Log,
): Observation[] {
  return trace.map((o, k) => {
    if (k < at || o.checkpoint !== 'step') return o;
    const seen = o.value as Seen;
    return { ...o, value: { ...seen, logs: { ...seen.logs, [slot]: change(seen.logs[slot]!) } } };
  });
}

oracleProperty<History, Expected, Plan>({
  id: 'graph.recompute',
  law: {
    statement:
      'Whatever is read from a signal or computed equals a recomputation from the signals, an error included; an assigned computed keeps its value until a signal it read is written. An effect runs once on creation and once per write that changes what it reads, with the new value, and never after it is disposed. A source has one subscriber for each effect that reads it and each watched computed that read it, and none from a computed that nobody watches.',
    authority: 'DESIGN.md, the signal graph; test/graph.test.ts for the cases it names',
    limits:
      'Integer values, at most 5 computeds of five kinds, effects that only read (and catch what is thrown), no cleanup functions, abort signals or schedulers (graph-effects.oracle.test.ts has them), no WatchedSignal. Whether a computed that keeps failing tells its effects again is left open. An assigned computed is checked only when it reads signals alone. A signal written twice in a batch may or may not tell an effect that read it directly.',
  },
  histories: { arbitrary: historyArb, runs: 400, fixedSeeds: [1] },
  resolve,
  model,
  driver: drive,
  check,
  owns: ['src/core/graph.ts'],
  work: { ratio: 1 },
  calibrations: [
    {
      name: 'a stale read',
      law: 'read freshness',
      corrupt: (trace) => {
        const at = trace.findIndex((o) => o.checkpoint === 'step' && (o.value as Seen).read !== null);
        if (at < 0) return undefined;
        return trace.map((o, k) =>
          k === at ? { ...o, value: { ...(o.value as Seen), read: `${(o.value as Seen).read}!` } } : o,
        );
      },
    },
    {
      name: 'an effect that saw the wrong value',
      law: 'effect value',
      corrupt: (trace) => {
        const found = firstRerun(trace);
        if (!found) return undefined;
        return withLog(trace, found.at, found.slot, (log) => [...log.slice(0, -1), `${log.at(-1)}!` as never]);
      },
    },
    {
      name: 'an effect that missed a re-run',
      law: 'effect value',
      corrupt: (trace) => {
        const found = firstRerun(trace);
        if (!found) return undefined;
        return withLog(trace, found.at, found.slot, (log) => log.slice(0, -1));
      },
    },
    {
      name: 'an effect that ran after it was disposed',
      law: 'effect after dispose',
      corrupt: (trace, plan) => {
        const gone = plan.steps.findIndex((step) => step.t === 'unwatch');
        const step = plan.steps[gone] as { slot: number } | undefined;
        if (!step || gone === plan.steps.length - 1) return undefined;
        const rewatch = plan.steps.findIndex((s, k) => k > gone && s.t === 'watch' && s.slot === step.slot);
        const end = rewatch < 0 ? plan.steps.length : rewatch;
        // The disposed effect runs once more at the step after its disposal, and stays that way.
        return trace.map((o) => {
          const seen = o.value as Seen;
          if (o.checkpoint !== 'step' || seen.i <= gone || seen.i >= end) return o;
          const log = seen.logs[step.slot]!;
          return { ...o, value: { ...seen, logs: { ...seen.logs, [step.slot]: [...log, log.at(-1)!] } } };
        });
      },
    },
    {
      name: 'a subscription that was never released',
      law: 'subscriptions',
      corrupt: (trace) => {
        const at = trace.findIndex((o) => o.checkpoint === 'step');
        if (at < 0) return undefined;
        return trace.map((o, k) => {
          if (k < at || o.checkpoint !== 'step') return o;
          const seen = o.value as Seen;
          return { ...o, value: { ...seen, subs: seen.subs.map((n, j) => (j === 0 ? n + 1 : n)) } };
        });
      },
    },
  ],
});
