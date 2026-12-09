// An oracle for the effect that never stops in src/core/graph.ts: one that keeps
// changing a signal that it also reads.
//
// The model owes that the cycle is cut and reported, that the effect which made it is
// gone, and that nothing else is left looking at a value that is gone. How far the
// signal has run by then is not owed, only that it moved on.
import fc from 'fast-check';
import { oracleProperty, differs, pass, type Observation } from '@tanstack/oracles';
import { computed, effect, signal, type Cleanup } from '../src/core/graph';

const SLOTS = 4;
/** The signal that arms the latent effect, and the one that effects write. */
const S = 0;
const Q = 1;

/**
 * `reader` reads Q. `spin` adds one to Q each time it runs, and reads it to do so.
 * `latent` does the same, but only while S is 1, and reads nothing else until then.
 * `assigned` does it to a computed of its own, which it sets, and leaves Q alone.
 */
type Flavor = 'reader' | 'spin' | 'latent' | 'assigned';

type Step =
  | { t: 'set'; s: number; v: number }
  | { t: 'watch'; slot: number; flavor: Flavor }
  | { t: 'unwatch'; slot: number };

interface History {
  steps: Step[];
}

const value = fc.integer({ min: 0, max: 2 });
const stepArb: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ t: fc.constant('set' as const), s: fc.nat(1), v: value }),
  fc.record({
    t: fc.constant('watch' as const),
    slot: fc.nat(SLOTS - 1),
    flavor: fc.constantFrom('reader', 'spin', 'latent', 'assigned') as fc.Arbitrary<Flavor>,
  }),
  fc.record({ t: fc.constant('unwatch' as const), slot: fc.nat(SLOTS - 1) }),
);
const historyArb: fc.Arbitrary<History> = fc.record({ steps: fc.array(stepArb, { minLength: 1, maxLength: 12 }) });

function resolve(h: History): History {
  const active = new Set<number>();
  return {
    steps: h.steps.filter((step) => {
      if (step.t === 'watch') return !active.has(step.slot) && active.add(step.slot);
      if (step.t === 'unwatch') return active.delete(step.slot);
      return true;
    }),
  };
}

/** What a step owes: whether it makes a cycle, what S is, and what Q becomes. */
interface Owed {
  cycle: boolean;
  s: number;
  q: { set: number } | { keep: true } | { grew: true };
}

function model(plan: History): Owed[] {
  const owed: Owed[] = [];
  let s = 0;
  const live = new Map<number, Flavor>();
  for (const step of plan.steps) {
    let cycle = false;
    /** Whether the cycle moves Q: not one through a computed of its own. */
    let spunQ = true;
    let q: Owed['q'] = { keep: true };
    if (step.t === 'set' && step.s === Q) q = { set: step.v };
    if (step.t === 'set' && step.s === S && step.v !== s) {
      s = step.v;
      // Every latent effect that is waiting runs, and every one that runs now spins.
      if (s === 1) {
        for (const [slot, flavor] of live) {
          if (flavor !== 'latent') continue;
          live.delete(slot);
          cycle = true;
        }
      }
    }
    if (step.t === 'watch') {
      if (step.flavor === 'assigned') {
        cycle = true;
        spunQ = false;
      } else if (step.flavor === 'spin' || (step.flavor === 'latent' && s === 1)) cycle = true;
      else live.set(step.slot, step.flavor);
    }
    if (step.t === 'unwatch') live.delete(step.slot);
    if (cycle && spunQ) q = { grew: true };
    owed.push({ cycle, s, q });
  }
  return owed;
}

interface Seen {
  i: number;
  threw: string | null;
  signals: [number, number];
  last: Record<string, number>;
}

