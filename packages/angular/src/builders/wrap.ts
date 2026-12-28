import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { BuilderContext, BuilderOutput } from '@angular-devkit/architect';
import { install, mistakes } from './hook';

type Build = typeof import('@angular/build');

/**
 * Runs `build`, which makes an async iterable of results, and fails each result while a file has
 * a mistake. `@angular/build` is the one of the app (not one found from this package, which may
 * sit elsewhere, in a monorepo), so that it and the hook use the same `typescript`.
 */
const load = (root: string) => createRequire(root + '/package.json')('@angular/build') as Build;

export function wrap<Angular = Build>(
  context: BuilderContext,
  build: (angular: Angular) => AsyncIterable<BuilderOutput> | Observable<BuilderOutput>,
  loadAngular: (root: string) => Angular = load as unknown as (root: string) => Angular,
): AsyncIterable<BuilderOutput> {
  install(context.workspaceRoot);
  return (async function* () {
    // Loaded after the hook is installed: it reads the environment when it loads.
    const angular = loadAngular(context.workspaceRoot);
    for await (const result of iterate(build(angular))) {
      // A file that was deleted is not read again, which is what would have forgotten its mistake.
      for (const file of mistakes.keys()) if (!existsSync(file)) mistakes.delete(file);
      if (mistakes.size > 0) {
        for (const message of mistakes.values()) context.logger.error(message);
        yield { ...result, success: false, error: [...mistakes.values()][0] ?? '' };
      } else yield result;
    }
  })();
}

/** The part of an RxJS `Observable` that is used here (the webpack builders return one). */
interface Observable<T> {
  subscribe(observer: { next(value: T): void; error(error: unknown): void; complete(): void }): { unsubscribe(): void };
}

/** The results of an async iterable, or of an observable, one at a time. */
async function* iterate<T>(source: AsyncIterable<T> | Observable<T>): AsyncGenerator<T> {
  if (Symbol.asyncIterator in source) {
    yield* source;
    return;
  }
  const queue: T[] = [];
  let done = false;
  let failure: { error: unknown } | undefined;
  let wake: (() => void) | undefined;
  const notify = () => wake?.();
  const subscription = source.subscribe({
    next: (value) => (queue.push(value), notify()),
    error: (error) => ((failure = { error }), notify()),
    complete: () => ((done = true), notify()),
  });
  try {
    for (;;) {
      if (queue.length > 0) yield queue.shift()!;
      else if (failure) throw failure.error;
      else if (done) return;
      else await new Promise<void>((resolve) => (wake = resolve));
    }
  } finally {
    subscription.unsubscribe();
  }
}
