# Local MCP server for the test account

> This test account is for checking the MCP server against real Firestore
> data. The Playwright suite no longer needs it: signed-in specs run against
> the Firebase emulators with throwaway users (`npm run e2e:emulators`, see
> [`FIREBASE_EMULATORS.md`](./FIREBASE_EMULATORS.md)).

`.mcp.json` registers `built-daily-test`, a second instance of the local
stdio MCP server ([`mcp/server.ts`](../mcp/server.ts)) hardcoded to a
throwaway test account's uid, separate from whatever account you use
day-to-day.

## Why this instead of a second remote connector

A remote custom connector (see
[`MCP_MULTI_USER.md`](./MCP_MULTI_USER.md#how-a-user-connects-end-user-flow))
is one-per-URL in claude.ai's connector settings — you can't add a second
connector pointed at the same `/api/mcp` URL with a different token, even
for a different account. The local stdio server has no URL at all, so that
restriction doesn't apply: it's just a second process, scoped by an
explicit `MCP_USER_UID` in its own `env` block in `.mcp.json`, independent
of whatever's in `.env`/`.env.local` (which stays pointed at your real
account, untouched).

## What's actually in `.mcp.json`

```json
"built-daily-test": {
  "command": "npx",
  "args": ["tsx", "mcp/server.ts"],
  "env": { "MCP_USER_UID": "<test account's Firebase uid>" }
}
```

The uid isn't a secret — on its own it can't authenticate anything, it just
tells the Admin SDK whose data to read/write once it's already
authenticated. The actual access control is
`GOOGLE_APPLICATION_CREDENTIALS` (the service account key), which stays out
of git the same as always. Because the uid resolves to a throwaway test
account with no real data, committing it here is low-risk — don't do the
same for a real account's uid.

## Using it

After connecting, check the current tool list with `tools/list`. Both read
and write tools operate on the configured account.

### Check workout date lookup

Run `npm run test:rules` for the synthetic MCP handler test. It uses the
Firestore emulator and does not require a signed-in account.

After rollout, try these read-only prompts in ChatGPT and Claude with a
connected test account. Substitute dates with known data.

| Prompt                                                | Expected `list_workouts_by_date` behavior                                              |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------- |
| What did I train on Saturday, January 5, 2030?        | Use `from: "2030-01-05"` and `status: "completed"`. Include every saved exercise name. |
| What was still in progress that Saturday?             | Use `in_progress`. Keep unfinished work separate from history.                         |
| What did I plan for January 6, 2030?                  | Use `planned`. Exclude started, completed and skipped entries.                         |
| Show workouts from January 5 through January 6, 2030. | Include both days and label each status.                                               |

The journal date takes precedence. Sessions with no journal date use their UTC
start day. `count` is the number returned. An empty list with `truncated: false`
means no matches. If `truncated` is true, narrow the date range or raise
`limit` (20 by default, up to 40). If `scanLimitReached` is true, a source
exceeded 200 documents. Narrow the dates before claiming a complete result.
