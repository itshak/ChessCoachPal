import "server-only";
import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import {addDays,isDateString} from "@/lib/schedule";
import {canonicalCalendarWindow} from "@/lib/server/canonical-calendar-read";
import {teacherCalendarProjection,mergeTeacherCalendar} from "@/lib/server/teacher-calendar-projection";
import {effectiveLessonWorkplaces,lessonEnrollmentPeriods,
 LessonTimingError} from "@/lib/server/lesson-enrollment-periods";
export {LessonTimingError} from "@/lib/server/lesson-enrollment-periods";

type Db=SupabaseClient;
export type ExistingLessonBooking={
 id:string;title:string;startsAt:string;durationMinutes:number;studentIds:string[];
 status:string;calendarPath:string;
 occurrence:null|{seriesId:string;on:string;slotRevision:string};
};
export type LessonTimingIssue={
  code:"MISSING_SCHEDULE"|"TIME_AMBIGUOUS"|"DST_UNRESOLVED"|
    "SCHEDULE_CONFLICT";
  message:string;
  input?:string;
  candidates?:Array<{id:string;name:string}>;
};
export type LessonTiming={
  startsAt:string;
  durationMinutes:number;
  timeSource:"explicit"|"weekly_slot";
  slotIds:string[];
  existingBooking?:ExistingLessonBooking;
};

/** A canonical weekly booking is one actual or projected lesson, never a
 * collection of overlapping private lessons. Resolve its entire roster and
 * duration with the same reader as the Calendar, including exceptions and
 * inherited defaults. A date-only match is a navigation/review result, not
 * permission to create a second ad-hoc lesson. */
export async function inferOwnedWeeklyLessonTime(db:Db,teacherId:string,
 workplace:{id:string;timezone:string},date:string,studentIds:string[],
):Promise<{timing:LessonTiming|null;issues:LessonTimingIssue[]}>{
 if(!isDateString(date))throw new LessonTimingError("INVALID_DATE","Invalid local lesson date");
 let rows:ReturnType<typeof mergeTeacherCalendar>;
 try{
  const [actual,projection]=await Promise.all([
   canonicalCalendarWindow(db,teacherId,date,date,workplace.timezone,undefined,undefined,{strictWorkplaceId:workplace.id}),
   teacherCalendarProjection(db,workplace.id,date,date),
  ]);
  rows=mergeTeacherCalendar(actual,projection.occurrences);
 }catch{throw new LessonTimingError("SLOTS_UNAVAILABLE","Cannot verify the teacher-owned recurring schedule");}
 const wanted=new Set(studentIds);
 const exact=rows.filter(row=>row.participants.length===wanted.size&&row.participants.every(p=>wanted.has(p.studentId)));
 if(exact.length!==1){
  const partial=rows.filter(row=>row.participants.some(p=>wanted.has(p.studentId)));
  return {timing:null,issues:[{code:exact.length||partial.length?"TIME_AMBIGUOUS":"MISSING_SCHEDULE",
   message:exact.length?"Several canonical lessons match this roster and date; review the calendar.":
    partial.length?"Existing lesson rosters do not exactly match the requested learners; review the calendar.":
    "No exact canonical lesson matches these learners and this local date; supply an explicit reviewed lesson time.",
   candidates:(exact.length?exact:partial).map(row=>({id:row.id,name:row.title})),
  }]};
 }
 const row=exact[0],occurrence=row.projection??null;
 const booking:ExistingLessonBooking={id:row.id,title:row.title,startsAt:row.starts_at,durationMinutes:row.duration_minutes,
  studentIds:row.participants.map(p=>p.studentId).sort(),status:row.status,occurrence,
  calendarPath:"/schedule?"+new URLSearchParams({week:date,view:"day",...(!occurrence?{session:row.id}:{})})+"#calendar-detail-"+row.id};
 return {timing:{startsAt:row.starts_at,durationMinutes:row.duration_minutes,timeSource:"weekly_slot",
  slotIds:row.slot_id?[row.slot_id]:[],existingBooking:booking},
  issues:[{code:"SCHEDULE_CONFLICT",message:occurrence?"An exact recurring booking already exists. Review and open that occurrence instead of creating another lesson.":
    "An exact saved lesson already exists. Review that lesson instead of creating a duplicate.",
   candidates:[{id:row.id,name:row.title}]}]};
}

/** Reject optimistic preview when an actual canonical lesson already occupies
 * the instructor interval, including generated recurring occurrences.
 * The confirmed SQL writer remains the final atomic conflict authority.
 */