function drive(plan: History, observe: (checkpoint: string, value: unknown) => void): void {
  const signals = [signal(0), signal(0)];
  const last = new Map<number, number>();
  const stops = new Map<number, Cleanup>();
  const started = (slot: number, flavor: Flavor) => {
    const own = computed(() => 0);
    return effect(() => {
      if (flavor === 'reader') last.set(slot, signals[Q]!.get());
      if (flavor === 'spin') signals[Q]!.set(signals[Q]!.get() + 1);
      if (flavor === 'latent' && signals[S]!.get() === 1) signals[Q]!.set(signals[Q]!.get() + 1);
      if (flavor === 'assigned') own.set(own.get() + 1);
    });
  };
  try {
    plan.steps.forEach((step, i) => {
      let threw: string | null = null;
      try {
        if (step.t === 'set') signals[step.s]!.set(step.v);
        else if (step.t === 'watch') {
          stops.delete(step.slot);
          stops.set(step.slot, started(step.slot, step.flavor));
        } else {
          stops.get(step.slot)?.();
          stops.delete(step.slot);
          last.delete(step.slot);
        }
      } catch (error) {
        threw = error instanceof Error ? error.message : String(error);
      }
      observe('step', {
        i,
        threw,
        signals: [signals[S]!.peek(), signals[Q]!.peek()],
        last: Object.fromEntries([...last].filter(([slot]) => step.t !== 'unwatch' || slot !== step.slot)),
      });
    });
  } finally {
    for (const stop of stops.values()) stop();
  }
}

function check(plan: History, trace: ReadonlyArray<Observation>, owed: Owed[]) {
  const seen = trace.filter((o) => o.checkpoint === 'step').map((o) => o.value as Seen);
  let q = 0;
  for (const [i, step] of plan.steps.entries()) {
    const now = seen[i]!;
    const want = owed[i]!;
    const where = `step ${i} (${step.t})`;
    const thrown = now.threw === null ? 'nothing' : now.threw.includes('effect cycle detected') ? 'a cycle' : `another error: ${now.threw}`;
    const bad =
      differs(where, 'a cycle is cut', thrown, want.cycle ? 'a cycle' : 'nothing', 'a cycle should be reported by the write that made it, and nothing else should throw') ??
      differs(where, 'settled state', now.signals[0], want.s) ??
      ('set' in want.q
        ? differs(where, 'settled state', now.signals[1], want.q.set, 'a write to Q should leave Q as written, so no effect is still spinning')
        : 'keep' in want.q
          ? differs(where, 'settled state', now.signals[1], q, 'Q moved though nothing should have written it')
          : differs(where, 'a cycle is cut', now.signals[1] > q, true, 'the effect that spun should have moved Q on before it was cut'));
    if (bad) return bad;
    q = now.signals[1];
    // Whoever reads Q is looking at what it holds now.
    const stale = differs(where, 'no stale effect', Object.fromEntries(Object.keys(now.last).map((slot) => [slot, q])), now.last, 'a reader of Q was left on a value that is gone');
    if (stale) return stale;
  }
  return pass;
}

const withStep = (trace: ReadonlyArray<Observation>, at: number, change: (seen: Seen) => Seen): Observation[] =>
  trace.map((o, k) => (k === at ? { ...o, value: change(o.value as Seen) } : o));

oracleProperty<History, Owed[]>({
  id: 'graph.cycle',
  law: {
    statement:
      'An effect that keeps changing a signal it also reads is stopped: the write or creation that started it throws an effect-cycle error, the effect is disposed, and Q has moved on. An effect that only reads Q is not cut with it. An effect that has not started to spin runs on as before, and when a write returns, every reader of Q holds what Q holds.',
    authority: 'The effect-cycle error in flush, src/core/graph.ts; test/graph.test.ts: reports a cycle',
    limits:
      'How many runs it takes to cut a cycle (CYCLE_LIMIT) and how far Q has run by then are not judged. Two signals, and an effect that spins stops spinning only by being cut.',
  },
  histories: { arbitrary: historyArb, runs: 300, fixedSeeds: [1] },
  resolve,
  model,
  driver: drive,
  check,
  owns: ['src/core/graph.ts'],
  calibrations: [
    {
      name: 'a cycle that nobody was told of',
      law: 'a cycle is cut',
      corrupt: (trace) => {
        const at = trace.findIndex((o) => o.checkpoint === 'step' && (o.value as Seen).threw !== null);
        if (at < 0) return undefined;
        return withStep(trace, at, (seen) => ({ ...seen, threw: null }));
      },
    },
    {
      name: 'a spinning effect that kept running',
      law: 'settled state',
      corrupt: (trace) => {
        const at = trace.findIndex((o) => o.checkpoint === 'step' && (o.value as Seen).threw !== null);
        if (at < 0 || at === trace.length - 1) return undefined;
        // The step after the cut writes Q, and the spinner, still alive, adds one.
        return withStep(trace, at + 1, (seen) => ({ ...seen, signals: [seen.signals[0], seen.signals[1] + 1] }));
      },
    },
    {
      name: 'a reader left on a stale value',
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
  ],
});
