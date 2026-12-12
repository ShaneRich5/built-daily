// Runs a command with NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true, so the npm
// scripts can set it on every OS (cmd.exe has no `VAR=value command`).
// Usage: node scripts/with-emulators.mjs next dev
import { spawn } from "node:child_process";

const command = process.argv.slice(2).join(" ");
if (!command) {
  console.error("Usage: node scripts/with-emulators.mjs <command> [args...]");
  process.exit(1);
}

const child = spawn(command, {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true" },
});
child.on("exit", (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});
