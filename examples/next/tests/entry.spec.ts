// State tied to a history entry: Back and a reload restore it, a new visit starts empty.
import { expect, test } from './page';

test('a note belongs to its history entry', async ({ page }) => {
  await page.goto('/entry');
  const note = page.getByLabel('Note');
  await expect(note).toHaveValue('');
  await note.fill('half a sentence');

  // Go to another page, and Back.
  await page.getByRole('link', { name: 'Leave' }).click();
  await expect(page).toHaveURL(/\/browser/);
  await page.goBack();
  await expect(page).toHaveURL(/\/entry/);
  await expect(page.getByLabel('Note')).toHaveValue('half a sentence');

  await page.reload();
  await expect(page.getByLabel('Note')).toHaveValue('half a sentence');

  // The same page in a new entry starts empty, and Back finds the first one.
  await page.getByRole('link', { name: 'Visit again' }).click();
  await expect(page.getByLabel('Note')).toHaveValue('');
  await page.getByLabel('Note').fill('second');
  await page.goBack();
  await expect(page.getByLabel('Note')).toHaveValue('half a sentence');
  await page.goForward();
  await expect(page.getByLabel('Note')).toHaveValue('second');
});
