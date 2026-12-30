import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { io } from 'socket.io-client';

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
  /** Another tab of the same browser. */
  const newTab = () => context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Pass the socket through, but keep hold of it so a test can cut the connection.
  let cut = async () => {};
  await page.routeWebSocket(/\/socket\.io\//, (ws) => {
    ws.connectToServer();
    cut = () => ws.close();
  });
  return { page, newTab, errors, cutConnection: () => cut(), close: () => context.close() };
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

  await host.page.getByRole('button', { name: 'Match statistics' }).click();
  const statistics = host.page.getByRole('dialog', { name: 'Match statistics' });
  await expect(statistics.getByRole('listitem').first()).toContainText('1st');
  await expect(statistics.getByRole('listitem').first()).toContainText('Progress100%');
  await host.page.keyboard.press('Escape');
  await expect(statistics).toHaveCount(0);

  await host.page.getByRole('button', { name: 'Change players' }).click();
  await expect(guest.page.getByRole('heading', { name: 'Room code' })).toBeVisible();

  await guest.page.getByRole('button', { name: 'Leave room' }).click();
  await guest.page.getByRole('button', { name: 'Leaderboard' }).click();
  const mine = guest.page.getByRole('dialog', { name: 'Leaderboard' }).getByRole('row', { name: /You/ });
  await expect(mine).toContainText(winner === 'Guest wins' ? '11100%' : '010%');
  expect([...host.errors, ...guest.errors]).toEqual([]);
  await Promise.all([host.close(), guest.close()]);
});

test('closing the browser keeps the seat, and a second tab asks before taking it', async ({
  browser,
}) => {
  const host = await openPlayer(browser);
  const guest = await openPlayer(browser);
  const code = await createRoom(host.page, 'Host');
  await joinByLink(guest.page, code, 'Guest');
  await host.page.getByRole('button', { name: 'Start game' }).click();
  await expect(guest.page.locator('header')).toContainText('Guest');

  await guest.page.close();
  await expect(host.page.locator('header')).toContainText('Offline');
  const again = await guest.newTab();
  await again.goto('/');
  await expect(again.locator('header')).toContainText('Guest');
  await expect(again.locator('header')).toContainText('(you)');
  await expect(host.page.locator('header')).not.toContainText('Offline');

  const second = await guest.newTab();
  await second.goto('/');
  await expect(second.getByText(`You still have a seat in room ${code}.`)).toBeVisible();
  await expect(again.locator('header')).toContainText('(you)');
  await second.getByRole('button', { name: 'Rejoin' }).click();
  await expect(second.locator('header')).toContainText('(you)');
  await expect(again.locator('p[role=alert]')).toContainText('This seat was opened in another tab.');
  // The tab that lost the seat did not make the browser forget it.
  await second.close();
  await again.reload();
  await expect(again.locator('header')).toContainText('(you)');

  // Leaving is for good.
  await again.getByRole('button', { name: 'Menu' }).click();
  await again.getByRole('button', { name: 'Leave', exact: true }).click();
  await again.getByRole('button', { name: 'Leave for good' }).click();
  await expect(again.getByRole('button', { name: 'This device' })).toBeVisible();
  await again.reload();
  await expect(again.getByRole('button', { name: 'This device' })).toBeVisible();
  expect(await again.evaluate(() => localStorage.getItem('ludo.seat'))).toBeNull();
  expect(host.errors).toEqual([]);
  await Promise.all([host.close(), guest.close()]);
});

