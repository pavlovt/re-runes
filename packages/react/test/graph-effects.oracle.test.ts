// An oracle for the life of one effect in src/core/graph.ts: its cleanup, its abort
// signal, what it reads untracked, a failure in it, and a scheduler that holds it back.
//
// The model keeps two signals and, for each effect, the value it last ran with. It
// owes the exact events that each effect records, in order: a run, and a cleanup that
// comes before the next run.
import fc from 'fast-check';
import { oracleProperty, differs, pass, type Observation } from '@tanstack/oracles';
import {
  batch,
  currentObserver,
  effect,
  getAbortSignal,
  isTracking,
  signal,
  untrack,
  type Cleanup,
} from '../src/core/graph';

const SLOTS = 3;
/** The signal an effect reads, and the one that it reads without tracking. */
const S = 0;
const P = 1;

type Flavor = 'plain' | 'cleanup' | 'abort' | 'untrack' | 'throws' | 'scheduled' | 'quits' | 'badcleanup';

type Step =
  | { t: 'set'; s: number; v: number }
  | { t: 'batch'; sets: Array<[number, number]> }
  | { t: 'watch'; slot: number; flavor: Flavor }
  | { t: 'unwatch'; slot: number }
  | { t: 'flush' };

interface History {
  init: [number, number];
  steps: Step[];
}

const value = fc.integer({ min: 0, max: 3 });
const stepArb: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ t: fc.constant('set' as const), s: fc.nat(1), v: value }),
  fc.record({
    t: fc.constant('batch' as const),
    sets: fc.array(fc.tuple(fc.nat(1), value), { minLength: 1, maxLength: 3 }),
  }),
  fc.record({
    t: fc.constant('watch' as const),
    slot: fc.nat(SLOTS - 1),
    flavor: fc.constantFrom('plain', 'cleanup', 'abort', 'untrack', 'throws', 'scheduled', 'quits', 'badcleanup') as fc.Arbitrary<Flavor>,
  }),
  fc.record({ t: fc.constant('unwatch' as const), slot: fc.nat(SLOTS - 1) }),
  fc.record({ t: fc.constant('flush' as const) }),
);
const historyArb: fc.Arbitrary<History> = fc.record({
  init: fc.tuple(value, value),
  steps: fc.array(stepArb, { minLength: 1, maxLength: 14 }),
});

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
    if (step.t === 'batch') {
      const last = new Map(step.sets);
      steps.push({ t: 'batch', sets: [...last] });
    } else steps.push(step);
  }
  return { init: h.init, steps };
}

interface Slot {
  flavor: Flavor;
  /** The values it last ran with: what it read tracked, and what untracked. */
  ran: { s: number; p: number };
  /** The run that its signal belongs to, for an effect that holds an abort signal. */
  runs: number;
}

interface Owed {
  /** The events each slot records during this step, in order, for the slots it already had. */
  events: Array<Record<number, string[]>>;
  /** The abort flags of every signal that a slot's runs held, once the step is done. */
  aborted: Array<Record<number, boolean[]>>;
  /** The message that the write should throw, if an effect threw in it. */
  threw: Array<string | null>;
  /** Slots whose scheduled re-run may add one more run, and what it would say. */
  mayRepeat: Array<Map<number, string>>;
}

const run = (s: number, p: number, flavor: Flavor) => `run:${s}${flavor === 'untrack' ? `/${p}` : ''}`;

