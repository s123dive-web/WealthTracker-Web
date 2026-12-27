// S2: the scan catches each N2 pattern. Patterns are assembled from parts so this file stays clean.
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script without types
import { scanText } from "../../scripts/scan-secrets.mjs";

const scan = scanText as (file: string, text: string) => string[];
const keyField = ["private", "key"].join("_");
const pem = ["-----BEGIN", "PRIVATE", "KEY-----"].join(" ");
const email = ["someone", "gmail.com"].join("@");
const sheetUrl = ["https://docs.google.com/spreadsheets", "d", "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdEFGH"].join("/");

describe("S2 secret scan", () => {
  it("passes clean text", () => {
    expect(scan("src/a.ts", "const a = 1;\n// nothing here")).toEqual([]);
  });
  it("flags each pattern with file and line", () => {
    expect(scan("a.json", `{\n"${keyField}": "x"}`)).toEqual(["a.json:2: service-account key field"]);
    expect(scan("a.pem", pem)).toEqual(["a.pem:1: PEM key header"]);
    expect(scan("notes.md", sheetUrl)).toEqual(["notes.md:1: Google Sheet ID"]);
    expect(scan("README.md", `mail ${email}`)).toEqual(["README.md:1: email address"]);
  });
  it("allows placeholder addresses in docs/setup.md only", () => {
    const placeholder = ["you", "example.com"].join("@");
    expect(scan("docs/setup.md", placeholder)).toEqual([]);
    expect(scan("docs/other.md", placeholder)).toEqual(["docs/other.md:1: email address"]);
    expect(scan("docs/setup.md", email)).toEqual(["docs/setup.md:1: email address"]);
  });
  it("allows the specification's own rule line, and only that line", () => {
    const rule = `- Scan patterns for S2: "${keyField}"`;
    expect(scan("CLAUDE.md", rule)).toEqual([]);
    expect(scan("docs/prompt.md", rule)).toEqual([]);
    expect(scan("README.md", rule)).toHaveLength(1);
    expect(scan("CLAUDE.md", `key: ${keyField}`)).toHaveLength(1);
  });
});
