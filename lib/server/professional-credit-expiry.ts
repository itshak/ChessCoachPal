import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {addDays,toLocalDateString} from "@/lib/schedule";
import {coachingSuccessorCall} from "@/lib/server/coaching-successor-service";
import {WorkplaceContextError} from "@/lib/server/teacher-workplace-context";

export const professionalCreditExpiryInput=z.object({workplaceId:z.string().uuid()}).strict();
const candidateLimit=80;
const eventLimit=500;
const displayLimit=24;
const horizonDays=14;

export type CreditExpiryRow={packageId:string;studentId:string;studentName:string;expiresOn:string;unredeemedUnits:number;unitKind:string;currency:string;
 learnerHref:string};
export type ProfessionalCreditExpiry={
 workplaceId:string;workplaceName:string;asOf:string;through:string;timeZone:string;
} & ({status:"ready";packages:CreditExpiryRow[];truncated:boolean;limit:number}
 | {status:"unavailable"|"scope_too_large"});

/** A present-tense owner read, not a historical snapshot, funding read or spending decision. */
export async function teacherProfessionalCreditExpiry(
 db:SupabaseClient,teacherId:string,input:z.input<typeof professionalCreditExpiryInput>,now=new Date(),
):Promise<ProfessionalCreditExpiry>{
 const {workplaceId}=professionalCreditExpiryInput.parse(input);
 const {data:place,error}=await db.from("workplaces").select("id,name,timezone")
  .eq("teacher_id",teacherId).eq("id",workplaceId.toLowerCase()).is("archived_at",null).maybeSingle();
 if(error)throw new WorkplaceContextError(503,"DATABASE_ERROR","Credit review unavailable");
 if(!place)throw new WorkplaceContextError(404,"WORKPLACE_NOT_FOUND","Active workplace not found");
 let asOf:string;
 try{if(!place.timezone)throw Error();asOf=toLocalDateString(now,place.timezone)}
 catch{throw new WorkplaceContextError(503,"WORKPLACE_TIMEZONE_UNAVAILABLE","Recorded workplace timezone unavailable")}
 const through=addDays(asOf,horizonDays);
 const scope={workplaceId:place.id,workplaceName:place.name,asOf,through,timeZone:place.timezone};
 const empty={...scope,status:"ready" as const,packages:[],truncated:false,limit:displayLimit};
 const unavailable={...scope,status:"unavailable" as const};
 const exceed={...scope,status:"scope_too_large" as const};

 // All quantities, funding, returns and effective expiry come from the native
 // ledger read, never invoice status or a count of redemption rows.
 let result:{total:number;packages:{packageId:string;studentId:string;studentArchived:boolean;startsOn:string;expiresOn:string|null;fundedQuantity:number;unitKind:string;currency:string}[]};
 try{result=await coachingSuccessorCall(db,"package.list",{studentId:null,workplaceId:place.id,offset:0,limit:candidateLimit+1}) as typeof result;}
 catch{return unavailable;}
 if(result.total>candidateLimit)return exceed;
 if(result.packages.length!==result.total)return unavailable;
 const candidates=result.packages.filter(p=>!p.studentArchived&&p.startsOn<=asOf&&p.expiresOn!==null&&p.expiresOn>=asOf&&p.expiresOn<=through&&p.fundedQuantity>0);
 if(!candidates.length)return empty;
 const learners=[...new Set(candidates.map(p=>p.studentId))];
 const [members,profiles]=await Promise.all([
  db.from("workplace_enrollments").select("student_id").eq("teacher_id",teacherId).eq("workplace_id",place.id)
   .in("student_id",learners).is("cancelled_at",null).eq("start_date_unknown",false)
   .lte("starts_on",asOf).or(`ends_on.is.null,ends_on.gte.${asOf}`).order("id").limit(eventLimit+1),
  db.from("students").select("id,name").eq("teacher_id",teacherId).is("archived_at",null).in("id",learners),
 ]);
 if(members.error||profiles.error||!members.data||!profiles.data)return unavailable;
 if(members.data.length>eventLimit)return exceed;
 const names=new Map(profiles.data.map(r=>[r.id,r.name])),active=new Set(members.data.map(r=>r.student_id));
 const rows=candidates.filter(p=>active.has(p.studentId)&&names.has(p.studentId)).map(p=>({
  packageId:p.packageId,studentId:p.studentId,studentName:names.get(p.studentId)!,expiresOn:p.expiresOn!,
  unredeemedUnits:p.fundedQuantity,unitKind:p.unitKind,currency:p.currency,learnerHref:"/students/"+p.studentId,
 })).sort((a,b)=>a.expiresOn.localeCompare(b.expiresOn)||a.packageId.localeCompare(b.packageId));
 return {...scope,status:"ready",limit:displayLimit,truncated:rows.length>displayLimit,packages:rows.slice(0,displayLimit)};
}
