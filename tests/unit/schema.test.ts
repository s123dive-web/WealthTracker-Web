import { describe, expect, it } from "vitest";
import { isRowId, newRowId, TABS, TAB_KEYS, validateRow } from "../../src/money";

describe("row IDs (N4)", () => {
  it("new IDs are 9 characters, lowercase letters and digits, first character a letter", () => {
    for (let i = 0; i < 500; i++) expect(newRowId()).toMatch(/^[a-z][a-z0-9]{8}$/);
    expect(newRowId(() => 0)).toBe("aaaaaaaaa");
    expect(newRowId(() => 0.999999)).toBe("z99999999");
  });
  it("isRowId", () => {
    expect(isRowId("acc000001")).toBe(true);
    for (const bad of ["Acc000001", "acc00001", "acc0000011", "1cc000001", "acc-00001", 123456789, null]) expect(isRowId(bad)).toBe(false);
  });
});

describe("schema", () => {
  it("no writable column is also a calc column, and slugs are unique", () => {
    for (const key of TAB_KEYS) {
      const writable = TABS[key].fields.map((f) => f.header);
      expect(writable.filter((h) => TABS[key].calcHeaders.includes(h))).toEqual([]);
      expect(new Set(writable).size).toBe(writable.length);
    }
    expect(new Set(TAB_KEYS.map((k) => TABS[k].slug)).size).toBe(TAB_KEYS.length);
  });
  it("validateRow trims text and returns only the tab's own fields", () => {
    const result = validateRow("personalLoans", { id: "per0000zz", person: "  Person Y ", type: "", relation: "", taken: 10.5, given: 0, comment: "" }, "2026-12-27");
    expect(result).toEqual({ ok: true, value: { id: "per0000zz", person: "Person Y", type: "", relation: "", taken: 10.5, given: 0, comment: "" } });
  });
  it("validateRow refuses arrays, null and text", () => {
    for (const bad of [[], null, "row", 5]) expect(validateRow("metals", bad, "2026-12-27").ok).toBe(false);
  });
});
