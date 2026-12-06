import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {financeClient,packageInput} from "./helpers/native-finance";
import {reviewedKey} from "./helpers/native-invoice";
import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {createAssignedPayer} from "./helpers/canonical-payer";
import {delegatedTool} from "./helpers/delegated-mcp";
import {configureSyntheticStudentCapacity} from "./helpers/normalized-entitlements";
import {addDays,toLocalDateString} from "../lib/schedule";

test("PARITY:PARITY-professional-credit-expiry reads exact active issued packages with effective expiration and no inferred funding",async({page,request,isolatedTeacher})=>{
 test.setTimeout(120_000);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const password="SyntheticExpiry123!";
 const zone="Pacific/Kiritimati";
 const asOf=toLocalDateString(new Date(),zone);
 const day=(n:number)=>addDays(asOf,n);
 const ids:{id:string;email:string}[]=[];
 const tool=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=financeClient(page,tool);
 const {data:owner,error:ownerError}=await admin.from("teachers").select("id").eq("email",isolatedTeacher.email).single();
 expect(ownerError).toBeNull();const teacher_id=owner!.id as string;
 await configureSyntheticStudentCapacity(admin,teacher_id,10,5);
 try{
  const email="credit-expiry-foreign-"+randomUUID()+"@example.invalid";
  const identity=await admin.auth.admin.createUser({email,password,email_confirm:true});
  expect(identity.error).toBeNull();const foreignId=identity.data.user!.id;ids.push({id:foreignId,email});
  expect((await admin.from("teachers").insert({id:foreignId,email,display_name:"Synthetic foreign expiry"})).error).toBeNull();
  const outsideResult=await admin.from("workplaces").insert({teacher_id:foreignId,name:"Foreign Credit Workplace",timezone:zone,currency:"USD",locale:"en",kind:"professional",policy:{}}).select("id").single();
  expect(outsideResult.error).toBeNull();const outside=outsideResult.data!.id;
  const place=async(name:string)=>(await f.run("ccp_workplaces_create",{name,timezone:zone,currency:"USD",idempotencyKey:randomUUID()})).entityId;
  const first=await place("Island Workplace"),other=await place("Other Credit Workplace");
  const student=(await f.run("ccp_students_create",{name:"Synthetic Credit Learner",idempotencyKey:randomUUID()})).entityId;
  const archived=(await f.run("ccp_students_create",{name:"Archived Credit Learner",idempotencyKey:randomUUID()})).entityId;
  // Explicit historical enrollment dates only in disposable fixtures.
  for(const [student_id,workplace_id] of [[student,first],[student,other],[archived,first]]){
   expect((await admin.from("workplace_enrollments").insert({teacher_id,student_id,workplace_id,starts_on:day(-60),source:"manual"})).error).toBeNull();
  }
  const accounts=new Map<string,string>();
  for(const [studentId,workplaceId] of [[student,first],[student,other],[archived,first]]){
   const {billingAccountId}=await createAssignedPayer(tool,{studentId,workplaceId,effectiveFrom:day(-60),displayName:"Synthetic private payer"});
   accounts.set(studentId+workplaceId,billingAccountId);
  }
  const pack=async(studentId:string,workplaceId:string,n:number,opts:{unfunded?:boolean;starts?:number;units?:number}={})=>{
   const billingAccountId=accounts.get(studentId+workplaceId)!;
   const r=await f.run("ccp_coaching_create_credit_package",packageInput({studentId,workplaceId,billingAccountId,quantity:opts.units??3,priceMinor:opts.unfunded?7500:0,startsOn:day(opts.starts??-30),expiresOn:day(n)}));
   return r.package.id as string;
  };
  const included=await pack(student,first,0),extendedInto=await pack(student,first,-2),extendedOut=await pack(student,first,2),atEnd=await pack(student,first,14),exhausted=await pack(student,first,4),notIssued=await pack(student,first,5,{unfunded:true}),future=await pack(student,first,6,{starts:2}),elsewhere=await pack(student,other,3),held=await pack(archived,first,3);
  const adjust=async(packageId:string,kind:string,quantity:number,newExpiry:string|null)=>{
   await f.run("ccp_coaching_adjust_package",{packageId,kind,quantity,newExpiry,expectedBalance:3,reason:"Synthetic reviewed entitlement evidence",...reviewedKey()});
  };
  await adjust(extendedInto,"expiry_extension",0,day(5));
  await adjust(extendedOut,"expiry_extension",0,day(20));
  await adjust(exhausted,"forfeiture",3,null);
  await adjust(atEnd,"manual_grant",2,null);
  expect((await tool("ccp_workplace_context_set",{selectedWorkplaceId:first,expectedSelectedWorkplaceId:null,confirmed:true})).error).toBeUndefined();
  const preview=await tool("ccp_students_lifecycle_preview",{studentId:archived});
  expect(preview.error).toBeUndefined();
  expect(preview.data.canArchive).toBe(true);
  const archive=await tool("ccp_students_lifecycle_commit",{
   studentId:archived,mode:"archive",expectedUpdatedAt:preview.data.expectedUpdatedAt,
   selectedWorkplaceIds:[],requestId:randomUUID(),reason:"Synthetic archival holds existing credits",confirmed:true,
  });
  expect(archive.error).toBeUndefined();
  expect(archive.data.archived).toBe(true);

  const snapshot=async()=>Promise.all(["credit_packages","credit_adjustment_events","credit_redemptions","credit_redemption_returns","received_payments","payment_allocations","financial_obligations"].map(async table=>{
   const rows=await admin.from(table).select("*").eq("teacher_id",teacher_id).order(table==="credit_redemption_returns"?"redemption_id":"id");
   expect(rows.error,table).toBeNull();return rows.data;
  }));
  const before=await snapshot();
  const endpoint="/api/dashboard/credit-expiry";
  const route=(id:string)=>endpoint+"?workplaceId="+id;
  const response=await page.request.get(route(first));
  expect(response.status(),await response.text()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("private, no-store");
  const web=await response.json();
  const model=await tool("ccp_professional_credit_expiry_get",{workplaceId:first});
  expect(model.error).toBeUndefined();expect(model.data).toEqual(web);
  expect(web).toMatchObject({status:"ready",workplaceId:first,asOf,through:day(14),timeZone:zone,
   packages:[
    {packageId:included,studentId:student,expiresOn:asOf,unredeemedUnits:3},
    {packageId:extendedInto,studentId:student,expiresOn:day(5),unredeemedUnits:3},
    {packageId:atEnd,studentId:student,expiresOn:day(14),unredeemedUnits:5},
   ],truncated:false});
  for(const hidden of [extendedOut,exhausted,notIssued,future,elsewhere,held,"Synthetic private payer"]){
   expect(JSON.stringify(web)).not.toContain(hidden);
  }
  expect((await page.request.get(route(outside))).status()).toBe(404);
  expect((await tool("ccp_professional_credit_expiry_get",{workplaceId:outside})).error?.code).toBe("WORKPLACE_NOT_FOUND");
  expect((await page.request.get(endpoint)).status()).toBe(400);
  expect((await page.request.get(route(first)+"&workplaceId="+other)).status()).toBe(400);
  await page.setViewportSize({width:320,height:820});
  await page.goto("/dashboard");
  await page.locator(".ccp-quiet-reviews [data-scope=\"collapsible\"][data-part=\"trigger\"]").click();
  const region=page.getByRole("region",{name:"Prepaid packages nearing expiry"});
  await expect(region.getByRole("listitem")).toHaveCount(0);
  await region.getByRole("link",{name:"Review upcoming package expiries"}).focus();
  await page.keyboard.press("Enter");
  await expect(region.getByText(/not a spending forecast or a payment record/)).toBeVisible();
  await expect(region.getByRole("listitem")).toHaveCount(3);
  for(const link of await region.getByRole("link",{name:"Open credit details for Synthetic Credit Learner"}).all())
   await expect(link).toHaveAttribute("href","/students/"+student+"#student-finance");
  expect(await region.evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(await region.evaluate(el=>el.clientWidth)+1);
  expect(await snapshot()).toEqual(before);
 }finally{
  for(const identity of ids)await eraseNativeSeriesFixture(admin,url,identity.id,identity.email,password);
 }
});
