"use client";

import {RecordLink,useStudentIntent} from "@/components/ui/record-link";
import {CompactEmptyState} from "@/components/ui/compact-empty-state";
import {calendarDateRangeLabel,displayTimeZone} from "@/lib/calendar-display";
import {Disclosure} from "@/components/ui/disclosure";
import {ArkButton,ArkInput,ArkSelect} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {ScopedReadCache} from "@/lib/material-read-cache";
import {shouldSpeculate} from "@/lib/navigation-performance";
import {LessonDate,LessonOverview,lessonFormat,warmLesson} from "./LessonOverview";
import {LibraryIcon} from "./LibraryIcon";
import {MasterDetail} from "@/components/ui/workspace-layout";
import {available,focusElement,firstAvailable,rowTarget,nestedEscape} from "@/components/ui/workspace-focus";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {useLocale,useTranslations} from "next-intl";
import {lessonRecordingStatus} from "@/lib/unified-lesson-history";
import {isFreshHydration} from "@/lib/navigation-performance";
import {addDays,isDateString} from "@/lib/schedule";

type Workplace={id:string;name:string};
type Row={id:string;kind:"coaching";title:string;timeZone:string;startsAt:string;durationMinutes:number;
 status:string;recordingStatus:string;supersededBySessionId?:string;studentIds:string[];workplaceId:string|null;booked:boolean;delivered:boolean};
type Response={entries:Row[];total:number;nextOffset:number|null;summary:{
 bookedInstructorMinutes:number;evidencedInstructorMinutes:number;evidencedMinutesWithoutStart:number;
 canonicalSessionCount:number;participantAttendanceDecisions:number};
 warnings:string[];filter:{timezone:string;from:string;to:string;workplaceId:string|null}};
export type LessonHistoryInitial=Response&{loadedAt?:number};
type HistoryQuery={from:string;to:string;workplaceId:string;offset:number};
const classes="min-w-0 w-full max-w-full rounded-lg border border-border bg-surface px-3 py-2 min-h-11 text-base text-foreground";
const warning="Booked minutes do not prove instruction. Evidenced interval minutes require reviewed instructor work, actual start and duration; recorded durations without start are reported separately.";

