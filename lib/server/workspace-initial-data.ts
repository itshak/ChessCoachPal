import "server-only";
import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import {contactsList,billingAccountsList} from "@/lib/server/teacher-contacts-service";
import {teacherStudentsRoster} from "@/lib/server/student-profile-service";

/** Initial contacts snapshot uses the exact same bounded, unscoped roster
 * semantics as the three existing browser endpoints. */
export async function contactsWorkspaceInitial(db:SupabaseClient,owner:string){
 const roster=async()=>{
  const students:{id:string;name:string}[]=[];
  for(let offset=0;offset<=20000;offset+=500){
   const page=await teacherStudentsRoster(db,owner,{workplaceId:null,limit:500,offset});
   students.push(...page.students.map(s=>({id:s.id,name:s.name})));
   if(page.nextOffset===null)return students;
  }
  throw new Error("ROSTER_TOO_LARGE");
 };
 const [contacts,payers,students]=await Promise.all([contactsList(db,owner),billingAccountsList(db,owner),roster()]);
 const base=z.object({id:z.string(),displayName:z.string(),status:z.enum(["active","archived"]),revision:z.number()});
 const contact=base.extend({kind:z.enum(["person","organization"])});
 const payer=base.extend({accountKind:z.enum(["person","organization"])});
 return {contacts:z.array(contact).parse(contacts),payers:z.array(payer).parse(payers),students,loadedAt:Date.now()};
}
