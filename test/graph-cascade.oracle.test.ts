// An oracle for effects that write signals in src/core/graph.ts: the queue that grows
// while it is walked, and the effect that writes what it reads.
//
// The model is the state that the writes settle at. It does not owe the order of runs
// or the values that an effect passed through on the way, only that when a write
// returns no effect is left looking at a value that is gone.
import fc from 'fast-check';
import { oracleProperty, differs, pass, type Observation } from '@tanstack/oracles';
import { batch, effect, signal, type Cleanup } from '../src/core/graph';

const SLOTS = 4;
/** The signal that is written from outside, and the one that effects write. */
const S = 0;
const Q = 1;

type Flavor = 'readsS' | 'readsQ' | 'mirror' | 'clamp';

type Step =
  | { t: 'set'; s: number; v: number }
  | { t: 'batch'; sets: Array<[number, number]> }
  | { t: 'watch'; slot: number; flavor: Flavor }
  | { t: 'unwatch'; slot: number };

interface History {
  steps: Step[];
}

const value = fc.integer({ min: 0, max: 4 });
const stepArb: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ t: fc.constant('set' as const), s: fc.nat(1), v: value }),
  fc.record({
    t: fc.constant('batch' as const),
    sets: fc.array(fc.tuple(fc.nat(1), value), { minLength: 1, maxLength: 3 }),
  }),
  fc.record({
    t: fc.constant('watch' as const),
    slot: fc.nat(SLOTS - 1),
    flavor: fc.constantFrom('readsS', 'readsQ', 'mirror', 'clamp') as fc.Arbitrary<Flavor>,
  }),
  fc.record({ t: fc.constant('unwatch' as const), slot: fc.nat(SLOTS - 1) }),
);
const historyArb: fc.Arbitrary<History> = fc.record({ steps: fc.array(stepArb, { minLength: 1, maxLength: 14 }) });

/** Drops the steps that are not legal now, and writes a signal at most once per batch. */
function resolve(h: History): History {
  const active = new Set<number>();
  const steps: Step[] = [];
  for (const step of h.steps) {
    if (step.t === 'watch') {
      if (active.has(step.slot)) continue;
      active.add(step.slot);
    }
    if (step.t === 'unwatch' && !active.delete(step.slot)) continue;
    steps.push(step.t === 'batch' ? { t: 'batch', sets: [...new Map(step.sets)] } : step);
  }
  return { steps };
}

interface Owed {
  signals: [number, number];
  /** What each live effect last read: the signal that it reads, as it stands once the write has settled. */
  last: Record<number, number>;
}

function model(plan: History): Owed[] {
  const owed: Owed[] = [];
  const signals = [0, 0];
  const live = new Map<number, { flavor: Flavor; ranS: number }>();
  for (const step of plan.steps) {
    if (step.t === 'set') signals[step.s] = step.v;
    if (step.t === 'batch') for (const [s, v] of step.sets) signals[s] = v;
    if (step.t === 'watch') live.set(step.slot, { flavor: step.flavor, ranS: Number.NaN });
    if (step.t === 'unwatch') live.delete(step.slot);
    // Settle: a mirror runs when S is not what it ran with and sets Q to twice S; a clamp
    // pulls Q down to 2 whenever it is above. Neither needs the other to run first.
    for (let changed = true; changed; ) {
      changed = false;
      for (const effect of live.values()) {
        if (effect.flavor === 'mirror' && effect.ranS !== signals[S]) {
          effect.ranS = signals[S]!;
          if (signals[Q] !== 2 * signals[S]!) {
            signals[Q] = 2 * signals[S]!;
            changed = true;
          }
        }
        if (effect.flavor === 'clamp' && signals[Q]! > 2) {
          signals[Q] = 2;
          changed = true;
        }
      }
    }
    owed.push({
      signals: [signals[S]!, signals[Q]!],
      last: Object.fromEntries([...live].map(([slot, { flavor }]) => [slot, flavor === 'readsS' || flavor === 'mirror' ? signals[S]! : signals[Q]!])),
    });
  }
  return owed;
}

interface Seen {
  i: number;
  failed: string | null;
  signals: [number, number];
  last: Record<string, number>;
}

