const { createBuilder } = require('@angular-devkit/architect');
const wrap = require('./wrap.cjs');
module.exports = createBuilder((options, context) =>
  wrap(context, () => require('@angular/build').executeDevServerBuilder(options, context)),
);
