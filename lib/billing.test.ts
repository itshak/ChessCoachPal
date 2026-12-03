import {describe,it,expect} from "vitest";
import {formatMoney,dollarsToCents,centsToDollarsInput,defaultInvoicePeriod,maskSecret,validateLiveStripeKeys} from "@/lib/billing";

describe("money helpers", () => {
  it("formats cents as currency", () => {
    expect(formatMoney(4500, "USD")).toBe("$45.00");
    expect(formatMoney(0, "USD")).toBe("$0.00");
  });

  it("formats zero and three decimal currencies in native minor units", () => {
    expect(formatMoney(4500, "JPY")).toBe(new Intl.NumberFormat("en-US",{style:"currency",currency:"JPY"}).format(4500));
    expect(formatMoney(4500, "KWD")).toBe(new Intl.NumberFormat("en-US",{style:"currency",currency:"KWD"}).format(4.5));
  });

  it("parses dollars to cents", () => {
    expect(dollarsToCents("45")).toBe(4500);
    expect(dollarsToCents("45.50")).toBe(4550);
    expect(dollarsToCents("$40")).toBe(4000);
    expect(dollarsToCents("")).toBeNull();
    expect(dollarsToCents("-5")).toBeNull();
  });

  it("round-trips cents to dollars input", () => {
    expect(centsToDollarsInput(4500)).toBe("45.00");
    expect(centsToDollarsInput(null)).toBe("");
  });
});

describe("defaultInvoicePeriod", () => {
  it("returns the previous calendar month for monthly cadence", () => {
    expect(defaultInvoicePeriod("2026-07-10", "monthly")).toEqual({
      start: "2026-06-01",
      end: "2026-06-30",
    });
    expect(defaultInvoicePeriod("2026-01-05", "monthly")).toEqual({
      start: "2025-12-01",
      end: "2025-12-31",
    });
  });

  it("returns month-to-date for manual cadence", () => {
    expect(defaultInvoicePeriod("2026-07-10", "manual")).toEqual({
      start: "2026-07-01",
      end: "2026-07-10",
    });
  });
});

describe("maskSecret", () => {
  // Build fake keys at runtime so GitHub push protection does not treat
  // literal sk_live_… strings in source as secrets.
  const fakeLiveSecret = ["sk", "live", "abcdefghijklmnopqrstuvwxyz"].join("_");

  it("masks long secrets", () => {
    expect(maskSecret(fakeLiveSecret)).toBe("sk_live…wxyz");
  });

  it("handles empty", () => {
    expect(maskSecret(null)).toBeNull();
    expect(maskSecret("short")).toBe("••••••••");
  });
});

describe("validateLiveStripeKeys", () => {
  const liveSecret = ["sk", "live", "abc"].join("_");
  const livePublishable = ["pk", "live", "xyz"].join("_");
  const testSecret = ["sk", "test", "abc"].join("_");
  const testPublishable = ["pk", "test", "xyz"].join("_");
  const restrictedSecret = ["rk", "live", "abc"].join("_");

  it("accepts live keys and empty values", () => {
    expect(
      validateLiveStripeKeys({
        secretKey: liveSecret,
        publishableKey: livePublishable,
      })
    ).toBeNull();
    expect(validateLiveStripeKeys({})).toBeNull();
    expect(
      validateLiveStripeKeys({ secretKey: null, publishableKey: "" })
    ).toBeNull();
  });

  it("rejects test keys", () => {
    expect(validateLiveStripeKeys({ secretKey: testSecret })).toMatch(
      /Test\/sandbox/
    );
    expect(
      validateLiveStripeKeys({ publishableKey: testPublishable })
    ).toMatch(/Test\/sandbox/);
  });

  it("rejects restricted keys", () => {
    expect(validateLiveStripeKeys({ secretKey: restrictedSecret })).toMatch(
      /Restricted/
    );
  });

  it("rejects keys that are not live-prefixed", () => {
    expect(validateLiveStripeKeys({ secretKey: "not_a_key" })).toMatch(
      /sk_live_/
    );
    expect(validateLiveStripeKeys({ publishableKey: "pk_abc" })).toMatch(
      /pk_live_/
    );
  });
});