function model(plan: History): Owed {
  const signals = [...plan.init];
  const slots = new Map<number, Slot>();
  const owed: Owed = { events: [], aborted: [], threw: [], mayRepeat: [] };
  const aborts = new Map<number, boolean[]>();
  for (const step of plan.steps) {
    const events: Record<number, string[]> = {};
    const mayRepeat = new Map<number, string>();
    let threw: string | null = null;
    const before = [...signals];
    const emit = (slot: number, ...e: string[]) => (events[slot] ??= []).push(...e);
    const closes = (slot: number, w: Slot) => {
      if (w.flavor === 'cleanup' || w.flavor === 'badcleanup') emit(slot, `clean:${w.ran.s}`);
      if (w.flavor === 'abort') {
        aborts.get(slot)![w.runs - 1] = true;
        emit(slot, `clean:${w.ran.s}:true`);
      }
    };
    if (step.t === 'set') signals[step.s] = step.v;
    if (step.t === 'batch') for (const [s, v] of step.sets) signals[s] = v;
    if (step.t === 'watch') {
      aborts.set(step.slot, step.flavor === 'abort' ? [false] : []);
      emit(step.slot, run(signals[S]!, signals[P]!, step.flavor));
      // An effect that fails on its first run is not kept, and its creation throws.
      if (step.flavor === 'throws' && signals[S] === 3) threw = 'boom';
      else slots.set(step.slot, { flavor: step.flavor, ran: { s: signals[S]!, p: signals[P]! }, runs: 1 });
    }
    if (step.t === 'unwatch') {
      // An effect that stopped itself, or failed, is gone already.
      const w = slots.get(step.slot);
      if (w) {
        closes(step.slot, w);
        if (w.flavor === 'badcleanup') threw = 'boom';
      }
      slots.delete(step.slot);
    }
    for (const [slot, w] of slots) {
      if (step.t === 'watch' && step.slot === slot) continue;
      if (w.flavor === 'scheduled') {
        // Held back until the scheduler lets it run; then once, if what it read changed.
        if (step.t !== 'flush') continue;
        if (signals[S] !== w.ran.s) emit(slot, run(signals[S]!, signals[P]!, w.flavor));
        else mayRepeat.set(slot, run(signals[S]!, signals[P]!, w.flavor));
        w.ran = { s: signals[S]!, p: signals[P]! };
        continue;
      }
      if (signals[S] === before[S]) continue;
      closes(slot, w);
      if (w.flavor === 'badcleanup') {
        // Its cleanup threw: the effect is disposed, does not run again, and the write throws.
        threw = 'boom';
        slots.delete(slot);
        continue;
      }
      w.ran = { s: signals[S]!, p: signals[P]! };
      w.runs++;
      if (w.flavor === 'abort') aborts.get(slot)!.push(false);
      emit(slot, run(signals[S]!, signals[P]!, w.flavor));
      if (w.flavor === 'throws' && signals[S] === 3) threw = 'boom';
      if (w.flavor === 'quits' && signals[S] === 2) slots.delete(slot);
    }
    owed.events.push(events);
    owed.aborted.push(Object.fromEntries([...aborts].map(([slot, flags]) => [slot, [...flags]])));
    owed.threw.push(threw);
    owed.mayRepeat.push(mayRepeat);
  }
  return owed;
}

interface Seen {
  i: number;
  threw: string | null;
  events: Record<string, string[]>;
  aborted: Record<string, boolean[]>;
  reused: Record<string, boolean[]>;
  context: Record<string, boolean[]>;
}