export function UnifiedLessonHistoryPanel({fixedStudentId,initialWorkplaceId,initialDate,initialRange,includeUpcoming=false,initial=null,initialWorkplaces=[]}:{
 fixedStudentId?:string;initialWorkplaceId?:string|null;initialDate:string;initialRange:{short:string;full:string};includeUpcoming?:boolean;initial?:LessonHistoryInitial|null;initialWorkplaces?:Workplace[];
}){
 const t=useTranslations("lessonHistory"),locale=useLocale(),common=useTranslations("common");
 const nav=useTranslations("nav");
 const [selected,setSelected]=useState<string|null>(null),[mobile,setMobile]=useState(false),[open,setOpen]=useState(true);
 const root=useRef<HTMLElement>(null),origin=useRef<HTMLButtonElement|null>(null);
 const [now,setNow]=useState<number|null>(initial?.loadedAt??null);
 useEffect(()=>{
  if(fixedStudentId)return;
  const update=()=>setNow(Date.now());
  update();
  const timer=setInterval(update,30000);
  return ()=>clearInterval(timer);
 },[fixedStudentId]);
 const toUserError=useLocalizedApiError();
 const statusText=(status:string)=>status==="awaiting_recording"?t("awaitingRecording"):status==="scheduled"?t("scheduled"):status==="completed"?t("completed"):status==="cancelled"?t("cancelled"):status==="superseded"?t("superseded"):status;
 const [from,setFrom]=useState(()=>addDays(initialDate,-30));
 const [to,setTo]=useState(()=>addDays(initialDate,includeUpcoming?14:0));
 const [workplaces,setWorkplaces]=useState<Workplace[]>(initialWorkplaces);
 const [workplaceId,setWorkplaceId]=useState(initialWorkplaceId??"");
 const [requested,setRequested]=useState<HistoryQuery>(()=>({from,to,workplaceId,offset:0}));
 // Bound roster/plan reads to the current register. No attendance,
 // notes or write endpoints are primed by navigating the lesson list.
 const [cache]=useState(()=>new ScopedReadCache(20));
 const learnerIntent=useStudentIntent();
 const intent=useRef<number|undefined>(undefined);
 function cancelIntent(){window.clearTimeout(intent.current);}
 useEffect(()=>{
  const clear=()=>{cancelIntent();cache.clear();};
  const hide=()=>{if(document.hidden)clear();};
  document.addEventListener("visibilitychange",hide);
  return ()=>{document.removeEventListener("visibilitychange",hide);clear();};
 },[cache,requested,initial]);
 function warm(id:string){
  cancelIntent();
  const connection=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection;
  if(!shouldSpeculate(connection))return;
  intent.current=window.setTimeout(()=>{if(!document.hidden)warmLesson(cache,id);},85);
 }
 const [rows,setRows]=useState<Row[]>(()=>initial?.entries??[]);
 const [result,setResult]=useState<Response|null>(initial);
 const [busy,setBusy]=useState(!initial),[error,setError]=useState(""),[workplaceError,setWorkplaceError]=useState("");
 const [statusFilter,setStatusFilter]=useState(""),[query,setQuery]=useState("");
 const workplaceName=(id:string|null)=>workplaces.find(w=>w.id===id)?.name??common("unknown");
 const rowLabel=(row:Row)=>row.studentIds.length>1?t("groupLesson"):row.studentIds.length===1?t("privateLesson"):common("unknown");
 const statusTone=(status:string)=>status==="awaiting_recording"?"error":status==="completed"?"success":status==="cancelled"||status==="superseded"?"neutral":"accent";
 const rowDate=(row:Row)=>new Date(row.startsAt).toLocaleString(locale,{timeZone:row.timeZone});
 const needle=query.trim().toLocaleLowerCase(locale);
 const timeline=now===null?rows:rows.map(row=>({...row,recordingStatus:lessonRecordingStatus(row.status,row.startsAt,row.durationMinutes,now)}));
 const visibleRows=timeline.filter(row=>(!statusFilter||row.recordingStatus===statusFilter)&&(!needle||
  [row.title,rowLabel(row),rowDate(row),workplaceName(row.workplaceId),statusText(row.recordingStatus)].join(" ").toLocaleLowerCase(locale).includes(needle)));
 function clearHistory(){setSelected(null);setMobile(false);setResult(null);setRows([]);setError("");}
 useEffect(()=>{
  if(!fixedStudentId&&initialWorkplaces.length)return;
  const controller=new AbortController();
  void fetch("/api/agent/v1",{method:"POST",headers:{"Content-Type":"application/json"},
   body:JSON.stringify({action:"workplaces.list"}),cache:"no-store",signal:controller.signal,
  }).then(async r=>{const data=await r.json();if(!r.ok||!data.ok)throw data;if(!controller.signal.aborted)setWorkplaces(data.data??[]);})
  .catch(e=>{if(!controller.signal.aborted)setWorkplaceError(toUserError(e,t("workplacesUnavailable")));});
  return ()=>controller.abort();
 },[fixedStudentId,initialWorkplaces.length,t,toUserError]);
 const hydration=useRef({initial,requested});
 // A bounded read is the initial state of the register. User changes are
 // submitted explicitly; aborting or leaving a view cannot publish stale rows.
 useEffect(()=>{
  const controller=new AbortController();
  if(initial===hydration.current.initial&&requested===hydration.current.requested&&isFreshHydration(initial?.loadedAt))return;
  const q=new URLSearchParams({from:requested.from,to:requested.to,offset:String(requested.offset),limit:"50",
   workplaceId:requested.workplaceId||"all"});
  if(fixedStudentId)q.set("studentId",fixedStudentId);
  void (async()=>{
   try{
    const response=await fetch("/api/coaching/unified-lessons?"+q,{cache:"no-store",signal:controller.signal});
    const data=await response.json();
    if(!response.ok)throw data;
    if(controller.signal.aborted)return;
    const history=data as Response;
    setRows(old=>requested.offset===0?history.entries:[...old,...history.entries]);
    setResult(history);
   }catch(e){if(!controller.signal.aborted)setError(toUserError(e,t("unavailable")));}
   finally{if(!controller.signal.aborted)setBusy(false);}
  })();
  return ()=>controller.abort();
 },[fixedStudentId,requested,t,toUserError,initial]);
 function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!from||!to||from>to){setError(t("invalidRange"));return;}
  clearHistory();setBusy(true);setRequested({from,to,workplaceId,offset:0});
 }
 function more(){
  if(!result||result.nextOffset===null||busy)return;
  setBusy(true);setError("");setRequested({...requested,offset:result.nextOffset});
 }
 // Initial labels are serialized once by the server. Node and browser ICU
 // formatRange implementations can differ in punctuation/spacing, including
 // on the same locale and dates; recalculating during hydration is unsafe.
 const originalRange=from===addDays(initialDate,-30)&&to===addDays(initialDate,includeUpcoming?14:0);
 const dateRange=originalRange?initialRange:isDateString(from)&&isDateString(to)&&from<=to?calendarDateRangeLabel(locale,from,to):{short:"—",full:"—"};
 const emptyMessage=result?.total===0&&!query.trim()&&!statusFilter?t("emptyRange"):t("emptyLoadedMatches");
 const dates=<><Disclosure className="ccp-disclosure" label={<span className="ls-range" title={t("dateRange")}>
   <LibraryIcon name="lesson"/><span className="sr-only">{t("dateRange")}: {dateRange.full}</span>
   <bdi aria-hidden="true">{dateRange.short}</bdi>
  </span>}>
   <form onSubmit={submit} className="ccp-form-grid py-3">
    <label className="block min-w-0 w-full text-sm sm:w-auto">{t("from")} <ArkInput type="date" value={from} disabled={busy} onChange={e=>{setFrom(e.target.value);clearHistory();}} className={"block "+classes} required/></label>
    <label className="block min-w-0 w-full text-sm sm:w-auto">{t("to")} <ArkInput type="date" value={to} disabled={busy} onChange={e=>{setTo(e.target.value);clearHistory();}} className={"block "+classes} required/></label>
    <label className="ccp-form-full block min-w-0 w-full text-sm">{t("workplace")}
     <ArkSelect data-testid="history-workplace-select" value={workplaceId} disabled={busy} onChange={e=>{setWorkplaceId(e.target.value);clearHistory();}} className={"block "+classes}>
      <option value="">{t("allWorkplaces")}</option>
      {workplaces.map(w=><option value={w.id} key={w.id}>{w.name}</option>)}
     </ArkSelect>
    </label>
    <ArkButton type="submit" disabled={busy} className="ccp-form-full ccp-primary-action disabled:opacity-50">{t("showHistory")}</ArkButton>
   </form>
  </Disclosure></>;
 const totals=result&&<><Disclosure className="ccp-disclosure" label={<>{t("summary")}</>}>
    <p className="text-sm text-muted">{t("description")}</p>
    <dl className="ccp-metrics">
     <div><dt>{t("bookedMinutes")}</dt><dd>{result.summary.bookedInstructorMinutes}</dd></div>
     <div><dt>{t("teachingMinutes")}</dt><dd>{result.summary.evidencedInstructorMinutes}</dd></div>
     <div><dt>{t("minutesWithoutStart")}</dt><dd>{result.summary.evidencedMinutesWithoutStart}</dd></div>
     <div><dt>{t("attendanceDecisions")}</dt><dd>{result.summary.participantAttendanceDecisions}</dd></div>
    </dl>
    <p className="text-sm text-muted">{t("loadedFilter")}</p>
    {result.warnings.map((item,i)=><p className="text-sm text-muted" key={i}>{item===warning?t("evidenceWarning"):item}</p>)}
   </Disclosure></>;
 const toolbar=<div className="ls-toolbar">
    <label className="ls-search"><LibraryIcon name="search"/>
     <ArkInput type="search" aria-label={t("loadedSearch")} placeholder={common("search")} dir="auto" value={query} onChange={e=>setQuery(e.target.value)}/>
    </label>
    <label className="ls-icon ls-filter" data-active={!!statusFilter} title={statusFilter?statusText(statusFilter):common("status")}>
     <LibraryIcon name="filter"/>
     <ArkSelect aria-label={common("status")} value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
      <option value="">{t("showAll")}</option>
      {["awaiting_recording","scheduled","completed","cancelled",...(result?.entries.some(row=>row.status==="superseded")?["superseded"]:[])].map(status=><option key={status} value={status}>{statusText(status)}</option>)}
     </ArkSelect>
    </label>
   </div>;
 const localDays=visibleRows.map(row=>row.timeZone+" "+lessonFormat(locale,row.timeZone,{dateStyle:"full"}).format(new Date(row.startsAt)));
 const time=(row:Row)=>lessonFormat(locale,row.timeZone,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(row.startsAt));
 if(!fixedStudentId){
  const upcoming=visibleRows.filter(row=>row.status==="scheduled"&&Date.parse(row.startsAt)>=(now??Infinity)).at(-1);
  const current=visibleRows.find(row=>row.id===selected)??upcoming??visibleRows.find(row=>row.recordingStatus==="awaiting_recording")??visibleRows[0];
  function back(){
   setMobile(false);
   requestAnimationFrame(()=>{if(!focusElement(origin.current))focusElement(firstAvailable(root.current,'[data-lesson-row][aria-pressed=true]'));});
  }
  const master=<div className="ls-directory">
   {toolbar}
   <div className="ls-dates">{dates}</div>
   {workplaceError&&<p role="alert">{workplaceError}</p>}
   {error&&<div role="alert">{error} {error!==t("invalidRange")&&<ArkButton type="button" className="ccp-quiet-action" disabled={busy} onClick={()=>{setError("");setBusy(true);setRequested({...requested});}}>{common("retry")}</ArkButton>}</div>}
   {statusFilter&&<ArkButton type="button" className="ls-clear" onClick={()=>setStatusFilter("")}>{statusText(statusFilter)} <span aria-hidden="true">×</span></ArkButton>}
   {result&&<p className="sr-only" role="status">{t("records",{count:result.total,timezone:result.filter.timezone})}</p>}
   <ol className="ls-rows">
    {visibleRows.map((row,index)=><li key={row.id} data-same-day={index>0&&localDays[index]===localDays[index-1]||undefined} data-history-session-id={row.id} data-recording-status={row.recordingStatus}>
     <ArkButton type="button" data-lesson-row onFocus={()=>warm(row.id)} onBlur={cancelIntent} onPointerEnter={()=>warm(row.id)} onPointerLeave={cancelIntent} aria-pressed={current?.id===row.id} onClick={e=>{
       learnerIntent.start(row.studentIds[0],0);origin.current=e.currentTarget;setSelected(row.id);setMobile(true);setOpen(true);
       if(e.detail===0)requestAnimationFrame(()=>focusElement(firstAvailable(root.current,".ccp-inspector .ls-actions a")));
     }}>
      <LessonDate start={row.startsAt} zone={row.timeZone}/>
      <span className="ls-row-body"><strong><bdi>{row.title}</bdi></strong>
       <span className="ls-row-sub"><bdi dir="ltr">{time(row)}</bdi><span>·</span><bdi>{workplaceName(row.workplaceId)}</bdi></span>
       <span className="ls-state" data-state={row.recordingStatus} title={row.delivered?t("teachingEvidenced"):row.booked?t("bookedNotTaught"):row.status==="superseded"?t("superseded"):t("cancelled")}>{statusText(row.recordingStatus)}</span>
       <span className="sr-only">{rowLabel(row)} · {t("minutes",{count:row.durationMinutes})} · {row.timeZone} · {row.delivered?t("teachingEvidenced"):row.booked?t("bookedNotTaught"):row.status==="superseded"?t("superseded"):t("cancelled")}</span>
      </span>
     </ArkButton>
     <RecordLink rank={index+2} href={"/coaching/lessons/"+row.id} title={t("openLesson")}><span className="sr-only">{t("openLesson")} · <bdi>{row.title}</bdi></span><LibraryIcon name="next"/></RecordLink>
    </li>)}
   </ol>
   {busy&&<p role="status">{common("loading")}</p>}
   {!busy&&!error&&result&&!visibleRows.length&&<CompactEmptyState icon="lesson" message={emptyMessage}/>}
   {result&&result.nextOffset!==null&&<ArkButton type="button" className="ccp-quiet-action" disabled={busy} onClick={more}>{t("loadMore")}</ArkButton>}
   {totals}
  </div>;
  return <section ref={root} aria-label={t("aria")} className="ls-register" data-workspace-loading={busy||undefined} onKeyDown={e=>{
   if(e.defaultPrevented||e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||!(e.target instanceof HTMLElement))return;
   if(e.target.matches("[data-lesson-row]")){
    const next=rowTarget(e.target,Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-lesson-row]")).filter(available),e.key);
    if(next){e.preventDefault();focusElement(next);}
   }
   if(e.key==="Escape"&&e.target.closest(".ccp-inspector")&&!nestedEscape(e.target)){
    e.preventDefault();e.stopPropagation();back();
   }
  }}>
   <MasterDetail compactToggle master={master} detail={current?<LessonOverview cache={cache} key={current.id} row={current}
    workplace={workplaceName(current.workplaceId)} scope={initialWorkplaceId??null} clock={time(current)} now={now??Infinity} status={statusText(current.recordingStatus)}/>:null}
    masterLabel={t("title")} detailLabel={nav("lessons")} detailOpen={open} onDetailOpenChange={setOpen}
    mobileDetail={mobile} onBack={back} backLabel={common("back")} showDetailLabel={nav("showDetails")} hideDetailLabel={nav("hideDetails")}/>
  </section>;
 }
 return <section aria-label={t("aria")} className="sd-history ls-workspace min-w-0 space-y-4" data-workspace-loading={busy||undefined}>
  {rows.length>0&&toolbar}
  <div className="ls-dates">{dates}</div>
  {statusFilter&&<ArkButton type="button" className="ls-clear" onClick={()=>setStatusFilter("")}>{statusText(statusFilter)} <span aria-hidden="true">×</span></ArkButton>}
  {workplaceError&&<p role="alert" className="text-sm text-error">{workplaceError}</p>}
  {error&&<div role="alert" className="text-sm text-error">{error} {error!==t("invalidRange")&&<ArkButton type="button" className="ccp-quiet-action" disabled={busy} onClick={()=>{setError("");setBusy(true);setRequested({...requested});}}>{common("retry")}</ArkButton>}</div>}
  {busy&&<p role="status" className="text-muted">{common("loading")}</p>}
  {result&&<div aria-live="polite" className="space-y-3">
   <p className="sr-only">{t("records",{count:result.total,timezone:result.filter.timezone})}</p>
   <ol className="sd-sessions">
    {visibleRows.map((row,index)=><li className="ccp-history-row" key={row.id} data-history-session-id={row.id} data-recording-status={row.recordingStatus}>
     <RecordLink rank={index+2} href={"/coaching/lessons/"+row.id}>
      <LessonDate start={row.startsAt} zone={row.timeZone}/>
      <span className="sd-session-info">
       <strong><bdi dir="auto">{row.title}</bdi></strong>
       <span className="ls-row-sub"><bdi dir="ltr" title={row.timeZone}>{time(row)}</bdi> · {t("minutes",{count:row.durationMinutes})} · <bdi>{workplaceName(row.workplaceId)}</bdi></span>
       <span className="ls-state" data-state={row.recordingStatus} data-tone={statusTone(row.recordingStatus)}>{statusText(row.recordingStatus)}</span>
       <span className="sr-only">{row.timeZone} · {rowLabel(row)} · {t("students",{count:row.studentIds.length})}</span>
      </span>
     </RecordLink>
     <Disclosure inlineRecord label={<span title={nav("showDetails")}><LibraryIcon name="more"/><span className="sr-only">{nav("showDetails")} · {row.title}</span></span>} triggerClassName="sd-evidence">
      <p>{rowLabel(row)} · {t("students",{count:row.studentIds.length})} · <bdi title={row.timeZone}>{displayTimeZone(locale,row.timeZone,new Date(row.startsAt))}</bdi></p>
      <p>{row.delivered?t("teachingEvidenced"):row.booked?t("bookedNotTaught"):row.status==="superseded"?t("superseded"):t("cancelled")}</p>
     </Disclosure>
    </li>)}
   </ol>
   {!busy&&!error&&!visibleRows.length&&<CompactEmptyState icon="lesson" message={emptyMessage}/>}
   {result.nextOffset!==null&&<ArkButton type="button" disabled={busy} className="ccp-quiet-action" onClick={more}>{t("loadMore")}</ArkButton>}
   {totals}
  </div>}
 </section>;
}
