import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';

async function openPlayer(browser: Browser) {
  const context = await browser.newContext({
    reducedMotion: 'reduce',
    // Small, because the 3D board is drawn in software here and slows the test down.
    viewport: { width: 320, height: 400 },
  });
  await context.addInitScript(() => {
    localStorage.setItem('ludo.settings', JSON.stringify({ sound: true, graphics: 'low' }));
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Pass the socket through, but keep hold of it so a test can cut the connection.
  let cut = async () => {};
  await page.routeWebSocket(/\/socket\.io\//, (ws) => {
    ws.connectToServer();
    cut = () => ws.close();
  });
  return { page, errors, cutConnection: () => cut(), close: () => context.close() };
}

/**
 * Press whatever can be pressed, until the game ends or `limit` presses are made.
 * Returns the longest wait between changes on screen, which would show up a stall.
 */
function play(page: Page, limit = Infinity): Promise<number> {
  return page.evaluate(async (max) => {
    let presses = 0;
    let longest = 0;
    let changed = performance.now();
    const observer = new MutationObserver(() => {
      longest = Math.max(longest, performance.now() - changed);
      changed = performance.now();
    });
    // The header marks whose turn it is, and leaves out the countdown.
    observer.observe(document.querySelector('header')!, {
      subtree: true,
      attributes: true,
      characterData: true,
    });
    while (presses < max && !document.querySelector('#results-title')) {
      const button = document.querySelector<HTMLButtonElement>(
        'section[aria-label="Turn"] button:not([aria-disabled="true"])',
      );
      if (button) {
        button.click();
        presses++;
      }
      await new Promise((resolve) => setTimeout(resolve, 55));
    }
    observer.disconnect();
    return longest;
  }, limit);
}

async function createRoom(page: Page, name: string): Promise<string> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Online' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Create a room' }).click();
  await expect(page.getByRole('heading', { name: 'Room code' })).toBeVisible();
  return (await page.locator('h1 + p').textContent())!;
}

async function joinByLink(page: Page, code: string, name: string) {
  await page.goto(`/?room=${code}`);
  await expect(page.getByLabel('Room code')).toHaveValue(code);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join room' }).click();
  await expect(page.getByRole('status')).toContainText('Waiting for');
}

