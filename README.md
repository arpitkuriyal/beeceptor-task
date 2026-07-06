# Beeceptor HTTP Callout Playwright E2E

End-to-end Playwright automation for Beeceptor's HTTP Callout Rule feature.

The test signs in with a saved Beeceptor browser session, opens or reuses a mock
endpoint, configures an asynchronous HTTP Callout rule through the Beeceptor UI,
triggers the public endpoint, and verifies that Beeceptor sends the expected outgoing
callout request.

## What This Project Covers

This project validates the main HTTP Callout workflow:

- Open an authenticated Beeceptor session.
- Create or reuse a Beeceptor endpoint.
- Open the endpoint's Mock Rules panel.
- Create or update an HTTP Callout rule.
- Configure asynchronous behavior with an immediate mock response.
- Build a custom callout payload using Beeceptor template helpers.
- Trigger the endpoint with Playwright's API request context.
- Assert the source request returns `202`.
- Assert Beeceptor records the outgoing asynchronous `targetRequest`.
- Assert the outgoing callout body contains transformed request data.

## Feature Scenario

The test sends:

```http
POST /orders-<run-id>?source=playwright
```

Beeceptor immediately responds:

```json
{
  "accepted": true,
  "trackingId": "track-<run-id>"
}
```

Then Beeceptor sends an asynchronous callout to:

```http
POST /callout-receiver-<run-id>
```

The outgoing callout payload proves the template engine was applied:

```json
{
  "event": "order.accepted",
  "orderId": "order-<run-id>",
  "source": "playwright",
  "trackingId": "track-<run-id>"
}
```

The source and receiver paths are different so the callout does not recursively
trigger the same rule.

## Project Structure

```text
.
|-- .github/workflows/playwright.yml
|-- .env.example
|-- package.json
|-- playwright.config.js
|-- README.md
`-- tests
    |-- auth.setup.js
    `-- http-callout.spec.js
```

## Setup

Requirements:

- Node.js 20 or newer
- A free Beeceptor account

Install dependencies and Playwright's Chromium browser:

```bash
npm install
npx playwright install chromium
```

Create a local environment file:

```bash
cp .env.example .env
```

Create the authenticated Beeceptor browser state:

```bash
npm run auth -- --headed
```

If credentials are not provided in `.env`, the auth setup opens Beeceptor and waits
for manual sign-in. After sign-in succeeds, Playwright stores the session in
`playwright/.auth/beeceptor.json`.

The auth state is ignored by Git and should not be committed.

## Running The Test

Run the headless E2E test:

```bash
npm test
```

Run in a visible browser:

```bash
npm run test:headed
```

Reuse a specific Beeceptor endpoint:

```bash
BEECEPTOR_ENDPOINT_NAME=your-endpoint-name npm test
```

Keep test-created rule data for manual inspection:

```bash
BEECEPTOR_KEEP_TEST_DATA=true npm run test:headed
```

Open the Playwright HTML report:

```bash
npm run report
```

## Implementation Notes

The Beeceptor UI is the system under test. The automation uses UI interactions for
endpoint selection and HTTP Callout rule configuration. It uses Playwright's API
request context only as the external client that triggers the configured endpoint.

The test uses `Request path contains` for matching. During live testing, exact-path
callout rules were saved in the UI but did not consistently match at the public
endpoint on the free Beeceptor account. The contains matcher produced reliable public
endpoint routing.

Beeceptor's free plan can limit the number of endpoints and rules. To keep the test
repeatable, the script can reuse the first available endpoint and overwrite an
existing `Playwright HTTP Callout ...` rule when a new rule cannot be created.

Cleanup is best-effort because the current Beeceptor delete-rule control can be
inconsistent under browser automation. The test avoids depending on cleanup for
correctness by using run-specific paths and payload values.

## CI

The repository includes a GitHub Actions workflow at:

```text
.github/workflows/playwright.yml
```

CI requires a valid Beeceptor authentication strategy. For local development, the
recommended flow is to run `npm run auth -- --headed` once and then run the E2E test
with the saved session.

## Reference

Beeceptor HTTP Callout Rule documentation:

https://beeceptor.com/docs/proxy-rule-http-callout/
