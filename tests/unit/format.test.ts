import { describe, expect, it } from "vitest";
import { formatCompact, formatDate, formatINR, formatPct, formatRate, groupIndian } from "../../src/money";

describe("Indian digit grouping", () => {
  it("groups by 3 then by 2", () => {
    expect(groupIndian(0)).toBe("0");
    expect(groupIndian(999)).toBe("999");
    expect(groupIndian(1000)).toBe("1,000");
    expect(groupIndian(1234567)).toBe("12,34,567");
    expect(groupIndian(99_99_99_99_999)).toBe("99,99,99,99,999");
  });
});

describe("formatINR", () => {
  it("rounds to whole rupees only for display", () => {
    expect(formatINR(1234567.49)).toBe("₹12,34,567");
    expect(formatINR(1234567.5)).toBe("₹12,34,568");
  });
  it("shows negatives with a minus sign and never shows -₹0", () => {
    expect(formatINR(-1000)).toBe("-₹1,000");
    expect(formatINR(-0.4)).toBe("₹0");
  });
});

describe("formatCompact", () => {
  it("shows lakh and crore", () => {
    expect(formatCompact(689700)).toBe("₹6.90 lakh");
    expect(formatCompact(10927000)).toBe("₹1.09 crore");
    expect(formatCompact(-403000)).toBe("-₹4.03 lakh");
    expect(formatCompact(99999)).toBe("₹99,999");
  });
});

describe("formatPct and formatDate", () => {
  it("formats", () => {
    expect(formatPct(0.2)).toBe("20.0%");
    expect(formatPct(-1)).toBe("-100.0%");
    expect(formatDate("2024-02-29")).toBe("29 Feb 2024");
    expect(formatDate("")).toBe("");
  });
  it("formats a rate with grouping and its decimals", () => {
    expect(formatRate(10000)).toBe("₹10,000");
    expect(formatRate(125.5)).toBe("₹125.5");
    expect(formatRate(83.1234)).toBe("₹83.1234");
    expect(formatRate(120)).toBe("₹120");
  });
});
