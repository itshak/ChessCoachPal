/* Predecessor-only seed fixture. Never imported by production. */
import {computeOccurrences,isDateString,type SlotRow} from "../../lib/schedule";
export type CanonicalSlot = SlotRow & { workplace_id?: string | null };
export type CalendarWorkplace = { id: string; timezone: string };
export type PlannedCanonicalOccurrence = {
  teacher_id: string;
  workplace_id: string;
  student_id: string;
  title: string;
  starts_at: string;
  duration_minutes: number;
  status: "scheduled";
  slot_id: string;
  slot_occurrence_date: string;
  local_timezone: string;
  is_home_visit: boolean;
  slot_rate_cents: number|null;
};

/**
 * Only scheduling intent is expanded. Occurrence identity is the original
 * (slot_id, slot_occurrence_date) pair, not the mutable UTC start instant.
 * A later movement must retain this pair to prevent duplicate lessons.
 */
export function planCanonicalOccurrences(
  teacherId: string,
  slots: readonly CanonicalSlot[],
  workplaces: readonly CalendarWorkplace[],
  fallbackWorkplaceId: string,
  fallbackTimezone: string,
  from: string,
  to: string,
): PlannedCanonicalOccurrence[] {
  if (!isDateString(from) || !isDateString(to) || from > to)
    throw new RangeError("Invalid canonical materialization date range");
  const span = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000;
  if (span > 366) throw new RangeError("Materialization must cover at most one year");
  const workById = new Map(workplaces.map(w => [w.id, w]));
  if (!workById.has(fallbackWorkplaceId))
    throw new Error("Teacher personal workplace is unavailable");

  const result: PlannedCanonicalOccurrence[] = [];
  const occupied = new Set<string>();
  for (const slot of slots) {
    if (slot.teacher_id !== teacherId) throw new Error("Cross-tenant calendar slot rejected");
    if (slot.duration_minutes < 15 || slot.duration_minutes > 480)
      throw new Error("Canonical lessons must last 15–480 minutes");
    const workplaceId = slot.workplace_id ?? fallbackWorkplaceId;
    const workplace = workById.get(workplaceId);
    if (!workplace) throw new Error("Unrecognized teacher workplace on recurring slot");
    const timezone = slot.workplace_id ? workplace.timezone : fallbackTimezone;
    for (const occurrence of computeOccurrences(slot, from, to, timezone)) {
      const key = slot.id + ":" + occurrence.lesson_date;
      if (occupied.has(key)) throw new Error("Duplicate slot/date in source inventory");
      occupied.add(key);
      result.push({
        teacher_id: teacherId,
        workplace_id: workplaceId,
        student_id: slot.student_id,
        title: "Private chess lesson",
        starts_at: occurrence.starts_at,
        duration_minutes: occurrence.duration_minutes,
        status: "scheduled",
        slot_id: slot.id,
        slot_occurrence_date: occurrence.lesson_date,
        local_timezone: timezone,
        is_home_visit: occurrence.is_home_visit,
        slot_rate_cents: slot.rate_cents ?? null,
      });
      if (result.length > 5000) throw new RangeError("Too many occurrences to materialize safely");
    }
  }
  return result;
}

