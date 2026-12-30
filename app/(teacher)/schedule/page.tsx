import {WorkspaceStart} from "@/components/ui/workspace-start";
import {Suspense} from "react";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {teacherRenderAuth,teacherRenderWorkplaceContext} from "@/lib/server/teacher-render-context";
import {WorkspaceViews} from "@/components/ui/workspace-views";
import {getLocale,getTranslations} from "next-intl/server";
import {getPolicy} from "@/lib/server/scheduling";
import {addDays,isDateString,toLocalDateString} from "@/lib/schedule";
import {formatEventDateKey} from "@/lib/events";
import {teacherCalendarProjection,mergeTeacherCalendar} from "@/lib/server/teacher-calendar-projection";
import {canonicalCalendarWindow} from "@/lib/server/canonical-calendar-read";
import {canonicalSlotsList} from "@/lib/server/canonical-slot-service";
import {canonicalMakeupCreditsList} from "@/lib/server/canonical-makeup-service";
import {workplaceCurrentStudentIds} from "@/lib/server/workplace-student-scope";
import {calendarDateRangeLabel} from "@/lib/calendar-display";
import {calendarRange,calendarView} from "@/components/teacher/schedule/calendar-view";
import {CanonicalScheduleBoard} from "@/components/teacher/schedule/CanonicalScheduleBoard";
import {CanonicalSlotManager,type Slot} from "@/components/teacher/schedule/CanonicalSlotManager";
import {CanonicalMakeupPanel} from "@/components/teacher/schedule/CanonicalMakeupPanel";
import Link from "next/link";

export async function generateMetadata(){
  const t=await getTranslations("calendar");
  return {title:t("heading")};
}

