import { describe, expect, it } from "vitest";
import { timeWithin } from "@/core/model/script";

const at = (day: number, hours: number, minutes: number, seconds = 0, ms = 0) =>
  new Date(2026, 11, day, hours, minutes, seconds, ms).getTime();

describe("the time of a script from DevTools", () => {
  it("falls inside the session", () => {
    const start = at(23, 14, 0, 0, 400);
    const end = at(23, 14, 30);
    expect(timeWithin("14:10:05", start, end)).toBe(at(23, 14, 10, 5));
    expect(timeWithin("14:10", start, end)).toBe(at(23, 14, 10));
    expect(timeWithin("14:00:00", start, end)).toBe(start);
    expect(timeWithin("13:59:59", start, end)).toBeNull();
    expect(timeWithin("14:30:01", start, end)).toBeNull();
    expect(timeWithin("", start, end)).toBeNull();
  });

  it("finds the right day when the session crosses midnight", () => {
    const start = at(23, 23, 50);
    const end = at(24, 0, 10);
    expect(timeWithin("23:55:00", start, end)).toBe(at(23, 23, 55));
    expect(timeWithin("00:05:00", start, end)).toBe(at(24, 0, 5));
    expect(timeWithin("12:00:00", start, end)).toBeNull();
  });
});
