import type {SupabaseClient} from "@supabase/supabase-js";
import {getTranslations} from "next-intl/server";
import Link from "next/link";
import {teacherDailyLessonPreparation} from "@/lib/server/daily-lesson-preparation";
import {teacherSessionRosterPreview} from "@/lib/server/session-roster-corrections";
import {teacherMaterialCatalogList} from "@/lib/server/learning-materials";
import {teacherMaterialHistory} from "@/lib/server/teacher-material-history";
import {materialLinksList} from "@/lib/server/material-links";
import {sessionNotesList} from "@/lib/server/canonical-session-notes";
import {preparationCoverage} from "@/lib/preparation-coverage";
import {PreparationHandover} from "@/components/teacher/PreparationHandover";
import {LessonPlanner} from "@/components/teacher/LessonPlanner";

type Preparation=Awaited<ReturnType<typeof teacherDailyLessonPreparation>>;
async function load(db:SupabaseClient,owner:string,prep:Preparation){
 const {lesson,history}=prep;
 if(!history)throw Error();
 const sessionId=lesson.id;
 const [roster,links,catalog,session,historyPage]=await Promise.all([
  teacherSessionRosterPreview(db,owner,sessionId),
  materialLinksList(db,owner,{sessionId,limit:100,offset:0}),
  teacherMaterialCatalogList(db,owner,{offset:0,limit:24,includeArchived:false}),
  db.from("teaching_sessions").select("lesson_note,updated_at").eq("teacher_id",owner).eq("id",sessionId).single(),
  teacherMaterialHistory(db,owner,{workplaceId:lesson.workplaceId,to:history.to,includeVoided:false,limit:100,offset:0}),
 ]);
 if(!session.data||roster.status!=="scheduled"||roster.workplaceId!==lesson.workplaceId||session.data.updated_at!==roster.updatedAt||
  roster.participants.length!==prep.participantCount)throw Error();
 const people=roster.participants.map(row=>({id:row.studentId,name:row.name}));
 let previous=null;
 // An ad hoc roster has no durable group identity. Do not guess from a title.
 if(roster.groupId||(roster.studentId&&people.length===1&&people[0].id===roster.studentId)){
  let q=db.from("teaching_sessions").select("id,title,starts_at,lesson_note,local_timezone")
   .eq("teacher_id",owner).eq("workplace_id",lesson.workplaceId).eq("status","completed")
   .lt("starts_at",lesson.startsAt).lt("starts_at",new Date().toISOString());
  q=roster.groupId?q.eq("group_id",roster.groupId):q.is("group_id",null).eq("student_id",roster.studentId!);
  const prior=await q.order("starts_at",{ascending:false}).order("id").limit(1).maybeSingle();
  if(prior.error)throw Error();
  if(prior.data){
   const notes=await sessionNotesList(db,owner,prior.data.id);
   previous={id:prior.data.id,title:prior.data.title,start:prior.data.starts_at,zone:prior.data.local_timezone||lesson.timeZone,
    notes:[prior.data.lesson_note,...notes.filter(n=>n.student_id===null).map(n=>n.body)].filter((s):s is string=>Boolean(s?.trim()))};
  }
 }
 const claims=[...historyPage.entries];
 let offset=historyPage.nextOffset;
 while(offset!==null&&claims.length<1000){
  const page=await teacherMaterialHistory(db,owner,{workplaceId:lesson.workplaceId,to:history.to,includeVoided:false,limit:100,offset});
  if(page.total!==historyPage.total)throw Error();
  claims.push(...page.entries);offset=page.nextOffset;
 }
 if(new Set(claims.map(c=>c.id)).size!==claims.length)throw Error();
 const saved=[...links.links];
 let cursor=links.nextOffset;
 while(cursor!==null&&saved.length<1000){
  const page=await materialLinksList(db,owner,{sessionId,offset:cursor,limit:100});
  if(page.total!==links.total)throw Error();
  saved.push(...page.links);cursor=page.nextOffset;
 }
 if(cursor!==null||new Set(saved.map(link=>link.id)).size!==links.total)throw Error();
 const planned=saved.filter(row=>row.student_id===null).map(row=>{
  const m=Array.isArray(row.learning_materials)?row.learning_materials[0]:row.learning_materials;
  return {id:row.material_id,title:m?.title??"",kind:m?.kind??"",linkId:row.id,revision:row.revision};
 });
 return {lesson,people,previous,planned,note:session.data.lesson_note,
  coverage:preparationCoverage(claims,roster.studentIds,sessionId,history.to),partial:offset!==null,
  catalog:{materials:catalog.materials.map(m=>({id:String(m.id),title:String(m.title),kind:String(m.kind)})),nextOffset:catalog.nextOffset}};
}

export async function PreparationWorkspace({db,owner,prep,back}:{db:SupabaseClient;owner:string;prep:Preparation;back:string}){
 const data=await load(db,owner,prep).catch(()=>null);
 if(!data){
  const t=await getTranslations("dashboard"),c=await getTranslations("common");
  return <section><p role="alert">{t("dailyPrepareUnavailable")}</p><Link href={back}>{c("back")}</Link></section>;
 }
 return <LessonPlanner key={prep.lesson.id} {...data} back={back}>
  {prep.handover&&prep.handoverSessionUpdatedAt&&<PreparationHandover sessionId={prep.lesson.id} updatedAt={prep.handoverSessionUpdatedAt}
    timeZone={prep.lesson.timeZone} initial={prep.handover} participants={data.people}/>}
 </LessonPlanner>;
}
