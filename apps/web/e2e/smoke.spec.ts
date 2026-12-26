import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('home loads and how to play opens @smoke', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Ludo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible();
  await expect(page.getByText('Ludo version 0.1.0')).toBeVisible();

  await page.getByRole('button', { name: 'How to play' }).click();
  const dialog = page.getByRole('dialog', { name: 'How to play' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/30-second rules/)).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Lively dice' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('home and how to play have no axe violations @smoke', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible();
  const home = await new AxeBuilder({ page }).analyze();
  expect(home.violations).toEqual([]);

  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('dialog', { name: 'How to play' })).toBeVisible();
  const dialog = await new AxeBuilder({ page }).analyze();
  expect(dialog.violations).toEqual([]);
});

test('online form explains itself before joining @smoke', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Online' }).click();
  await expect(page.getByText(/name is public on the leaderboard/)).toBeVisible();
  await expect(page.getByText(/leaving a match early counts as a loss/)).toBeVisible();
  await expect(page.getByRole('radio', { name: 'No photos' })).toBeVisible();
  await page.getByLabel('Your name').fill('');
  await expect(page.getByRole('button', { name: 'Quick match' })).toBeDisabled();
  await expect(page.getByText('Enter your name first.').first()).toBeVisible();
});
