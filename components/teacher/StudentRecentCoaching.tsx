import Link from "next/link";
import {Disclosure} from "@/components/ui/disclosure";
import {getTranslations,getLocale} from "next-intl/server";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {teacherLearnerEvidence} from "@/lib/server/learner-evidence";
import {teacherMaterialHistory} from "@/lib/server/teacher-material-history";
import {teacherAssignmentsList} from "@/lib/server/training-assignments";

type Evidence=Awaited<ReturnType<typeof teacherLearnerEvidence>>;
type Assignment={id:string;due_on:string|null;instructions:string;learning_materials:{title:string}|null;assignment_attempts:{id:string;outcome:string;recorded_at:string}[];assignment_reviews:{id:string;attempt_id:string|null;verdict:string;reviewed_at:string}[]};
const icons={calendar:"M3 6h18v15H3z M3 10h18 M7 3v5 M17 3v5",book:"M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3z M12 6v15",note:"M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5"};
function Mark({kind}:{kind:keyof typeof icons}){return <svg aria-hidden="true" className="ccp-workflow-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icons[kind]}/></svg>}
function state(a:Assignment){
 const newest=(a.assignment_attempts??[]).filter(x=>x.outcome==="submitted"||x.outcome==="completed").sort((x,y)=>y.recorded_at.localeCompare(x.recorded_at)||y.id.localeCompare(x.id))[0];
 const review=(a.assignment_reviews??[]).slice().sort((x,y)=>y.reviewed_at.localeCompare(x.reviewed_at)||y.id.localeCompare(x.id)).find(x=>x.attempt_id===newest?.id||x.attempt_id===null&&(!newest||x.reviewed_at>=newest.recorded_at));
 return review?.verdict==="reviewed"?null:review?.verdict==="needs_work"?"needsWork":newest?"reviewDue":"active";
}
export async function StudentRecentCoaching({db,teacherId,studentId,evidence,archived}:{db:SupabaseClient;teacherId:string;studentId:string;evidence:Promise<Evidence|null>;archived:boolean}){
 const filter={studentId,includeVoided:false,offset:0,limit:10};
 // Assignment and material history are independent of the last lesson.
 // Only the four lesson-specific reads depend on the evidence projection.
 const general=Promise.all([
  teacherMaterialHistory(db,teacherId,filter).catch(()=>null),
  archived?Promise.resolve(null):teacherAssignmentsList(db,teacherId,{studentId,limit:30,offset:0}).catch(()=>null),
 ]);
 const last=(await evidence)?.completed.records[0];
 const [[history,assignments],t,m,h,ev,locale,lastSession,lastNotes,lastMaterials,attendance]=await Promise.all([
  general,getTranslations("studentDetail"),getTranslations("materialHistory"),getTranslations("homework"),getTranslations("learnerEvidence"),getLocale(),
  last?db.from("teaching_sessions").select("id,title,lesson_note").eq("teacher_id",teacherId).eq("id",last.sessionId).maybeSingle():Promise.resolve(null),
  last?db.from("session_notes").select("body,private_body").eq("teacher_id",teacherId).eq("student_id",studentId).eq("session_id",last.sessionId):Promise.resolve(null),
  last?teacherMaterialHistory(db,teacherId,{...filter,sessionId:last.sessionId}).catch(()=>null):Promise.resolve(null),
  last?db.from("session_attendance").select("note").eq("teacher_id",teacherId).eq("student_id",studentId).eq("session_id",last.sessionId).maybeSingle():Promise.resolve(null),
 ]);
 const pending=(assignments?.assignments??[] as unknown[]).map(row=>{const a=row as unknown as Assignment;return {a,status:state(a)}}).filter(a=>a.status!==null).sort((x,y)=>Number(y.status==="reviewDue")-Number(x.status==="reviewDue")||String(x.a.due_on??"9999").localeCompare(String(y.a.due_on??"9999")));
 const rows=history?.entries??[];
 const materialNote=(row:unknown)=>row&&typeof row==="object"&&"note" in row&&typeof row.note==="string"?row.note:"";
 const date=(s:string)=>new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",timeZone:"UTC"}).format(new Date(s.length===10?s+"T12:00:00Z":s));
 const studentNotes=lastNotes?.data??[];

 return <div className="ccp-student-workflow">
 {last&&lastSession?.data?<Disclosure inlineRecord className="ccp-student-last" label={<><span className="ccp-workflow-kicker"><Mark kind="calendar"/>{t("lastLesson")}</span><span className="ccp-last-title"><strong><bdi>{lastSession.data.title}</bdi></strong><time dateTime={last.startsAt}>{last.localDate?date(last.localDate):last.startsAt.slice(0,16).replace("T"," ")+" UTC"}</time></span><span className="text-sm text-muted">{ev(`status.${last.attendance}`)}</span></>}>
  <div className="space-y-3 pt-4"><p className="ccp-lesson-subject whitespace-pre-wrap" dir="auto">{lastSession.data.lesson_note}</p>
   {studentNotes.map((n,i)=><div key={i} className="ccp-journal-note"><Mark kind="note"/>{n.body&&<p className="whitespace-pre-wrap" dir="auto">{n.body}</p>}{n.private_body&&<p className="whitespace-pre-wrap" dir="auto">{n.private_body}</p>}</div>)}
   {attendance?.data?.note&&<p className="whitespace-pre-wrap" dir="auto">{attendance.data.note}</p>}
   {(lastNotes?.error||attendance?.error||!lastMaterials)&&<p role="status" className="text-sm text-muted">{ev("unavailable")}</p>}
   {lastMaterials?.entries.map(row=><div className="ccp-workflow-row" key={row.id}><Mark kind="book"/><div className="min-w-0"><strong><bdi>{row.learning_materials?.title??m("unknownMaterial")}</bdi></strong>{materialNote(row)&&<p className="whitespace-pre-wrap text-base" dir="auto">{materialNote(row)}</p>}<Link className="text-primary inline-flex min-h-11 items-center" href={"/learning?material="+row.material_id+"#material-library"} aria-label={t("openMaterial")} title={t("openMaterial")}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M7 17 17 7M7 7h10v10"/></svg></Link></div></div>)}
   <Link href={"/coaching/lessons/"+last.sessionId} className="inline-flex min-h-11 items-center text-primary font-medium">{t("openLesson")} ›</Link>
  </div></Disclosure>:last?<p role="status" className="text-sm text-muted">{ev("unavailable")}</p>:null}
 {!archived&&<section><div className="ccp-workflow-heading"><h2><Mark kind="note"/>{t("assignmentsShort")}</h2><Link href="#student-materials" className="text-primary min-h-11 inline-flex items-center">{t("seeAll")} ›</Link></div>
 {!assignments?<p role="status" className="text-muted text-sm">{ev("unavailable")}</p>:pending.length?pending.slice(0,3).map(({a,status})=><Disclosure inlineRecord className="ccp-workflow-row ccp-workflow-expand" key={a.id} label={<><Mark kind="note"/><span className="min-w-0 flex-1"><strong><bdi>{a.learning_materials?.title??h("materialUnavailable")}</bdi></strong>{a.due_on&&<small>{date(a.due_on)}</small>}</span><span className="text-sm text-muted">{status==="needsWork"?h("needsWork"):status==="reviewDue"?t("reviewDue"):t("activeAssignment")}</span></> }><p className="whitespace-pre-wrap pt-2" dir="auto">{a.instructions}</p></Disclosure>):<p className="text-muted text-sm">{assignments.nextOffset!==null?t("partialRecords"):t("noActiveAssignments")}</p>}
 {assignments?.nextOffset!==null&&assignments?.nextOffset!==undefined&&<p className="text-xs text-muted">{t("partialRecords")}</p>}</section>}
 <section><div className="ccp-workflow-heading"><h2><Mark kind="book"/>{t("materialsShort")}</h2><Link href="#student-materials" className="text-primary min-h-11 inline-flex items-center">{history?.total??"—"} ›</Link></div>
 {!history?<p role="status" className="text-muted text-sm">{m("unavailable")}</p>:rows.length?rows.slice(0,3).map(row=><Disclosure inlineRecord key={row.id} className="ccp-workflow-row ccp-workflow-expand" label={<><Mark kind="book"/><span className="min-w-0 flex-1"><strong><bdi>{row.learning_materials?.title??m("unknownMaterial")}</bdi></strong><small>{date(row.occurred_on)} · {m(row.stage==="assigned"?"statusAssigned":row.stage==="completed"?"statusCompleted":"statusTaught")}</small></span></>}>{materialNote(row)&&<p className="whitespace-pre-wrap pt-2" dir="auto">{materialNote(row)}</p>}<Link className="text-primary inline-flex min-h-11 items-center me-3" href={"/learning?material="+row.material_id+"#material-library"} aria-label={t("openMaterial")} title={t("openMaterial")}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M7 17 17 7M7 7h10v10"/></svg></Link></Disclosure>):<p className="text-muted text-sm">{m("noEvidence")}</p>}
 </section>
 </div>;
}
