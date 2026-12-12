import { createBuilder } from '@angular-devkit/architect';
import { wrap } from './wrap';

export default createBuilder((options: Record<string, unknown>, context) =>
  wrap(context, (angular) => angular.executeDevServerBuilder(options as never, context)),
);
