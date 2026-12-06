import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {fixtureNativeSeries,fixtureOccurrenceInput,eraseNativeSeriesFixture} from "./helpers/native-series";
import {fixtureMaterial} from "./helpers/native-material";

test("seven concurrent-role RPCs enforce their actor and explicit service target contracts",async()=>{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const options={auth:{persistSession:false,autoRefreshToken:false}};
 const service=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options);
 const client=()=>createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
 const owner=client(),foreign=client(),anonymous=client();
 const userIds:string[]=[];
 const credentials=new Map<string,{email:string;password:string}>();
 const createTeacher=async(viewer:ReturnType<typeof client>)=>{
  const email="routine-roles-"+randomUUID()+"@example.com",password="SyntheticRoutineRoles-123!";
  const identity=await service.auth.admin.createUser({email,password,email_confirm:true});
  expect(identity.error).toBeNull();
  const id=identity.data.user!.id;
  userIds.push(id);credentials.set(id,{email,password});
  expect((await service.from("teachers").insert({id,email,display_name:"Synthetic RPC role fixture"})).error)
   .toBeNull();
  expect((await viewer.auth.signInWithPassword({email,password})).error).toBeNull();
  return id;
 };
 try{
  const teacherId=await createTeacher(owner);
  await createTeacher(foreign);
  const workplace=await service.from("workplaces").select("id").eq("teacher_id",teacherId).eq("kind","personal").single();
  expect(workplace.error).toBeNull();
  const workplaceId=workplace.data!.id;
  const student=await service.from("students").insert({teacher_id:teacherId,name:"Synthetic RPC learner"})
   .select("id,updated_at").single();
  expect(student.error).toBeNull();
  const studentId=student.data!.id;
  expect((await service.from("workplace_enrollments").insert({
   teacher_id:teacherId,student_id:studentId,workplace_id:workplaceId,source:"manual",starts_on:"2020-01-01",
  })).error).toBeNull();
  const date="2060-01-08";
  const slot=await fixtureNativeSeries(owner,{workplaceId,studentId,from:date,to:date,time:"14:00"});
  const args=fixtureOccurrenceInput(slot,date);
  const materialize="ccp_coaching_materialize_occurrence";
  for(const db of [service,anonymous])expect((await db.rpc(materialize,args)).error?.code).toBe("42501");
  expect((await foreign.rpc(materialize,args)).error).toMatchObject({code:"23514",message:"STALE_SERIES_REVISION"});
  const noOccurrence=await service.from("teaching_sessions").select("id").eq("slot_id",slot.id);
  expect(noOccurrence.error).toBeNull();expect(noOccurrence.data).toEqual([]);
  const first=await owner.rpc(materialize,args);
  expect(first.error).toBeNull();expect(first.data.existing).toBe(false);
  const replay=await owner.rpc(materialize,args);
  expect(replay.error).toBeNull();expect(replay.data).toEqual({...first.data,replayed:true});
  const session=await service.from("teaching_sessions").select("id,title,updated_at").eq("slot_id",slot.id).single();
  expect(session.error).toBeNull();

  const mutation={
   p_operation:"students.update",p_payload:{studentId,name:"Reviewed synthetic rename"},
   p_expected_updated_at:student.data!.updated_at,p_idempotency_key:randomUUID(),p_client_id:"synthetic-role-test",
  };
  const commit={
   p_session:session.data!.id,p_changes:{title:"Reviewed synthetic title"},p_attendance:[],
   p_expected_revision:session.data!.updated_at,p_request:randomUUID(),p_confirmed:true,
  };
  const materialId=await fixtureMaterial(owner,"Protected synthetic entry");
  const material=await service.from("learning_materials").select("id,title,revision,source_url").eq("id",materialId).single();
  expect(material.error).toBeNull();
  const materialEdit={p_material_id:materialId,p_expected_revision:material.data!.revision,p_kind:"external_link",
   p_title:"Reviewed catalog rename",p_description:"",p_source_url:material.data!.source_url,p_details:{},p_request_id:randomUUID()};
  const exportName="ccp_successor_teacher_backup_export",restoreName="ccp_successor_teacher_backup_restore";
  const exported=await owner.rpc(exportName,{p_owner:teacherId});
  expect(exported.error).toBeNull();expect(exported.data.owner_id).toBe(teacherId);
  const backup={p_owner:teacherId,p_backup:exported.data,p_digest:"0".repeat(64)};
  for(const db of [owner,foreign,anonymous])expect((await db.rpc(restoreName,backup)).error?.code).toBe("42501");
  // A deliberately invalid digest cannot initiate a restore, even for the
  // trusted service. Successful clean-target recovery has independent coverage.
  expect((await service.rpc(restoreName,backup)).error).toMatchObject({code:"22023",message:"BACKUP_DIGEST_OR_SIZE_INVALID"});
  for(const db of [foreign,anonymous,service])expect((await db.rpc(exportName,{p_owner:teacherId})).error?.code).toBe("42501");
  const capability={p_teacher:teacherId,p_capability_key:"students.active"};
  expect((await service.rpc("agent_coaching_mutate",mutation)).error).toMatchObject({code:"P0001",message:"UNAUTHENTICATED"});
  expect((await service.rpc("ccp_entitlement_summary",{})).error).toMatchObject({code:"42501",message:"FORBIDDEN"});
  for(const db of [service,anonymous])expect((await db.rpc("ccp_coaching_commit_lesson_observations",commit)).error?.code).toBe("42501");
  expect((await anonymous.rpc("agent_coaching_mutate",mutation)).error?.code).toBe("42501");
  expect((await anonymous.rpc("ccp_entitlement_summary",{})).error?.code).toBe("42501");
  expect((await anonymous.rpc("ccp_effective_capability",capability)).error?.code).toBe("42501");
  expect((await foreign.rpc("agent_coaching_mutate",mutation)).error)
   .toMatchObject({code:"P0001",message:"CONFLICT_OR_NOT_FOUND"});
  expect((await foreign.rpc("ccp_coaching_commit_lesson_observations",commit)).error).toMatchObject({code:"42501",message:"SESSION_NOT_OWNED"});
  expect((await foreign.rpc("ccp_material_catalog_update",materialEdit)).error).toMatchObject({message:"NOT_FOUND"});
  expect((await foreign.rpc("ccp_effective_capability",capability)).error)
   .toMatchObject({code:"42501",message:"FORBIDDEN"});
  const serviceCap=await service.rpc("ccp_effective_capability",capability);
  const ownerCap=await owner.rpc("ccp_effective_capability",capability);
  expect(serviceCap.error).toBeNull();
  expect(ownerCap.error).toBeNull();
  expect(serviceCap.data).toMatchObject({planVersionId:ownerCap.data?.planVersionId,limit:ownerCap.data?.limit});
  for(const [db,count] of [[owner,1],[foreign,0]] as const){
   const ownSummary=await db.rpc("ccp_entitlement_summary");
   expect(ownSummary.error).toBeNull();
   expect(ownSummary.data?.activeStudentCount).toBe(count);
  }

  const receipts=await service.from("agent_tool_receipts").select("teacher_id,idempotency_key")
   .in("idempotency_key",[mutation.p_idempotency_key,commit.p_request]);
  expect(receipts.error).toBeNull();expect(receipts.data).toEqual([]);
  const keptMaterial=await service.from("learning_materials").select("id,title,revision,source_url").eq("id",materialId).single();
  expect(keptMaterial.error).toBeNull();expect(keptMaterial.data).toEqual(material.data);
  const keptSession=await service.from("teaching_sessions").select("id,title,updated_at").eq("id",session.data!.id).single();
  expect(keptSession.error).toBeNull();expect(keptSession.data).toEqual(session.data);
  const unchangedExport=await owner.rpc(exportName,{p_owner:teacherId});
  expect(unchangedExport.error).toBeNull();expect(unchangedExport.data.tables).toEqual(exported.data.tables);
  const acceptedMutation=await owner.rpc("agent_coaching_mutate",mutation);
  expect(acceptedMutation.error).toBeNull();expect(acceptedMutation.data).toMatchObject({entityId:studentId,actorId:teacherId});
  const updated=await owner.rpc("ccp_coaching_commit_lesson_observations",commit);
  expect(updated.error).toBeNull();expect(updated.data.session.title).toBe("Reviewed synthetic title");
  const acceptedEdit=await owner.rpc("ccp_material_catalog_update",materialEdit);
  expect(acceptedEdit.error).toBeNull();
  expect((await owner.from("learning_materials").select("title").eq("id",materialId).single()).data?.title).toBe(materialEdit.p_title);
 }finally{
  for(const id of userIds.reverse()){
   const c=credentials.get(id)!;await eraseNativeSeriesFixture(service,url,id,c.email,c.password);
  }
 }
});
