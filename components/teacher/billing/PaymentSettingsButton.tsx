"use client";

import {useRef,useState,useSyncExternalStore} from "react";
import {useTranslations} from "next-intl";
import {useRouter} from "next/navigation";
import Link from "next/link";
import {Button} from "@/components/ui/button";
import {RecordDialog} from "@/components/ui/record-dialog";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {PaymentsSettingsForm} from "@/components/teacher/settings/PaymentsSettingsForm";
import type {TeacherPolicy} from "@/lib/schedule";
import type {StripeKeyStatus} from "@/lib/billing";

const subscribeReady=()=>()=>{};
const browserReady=()=>true;
const serverReady=()=>false;

export function PaymentSettingsButton({policy,teacherId,stripeStatus,initiallyOpen=false}:{
 policy:TeacherPolicy;teacherId:string;stripeStatus:StripeKeyStatus;initiallyOpen?:boolean;
}){
 const [open,setOpen]=useState(initiallyOpen),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false);
 const ready=useSyncExternalStore(subscribeReady,browserReady,serverReady);
 const t=useTranslations("paymentModal"),planner=useTranslations("planner");
 const trigger=useRef<HTMLButtonElement>(null),heading=useRef<HTMLHeadingElement>(null),confirm=useConfirm(),router=useRouter();
 const close=()=>{setOpen(false);setDirty(false);setBusy(false);};
 async function requestClose(){
  if(busy)return false;
  if(dirty&&!await confirm({message:planner("discard")}))return false;
  close();return true;
 }
 return <RecordDialog open={open&&ready} title={t("title")} busy={busy} dirty={dirty}
   onClose={()=>{void requestClose();}} initialFocusEl={()=>heading.current} finalFocusEl={()=>trigger.current}
   trigger={<Button ref={trigger} type="button" variant="secondary" className="coach-icon"
     disabled={!ready} aria-haspopup="dialog" aria-expanded={open&&ready} aria-label={t("title")} title={t("title")} onClick={()=>setOpen(true)}>
     <LibraryIcon name="adjust"/>
   </Button>}>
  <h2 ref={heading} tabIndex={-1} data-testid="payment-settings-heading" className="font-semibold text-lg">{t("title")}</h2>
  <p className="text-sm text-muted">{t("description")}{" "}
   <Link href="/help#billing-payments" className="text-primary hover:underline" onClick={e=>{
    e.preventDefault();void requestClose().then(ok=>{if(ok)router.push("/help#billing-payments");});
   }}>{t("help")}</Link>
  </p>
  <PaymentsSettingsForm policy={policy} teacherId={teacherId} stripeStatus={stripeStatus}
    embedded onBusyChange={setBusy} onDirtyChange={setDirty} onSaved={close}/>
 </RecordDialog>;
}
