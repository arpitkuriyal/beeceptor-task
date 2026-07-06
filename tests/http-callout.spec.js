const { test, expect } = require('@playwright/test');

const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
let endpointName =
  process.env.BEECEPTOR_ENDPOINT_NAME || `pw-callout-${runId}`.slice(0, 40);
const sourcePath = `/orders-${runId}`;
const sourcePathFragment = sourcePath.slice(1);
const receiverPath = `/callout-receiver-${runId}`;
const ruleName = `Playwright HTTP Callout ${runId}`;

async function clickFirstVisible(page, candidates) {
  for (const candidate of candidates) {
    if (await candidate.isVisible().catch(() => false)) {
      await candidate.click();
      return;
    }
  }
  throw new Error('None of the expected controls were visible');
}

async function deletePlaywrightCalloutRules(page, description = /Playwright HTTP Callout/) {
  const staleRules = page.locator('div.rule-row').filter({ hasText: description });

  while (await staleRules.count()) {
    const beforeCount = await staleRules.count();
    const row = staleRules.first();
    await row.locator('button[title^="Delete"]').evaluate((button) => button.click());

    const confirmDelete = page.getByRole('button', { name: /^delete$/i }).last();
    if (await confirmDelete.isVisible().catch(() => false)) {
      await confirmDelete.click();
    }

    await page.waitForTimeout(1_000);
    if (await staleRules.count() >= beforeCount) {
      break;
    }
  }
}

async function createOrOpenEndpoint(page) {
  await page.goto('/endpoints');

  const existing = page.locator(`a[href="/console/${endpointName}"]`).first();
  if (await existing.isVisible().catch(() => false)) {
    await existing.click();
    return;
  }

  const firstEndpoint = page.locator('a[href^="/console/"]').first();
  if (!process.env.BEECEPTOR_ENDPOINT_NAME && await firstEndpoint.isVisible().catch(() => false)) {
    const href = await firstEndpoint.getAttribute('href');
    endpointName = href.split('/').pop();
    await firstEndpoint.click();
    return;
  }

  await clickFirstVisible(page, [
    page.getByRole('button', { name: /create.*endpoint|new endpoint|create free/i }),
    page.getByRole('link', { name: /create.*endpoint|new endpoint|create free/i })
  ]);
  await page.waitForURL('https://beeceptor.com/**');
  await page.locator('input[name="channel"]').fill(endpointName);
  await page.getByRole('button', { name: /create mock server/i }).click();
  await expect(page).toHaveURL(new RegExp(endpointName));
}

async function openCalloutRuleForm(page) {
  await expect
    .poll(async () => {
      const body = await page.locator('body').innerText();
      return !body.includes('{{') && /Mock Rules \(\d+\)/i.test(body);
    }, {
      message: 'Expected Beeceptor endpoint configuration to finish loading',
      timeout: 45_000
    })
    .toBe(true);

  await clickFirstVisible(page, [
    page.getByRole('button', { name: /add a mock rule/i }),
    page.locator('a').filter({ hasText: /mock rules/i }).first(),
    page.getByRole('link', { name: /mock rules/i }),
    page.getByRole('button', { name: /mock rules/i }),
    page.getByText(/mock rules/i).first()
  ]);
  const rulesDialog = page.getByRole('dialog', { name: 'Mock Rules' });
  const reusableRule = page.locator('div.rule-row').filter({ hasText: /Playwright HTTP Callout/ }).first();
  const dropdown = rulesDialog.getByRole('button', { name: 'Toggle Dropdown' });

  if (
    await reusableRule.isVisible().catch(() => false) &&
    !(await dropdown.isVisible().catch(() => false))
  ) {
    await reusableRule.locator('button[title="Edit rule"]').click();
    return;
  }

  await deletePlaywrightCalloutRules(page);

  if (
    await reusableRule.isVisible().catch(() => false) &&
    !(await dropdown.isVisible().catch(() => false))
  ) {
    await reusableRule.locator('button[title="Edit rule"]').click();
    return;
  }

  await dropdown.click();
  await page.getByText('New Callout Rule', { exact: true }).click();
}

