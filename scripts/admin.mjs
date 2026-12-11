// `npm run admin`: the site plus the blog editor at /admin, reachable from this computer only.
// A Node script rather than `BLOG_ADMIN=1 next dev` so it works the same on Windows, macOS and Linux.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const next = require.resolve("next/dist/bin/next");
const port = process.env.PORT || "3000";

console.log(`\n  Blog editor: http://127.0.0.1:${port}/admin  (open it once you see "Ready")`);
console.log("  Stop it with Ctrl+C.\n");

const child = spawn(process.execPath, [next, "dev", "--hostname", "127.0.0.1", "--port", port, ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, BLOG_ADMIN: "1" },
});
child.on("exit", (code, signal) => process.exit(signal ? 0 : (code ?? 0)));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
