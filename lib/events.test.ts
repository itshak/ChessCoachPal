import { describe, expect, it } from "vitest";
import {
  formatEventDateKey,
  formatEventWhen,
  isEventReminderDay,
  validateEventEndAfterStart,fromEventLocalValue,toEventLocalValue,
} from "@/lib/events";

const CHICAGO = "America/Chicago";
const TOKYO = "Asia/Tokyo";

describe("formatEventDateKey", () => {
  it("uses the studio timezone, not UTC", () => {
    // 10 PM Chicago July 11 = 03:00 UTC July 12
    expect(formatEventDateKey("2026-07-12T03:00:00.000Z", CHICAGO)).toBe(
      "2026-07-11"
    );
  });
});

describe("isEventReminderDay", () => {
  it("is true on the studio-local day before the event", () => {
    // Event: Saturday July 12, 2026 at 3 PM Chicago (20:00 UTC)
    const startsAt = "2026-07-12T20:00:00.000Z";
    // Friday July 11, noon Chicago
    const fridayNoon = new Date("2026-07-11T17:00:00.000Z");
    expect(isEventReminderDay(startsAt, CHICAGO, fridayNoon)).toBe(true);
  });

  it("is false on the event day itself", () => {
    const startsAt = "2026-07-12T20:00:00.000Z";
    const saturdayMorning = new Date("2026-07-12T14:00:00.000Z");
    expect(isEventReminderDay(startsAt, CHICAGO, saturdayMorning)).toBe(false);
  });

  it("is false two days before", () => {
    const startsAt = "2026-07-12T20:00:00.000Z";
    const thursday = new Date("2026-07-10T17:00:00.000Z");
    expect(isEventReminderDay(startsAt, CHICAGO, thursday)).toBe(false);
  });

  it("respects timezone when UTC date differs from local date", () => {
    // 3 PM Chicago July 12 = 5 AM Tokyo July 13
    const startsAt = "2026-07-12T20:00:00.000Z";
    // Saturday morning Chicago (= Saturday evening Tokyo) is the event day
    // in Chicago, but still the day before in Tokyo.
    const saturdayChicagoMorning = new Date("2026-07-12T14:00:00.000Z");
    expect(isEventReminderDay(startsAt, CHICAGO, saturdayChicagoMorning)).toBe(
      false
    );
    expect(isEventReminderDay(startsAt, TOKYO, saturdayChicagoMorning)).toBe(
      true
    );
  });

  it("handles late-evening 'now' still on the reminder calendar day", () => {
    const startsAt = "2026-07-12T20:00:00.000Z";
    // Friday 11:30 PM Chicago = Saturday 04:30 UTC
    const lateFriday = new Date("2026-07-12T04:30:00.000Z");
    expect(isEventReminderDay(startsAt, CHICAGO, lateFriday)).toBe(true);
  });
});

describe("validateEventEndAfterStart", () => {
  it("allows missing end", () => {
    expect(validateEventEndAfterStart("2026-07-12T20:00:00.000Z", null)).toBe(
      null
    );
  });

  it("rejects end before or equal to start", () => {
    expect(
      validateEventEndAfterStart(
        "2026-07-12T20:00:00.000Z",
        "2026-07-12T19:00:00.000Z"
      )
    ).toMatch(/after/i);
  });
});

describe("event human formatting by teacher interface language",()=>{
  it("preserves the established English default and localizes Hebrew and Russian",()=>{
    const starts="2026-07-12T20:00:00.000Z";
    const english=formatEventWhen(starts,null,CHICAGO);
    const hebrew=formatEventWhen(starts,null,CHICAGO,"he");
    const russian=formatEventWhen(starts,null,CHICAGO,"ru");
    expect(english).toContain(" at ");
    expect(hebrew).toMatch(/[\u0590-\u05ff]/);
    expect(russian).toMatch(/[\u0400-\u04ff]/);
    expect(hebrew).not.toContain(" at ");
    expect(english).not.toEqual(hebrew);
  });
  it("renders localized start/end without changing the actual timezone",()=>{
    const start="2026-07-12T20:00:00.000Z",end="2026-07-12T21:30:00.000Z";
    const he=formatEventWhen(start,end,CHICAGO,"he");
    const ru=formatEventWhen(start,end,CHICAGO,"ru");
    expect(he).toContain("15:00");
    expect(ru).toContain("15:00");
    expect(he).toContain("16:30");
    expect(ru).toContain("16:30");
  });
});


describe("explicit event editor timezone",()=>{
 const zone="Asia/Jerusalem";
 it("roundtrips displayed Israel wall time and retains unchanged seconds",()=>{
  const original="2027-01-23T09:00:37.500Z";
  expect(toEventLocalValue(original,zone)).toBe("2027-01-23T11:00");
  expect(fromEventLocalValue("2027-01-23T11:00",zone,original)).toBe(original);
  expect(fromEventLocalValue("2027-01-23T14:30",zone,original)).toBe("2027-01-23T12:30:00.000Z");
 });
 it("rejects new DST gaps/folds and preserves both unchanged fold instants",()=>{
  expect(()=>fromEventLocalValue("2027-03-26T02:30",zone)).toThrow(/does not exist/);
  expect(()=>fromEventLocalValue("2027-10-31T01:30",zone)).toThrow(/occurs twice/);
  for(const original of ["2027-10-30T22:30:12.000Z","2027-10-30T23:30:47.000Z"]){
   expect(toEventLocalValue(original,zone)).toBe("2027-10-31T01:30");
   expect(fromEventLocalValue("2027-10-31T01:30",zone,original)).toBe(original);
  }
 });
});