function drive(plan: History, observe: (checkpoint: string, value: unknown) => void): void {
  const signals = plan.init.map((v) => signal(v));
  const events = new Map<number, string[]>();
  const held = new Map<number, AbortSignal[]>();
  /** For each run that asked twice, whether it was handed the same signal both times. */
  const reused = new Map<number, boolean[]>();
  const context = new Map<number, boolean[]>();
  const stops = new Map<number, Cleanup>();
  const pending = new Map<number, Array<() => void>>();
  const started = (slot: number, flavor: Flavor) => {
    const log: string[] = [];
    events.set(slot, log);
    held.set(slot, []);
    reused.set(slot, []);
    let first = true;
    /** Its own dispose function, which exists once the effect has been created. */
    let stopSelf: Cleanup | undefined;
    const body = () => {
      const s = signals[S]!.get();
      const p = flavor === 'untrack' ? untrack(() => signals[P]!.get()) : 0;
      log.push(run(s, p, flavor));
      if (first) context.set(slot, [isTracking(), untrack(isTracking), currentObserver() !== null]);
      const again = !first;
      first = false;
      if (flavor === 'throws' && s === 3) throw new Error('boom');
      if (flavor === 'quits' && again && s === 2) stopSelf?.();
      if (flavor === 'cleanup') return () => void log.push(`clean:${s}`);
      if (flavor === 'badcleanup') {
        return () => {
          log.push(`clean:${s}`);
          throw new Error('boom');
        };
      }
      if (flavor === 'abort') {
        const signal = getAbortSignal();
        reused.get(slot)!.push(getAbortSignal() === signal);
        held.get(slot)!.push(signal);
        return () => void log.push(`clean:${s}:${signal.aborted}`);
      }
      return undefined;
    };
    stopSelf = flavor === 'scheduled'
      ? effect(body, (rerun) => void (pending.get(slot) ?? pending.set(slot, []).get(slot)!).push(rerun))
      : effect(body);
    return stopSelf;
  };
  /** Runs a write and says what it threw. */
  const writing = (write: () => void): string | null => {
    try {
      write();
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };
  try {
    plan.steps.forEach((step, i) => {
      const mark = new Map([...events].map(([slot, log]) => [slot, log.length]));
      let threw: string | null = null;
      if (step.t === 'set') threw = writing(() => signals[step.s]!.set(step.v));
      else if (step.t === 'batch') threw = writing(() => batch(() => step.sets.forEach(([s, v]) => signals[s]!.set(v))));
      else if (step.t === 'watch') {
        pending.delete(step.slot);
        // An effect that throws on its first run is not created, and there is nothing to stop.
        stops.delete(step.slot);
        threw = writing(() => void stops.set(step.slot, started(step.slot, step.flavor)));
      } else if (step.t === 'unwatch') {
        const stop = stops.get(step.slot);
        stops.delete(step.slot);
        threw = writing(() => stop?.());
      } else {
        for (const [, queue] of pending) for (const rerun of queue.splice(0)) rerun();
      }
      observe('step', {
        i,
        threw,
        events: Object.fromEntries([...events].map(([slot, log]) => [slot, log.slice(step.t === 'watch' && step.slot === slot ? 0 : (mark.get(slot) ?? 0))])),
        aborted: Object.fromEntries([...held].map(([slot, list]) => [slot, list.map((s) => s.aborted)])),
        reused: Object.fromEntries([...reused]),
        context: Object.fromEntries([...context]),
      });
    });
  } finally {
    for (const stop of stops.values()) writing(stop);
  }
  let outside: string | null = null;
  try {
    getAbortSignal();
  } catch (error) {
    outside = error instanceof Error ? error.message : String(error);
  }
  observe('outside', { tracking: isTracking(), observer: currentObserver() !== null, abort: outside });
}

function check(plan: History, trace: ReadonlyArray<Observation>, owed: Owed) {
  const seen = trace.filter((o) => o.checkpoint === 'step').map((o) => o.value as Seen);
  for (const [i, step] of plan.steps.entries()) {
    const now = seen[i]!;
    const where = `step ${i} (${step.t})`;
    for (const slot of Object.keys(now.events)) {
      const want = owed.events[i]![Number(slot)] ?? [];
      const got = now.events[slot]!;
      // A scheduled effect that was let go with nothing new to show may run once more, with the same value.
      const again = owed.mayRepeat[i]!.get(Number(slot));
      const bad = differs(where, 'effect events', got, again !== undefined && got.length === 1 ? [again] : want, `effect ${slot} did not run, clean up or stay quiet when it should`);
      if (bad) return bad;
    }
    const bad =
      differs(where, 'abort signals', now.aborted, owed.aborted[i]!, 'an abort signal was aborted too early or too late') ??
      differs(where, 'abort signals', Object.values(now.reused).flat().every(Boolean), true, 'asking twice in one run should give the same signal') ??
      differs(where, 'a failing effect', now.threw, owed.threw[i], 'the write that re-ran a failing effect should throw its error') ??
      (step.t === 'watch' ? differs(where, 'tracking context', now.context[step.slot], [true, false, true], 'an effect should run tracked, and untrack should hide that') : undefined);
    if (bad) return bad;
  }
  const outside = trace.find((o) => o.checkpoint === 'outside')?.value as { tracking: boolean; observer: boolean; abort: string | null };
  return (
    differs('outside', 'tracking context', [outside.tracking, outside.observer], [false, false]) ??
    differs('outside', 'abort signals', outside.abort?.includes('getAbortSignal()'), true, 'getAbortSignal outside a running effect should throw') ??
    pass
  );
}

/** The first step at which a slot recorded `event`, and the slot. */
function firstEvent(trace: ReadonlyArray<Observation>, event: (e: string) => boolean) {
  for (const [at, o] of trace.entries()) {
    if (o.checkpoint !== 'step') continue;
    const seen = o.value as Seen;
    for (const [slot, list] of Object.entries(seen.events)) {
      const k = list.findIndex(event);
      if (k >= 0) return { at, slot, k };
    }
  }
  return undefined;
}

function withStep(trace: ReadonlyArray<Observation>, at: number, change: (seen: Seen) => Seen): Observation[] {
  return trace.map((o, k) => (k === at ? { ...o, value: change(o.value as Seen) } : o));
}

oracleProperty<History, Owed>({
  id: 'graph.effects',
  law: {
    statement:
      'Each effect runs once when it is created and again after each write that changes the signal it reads; what it reads through untrack never re-runs it. Its cleanup runs before its next run and once when it is disposed, and its abort signal is aborted by then too, and by no other time. A disposed effect never runs. An effect that throws in a re-run makes the write that caused it throw, and the others still run. A scheduled effect runs only when its scheduler lets it, and once, if its signal changed.',
    authority: 'DESIGN.md, effects; the comments on getAbortSignal, effect and Scheduler in src/core/graph.ts',
    limits:
      'One signal read tracked and one untracked, and no computeds. The events of one effect are ordered; the order between two effects is not judged. No effect writes a signal, so no cycle is built. A cleanup does not throw. A scheduled effect that has nothing new may or may not run once more with the same value.',
  },
  histories: { arbitrary: historyArb, runs: 400, fixedSeeds: [1] },
  resolve,
  model,
  driver: drive,
  check,
  owns: ['src/core/graph.ts'],
  calibrations: [
    {
      name: 'a cleanup that came after the next run',
      law: 'effect events',
      corrupt: (trace) => {
        for (const [at, o] of trace.entries()) {
          if (o.checkpoint !== 'step') continue;
          const seen = o.value as Seen;
          for (const [slot, list] of Object.entries(seen.events)) {
            const k = list.findIndex((e, j) => e.startsWith('clean:') && list[j + 1]?.startsWith('run:'));
            if (k < 0) continue;
            const swapped = [...list];
            [swapped[k], swapped[k + 1]] = [swapped[k + 1]!, swapped[k]!];
            return withStep(trace, at, (was) => ({ ...was, events: { ...was.events, [slot]: swapped } }));
          }
        }
        return undefined;
      },
    },
    {
      name: 'a signal that was aborted after its cleanup',
      law: 'effect events',
      corrupt: (trace) => {
        const found = firstEvent(trace, (e) => e.endsWith(':true'));
        if (!found) return undefined;
        return withStep(trace, found.at, (seen) => ({
          ...seen,
          events: { ...seen.events, [found.slot]: seen.events[found.slot]!.map((e) => e.replace(/:true$/, ':false')) },
        }));
      },
    },
    {
      name: 'a signal that was not aborted',
      law: 'abort signals',
      corrupt: (trace) => {
        const at = trace.findIndex((o) => o.checkpoint === 'step' && Object.values((o.value as Seen).aborted).some((flags) => flags.includes(true)));
        if (at < 0) return undefined;
        return withStep(trace, at, (seen) => ({
          ...seen,
          aborted: Object.fromEntries(Object.entries(seen.aborted).map(([slot, flags]) => [slot, flags.map(() => false)])),
        }));
      },
    },
    {
      name: 'a write that swallowed the effect failure',
      law: 'a failing effect',
      corrupt: (trace) => {
        const at = trace.findIndex((o) => o.checkpoint === 'step' && (o.value as Seen).threw !== null);
        if (at < 0) return undefined;
        return withStep(trace, at, (seen) => ({ ...seen, threw: null }));
      },
    },
    {
      name: 'an untracked read that re-ran the effect',
      law: 'effect events',
      corrupt: (trace) => {
        const found = firstEvent(trace, (e) => e.startsWith('run:') && e.includes('/'));
        if (!found) return undefined;
        return withStep(trace, found.at, (seen) => ({
          ...seen,
          events: { ...seen.events, [found.slot]: [...seen.events[found.slot]!, seen.events[found.slot]!.at(-1)!] },
        }));
      },
    },
  ],
});
