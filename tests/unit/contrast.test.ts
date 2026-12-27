// N6: text contrast of at least 4.5:1. Reads the colour set straight from the one stylesheet.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../src/ui/styles.css", import.meta.url), "utf8");
const colour = (name: string): string => {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!match) throw new Error(`colour --${name} is not defined in styles.css`);
  return match[1]!;
};

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// [text colour, background colour] for every pairing the stylesheet uses.
const TEXT_PAIRS: [string, string][] = [
  ["ink", "bg"], ["ink", "surface"], ["muted", "bg"], ["muted", "surface"],
  ["accent", "surface"], ["accent", "bg"], ["accent", "accent-soft"], ["accent-ink", "accent"],
  ["positive", "surface"], ["positive", "bg"], ["negative", "surface"], ["negative", "bg"], ["negative", "error-bg"], ["surface", "negative"],
  ["warn-ink", "warn-bg"], ["ink", "error-bg"], ["ink", "ok-bg"], ["ink", "accent-soft"],
];
// Shapes that carry meaning (chart marks, control borders, focus ring) need 3:1.
const SHAPE_PAIRS: [string, string][] = [
  ["chart-1", "surface"], ["positive", "surface"], ["negative", "surface"], ["muted", "surface"], ["muted", "bg"], ["ink", "surface"], ["warn-line", "warn-bg"],
];

describe("contrast of the colour set", () => {
  for (const [text, background] of TEXT_PAIRS) {
    it(`text ${text} on ${background} is at least 4.5:1`, () => {
      expect(ratio(colour(text), colour(background))).toBeGreaterThanOrEqual(4.5);
    });
  }
  for (const [shape, background] of SHAPE_PAIRS) {
    it(`shape ${shape} on ${background} is at least 3:1`, () => {
      expect(ratio(colour(shape), colour(background))).toBeGreaterThanOrEqual(3);
    });
  }
  it("knows black on white is 21:1", () => {
    expect(ratio("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });
  it("the stylesheet uses no colour outside the set, and no external font or address", () => {
    const body = css.slice(css.indexOf("}") + 1); // everything after the :root block
    const stray = (body.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).filter((c) => !["#e3e6eb", "#eef0f3", "#ffffff"].includes(c.toLowerCase()));
    expect(stray).toEqual([]);
    expect(css).not.toMatch(/url\(|@import|@font-face|https?:/);
  });
});
