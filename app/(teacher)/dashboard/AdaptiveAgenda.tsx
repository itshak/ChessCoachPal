import {RecordLink} from "@/components/ui/record-link";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {DayStamp} from "@/components/teacher/DayStamp";
import Link from "next/link";
import {getTranslations} from "next-intl/server";
import {addDays} from "@/lib/schedule";
import {calendarCopy,calendarDetailHash} from "@/components/teacher/schedule/calendar-view";
import {agendaTitle,homeCopy,type AgendaRow} from "./home-agenda";
import type {HomeAgendaModel} from "./home-agenda-data";

const agendaHref=(start:string,session?:string)=>"/dashboard?"+new URLSearchParams({
 agendaStart:start,...(session?{prepareSession:session}:{})
})+(session?"#lesson-preparation":"#daily-coaching");

export async function AdaptiveAgenda({model,locale,selectedId}:{model:HomeAgendaModel;locale:string;selectedId?:string}){
 const t=await getTranslations("dashboard"),w=homeCopy(locale);
 const dayFormat=new Intl.DateTimeFormat(locale,{weekday:"long",month:"short",day:"numeric",timeZone:"UTC"});
 const instantFormat=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short",timeZone:model.timeZone});
 const timeFormat=new Intl.DateTimeFormat(locale,{timeStyle:"short",timeZone:model.timeZone});
 const dateLabel=(date:string)=>dayFormat.format(new Date(date+"T12:00:00Z"));
 const rows=model.days.flatMap(day=>day.rows);
 const visibleNext=model.next&&rows.some(row=>row.id===model.next?.id);
 const incomplete=!model.windowComplete;
 const windowEmpty=rows.length===0&&!incomplete;
 const rangeStart=new Date(model.start+"T12:00Z"),rangeEnd=new Date(model.end+"T12:00Z");
 const rangeFull=new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}).formatRange(rangeStart,rangeEnd);
 const compactDate=new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",timeZone:"UTC"});
 const rangeShort=rangeStart.getUTCFullYear()===rangeEnd.getUTCFullYear()?compactDate.formatRange(rangeStart,rangeEnd):compactDate.format(rangeStart)+" – "+compactDate.format(rangeEnd);
 const zoneLabel=(zone:string,instant:Date)=>new Intl.DateTimeFormat(locale,{timeZone:zone,timeZoneName:"shortOffset",hour:"numeric"}).formatToParts(instant).find(part=>part.type==="timeZoneName")?.value??zone;

 const selectedCurrent="true" as const;
 const copy=calendarCopy(locale);
 const localFormats=new Map<string,Intl.DateTimeFormat>();
 function localTime(zone:string,instant:string){
  let formatter=localFormats.get(zone);
  if(!formatter){
   formatter=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short",timeZone:zone});
   localFormats.set(zone,formatter);
  }
  return formatter.format(new Date(instant));
 }
 const row=(session:AgendaRow,withDate=false)=>{
  const label=agendaTitle(session);
  return <li key={session.id} data-session-id={session.id} data-next-lesson={session.id===model.next?.id}
  data-projection={!!session.projection} className="min-w-0">
  <RecordLink rank={session.id===model.next?.id?0:undefined} id={"agenda-record-"+session.id} href={session.projection?"/schedule?week="+session.projection.on+calendarDetailHash(session.id):agendaHref(model.start,session.id)} aria-current={selectedId===session.id?selectedCurrent:undefined} aria-label={session.projection?copy.projected+": "+label:t("dailyPrepareOpen",{title:session.title})} className="ccp-agenda-link">
  <time dateTime={session.starts_at} data-with-date={withDate} className="tabular-nums">
   <bdi>{(withDate?instantFormat:timeFormat).format(new Date(session.starts_at))}</bdi>
  </time>
  <div className="flex-1 min-w-0">
   {session.id===model.next?.id&&<p className="coach-next">{w.next}</p>}
   <div className="coach-agenda-subject">
    <strong><bdi dir="auto">{label}</bdi></strong>
    {session.projection&&<span className="coach-unbooked" title={copy.projected}><LibraryIcon name="repeat"/>{copy.notBooked}</span>}
   </div>
   <div className="coach-facts">
    <span><LibraryIcon name="venue"/><bdi dir="auto">{model.workplaceNames[session.workplace_id]??w.venueUnavailable}</bdi></span>
    <span><LibraryIcon name="timer"/>{t("minutes",{count:session.duration_minutes})}</span>
    {session.sessionTimeZone&&session.sessionTimeZone!==model.timeZone&&<span title={w.localTime}>
     <LibraryIcon name="globe"/><span className="sr-only">{w.localTime}</span>
     <bdi>{localTime(session.sessionTimeZone,session.starts_at)} · {zoneLabel(session.sessionTimeZone,new Date(session.starts_at))}</bdi>
    </span>}
   </div>
  </div>
  <span className="coach-direction"><LibraryIcon name="next"/></span>
  </RecordLink>
 </li>;
 };
 return <div className="space-y-4 min-w-0" data-home-agenda>
  <header className="coach-agenda-bar">
   <div className="coach-agenda-title"><h2>{w.agenda}</h2><span className="coach-zone" title={t("dailyZone",{zone:model.timeZone})}><LibraryIcon name="globe"/><span className="sr-only">{t("dailyZone",{zone:model.timeZone})}</span><bdi aria-hidden="true">{zoneLabel(model.timeZone,rangeStart)}</bdi></span></div>
   <div className="coach-week">
    {model.start>model.today&&<Link className="coach-icon coach-direction" href={agendaHref(addDays(model.start,-7)<model.today?model.today:addDays(model.start,-7))} aria-label={w.previousWeek} title={w.previousWeek}><LibraryIcon name="previous"/></Link>}
    <Link href="/dashboard" className="coach-range" aria-label={w.currentWeek+": "+rangeFull} title={rangeFull}><bdi>{rangeShort}</bdi></Link>
    {model.end<"9998-12-24"&&<Link className="coach-icon coach-direction" href={agendaHref(addDays(model.start,7))} aria-label={w.nextWeek} title={w.nextWeek}><LibraryIcon name="next"/></Link>}
    <Link href="/schedule" className="coach-icon" aria-label={w.calendar} title={w.calendar}><LibraryIcon name="calendar"/></Link>
   </div>
  </header>
  {!visibleNext&&model.next&&<ul aria-label={w.next}>{row(model.next,true)}</ul>}
  {windowEmpty?<div className="coach-empty-agenda"><LibraryIcon name="calendar"/><div><p role="status">{w.later}</p>{!model.next&&!model.nextVerified&&<span className="sr-only">{w.nextUnknown}</span>}</div><Link href="/schedule?create=1#calendar" className="coach-create"><LibraryIcon name="plus"/>{w.addLesson}</Link></div>:null}
  {!windowEmpty&&!model.next&&<p role="status">{model.nextVerified?w.noUpcoming:w.nextUnknown}</p>}
  {incomplete&&<p role="status" className="coach-attention-notice">{w.partial}</p>}
  {model.days.filter(day=>day.rows.length||day.status!=="ready"||day.nextAfter).map(day=><section key={day.date} data-agenda-date={day.date}>
   <h3><span className="sr-only">{dateLabel(day.date)}</span><DayStamp date={day.date} locale={locale} today={day.date===model.today}/>
    {day.date===model.today?w.today:day.date===addDays(model.today,1)?w.tomorrow:null}
   </h3>
   {day.status==="unavailable"?<p role="alert">{w.unavailable}</p>:<ul>{day.rows.map(session=>row(session))}</ul>}
   {day.nextAfter&&<Link className="text-primary underline" href={"/dashboard?"+new URLSearchParams({date:day.date,upcomingAfter:day.nextAfter})+"#daily-coaching"}>{w.moreDay}</Link>}
  </section>)}
 </div>;
}