export default async function SchedulePage({
 searchParams,
}:{searchParams:Promise<{week?:string;session?:string;view?:string;create?:string}>}){
 const {db,user}=await teacherRenderAuth();
 if(!user)return null;
 const {week,session:requestedSession,view:rawView,create}=await searchParams;
 const view=calendarView(rawView);
 const [t,v,policy,context,workplacesRes,studentsRes,groupsRes]=await Promise.all([
  getTranslations("calendar"),getTranslations("workspaceViews"),
  getPolicy(db,user.id),teacherRenderWorkplaceContext(),
  db.from("workplaces").select("id,name,timezone,archived_at")
    .eq("teacher_id",user.id).order("created_at").order("id"),
   db.from("students").select("id,name")
    .eq("teacher_id",user.id).is("archived_at",null).order("name"),
   db.from("class_groups").select("id,name,workplace_id").eq("teacher_id",user.id).order("name").limit(1000),
 ]);

 const selection=context.selectedWorkplaceId;
 const now=new Date();
 const timezone=context.selectedWorkplace?.timezone??policy.timezone;
 const today=toLocalDateString(now,timezone);
 const teacherToday=toLocalDateString(now,policy.timezone);
 if(workplacesRes.error)throw new Error("Unable to load calendar workplaces");
 const workplaceTimezones=Object.fromEntries((workplacesRes.data??[]).map(w=>[w.id,w.timezone]));
 const workplaceNames=Object.fromEntries((workplacesRes.data??[]).map(w=>[w.id,w.name]));
 const workplaces=(workplacesRes.data??[]).filter(w=>!w.archived_at&&(!selection||w.id===selection))
   .map(w=>({id:w.id,name:w.name,localToday:toLocalDateString(now,w.timezone),timezone:w.timezone}));
 // Navigation only: recognize an exact owned session in the visible
 // workplace context. Invalid, missing and excluded IDs stay indistinguishable.
 let noteTarget:null|{id:string;date:string}=null;
 if(typeof requestedSession==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestedSession)){
  let lookup=db.from("teaching_sessions").select("id,starts_at,local_timezone,workplace_id")
    .eq("teacher_id",user.id).eq("id",requestedSession);
  if(selection)lookup=lookup.eq("workplace_id",selection);
  const {data,error}=await lookup.maybeSingle();
  if(error)throw new Error("Unable to resolve the schedule link");
  if(data)noteTarget={id:data.id,date:toLocalDateString(new Date(data.starts_at),
    data.local_timezone||workplaceTimezones[data.workplace_id]||timezone)};
 }
 const anchorDate=noteTarget?.date??(typeof week==="string"&&isDateString(week)&&week>="1900-01-01"&&week<="9998-12-31"?week:today);
 const range=calendarRange(anchorDate,view);
 const weekStart=range.start,weekEnd=range.end;
 // Node and browser ICU releases use different spaces around range separators.
 // Send one localized label so hydration never discards a calendar interaction.
 const {full:rangeLabel,short:compactRangeLabel}=calendarDateRangeLabel(await getLocale(),weekStart,weekEnd);

 // GET is read-only. A projection is not a persistent lesson; explicit
 // book/record/prepare actions resolve the exact occurrence first.
 const [calendar,projection,eventsRes,currentStudentIds]=
  await Promise.all([
   canonicalCalendarWindow(db,user.id,weekStart,weekEnd,timezone,undefined,workplaceTimezones)
    .then(rows=>({ok:true as const,rows})).catch(()=>({ok:false as const,rows:[]})),
   teacherCalendarProjection(db,selection,weekStart,weekEnd).catch(()=>null),
   db.from("events").select("id,title,starts_at,workplace_id")
    .eq("teacher_id",user.id)
    .gte("starts_at",addDays(weekStart,-2)+"T00:00:00Z")
    .lt("starts_at",addDays(weekEnd,3)+"T00:00:00Z")
    .order("starts_at"),
   selection?workplaceCurrentStudentIds(db,user.id,selection):null,
  ]);
 if(studentsRes.error||eventsRes.error||groupsRes.error)
  throw new Error("Unable to load the canonical teaching schedule");

 const students=(studentsRes.data??[]).filter(s=>!currentStudentIds||currentStudentIds.has(s.id));
 // Global context affects presentation only: recurrence generation and frozen
 // historical lesson attribution are never mutated by changing a filter.
 const actualRows=selection?calendar.rows.filter(session=>session.workplace_id===selection):calendar.rows;
 const scopedCalendar=mergeTeacherCalendar(actualRows,projection?.occurrences??[]);
 const calendarStatus=!calendar.ok&&!projection?"unavailable":!calendar.ok||!projection||projection.blocked.length?"partial":"ready";
 // Management tabs stream separately. Neither list determines the visible
 // calendar or the availability of a projected occurrence.
 const loading=<div role="status" data-workspace-loading>{(await getTranslations("common"))("loading")}</div>;
 const slotsPanel=canonicalSlotsList(db,user.id).then(slots=>
  <CanonicalSlotManager slots={(selection?slots.filter(slot=>slot.workplace_id===selection):slots) as unknown as Slot[]}
    students={students} groups={groupsRes.data??[]} workplaces={workplaces}
    today={today} personalToday={teacherToday} selectedWorkplaceId={selection} durationOptions={policy.lesson_duration_options}/>);
 const makeupPanel=canonicalMakeupCreditsList(db,user.id).then(credits=>
  <CanonicalMakeupPanel credits={selection?credits.filter(credit=>credit.workplaceId===selection):credits} timezone={policy.timezone}
     personalToday={teacherToday} workplaces={workplaces}/>);
 const events=(eventsRes.data??[]).filter(event=>!selection||event.workplace_id===selection).map(event=>({
  id:event.id,title:event.title,startsAt:event.starts_at,
  localDate:formatEventDateKey(event.starts_at,(event.workplace_id&&workplaceTimezones[event.workplace_id])||policy.timezone),
 })).filter(event=>event.localDate>=weekStart&&event.localDate<=weekEnd);

 return <>
 <WorkspaceStart owner={user.id} scope={selection??"all"}
  peers={students.slice(0,9).map(({id,name})=>({id,name}))}
  recent={scopedCalendar.filter(row=>!row.projection).slice(0,10).map(row=>({
   id:row.id,title:row.title,start:row.starts_at,minutes:row.duration_minutes,projection:false,
   zone:row.local_timezone||workplaceTimezones[row.workplace_id]||timezone,
  }))}/>
 <div className="space-y-6 ccp-calendar-page">
  <header>
   <h1 className="sr-only">{t("heading")}</h1>
   <Link href="/settings#scheduling-policy" className="coach-icon" aria-label={t("teacherSettingsLink")} title={t("teacherSettingsLink")}><LibraryIcon name="adjust"/></Link>
  </header>
  {requestedSession!==undefined&&!noteTarget&&<p role="status">{t("lessonLinkUnavailable")}</p>}
<WorkspaceViews label={t("heading")} views={[
{id:"calendar",label:t("heading"),content:<>
<CanonicalScheduleBoard
   key={[anchorDate,view,selection??"all",create==="1"?"create":"view"].join(":")} initialCreate={create==="1"} calendarStatus={calendarStatus}
   rangeLabel={rangeLabel} compactRangeLabel={compactRangeLabel} weekStart={weekStart} rangeEnd={weekEnd} anchorDate={anchorDate} view={view} nowIso={now.toISOString()} today={today} timezone={timezone} personalToday={teacherToday}
   selectedWorkplaceId={selection} workplaceTimezones={workplaceTimezones} workplaceNames={workplaceNames}
   sessions={scopedCalendar} events={events} students={students} groups={groupsRes.data??[]} handoverEnabled={workspaceSchemaCandidateEnabled()}
   workplaces={workplaces} durationOptions={policy.lesson_duration_options}/>
</>},
{id:"recurring-slots",label:v("slots"),content:<>
<Suspense fallback={loading}>{slotsPanel}</Suspense>
</>},
{id:"makeup",label:v("makeup"),content:<>
<Suspense fallback={loading}>{makeupPanel}</Suspense>
    <p className="text-muted text-sm">
     {t("policy")}{" "}
     <Link className="text-primary hover:underline" href="/settings">{t("teacherSettingsLink")}</Link>.
    </p>
</>}
]}/>
 </div></>;
}
