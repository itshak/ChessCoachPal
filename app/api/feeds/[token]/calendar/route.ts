import { NextRequest, NextResponse } from "next/server";
import type { EventAttributes } from "ics";
import { createServiceClient } from "@/lib/supabase/server";
import { getPolicy } from "@/lib/server/scheduling";
import {feedProjection,mergeFeedLessons} from "@/lib/server/calendar-feed-projection";
import {canonicalCalendarWindow} from "@/lib/server/canonical-calendar-read";
import { addDays, toLocalDateString } from "@/lib/schedule";
import { formatEventDateKey } from "@/lib/events";
import {
  lessonEvent,
  studioEvent,
  icsResponse,
  icsFilename,
} from "@/lib/calendar-feed";
import {
  rejectIfTokenLookupsBlocked,
  recordTokenLookupFailure,
} from "@/lib/server/token-guard";

/**
 * Read-only teacher schedule feed (webcal-subscribable): every lesson plus
 * studio events (recitals), cancelled lessons dropped. Token-based like the
 * family portal feed — service-role client + token lookup in application
 * code — behind the shared brute-force guard. UIDs are stable per lesson/
 * event so subscriptions stay current.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  const blocked = rejectIfTokenLookupsBlocked(req);
  if (blocked) return blocked;

  const supabase = createServiceClient();

  const { data: teacher } = await supabase
    .from("teachers")
    .select("id, display_name")
    .eq("calendar_token", token)
    .single();

  if (!teacher) {
    recordTokenLookupFailure(req);
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const policy = await getPolicy(supabase, teacher.id);
  const today = toLocalDateString(new Date(), policy.timezone);
  const from = addDays(today, -7);
  const to = addDays(today, 84);
  // Forecast first, then read persisted rows. Actual occurrence identities override projections.
  const projected=await feedProjection(supabase,token,false,from,to);
  const [lessons,eventsRes]=await Promise.all([
    canonicalCalendarWindow(supabase,teacher.id,from,to,policy.timezone),
    supabase.from("events")
      .select("id,title,location,starts_at,ends_at")
      .eq("teacher_id",teacher.id)
      .gte("starts_at",`${addDays(from,-1)}T00:00:00.000Z`)
      .lte("starts_at",`${addDays(to,2)}T00:00:00.000Z`)
      .order("starts_at"),
  ]);

  const calName = policy.business_name || "Lessons";

  const lessonEvents:EventAttributes[]=mergeFeedLessons(projected,lessons).map(l=>lessonEvent(l,calName,policy.lesson_label));
  // Revalidate token after the read to avoid responding after a rotation.
  const current=await supabase.from("teachers").select("id").eq("id",teacher.id).eq("calendar_token",token).maybeSingle();
  if(current.error||!current.data)return NextResponse.json({error:"Not found"},{status:404,headers:{"Cache-Control":"no-store"}});
  // The events window is padded by a day either side because starts_at is a
  // timestamp while `from`/`to` are studio-local dates; filter on the local
  // day, exactly as the Schedule week view does.
  const studioEvents: EventAttributes[] = (eventsRes.data ?? [])
    .filter((e) => {
      const day = formatEventDateKey(e.starts_at, policy.timezone);
      return day >= from && day <= to;
    })
    .map((e) => studioEvent(e, calName));

  const response=icsResponse(
    [...lessonEvents, ...studioEvents],
    icsFilename(teacher.display_name, "schedule")
  );
  response.headers.set("Cache-Control","no-store, private");
  response.headers.set("Referrer-Policy","no-referrer");
  return response;
}
