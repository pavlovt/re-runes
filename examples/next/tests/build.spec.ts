// What must hold for the output of `next build`.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { AnyMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { expect, open, test } from './page';

const SOURCE = 'components/LineCheck.tsx';
const MARKER = 'RR_LINE_CHECK';

/** The line of the source file that throws. */
const throwingLine =
  readFileSync(path.join(__dirname, '..', SOURCE), 'utf8')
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

// Turbopack in Next.js 16.5.1 shows the rewritten code here, not the file: it
// drops a loader's source map (https://github.com/vercel/next.js/pull/101159).
// The line is still right, because the loader keeps each line where it was.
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

test('an error on the server points to the original line', ({}, testInfo) => {
  const server = path.join(__dirname, '..', `.next-${testInfo.project.name}`, 'server');
  const found = readdirSync(server, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.js'))
    .map((name) => path.join(server, name))
    .filter((file) => readFileSync(file, 'utf8').includes(`${MARKER} with`));
  expect(found.length).toBeGreaterThan(0);

  for (const file of found) {
    const code = readFileSync(file, 'utf8');
    const before = code.slice(0, code.indexOf(`${MARKER} with`)).split('\n');
    const map = readFileSync(path.join(path.dirname(file), mapName(code)!), 'utf8');
    expect(original(map, before.length, before.at(-1)!.length)).toEqual({
      source: SOURCE,
      line: throwingLine,
    });
  }
});
