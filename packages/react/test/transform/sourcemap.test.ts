import { TraceMap, originalPositionFor, type SourceMapInput } from '@jridgewell/trace-mapping';
import { expect, test } from 'vitest';
import { transform } from '../../src/transform';

const code = `import { $derived, $state } from '@re-runes/react';

export function Counter({ step }) {
  let count = $state(0);
  const double = $derived(count * 2);
  return (
    <button onClick={() => (count += step)}>
      {count} {double}
    </button>
  );
}
`;

const out = transform(code, 'Counter.tsx')!;
const map = new TraceMap(out.map as SourceMapInput);

/** The line and column of the nth `text`, 1-based line. */
function find(where: string, text: string, nth = 0) {
  let index = -1;
  for (let i = 0; i <= nth; i++) index = where.indexOf(text, index + 1);
  expect(index, `${text} #${nth}`).toBeGreaterThanOrEqual(0);
  const lines = where.slice(0, index).split('\n');
  return { line: lines.length, column: lines.at(-1)!.length };
}

test.each([
  // [generated text, which one, original text, which one]
  ['Counter$({', 0, 'Counter({', 0],
  ['useStateRune($$scope', 0, '$state(0)', 0],
  ['count.get() * 2', 0, 'count * 2', 0],
  ['count.set(', 0, 'count += step', 0],
  ['count.get()}', 0, 'count} {double', 0],
  ['double.get()', 0, 'double}', 0],
])('%s points back to its source', (generated, nth, original, which) => {
  const found = originalPositionFor(map, find(out.code, generated, nth));
  expect({ line: found.line, column: found.column }).toEqual(find(code, original, which));
  expect(found.source).toBe('Counter.tsx');
});

test('the map holds the original code', () => {
  expect(map.sourcesContent).toEqual([code]);
});
