// npm run verify: one command, every check. Stops at the first failure.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";

const built = (path) => existsSync(path) && (!statSync(path).isDirectory() || readdirSync(path).length > 0);

const steps = [
  ["type check", "npm", ["run", "-s", "typecheck"]],
  ["lint", "npm", ["run", "-s", "lint"]],
  ["unit tests", "npm", ["run", "-s", "test:unit"]],
  ["API tests (fixture adapter)", "npm", ["run", "-s", "test:api"], "tests/api"],
  ["build", "npm", ["run", "-s", "build"], "index.html"],
  ["browser tests (360 px, demo mode)", "npm", ["run", "-s", "test:browser"], "playwright.config.ts"],
  ["S2 secret scan", "npm", ["run", "-s", "scan"]],
];

const results = [];
for (const [name, cmd, args, needs] of steps) {
  if (needs && !built(needs)) {
    results.push([name, "not built yet"]);
    continue;
  }
  console.log(`\n=== ${name} ===`);
  const run = spawnSync(cmd, args, { stdio: "inherit", env: { ...process.env, VITE_CONFIG_NATIVE_IGNORE_WARNING: "true" } });
  results.push([name, run.status === 0 ? "pass" : "FAIL"]);
  if (run.status !== 0) break;
}

console.log("\n=== verify summary ===");
for (const [name, status] of results) console.log(`${status.padEnd(14)} ${name}`);
const failed = results.some(([, s]) => s === "FAIL") || results.length < steps.length;
if (results.some(([, s]) => s === "not built yet")) console.log("\nSteps marked \"not built yet\" are NOT verified.");
console.log(failed ? "\nVERIFY FAILED" : "\nVERIFY PASSED");
process.exit(failed ? 1 : 0);
