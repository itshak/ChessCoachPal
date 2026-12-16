"use client";

import {ArkButton,ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {useState,useRef} from "react";
import {useTranslations} from "next-intl";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

type Learner={id:string;name:string};
import type {WorkplaceMembershipEndPreview as Preview} from "@/lib/group-membership";
type Reply<T>={ok?:boolean;data?:T;error?:{code:string;message?:string}};

async function action<T>(actionName:string,params:Record<string,unknown>):Promise<T>{
 const reply=await fetch("/api/agent/v1",{
  method:"POST",headers:{"Content-Type":"application/json"},
  body:JSON.stringify({action:actionName,...params}),cache:"no-store",
 });
 const body=await reply.json() as Reply<T>;
 if(!reply.ok||!body.ok||body.data===undefined){
   throw Object.assign(new Error(body.error?.message??body.error?.code??"Operation failed"),{
     code:body.error?.code??"DATABASE_ERROR",
   });
 }
 return body.data;
}

/** Explicit teacher approval is mandatory: preview alone never ends a learner
 * relationship. Finance remains on hold; no refund, transfer, invoice or
 * automatic archive can be inferred from this action.
 */
export function WorkplaceMembershipEndPanel({
 workplaceId,students,enrolledIds,groups,onEnded,
}:{
 workplaceId:string;students:Learner[];enrolledIds:string[];groups:Learner[];
 onEnded:()=>Promise<unknown>;
}){
 const t=useTranslations("coaching");
 const toUserError=useLocalizedApiError();
 const [studentId,setStudentId]=useState("");
 const [preview,setPreview]=useState<Preview|null>(null);
 const [reason,setReason]=useState("");
 const [groupsConfirmed,setGroupsConfirmed]=useState(false);
 const requestRef=useRef<{signature:string;key:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const selected=students.filter(student=>enrolledIds.includes(student.id));
 const field="w-full rounded-lg border border-border bg-surface p-2 text-foreground";
 const button="rounded-lg bg-primary px-4 py-2 font-semibold text-white disabled:opacity-50";
 const choose=(value:string)=>{setStudentId(value);setPreview(null);setGroupsConfirmed(false);requestRef.current=null;setReason("");setMessage("");setError("");};
 const load=async()=>{
  if(!workplaceId||!studentId)return;
  setBusy(true);setError("");setMessage("");setPreview(null);setGroupsConfirmed(false);
  try{
   setPreview(await action<Preview>("workplaces.unenrollPreview",{workplaceId,studentId}));
  }catch(e){setError(toUserError(e,t("operationFailed")));}
  finally{setBusy(false);}
 };
 const commit=async()=>{
  if(!preview||!preview.canEndAfterGroupReview||!studentId||reason.trim().length<8||(preview.activeGroups>0&&!groupsConfirmed))return;
  setBusy(true);setError("");setMessage("");
  try{
   const review={workplaceId,studentId,confirmed:true,expectedRevision:preview.revision,
    groupReviews:preview.affectedGroupMemberships,reason:reason.trim()};
   const signature=JSON.stringify(review);
   if(requestRef.current?.signature!==signature)requestRef.current={signature,key:crypto.randomUUID()};
   await action("workplaces.unenroll",{...review,idempotencyKey:requestRef.current.key});
   requestRef.current=null;
   setPreview(null);setStudentId("");setReason("");
   await onEnded();
   setMessage(t("membershipEndSuccess"));
  }catch(e){setError(toUserError(e,t("operationFailed")));setPreview(null);}
  finally{setBusy(false);}
 };
 return <div className="space-y-3 border-t border-border pt-3">
  <h3 className="font-semibold">{t("membershipEndTitle")}</h3>
  <p className="text-sm text-muted">{t("membershipEndExplain")}</p>
  <label className="block text-sm">{t("membershipEndSelect")}
   <ArkSelect aria-label={t("membershipEndSelect")} className={field}
    value={studentId} onValueChange={selectedValue=>choose(selectedValue)} disabled={busy}>
    <option value="">{t("chooseStudent")}</option>
    {selected.map(student=><option key={student.id} value={student.id}>{student.name}</option>)}
   </ArkSelect>
  </label>
  <ArkButton type="button" className={button} disabled={!studentId||busy}
   onClick={load}>{t("membershipEndPreviewButton")}</ArkButton>
  {preview&&<>
   <p className="text-sm">{t("membershipEndBlockers",{
    groups:preview.activeGroups,sessions:preview.futureSessions,slots:preview.activeSlots,
   })}</p>
   <p className="text-sm">{t("membershipEndCreditHold")}</p>
   {preview.canEndAfterGroupReview?<>
    {preview.affectedGroupMemberships.length>0&&<fieldset className="space-y-2">
     <legend>{t("membershipEndGroupReview")}</legend>
     <ul className="space-y-1">{preview.affectedGroupMemberships.map(g=><li key={g.membershipId}>
      {groups.find(row=>row.id===g.groupId)?.name??g.groupId}: {g.mode==="cancel"?t("groupCancelMode"):t("groupEndMode")+" — "+g.endsOn}
     </li>)}</ul>
     <label className="flex items-center gap-2"><ArkInput type="checkbox" checked={groupsConfirmed} onChange={e=>setGroupsConfirmed(e.target.checked)}/>{t("membershipEndGroupConfirm")}</label>
    </fieldset>}
    <label className="block text-sm">{t("membershipEndReason")}
     <ArkTextarea className={field} value={reason} onChange={e=>setReason(e.target.value)}
      minLength={8} maxLength={1000} required rows={2}/>
    </label>
    <ArkButton type="button" className={button}
     disabled={busy||reason.trim().length<8||(preview.activeGroups>0&&!groupsConfirmed)} onClick={commit}>
      {t("membershipEndConfirmButton")}
    </ArkButton>
   </>:<p className="text-sm text-muted">{t("membershipEndResolveBlockers")}</p>}
  </>}
  {message&&<p className="text-sm text-foreground">{message}</p>}
  {error&&<p className="text-sm text-destructive">{error}</p>}
 </div>;
}
