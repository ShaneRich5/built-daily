# Playwright MCP (UI review)

`.mcp.json` registers a Playwright MCP server (`@playwright/mcp`) so Claude
can drive a real browser against the local dev server — navigate, click
through flows, take its own screenshots — instead of relying on manually
pasted screenshots for UI feedback.

This is a developer tool, unrelated to the app's own MCP server
(`mcp/`, see [`MCP_MULTI_USER.md`](./MCP_MULTI_USER.md)), which exposes
workout data to end users' own agents. Don't confuse the two.

## First run

The server downloads on first use (`npx @playwright/mcp@latest`), including
a headless Chromium build (~300MB). Claude Code will prompt to approve the
new project MCP server the first time it loads this repo.

## Using it for UI review

- Easiest: run `npm run dev:emulators` (default `http://localhost:3000`)
  and create an account with the email form on `/login`. It lives only in
  the local Firebase Auth emulator, so no real account, password or
  production data is involved. See
  [`FIREBASE_EMULATORS.md`](./FIREBASE_EMULATORS.md).
- To review against real Firebase instead, point it at `npm run dev` and log
  in with a **test account**, not your real one — see
  [`MCP_MULTI_USER.md`](./MCP_MULTI_USER.md) for the account/token setup
  used for data-level MCP testing. Using the same isolated test account for
  both keeps UI checks off production data.
- Screenshots Playwright captures still cost the same image tokens as a
  pasted one when Claude actually looks at them — this setup removes the
  manual hand-off step, not the token cost of viewing an image.

## Test account credentials

Only needed for the real-Firebase path above. The automated signed-in
Playwright specs don't need them any more: `npm run e2e:emulators` gives
each test its own emulator user.

Add `PLAYWRIGHT_TEST_EMAIL` / `PLAYWRIGHT_TEST_PASSWORD` to your `.env`
(copy from `.env.example`, same as the other local secrets in this repo)
with the test account's login. `.env` is already gitignored, so nothing new
to remember there.

Claude reads these only when it's about to drive the browser through a
login, and doesn't copy the values into its persistent memory — the
credentials live only in `.env` and in that session's working context.
Because it's a throwaway test account with no real data, the exposure if
this file ever leaked is low, but keep it out of screenshots, logs, or
anywhere else it could end up pasted.

Ref: #17.