test('two browsers finish a game, through a refresh and a dropped connection', async ({
  browser,
}) => {
  // Two software-drawn boards make this slow, not the game itself.
  test.setTimeout(270_000);
  const host = await openPlayer(browser);
  const guest = await openPlayer(browser);
  const code = await createRoom(host.page, 'Host');
  await joinByLink(guest.page, code, 'Guest');

  await expect(host.page.getByRole('listitem').filter({ hasText: 'Guest' })).toBeVisible();
  await host.page.getByRole('button', { name: 'Start game' }).click();
  await expect(guest.page.locator('header')).toContainText('Guest');

  // The host's turn comes first, and the guest cannot take it.
  await expect(guest.page.getByRole('button', { name: 'Roll' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );

  // The host plays on throughout, so only the guest is ever interrupted.
  const hostFinishes = play(host.page);
  await play(guest.page, 10);

  await guest.page.reload();
  await expect(guest.page.locator('header')).toContainText('Guest');
  await play(guest.page, 10);

  await guest.cutConnection();
  await expect(guest.page.getByText('Connection lost. Reconnecting.')).toBeVisible();
  await expect(guest.page.getByText('Connection lost. Reconnecting.')).toBeHidden();
  // Still in their own seat, with no bot standing in.
  await expect(guest.page.getByRole('button', { name: "I'm back" })).toBeHidden();

  const [longestWait] = await Promise.all([hostFinishes, play(guest.page)]);
  expect(longestWait).toBeLessThan(15_000);
  await expect(host.page.locator('header')).not.toContainText('Away');
  const winner = await host.page.locator('#results-title').textContent();
  await expect(guest.page.locator('#results-title')).toHaveText(winner!);

  await host.page.getByRole('button', { name: 'Change players' }).click();
  await expect(guest.page.getByRole('heading', { name: 'Room code' })).toBeVisible();
  expect([...host.errors, ...guest.errors]).toEqual([]);
  await Promise.all([host.close(), guest.close()]);
});

test('the host fills a seat with a bot, and a guest who leaves is replaced', async ({
  browser,
}) => {
  const host = await openPlayer(browser);
  const guest = await openPlayer(browser);
  const code = await createRoom(host.page, 'Host');
  await joinByLink(guest.page, code, 'Guest');
  await host.page.getByLabel('Blue seat').selectOption('hard');
  await expect(guest.page.getByText('Hard bot')).toBeVisible();
  await host.page.getByRole('button', { name: 'Start game' }).click();

  await host.page.getByRole('button', { name: 'Menu' }).click();
  await host.page.getByRole('button', { name: 'Let a bot play for me' }).click();
  await expect(host.page.getByText('A bot is playing for you.')).toBeVisible();
  await expect(guest.page.locator('header')).toContainText('Away');
  await host.page.getByRole('button', { name: "I'm back" }).click();
  await expect(guest.page.locator('header')).not.toContainText('Away');

  await guest.page.getByRole('button', { name: 'Menu' }).click();
  await guest.page.getByRole('button', { name: 'Leave', exact: true }).click();
  await guest.page.getByRole('button', { name: 'Leave for good' }).click();
  await expect(guest.page.getByRole('button', { name: 'This device' })).toBeVisible();
  await expect(host.page.locator('header')).toContainText('Medium, Bangladesh, 0/4');
  await Promise.all([host.close(), guest.close()]);
});

test('friends choose their partners, and bots fill a team game', async ({ browser }) => {
  const host = await openPlayer(browser);
  const guest = await openPlayer(browser);
  await host.page.goto('/');
  await host.page.getByRole('button', { name: 'Online' }).click();
  await host.page.getByText('2 vs 2 teams').click();
  await host.page.getByLabel('Your name').fill('Host');
  await host.page.getByRole('button', { name: 'Create a room' }).click();
  const code = (await host.page.locator('h1 + p').textContent())!;
  await joinByLink(guest.page, code, 'Guest');

  const team = (page: Page, n: number) => page.getByRole('list', { name: `Team ${n}` });
  await expect(team(host.page, 1)).toContainText('Guest');
  await guest.page.getByRole('button', { name: 'Sit here, Blue' }).click();
  await expect(team(host.page, 2)).toContainText('Guest');
  await expect(team(guest.page, 2)).toContainText('You');
  // The host can swap with a person, and stays the host.
  await host.page.getByRole('button', { name: 'Swap, Blue' }).click();
  await expect(team(guest.page, 1)).toContainText('You');
  await expect(team(host.page, 2)).toContainText('You, Host');
  await host.page.getByRole('button', { name: 'Sit here, Yellow' }).click();
  await expect(team(guest.page, 1)).toContainText('Host');

  await host.page.getByRole('button', { name: 'Start game' }).click();
  await expect(guest.page.locator('header li')).toHaveCount(4);
  await expect(guest.page.locator('header li').filter({ hasText: 'Partner' })).toContainText('Host');
  // Red goes first, so the guest's new seat really is theirs.
  await expect(guest.page.getByRole('button', { name: 'Roll' })).toHaveAttribute('aria-disabled', 'false');
  expect([...host.errors, ...guest.errors]).toEqual([]);
  await Promise.all([host.close(), guest.close()]);
});

test('a quick match puts two strangers in a game', async ({ browser }) => {
  const players = [await openPlayer(browser), await openPlayer(browser)];
  for (const [i, { page }] of players.entries()) {
    await page.goto('/');
    await page.getByRole('button', { name: 'Online' }).click();
    await page.getByLabel('Your name').fill(`Player ${i + 1}`);
    await page.getByRole('button', { name: 'Quick match' }).click();
    await expect(page.getByRole('heading', { name: 'Quick match' })).toBeVisible();
  }
  await expect(players[0]!.page.getByRole('status')).toContainText('Starting in');
  for (const { page, errors } of players) {
    await expect(page.locator('header')).toContainText('Player 1');
    await expect(page.locator('header')).toContainText('Player 2');
    expect(errors).toEqual([]);
  }
  await Promise.all(players.map((p) => p.close()));
});

test('a stranger joins a listed room from the list', async ({ browser }) => {
  const host = await openPlayer(browser);
  const guest = await openPlayer(browser);
  await guest.page.goto('/');
  await guest.page.getByRole('button', { name: 'Online' }).click();
  await guest.page.getByLabel('Your name').fill('Stranger');

  await createRoom(host.page, 'Open Host');
  const join = guest.page.getByRole('button', { name: 'Join Open Host' });
  await expect(join).toBeHidden();
  // The switch moves once the server agrees.
  await host.page.getByLabel('Show in open rooms').click();
  await expect(host.page.getByLabel('Show in open rooms')).toBeChecked();
  await join.click({ timeout: 15_000 });
  await expect(guest.page.getByText('Anyone can join or watch this room.')).toBeVisible();
  await expect(host.page.getByRole('listitem').filter({ hasText: 'Stranger' })).toBeVisible();
  expect([...host.errors, ...guest.errors]).toEqual([]);
  await Promise.all([host.close(), guest.close()]);
});

test('a guest watches a live match, through a refresh, until it ends', async ({ browser }) => {
  const host = await openPlayer(browser);
  const guest = await openPlayer(browser);
  const viewer = await openPlayer(browser);
  const code = await createRoom(host.page, 'Star Host');
  await host.page.getByLabel('Show in open rooms').click();
  // A person, because a bot answers at once here and its turn would replace the message below.
  await joinByLink(guest.page, code, 'Guest');
  await host.page.getByRole('button', { name: 'Start game' }).click();
  await expect(host.page.locator('header')).toContainText('Star Host');

  await viewer.page.goto('/');
  await viewer.page.getByRole('button', { name: 'Online' }).click();
  await viewer.page.getByRole('button', { name: /^Watch Star Host/ }).click({ timeout: 15_000 });
  await expect(viewer.page.locator('header')).toContainText('Star Host');
  await expect(viewer.page.getByText('1 viewer')).toBeVisible();
  await expect(host.page.getByText('1 viewer')).toBeVisible();
  await expect(viewer.page.getByRole('button', { name: 'Roll' })).toHaveCount(0);
  await host.page.getByRole('button', { name: 'Roll' }).press('Enter');
  await expect(viewer.page.getByRole('status')).toContainText(/rolled/);

  await viewer.page.reload();
  await expect(viewer.page.locator('header')).toContainText('Star Host');
  await viewer.page.getByRole('button', { name: 'Menu' }).click();
  await viewer.page.getByRole('button', { name: 'Stop watching' }).click();
  await expect(host.page.getByText('1 viewer')).toBeHidden();

  // The invite link of a match that has started offers to watch it.
  await viewer.page.goto(`/?room=${code}`);
  await viewer.page.getByRole('button', { name: 'Join room' }).click();
  await viewer.page.getByRole('button', { name: 'Watch it' }).click();
  await expect(viewer.page.locator('header')).toContainText('Star Host');
  for (const { page } of [guest, host]) {
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Leave' }).click();
    await page.getByRole('button', { name: 'Leave for good' }).click();
  }
  await expect(viewer.page.locator('p[role=alert]')).toContainText('That match is over.');
  expect([...host.errors, ...guest.errors, ...viewer.errors]).toEqual([]);
  await Promise.all([host.close(), guest.close(), viewer.close()]);
});

test('explains why joining failed', async ({ page }) => {
  await page.goto('/?room=ZZZZZ');
  await page.getByLabel('Your name').fill('Guest');
  await page.getByRole('button', { name: 'Join room' }).click();
  await expect(page.locator('p[role=alert]')).toContainText("There's no room with that code.");
});
