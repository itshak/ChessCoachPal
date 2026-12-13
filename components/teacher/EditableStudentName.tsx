"use client";
import {useState,useRef,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {useTranslations} from "next-intl";
import {Dialog} from "@ark-ui/react/dialog";
import {Portal} from "@ark-ui/react/portal";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import {EditAction} from "@/components/ui/button";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

export function EditableStudentName({studentId,initialName,initialAliases,updatedAt,children}:{studentId:string;initialName:string;initialAliases:string[];updatedAt:string;children?:ReactNode}){
 const router=useRouter(),t=useTranslations("studentDetail"),st=useTranslations("students"),common=useTranslations("common"),nameText=useTranslations("studentName"),toUserError=useLocalizedApiError();
 const [open,setOpen]=useState(false),[name,setName]=useState(initialName),[aliases,setAliases]=useState(initialAliases.join(", ")),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const trigger=useRef<HTMLButtonElement>(null),lock=useRef(false);
 function show(){setName(initialName);setAliases(initialAliases.join(", "));setError("");setOpen(true);}
 async function save(){
  if(lock.current||!name.trim())return;
  lock.current=true;setBusy(true);setError("");
  try{
   const response=await fetch("/api/students/"+encodeURIComponent(studentId),{method:"PUT",headers:{"Content-Type":"application/json","If-Match":JSON.stringify(updatedAt)},body:JSON.stringify({name:name.trim(),nameAliases:aliases.split(",").map(x=>x.trim()).filter(Boolean)})});
   const data=await response.json().catch(()=>null);
   if(!response.ok){setError(response.status===409?t("strengthConflict"):toUserError(data,st("saveProfileError")));return;}
   setOpen(false);router.refresh();
  }catch{setError(st("saveProfileError"));}
  finally{lock.current=false;setBusy(false);}
 }
 return <Dialog.Root open={open} onOpenChange={e=>{if(!busy){if(e.open)show();else setOpen(false)}}} closeOnEscape={!busy} closeOnInteractOutside={!busy} finalFocusEl={()=>trigger.current} lazyMount unmountOnExit>
  <div className="flex min-w-0 items-center gap-2">
   <h1 className="min-w-0 text-2xl font-bold break-words"><bdi dir="auto">{initialName}</bdi></h1>
   <ArkButton type="button" ref={trigger} aria-label={t("editProfile")} title={t("editProfile")} onClick={show} className="ccp-student-symbol-button"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20l4-1 12-12-4-4L4 15z M14 5l5 5"/></svg></ArkButton>
  </div>
  <Portal><Dialog.Backdrop className="ccp-dialog-backdrop"/><Dialog.Positioner className="ccp-dialog-positioner"><Dialog.Content className="ccp-dialog ccp-record-dialog">
   <Dialog.Title className="sr-only">{t("editProfile")}</Dialog.Title><Dialog.CloseTrigger type="button" className="ccp-edit-action ccp-dialog-corner-close" data-action="cancel" disabled={busy} aria-label={common("close")} title={common("close")}><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6 6 18"/></svg></Dialog.CloseTrigger>
   <form className="space-y-3" onSubmit={e=>{e.preventDefault();void save()}}>
    <label className="block text-sm">{st("name")}<ArkInput className="ccp-field-control" dir="auto" required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label className="block text-sm">{t("optionalAliases")}<ArkInput className="ccp-field-control" dir="auto" maxLength={2400} value={aliases} onChange={e=>setAliases(e.target.value)}/></label>
    {error&&<p role="alert" className="text-error text-sm">{error}</p>}
    <div className="flex justify-end"><EditAction kind="save" label={nameText("save")} type="submit" disabled={busy||!name.trim()}/></div>
   </form>
   {children}
  </Dialog.Content></Dialog.Positioner></Portal>
 </Dialog.Root>;
}
