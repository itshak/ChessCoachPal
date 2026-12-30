"use client";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {ArkButton,ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {useLocale,useTranslations} from "next-intl";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {formatMoney} from "@/lib/billing";
type Obligation={id:string;billing_account_id:string;liability_decision_id:string|null;period_assessment_id:string|null;kind:string;amount_cents:number;currency:string;agreement_version_id:string|null;period_start:string};
type Payment={id:string;amount_cents:number;currency:string;billing_account_id:string;method:string;method_label:string|null;provenance:string};
type Allocation={id:string;amount_cents:number;received_payment_id:string;obligation_id:string};
type Version={id:string;agreement_role:string;model:string;revision:number;currency:string;effective_from:string;workplace_id:string};
type Session={id:string;title:string;starts_at:string;actual_starts_at:string|null;status:string;workplace_id:string};
type Choice={id:string;name:string};
type Terms={session_id:string;student_id:string|null;role:string;version_id:string|null;review_revision:number};
type Component={id:string;version_id:string;kind:string;component_role:string;eligibility:string;amount_minor:number|null;rate_basis_points:number|null};
type Ledger={obligations:Obligation[];receivedPayments:Payment[];allocations:Allocation[];
 reversals:Array<{id:string;kind:string;amount_cents:number}>;
 versions:Version[];sessions:Session[];students:Choice[];groups:(Choice&{workplace_id:string})[];
 workplaces:(Choice&{currency:string})[];participants:{session_id:string;student_id:string}[];
 terms:Terms[];components:Component[];limitPerCategory:number};
type Account={id:string;displayName:string;status:string};
type Action="terms"|"approve"|"period"|"periodReview"|"payment"|"allocate"|"reverse"|"report"|"providerRefund"|"reversePeriodSplit";
type TermsPreview={previewHash:string;sessionId:string;serviceOn:string;previousVersionId:string|null;nextVersionId:string|null;previousPayer:string|null;nextPayer:string|null;nextRevision:number};
type RefundList={paymentId:string;items:(RefundReview&{reconciled:boolean})[];nextAfter:string|null;providerPageCount:number};
type RefundReview={paymentId:string;refundId:string;amountMinor:number;currency:string;refundedAt:string};
type PeriodReview={total:number;offset:number;limit:number;items:{versionId:string;agreementId:string;revision:number;billingAccountId:string;groupId:string|null;status:string;blockedReason:string|null;amountMinor:number|null;previewHash:string|null}[]};
type LiabilityPortion={billingAccountId:string;amountMinor:number;reason:string};
type Preview={liabilityPortions?:LiabilityPortion[];previewHash:string;amountMinor:number;currency:string;accountId:string|null;
 components:Array<{componentId:string;kind:string;unroundedMinor:number}>;
 actualMinutes?:number;serviceOn?:string;periodStart?:string;periodEnd?:string;billable?:boolean};
type Category='coach_earning'|'period_compensation'|'participant_charge'|'participant_period'|'package_purchase'|'total';
type Balance={kind:Category;obligationCount:number;correctedPostedMinor:number;netAllocatedMinor:number;outstandingMinor:number};
type Report={currency:string;settlementBasis:"current"|"recorded_as_of";recordedAsOf:string|null;categories:Balance[];totals:Omit<Balance,"kind">};
const empty:Ledger={obligations:[],receivedPayments:[],allocations:[],reversals:[],versions:[],sessions:[],students:[],groups:[],workplaces:[],participants:[],terms:[],components:[],limitPerCategory:100};
const field="mt-1 w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground";
async function getJson<T>(url:string,init?:RequestInit):Promise<T>{
 const res=await fetch(url,{cache:"no-store",...init}),value=await res.json().catch(()=>null);
 if(!res.ok)throw Object.assign(new Error(value?.error??"Request failed"),{code:value?.code});
 return value as T;
}
const post=<T,>(url:string,input:unknown)=>getJson<T>(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
export function NativeFinanceLedgerPanel({initialRefund=null}:{initialRefund?:{paymentId:string;refundId:string}|null}){
 const confirmAction=useConfirm(),t=useTranslations("nativeFinance"),common=useTranslations("common"),locale=useLocale(),apiError=useLocalizedApiError();
 const money=(minor:number,currency:string)=>formatMoney(minor,currency,locale);
 const [ledger,setLedger]=useState<Ledger>(empty),[allAccounts,setAccounts]=useState<Account[]>([]);
 const [availability,setAvailability]=useState<"loading"|"ready"|"unavailable">("loading");
 const accounts=allAccounts.filter(x=>x.status==="active");
 const [action,setAction]=useState<Action>(initialRefund?"providerRefund":"approve");
 const [versionId,setVersionId]=useState(""),[accountId,setAccountId]=useState("");
 const [sessionId,setSessionId]=useState(""),[studentId,setStudentId]=useState(""),[groupId,setGroupId]=useState("");
 const [role,setRole]=useState("coach_earning"),[selectedExtras,setSelectedExtras]=useState<string[]>([]);
 const [split,setSplit]=useState(false),[liabilities,setLiabilities]=useState<LiabilityPortion[]>([{billingAccountId:"",amountMinor:0,reason:""},{billingAccountId:"",amountMinor:0,reason:""}]);
 const resetSplit=()=>{setSplit(false);setLiabilities([{billingAccountId:"",amountMinor:0,reason:""},{billingAccountId:"",amountMinor:0,reason:""}]);};
 const setPortion=(index:number,patch:Partial<LiabilityPortion>)=>setLiabilities(old=>old.map((p,i)=>i===index?{...p,...patch}:p));
 const [workplaceId,setWorkplaceId]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState("");
 const [currency,setCurrency]=useState("ILS"),[amount,setAmount]=useState(0);
 const [method,setMethod]=useState("bank_transfer"),[methodLabel,setMethodLabel]=useState(""),[reference,setReference]=useState(""),[note,setNote]=useState("");
 const [receivedAt,setReceivedAt]=useState(""),[paymentId,setPaymentId]=useState(initialRefund?.paymentId??""),[obligationId,setObligationId]=useState("");
 const [refundId,setRefundId]=useState(initialRefund?.refundId??""),[refundReview,setRefundReview]=useState<RefundReview|null>(null),[refundPackage,setRefundPackage]=useState(false),[refundPackageId,setRefundPackageId]=useState(""),[refundAllocationId,setRefundAllocationId]=useState(""),[refundQuantity,setRefundQuantity]=useState(""),[refundBalance,setRefundBalance]=useState("");
 const [refundList,setRefundList]=useState<RefundList|null>(null);
 const [effectiveAt,setEffectiveAt]=useState("");
 const [recordedAsOf,setRecordedAsOf]=useState("");
 const [kind,setKind]=useState("allocation_reversal"),[targetId,setTargetId]=useState(""),[reason,setReason]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [review,setReview]=useState<{key:string;preview:Preview}|null>(null);
 const [termsReview,setTermsReview]=useState<{key:string;preview:TermsPreview}|null>(null);
 const [periodReview,setPeriodReview]=useState<{key:string;value:PeriodReview}|null>(null);
 const [reportResult,setReport]=useState<{key:string;value:Report}|null>(null);
 const retry=useRef<{payload:string;request:string}|null>(null);
 async function refresh(){
  setAvailability("loading");
  try{const [l,p]=await Promise.all([getJson<Ledger>("/api/finance-ledger"),getJson<Account[]>("/api/billing-accounts")]);
   setLedger(l);setAccounts(p);setAvailability("ready");
  }catch(e){setAvailability("unavailable");throw e;}
 }
 useEffect(()=>{
  void refresh().catch(e=>setError(apiError(e,t("loadFailed"))));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 const version=ledger.versions.find(x=>x.id===versionId);
 const names=new Map(ledger.students.map(x=>[x.id,x.name]));
 const roster=ledger.participants.filter(x=>x.session_id===sessionId);
 const frozen=ledger.terms.filter(x=>x.session_id===sessionId&&x.role===role&&x.student_id===(role==="coach_earning"?null:studentId)).sort((a,b)=>b.review_revision-a.review_revision)[0];
 const extras=ledger.components.filter(x=>x.version_id===frozen?.version_id&&x.component_role==="extra"&&x.eligibility==="teacher_selected");
 const targets=kind==="allocation_reversal"?ledger.allocations:kind==="payment_refund"?ledger.receivedPayments:ledger.obligations;
 const occurrence={sessionId,studentId:role==="coach_earning"?null:studentId,role,selectedExtras:[...selectedExtras].sort(),liabilityPortions:role==="participant_charge"&&split?liabilities:null};
 const period={versionId,studentId:studentId||null,groupId:groupId||null,periodStart:from,periodEnd:to,liabilityPortions:version?.agreement_role==="participant_charge"&&split?liabilities:null};
 const reviewInput=action==="period"?period:occurrence;
 const reviewKey=JSON.stringify({action,input:reviewInput});
 const activeReview=review?.key===reviewKey?review.preview:null;
 const termsInput={sessionId,studentId:null,role:"coach_earning"};
 const termsKey=JSON.stringify(termsInput),activeTerms=termsReview?.key===termsKey?termsReview.preview:null;
 function changeAction(value:Action){if(value!=="report"&&allAccounts.some(x=>x.id===accountId&&x.status!=="active"))setAccountId("");setAction(value);setReview(null);setTermsReview(null);setReason("");setReport(null);setPeriodReview(null);setRefundReview(null);setRefundList(null);setError("");setNotice("");setStudentId("");setGroupId("");setSelectedExtras([]);resetSplit();retry.current=null;}
 function requestKey(payload:unknown){
  const encoded=JSON.stringify(payload);
  if(retry.current?.payload!==encoded)retry.current={payload:encoded,request:crypto.randomUUID()};
  return retry.current.request;
 }
 const periodScope={workplaceId,periodStart:from,periodEnd:to,currency,billingAccountId:accountId||null};
 const periodKey=JSON.stringify(periodScope),reviewPage=periodReview?.key===periodKey?periodReview.value:null;
 async function loadPeriods(offset=0){
  setBusy(true);setError("");
  try{setPeriodReview({key:periodKey,value:await post<PeriodReview>("/api/coaching/period.review",{...periodScope,offset,limit:30})});}
  catch(e){setError(apiError(e,t("loadFailed")));}finally{setBusy(false);}
 }
 async function listRefunds(after:string|null=null){
  if(!paymentId||busy)return;
  setBusy(true);setError("");
  try{setRefundList(await post<RefundList>("/api/finance-ledger/provider-refunds",{operation:"list",paymentId,after,limit:30}));}
  catch(e){setError(apiError(e,t("loadFailed")));}finally{setBusy(false);}
 }
 async function submit(event:FormEvent){
  event.preventDefault();if(busy||availability!=="ready")return;setError("");setNotice("");setBusy(true);
  try{
   if(action==="terms"){
    if(!activeTerms){
     setTermsReview({key:termsKey,preview:await post<TermsPreview>("/api/coaching/terms.preview",termsInput)});
     return;
    }
    if(reason.trim().length<8)return;
    if(!await confirmAction({message:t("confirmTermsReview",{date:activeTerms.serviceOn})}))return;
    const payload={...termsInput,expectedHash:activeTerms.previewHash,reason:reason.trim(),confirmed:true};
    await post("/api/coaching/terms.commit",{...payload,idempotencyKey:requestKey(payload)});
    setTermsReview(null);setReason("");setNotice(t("saved"));retry.current=null;
    await refresh();return;
   }
   if(action==="providerRefund"){
    const input={paymentId,refundId:refundId.trim()};
    if(!refundReview||refundReview.paymentId!==paymentId||refundReview.refundId!==input.refundId){
     setRefundReview(await post<RefundReview>("/api/finance-ledger/provider-refunds",{operation:"preview",...input}));return;
    }
    const payload={...input,amountMinor:refundReview.amountMinor,currency:refundReview.currency,package:refundPackage?{packageId:refundPackageId,allocationId:refundAllocationId,quantity:Number(refundQuantity),expectedBalance:Number(refundBalance)}:null,reason:reason.trim(),confirmed:true};
    if(!await confirmAction({message:t("confirmProviderRefund",{amount:money(payload.amountMinor,payload.currency)})}))return;
    await post("/api/finance-ledger/provider-refunds",{operation:"commit",...payload,idempotencyKey:requestKey(payload)});
    setRefundReview(null);setRefundList(null);setRefundId("");setNotice(t("saved"));await refresh();return;
   }
   if(action==="reversePeriodSplit"){
    const payload={assessmentId:targetId,reason:reason.trim(),confirmed:true};
    if(!await confirmAction({message:t("confirmPeriodSplitReversal")}))return;
    await post("/api/coaching/period.reverseSplit",{...payload,idempotencyKey:requestKey(payload)});
    setNotice(t("saved"));setTargetId("");setReason("");await refresh();return;
   }
   if(action==="periodReview"){await loadPeriods();return;}
   if(action==="report"){
    const filters={workplaceId,from,to,currency,billingAccountId:accountId||null,recordedAsOf:recordedAsOf?new Date(recordedAsOf).toISOString():null};
    setReport({key:reportKey,value:await post<Report>("/api/coaching/finance.read",filters)});
    return;
   }
   if(action==="approve"||action==="period"){
    if(!activeReview){
     const preview=await post<Preview>("/api/coaching/"+(action==="approve"?"occurrence.preview":"period.preview"),reviewInput);
     setReview({key:reviewKey,preview});return;
    }
    if(!(await confirmAction({message:t("confirmReviewed",{amount:money(activeReview.amountMinor,activeReview.currency)})})))return;
    const payload={...reviewInput,expectedHash:activeReview.previewHash,confirmed:true};
    await post(action==="approve"?"/api/finance-ledger/obligations":"/api/coaching/period.post",{...payload,idempotencyKey:requestKey(payload)});
    setReview(null);
   }else{
    const endpoint=action==="payment"?"payments":action==="allocate"?"allocations":"reversals";
    const payload=action==="payment"?{billingAccountId:accountId,currency,amountMinor:amount,
      receivedAt:new Date(receivedAt).toISOString(),method,methodLabel:methodLabel.trim()||null,reference:reference.trim()||null,note}
     :action==="allocate"?{paymentId,obligationId,amountMinor:amount}
     :{kind,targetId,amountMinor:amount,reason:reason.trim(),effectiveAt:effectiveAt?new Date(effectiveAt).toISOString():null};
    if(!(await confirmAction({message:t("confirm")})))return;
    await post("/api/finance-ledger/"+endpoint,{...payload,idempotencyKey:requestKey({action,payload}),confirmed:true});
   }
   setNotice(t("saved"));
   setAmount(0);setReference("");setNote("");setReason("");setReview(null);
   try{await refresh();}catch(e){setError(apiError(e,t("loadFailed")));}
  }catch(e){setError(apiError(e,t("saveFailed")));}
  finally{setBusy(false);}
 }
 const reportKey=JSON.stringify({workplaceId,from,to,currency,billingAccountId:accountId||null,recordedAsOf});
 const report=reportResult?.key===reportKey?reportResult.value:null;
 const moneyAction=action==="payment"||action==="allocate"||action==="reverse";
 return <section aria-label={t("title")} className="mb-8 space-y-4 rounded-xl border border-border bg-surface p-5">
  <h2 className="text-lg font-semibold">{t("title")}</h2>
  <p className="sr-only">{t("description")}</p><p className="text-xs text-muted">{t("warning")}</p>
  {error&&<p role="alert" className="text-sm text-error">{error}</p>}
  {notice&&<p role="status" className="text-sm">{notice}</p>}
  {availability==="loading"&&!notice&&<p role="status">{common("loading")}</p>}
  {availability==="unavailable"&&<ArkButton type="button" className="ccp-quiet-action" disabled={busy} onClick={()=>{setError("");void refresh().catch(e=>setError(apiError(e,t("loadFailed"))));}}>{common("retry")}</ArkButton>}
  {availability==="ready"&&<><form onSubmit={submit} className="space-y-3 ccp-finance-form">
   <label className="block text-sm">{t("action")}
    <ArkSelect aria-label={t("action")} className={field} value={action} disabled={busy} onChange={e=>changeAction(e.target.value as Action)}>
     <option value="approve">{t("approve")}</option><option value="terms">{t("reviewInstructorTerms")}</option><option value="period">{t("approvePeriod")}</option><option value="periodReview">{t("reviewPeriods")}</option>
     <option value="payment">{t("payment")}</option><option value="allocate">{t("allocate")}</option>
     <option value="reverse">{t("reverse")}</option><option value="reversePeriodSplit">{t("reversePeriodSplit")}</option><option value="providerRefund">{t("providerRefund")}</option><option value="report">{t("report")}</option>
    </ArkSelect>
   </label>
   {(action==="approve"||action==="terms")&&<>
    <label className="block text-sm">{t("completedLesson")}
     <ArkSelect aria-label={t("completedLesson")} required className={field} value={sessionId} disabled={busy} onChange={e=>{setSessionId(e.target.value);setStudentId("");setSelectedExtras([]);setTermsReview(null);setReason("");resetSplit();}}>
      <option value="">{t("select")}</option>
      {ledger.sessions.map(s=><option key={s.id} value={s.id}>{s.title} · {new Date(s.actual_starts_at??s.starts_at).toLocaleString(locale,{dateStyle:"medium",timeStyle:"short"})} · {s.status}</option>)}
     </ArkSelect>
    </label>
    {action==="approve"&&<><label className="block text-sm">{t("obligationRole")}
     <ArkSelect className={field} value={role} onChange={e=>{setRole(e.target.value);setStudentId("");setSelectedExtras([]);resetSplit();}}>
      <option value="coach_earning">{t("coachEarning")}</option><option value="participant_charge">{t("participantCharge")}</option>
     </ArkSelect>
    </label>
    {role==="participant_charge"&&<label className="block text-sm">{t("student")}
     <ArkSelect required className={field} value={studentId} onChange={e=>{setStudentId(e.target.value);setSelectedExtras([]);resetSplit();}}>
      <option value="">{t("select")}</option>{roster.map(x=><option key={x.student_id} value={x.student_id}>{names.get(x.student_id)??x.student_id}</option>)}
     </ArkSelect></label>}
    {extras.length>0&&<fieldset className="space-y-2"><legend className="text-sm font-medium">{t("extras")}</legend>
     {extras.map(x=><label key={x.id} className="flex items-center gap-2 text-sm"><ArkInput type="checkbox" checked={selectedExtras.includes(x.id)}
      onChange={e=>setSelectedExtras(old=>e.target.checked?[...old,x.id]:old.filter(id=>id!==x.id))}/>{x.kind} · {x.amount_minor??x.rate_basis_points}</label>)}
    </fieldset>}
    {sessionId&&!frozen?.version_id&&<p className="text-sm text-muted">{t("noFrozenTerms")}</p>}</>}
    {action==="terms"&&<>
     <p className="text-sm text-muted">{t("termsReviewHelp")}</p>
     {activeTerms&&<section aria-label={t("reviewInstructorTerms")} className="rounded-lg border border-border p-3 space-y-2 text-sm">
      <p>{activeTerms.serviceOn} · {t("termsReviewRevision",{revision:activeTerms.nextRevision})}</p>
      <dl className="space-y-2 break-words">
       <dt className="font-medium">{t("previousTermsVersion")}</dt><dd>{activeTerms.previousVersionId??"—"}</dd>
       <dt className="font-medium">{t("nextTermsVersion")}</dt><dd>{activeTerms.nextVersionId??"—"}</dd>
       <dt className="font-medium">{t("previousTermsPayer")}</dt><dd>{allAccounts.find(a=>a.id===activeTerms.previousPayer)?.displayName??activeTerms.previousPayer??t("noPayer")}</dd>
       <dt className="font-medium">{t("nextTermsPayer")}</dt><dd>{allAccounts.find(a=>a.id===activeTerms.nextPayer)?.displayName??activeTerms.nextPayer??t("noPayer")}</dd>
      </dl>
      <label className="block text-sm">{t("reason")}<ArkTextarea aria-label={t("reason")} required disabled={busy} minLength={8} maxLength={1000} className={field} value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <ArkButton type="button" disabled={busy} onClick={()=>{setTermsReview(null);setReason("");retry.current=null;}}>{t("refreshTermsReview")}</ArkButton>
     </section>}
    </>}
   </>}
   {action==="period"&&<>
    <label className="block text-sm">{t("agreementVersion")}
     <ArkSelect aria-label={t("agreementVersion")} required className={field} value={versionId} onChange={e=>{setVersionId(e.target.value);setStudentId("");setGroupId("");resetSplit();}}>
      <option value="">{t("select")}</option>
      {ledger.versions.filter(v=>!["unpaid","waived","prepaid","per_lesson"].includes(v.model)).map(v=><option key={v.id} value={v.id}>{ledger.workplaces.find(w=>w.id===v.workplace_id)?.name??v.workplace_id} · {v.model} · {v.currency} · {v.effective_from} · v{v.revision}</option>)}
     </ArkSelect>
    </label>
    {version?.agreement_role==="participant_charge"&&<>
     <label className="block text-sm">{t("student")}<ArkSelect className={field} value={studentId} onChange={e=>{setStudentId(e.target.value);setGroupId("");}}><option value="">{t("select")}</option>{ledger.students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</ArkSelect></label>
     <label className="block text-sm">{t("group")}<ArkSelect className={field} value={groupId} onChange={e=>{setGroupId(e.target.value);setStudentId("");}}><option value="">{t("select")}</option>{ledger.groups.filter(g=>g.workplace_id===version.workplace_id).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</ArkSelect></label>
    </>}
   </>}
    {((action==="approve"&&role==="participant_charge")||(action==="period"&&version?.agreement_role==="participant_charge"))&&<fieldset className="space-y-2 rounded-lg border border-border p-3">
     <legend>{t("splitPayers")}</legend>
     <label className="flex gap-2 items-center text-sm"><ArkInput type="checkbox" checked={split} onChange={e=>setSplit(e.target.checked)}/>{t("enableSplit")}</label>
     {split&&<><p className="text-xs text-muted">{t("splitPayersHelp")}</p>
      {liabilities.map((p,i)=><div key={i} className="grid gap-2 sm:grid-cols-2 rounded-lg border border-border p-2">
       <label className="text-sm">{t("account")}<ArkSelect required value={p.billingAccountId} className={field} onChange={e=>setPortion(i,{billingAccountId:e.target.value})}><option value="">{t("select")}</option>{accounts.filter(a=>a.id===p.billingAccountId||!liabilities.some(x=>x.billingAccountId===a.id)).map(a=><option key={a.id} value={a.id}>{a.displayName}</option>)}</ArkSelect></label>
       <label className="text-sm">{t("cents")}<ArkInput required type="number" min={1} max={1000000000} step={1} value={p.amountMinor} className={field} onChange={e=>setPortion(i,{amountMinor:Number(e.target.value)})}/></label>
       <label className="text-sm sm:col-span-2">{t("reason")}<ArkTextarea required minLength={8} maxLength={1000} value={p.reason} className={field} onChange={e=>setPortion(i,{reason:e.target.value})}/></label>
       <ArkButton type="button" disabled={liabilities.length<=2} onClick={()=>setLiabilities(old=>old.filter((_,j)=>j!==i))}>{t("removeLiabilityPortion")}</ArkButton>
      </div>)}
      <ArkButton type="button" disabled={liabilities.length>=8} onClick={()=>setLiabilities(old=>[...old,{billingAccountId:"",amountMinor:0,reason:""}])}>{t("addLiabilityPortion")}</ArkButton>
     </>}
    </fieldset>}
   {action==="reversePeriodSplit"&&<>
    <label className="block text-sm">{t("reversePeriodSplit")}<ArkSelect required className={field} value={targetId} onChange={e=>setTargetId(e.target.value)}><option value="">{t("select")}</option>{[...new Set(ledger.obligations.flatMap(o=>o.period_assessment_id?[o.period_assessment_id]:[]))].map(id=><option key={id} value={id}>{id}</option>)}</ArkSelect></label>
    <label className="block text-sm">{t("reason")}<ArkTextarea required minLength={8} maxLength={1000} className={field} value={reason} onChange={e=>setReason(e.target.value)}/></label>
   </>}
   {(action==="report"||action==="periodReview")&&<label className="block text-sm">{t("workplace")}<ArkSelect aria-label={t("workplace")} required className={field} value={workplaceId} onChange={e=>{setWorkplaceId(e.target.value);setCurrency(ledger.workplaces.find(w=>w.id===e.target.value)?.currency??currency);}}><option value="">{t("select")}</option>{ledger.workplaces.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</ArkSelect></label>}
   {(action==="period"||action==="report"||action==="periodReview")&&<div className="ccp-form-grid">
    <label className="text-sm">{t("from")}<ArkInput aria-label={t("from")} required type="date" className={field} value={from} onChange={e=>setFrom(e.target.value)}/></label>
    <label className="text-sm">{t("to")}<ArkInput aria-label={t("to")} required type="date" className={field} value={to} onChange={e=>setTo(e.target.value)}/></label>
   </div>}
   {(action==="payment"||action==="report"||action==="periodReview")&&<>
    <label className="block text-sm">{t("account")}
     <ArkSelect aria-label={t("account")} required={action==="payment"} className={field} value={accountId} onChange={e=>setAccountId(e.target.value)}><option value="">{action==="report"?t("allAccounts"):t("select")}</option>{(action==="report"?allAccounts:accounts).map(x=><option key={x.id} value={x.id}>{x.displayName}</option>)}</ArkSelect>
    </label>
    <label className="text-sm">{t("currency")}<ArkInput aria-label={t("currency")} required pattern="[A-Z]{3}" maxLength={3} className={field} value={currency} onChange={e=>setCurrency(e.target.value.toUpperCase())}/></label>
   </>}
   {action==="report"&&<label className="block text-sm">{t("recordedAsOf")}<ArkInput type="datetime-local" step={1} className={field} value={recordedAsOf} onChange={e=>setRecordedAsOf(e.target.value)}/><span className="block text-xs text-muted">{t("recordedAsOfHelp")}</span></label>}
   {action==="payment"&&<>
    <label className="text-sm">{t("receivedAt")}<ArkInput required type="datetime-local" className={field} value={receivedAt} onChange={e=>setReceivedAt(e.target.value)}/></label>
    <label className="block text-sm">{t("method")}<ArkSelect className={field} value={method} onChange={e=>{setMethod(e.target.value);setMethodLabel("");}}>
     <option value="bank_transfer">{t("bank")}</option><option value="cash">{t("cash")}</option><option value="card">{t("card")}</option><option value="wallet">{t("wallet")}</option><option value="other">{t("other")}</option>
    </ArkSelect></label>
    <label className="block text-sm">{t("methodLabel")}<ArkInput required={method==="wallet"||method==="other"} className={field} maxLength={120} value={methodLabel} onChange={e=>setMethodLabel(e.target.value)}/></label>
    <label className="block text-sm">{t("reference")}<ArkInput className={field} maxLength={240} value={reference} onChange={e=>setReference(e.target.value)}/></label>
    <label className="block text-sm">{t("receiptNote")}<ArkTextarea className={field} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
   </>}
   {action==="allocate"&&<>
    <label className="block text-sm">{t("paymentId")}<ArkSelect required className={field} value={paymentId} onChange={e=>setPaymentId(e.target.value)}><option value="">{t("select")}</option>{ledger.receivedPayments.map(x=><option key={x.id} value={x.id}>{allAccounts.find(a=>a.id===x.billing_account_id)?.displayName??x.id.slice(0,8)} · {money(x.amount_cents,x.currency)}</option>)}</ArkSelect></label>
    <label className="block text-sm">{t("obligationId")}<ArkSelect required className={field} value={obligationId} onChange={e=>setObligationId(e.target.value)}><option value="">{t("select")}</option>{ledger.obligations.map(x=><option key={x.id} value={x.id}>{x.kind} · {money(x.amount_cents,x.currency)} · {x.period_start}</option>)}</ArkSelect></label>
   </>}
   {action==="providerRefund"&&<>
    <p className="text-sm text-muted">{t("providerRefundIntro")}</p>
    <label className="block text-sm">{t("paymentId")}<ArkSelect required className={field} value={paymentId} onChange={e=>{setPaymentId(e.target.value);setRefundReview(null);setRefundList(null);setRefundAllocationId("");}}><option value="">{t("select")}</option>{ledger.receivedPayments.filter(x=>x.provenance==="provider_verified").map(x=><option key={x.id} value={x.id}>{money(x.amount_cents,x.currency)} · {x.id}</option>)}</ArkSelect></label>
    <ArkButton type="button" disabled={busy||!paymentId} onClick={()=>void listRefunds()}>{t("listRefunds")}</ArkButton>
    {refundList?.paymentId===paymentId&&<section className="space-y-2 border border-border rounded-lg p-3" aria-label={t("listRefunds")}>
     {!refundList.items.length&&<p className="text-sm">{t("noRefundsOnPage")}</p>}
     {refundList.items.map(r=><div key={r.refundId} className="flex flex-wrap items-center gap-2 text-sm"><span>{money(r.amountMinor,r.currency)} · {new Date(r.refundedAt).toLocaleDateString()}</span><span>{r.reconciled?t("refundReconciled"):t("refundNeedsReview")}</span>{!r.reconciled&&<ArkButton type="button" disabled={busy} onClick={()=>{setRefundId(r.refundId);setRefundReview(null);}}>{t("preview")}</ArkButton>}</div>)}
     {refundList.nextAfter&&<ArkButton type="button" disabled={busy} onClick={()=>void listRefunds(refundList.nextAfter)}>{t("nextPage")}</ArkButton>}
    </section>}
    <label className="block text-sm">{t("refundId")}<ArkInput className={field} required pattern="re_[A-Za-z0-9_]+" maxLength={240} value={refundId} onChange={e=>{setRefundId(e.target.value);setRefundReview(null);}}/></label>
    {refundReview&&<div className="space-y-2 border border-border rounded-lg p-3"><p>{money(refundReview.amountMinor,refundReview.currency)} · {new Date(refundReview.refundedAt).toLocaleString()}</p>
    <label className="flex gap-2 items-center"><ArkInput type="checkbox" checked={refundPackage} onChange={e=>setRefundPackage(e.target.checked)}/>{t("refundPackage")}</label>
    {refundPackage&&<>
     <label className="block text-sm">{t("refundPackageId")}<ArkInput className={field} required value={refundPackageId} onChange={e=>setRefundPackageId(e.target.value)}/></label>
     <label className="block text-sm">{t("refundAllocationId")}<ArkSelect className={field} required value={refundAllocationId} onChange={e=>setRefundAllocationId(e.target.value)}><option value="">{t("select")}</option>{ledger.allocations.filter(x=>x.received_payment_id===paymentId).map(x=><option key={x.id} value={x.id}>{x.id} · {money(x.amount_cents,refundReview.currency)}</option>)}</ArkSelect></label>
     <label className="block text-sm">{t("refundQuantity")}<ArkInput className={field} required type="number" min={1} step={1} value={refundQuantity} onChange={e=>setRefundQuantity(e.target.value)}/></label>
     <label className="block text-sm">{t("refundBalance")}<ArkInput className={field} required type="number" min={0} step={1} value={refundBalance} onChange={e=>setRefundBalance(e.target.value)}/></label>
    </>}
    <label className="block text-sm">{t("reason")}<ArkTextarea className={field} required minLength={8} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label></div>}
   </>}
   {action==="reverse"&&<>
    <label className="block text-sm">{t("effectiveAt")}<ArkInput required={kind==="payment_refund"} type="datetime-local" className={field} value={effectiveAt} onChange={e=>setEffectiveAt(e.target.value)}/></label>
    <label className="block text-sm">{t("kind")}<ArkSelect className={field} value={kind} onChange={e=>{setKind(e.target.value);setTargetId("");}}><option value="allocation_reversal">{t("allocationReversal")}</option><option value="payment_refund">{t("refund")}</option><option value="obligation_correction">{t("correction")}</option></ArkSelect></label>
    <label className="block text-sm">{t("target")}<ArkSelect required className={field} value={targetId} onChange={e=>setTargetId(e.target.value)}><option value="">{t("select")}</option>{targets.map(x=><option key={x.id} value={x.id}>{x.id.slice(0,8)} · {x.amount_cents}</option>)}</ArkSelect></label>
    <label className="block text-sm">{t("reason")}<ArkTextarea required minLength={8} maxLength={1000} className={field} value={reason} onChange={e=>setReason(e.target.value)}/></label>
   </>}
   {moneyAction&&<label className="block text-sm">{t("cents")}<ArkInput type="number" min="1" max="1000000000" step="1" required className={field} value={amount} onChange={e=>setAmount(Number(e.target.value))}/></label>}
   {activeReview&&(action==="approve"||action==="period")&&<section className="rounded-lg border border-border p-3 space-y-2" aria-label={t("reviewedCalculation")}>
    <p className="text-xs text-muted">{t("reviewedCalculation")}</p>
    <p className="text-xl font-semibold tabular-nums">{money(activeReview.amountMinor,activeReview.currency)}</p>
    {activeReview.liabilityPortions?<div className="space-y-2">{activeReview.liabilityPortions.map(p=><div key={p.billingAccountId} className="border-b border-border pb-2 text-sm"><p>{allAccounts.find(a=>a.id===p.billingAccountId)?.displayName??p.billingAccountId} · {money(p.amountMinor,activeReview.currency)}</p><p className="text-muted">{p.reason}</p></div>)}</div>:<p className="text-sm">{allAccounts.find(a=>a.id===activeReview.accountId)?.displayName??activeReview.accountId??t("noPayer")}</p>}
    <p className="text-sm text-muted">{activeReview.serviceOn??[activeReview.periodStart,activeReview.periodEnd].join(" – ")}{activeReview.actualMinutes!=null?" · "+t("minutes",{count:activeReview.actualMinutes}):""}</p>
    {activeReview.components.map(c=><div key={c.componentId} className="flex justify-between gap-2 text-sm"><span>{c.kind}</span><span>{money(Math.round(c.unroundedMinor),activeReview.currency)}</span></div>)}
   </section>}
   <ArkButton disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50">
    {action==="terms"?(activeTerms?t("confirmAction"):t("preview")):action==="providerRefund"?(refundReview?t("reviewRefund"):t("preview")):action==="report"?t("report"):action==="periodReview"?t("reviewPeriods"):(action==="approve"||action==="period")&&!activeReview?t("preview"):t("confirmAction")}
   </ArkButton>
  </form>
  {reviewPage&&action==="periodReview"&&<section aria-label={t("reviewPeriods")} className="rounded-lg border border-border p-3 space-y-3">
   <p className="text-sm">{t("reviewPeriodCount",{count:reviewPage.total})}</p>
   {reviewPage.items.map(item=><article key={item.versionId} className="border-b border-border py-2 space-y-1">
    <p>{allAccounts.find(a=>a.id===item.billingAccountId)?.displayName??item.billingAccountId} · v{item.revision}</p>
    <p className="text-sm">{item.amountMinor===null?t("periodBlocked")+": "+item.blockedReason:money(item.amountMinor,currency)}</p>
    {item.previewHash&&<ArkButton type="button" disabled={busy} onClick={()=>{changeAction("period");setVersionId(item.versionId);setGroupId(item.groupId??"");}}>{t("preview")}</ArkButton>}
   </article>)}
   <div className="flex gap-2"><ArkButton type="button" disabled={busy||reviewPage.offset===0} onClick={()=>void loadPeriods(Math.max(0,reviewPage.offset-30))}>{t("previousPage")}</ArkButton><ArkButton type="button" disabled={busy||reviewPage.offset+reviewPage.limit>=reviewPage.total} onClick={()=>void loadPeriods(reviewPage.offset+30)}>{t("nextPage")}</ArkButton></div>
  </section>}
  {report&&action==="report"&&<section aria-label={t("report")} className="space-y-2 rounded-lg border border-border p-3">
   <p className="text-sm text-muted">{report.recordedAsOf?t("historicalBalance",{date:new Date(report.recordedAsOf).toLocaleString()}):t("currentBalance")}</p>
   {[...report.categories,{kind:"total" as const,...report.totals}].map(row=><div key={row.kind} className="border-b border-border py-2">
    <h3 className="font-medium">{t(`category.${row.kind}` as const)}</h3>
    <div className="ccp-invoice-metrics text-sm"><span>{t("posted")}<br/>{money(row.correctedPostedMinor,report.currency)}</span><span>{t("allocated")}<br/>{money(row.netAllocatedMinor,report.currency)}</span><span>{t("outstanding")}<br/>{money(row.outstandingMinor,report.currency)}</span></div>
   </div>)}
  </section>}
  <div className="grid gap-4 lg:grid-cols-2">
   <div><h3 className="font-semibold">{t("obligations")}</h3><ul className="max-h-52 overflow-auto text-sm">{ledger.obligations.map(x=><li key={x.id} className="border-b border-border py-2">{x.kind} · {money(x.amount_cents,x.currency)} · {allAccounts.find(a=>a.id===x.billing_account_id)?.displayName??x.billing_account_id.slice(0,8)} · {x.period_start} · {(x.liability_decision_id||x.period_assessment_id)?t("splitPayers")+" · ":""}{x.id.slice(0,8)}</li>)}</ul></div>
   <div><h3 className="font-semibold">{t("receipts")}</h3><ul className="max-h-52 overflow-auto text-sm">{ledger.receivedPayments.map(x=><li key={x.id} className="border-b border-border py-2">{money(x.amount_cents,x.currency)} · {x.method_label??x.method} · {x.id.slice(0,8)}</li>)}</ul></div>
  </div>
  <p className="text-xs text-muted">{t("limit",{limit:ledger.limitPerCategory})}</p></>}
 </section>;
}
