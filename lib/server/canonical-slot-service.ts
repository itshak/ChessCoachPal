import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {coachingSuccessorCall,successorCommands,SuccessorCommandError} from "@/lib/server/coaching-successor-service";

type Db=SupabaseClient;
const uuid=z.string().uuid();
export const canonicalSlotCreateSchema=successorCommands["series.create"].schema;
export type CanonicalSlotCreateInput=z.input<typeof canonicalSlotCreateSchema>;
export const canonicalSlotEditSchema=successorCommands["series.split"].schema.omit({slotId:true,retire:true});
export const canonicalSlotDeleteSchema=z.object({cutoff:z.iso.date(),expectedUpdatedAt:z.iso.datetime({offset:true}),idempotencyKey:uuid,confirmed:z.literal(true)}).strict();
export class CanonicalSlotError extends Error{
 constructor(public status:number,public code:string,message:string){super(message);}
}
const fail=(status:number,code:string,message:string):never=>{throw new CanonicalSlotError(status,code,message);};
export async function canonicalSlotsList(db:Db,teacherId:string,
 opts:{studentId?:string;activeOnly?:boolean}={}):Promise<Record<string,unknown>[]>{
 if(opts.studentId&&!uuid.safeParse(opts.studentId).success)
  fail(400,"VALIDATION_ERROR","Invalid student ID");
 const all:Record<string,unknown>[]=[];
 for(let offset=0;;offset+=500){
  let q=db.from("lesson_slots").select("*").eq("teacher_id",teacherId)
    .order("day_of_week").order("start_time").order("id");
  if(opts.studentId)q=q.eq("student_id",opts.studentId);
  if(opts.activeOnly)q=q.eq("active",true);
  const {data,error}=await q.range(offset,offset+499);
  if(error)fail(500,"DATABASE_ERROR","Unable to read canonical recurring slots");
  all.push(...(data??[]));
  if(all.length>20000)fail(413,"ROSTER_TOO_LARGE","Too many recurring slots");
  if((data?.length??0)<500)break;
 }
 const ids=all.map(row=>String(row.id));
 const exceptions=new Map<string,unknown[]>();
 for(let start=0;start<ids.length;start+=80){
  const ex=await db.from("slot_occurrence_exceptions").select("id,slot_id,original_occurrence_on,action,revision,revoked_at",{count:"exact"}).eq("teacher_id",teacherId).in("slot_id",ids.slice(start,start+80)).order("original_occurrence_on").order("id").limit(1000);
  if(ex.error||ex.count!==ex.data?.length)fail(503,"DATABASE_ERROR","Unable to verify exact recurrence exception history");
  for(const row of ex.data??[])exceptions.set(row.slot_id,[...(exceptions.get(row.slot_id)??[]),row]);
 }
 return all.map(row=>({...row,exceptions:exceptions.get(String(row.id))??[]}));

}

async function execute(db:Db,operation:"series.create"|"series.split",input:unknown){
 try{return await coachingSuccessorCall(db,operation,input);}
 catch(error){if(error instanceof SuccessorCommandError)fail(error.status===403?404:error.status,error.code,error.message);throw error;}
}
export async function canonicalSlotCreate(db:Db,_teacherId:string,input:CanonicalSlotCreateInput){
 return execute(db,"series.create",input);
}
export async function canonicalSlotUpdate(db:Db,_teacherId:string,slotId:string,input:z.input<typeof canonicalSlotEditSchema>){
 const parsed=canonicalSlotEditSchema.safeParse(input);
 if(!parsed.success)fail(400,"VALIDATION_ERROR","Review exact future cutoff, schedule and revision");
 return execute(db,"series.split",{...parsed.data,slotId,retire:false});
}
export async function canonicalSlotDelete(db:Db,_teacherId:string,slotId:string,input:z.input<typeof canonicalSlotDeleteSchema>){
 const parsed=canonicalSlotDeleteSchema.safeParse(input);
 if(!parsed.success)fail(400,"VALIDATION_ERROR","Review exact retirement cutoff and revision");
 return execute(db,"series.split",{...parsed.data,slotId,localTime:null,location:null,durationResolution:"inherit",durationMinutes:null,retire:true});
}
