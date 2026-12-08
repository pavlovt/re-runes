// What must work while the source files change under `vite`.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, open, test } from './page';

/** Changes a source file of the app for as long as `run` takes. */
async function whileEdited(name: string, from: string, to: string, run: () => Promise<void>) {
  const file = fileURLToPath(new URL('../' + name, import.meta.url));
  const original = readFileSync(file, 'utf8');
  expect(original).toContain(from);
  writeFileSync(file, original.replace(from, to));
  try {
    await run();
  } finally {
    writeFileSync(file, original);
  }
}

test('Fast Refresh keeps state', async ({ page }) => {
  await open(page);
  for (let count = 0; count < 3; count++) {
    await page.getByText(`Clicked ${count} times`).click();
  }
  await whileEdited('components/Counter.tsx', 'Clicked ', 'Pressed ', async () => {
    await expect(page.getByText('Pressed 3 times')).toBeVisible();
  });
  // Or the dev server may still serve the edited file to the tests that follow.
  await expect(page.getByText('Clicked 3 times')).toBeVisible();
});

test('Fast Refresh keeps state, and an edited effect is what runs next', async ({ page }) => {
  await page.goto('/effects');
  await expect(page).toHaveTitle('count 0');
  await page.getByRole('button', { name: 'count 0' }).click();
  await expect(page).toHaveTitle('count 1');
  // The button's text changes too, to tell when the edits have arrived. As in
  // plain React here, an edit by itself does not run the effect again.
  const file = 'components/Effects.tsx';
  await whileEdited(file, '`count ${count}`', '`total ${count}`', () =>
    whileEdited(file, '>count {count}<', '>tally {count}<', async () => {
      await page.getByRole('button', { name: 'tally 1' }).click();
      await expect(page).toHaveTitle('total 2');
    }),
  );
});

const additions = [
  {
    to: 'a component',
    file: 'components/Counter.tsx',
    state: 'let count = $state(0);',
    button: (n: number) => `Clicked ${n} times`,
  },
  {
    to: 'a custom hook',
    file: 'components/use-steps.ts',
    state: 'let steps = $state(0);',
    button: (n: number) => `Walked ${n} steps`,
  },
];

for (const { to, file, state, button } of additions) {
  test(`Fast Refresh starts over when state is added to ${to}, or removed`, async ({
    page,
  }) => {
    // Vite's React plugin adds nothing for Fast Refresh to a .ts file, so a hook
    // added to any custom hook there, with or without runes, breaks the same way.
    test.fail(file.endsWith('.ts'));
    await open(page);
    await page.getByText(button(0)).click();
    await whileEdited(file, state, `let name = $state('a'); ${state}`, async () => {
      await page.getByText(button(0)).click({ timeout: 10_000 });
      await expect(page.getByText(button(1))).toBeVisible();
    });
    // The file is back as it was, with one `$state` fewer.
    await page.getByText(button(0)).click();
    await expect(page.getByText(button(1))).toBeVisible();
  });
}

test('a barrel that starts passing on shared state rebuilds its importers', async ({ page }) => {
  await open(page);
  const label = page.getByTestId('label');
  await expect(label).toHaveText('plain');

  await whileEdited(
    'stores/label.ts',
    "export const label = { text: 'plain' };",
    "export { label } from './label.rune';",
    async () => {
      await expect(label).toHaveText('shared');
      // Updates only if the component was rewritten again.
      await label.click();
      await expect(label).toHaveText('shared!');
    },
  );
});