export function RecentTeaching({model,locale}:{model:HomeAgendaModel;locale:string}){
 const w=homeCopy(locale);
 const pastRow=(session:AgendaRow)=><li key={session.id} className="flex flex-wrap gap-x-4 gap-y-1 border-b border-border py-3 min-w-0">
  <time dateTime={session.starts_at} className="text-muted"><bdi>{new Intl.DateTimeFormat(locale,{
   timeZone:session.sessionTimeZone??model.timeZone,dateStyle:"medium",timeStyle:"short"
  }).format(new Date(session.starts_at))}</bdi></time>
  <RecordLink className="font-medium text-primary underline min-w-0 [overflow-wrap:anywhere]" href={"/schedule?session="+session.id+"#calendar-detail-"+session.id}>
   <bdi dir="auto">{session.title}</bdi>
  </RecordLink>
  {session.status!=="completed"&&<span className="text-muted">{session.status==="scheduled"?w.scheduled:session.status==="cancelled"?w.cancelled:w.other}</span>}
 </li>;
 if(model.historyAvailable&&!model.historyPartial&&!model.completed.length&&!model.otherPast.length)return <section className="coach-quiet-line" aria-label={w.completed}><LibraryIcon name="lesson"/><p>{w.historyClear}</p></section>;
 return <section className="coach-recent space-y-4" aria-label={w.completed}>
  {!model.historyAvailable?<p role="alert">{w.historyUnavailable}</p>:<>
   {model.historyPartial&&<p role="status">{w.historyPartial}</p>}
   <div><h2 className="text-lg font-semibold">{w.completed}</h2>
    {!!model.completed.length&&<ul>{model.completed.map(pastRow)}</ul>}
    {!model.completed.length&&!model.otherPast.length&&!model.historyPartial&&<p>{w.noHistory}</p>}
   </div>
   {!!model.otherPast.length&&<div><h2 className="text-lg font-semibold">{w.past}</h2><ul>{model.otherPast.map(pastRow)}</ul></div>}
  </>}
 </section>;
}
