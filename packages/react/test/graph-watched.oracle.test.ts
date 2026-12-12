// An oracle for WatchedSignal in src/core/graph.ts: a version that runs `start` while
// anything listens to it, and moves on by one when the last listener leaves, so that
// whoever reads next reads again.
//
// The model is a count of listeners. An effect listens to it directly or through a
// computed, which is how a component hears of a store that reads the browser.
import fc from 'fast-check';
import { oracleProperty, differs, pass, type Observation } from '@tanstack/oracles';
import { computed, effect, isTracking, WatchedSignal, type Cleanup } from '../src/core/graph';

const SLOTS = 3;

type Step =
  | { t: 'bump' }
  | { t: 'read' }
  | { t: 'watch'; slot: number; via: 'direct' | 'computed' }
  | { t: 'unwatch'; slot: number };

interface History {
  /** Whether `start` hands back a way to stop, which it need not. */
  stoppable: boolean;
  steps: Step[];
}

const stepArb: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ t: fc.constant('bump' as const) }),
  fc.record({ t: fc.constant('read' as const) }),
  fc.record({
    t: fc.constant('watch' as const),
    slot: fc.nat(SLOTS - 1),
    via: fc.constantFrom('direct' as const, 'computed' as const),
  }),
  fc.record({ t: fc.constant('unwatch' as const), slot: fc.nat(SLOTS - 1) }),
);
const historyArb: fc.Arbitrary<History> = fc.record({ stoppable: fc.boolean(), steps: fc.array(stepArb, { minLength: 1, maxLength: 16 }) });

/** Drops the steps that are not legal now. */
function resolve(h: History): History {
  const active = new Set<number>();
  return {
    stoppable: h.stoppable,
    steps: h.steps.filter((step) => {
      if (step.t === 'watch') return !active.has(step.slot) && active.add(step.slot);
      if (step.t === 'unwatch') return active.delete(step.slot);
      return true;
    }),
  };
}

interface Owed {
  value: number;
  starts: number;
  stops: number;
  /** What each live effect has run with, by slot. */
  logs: Record<number, number[]>;
}

function model(plan: History): Owed[] {
  const owed: Owed[] = [];
  let value = 0;
  let starts = 0;
  let stops = 0;
  const logs = new Map<number, number[]>();
  const live = new Set<number>();
  for (const step of plan.steps) {
    if (step.t === 'bump') {
      value++;
      for (const slot of live) logs.get(slot)!.push(value);
    }
    if (step.t === 'watch') {
      if (live.size === 0) starts++;
      live.add(step.slot);
      logs.set(step.slot, [value]);
    }
    if (step.t === 'unwatch') {
      live.delete(step.slot);
      if (live.size === 0) {
        if (plan.stoppable) stops++;
        value++;
      }
    }
    owed.push({ value, starts, stops, logs: Object.fromEntries([...logs].map(([slot, log]) => [slot, [...log]])) });
  }
  return owed;
}

interface Seen extends Owed {
  i: number;
  failed: string | null;
  read: number | null;
  /** What `isTracking` said inside `start`, each time it ran. */
  tracking: boolean[];
}

function drive(plan: History, observe: (checkpoint: string, value: unknown) => void): void {
  let starts = 0;
  let stops = 0;
  const tracking: boolean[] = [];
  const ws = new WatchedSignal(() => {
    starts++;
    tracking.push(isTracking());
    return plan.stoppable ? () => void stops++ : undefined;
  });
  const derived = computed(() => ws.get());
  const logs = new Map<number, number[]>();
  const stopped = new Map<number, Cleanup>();
  try {
    plan.steps.forEach((step, i) => {
      let read: number | null = null;
      let failed: string | null = null;
      try {
        if (step.t === 'bump') ws.bump();
        else if (step.t === 'read') read = ws.get();
        else if (step.t === 'watch') {
          const log: number[] = [];
          logs.set(step.slot, log);
          const source = step.via === 'direct' ? ws : derived;
          stopped.set(step.slot, effect(() => void log.push(source.get())));
        } else {
          stopped.get(step.slot)!();
          stopped.delete(step.slot);
        }
      } catch (error) {
        failed = error instanceof Error ? error.message : String(error);
      }
      observe('step', {
        i,
        failed,
        read,
        value: ws.peek(),
        starts,
        stops,
        tracking: [...tracking],
        logs: Object.fromEntries([...logs].map(([slot, log]) => [slot, [...log]])),
      });
    });
  } finally {
    for (const stop of stopped.values()) stop();
  }
}

