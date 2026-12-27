// S2 scan. Fails when a tracked file holds a secret pattern from N2.
// The pattern words are assembled from parts so this file does not match itself.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const KEY_FIELD = ["private", "key"].join("_");
const PEM_HEADER = ["BEGIN", "PRIVATE", "KEY"].join(" ");

const patterns = [
  { name: "service-account key field", re: new RegExp(KEY_FIELD) },
  { name: "PEM key header", re: new RegExp(PEM_HEADER) },
  { name: "Google Sheet ID", re: /spreadsheets\/d\/[A-Za-z0-9_-]{20,}/ },
  // The address of a deployed bridge script (apps-script/Code.gs) is as sensitive as a Sheet ID.
  { name: "Apps Script deployment address", re: /macros\/s\/[A-Za-z0-9_-]{30,}/ },
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

// The specification's own rule text names the patterns. That one line is allowed in these two files only.
const RULE_LINE = /^- Scan patterns for S2: /;
const RULE_FILES = new Set(["CLAUDE.md", "docs/prompt.md"]);
// docs/setup.md may show placeholder addresses only.
const PLACEHOLDER_EMAIL = /@(example\.com|your-project-id\.iam\.gserviceaccount\.com)$/;
const BINARY = /\.(png|jpg|jpeg|gif|webp|ico|woff2?)$/i;

export function scanText(file, text) {
  const hits = [];
  text.split("\n").forEach((line, i) => {
    if (RULE_FILES.has(file) && RULE_LINE.test(line)) return;
    for (const { name, re } of patterns) if (re.test(line)) hits.push(`${file}:${i + 1}: ${name}`);
    for (const match of line.match(EMAIL) ?? []) {
      if (file === "docs/setup.md" && PLACEHOLDER_EMAIL.test(match)) continue;
      hits.push(`${file}:${i + 1}: email address`);
    }
  });
  return hits;
}

function main() {
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
    .split("\n")
    .filter((f) => f && !BINARY.test(f));
  const hits = files.flatMap((f) => {
    try {
      return scanText(f, readFileSync(f, "utf8"));
    } catch {
      return []; // deleted but still listed
    }
  });
  if (hits.length > 0) {
    console.error(`S2 scan FAILED: ${hits.length} hit(s)`);
    for (const h of hits) console.error(`  ${h}`);
    process.exit(1);
  }
  console.log(`S2 scan passed: ${files.length} files, 0 hits`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
