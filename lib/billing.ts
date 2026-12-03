import {localeDetails,type AppLocale} from "@/i18n/locales";
import {currencyExponent} from "@/lib/currency-contract";

/** "2026-06-15" → "Jun 15, 2026" (a calendar date, no timezone shift). */
export function formatCalendarDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** e.g. formatMoney(4500, "USD") → "$45.00" */
export function formatMoney(minor: number, currency = "USD",locale:AppLocale="en",pinnedExponent?:0|2|3): string {
  const exponent=pinnedExponent??currencyExponent(currency);
  if(exponent===null)throw new RangeError("Unsupported currency");
  const formatter = new Intl.NumberFormat(localeDetails[locale].intl, {
    style: "currency",
    currency,minimumFractionDigits:exponent,maximumFractionDigits:exponent,
  });
  return formatter.format(minor / 10 ** exponent);
}

/** Parse a dollars string like "45" or "45.00" into cents. */
export function dollarsToCents(value: string | number): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return null;
    return Math.round(value * 100);
  }
  const trimmed = value.trim().replace(/^\$/, "");
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function centsToDollarsInput(cents: number | null | undefined): string {
  if (cents == null) return "";
  return (cents / 100).toFixed(2);
}

/**
 * Default date range pre-filled in Generate invoices.
 * monthly → previous full calendar month (typical “bill last month” workflow).
 * manual → 1st of current month through today (handy for mid-month / testing).
 * Teacher can always edit the dates before previewing.
 */
export function defaultInvoicePeriod(
  todayLocal: string, // YYYY-MM-DD
  cadence: "monthly" | "manual"
): { start: string; end: string } {
  const [y, m, d] = todayLocal.split("-").map(Number);
  if (cadence === "manual") {
    const start = `${y}-${String(m).padStart(2, "0")}-01`;
    return { start, end: todayLocal };
  }
  const prevMonth = m === 1 ? 12 : m - 1;
  const prevYear = m === 1 ? y - 1 : y;
  const start = `${prevYear}-${String(prevMonth).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  const end = `${prevYear}-${String(prevMonth).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  void d;
  return { start, end };
}

/** Mask a secret for display: sk_live_…abcd */
export function maskSecret(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.length <= 8) return "••••••••";
  return `${value.slice(0, 7)}…${value.slice(-4)}`;
}

/**
 * Reject Stripe test/sandbox keys so teachers don't accidentally collect
 * real payments against a test account. Empty/null is allowed (not configured).
 * Returns an error message, or null when ok.
 */
export function validateLiveStripeKeys(opts: {
  secretKey?: string | null;
  publishableKey?: string | null;
}): string | null {
  const secret = opts.secretKey?.trim() || null;
  const publishable = opts.publishableKey?.trim() || null;

  if (secret) {
    if (secret.startsWith("sk_test_")) {
      return "Test/sandbox Stripe secret keys are not accepted. Paste a live Standard secret key (sk_live_…).";
    }
    if (secret.startsWith("rk_")) {
      return "Restricted keys (rk_…) are not used for studio tuition. Paste your Standard secret key (sk_live_…) from Developers → API keys.";
    }
    if (!secret.startsWith("sk_live_")) {
      return "Secret key must be a live Standard key starting with sk_live_.";
    }
  }
  if (publishable) {
    if (publishable.startsWith("pk_test_")) {
      return "Test/sandbox Stripe publishable keys are not accepted. Paste a live publishable key (pk_live_…).";
    }
    if (!publishable.startsWith("pk_live_")) {
      return "Publishable key must be a live Standard key starting with pk_live_.";
    }
  }
  return null;
}

export interface StripeKeyStatus {
  secretConfigured: boolean;
  secretMasked: string | null;
  publishableConfigured: boolean;
  publishableMasked: string | null;
  webhookConfigured: boolean;
  webhookMasked: string | null;
}

/** Build masked Stripe key status from a full policy (safe for client props). */
export function stripeStatusFromPolicy(policy: {
  stripe_secret_key: string | null;
  stripe_publishable_key: string | null;
  stripe_webhook_secret: string | null;
}): StripeKeyStatus {
  return {
    secretConfigured: !!policy.stripe_secret_key,
    secretMasked: maskSecret(policy.stripe_secret_key),
    publishableConfigured: !!policy.stripe_publishable_key,
    publishableMasked: maskSecret(policy.stripe_publishable_key),
    webhookConfigured: !!policy.stripe_webhook_secret,
    webhookMasked: maskSecret(policy.stripe_webhook_secret),
  };
}
