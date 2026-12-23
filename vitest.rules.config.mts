import { defineConfig } from "vitest/config";

/**
 * Firestore Security Rules tests. They need the Firestore emulator, so run
 * them through `npm run test:rules`, which starts it around Vitest.
 */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/rules/**/*.test.ts"],
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // One emulator, cleared between tests: files must not run concurrently.
    fileParallelism: false,
  },
});
