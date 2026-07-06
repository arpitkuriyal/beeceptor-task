const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const authFile = path.join(__dirname, '..', 'playwright', '.auth', 'beeceptor.json');

test('authenticate with Beeceptor', async ({ page, context }) => {
  test.setTimeout(300_000);
  fs.mkdirSync(path.dirname(authFile), { recursive: true });

  await page.goto('/login');

  if (process.env.BEECEPTOR_EMAIL && process.env.BEECEPTOR_PASSWORD) {
    await page.locator('input[name="email"]').first().fill(process.env.BEECEPTOR_EMAIL);
    await page.locator('input[name="password"]').fill(process.env.BEECEPTOR_PASSWORD);
    await page.getByRole('button', { name: /sign in|log in/i }).click();
  } else {
    console.log('Sign in in the browser. The test will continue after the dashboard loads.');
  }

  // Passwordless sign-in currently lands on the public Beeceptor homepage.
  // Navigating back to the app confirms the session before it is persisted.
  await expect.poll(
    () => context.pages().some((candidate) => {
      const url = new URL(candidate.url());
      return url.hostname === 'beeceptor.com' ||
        (url.hostname === 'app.beeceptor.com' && !url.pathname.startsWith('/login'));
    }),
    { timeout: 300_000 }
  ).toBe(true);

  const authenticatedPage = context.pages().find((candidate) => {
    const url = new URL(candidate.url());
    return url.hostname === 'beeceptor.com' ||
      (url.hostname === 'app.beeceptor.com' && !url.pathname.startsWith('/login'));
  });
  await authenticatedPage.goto('https://app.beeceptor.com/');
  await expect(authenticatedPage).not.toHaveURL(/\/login(?:\?|$)/, { timeout: 30_000 });
  await context.storageState({ path: authFile });
});
