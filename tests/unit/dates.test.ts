import { describe, expect, it } from "vitest";
import { isAfter, isIsoDate, isoToSerial, serialToIso, todayIST } from "../../src/money";

describe("isIsoDate", () => {
  it("accepts 29 February only in leap years", () => {
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2000-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("1900-02-29")).toBe(false);
  });
  it("rejects other shapes", () => {
    for (const bad of ["", "2026-13-01", "2026-04-31", "26-01-01", "2026/01/01", "2026-1-1", "2026-01-01T00:00"]) {
      expect(isIsoDate(bad)).toBe(false);
    }
  });
});

describe("todayIST", () => {
  it("at 00:00 Asia/Kolkata it is already the new day", () => {
    expect(todayIST(new Date("2026-12-26T18:30:00Z"))).toBe("2026-12-27");
  });
  it("at 23:59 Asia/Kolkata it is still the same day", () => {
    expect(todayIST(new Date("2026-12-27T18:29:59Z"))).toBe("2026-12-27");
  });
  it("one second before midnight IST is the previous day", () => {
    expect(todayIST(new Date("2026-12-26T18:29:59Z"))).toBe("2026-12-26");
  });
  it("crosses a year end", () => {
    expect(todayIST(new Date("2026-12-31T18:30:00Z"))).toBe("2027-01-01");
  });
});

describe("serial-number dates", () => {
  it("converts known serials", () => {
    expect(serialToIso(1)).toBe("1899-12-31");
    expect(serialToIso(25569)).toBe("1970-01-01");
    expect(serialToIso(45351)).toBe("2024-02-29");
    expect(serialToIso(46383)).toBe("2026-12-27");
  });
  it("ignores the time of day", () => {
    expect(serialToIso(46383.99)).toBe("2026-12-27");
  });
  it("round-trips", () => {
    for (const iso of ["1990-01-01", "2024-02-29", "2026-12-27", "2022-03-31"]) {
      expect(serialToIso(isoToSerial(iso)!)).toBe(iso);
    }
  });
  it("returns null or empty for bad input", () => {
    expect(isoToSerial("2026-02-30")).toBeNull();
    expect(isoToSerial("")).toBeNull();
    expect(serialToIso(Number.NaN)).toBe("");
  });
});

describe("isAfter", () => {
  it("compares dates and never flags an empty date", () => {
    expect(isAfter("2026-12-28", "2026-12-27")).toBe(true);
    expect(isAfter("2026-12-27", "2026-12-27")).toBe(false);
    expect(isAfter("", "2026-12-27")).toBe(false);
    expect(isAfter("2026-12-27", "")).toBe(false);
  });
});
