const { errors, install } = require('./hook.cjs');
// Runs `build` (an async iterable of results) and fails each result while a file has a mistake.
module.exports = function wrap(context, build) {
  install(context.workspaceRoot, require('./transform.cjs'));
  return (async function* () {
    for await (const result of build()) {
      if (errors.size) {
        for (const message of errors.values()) context.logger.error(message);
        yield { ...result, success: false, error: [...errors.values()][0] };
      } else yield result;
    }
  })();
};
