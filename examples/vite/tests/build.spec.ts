// What must hold for the output of `vite build`.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AnyMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { expect, open, test } from './page';

const SOURCE = 'components/LineCheck.tsx';
const MARKER = 'RR_LINE_CHECK';

/** The line of the source file that throws. */
const throwingLine =
  readFileSync(fileURLToPath(new URL('../' + SOURCE, import.meta.url)), 'utf8')
    .split('\n')
    .findIndex((line) => line.includes(`${MARKER} with`)) + 1;

/** Where a position in a built file came from. Lines count from 1, columns from 0. */
function original(map: string, line: number, column: number) {
  const found = originalPositionFor(new AnyMap(map), { line, column });
  return { source: found.source?.endsWith(SOURCE) ? SOURCE : found.source, line: found.line };
}

const mapName = (code: string) => /\/\/# sourceMappingURL=(\S+)\s*$/.exec(code)?.[1];

test('React Compiler ran on the rewritten code', async ({ page }) => {
  const scripts: Promise<string>[] = [];
  page.on('response', (response) => {
    if (response.url().endsWith('.js')) scripts.push(response.text());
  });
  await open(page);
  // The memo cache that the compiler adds, in the component that renders this text.
  const compiled = /\(0,\w+\.c\)\(\d+\)(?:(?!function)[^]){0,300}Items in cart: /;
  expect((await Promise.all(scripts)).some((code) => compiled.test(code))).toBe(true);
});

test('an error in the browser points to the original line', async ({ page, errors }) => {
  await open(page);
  const thrown = page.waitForEvent('pageerror');
  await page.getByRole('button', { name: 'Throw' }).click();
  const error = await thrown;
  expect(error.message).toContain(MARKER);
  errors.length = 0;

  const [, url, line, column] = /(https?:\/\/[^\s)]+):(\d+):(\d+)/.exec(error.stack!)!;
  const code = await (await page.request.get(url!)).text();
  const map = await (await page.request.get(new URL(mapName(code)!, url).href)).text();
  expect(original(map, Number(line), Number(column) - 1)).toEqual({
    source: SOURCE,
    line: throwingLine,
  });
});
