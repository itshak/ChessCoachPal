"use client";
import {Disclosure} from "@/components/ui/disclosure";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {useLocale,useTranslations} from "next-intl";
import {useRouter} from "next/navigation";
import {ArkButton,ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {formatMoney} from "@/lib/billing";
import {calendarDateRangeLabel} from "@/lib/calendar-display";
import {InvoiceStatusBadge} from "@/components/teacher/billing/BillingList";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";

type Item={lineId:string;obligationId:string;description:string;displayMinor:number;netDue:number;netAllocated:number};
import type {SuccessorInput} from "@/lib/server/coaching-successor-service";
type Recipe=SuccessorInput<"invoice.sourcePreview">["recipe"];
type Portion={packageId:string;quantity:string};
type Slice={versionId:string;serviceFrom:string;serviceTo:string;mode:"fixed_reviewed"|"calendar_prorate";amountMinor:string;reason:string};
const emptyPortion=():Portion=>({packageId:"",quantity:""});
const emptySlice=():Slice=>({versionId:"",serviceFrom:"",serviceTo:"",mode:"fixed_reviewed",amountMinor:"",reason:""});
const exactInteger=(value:string,min:number)=>/^\d+$/.test(value)&&Number.isSafeInteger(Number(value))&&Number(value)>=min&&Number(value)<=1_000_000_000;

type Source={recipe:Recipe;previewHash:string;displayMinor:number;lineId?:string};
type Snapshot={invoiceId:string;accountId:string;currency:string;periodStart:string;periodEnd:string;status:string;revision:number;notes:string;sentAt:string|null;previewHash:string;previewTotalMinor:number;previewOutstandingMinor:number;balance:{net_due:number;net_allocated:number;outstanding:number;settled:boolean};items:Item[];pendingSources:Source[];billingAccount?:{displayName:string}};
type Choice={id:string;kind:string;student_id:string|null;period_start:string;period_end:string;netDue:number;netAllocated:number};
type Page={obligations:Choice[];total:number;offset:number;limit:number};
type Account={id:string;displayName:string;status:string};
type Delivery={previewHash:string;approvalDigest:string;recipients:string[];messageSubject:string;messagePreview:string;deliveryPossible:boolean};
const field="w-full rounded-lg border border-border bg-background text-foreground px-3 py-2 text-sm";
const panel="rounded-xl border border-border bg-surface p-4 space-y-3";
const primary="rounded-lg bg-primary text-primary-foreground px-4 py-2";
async function request<T>(path:string,input?:unknown):Promise<T>{
 const r=await fetch(path,input===undefined?{cache:"no-store"}:{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
 const v=await r.json().catch(()=>null);if(!r.ok)throw Object.assign(Error(v?.error??"Request failed"),{code:v?.code});return v as T;
}
const command=<T,>(op:string,input:unknown)=>request<T>("/api/coaching/"+op,input);
function useAction(){
 const t=useTranslations("nativeInvoice"),errorText=useLocalizedApiError();
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const retry=useRef<{signature:string;id:string}|null>(null),lock=useRef(false);
 function key(op:string,input:unknown){const signature=JSON.stringify([op,input]);if(retry.current?.signature!==signature)retry.current={signature,id:crypto.randomUUID()};return retry.current.id;}
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError("");try{await fn();}catch(e){setError(errorText(e,t("failed")));}finally{setBusy(false);lock.current=false;}}
 return {busy,error,run,key};
}
function ErrorNotice({error}:{error:string}){return error?<p role="alert" className="text-error text-sm">{error}</p>:null;}
function Input({label,value,onChange,type="text",required=false,min,max}:{label:string;value:string|number;onChange:(s:string)=>void;type?:string;required?:boolean;min?:number;max?:number}){
 return <label className="block text-sm">{label}<ArkInput aria-label={label} className={field} value={value} onChange={e=>onChange(e.target.value)} type={type} required={required} min={min} max={max} step={type==="number"?1:undefined}/></label>;
}
function Select({label,value,onChange,items,required=false}:{label:string;value:string;onChange:(s:string)=>void;items:{id:string;label:string}[];required?:boolean}){
 return <label className="block text-sm">{label}<ArkSelect aria-label={label} className={field} value={value} onChange={e=>onChange(e.target.value)} required={required}>{items.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</ArkSelect></label>;
}
const none={id:"",label:"—"};
function RecipeEditor({account,currency,from,to,add}:{account:string;currency:string;from:string;to:string;add:(s:Source)=>void}){
 const t=useTranslations("nativeInvoice"),a=useAction(),locale=useLocale();
 const money=(minor:number,currency:string)=>formatMoney(minor,currency,locale);
 const [kind,setKind]=useState("occurrence"),[session,setSession]=useState(""),[student,setStudent]=useState(""),[group,setGroup]=useState(""),[role,setRole]=useState("coach_earning"),[version,setVersion]=useState(""),[pkg,setPkg]=useState(""),[period,setPeriod]=useState(""),[extras,setExtras]=useState(""),[residual,setResidual]=useState(false);
 const [review,setReview]=useState<{key:string;source:Source}|null>(null);
 const [splitCoverage,setSplitCoverage]=useState(false),[portions,setPortions]=useState<Portion[]>([emptyPortion(),emptyPortion()]);
 const [slicedPeriod,setSlicedPeriod]=useState(false),[slices,setSlices]=useState<Slice[]>([emptySlice()]);
 const validPortions=!splitCoverage||(portions.length>=2&&portions.every(p=>p.packageId.trim()&&exactInteger(p.quantity,1))&&new Set(portions.map(p=>p.packageId.trim())).size===portions.length);
 const validSlices=!slicedPeriod||slices.every(x=>x.versionId.trim()&&x.serviceFrom&&x.serviceTo&&x.serviceFrom<=x.serviceTo&&x.reason.trim().length>=8&&(x.mode==="calendar_prorate"||exactInteger(x.amountMinor,0)));
 const recipe:Recipe=kind==="period"?{kind:"period",versionId:version,studentId:student||null,groupId:group||null,periodStart:from,periodEnd:to,...(slicedPeriod?{slices:slices.map(x=>({...x,versionId:x.versionId.trim(),reason:x.reason.trim(),amountMinor:x.mode==="fixed_reviewed"?Number(x.amountMinor):null}))}:{})}:kind==="coverage"?{kind:"coverage",sessionId:session,studentId:student,packageId:splitCoverage?null:pkg||null,periodObligationId:splitCoverage?null:period||null,selectedExtras:extras.split(",").map(x=>x.trim()).filter(Boolean),allowResidual:residual,...(splitCoverage?{packagePortions:portions.map(x=>({packageId:x.packageId.trim(),quantity:Number(x.quantity)}))}:{})}:{kind:"occurrence",sessionId:session,studentId:role==="coach_earning"?null:student||null,role:role==="coach_earning"?"coach_earning":"participant_charge",selectedExtras:extras.split(",").map(x=>x.trim()).filter(Boolean)};
 const validRecipe=(kind!=="coverage"||validPortions)&&(kind!=="period"||validSlices);
 const editPortion=(i:number,patch:Partial<Portion>)=>{setReview(null);setPortions(rows=>rows.map((row,j)=>j===i?{...row,...patch}:row));};
 const editSlice=(i:number,patch:Partial<Slice>)=>{setReview(null);setSlices(rows=>rows.map((row,j)=>j===i?{...row,...patch}:row));};
 const signature=JSON.stringify([account,currency,from,to,recipe]),active=review?.key===signature?review.source:null;
 return <Disclosure className="border border-border rounded-lg p-3" triggerClassName="font-medium" label={t("source")}><div className="space-y-2 pt-2">
 <p className="text-xs text-muted">{t("sourceIntro")}</p>
 <Select label={t("kind")} value={kind} onChange={v=>{setKind(v);setStudent("");setGroup("");setExtras("");setReview(null);}} items={(["occurrence","coverage","period"] as const).map(id=>({id,label:t(id)}))}/>
 {kind!=="period"&&<Input label={t("sessionId")} value={session} onChange={setSession}/>}
 {kind==="occurrence"&&<Select label={t("role")} value={role} onChange={setRole} items={[{id:"coach_earning",label:t("coach")},{id:"participant_charge",label:t("learner")}]} />}
 {(kind!=="occurrence"||role==="participant_charge")&&<Input label={t("studentId")} value={student} onChange={setStudent}/>}
 {kind==="period"&&<><Input label={t("versionId")} value={version} onChange={setVersion}/><Input label={t("groupId")} value={group} onChange={setGroup}/>
 <label className="flex gap-2 items-center"><ArkInput type="checkbox" checked={slicedPeriod} onChange={e=>setSlicedPeriod(e.target.checked)}/>{t("usePeriodSlices")}</label>
 {slicedPeriod&&<fieldset className="space-y-2"><legend>{t("periodSlices")}</legend>{slices.map((x,i)=><div key={i} className="grid gap-2 rounded border border-border p-2">
 <Input label={t("sliceVersion",{n:i+1})} value={x.versionId} onChange={v=>editSlice(i,{versionId:v})}/>
 <Input label={t("sliceFrom",{n:i+1})} value={x.serviceFrom} onChange={v=>editSlice(i,{serviceFrom:v})} type="date"/>
 <Input label={t("sliceTo",{n:i+1})} value={x.serviceTo} onChange={v=>editSlice(i,{serviceTo:v})} type="date"/>
 <Select label={t("sliceMode",{n:i+1})} value={x.mode} onChange={v=>editSlice(i,{mode:v==="calendar_prorate"?"calendar_prorate":"fixed_reviewed",amountMinor:""})} items={[{id:"fixed_reviewed",label:t("fixedReviewed")},{id:"calendar_prorate",label:t("calendarProrate")}]}/>
 {x.mode==="fixed_reviewed"&&<Input label={t("sliceAmount",{n:i+1})} value={x.amountMinor} onChange={v=>editSlice(i,{amountMinor:v})} type="number" min={0}/>}
 <Input label={t("sliceReason",{n:i+1})} value={x.reason} onChange={v=>editSlice(i,{reason:v})}/>
 <ArkButton type="button" disabled={slices.length===1} onClick={()=>setSlices(rows=>rows.filter((_,j)=>j!==i))}>{t("remove")}</ArkButton></div>)}
 <ArkButton type="button" disabled={slices.length>=64} onClick={()=>setSlices(rows=>[...rows,emptySlice()])}>{t("addSlice")}</ArkButton></fieldset>}</>}
 {kind==="coverage"&&<><label className="flex gap-2 items-center"><ArkInput type="checkbox" checked={splitCoverage} onChange={e=>{setSplitCoverage(e.target.checked);setPkg("");setPeriod("");}}/>{t("usePackagePortions")}</label>
 {splitCoverage?<fieldset className="space-y-2"><legend>{t("packagePortions")}</legend>{portions.map((x,i)=><div key={i} className="grid gap-2 rounded border border-border p-2">
 <Input label={t("portionPackage",{n:i+1})} value={x.packageId} onChange={v=>editPortion(i,{packageId:v})}/>
 <Input label={t("portionQuantity",{n:i+1})} value={x.quantity} onChange={v=>editPortion(i,{quantity:v})} type="number" min={1}/>
 <ArkButton type="button" disabled={portions.length===2} onClick={()=>setPortions(rows=>rows.filter((_,j)=>j!==i))}>{t("remove")}</ArkButton></div>)}
 <ArkButton type="button" disabled={portions.length>=8} onClick={()=>setPortions(rows=>[...rows,emptyPortion()])}>{t("addPortion")}</ArkButton></fieldset>:<><Input label={t("packageId")} value={pkg} onChange={v=>{setPkg(v);setPeriod("");}}/><Input label={t("periodId")} value={period} onChange={v=>{setPeriod(v);setPkg("");}}/></>}
 <label className="flex gap-2 items-center"><ArkInput type="checkbox" checked={residual} onChange={e=>setResidual(e.target.checked)}/>{t("allowResidual")}</label></>}
 {kind!=="period"&&<Input label={t("extraIds")} value={extras} onChange={setExtras}/>}
 <ErrorNotice error={a.error}/>
 {active&&<p className="font-semibold">{t("proposed")}: {money(active.displayMinor,currency)}</p>}
 <ArkButton type="button" disabled={a.busy||!account||!from||!to||!validRecipe} onClick={()=>void a.run(async()=>{
  if(active){add(active);setReview(null);return;}
  const p=await request<{previewHash:string;amountMinor:number;accountId:string;currency:string;periodStart:string;periodEnd:string}>("/api/billing/generate",{operation:"sourcePreview",recipe});
  if(p.accountId!==account||p.currency!==currency||p.periodStart<from||p.periodEnd>to)throw Error(t("scopeMismatch"));
  setReview({key:signature,source:{recipe,previewHash:p.previewHash,displayMinor:p.amountMinor}});
 })}>{active?t("addSource"):t("preview")}</ArkButton></div></Disclosure>;
}
export function NativeInvoiceDraftEditor({invoice,defaultStart="",defaultEnd="",defaultCurrency="ILS",onSaved,onCancel}:{invoice?:Snapshot;defaultStart?:string;defaultEnd?:string;defaultCurrency?:string;onSaved?:()=>Promise<void>;onCancel?:()=>void}){
 const t=useTranslations("nativeInvoice"),a=useAction(),confirm=useConfirm(),router=useRouter(),locale=useLocale();
 const money=(minor:number,currency:string)=>formatMoney(minor,currency,locale);
 const common=useTranslations("common");
 const [accounts,setAccounts]=useState<Account[]>([]),[account,setAccount]=useState(invoice?.accountId??""),[currency,setCurrency]=useState(invoice?.currency??defaultCurrency),[from,setFrom]=useState(invoice?.periodStart??defaultStart),[to,setTo]=useState(invoice?.periodEnd??defaultEnd),[notes,setNotes]=useState(invoice?.notes??"");
 const [selected,setSelected]=useState<Record<string,{amount:number;label:string}>>(()=>Object.fromEntries((invoice?.items??[]).map(x=>[x.obligationId,{amount:x.netDue,label:x.description}])));
 const [sources,setSources]=useState<Source[]>(invoice?.pendingSources??[]),[page,setPage]=useState<Page>({obligations:[],total:0,offset:0,limit:30}),[loaded,setLoaded]=useState("");
 const scope={invoiceId:invoice?.invoiceId??null,billingAccountId:account,currency,periodStart:from,periodEnd:to},scopeKey=JSON.stringify(scope);
 const activePage=loaded===scopeKey?page:null;
 useEffect(()=>{void a.run(async()=>setAccounts((await request<Account[]>("/api/billing-accounts")).filter(x=>x.status==="active")));},[]); // eslint-disable-line react-hooks/exhaustive-deps
 async function load(offset=0){await a.run(async()=>{const p=invoice?await command<Page>("invoice.choices",{...scope,offset,limit:30}):await request<Page>("/api/billing/generate",{operation:"choices",...scope,offset,limit:30});setPage(p);setLoaded(scopeKey);});}
 function reset(){if(!invoice){setSelected({});setSources([]);}setLoaded("");}
 async function save(e:FormEvent){e.preventDefault();await a.run(async()=>{
  const input={...scope,expectedHash:invoice?.previewHash??null,obligationIds:Object.keys(selected).sort(),sources:sources.map(({recipe,previewHash})=>({recipe,previewHash})),notes};
  if(!await confirm({message:t("confirmDraft",{amount:money(total,currency)})}))return;
  const approval={...input,idempotencyKey:a.key("draft",input),confirmed:true};
  const result=invoice?await command<{invoiceId:string}>("invoice.saveDraft",approval):await request<{invoiceId:string}>("/api/billing/generate",{operation:"saveDraft",...approval});
  if(onSaved)await onSaved();else router.push("/billing/"+result.invoiceId);
 });}
 const total=Object.values(selected).reduce((s,x)=>s+x.amount,0)+sources.reduce((s,x)=>s+x.displayMinor,0);
 return <section aria-label={invoice?t("editDraft"):t("newDraft")} className={panel}><h2 className="font-semibold">{invoice?t("editDraft"):t("newDraft")}</h2><p className="text-sm text-muted">{t("draftIntro")}</p><ErrorNotice error={a.error}/>
 <form onSubmit={save} className="space-y-3"><div className="ccp-form-grid">
 {invoice?<p>{invoice.billingAccount?.displayName??account} · {currency} · {from} – {to}</p>:<>
 <Select label={t("account")} value={account} onChange={v=>{setAccount(v);reset();}} items={[none,...accounts.map(x=>({id:x.id,label:x.displayName}))]} required/>
 <Input label={t("currency")} value={currency} onChange={v=>{setCurrency(v.toUpperCase().slice(0,3));reset();}} required/>
 <Input label={t("from")} value={from} onChange={v=>{setFrom(v);reset();}} type="date" required/><Input label={t("to")} value={to} onChange={v=>{setTo(v);reset();}} type="date" required/></>}
 </div>
 <ArkButton type="button" disabled={a.busy||!account||!from||!to||from>to||!/^[A-Z]{3}$/.test(currency)} onClick={()=>void load()}>{t("findObligations")}</ArkButton>
 {activePage&&<div className="space-y-2"><p className="text-sm">{t("page",{from:page.total?page.offset+1:0,to:Math.min(page.total,page.offset+page.limit),total:page.total})}</p>
 {page.obligations.map(o=><label key={o.id} className="flex gap-2 items-center text-sm border-b border-border py-2"><ArkInput type="checkbox" checked={!!selected[o.id]} disabled={!!invoice?.items.some(i=>i.obligationId===o.id&&i.netAllocated>0)} onChange={e=>setSelected(old=>{const next={...old};if(e.target.checked)next[o.id]={amount:o.netDue,label:o.kind+" · "+o.period_start};else delete next[o.id];return next;})}/>{o.kind} · {o.period_start} · {money(o.netDue,currency)} ({money(o.netAllocated,currency)} {t("allocated")})</label>)}
 <div className="flex gap-2"><ArkButton type="button" disabled={a.busy||page.offset===0} onClick={()=>void load(Math.max(0,page.offset-30))}>{t("previous")}</ArkButton><ArkButton type="button" disabled={a.busy||page.offset+30>=page.total} onClick={()=>void load(page.offset+30)}>{t("next")}</ArkButton></div></div>}
 <div className="space-y-1"><strong>{t("selected")}</strong>{Object.entries(selected).map(([id,x])=><div className="flex justify-between items-center text-sm" key={id}><span>{x.label} · {money(x.amount,currency)}</span><ArkButton type="button" disabled={!!invoice?.items.some(i=>i.obligationId===id&&i.netAllocated>0)} onClick={()=>setSelected(old=>{const n={...old};delete n[id];return n;})}>{t("remove")}</ArkButton></div>)}
 {sources.map((s,i)=><div className="flex justify-between items-center text-sm" key={s.previewHash}><span>{t("proposed")} · {s.recipe.kind} · {money(s.displayMinor,currency)}</span><ArkButton type="button" onClick={()=>setSources(old=>old.filter((_,j)=>j!==i))}>{t("remove")}</ArkButton></div>)}</div>
 <RecipeEditor account={account} currency={currency} from={from} to={to} add={s=>setSources(old=>old.some(x=>JSON.stringify(x.recipe)===JSON.stringify(s.recipe))?old:[...old,s])}/>
 <label className="block text-sm">{t("notes")}<ArkTextarea aria-label={t("notes")} className={field} value={notes} maxLength={5000} onChange={e=>setNotes(e.target.value)}/></label>
 <p className="font-semibold text-xl">{t("total")}: {money(total,currency)}</p>
 <div className="flex flex-wrap gap-2"><ArkButton className={primary} disabled={a.busy||!account||!from||!to||from>to||Object.keys(selected).length+sources.length===0}>{t("saveDraft")}</ArkButton>{onCancel&&<ArkButton type="button" disabled={a.busy} onClick={onCancel}>{common("cancel")}</ArkButton>}</div></form></section>;
}

export function NativeInvoiceDetail({initial,initialPeriodLabel,stripeConfigured}:{initial:Snapshot;initialPeriodLabel:string;stripeConfigured:boolean}){
 const t=useTranslations("nativeInvoice"),a=useAction(),confirm=useConfirm(),locale=useLocale(),common=useTranslations("common");
 const money=(minor:number,currency:string)=>formatMoney(minor,currency,locale);
 type CheckoutAttempt={sessionId:string;amountMinor:number;currency:string;state:string};
 const [checkoutReview,setCheckoutReview]=useState<{previewHash:string;checkout:CheckoutAttempt|null;reconciliation:CheckoutAttempt[]}|null>(null);
 const [snap,setSnap]=useState(initial),[edit,setEdit]=useState(false),[allocations,setAllocations]=useState<Record<string,string>>({}),[received,setReceived]=useState(""),[method,setMethod]=useState("bank_transfer"),[methodLabel,setMethodLabel]=useState(""),[reference,setReference]=useState(""),[note,setNote]=useState(""),[delivery,setDelivery]=useState<Delivery|null>(null),[link,setLink]=useState<string|null>(null),[notice,setNotice]=useState("");
 const id=snap.invoiceId,path="/api/billing/invoices/"+id,activeDelivery=delivery?.previewHash===snap.previewHash?delivery:null;
 async function refresh(){const next=await request<Snapshot>(path);setSnap(next);setEdit(false);setAllocations({});setDelivery(null);setLink(null);setCheckoutReview(null);}
 const lines=[...snap.items.map(x=>({lineId:x.lineId,label:x.description,available:x.netDue-x.netAllocated})),...snap.pendingSources.map(x=>({lineId:x.lineId!,label:t("proposed")+" · "+x.recipe.kind,available:x.displayMinor}))];
 const amounts=lines.map(l=>({lineId:l.lineId,amountMinor:Number(allocations[l.lineId]??0)})).filter(l=>l.amountMinor>0);
 const amount=amounts.reduce((s,l)=>s+l.amountMinor,0);
 async function payment(e:FormEvent){e.preventDefault();await a.run(async()=>{
  if(amounts.some(x=>!Number.isSafeInteger(x.amountMinor)||x.amountMinor>(lines.find(l=>l.lineId===x.lineId)?.available??0)))throw Error(t("invalidAllocation"));
  const input={invoiceId:id,expectedHash:snap.previewHash,amountMinor:amount,receivedAt:new Date(received).toISOString(),method,methodLabel:methodLabel.trim()||null,reference:reference.trim()||null,note,allocations:amounts};
  if(!await confirm({message:t("confirmPayment",{amount:money(amount,snap.currency)})}))return;
  await command("invoice.recordPayment",{...input,idempotencyKey:a.key("payment",input),confirmed:true});setNotice(t("saved"));await refresh();
 });}
 return <div data-invoice-record className="ccp-invoice-detail space-y-4"><section className={panel}>
 <header className="ccp-record-title"><div><h1 className="text-xl font-semibold"><bdi dir="auto">{snap.billingAccount?.displayName??common("unknown")}</bdi></h1><p className="text-sm text-muted">{snap.periodStart===initial.periodStart&&snap.periodEnd===initial.periodEnd?initialPeriodLabel:calendarDateRangeLabel(locale,snap.periodStart,snap.periodEnd).full}</p></div><InvoiceStatusBadge status={snap.status} partiallyPaid={snap.balance.net_allocated>0&&!snap.balance.settled}/></header>
 <div className="ccp-invoice-metrics">{[[t("posted"),snap.balance.net_due],[t("allocated"),snap.balance.net_allocated],[t("outstanding"),snap.balance.outstanding],[t("proposed"),snap.previewTotalMinor-snap.balance.net_due],[t("total"),snap.previewTotalMinor],[t("previewOutstanding"),snap.previewOutstandingMinor]].map(([label,n])=><div className="ccp-invoice-metric" key={label}><p className="text-sm text-muted">{label}</p><strong>{money(Number(n),snap.currency)}</strong></div>)}</div>
 {snap.notes&&<p className="whitespace-pre-wrap">{snap.notes}</p>}<ErrorNotice error={a.error}/>{notice&&<p role="status">{notice}</p>}
 {snap.items.map(x=><p key={x.lineId} className="ccp-invoice-line"><span>{x.description}</span><span>{money(x.netDue,snap.currency)}</span></p>)}
 {snap.pendingSources.map(x=><p key={x.lineId} className="ccp-invoice-line"><span>{t("proposed")} · {x.recipe.kind}</span><span>{money(x.displayMinor,snap.currency)}</span></p>)}
 <div className="flex flex-wrap gap-3">
 {snap.status==="draft"&&<ArkButton type="button" className="coach-icon" aria-label={t("editDraft")} title={t("editDraft")} disabled={a.busy} onClick={()=>setEdit(v=>!v)}><LibraryIcon name="pencil"/></ArkButton>}
 {snap.status!=="void"&&snap.pendingSources.length===0&&snap.items.length>0&&<a className="coach-icon" aria-label={t("pdf")} title={t("pdf")} href={path+"/pdf"}><LibraryIcon name="download"/></a>}
 {snap.status!=="void"&&!snap.balance.net_allocated&&<ArkButton type="button" disabled={a.busy} onClick={()=>void a.run(async()=>{if(!await confirm({message:t("confirmVoid"),variant:"danger"}))return;const input={invoiceId:id,expectedRevision:snap.revision};await command("invoice.void",{...input,idempotencyKey:a.key("void",input),confirmed:true});await refresh();})}>{t("void")}</ArkButton>}
 </div></section>
 {edit&&snap.status==="draft"&&<NativeInvoiceDraftEditor key={snap.previewHash} invoice={snap} onSaved={refresh} onCancel={()=>setEdit(false)}/>}
 {snap.status!=="void"&&snap.previewOutstandingMinor>0&&<form className={panel} onSubmit={payment}><h2 className="font-semibold">{t("payment")}</h2><p className="text-sm text-muted">{t("paymentIntro")}</p>
 {lines.filter(l=>l.available>0).map(l=><Input key={l.lineId} label={l.label+" · "+t("outstanding")+" "+money(l.available,snap.currency)} value={allocations[l.lineId]??""} onChange={v=>setAllocations(old=>({...old,[l.lineId]:v}))} type="number" min={0} max={l.available}/>)}
 <Input label={t("received")} value={received} onChange={setReceived} type="datetime-local" required/>
 <Select label={t("method")} value={method} onChange={v=>{setMethod(v);setMethodLabel("");}} items={(["bank_transfer","cash","card","wallet","other"] as const).map(id=>({id,label:t(id)}))}/>
 <Input label={t("methodLabel")} value={methodLabel} onChange={setMethodLabel} required={method==="wallet"||method==="other"}/>
 <Input label={t("reference")} value={reference} onChange={setReference}/><Input label={t("notes")} value={note} onChange={setNote}/>
 <p>{t("allocated")}: {money(amount,snap.currency)}</p><ArkButton className={primary} disabled={a.busy||!received||amount<=0||!Number.isSafeInteger(amount)}>{t("reviewPayment")}</ArkButton></form>}
 {snap.status==="draft"&&<section className={panel}><h2 className="font-semibold">{t("send")}</h2><p className="text-sm text-muted">{t("sendIntro")}</p>
 {activeDelivery&&<div className="space-y-2 text-sm"><p>{activeDelivery.recipients.join(", ")}</p><strong>{activeDelivery.messageSubject}</strong><p className="whitespace-pre-wrap">{activeDelivery.messagePreview}</p></div>}
 <ArkButton className={primary} disabled={a.busy} type="button" onClick={()=>void a.run(async()=>{
  if(!activeDelivery){setDelivery(await request<Delivery>(path+"/send?includeRecipients=true"));return;}
  if(!await confirm({message:t("confirmSend",{recipient:activeDelivery.recipients.join(", ")})}))return;
  const payload={approvalDigest:activeDelivery.approvalDigest,confirmed:true,confirmedEmail:true};
  await request(path+"/send",{...payload,idempotencyKey:a.key("send",payload)});setNotice(t("sent"));await refresh();
 })}>{activeDelivery?t("confirmDelivery"):t("previewDelivery")}</ArkButton></section>}
 <section className={panel}><h2 className="font-semibold">{t("checkout")}</h2><p className="text-sm text-muted">{t("checkoutIntro")}</p>
 {stripeConfigured&&snap.status!=="void"&&!snap.pendingSources.length&&snap.balance.outstanding>0&&<ArkButton type="button" disabled={a.busy} onClick={()=>void a.run(async()=>{if(!await confirm({message:t("confirmCheckout",{amount:money(snap.balance.outstanding,snap.currency)})}))return;const r=await request<{url:string}>(path+"/checkout",{expectedHash:snap.previewHash,confirmed:true,confirmedExternal:true});const url=new URL(r.url);if(url.origin!=="https://checkout.stripe.com")throw Error(t("failed"));setLink(r.url);})}>{t("checkout")}</ArkButton>}
 <div className="flex flex-wrap gap-2">
 <ArkButton type="button" disabled={a.busy} onClick={()=>void a.run(async()=>{setCheckoutReview(await request<typeof checkoutReview>(path+"/checkout"));})}>{t("reviewCheckout")}</ArkButton>
 {checkoutReview&&checkoutReview.previewHash===snap.previewHash&&[...(checkoutReview.checkout?[checkoutReview.checkout]:[]),...checkoutReview.reconciliation].map(reviewed=><ArkButton key={reviewed.sessionId} type="button" disabled={a.busy} onClick={()=>void a.run(async()=>{
  if(!await confirm({message:t("confirmExpiry",{amount:money(reviewed.amountMinor,reviewed.currency)}),variant:"danger"}))return;
  const r=await fetch(path+"/checkout",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({sessionId:reviewed.sessionId,expectedHash:checkoutReview.previewHash,confirmed:true,confirmedExternal:true})});
  const data=await r.json().catch(()=>null);if(!r.ok)throw Object.assign(Error(data?.error??t("failed")),{code:data?.code});
  setNotice(t("checkoutExpired"));await refresh();
 })}>{reviewed.state==="rejected"?t("reconcileRejected",{session:reviewed.sessionId,amount:money(reviewed.amountMinor,reviewed.currency)}):t("expireCheckout")}</ArkButton>)}
 </div>{checkoutReview&&!checkoutReview.checkout&&!checkoutReview.reconciliation.length&&<p className="text-sm text-muted">{t("noOpenCheckout")}</p>}
 {link&&<a href={link} target="_blank" rel="noreferrer" className="block break-all underline text-primary">{link}</a>}</section></div>;
}
