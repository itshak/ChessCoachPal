"use client";

import {Field} from "@ark-ui/react/field";
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {useTranslations} from "next-intl";
import {Button,EditAction} from "@/components/ui/button";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

/** Name-only creation. The same atomic website/MCP transaction owns the write.
 * A retry after an uncertain response retains its original request ID. */
export function InlineStudentCreate({initialOpen=false,returnHref,heading,children}:{initialOpen?:boolean;returnHref:string;heading:ReactNode;children?:ReactNode}){
 const t=useTranslations("students"),common=useTranslations("common"),router=useRouter();
 const confirm=useConfirm(),toUserError=useLocalizedApiError();
 const trigger=useRef<HTMLButtonElement>(null),input=useRef<HTMLInputElement>(null);
 const [open,setOpen]=useState(initialOpen),[name,setName]=useState(""),[busy,setBusy]=useState(false);
 const [error,setError]=useState<string|null>(null);
 const inFlight=useRef(false);
 const receipt=useRef<{name:string;key:string}|null>(null);
 const dirty=open&&Boolean(name.trim());
 useEffect(()=>{if(open&&!busy)input.current?.focus();},[open,busy]);
 useEffect(()=>{
  if(!dirty&&!busy)return;
  const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
  let checking=false;
  const guard=(event:MouseEvent)=>{
   if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   const link=event.target instanceof Element?event.target.closest("a[href]"):null;
   if(!(link instanceof HTMLAnchorElement)||link.target||link.hasAttribute("download"))return;
   const url=new URL(link.href,window.location.href);
   if(url.origin!==window.location.origin)return;
   if(url.pathname===window.location.pathname&&url.search===window.location.search)return;
   event.preventDefault();event.stopPropagation();
   if(inFlight.current||checking)return;
   checking=true;
   void confirm({message:t("discardNewStudent")}).then(approved=>{
    checking=false;
    if(approved){setName("");setOpen(false);setError(null);receipt.current=null;router.push(url.pathname+url.search+url.hash);}
   });
  };
  window.addEventListener("beforeunload",warn);
  document.addEventListener("click",guard,true);
  return()=>{window.removeEventListener("beforeunload",warn);document.removeEventListener("click",guard,true);};
 },[dirty,busy,confirm,router,t]);
 function reset(){
  setName("");setError(null);setOpen(false);receipt.current=null;
 }
 async function cancel(){
  if(inFlight.current)return;
  if(name.trim()&&!await confirm({message:t("discardNewStudent")}))return;
  reset();
  if(initialOpen)router.replace(returnHref,{scroll:false});
  requestAnimationFrame(()=>trigger.current?.focus());
 }
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const trimmed=name.trim();
  if(!trimmed||inFlight.current)return;
  inFlight.current=true;setBusy(true);setError(null);
  try{
   // Exact active and archived name/alias resolution is read-only and shared with MCP.
   // Never silently merge identities. A legitimate same-name student is allowed
   // after the teacher explicitly decides to create a distinct record.
   if(receipt.current?.name!==trimmed){
    const lookup=await fetch("/api/students/resolve",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({names:[trimmed],includeArchived:true})});
    const result=await lookup.json().catch(()=>null);
    const resolution=result?.resolutions?.[0];
    if(!lookup.ok||!["resolved","ambiguous","archived","not_found"].includes(resolution?.status)){
     setError(t("identityLookupFailed"));return;
    }
    if(resolution.status!=="not_found"&&!await confirm({message:t("confirmSameName")}))return;
    receipt.current={name:trimmed,key:crypto.randomUUID()};
   }
   const response=await fetch("/api/students",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({name:trimmed,idempotencyKey:receipt.current.key})});
   const data=await response.json().catch(()=>({}));
   if(!response.ok){setError(toUserError(data,t("addFailed")));return;}
   if(typeof data.id!=="string"){setError(t("addFailed"));return;}
   reset();
   // A create is not enrollment. Keep the workplace context unchanged.
   // Clear search and archived filters so the new active learner can be seen
   // wherever they are in the effective roster.
   router.push("/students/"+encodeURIComponent(data.id),{scroll:false});
   router.refresh();
  }catch{setError(t("addFailed"));}
  finally{inFlight.current=false;setBusy(false);}
 }
 return <div className="min-w-0">
  <div className="flex min-w-0 items-center justify-between gap-2">{heading}
  <Button ref={trigger} type="button" variant="ghost" data-testid="add-student-open" aria-keyshortcuts="Alt+Shift+N"
   aria-label={t("addButton")} title={t("addButton")} aria-expanded={open}
   className="!p-0 min-h-11 min-w-11 text-primary" disabled={busy} onClick={()=>{if(open){void cancel();}else{setOpen(true);}}}>
   <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
  </Button></div>
  {children}
  {open&&<form data-testid="inline-student-create" aria-label={t("addButton")} onSubmit={submit} className="mb-3 min-w-0 flex flex-wrap items-start gap-2"
   onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();void cancel();}}}>
   <Field.Root className="min-w-0 flex-1" required disabled={busy} invalid={Boolean(error)}>
    <Field.Label className="sr-only">{t("name")}</Field.Label>
    <Field.Input ref={input} className="ccp-field-control" value={name} maxLength={120} placeholder={t("name")}
     autoComplete="off" dir="auto" onChange={e=>{setName(e.target.value);setError(null);}}/>
    {error&&<Field.ErrorText role="alert" className="text-sm text-error">{error}</Field.ErrorText>}
   </Field.Root>
   <div className="flex items-center justify-end gap-1">
    <EditAction kind="cancel" type="button" label={common("cancel")} onClick={cancel} disabled={busy}/>
    <EditAction kind="save" type="submit" label={busy?t("adding"):t("addButton")} disabled={busy||!name.trim()}/>
   </div>
  </form>}
 </div>;
}