function drive(plan: History, observe: (checkpoint: string, value: unknown) => void): void {
  const signals = [signal(0), signal(0)];
  const last = new Map<number, number>();
  const stops = new Map<number, Cleanup>();
  const started = (slot: number, flavor: Flavor) =>
    effect(() => {
      if (flavor === 'readsS') last.set(slot, signals[S]!.get());
      if (flavor === 'readsQ') last.set(slot, signals[Q]!.get());
      if (flavor === 'mirror') {
        const s = signals[S]!.get();
        last.set(slot, s);
        signals[Q]!.set(2 * s);
      }
      if (flavor === 'clamp') {
        const q = signals[Q]!.get();
        last.set(slot, q);
        if (q > 2) signals[Q]!.set(2);
      }
    });
  try {
    plan.steps.forEach((step, i) => {
      let failed: string | null = null;
      try {
        if (step.t === 'set') signals[step.s]!.set(step.v);
        else if (step.t === 'batch') batch(() => step.sets.forEach(([s, v]) => signals[s]!.set(v)));
        else if (step.t === 'watch') stops.set(step.slot, started(step.slot, step.flavor));
        else {
          stops.get(step.slot)!();
          stops.delete(step.slot);
          last.delete(step.slot);
        }
      } catch (error) {
        failed = error instanceof Error ? error.message : String(error);
      }
      observe('step', {
        i,
        failed,
        signals: [signals[S]!.peek(), signals[Q]!.peek()],
        last: Object.fromEntries([...last].filter(([slot]) => stops.has(slot))),
      });
    });
  } finally {
    for (const stop of stops.values()) stop();
  }
}

function check(plan: History, trace: ReadonlyArray<Observation>, owed: Owed[]) {
  const seen = trace.filter((o) => o.checkpoint === 'step').map((o) => o.value as Seen);
  for (const [i, step] of plan.steps.entries()) {
    const where = `step ${i} (${step.t})`;
    const bad =
      differs(where, 'no failure', seen[i]!.failed, null, 'nothing here should throw') ??
      differs(where, 'settled state', seen[i]!.signals, owed[i]!.signals, 'the writes that effects make did not settle where they should') ??
      differs(where, 'no stale effect', seen[i]!.last, owed[i]!.last, 'an effect was left looking at a value that is gone');
    if (bad) return bad;
  }
  return pass;
}

const withStep = (trace: ReadonlyArray<Observation>, at: number, change: (seen: Seen) => Seen): Observation[] =>
  trace.map((o, k) => (k === at ? { ...o, value: change(o.value as Seen) } : o));

oracleProperty<History, Owed[]>({
  id: 'graph.cascade',
  law: {
    statement:
      'When a write returns, every effect has run on what the signal it reads now holds, however many effects wrote signals in between: an effect that mirrors one signal into another, and one that writes back what it just read, included.',
    authority: 'The comment on enqueue and flush in src/core/graph.ts: the queue can grow while it is walked',
    limits:
      'Two signals. The order in which effects run and the values that one passes through are not judged. No effect cycles forever, so the cycle limit is not reached (test/graph.test.ts has it).',
  },
  histories: { arbitrary: historyArb, runs: 400, fixedSeeds: [1] },
  resolve,
  model,
  driver: drive,
  check,
  owns: ['src/core/graph.ts'],
  calibrations: [
    {
      name: 'an effect left on a stale value',
      law: 'no stale effect',
      corrupt: (trace) => {
        const at = trace.findIndex((o) => o.checkpoint === 'step' && Object.keys((o.value as Seen).last).length > 0);
        if (at < 0) return undefined;
        return withStep(trace, at, (seen) => ({
          ...seen,
          last: Object.fromEntries(Object.entries(seen.last).map(([slot, v]) => [slot, v + 1])),
        }));
      },
    },
    {
      name: 'a write that did not settle',
      law: 'settled state',
      corrupt: (trace) => {
        const at = trace.findIndex((o) => o.checkpoint === 'step');
        if (at < 0) return undefined;
        return withStep(trace, at, (seen) => ({ ...seen, signals: [seen.signals[0], seen.signals[1] + 1] }));
      },
    },
  ],
});
