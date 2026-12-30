import {utcToWorkplaceLocal,workplaceLocalToUtc} from "@/lib/coaching-time";
import {
  addDays,
  formatLessonDate,
  formatLessonTime,
  toLocalDateString,
} from "@/lib/schedule";

/**
 * Human-readable when for an event in the studio timezone.
 * e.g. "Saturday, July 12, 2026 at 3:00 PM"
 * or with end: "Saturday, July 12, 2026 · 3:00–4:30 PM"
 */
export function formatEventWhen(
  startsAt: string,
  endsAt: string | null | undefined,
  timezone: string,
  locale: "en"|"he"|"ru"="en"
): string {
  if(locale!=="en") {
    const dateTime=(iso:string)=>new Intl.DateTimeFormat(locale,{
      timeZone:timezone,dateStyle:"full",timeStyle:"short"
    }).format(new Date(iso));
    if(!endsAt)return dateTime(startsAt);
    const sameDay=formatEventDateKey(startsAt,timezone)===formatEventDateKey(endsAt,timezone);
    if(!sameDay)return dateTime(startsAt)+" – "+dateTime(endsAt);
    const date=new Intl.DateTimeFormat(locale,{timeZone:timezone,dateStyle:"full"})
      .format(new Date(startsAt));
    const time=(iso:string)=>new Intl.DateTimeFormat(locale,{timeZone:timezone,
      hour:"2-digit",minute:"2-digit"}).format(new Date(iso));
    return date+" · "+time(startsAt)+"–"+time(endsAt);
  }
  const date = formatEventDate(startsAt, timezone);
  const startTime = formatLessonTime(startsAt, timezone);

  if (!endsAt) {
    return `${date} at ${startTime}`;
  }

  const endTime = formatLessonTime(endsAt, timezone);
  const sameDay =
    formatEventDateKey(startsAt, timezone) ===
    formatEventDateKey(endsAt, timezone);

  if (sameDay) {
    return `${date} · ${startTime}–${endTime}`;
  }

  return `${date} at ${startTime} – ${formatEventDate(endsAt, timezone)} at ${endTime}`;
}

/** e.g. "Saturday, July 12, 2026" */
export function formatEventDate(iso: string, timezone: string): string {
  const base = formatLessonDate(iso, timezone, "long");
  const year = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
  }).format(new Date(iso));
  return `${base}, ${year}`;
}

/** YYYY-MM-DD in the given IANA timezone (for calendar day grouping). */
export function formatEventDateKey(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/**
 * True when `now` falls on the studio-local calendar day before the event's
 * local start date (used by the daily reminder cron).
 */
export function isEventReminderDay(
  startsAt: string,
  timezone: string,
  now: Date = new Date()
): boolean {
  const eventLocalDate = formatEventDateKey(startsAt, timezone);
  const todayLocal = toLocalDateString(now, timezone);
  return todayLocal === addDays(eventLocalDate, -1);
}

/** Event editors use the same explicit teacher display timezone as the
 * event list/detail, never an incidental server/browser timezone. */
export function toEventLocalValue(iso:string,timezone:string):string{
 return utcToWorkplaceLocal(iso,timezone);
}

/** Preserve an unchanged displayed minute exactly (including original seconds
 * and either occurrence of a DST fold). New/changed times must be unique. */
export function fromEventLocalValue(value:string,timezone:string,original?:string|null):string{
 if(original&&toEventLocalValue(original,timezone)===value)return original;
 return workplaceLocalToUtc(value,timezone);
}

export function eventZoneLabel(instant:string,timezone:string,locale:string):string{
 return new Intl.DateTimeFormat(locale,{timeZone:timezone,timeZoneName:"longGeneric",hour:"numeric"})
  .formatToParts(new Date(instant)).find(p=>p.type==="timeZoneName")?.value??timezone;
}

/**
 * When endsAt is set, it must be strictly after startsAt.
 * Returns an error message or null if valid / no end time.
 */
export function validateEventEndAfterStart(
  startsAt: string,
  endsAt: string | null | undefined
): string | null {
  if (!endsAt?.trim()) return null;
  const startMs = Date.parse(startsAt);
  const endMs = Date.parse(endsAt);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return null;
  if (endMs <= startMs) {
    return "End time must be after the start time";
  }
  return null;
}
