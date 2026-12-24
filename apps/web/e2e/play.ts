import type { Page } from '@playwright/test';

/** Play to the end using only the on-screen buttons. Returns how many were pressed. */
export function playToEnd(page: Page): Promise<number> {
  return page.evaluate(async () => {
    let presses = 0;
    while (!document.querySelector('#results-title')) {
      const button = document.querySelector<HTMLButtonElement>(
        'section[aria-label="Turn"] button:not([aria-disabled="true"])',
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