export async function lessonIntervalConflicts(db:Db,teacherId:string,
 timing:LessonTiming):Promise<LessonTimingIssue[]>{
 const starts=Date.parse(timing.startsAt);
 const ends=starts+timing.durationMinutes*60_000;
 const {data,error}=await db.from("teaching_sessions")
  .select("id,title,starts_at,duration_minutes")
  .eq("teacher_id",teacherId).neq("status","cancelled").neq("status","superseded")
  .gte("starts_at",new Date(starts-480*60_000).toISOString())
  .lt("starts_at",new Date(ends).toISOString())
  .order("starts_at").order("id").range(0,249);
 if(error||!data||data.length===250)
  throw new LessonTimingError("SESSION_CHECK_UNAVAILABLE",
   "Cannot safely verify occupied teaching intervals");
 const conflicts=data.filter(row=>
  Date.parse(row.starts_at)+row.duration_minutes*60_000>starts);
 if(!conflicts.length){
  // Explicit-time previews must agree with the native write guard, which
  // also reserves projected rules across every workplace. A UTC window
  // expanded by a day covers all workplace civil dates at these instants.
  try{
   const projected=await teacherCalendarProjection(db,null,addDays(new Date(starts).toISOString().slice(0,10),-1),
    addDays(new Date(ends).toISOString().slice(0,10),1));
   const overlaps=projected.occurrences.filter(row=>Date.parse(row.startsAt)<ends&&Date.parse(row.startsAt)+row.durationMinutes*60000>starts);
   if(!overlaps.length)return [];
   return [{code:"SCHEDULE_CONFLICT",message:"An existing projected recurrence occupies this interval; review the calendar instead of creating another lesson.",
    candidates:overlaps.map(row=>({id:"series-"+row.seriesId+"-"+row.on,name:row.title}))}];
  }catch{throw new LessonTimingError("SESSION_CHECK_UNAVAILABLE","Cannot safely verify projected teaching intervals");}
 }
 return [{code:"SCHEDULE_CONFLICT",
  message:"A canonical teaching session already occupies this interval; review that existing lesson instead of creating a duplicate",
  candidates:conflicts.map(x=>({id:x.id,name:x.title})),
 }];
}

/**
 * Standalone day/timetable preflight for agents and website.
 * Explicit student UUIDs avoid fuzzy roster guessing. The teacher must have
 * all three domains: students, chosen workplace, and current enrollment.
 */
export const scheduleDayPreviewSchema=z.object({
 workplaceId:z.uuid(),localDate:z.string().refine(isDateString),
 studentIds:z.array(z.uuid()).min(1).max(50),
}).strict();

export async function teacherScheduleDayPreview(db:Db,teacherId:string,
 input:z.infer<typeof scheduleDayPreviewSchema>){
 const args=scheduleDayPreviewSchema.parse(input);
 if(new Set(args.studentIds).size!==args.studentIds.length)
  throw new LessonTimingError("DUPLICATE_STUDENT",
   "A requested student must appear only once");
 const {data:workplace,error:we}=await db.from("workplaces")
  .select("id,timezone,name").eq("id",args.workplaceId)
  .eq("teacher_id",teacherId).maybeSingle();
 if(we)throw new LessonTimingError("WORKPLACE_UNAVAILABLE",
  "Cannot verify requested workplace");
 if(!workplace)throw new LessonTimingError("NOT_FOUND",
  "Requested workplace not found");
 const [{data:students,error:se},periods]=await Promise.all([
  db.from("students").select("id").eq("teacher_id",teacherId)
   .is("archived_at",null).in("id",args.studentIds).limit(51),
  lessonEnrollmentPeriods(db,teacherId,args.studentIds,args.workplaceId),
 ]);
 if(se||!students)throw new LessonTimingError("ENROLLMENT_UNAVAILABLE",
   "Cannot verify all selected students and enrollments");
 const inWorkplace=(date?:string)=>args.studentIds.every(id=>
   effectiveLessonWorkplaces(periods,id,date).has(workplace.id));
 const blocked=()=>({canUse:false,workplace:{id:workplace.id,name:workplace.name,
    timezone:workplace.timezone},localDate:args.localDate,
    studentIds:args.studentIds,timing:null,issues:[{
      code:"STUDENT_NOT_ENROLLED",message:"One or more learners have no effective enrollment for this lesson",
    }],writesPerformed:false});
 if(students.length!==args.studentIds.length||!inWorkplace(args.localDate))return blocked();
 const result=await inferOwnedWeeklyLessonTime(db,teacherId,workplace,
   args.localDate,args.studentIds);
 const issues:LessonTimingIssue[]=[...result.issues];
 if(result.timing&&issues.length===0)issues.push(...await lessonIntervalConflicts(
   db,teacherId,result.timing));
 return {canUse:result.timing!==null&&issues.length===0,
  workplace:{id:workplace.id,name:workplace.name,timezone:workplace.timezone},
  localDate:args.localDate,studentIds:args.studentIds,timing:result.timing,
  issues,writesPerformed:false};
}