test('players chat and react without disturbing the game', async ({ browser }, testInfo) => {
  const host = await openPlayer(browser);
  const guest = await openPlayer(browser);
  const code = await createRoom(host.page, 'Host');
  await joinByLink(guest.page, code, 'Guest');
  await host.page.getByRole('button', { name: 'Chat' }).click();
  await host.page.getByRole('textbox', { name: 'Message' }).fill('Shuru kori?');
  await host.page.getByRole('button', { name: 'Send' }).click();
  await expect(guest.page.getByRole('button', { name: 'Chat 1 new' })).toBeVisible();
  await host.page.getByRole('button', { name: 'Close chat' }).click();
  await host.page.getByRole('button', { name: 'Start game' }).click();
  await expect(guest.page.locator('header')).toContainText('Host');

  // It is the host's turn, and R would roll the dice anywhere else.
  await host.page.getByRole('button', { name: 'Chat' }).click();
  await host.page.getByRole('textbox', { name: 'Message' }).pressSequentially('r1 Ready');
  await host.page.keyboard.press('Enter');
  await expect(guest.page.locator('header')).toContainText('r1 Ready');
  await expect(host.page.getByRole('button', { name: 'Roll' })).toHaveAttribute('aria-disabled', 'false');

  await guest.page.getByRole('button', { name: /^Chat/ }).click();
  const chat = guest.page.getByRole('region', { name: 'Chat' });
  await expect(chat.getByRole('listitem').filter({ hasText: 'Shuru kori?' })).toBeVisible();
  await guest.page.getByRole('button', { name: 'React 🔥' }).click();
  await expect(host.page.locator('header')).toContainText('🔥');
  await chat.getByRole('button', { name: 'Mute Host' }).click();
  await expect(chat.getByText('No messages yet.')).toBeVisible();
  await chat.getByRole('button', { name: 'Unmute Host' }).click();

  for (const [width, height] of [[320, 568], [390, 780], [568, 320], [1280, 720]] as const) {
    await guest.page.setViewportSize({ width, height });
    const size = `${width} x ${height}`;
    await expect(chat.getByRole('button', { name: 'Send' }), size).toBeInViewport({ ratio: 1 });
    await expect(chat.getByRole('button', { name: 'Close chat' }), size).toBeInViewport({ ratio: 1 });
    await host.page.getByRole('button', { name: 'React 👏' }).click();
    await expect(guest.page.locator('header')).toContainText('👏');
    await guest.page.screenshot({ path: testInfo.outputPath(`chat-${width}.png`) });
  }
  await guest.page.keyboard.press('Escape');
  await guest.page.setViewportSize({ width: 390, height: 780 });
  await expect(chat).toHaveCount(0);
  await guest.page.screenshot({ path: testInfo.outputPath('closed.png') });

  // Someone who comes back still sees what was said.
  await guest.page.reload();
  await guest.page.getByRole('button', { name: /^Chat/ }).click();
  await expect(chat.getByRole('listitem').filter({ hasText: 'r1 Ready' })).toBeVisible();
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
  await host.page.getByText('2 vs 2').filter({ visible: true }).click();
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
  await expect(players[0]!.page.getByRole('status')).toContainText('Starting soon');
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

/** Someone in a room without a page of their own, who lets a bot play for them. */
async function joinWithoutPage(origin: string, code: string, name: string) {
  const socket = io(origin, { transports: ['websocket'], extraHeaders: { origin } });
  socket.on('room:state', (room: { game: unknown; seats: { name: string; away: boolean }[] }) => {
    if (room.game && !room.seats.find((s) => s.name === name)?.away) socket.emit('game:away', {}, () => {});
  });
  const reply = await socket.emitWithAck('room:join', { code, name, photos: 'actresses' });
  expect(reply.error).toBeUndefined();
  return socket;
}

test('six people play on their own board, and only the host can pause', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(200_000);
  const host = await openPlayer(browser);
  const guest = await openPlayer(browser);
  await host.page.goto('/');
  // Playing on one device has no board for six.
  await expect(host.page.getByText('6 players').filter({ visible: true })).toHaveCount(0);
  await host.page.getByRole('button', { name: 'Online' }).click();
  await host.page.getByLabel('Your name').fill('Mohammad Tarique');
  await host.page.getByText('6 players').filter({ visible: true }).click();
  await host.page.getByRole('button', { name: 'Create a room' }).click();
  const code = (await host.page.locator('h1 + p').textContent())!;
  await expect(host.page.locator('select')).toHaveCount(5);
  await host.page.getByLabel('Purple seat').selectOption('expert');

  await joinByLink(guest.page, code, 'Guest');
  const others = await Promise.all(
    ['Three', 'Four', 'Five'].map((name) => joinWithoutPage(baseURL!, code, name)),
  );
  await host.page.getByRole('button', { name: 'Start game' }).click();
  await expect(guest.page.locator('header')).toContainText('0/2 home');

  await host.page.getByRole('button', { name: 'Menu' }).click();
  await host.page.getByRole('button', { name: 'Pause game' }).click();
  for (const { page } of [host, guest]) {
    await expect(page.getByRole('heading', { name: 'Game paused' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Roll' })).toHaveAttribute('aria-disabled', 'true');
  }
  await expect(guest.page.getByRole('button', { name: 'Resume' })).toHaveCount(0);
  await guest.page.getByRole('button', { name: 'Menu' }).click();
  await expect(guest.page.getByRole('button', { name: /Pause|Resume/ })).toHaveCount(0);
  await guest.page.keyboard.press('Escape');
  // Still paused for someone who comes back.
  await guest.page.reload();
  await expect(guest.page.getByText('Waiting for Mohammad Tarique to resume.')).toBeVisible();

  // Nobody moves meanwhile, so this is a good time to look at every size.
  const players = host.page.locator('header li');
  const turn = host.page.locator('section[aria-label="Turn"] > div').first();
  const resume = host.page.getByRole('button', { name: 'Resume' });
  for (const [width, height] of [
    [320, 568], [390, 780], [568, 320], [740, 360], [768, 1024], [900, 500], [1000, 620], [1024, 700], [1100, 680], [1280, 720],
  ] as const) {
    await host.page.setViewportSize({ width, height });
    const size = `${width} x ${height}`;
    await expect(players).toHaveCount(6);
    for (const player of await players.all()) await expect(player, size).toBeInViewport({ ratio: 1 });
    await expect(resume, size).toBeInViewport({ ratio: 1 });
    const last = (await players.last().boundingBox())!;
    const panel = (await turn.boundingBox())!;
    expect(panel.y >= last.y + last.height || panel.x >= last.x + last.width, size).toBe(true);
  }
  await host.page.setViewportSize({ width: 320, height: 568 });
  await resume.click();
  await expect(guest.page.getByRole('heading', { name: 'Game paused' })).toBeHidden();
  await expect(turn).toBeInViewport({ ratio: 1 });

  await Promise.all(
    [host, guest].map(async ({ page }) => {
      await play(page, 15);
      // Bots finish it, because a whole game takes minutes here.
      await page.getByRole('button', { name: 'Menu' }).click();
      await page.getByRole('button', { name: 'Let a bot play for me' }).click();
    }),
  );
  await expect(host.page.locator('#results-title')).toBeVisible({ timeout: 90_000 });
  await expect(host.page.locator('header')).toContainText('2/2 home');
  const winner = await host.page.locator('#results-title').textContent();
  await expect(guest.page.locator('#results-title')).toHaveText(winner!);
  expect([...host.errors, ...guest.errors]).toEqual([]);
  for (const socket of others) socket.disconnect();
  await Promise.all([host.close(), guest.close()]);
});