function check(plan: History, trace: ReadonlyArray<Observation>, owed: Owed[]) {
  const seen = trace.filter((o) => o.checkpoint === 'step').map((o) => o.value as Seen);
  for (const [i, step] of plan.steps.entries()) {
    const now = seen[i]!;
    const want = owed[i]!;
    const where = `step ${i} (${step.t})`;
    const bad =
      differs(where, 'no failure', now.failed, null, 'nothing here should throw') ??
      differs(where, 'start and stop', [now.starts, now.stops], [want.starts, want.stops], 'start runs when the first listener arrives, and its stop when the last one leaves') ??
      differs(where, 'start untracked', now.tracking.every((t) => !t), true, 'start must run untracked') ??
      differs(where, 'version', now.value, want.value, 'the last listener leaving, and each bump, move the value on by one') ??
      differs(where, 'listeners hear', now.logs, want.logs, 'every listener runs once for each change') ??
      (step.t === 'read' ? differs(where, 'version', now.read, want.value) : undefined);
    if (bad) return bad;
  }
  return pass;
}

const stepsOf = (trace: ReadonlyArray<Observation>) => trace.filter((o) => o.checkpoint === 'step');

oracleProperty<History, Owed[]>({
  id: 'graph.watched',
  law: {
    statement:
      'A WatchedSignal runs its start once when its first listener arrives, directly or through a computed, and stops it once when the last one leaves, if start gave a way to stop. Each bump, and the last listener leaving, moves its value on by one, and every listener that is still there runs once for it. Start runs untracked.',
    authority: 'The comment on WatchedSignal in src/core/graph.ts',
    limits:
      'One computed over one WatchedSignal, no start that changes state or throws, and no second signal that start reads.',
  },
  histories: { arbitrary: historyArb, runs: 300, fixedSeeds: [1] },
  resolve,
  model,
  driver: drive,
  check,
  owns: ['src/core/graph.ts'],
  work: { ratio: 1.03 },
  calibrations: [
    {
      name: 'a start that ran twice',
      law: 'start and stop',
      corrupt: (trace) => {
        const at = trace.findIndex((o) => o.checkpoint === 'step' && (o.value as Seen).starts > 0);
        if (at < 0) return undefined;
        return trace.map((o, k) => (k < at || o.checkpoint !== 'step' ? o : { ...o, value: { ...(o.value as Seen), starts: (o.value as Seen).starts + 1 } }));
      },
    },
    {
      name: 'a stop that did not move the value on',
      law: 'version',
      corrupt: (trace) => {
        const at = stepsOf(trace).findIndex((o) => (o.value as Seen).stops > 0);
        if (at < 0) return undefined;
        return trace.map((o) => (o.checkpoint !== 'step' || (o.value as Seen).i < at ? o : { ...o, value: { ...(o.value as Seen), value: (o.value as Seen).value - 1 } }));
      },
    },
    {
      name: 'a listener that did not hear a bump',
      law: 'listeners hear',
      corrupt: (trace) => {
        const at = trace.findIndex((o) => o.checkpoint === 'step' && Object.values((o.value as Seen).logs).some((log) => log.length > 1));
        if (at < 0) return undefined;
        return trace.map((o, k) =>
          k < at || o.checkpoint !== 'step'
            ? o
            : { ...o, value: { ...(o.value as Seen), logs: Object.fromEntries(Object.entries((o.value as Seen).logs).map(([slot, log]) => [slot, log.length > 1 ? log.slice(0, -1) : log])) } },
        );
      },
    },
    {
      name: 'a start that ran tracked',
      law: 'start untracked',
      corrupt: (trace) => {
        const at = trace.findIndex((o) => o.checkpoint === 'step' && (o.value as Seen).tracking.length > 0);
        if (at < 0) return undefined;
        return trace.map((o, k) => (k < at || o.checkpoint !== 'step' ? o : { ...o, value: { ...(o.value as Seen), tracking: [true] } }));
      },
    },
  ],
});
