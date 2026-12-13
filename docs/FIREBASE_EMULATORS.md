# Firebase emulators (local dev and tests)

The Firebase Local Emulator Suite runs Auth and Firestore on your machine, so
you can sign in, log workouts and run the signed-in tests without a real
account, a password or a service account. Nothing touches the real project.

- Project id: `demo-built-daily`. `demo-` projects can't reach real Firebase
  resources, even by mistake.
- Ports (`firebase.json`): Auth `9099`, Firestore `8080`, Emulator UI `4000`.
- Rules: the emulator loads `firestore.rules`, so local runs enforce the same
  rules as production.
- Needs Java 21 or newer (`java -version`). `firebase-tools` is a dev
  dependency; the emulator jars download on first run into
  `~/.cache/firebase/emulators`.

## How the app connects

`lib/firebase.ts` checks `NEXT_PUBLIC_USE_FIREBASE_EMULATORS`. When it is
`true`, the client uses placeholder config with project id
`demo-built-daily` and calls `connectAuthEmulator` / `connectFirestoreEmulator`.
Real `NEXT_PUBLIC_FIREBASE_*` values in `.env.local` are ignored in that
mode. When the flag is unset, nothing changes. Never set it on Vercel.

The variable is inlined at build time, so it has to be set when `next dev`
or `next build` starts. The npm scripts do that through
`scripts/with-emulators.mjs`, which works on Windows too.

## Scripts

| Script                  | What it does                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| `npm run dev:emulators` | Starts the emulators and the UI, then `next dev` against them. Data is gone when you stop it. |
| `npm run emulators`     | Starts the emulators and the UI only, for runs that need them to stay up.                     |
| `npm run e2e:emulators` | Starts fresh emulators, runs the whole Playwright suite against them, then stops them.        |
| `npm run test:rules`    | Starts the Firestore emulator and runs the rules tests in `tests/rules/` (Vitest).            |

In `dev:emulators`, create an account with the email form on `/login`
(switch to "Register"); any email and a 6+ character password work. Google
sign-in opens the Auth emulator's fake account picker instead of Google.
The Emulator UI at http://127.0.0.1:4000 shows users and documents.

## Signed-in Playwright specs

`tests/e2e/support/signed-in.ts` provides an `account` fixture and a
`signIn(page, account)` helper:

- With the emulator flag, each test creates its own user through the Auth
  emulator's REST `accounts:signUp` endpoint, with a unique
  `e2e-…@example.com` email, then signs in through the real email/password
  form. Before signing in it seeds a finished-onboarding profile at
  `users/{uid}`, so the onboarding gate doesn't redirect. Tests never share
  a user, so they can run in parallel.
- Without the flag, `account` falls back to `PLAYWRIGHT_TEST_EMAIL` /
  `PLAYWRIGHT_TEST_PASSWORD` (a real throwaway account), and the specs skip
  when those aren't set either.

`tests/e2e/support/firebase-emulators.ts` holds the REST helpers: create a
user, read a user's sessions straight from Firestore (the emulator's
`Bearer owner` token bypasses rules), clear all data, and
`rejectSessionWritesFor(uid)`, which loads a copy of `firestore.rules` that
rejects one user's session writes. That is how the save-resilience spec makes
a finish fail: blocking the network only queues the write offline, it never
errors.
`tests/e2e/global-setup.ts` clears Auth and Firestore emulator data before
each emulator run. That matters only when you point the suite at a
long-running `npm run emulators`; `e2e:emulators` starts empty anyway.

In emulator mode Playwright's dev server uses port 3100 by default, so it
never reuses a normal `npm run dev` on 3000.

Running the suite against emulators you already started:

```sh
npm run emulators                                   # terminal 1
node scripts/with-emulators.mjs npx playwright test # terminal 2 (clears emulator data first)
```

To use a Chromium already on your machine instead of
`npx playwright install`, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

## Rules tests

`tests/rules/firestore.rules.test.ts` uses `@firebase/rules-unit-testing`
against the Firestore emulator. Each test starts from an empty database and
seeds what it needs with rules disabled. Add a case there whenever
`firestore.rules` changes.

## CI

The `emulators` job in `.github/workflows/ci.yml` sets up Java (Temurin 21),
then runs `npm run test:rules` and `npm run e2e:emulators`. It needs no
secrets. The `e2e` job still runs the suite with no Firebase config at all,
which covers the signed-out shell.

## Not covered yet

- Server routes that use the Admin SDK (`lib/firebase-admin.ts`: MCP tokens,
  health sync, calendar feed) aren't wired to the emulators. They still need
  a service account, and the e2e specs don't call them.
- The MCP server's unit tests mock Firestore, so they don't use the emulator.
