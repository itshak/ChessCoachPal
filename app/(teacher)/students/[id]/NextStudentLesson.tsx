import {cache} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import Link from "next/link";
import {getLocale,getTranslations} from "next-intl/server";
import {teacherUnifiedLessonHistory} from "@/lib/server/unified-lesson-service";
import {teacherDailyLessonPreparation} from "@/lib/server/daily-lesson-preparation";
import {addDays,toLocalDateString} from "@/lib/schedule";

export const nextStudentLessonData=cache(async(db:SupabaseClient,teacherId:string,studentId:string,timezone:string)=>{
 const now=new Date(),end=new Date(now.getTime()+30*86400000);
 const from=addDays(toLocalDateString(now,timezone),-2);
 const to=addDays(toLocalDateString(end,timezone),2);
 // The same history service backs MCP. Do not silently choose the wrong
 // earliest session when the bounded response is incomplete.
 const history=await teacherUnifiedLessonHistory(db,teacherId,{from,to,studentId,limit:100,offset:0},{teacherTimezone:timezone}).catch(()=>null);
 const candidate=history&&history.nextOffset===null?history.entries.filter(row=>{
  const starts=Date.parse(row.startsAt);
  return row.status==="scheduled"&&starts>=now.getTime()&&starts<=end.getTime();
 }).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)||a.id.localeCompare(b.id))[0]:undefined;
 const preparation=candidate?await teacherDailyLessonPreparation(db,teacherId,candidate.id,now).catch(()=>null):null;
 const unavailable=!history||history.nextOffset!==null||Boolean(candidate&&!preparation);
 return {preparation,unavailable};
});

export async function NextStudentLesson({db,teacherId,studentId,timezone}:{db:SupabaseClient;teacherId:string;studentId:string;timezone:string}){
 const [t,d,locale]=await Promise.all([getTranslations("studentDetail"),getTranslations("dashboard"),getLocale()]);
 const {preparation,unavailable}=await nextStudentLessonData(db,teacherId,studentId,timezone);
 const lesson=preparation?.lesson;
 const prepareHref=lesson?"/dashboard?prepareSession="+encodeURIComponent(lesson.id)+"#lesson-preparation":null;
 const instant=lesson?new Date(lesson.startsAt):null;
 return <section aria-labelledby="next-student-lesson" className="min-w-0">
  <h2 id="next-student-lesson" className="mb-3 flex items-center gap-2 text-sm font-medium text-muted" title={t("nextWindow")}><svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 text-primary" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M3 6h18v15H3z M3 10h18 M7 3v5 M17 3v5"/></svg>{t("nextLesson")}</h2>
  {unavailable?<p role="status" className="text-muted">{t("nextUnavailable")}</p>:lesson&&prepareHref&&instant?<Link href={prepareHref} className="ccp-next-lesson-v3" aria-label={d("dailyPrepareOpen",{title:lesson.title})}>
   <time dateTime={lesson.startsAt} className="flex flex-wrap items-baseline gap-3" title={d("dailyZone",{zone:lesson.timeZone})}><strong>{new Intl.DateTimeFormat(locale,{timeStyle:"short",timeZone:lesson.timeZone}).format(instant)}</strong><span className="text-sm text-muted">{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:lesson.timeZone}).format(instant)}</span></time>
   <div className="mt-4 flex items-center justify-between gap-3"><h3 className="text-xl font-semibold break-words"><bdi dir="auto">{lesson.title}</bdi></h3><svg aria-hidden="true" className="size-6 shrink-0 text-primary rtl:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m9 5 7 7-7 7"/></svg></div>
   <p className="mt-2 text-sm text-muted">{d("minutes",{count:lesson.durationMinutes})}</p>
  </Link>:<p className="text-muted">{t("nextNone")}</p>}
 </section>;
}
