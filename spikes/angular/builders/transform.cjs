const { transform } = require('./runes-transform.cjs');
module.exports = (text, file) => transform(text, file)?.code ?? null;
