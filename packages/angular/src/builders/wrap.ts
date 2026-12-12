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

export function wrap(
  context: BuilderContext,
  build: (angular: Build) => AsyncIterable<BuilderOutput>,
  loadAngular: (root: string) => Build = load,
): AsyncIterable<BuilderOutput> {
  install(context.workspaceRoot);
  return (async function* () {
    // Loaded after the hook is installed: it reads the environment when it loads.
    const angular = loadAngular(context.workspaceRoot);
    for await (const result of build(angular)) {
      if (mistakes.size > 0) {
        for (const message of mistakes.values()) context.logger.error(message);
        yield { ...result, success: false, error: [...mistakes.values()][0] ?? '' };
      } else yield result;
    }
  })();
}
