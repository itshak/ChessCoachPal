"use client";
import {ArkInput,ArkSelect} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {useState} from "react";
import {useTranslations} from "next-intl";
import {useRouter} from "next/navigation";
import {Card} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import type {TeacherPolicy,InvoiceCadence} from "@/lib/schedule";

export function BillingSettingsForm({policy}:{policy:TeacherPolicy}){
 const router=useRouter(),t=useTranslations("ratesSettings"),toUserError=useLocalizedApiError();
 const [currency,setCurrency]=useState(policy.currency),[cadence,setCadence]=useState<InvoiceCadence>(policy.invoice_cadence);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState<string|null>(null);
 const field="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
 async function save(e:React.FormEvent){
  e.preventDefault();setBusy(true);setMessage(null);
  try{
   const res=await fetch("/api/settings/policy",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({currency:currency.trim().toUpperCase(),invoiceCadence:cadence})});
   const body=await res.json().catch(()=>null);
   if(!res.ok){setMessage(toUserError(body,t("saveError")));return;}
   setMessage(t("saved"));router.refresh();
  }catch{setMessage(t("saveError"));}finally{setBusy(false);}
 }
 return <Card padding="sm">
  <h2 className="mb-2 font-semibold">{t("documentSettings")}</h2>
  <p className="mb-4 text-sm text-muted">{t("nativeTermsHint")}</p>
  <form onSubmit={save} className="space-y-3">
   <label className="block text-sm">{t("currency")}<ArkInput required pattern="[A-Za-z]{3}" maxLength={3} className={field} value={currency} onChange={e=>setCurrency(e.target.value)}/></label>
   <label className="block text-sm">{t("invoiceDates")}<ArkSelect className={field} value={cadence} onValueChange={selectedValue=>setCadence(selectedValue as InvoiceCadence)}>
    <option value="monthly">{t("previousMonth")}</option><option value="manual">{t("monthToDate")}</option></ArkSelect></label>
   <Button size="sm" type="submit" disabled={busy}>{busy?t("saving"):t("save")}</Button>
   {message&&<p role="status" className="text-sm text-muted">{message}</p>}
  </form>
 </Card>;
}
