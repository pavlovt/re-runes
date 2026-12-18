import { createBuilder } from '@angular-devkit/architect';
import { createRequire } from 'node:module';
import { installWebpack } from './hook';
import { wrap } from './wrap';

// A webpack builder of `@angular-devkit/build-angular`, which Angular has deprecated.
interface Webpack {
  executeDevServerBuilder(options: unknown, context: unknown): never;
}

function load(root: string): Webpack {
  installWebpack(root);
  return createRequire(root + '/package.json')('@angular-devkit/build-angular/src/builders/dev-server') as Webpack;
}

export default createBuilder((options: Record<string, unknown>, context) =>
  wrap(context, (angular) => angular.executeDevServerBuilder(options, context), load),
);
