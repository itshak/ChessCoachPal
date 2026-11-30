"use client";

import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {useRef,useState} from "react";
import {useTranslations} from "next-intl";
import {useRouter} from "next/navigation";
import {Field} from "@ark-ui/react/field";
import {Checkbox} from "@ark-ui/react/checkbox";
import {Collapsible} from "@ark-ui/react/collapsible";
import {Button} from "@/components/ui/button";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {RecordDialog} from "@/components/ui/record-dialog";

export function AddStudentDialog({empty=false,initialOpen=false,returnHref}:{
 empty?:boolean;initialOpen?:boolean;returnHref:string;
}){
 const router=useRouter(),t=useTranslations("students"),common=useTranslations("common");
 const toUserError=useLocalizedApiError(),confirm=useConfirm();
 const trigger=useRef<HTMLButtonElement>(null),nameInput=useRef<HTMLInputElement>(null);
 const [open,setOpen]=useState(initialOpen),[name,setName]=useState(""),[birthdate,setBirthdate]=useState("");
 const [contactEmail,setContactEmail]=useState(""),[contactPhone,setContactPhone]=useState(""),[contactName,setContactName]=useState("");
 const [adultSelf,setAdultSelf]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState<string|null>(null);
 const [contactOpen,setContactOpen]=useState(false);
 const inFlight=useRef(false);
 const receipt=useRef<{payload:string;key:string}|null>(null);
 const wantsContact=adultSelf||Boolean(contactEmail.trim()||contactPhone.trim()||contactName.trim());
 const triggerVariant=empty?"secondary":"primary";
 const triggerClass=empty?"ccp-empty-create":"ccp-create-trigger";
 const dirty=Boolean(name||birthdate||contactEmail||contactPhone||contactName||adultSelf);
 function clear(){
  setName("");setBirthdate("");setContactEmail("");setContactPhone("");setContactName("");setAdultSelf(false);setContactOpen(false);setError(null);receipt.current=null;
 }
 async function close(){
  if(inFlight.current)return;
  if(dirty&&!await confirm({message:t("discardNewStudent")}))return;
  setOpen(false);clear();
  if(initialOpen)router.replace(returnHref,{scroll:false});
 }
 async function handleSubmit(e:React.FormEvent){
  e.preventDefault();
  if(!name.trim()||inFlight.current)return;
  if((contactEmail.trim()||contactPhone.trim())&&!adultSelf&&!contactName.trim()){
   setContactOpen(true);setError(t("guardianRequiredError"));return;
  }
  const payload={name:name.trim(),birthdate:birthdate||null,contactEmail:contactEmail.trim()||null,contactPhone:contactPhone.trim()||null,contactName:contactName.trim()||null,adultSelf};
  const serialized=JSON.stringify(payload);
  if(receipt.current?.payload!==serialized)receipt.current={payload:serialized,key:crypto.randomUUID()};
  const idempotencyKey=receipt.current.key;
  inFlight.current=true;setLoading(true);setError(null);
  try{
   const res=await fetch("/api/students",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,idempotencyKey})});
   const data=await res.json().catch(()=>({}));
   if(!res.ok){setError(toUserError(data,t("addFailed")));return;}
   if(typeof data.id!=="string"){setError(t("addFailed"));return;}
   setOpen(false);clear();
   // Preserve the directory query and do not implicitly enroll the new student
   // into a workplace. The canonical student profile is always reachable.
   const query=returnHref.includes("?")?returnHref.slice(returnHref.indexOf("?")):"";
   router.replace("/students/"+encodeURIComponent(data.id)+query,{scroll:false});
   router.refresh();
  }catch{setError(t("addFailed"));}
  finally{inFlight.current=false;setLoading(false);}
 }
 return <RecordDialog open={open} title={t("addButton")} description={t("createDescription")} busy={loading} dirty={dirty}
  onClose={close} initialFocusEl={()=>nameInput.current} finalFocusEl={()=>trigger.current}
  trigger={<Button ref={trigger} type="button" data-testid="add-student-open" aria-haspopup="dialog" aria-expanded={open}
    variant={triggerVariant} className={triggerClass} onClick={()=>{clear();setOpen(true);}}>
    <span aria-hidden="true" className="ccp-create-plus">+</span>{t("addButton")}
  </Button>}>
  <form onSubmit={handleSubmit} className="ccp-record-form">
   <Field.Root required disabled={loading}>
    <Field.Label>{t("name")} <Field.RequiredIndicator/></Field.Label>
    <Field.Input ref={nameInput} type="text" maxLength={120} placeholder={t("name")} value={name} onChange={e=>setName(e.target.value)} className="ccp-field-control" autoComplete="off" dir="auto"/>
   </Field.Root>
   <Field.Root disabled={loading}>
    <Field.Label>{t("birthday")}</Field.Label>
    <Field.Input type="date" value={birthdate} onChange={e=>setBirthdate(e.target.value)} className="ccp-field-control"/>
   </Field.Root>
   <Collapsible.Root open={contactOpen} onOpenChange={e=>setContactOpen(e.open)}>
    <Collapsible.Trigger type="button" className="ccp-record-disclosure" disabled={loading}>
     {t("contactOptional")}<Collapsible.Indicator className="ccp-disclosure-indicator"><span aria-hidden="true">⌄</span></Collapsible.Indicator>
    </Collapsible.Trigger>
    <Collapsible.Content className="ccp-record-form ccp-contact-fields">
     <p className="text-sm text-muted">{t("createContactHint")}</p>
     <Checkbox.Root checked={adultSelf} onCheckedChange={e=>setAdultSelf(e.checked===true)} disabled={loading} className="ccp-checkbox">
      <Checkbox.HiddenInput/><Checkbox.Control className="ccp-checkbox-control"><Checkbox.Indicator>✓</Checkbox.Indicator></Checkbox.Control>
      <Checkbox.Label>{t("adultSelf")}</Checkbox.Label>
     </Checkbox.Root>
     <Field.Root required={contactOpen&&wantsContact&&!adultSelf} disabled={loading}>
      <Field.Label>{adultSelf?t("contactNameOptional"):wantsContact?t("guardianNameRequired"):t("guardianName")}</Field.Label>
      <Field.Input type="text" value={contactName} onChange={e=>setContactName(e.target.value)} className="ccp-field-control" dir="auto"/>
     </Field.Root>
     <Field.Root disabled={loading}><Field.Label>{t("email")}</Field.Label><Field.Input type="email" value={contactEmail} onChange={e=>setContactEmail(e.target.value)} className="ccp-field-control" dir="ltr"/></Field.Root>
     <Field.Root disabled={loading}><Field.Label>{t("phone")}</Field.Label><Field.Input type="tel" value={contactPhone} onChange={e=>setContactPhone(e.target.value)} className="ccp-field-control" dir="ltr"/></Field.Root>
    </Collapsible.Content>
   </Collapsible.Root>
   {error&&<p role="alert" className="text-error text-sm">{error}</p>}
   <div className="ccp-record-dialog-actions">
    <Button type="button" variant="secondary" disabled={loading} onClick={close}>{common("cancel")}</Button>
    <Button type="submit" disabled={loading||!name.trim()}>{loading?t("adding"):t("addButton")}</Button>
   </div>
  </form>
 </RecordDialog>;
}
