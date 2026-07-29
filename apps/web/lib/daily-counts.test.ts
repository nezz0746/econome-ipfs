import { describe, expect, it } from "vitest";

import { buildDailyCounts, type DayCount } from "./daily-counts";

// Fixed "today" for determinism — no reliance on the real clock.
const TODAY = new Date("2026-07-29T12:34:56Z");

describe("buildDailyCounts", () => {
  it("returns exactly `days` buckets, oldest first", () => {
    const result = buildDailyCounts([], TODAY, 30);
    expect(result).toHaveLength(30);
    expect(result[0]?.date).toBe("2026-06-30");
    expect(result[29]?.date).toBe("2026-07-29");
  });

  it("zero-fills gaps in a sparse input", () => {
    const rows: DayCount[] = [{ date: "2026-07-15", count: 5 }];
    const result = buildDailyCounts(rows, TODAY, 30);
    expect(result).toHaveLength(30);
    const byDate = new Map(result.map((r) => [r.date, r.count]));
    expect(byDate.get("2026-07-15")).toBe(5);
    expect(byDate.get("2026-07-14")).toBe(0);
    expect(byDate.get("2026-07-16")).toBe(0);
  });

  it("places a row on `today` and a row on the window's first day correctly", () => {
    const rows: DayCount[] = [
      { date: "2026-07-29", count: 3 }, // today
      { date: "2026-06-30", count: 7 }, // window's first day (30 days incl. today)
    ];
    const result = buildDailyCounts(rows, TODAY, 30);
    expect(result[0]).toEqual({ date: "2026-06-30", count: 7 });
    expect(result[29]).toEqual({ date: "2026-07-29", count: 3 });
  });

  it("excludes a row older than the window", () => {
    const rows: DayCount[] = [{ date: "2026-06-29", count: 99 }];
    const result = buildDailyCounts(rows, TODAY, 30);
    const byDate = new Map(result.map((r) => [r.date, r.count]));
    expect(byDate.has("2026-06-29")).toBe(false);
    expect(result.every((r) => r.count === 0)).toBe(true);
  });

  it("returns all zeros for empty input", () => {
    const result = buildDailyCounts([], TODAY, 30);
    expect(result.every((r) => r.count === 0)).toBe(true);
    expect(result).toHaveLength(30);
  });

  it("is deterministic given a fixed `today`", () => {
    const a = buildDailyCounts([{ date: "2026-07-01", count: 1 }], TODAY, 30);
    const b = buildDailyCounts([{ date: "2026-07-01", count: 1 }], TODAY, 30);
    expect(a).toEqual(b);
  });

  it("supports a custom window size", () => {
    const result = buildDailyCounts([], TODAY, 7);
    expect(result).toHaveLength(7);
    expect(result[0]?.date).toBe("2026-07-23");
    expect(result[6]?.date).toBe("2026-07-29");
  });
});
