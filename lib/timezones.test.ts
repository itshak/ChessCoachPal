import {describe,it,expect} from "vitest";
import {timezoneSelectOptions,isValidTimezone} from "./timezones";

describe("account timezone catalog",()=>{
  it("includes all runtime ICU zones, UTC, common aliases and the saved zone",()=>{
    const options=timezoneSelectOptions("US/Eastern");
    expect(options.length).toBeGreaterThan(400);
    expect(options).toEqual(expect.arrayContaining([...Intl.supportedValuesOf("timeZone"),"UTC","Asia/Jerusalem","US/Eastern","Pacific/Auckland","Africa/Johannesburg"]));
    expect(new Set(options).size).toBe(options.length);
    expect(options.every(isValidTimezone)).toBe(true);
  });
});
