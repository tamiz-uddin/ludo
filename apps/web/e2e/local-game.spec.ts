import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Fail a test on any uncaught error or console error. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

/** Play to the end using only the on-screen buttons. Returns how many were pressed. */
function playToEnd(page: Page): Promise<number> {
  return page.evaluate(async () => {
    let presses = 0;
    while (!document.querySelector('#results-title')) {
      const button = document.querySelector<HTMLButtonElement>(
        'footer button:not([aria-disabled="true"])',
      );
      if (button) {
        button.click();
        presses++;
      }
      await new Promise(requestAnimationFrame);
    }
    return presses;
  });
}

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('two players finish a game and start another', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.getByLabel('Name for Red').fill('Player A');
    await page.getByLabel('Yellow player').selectOption('person');
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.getByRole('status')).toContainText('Player A to roll');

    expect(await playToEnd(page)).toBeGreaterThan(50);
    await expect(page.getByRole('heading', { name: / wins$/ })).toBeVisible();
    await expect(page.locator('header')).toContainText('4/4');

    await page.getByRole('button', { name: 'Play again' }).click();
    await expect(page.getByRole('status')).toContainText('Player A to roll');
    await expect(page.locator('header')).not.toContainText('4/4');
    expect(errors).toEqual([]);
  });

  test('a person plays a full game against a hard bot', async ({ page }) => {
    const errors = collectErrors(page);
    const warnings: string[] = [];
    page.on('console', (m) => m.text().includes('bot worker') && warnings.push(m.text()));
    // Shorten the pauses before bot turns. The bot still gets its full thinking time.
    await page.addInitScript(() => {
      const original = window.setTimeout;
      window.setTimeout = ((run: () => void, ms = 0) =>
        original(run, ms / 20)) as typeof window.setTimeout;
    });
    await page.goto('/');
    await page.getByLabel('Yellow player').selectOption('hard');
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.locator('header')).toContainText('Hard, 0/4 home');

    await playToEnd(page);
    await expect(page.getByRole('heading', { name: / wins$/ })).toBeVisible();
    expect(warnings).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('four players with blocks play for every place', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await page.goto('/');
    for (const color of ['Green', 'Yellow', 'Blue']) {
      await page.getByLabel(`${color} player`).selectOption('person');
    }
    await page.getByLabel('Two matching tokens block the path').check();
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.locator('header li')).toHaveCount(4);

    await playToEnd(page);
    await expect(page.locator('section ol li')).toHaveCount(4);
    await page.screenshot({ path: testInfo.outputPath('results.png') });
    expect(errors).toEqual([]);
  });
});

test('animated turns run by keyboard, and leaving returns to setup', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Red to roll');
  await page.keyboard.press('r');
  await expect(page.getByRole('status')).toContainText(/Red rolled [1-6]/, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Leave' }).click();
  await page.getByRole('button', { name: 'End this game' }).click();
  await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('needs at least two players', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Yellow player').selectOption('none');
  await expect(page.getByRole('button', { name: 'Start game' })).toBeDisabled();
});
