import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { playToEnd } from './play.ts';

/** Fail a test on any uncaught error or console error. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  // The board is drawn in software here, so use the lighter graphics to save time.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('ludo.settings', JSON.stringify({ sound: true, graphics: 'low' }));
    });
  });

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

  test('a refresh keeps a local game', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Name for Red').fill('Player A');
    await page.getByLabel('Yellow player').selectOption('person');
    await page.getByRole('button', { name: 'Start game' }).click();
    await page.keyboard.press('r');
    await expect(page.getByRole('status')).toContainText('Player A rolled');
    const turn = await page.locator('header [aria-current]').textContent();
    await page.reload();
    await expect(page.locator('header [aria-current]')).toHaveText(turn!);
  });

  test('a person plays a full game against an expert bot', async ({ page }) => {
    const errors = collectErrors(page);
    const warnings: string[] = [];
    page.on('console', (m) => m.text().includes('bot worker') && warnings.push(m.text()));
    // Shorten the pauses before bot turns. The bot still gets its full thinking time.
    await page.addInitScript(() => {
      const original = window.setTimeout;
      window.setTimeout = ((run: () => void, ms = 0) =>
        original(run, ms < 2000 ? ms / 20 : ms)) as typeof window.setTimeout;
    });
    await page.goto('/');
    await page.getByLabel('Yellow player').selectOption('expert');
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.locator('header')).toContainText(/Expert, Bangladesh, 0\/4 home/);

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
    await page.getByText('Rules', { exact: true }).first().click();
    await page.getByRole('checkbox', { name: /^Pairs/ }).check();
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.locator('header li')).toHaveCount(4);

    await playToEnd(page);
    await expect(page.locator('section ol li')).toHaveCount(4);
    await page.screenshot({ path: testInfo.outputPath('results.png') });
    expect(errors).toEqual([]);
  });
});

test('a quick game ends with the first token home', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('ludo.settings', JSON.stringify({ sound: true, graphics: 'low' }));
  });
  const errors = collectErrors(page);
  await page.goto('/');
  await page.getByRole('radio', { name: 'Quick', exact: true }).first().check({ force: true });
  await expect(page.getByText(/the first token home wins/).first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('setup.png') });
  await page.getByLabel('Yellow player').selectOption('hard');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('header')).toContainText('0/1 home');
  await expect(page.locator('header')).toContainText('Needs a capture');
  await page.screenshot({ path: testInfo.outputPath('board.png') });

  await playToEnd(page);
  await expect(page.getByRole('heading', { name: / wins$/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('results.png') });
  expect(errors).toEqual([]);
});

test('a team game ends with both partners winning', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('ludo.settings', JSON.stringify({ sound: true, graphics: 'low' }));
  });
  const errors = collectErrors(page);
  await page.goto('/');
  await page.getByText('2 vs 2').filter({ visible: true }).click();
  await expect(page.getByLabel('Green player')).toHaveValue('medium');
  await page.getByLabel('Name for Red').fill('Asha');
  for (const [color, name] of [['Green', 'Bela'], ['Yellow', 'Chad'], ['Blue', 'Dina']] as const) {
    await page.getByLabel(`${color} player`).selectOption('person');
    await page.getByLabel(`Name for ${color}`).fill(name);
  }
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('header li').filter({ hasText: 'Team 1' })).toHaveCount(2);

  await playToEnd(page);
  await expect(page.locator('#results-title')).toHaveText(
    /^(Asha and Chad|Chad and Asha|Bela and Dina|Dina and Bela) win$/,
  );
  await page.screenshot({ path: testInfo.outputPath('results.png') });
  expect(errors).toEqual([]);
});

test('the only token that can move goes by itself', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const names = { red: 'Red', green: 'Green', yellow: 'Yellow', blue: 'Blue' };
    const yard = [-1, -1, -1, -1];
    const game = {
      rules: {
        blocks: false,
        threeSixesForfeit: true,
        bonusOnCapture: true,
        bonusOnHome: true,
        playForPlaces: true,
      },
      players: ['red', 'yellow'],
      tokens: { red: [-1, 10, -1, -1], green: yard, yellow: yard, blue: yard },
      current: 'red',
      phase: 'move',
      die: 3,
      consecutiveSixes: 0,
      ranking: [],
    };
    const seats = { red: 'person', yellow: 'person' };
    sessionStorage.setItem('ludo.local.v1', JSON.stringify({ game, names, seats }));
  });
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('Yellow to roll', { timeout: 15_000 });
});

test('a pair moves together, by half the roll', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('ludo.local.v1')) return;
    const yard = [-1, -1, -1, -1];
    const game = {
      rules: { blocks: true },
      players: ['red', 'yellow'],
      tokens: { red: [10, 10, -1, -1], green: [], yellow: yard, blue: [] },
      current: 'red',
      phase: 'move',
      die: 4,
    };
    const names = { red: 'Red', green: 'Green', yellow: 'Yellow', blue: 'Blue' };
    const seats = { red: 'person', yellow: 'person' };
    sessionStorage.setItem('ludo.local.v1', JSON.stringify({ game, names, seats }));
  });
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('Yellow to roll', { timeout: 15_000 });
  const saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ludo.local.v1')!));
  expect(saved.game.tokens.red).toEqual([12, 12, -1, -1]);
  expect(errors).toEqual([]);
});

test('tapping the dice rolls it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await page.getByLabel('Name for Red').fill('Red');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.getByRole('status')).toContainText('Red to roll');
  const board = page.locator('canvas');
  await expect(async () => {
    // Measure each time, because the canvas starts small and grows to fit once it has loaded.
    const { width, height } = (await board.boundingBox())!;
    // The die rests in the middle of the player's own yard, at the bottom left. The board spans the width.
    await board.click({ position: { x: width / 2 - width * 0.24, y: height / 2 + width * 0.21 } });
    // The bot plays straight after, so either name may show by now. It cannot roll before Red does.
    await expect(page.getByRole('status')).toContainText('rolled', { timeout: 8000 });
  }).toPass({ timeout: 60_000 });
});

test('fits a phone held sideways', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start game' }).click();
  const board = async () => (await page.locator('canvas').boundingBox())!;
  await expect.poll(async () => (await board()).height).toBeGreaterThan(340);
  expect((await board()).width).toBeGreaterThan(340);
  await expect(page.getByRole('status')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Menu' })).toBeInViewport({ ratio: 1 });
});

test('animated turns run by keyboard, and leaving returns to setup', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.getByLabel('Name for Red').fill('Red');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Red to roll');
  await page.keyboard.press('r');
  await expect(page.getByRole('status')).toContainText(/Red rolled [1-6]/, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await page.getByRole('button', { name: 'End this game' }).click();
  await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Space rolls the dice, except on a button', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Name for Red').fill('Red');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.getByRole('status')).toContainText('Red to roll');
  await page.getByRole('button', { name: 'Menu' }).press('Space');
  await expect(page.getByRole('button', { name: 'Leave', exact: true })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Red to roll');
  await page.locator('canvas').click({ position: { x: 5, y: 5 } }); // Closes the menu.
  await page.keyboard.press('Space');
  await expect(page.getByRole('status')).toContainText(/Red rolled [1-6]/, { timeout: 20_000 });
});

test('remembers what a player chose for themselves', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Name for Red').fill('Asha');
  await page.getByText('Actors', { exact: true }).filter({ visible: true }).first().click();
  await page.getByLabel('Yellow player').selectOption('person');
  await page.getByLabel('Name for Yellow').fill('Guest');
  await page.reload();
  await expect(page.getByLabel('Name for Red')).toHaveValue('Asha');
  await expect(page.getByRole('radio', { name: 'Actors' }).first()).toBeChecked();
  await page.getByRole('button', { name: 'Online' }).click();
  await expect(page.getByLabel('Your name')).toHaveValue('Asha');
  await expect(page.getByRole('radio', { name: 'Actors' })).toBeChecked();
  await page.getByText('Actresses', { exact: true }).filter({ visible: true }).first().click();
  await page.getByLabel('Your name').fill('Bela');
  await page.reload();
  await expect(page.getByLabel('Name for Red')).toHaveValue('Bela');
  await expect(page.getByRole('radio', { name: 'Actresses' }).first()).toBeChecked();
});

test('a bot can take over from the menu, and give the turns back', async ({ page }) => {
  // Only ones, because each six would give the bot another roll and make its turn longer.
  await page.addInitScript(() => {
    crypto.getRandomValues = <T>(numbers: T) => numbers;
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Let a bot play for me' }).click();
  await expect(page.getByText('A bot is playing for you.')).toBeVisible();
  // Well before the ten seconds a slow player gets.
  await expect(page.locator('header li').nth(1)).toHaveAttribute('aria-current', 'true', {
    timeout: 8_000,
  });
  await page.getByRole('button', { name: "I'm back" }).click();
  await expect(page.getByText('A bot is playing for you.')).toBeHidden();
});

test('needs at least two players', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Yellow player').selectOption('none');
  await expect(page.getByRole('button', { name: 'Start game' })).toBeDisabled();
});

test('players get random names, and a slow turn is played for them', async ({ page }) => {
  await page.goto('/');
  const name = page.getByLabel('Name for Red');
  await expect(name).not.toHaveValue('');
  const red = await name.inputValue();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.getByRole('status')).toContainText(`${red} to roll`);
  await expect(page.locator('section[aria-label="Turn"]')).toContainText('seconds left');
  // Nobody touches anything.
  await expect(page.getByRole('status')).toContainText('rolled', { timeout: 20_000 });
});
