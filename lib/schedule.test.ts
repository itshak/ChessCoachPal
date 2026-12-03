import { describe, it, expect } from "vitest";
import {
  zonedTimeToUtc,
  toLocalDateString,
  dayOfWeek,
  addDays,
  startOfWeek,
  isDateString,
  nextWeekdayOnOrAfter,
  formatLessonTime,
  formatLessonDate,
  oneToOne,
} from "@/lib/schedule";

// America/Chicago in 2026: CST (UTC-6) until March 8, CDT (UTC-5) until Nov 1.
const CHICAGO = "America/Chicago";

describe("zonedTimeToUtc", () => {
  it("converts winter (CST, UTC-6) wall-clock time", () => {
    expect(zonedTimeToUtc("2026-01-13", "16:00", CHICAGO).toISOString()).toBe(
      "2026-01-13T22:00:00.000Z"
    );
  });

  it("converts summer (CDT, UTC-5) wall-clock time", () => {
    expect(zonedTimeToUtc("2026-07-07", "16:00", CHICAGO).toISOString()).toBe(
      "2026-07-07T21:00:00.000Z"
    );
  });

  it("handles the spring-forward day itself (Mar 8, 2026)", () => {
    // 16:00 local on the transition day is already CDT
    expect(zonedTimeToUtc("2026-03-08", "16:00", CHICAGO).toISOString()).toBe(
      "2026-03-08T21:00:00.000Z"
    );
  });

  it("handles the fall-back day itself (Nov 1, 2026)", () => {
    // 16:00 local on the transition day is already CST again
    expect(zonedTimeToUtc("2026-11-01", "16:00", CHICAGO).toISOString()).toBe(
      "2026-11-01T22:00:00.000Z"
    );
  });

  it("resolves DST folds deterministically and never moves recurring gap times backwards", () => {
    // The first 01:30 during fall-back, not the repeated second occurrence.
    expect(zonedTimeToUtc("2026-11-01", "01:30", CHICAGO).toISOString()).toBe(
      "2026-11-01T06:30:00.000Z"
    );
    // 02:30 never exists in Chicago on the spring-forward Sunday.
    // Recurring slots advance through the missing hour to 03:30 local.
    expect(zonedTimeToUtc("2026-03-08", "02:30", CHICAGO).toISOString()).toBe(
      "2026-03-08T08:30:00.000Z"
    );
    // Explicit lesson creation/rescheduling must not silently change the time.
    expect(() => zonedTimeToUtc("2026-03-08", "02:30", CHICAGO, "reject"))
      .toThrow(/does not exist/);
  });

  it("preserves nonzero seconds and rejects invalid local clock values", () => {
    expect(zonedTimeToUtc("2026-01-13", "16:00:45", CHICAGO).toISOString()).toBe(
      "2026-01-13T22:00:45.000Z"
    );
    expect(() => zonedTimeToUtc("2026-07-07", "25:70", CHICAGO)).toThrow();
    expect(() => zonedTimeToUtc("2026-02-30", "16:00", CHICAGO)).toThrow();
  });
});

describe("toLocalDateString", () => {
  it("reports the studio-local date, not the UTC date", () => {
    // 9 PM Chicago on July 8 is 2 AM UTC on July 9 — the classic
    // "materialized tomorrow's lesson" bug this helper exists to prevent.
    const usEvening = new Date("2026-07-09T02:00:00Z");
    expect(toLocalDateString(usEvening, CHICAGO)).toBe("2026-07-08");
  });

  it("matches UTC when the instant is midday", () => {
    expect(toLocalDateString(new Date("2026-07-08T17:00:00Z"), CHICAGO)).toBe(
      "2026-07-08"
    );
  });
});

describe("date string helpers", () => {
  it("dayOfWeek: 2026-07-08 is a Wednesday", () => {
    expect(dayOfWeek("2026-07-08")).toBe(3);
  });

  it("addDays rolls over months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29"); // leap year
  });

  it("startOfWeek returns the containing Sunday", () => {
    expect(startOfWeek("2026-07-08")).toBe("2026-07-05");
    expect(startOfWeek("2026-07-05")).toBe("2026-07-05"); // already Sunday
  });
});

describe("isDateString", () => {
  it("accepts real calendar dates", () => {
    expect(isDateString("2026-09-30")).toBe(true);
    expect(isDateString("2028-02-29")).toBe(true);
  });

  it("rejects malformed or impossible dates", () => {
    expect(isDateString("2026-02-30")).toBe(false);
    expect(isDateString("2026-9-30")).toBe(false);
    expect(isDateString("")).toBe(false);
    expect(isDateString(undefined)).toBe(false);
  });
});

describe("nextWeekdayOnOrAfter", () => {
  it("returns the same date when it already falls on the weekday", () => {
    // 2026-09-29 is a Tuesday
    expect(nextWeekdayOnOrAfter("2026-09-29", 2)).toBe("2026-09-29");
  });

  it("rolls forward to the upcoming weekday", () => {
    // Wednesday → next Tuesday, across a month boundary
    expect(nextWeekdayOnOrAfter("2026-09-30", 2)).toBe("2026-10-06");
    expect(nextWeekdayOnOrAfter("2026-09-30", 4)).toBe("2026-10-01");
  });
});

describe("display formatting", () => {
  // These strings render on both server and client; they must be stable
  // (regular spaces, en-US shapes) or React hydration breaks.
  it("formats lesson time in the studio timezone", () => {
    expect(formatLessonTime("2026-07-07T21:00:00.000Z", CHICAGO)).toBe("4:00 PM");
    expect(formatLessonTime("2026-01-13T22:00:00.000Z", CHICAGO)).toBe("4:00 PM");
  });

  it("formats lesson dates short and long", () => {
    expect(formatLessonDate("2026-07-07T21:00:00.000Z", CHICAGO)).toBe("Tue, Jul 7");
    expect(formatLessonDate("2026-07-07T21:00:00.000Z", CHICAGO, "long")).toBe(
      "Tuesday, July 7"
    );
  });
});

describe("oneToOne", () => {
  it("normalizes PostgREST embeds", () => {
    expect(oneToOne({ status: "attended" })).toEqual({ status: "attended" });
    expect(oneToOne([{ status: "attended" }])).toEqual({ status: "attended" });
    expect(oneToOne([])).toBeNull();
    expect(oneToOne(null)).toBeNull();
    expect(oneToOne(undefined)).toBeNull();
  });
});