async function configureRule(page) {
  const selects = page.locator('select:visible');
  await selects.nth(0).selectOption('POST');
  await selects.nth(1).selectOption('path:contains');
  await page.locator('input[placeholder="e.g. /api/path"]:visible').fill(sourcePathFragment);
  await selects.nth(2).selectOption('async');

  await page.locator('input[type="number"][min="100"]:visible').fill('202');
  await page.locator('textarea:visible').nth(0).fill(
    JSON.stringify({ accepted: true, trackingId: `track-${runId}` }, null, 2)
  );

  await selects.nth(3).selectOption('POST');
  await page.locator('#targetEndpoint:visible').fill(
    `https://${endpointName}.free.beeceptor.com${receiverPath}`
  );
  await selects.nth(4).selectOption('custom');

  const payload = JSON.stringify({
    event: 'order.accepted',
    orderId: "{{oReqBody 'orderId'}}",
    source: "{{oReqQueryParam 'source'}}",
    trackingId: `track-${runId}`
  }, null, 2);

  await page.locator('textarea:visible').nth(1).fill(payload);
  const templateToggles = page.locator('input[type="checkbox"][id^="templatedV2"]:visible');
  for (let index = 0; index < await templateToggles.count(); index += 1) {
    const toggle = templateToggles.nth(index);
    if (!(await toggle.isChecked())) {
      await toggle.check({ force: true });
    }
  }
  await page.locator('input[placeholder="Description"]:visible').fill(ruleName);
  await page.getByRole('dialog').last().getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(ruleName, { exact: true })).toBeVisible();
}

async function liveCalloutFor(page, path) {
  return page.evaluate((requestPath) => {
    const requests = window.requests || [];
    return requests.find((entry) =>
      entry.request?.method === 'POST' &&
      entry.request?.path?.includes(requestPath) &&
      entry.targetRequest?.u
    );
  }, path);
}

test.describe('Beeceptor HTTP Callout rule', () => {
  test('returns immediately and sends a transformed asynchronous callout', async ({
    page,
    request
  }) => {
    await createOrOpenEndpoint(page);
    await openCalloutRuleForm(page);
    await configureRule(page);

    const response = await request.post(
      `https://${endpointName}.free.beeceptor.com${sourcePath}?source=playwright`,
      {
        data: {
          orderId: `order-${runId}`,
          amount: 1499,
          currency: 'USD'
        }
      }
    );

    expect(response.status()).toBe(202);
    await expect(response.json()).resolves.toEqual({
      accepted: true,
      trackingId: `track-${runId}`
    });

    await expect
      .poll(() => liveCalloutFor(page, sourcePathFragment), {
        message: 'Expected Beeceptor to record the asynchronous HTTP callout',
        timeout: 30_000
      })
      .not.toBeNull();

    const callout = await liveCalloutFor(page, sourcePathFragment);
    expect(callout.targetRequest.u).toBe(
      `https://${endpointName}.free.beeceptor.com${receiverPath}`
    );
    expect(callout.targetRequest.method).toBe('POST');
    expect(JSON.parse(callout.targetRequest.body)).toEqual({
      event: 'order.accepted',
      orderId: `order-${runId}`,
      source: 'playwright',
      trackingId: `track-${runId}`
    });
  });

  test.afterEach(async ({ page }) => {
    if (process.env.BEECEPTOR_KEEP_TEST_DATA === 'true') return;

    await page.goto('/endpoints').catch(() => {});
    const endpoint = page.getByText(endpointName, { exact: true }).first();
    if (!(await endpoint.isVisible().catch(() => false))) return;

    await endpoint.click();
    await clickFirstVisible(page, [
      page.getByRole('link', { name: /mock rules/i }),
      page.getByRole('button', { name: /mock rules/i })
    ]).catch(() => {});

    const rule = page.getByText(ruleName, { exact: true });
    if (await rule.isVisible().catch(() => false)) {
      await deletePlaywrightCalloutRules(page, new RegExp(ruleName));
    }
  });
});
