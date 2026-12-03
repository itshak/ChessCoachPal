import type { SupabaseClient } from "@supabase/supabase-js";
import {isDateString} from "@/lib/schedule";
import {createHash} from "node:crypto";
import {coachingSuccessorCall} from "@/lib/server/coaching-successor-service";
import {addDays} from "@/lib/schedule";


type Db=SupabaseClient;
export type NativeSeriesRule={id:string;teacher_id:string;series_id:string;day_of_week:number;start_date:string;end_date:string|null;active:boolean;updated_at:string};
type Identity={series_id:string;on:string};
const key=(seriesId:string,on:string)=>seriesId+":"+on;
export function planSeriesDates(teacherId:string,rules:NativeSeriesRule[],from:string,to:string,occupied:ReadonlySet<string>=new Set()){
 if(!isDateString(from)||!isDateString(to)||from>to||Date.parse(to)-Date.parse(from)>366*86400000)
  throw new RangeError("Invalid bounded series materialization window");
 const result:(Identity&{revision:string;request:string})[]=[];
 const seen=new Set<string>();
 for(const rule of rules){
  if(rule.teacher_id!==teacherId)throw Error("Cross-owner recurrence rejected");
  if(!rule.active)continue;
  const first=rule.start_date>from?rule.start_date:from,last=rule.end_date&&rule.end_date<to?rule.end_date:to;
  for(let on=first;on<=last;on=addDays(on,1)){
   if(new Date(on+"T12:00:00Z").getUTCDay()!==rule.day_of_week)continue;
   const identity=key(rule.series_id,on);
   if(seen.has(identity))throw Error("Overlapping recurrence segments");
   seen.add(identity);
   if(occupied.has(identity))continue;
   const hex=createHash("sha256").update(JSON.stringify(["coaching.series.materialize",teacherId,rule.series_id,on,rule.updated_at])).digest("hex");
   const request=hex.slice(0,8)+"-"+hex.slice(8,12)+"-5"+hex.slice(13,16)+"-8"+hex.slice(17,20)+"-"+hex.slice(20,32);
   result.push({series_id:rule.series_id,on,revision:rule.updated_at,request});
   if(result.length>5000)throw new RangeError("Too many planned occurrences");
  }
 }
 return result.sort((a,b)=>a.on.localeCompare(b.on)||a.series_id.localeCompare(b.series_id));
}
async function readAll<T>(fetch:(offset:number)=>PromiseLike<{data:T[]|null;error:unknown;count?:number|null}>){
 const rows:T[]=[];
 let total:number|undefined;
 for(let offset=0;;offset+=500){
  const result=await fetch(offset);
  if(result.error||result.count==null||!result.data||result.data.length!==Math.min(500,Math.max(0,result.count-offset))||(total!==undefined&&total!==result.count))
   throw Error("Incomplete recurrence inventory");
  total=result.count;rows.push(...result.data);
  if(rows.length>20000)throw new RangeError("Recurrence inventory exceeds safe limit");
  if(rows.length===total)return rows;
 }
}
/** Owner JWT and exact original occurrence identity. The database resolves
 * the effective location, duration, zone, enrollment and overlap at write
 * time. A read-only calendar token never impersonates the teacher. */
export async function materializeCanonicalSessions(db:Db,teacherId:string,from:string,to:string,opts:{trustedServiceRole?:boolean}={}){
 if(opts.trustedServiceRole)throw Error("Calendar feed cannot materialize lessons without owner authorization");
 if(!isDateString(from)||!isDateString(to)||from>to||Date.parse(to)-Date.parse(from)>366*86400000)
  throw new RangeError("Invalid bounded series materialization window");
 const [rules,sessions,exceptions]=await Promise.all([
  readAll<NativeSeriesRule>(offset=>db.from("lesson_slots").select("id,teacher_id,series_id,day_of_week,start_date,end_date,active,updated_at",{count:"exact"}).eq("teacher_id",teacherId).eq("active",true).order("id").range(offset,offset+499)),
  readAll<{source_series_id:string;slot_occurrence_date:string}>(offset=>db.from("teaching_sessions").select("source_series_id,slot_occurrence_date",{count:"exact"}).eq("teacher_id",teacherId).not("source_series_id","is",null).gte("slot_occurrence_date",from).lte("slot_occurrence_date",to).order("id").range(offset,offset+499)),
  readAll<{series_id:string;original_occurrence_on:string}>(offset=>db.from("slot_occurrence_exceptions").select("series_id,original_occurrence_on",{count:"exact"}).eq("teacher_id",teacherId).is("revoked_at",null).gte("original_occurrence_on",from).lte("original_occurrence_on",to).order("id").range(offset,offset+499)),
 ]);
 const occupied=new Set([...sessions.map(s=>key(s.source_series_id,s.slot_occurrence_date)),...exceptions.map(e=>key(e.series_id,e.original_occurrence_on))]);
 const plan=planSeriesDates(teacherId,rules,from,to,occupied);
 for(const occurrence of plan){
  await coachingSuccessorCall(db,"series.materialize",{seriesId:occurrence.series_id,on:occurrence.on,expectedSlotRevision:occurrence.revision,idempotencyKey:occurrence.request});
 }
 return {planned:plan.length};
}
