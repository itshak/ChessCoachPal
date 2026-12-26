"use client";
import {LibraryIcon} from "./LibraryIcon";

import {Disclosure} from "@/components/ui/disclosure";
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from "react";
import {useTranslations} from "next-intl";
import {ArkButton,ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {formatMoney} from "@/lib/billing";

type Choice={id:string;name:string};
type Options={workplaces:(Choice&{currency:string;timezone:string})[];students:(Choice&{archived_at:string|null})[];
 groups:(Choice&{workplace_id:string})[];accounts:{id:string;display_name:string}[];
 series:{id:string;workplace_id:string;student_id:string|null;group_id:string|null;start_time:string;start_date:string}[];
 sessions:{id:string;workplace_id:string;title:string;starts_at:string;local_timezone:string;status:string;current_decision_id:string|null;extras:{id:string;kind:string;amountMinor:number|null}[]}[];periodObligations:{id:string;workplace_id:string;period_start:string;period_end:string;currency:string;amount_minor:number}[]};
type Component={previousComponentId?:string|null;kind:string;role:string;eligibility:string;amountMinor:number|null;hourlyBasis:string|null;periodCadence:string|null;revenueBasis:string|null;rateBasisPoints:number|null;thresholdQuantity:number|null;extraAllQualifyingConfirmed:boolean};
type Version={id:string;revision:number;model:string;payer_mode:string;billing_account_id:string|null;currency:string;effective_from:string;effective_to:string|null;closedOn:string|null;period_start:string|null;period_end:string|null;terms_note:string;credit_selection_policy:string|null;bill_instructor_work:boolean;bill_instructor_availability:boolean;bill_attended:boolean;bill_no_show:boolean;bill_timely_student_cancel:boolean;bill_late_student_cancel:boolean;bill_teacher_cancel:boolean;bill_makeup:boolean;components:{id:string;kind:string;component_role:string;eligibility:string;amount_minor:number|null;hourly_basis:string|null;period_cadence:string|null;revenue_basis:string|null;rate_basis_points:number|null;threshold_quantity:number|null;extra_all_qualifying_confirmed:boolean}[]};
type Agreement={id:string;workplaceId:string;studentId:string|null;groupId:string|null;seriesId:string|null;sessionId:string|null;role:string;revision:number;status:string;versions:Version[]};
type Package={packageId:string;studentId:string;workplaceId:string;billingAccountId:string;currency:string;unitKind:string;lessonScope:string;originalQuantity:number;remainingQuantity:number;fundedQuantity:number;purchaseDueMinor:number;allocatedFundingMinor:number;startsOn:string;expiresOn:string|null;studentArchived:boolean;fundingPolicy:string;fundingAllocations:{id:string;paymentId:string;netMinor:number;provenance:string}[]};
type Page<T>={total:number;offset:number;limit:number}&T;
const field="w-full rounded-lg border border-border bg-background text-foreground px-3 py-2";
const panel="rounded-xl border border-border bg-surface p-4 space-y-4";
const primary="rounded-lg bg-primary text-primary-foreground px-4 py-2";
const empty:Options={workplaces:[],students:[],groups:[],accounts:[],series:[],sessions:[],periodObligations:[]};
const pageSize=30;
async function command<T>(op:string,input:object):Promise<T>{
 const res=await fetch("/api/coaching/"+op,{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
 const body=await res.json().catch(()=>null);
 if(!res.ok)throw Object.assign(Error(body?.error??"Request failed"),{code:body?.code});
 return body as T;
}
function useReviewedCommand(){
 const t=useTranslations("nativeTerms"),confirm=useConfirm(),toError=useLocalizedApiError();
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const retry=useRef<{key:string;request:string}|null>(null);
 async function submit(op:string,payload:object,review:string,refresh:()=>Promise<void>){
  setBusy(true);setError("");setNotice("");
  try{
   if(!await confirm({message:review}))return false;
   const key=JSON.stringify([op,payload]);
   if(retry.current?.key!==key)retry.current={key,request:crypto.randomUUID()};
   await command(op,{...payload,idempotencyKey:retry.current.request,confirmed:true});
   retry.current=null;setNotice(t("saved"));
   await refresh();return true;
  }catch(e){setError(toError(e,t("failed")));return false;}
  finally{setBusy(false);}
 }
 return {busy,error,notice,setError,submit};
}
function Select({label,value,onChange,choices,required=false,disabled=false}:{label:string;value:string;onChange:(x:string)=>void;choices:{value:string;label:string}[];required?:boolean;disabled?:boolean}){
 return <label className="block text-sm">{label}<ArkSelect aria-label={label} className={field} required={required} disabled={disabled} value={value} onChange={e=>onChange(e.target.value)}>{choices.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</ArkSelect></label>;
}
function Input({label,value,onChange,type="text",required=false,min,max}:{label:string;value:string|number;onChange:(x:string)=>void;type?:string;required?:boolean;min?:number;max?:number}){
 return <label className="block text-sm">{label}<ArkInput aria-label={label} className={field} type={type} value={value} onChange={e=>onChange(e.target.value)} required={required} min={min} max={max} step={type==="number"?1:undefined}/></label>;
}
const choice=(value:string,label=value)=>({value,label});
const options=(values:string[])=>values.map(v=>choice(v,v.replaceAll("_"," ")));
const nullChoice=choice("","—");
const ids=(rows:Choice[])=>[nullChoice,...rows.map(r=>choice(r.id,r.name))];
const newComponent=():Component=>({kind:"per_session",role:"standalone",eligibility:"all_qualifying",amountMinor:0,hourlyBasis:null,periodCadence:null,revenueBasis:null,rateBasisPoints:null,thresholdQuantity:null,extraAllQualifyingConfirmed:false});
const cancellationKeys=["noShow","timelyCancel","lateCancel","teacherCancel","makeup"] as const;
type Cancel=Record<typeof cancellationKeys[number],boolean>;
const noCancel=():Cancel=>({noShow:false,timelyCancel:false,lateCancel:false,teacherCancel:false,makeup:false});
function Flags({value,change,children}:{value:Cancel;change:(x:Cancel)=>void;children?:ReactNode}){
 const t=useTranslations("nativeTerms");
 return <fieldset className="border border-border rounded-lg p-3 space-y-2"><legend>{t("cancellations")}</legend>{children}
 {cancellationKeys.map(k=><label key={k} className="flex items-center gap-2 text-sm"><ArkInput type="checkbox" checked={value[k]} onChange={e=>change({...value,[k]:e.target.checked})}/>{t(k)}</label>)}</fieldset>;
}
function Result({error,notice}:{error:string;notice:string}){return <>{error&&<p role="alert" className="text-error text-sm">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}</>;}
function Paging({page,change}:{page:{total:number;offset:number;limit:number};change:(n:number)=>void}){
 const t=useTranslations("nativeTerms");return <div className="flex flex-wrap gap-3 items-center text-sm"><span>{t("page",{from:page.total? page.offset+1:0,to:Math.min(page.total,page.offset+page.limit),total:page.total})}</span><ArkButton disabled={page.offset===0} onClick={()=>change(Math.max(0,page.offset-page.limit))}>{t("previous")}</ArkButton><ArkButton disabled={page.offset+page.limit>=page.total} onClick={()=>change(page.offset+page.limit)}>{t("next")}</ArkButton></div>;
}

export function NativeAgreementEditor({initialWorkplaceId}:{initialWorkplaceId?:string|null}){
 const t=useTranslations("nativeTerms"),cmd=useReviewedCommand(),apiError=useLocalizedApiError();
 const [catalog,setCatalog]=useState<Options>(empty),[page,setPage]=useState<Page<{agreements:Agreement[]}>>({agreements:[],total:0,offset:0,limit:pageSize});
 const [filter,setFilter]=useState(initialWorkplaceId??""),[offset,setOffset]=useState(0);
 const [editing,setEditing]=useState<Agreement|null>(null),[closePrevious,setClosePrevious]=useState("");
 const [closing,setClosing]=useState<{agreement:Agreement;version:Version}|null>(null),[endsOn,setEndsOn]=useState(""),[closureReason,setClosureReason]=useState("");
 const [workplace,setWorkplace]=useState(initialWorkplaceId??""),[student,setStudent]=useState(""),[group,setGroup]=useState(""),[series,setSeries]=useState(""),[session,setSession]=useState("");
 const [role,setRole]=useState("coach_earning"),[model,setModel]=useState("coach_compensation"),[payer,setPayer]=useState("coach_counterparty"),[account,setAccount]=useState("");
 const [from,setFrom]=useState(""),[to,setTo]=useState(""),[periodStart,setPeriodStart]=useState(""),[periodEnd,setPeriodEnd]=useState("");
 const [note,setNote]=useState(""),[creditPolicy,setCreditPolicy]=useState("explicit"),[attended,setAttended]=useState(true),[flags,setFlags]=useState(noCancel),[components,setComponents]=useState<Component[]>([newComponent()]);
 const [instructorPolicy,setInstructorPolicy]=useState({worked:true,availability:false});
 const [loading,setLoading]=useState(true);const generation=useRef(0);
 async function refresh(){
  const gen=++generation.current;setLoading(true);
  try{
   const [p,c]=await Promise.all([command<Page<{agreements:Agreement[]}>>("agreement.list",{workplaceId:filter||null,agreementId:null,offset,limit:pageSize}),command<Options>("finance.options",{workplaceId:null,studentId:null})]);
   if(gen!==generation.current)return;setPage(p);setCatalog(c);
  }catch(e){if(gen===generation.current)cmd.setError(apiError(e,t("failed")));}
  finally{if(gen===generation.current)setLoading(false);}
 }
 useEffect(()=>{void refresh();return()=>{generation.current++;};},[filter,offset]); // eslint-disable-line react-hooks/exhaustive-deps
 const wp=catalog.workplaces.find(w=>w.id===workplace);
 const free=model==="unpaid"||model==="waived";
 function load(a:Agreement){
  const v=a.versions[0];if(!v)return;
  setEditing(a);setWorkplace(a.workplaceId);setStudent(a.studentId??"");setGroup(a.groupId??"");setSeries(a.seriesId??"");setSession(a.sessionId??"");
  setRole(a.role);setModel(v.model);setPayer(v.payer_mode);setAccount(v.billing_account_id??"");setFrom("");setTo("");setPeriodStart(v.period_start??"");setPeriodEnd(v.period_end??"");
  setNote(v.terms_note);setCreditPolicy(v.credit_selection_policy??"explicit");setAttended(v.bill_attended);setFlags({noShow:v.bill_no_show,timelyCancel:v.bill_timely_student_cancel,lateCancel:v.bill_late_student_cancel,teacherCancel:v.bill_teacher_cancel,makeup:v.bill_makeup});
  setInstructorPolicy({worked:v.bill_instructor_work,availability:v.bill_instructor_availability});
  setComponents(v.components.map(c=>({previousComponentId:c.id,kind:c.kind,role:c.component_role,eligibility:c.eligibility,amountMinor:c.amount_minor,hourlyBasis:c.hourly_basis,periodCadence:c.period_cadence,revenueBasis:c.revenue_basis,rateBasisPoints:c.rate_basis_points,thresholdQuantity:c.threshold_quantity,extraAllQualifyingConfirmed:c.extra_all_qualifying_confirmed})));
  setClosePrevious("");
 }
 function changeRole(value:string){setRole(value);setModel(value==="coach_earning"?"coach_compensation":"per_lesson");setPayer(value==="coach_earning"?"coach_counterparty":"assignment");setComponents([newComponent()]);}
 function changeModel(value:string){setModel(value);setPayer(value==="unpaid"||value==="waived"?"none":role==="coach_earning"?"coach_counterparty":"assignment");
  setComponents(value==="unpaid"||value==="waived"||value==="prepaid"?[]:[{...newComponent(),kind:value==="monthly"?"fixed_period":value==="term"||value==="custom_fixed"?"fixed_course":"per_session",periodCadence:value==="monthly"?"calendar_month":value==="term"||value==="custom_fixed"?"contract_period":null}]);
 }
 function editPart(i:number,patch:Partial<Component>){setComponents(old=>old.map((c,j)=>i===j?{...c,...patch}:c));}
 async function save(e:FormEvent){
  e.preventDefault();if(!wp)return;
  const parts=free?[]:components.map(c=>({...c,previousComponentId:editing?c.previousComponentId??null:null,amountMinor:c.kind==="revenue_share"?null:c.amountMinor,
   rateBasisPoints:c.kind==="revenue_share"?c.rateBasisPoints:null,revenueBasis:c.kind==="revenue_share"?c.revenueBasis:null,
   hourlyBasis:c.kind==="hourly"?c.hourlyBasis:null,periodCadence:["fixed_period","fixed_course","revenue_share"].includes(c.kind)?c.periodCadence:null,
   thresholdQuantity:c.eligibility.startsWith("after_period")?c.thresholdQuantity:null,extraAllQualifyingConfirmed:c.role==="extra"&&c.eligibility==="all_qualifying"&&c.extraAllQualifyingConfirmed}));
  const payload={agreementId:editing?.id??null,expectedRevision:editing?.revision??0,workplaceId:workplace,studentId:student||null,groupId:group||null,seriesId:series||null,sessionId:session||null,role,model,payerMode:free?"none":payer,
   billingAccountId:free||payer==="assignment"?null:account||null,currency:wp.currency,from,to:to||null,periodStart:periodStart||null,periodEnd:periodEnd||null,note,creditPolicy:model==="prepaid"?creditPolicy:null,attended,...flags,instructorPolicy,components:parts,closePrevious:closePrevious||null};
  if(await cmd.submit("agreement.saveVersion",payload,t("confirmAgreement",{role:role.replaceAll("_"," "),model:model.replaceAll("_"," "),date:from,currency:wp.currency,parts:parts.length}),refresh)){setEditing(null);setClosePrevious("");setFrom("");}
 }
 return <section className={panel}><h2 className="text-lg font-semibold">{t("agreements")}</h2><p className="text-sm text-muted">{t("agreementIntro")}</p>
 <Result error={cmd.error} notice={cmd.notice}/>
 <Select label={t("workplace")} value={filter} onChange={v=>{setFilter(v);setOffset(0)}} choices={ids(catalog.workplaces)}/>
 <Paging page={page} change={setOffset}/>
 {page.agreements.map(a=><article className="border border-border rounded-lg p-3 space-y-2" key={a.id}><div className="flex flex-wrap justify-between gap-2"><strong>{catalog.workplaces.find(w=>w.id===a.workplaceId)?.name??a.workplaceId} · {a.role.replaceAll("_"," ")} · v{a.revision}</strong><ArkButton disabled={cmd.busy||a.status!=="active"} onClick={()=>load(a)} className="text-primary underline">{t("newVersion")}</ArkButton></div>
 {a.studentId&&<p>{catalog.students.find(s=>s.id===a.studentId)?.name??a.studentId}</p>}{a.groupId&&<p>{catalog.groups.find(g=>g.id===a.groupId)?.name??a.groupId}</p>}{a.seriesId&&<p>{t("series")}: {a.seriesId}</p>}{a.sessionId&&<p>{t("session")}: {a.sessionId}</p>}
 {a.versions.map(v=><Disclosure key={v.id} triggerClassName="text-sm" label={<>v{v.revision} · {v.model.replaceAll("_"," ")} · {v.effective_from} – {v.closedOn??v.effective_to??"∞"}</>}><div className="text-sm space-y-1 ps-3"><p>{t("payer")}: {catalog.accounts.find(x=>x.id===v.billing_account_id)?.display_name??v.payer_mode}</p>{v.components.map(c=><p key={c.id}>{c.kind.replaceAll("_"," ")} · {c.component_role} · {c.amount_minor===null?(c.rate_basis_points??0)/100+"%":formatMoney(c.amount_minor,v.currency)}</p>)}<p>{v.terms_note}</p>{!v.closedOn&&<ArkButton type="button" disabled={cmd.busy||loading} onClick={()=>{setClosing({agreement:a,version:v});setEndsOn(v.effective_to??"");setClosureReason("");}}>{t("closeVersion")}</ArkButton>}</div></Disclosure>)}</article>)}
 {closing&&<form className="space-y-3 border border-border rounded-lg p-3" onSubmit={async e=>{
  e.preventDefault();
  if(await cmd.submit("agreement.closeVersion",{agreementId:closing.agreement.id,versionId:closing.version.id,expectedRevision:closing.agreement.revision,endsOn,reason:closureReason},t("confirmClosure",{date:endsOn,revision:closing.version.revision}),refresh)){setClosing(null);setEditing(null);}
 }}><h3 className="font-semibold">{t("closeVersion")} · v{closing.version.revision}</h3>
 <Input label={t("to")} type="date" value={endsOn} onChange={setEndsOn} required/>
 <label className="block text-sm">{t("reason")}<ArkTextarea className={field} value={closureReason} onChange={e=>setClosureReason(e.target.value)} minLength={8} maxLength={1000} required/></label>
 <ArkButton className={primary} disabled={cmd.busy||loading||!endsOn||closureReason.trim().length<8}>{t("review")}</ArkButton> <ArkButton type="button" onClick={()=>setClosing(null)}>{t("cancel")}</ArkButton></form>}
 <form onSubmit={save} className="space-y-3 border-t border-border pt-4"><h3 className="font-semibold">{editing?t("newVersion"):t("newAgreement")}</h3>
 {editing&&<ArkButton type="button" onClick={()=>{setEditing(null);setClosePrevious("");setStudent("");setGroup("");setSeries("");setSession("");}}>{t("cancel")}</ArkButton>}
 <div className="grid sm:grid-cols-2 gap-3">
 <Select label={t("workplace")} value={workplace} disabled={!!editing} required onChange={v=>{setWorkplace(v);setStudent("");setGroup("");setSeries("");setSession("");}} choices={ids(catalog.workplaces)}/>
 <Select label={t("role")} value={role} disabled={!!editing} onChange={changeRole} choices={options(["coach_earning","participant_charge"])}/>
 <Select label={t("student")} value={student} disabled={!!editing} onChange={v=>{setStudent(v);setGroup("");setSeries("");if(role==="coach_earning")setSession("");}} choices={ids(catalog.students)}/>
 <Select label={t("group")} value={group} disabled={!!editing} onChange={v=>{setGroup(v);setStudent("");setSeries("");setSession("");}} choices={ids(catalog.groups.filter(g=>g.workplace_id===workplace))}/>
 <Select label={t("series")} value={series} disabled={!!editing} onChange={v=>{setSeries(v);setGroup("");setStudent("");setSession("");}} choices={[nullChoice,...catalog.series.filter(s=>s.workplace_id===workplace).map(s=>choice(s.id,(catalog.students.find(x=>x.id===s.student_id)?.name??catalog.groups.find(x=>x.id===s.group_id)?.name??s.id)+" · "+s.start_date+" "+s.start_time))]}/>
 <Select label={t("session")} value={session} disabled={!!editing} onChange={v=>{setSession(v);setGroup("");setSeries("");if(role==="coach_earning")setStudent("");}} choices={[nullChoice,...catalog.sessions.filter(s=>s.workplace_id===workplace).map(s=>choice(s.id,s.title+" · "+new Date(s.starts_at).toLocaleString(undefined,{timeZone:s.local_timezone})))]}/>
 <Select label={t("model")} value={model} onChange={changeModel} choices={options(role==="coach_earning"?["coach_compensation","unpaid"]:["per_lesson","prepaid","monthly","term","custom_fixed","waived"])}/>
 {!free&&<Select label={t("payerMode")} value={payer} onChange={setPayer} choices={options(role==="coach_earning"?["coach_counterparty"]:["assignment","exact","collective"])}/>}
 {!free&&payer!=="assignment"&&<Select label={t("payer")} value={account} required onChange={setAccount} choices={[nullChoice,...catalog.accounts.map(a=>choice(a.id,a.display_name))]}/>}
 <Input label={t("from")} value={from} onChange={setFrom} type="date" required/><Input label={t("to")} value={to} onChange={setTo} type="date"/>
 <Input label={t("periodStart")} value={periodStart} onChange={setPeriodStart} type="date"/><Input label={t("periodEnd")} value={periodEnd} onChange={setPeriodEnd} type="date"/>
 {model==="prepaid"&&<Select label={t("selectionPolicy")} value={creditPolicy} onChange={setCreditPolicy} choices={options(["explicit","earliest_expiry_then_oldest"])}/>}
 {editing&&<Select label={t("closePrevious")} value={closePrevious} onChange={setClosePrevious} choices={[nullChoice,...editing.versions.filter(v=>!v.closedOn).map(v=>choice(v.id,"v"+v.revision+" · "+v.effective_from))]}/>}
 </div>
 {!free&&<fieldset className="space-y-3"><legend>{t("components")}</legend>{components.map((c,i)=><div key={i} className="border border-border rounded-lg p-3 grid sm:grid-cols-2 gap-2">
 {editing&&<Select label={t("continueComponent")} value={c.previousComponentId??""} onChange={v=>editPart(i,{previousComponentId:v||null})} choices={[choice("",t("newComponentStream")),...editing.versions.flatMap(v=>v.components.map(p=>choice(p.id,"v"+v.revision+" · "+p.kind+" · "+p.id)))]}/>}
 <Select label={t("kind")} value={c.kind} onChange={v=>editPart(i,{kind:v,hourlyBasis:v==="hourly"?role==="coach_earning"?"instructor_actual":"participant_actual":null,periodCadence:["fixed_period","revenue_share"].includes(v)?"calendar_month":v==="fixed_course"?"contract_period":null,revenueBasis:v==="revenue_share"?"allocated_native_receipts":null})} choices={options(["hourly","per_session","per_student","fixed_period","fixed_course","revenue_share","travel_fee"])}/>
 <Select label={t("role")} value={c.role} onChange={v=>editPart(i,{role:v,extraAllQualifyingConfirmed:false})} choices={options(["standalone","base","extra"])}/>
 <Select label={t("eligibility")} value={c.eligibility} onChange={v=>editPart(i,{eligibility:v,extraAllQualifyingConfirmed:false})} choices={options(["all_qualifying","teacher_selected","after_period_minutes","after_period_sessions"])}/>
 {c.kind==="revenue_share"?<><Input label={t("basisPoints")} value={c.rateBasisPoints??""} onChange={v=>editPart(i,{rateBasisPoints:Number(v)})} type="number" min={1} max={10000} required/><Select label={t("revenueBasis")} value={c.revenueBasis??""} onChange={v=>editPart(i,{revenueBasis:v})} choices={options(["allocated_native_receipts","verified_external_total"])}/></>:<Input label={t("minorAmount")} value={c.amountMinor??""} onChange={v=>editPart(i,{amountMinor:Number(v)})} type="number" min={1} max={1000000000} required/>}
 {c.kind==="hourly"&&<Select label={t("durationBasis")} value={c.hourlyBasis??""} onChange={v=>editPart(i,{hourlyBasis:v})} choices={options(["instructor_actual","participant_actual","contracted_duration"])}/>}
 {["fixed_period","fixed_course","revenue_share"].includes(c.kind)&&<Select label={t("cadence")} value={c.periodCadence??""} onChange={v=>editPart(i,{periodCadence:v})} choices={options(["calendar_month","contract_period"])}/>}
 {c.eligibility.startsWith("after_period")&&<Input label={t("threshold")} value={c.thresholdQuantity??""} onChange={v=>editPart(i,{thresholdQuantity:Number(v)})} type="number" min={1} required/>}
 {c.role==="extra"&&c.eligibility==="all_qualifying"&&<label className="flex items-center gap-2"><ArkInput type="checkbox" checked={c.extraAllQualifyingConfirmed} onChange={e=>editPart(i,{extraAllQualifyingConfirmed:e.target.checked})}/>{t("allExtra")}</label>}
 <ArkButton type="button" onClick={()=>setComponents(old=>old.filter((_,j)=>j!==i))}>{t("remove")}</ArkButton></div>)}
 <ArkButton type="button" disabled={components.length>=12} onClick={()=>setComponents(old=>[...old,newComponent()])}>{t("addComponent")}</ArkButton></fieldset>}
 {role==="coach_earning"&&<fieldset className="space-y-2"><label className="flex gap-2"><ArkInput type="checkbox" checked={instructorPolicy.worked} onChange={e=>setInstructorPolicy(p=>({...p,worked:e.target.checked}))}/>{t("instructorWork")}</label><label className="flex gap-2"><ArkInput type="checkbox" checked={instructorPolicy.availability} onChange={e=>setInstructorPolicy(p=>({...p,availability:e.target.checked}))}/>{t("instructorAvailability")}</label></fieldset>}
 <Flags value={flags} change={setFlags}><label className="flex gap-2"><ArkInput type="checkbox" checked={attended} onChange={e=>setAttended(e.target.checked)}/>{t("attended")}</label></Flags>
 <label className="block text-sm">{t("note")}<ArkTextarea className={field} value={note} maxLength={5000} onChange={e=>setNote(e.target.value)}/></label>
 <ArkButton className={primary} disabled={cmd.busy||loading||!wp}>{t("review")}</ArkButton></form></section>;
}

function ParticipantSettlement({studentId,catalog,packages,refresh}:{studentId:string;catalog:Options;packages:Package[];refresh:()=>Promise<void>}){
 const t=useTranslations("nativeTerms"),cmd=useReviewedCommand(),apiError=useLocalizedApiError();
 const [sessionId,setSessionId]=useState(""),[operation,setOperation]=useState("package"),[sourceId,setSourceId]=useState(""),[extras,setExtras]=useState<string[]>([]),[residual,setResidual]=useState(false),[reason,setReason]=useState("");
 const [review,setReview]=useState<{signature:string;result:Record<string,unknown> & {previewHash:string}}|null>(null);
 const [portions,setPortions]=useState([{packageId:"",quantity:1},{packageId:"",quantity:1}]);
 const [splitResidual,setSplitResidual]=useState(false);
 const [liabilityPortions,setLiabilityPortions]=useState([{billingAccountId:"",amountMinor:0,reason:""},{billingAccountId:"",amountMinor:0,reason:""}]);
 const canSplit=operation==="period"||((operation==="package"||operation==="packages")&&residual);
 const editLiability=(i:number,patch:Partial<(typeof liabilityPortions)[number]>)=>setLiabilityPortions(old=>old.map((p,j)=>i===j?{...p,...patch}:p));

 const session=catalog.sessions.find(x=>x.id===sessionId);
 const packageChoices=[nullChoice,...packages.filter(p=>p.workplaceId===session?.workplace_id&&!p.studentArchived).map(p=>choice(p.packageId,p.unitKind+" · "+p.fundedQuantity+" · "+p.packageId))];
 const portionsValid=portions.every(p=>p.packageId&&Number.isSafeInteger(p.quantity)&&p.quantity>0)&&new Set(portions.map(p=>p.packageId)).size===portions.length;
 const coverage={sessionId,studentId,packageId:operation==="package"?sourceId:null,periodObligationId:operation==="period"?sourceId:null,selectedExtras:[...extras].sort(),allowResidual:(operation==="package"||operation==="packages")&&residual,packagePortions:operation==="packages"?portions:null,liabilityPortions:canSplit&&splitResidual?liabilityPortions:null};
 const terms={sessionId,studentId,role:"participant_charge"};
 const input=operation==="terms"?terms:coverage,signature=JSON.stringify([operation,input]);
 const active=review?.signature===signature?review.result:null;
 async function save(e:FormEvent){
  e.preventDefault();if(!session)return;
  if(operation==="reverse"){
   if(!session.current_decision_id)return;
   if(await cmd.submit("settlement.reverse",{sessionId,studentId,expectedDecision:session.current_decision_id,reason},t("reverseReview"),refresh))setReview(null);
   return;
  }
  if(!active){
   try{setReview({signature,result:await command(operation==="terms"?"terms.preview":"coverage.preview",input)});}
   catch(e){cmd.setError(apiError(e,t("failed")));}
   return;
  }
  if(await cmd.submit(operation==="terms"?"terms.commit":"coverage.commit",{...input,expectedHash:active.previewHash,...(operation==="terms"?{reason}:{})},t("confirmCoverage"),refresh))setReview(null);
 }
 return <form className="space-y-3 border-t border-border pt-4" onSubmit={save}><h3 className="font-semibold">{t("settlement")}</h3><p className="text-sm text-muted">{t("settlementIntro")}</p><Result error={cmd.error} notice={cmd.notice}/>
 <Select required label={t("session")} value={sessionId} onChange={v=>{setSessionId(v);setSourceId("");setExtras([]);setPortions([{packageId:"",quantity:1},{packageId:"",quantity:1}]);setReview(null);}} choices={[nullChoice,...catalog.sessions.map(s=>choice(s.id,s.title+" · "+new Date(s.starts_at).toLocaleString(undefined,{timeZone:s.local_timezone})))]}/>
 <Select label={t("kind")} value={operation} onChange={v=>{setOperation(v);setSourceId("");setExtras([]);setResidual(false);setSplitResidual(false);setReview(null);}} choices={[...options(["package","period","terms","reverse"]),choice("packages",t("multiplePackages"))]}/>
 {session?.current_decision_id&&<p className="text-sm">{t("currentDecision")}: {session.current_decision_id}</p>}
 {operation==="package"&&<Select required label={t("packages")} value={sourceId} onChange={setSourceId} choices={[nullChoice,...packages.filter(p=>p.workplaceId===session?.workplace_id).map(p=>choice(p.packageId,p.unitKind+" · "+p.fundedQuantity+" · "+p.packageId))]}/>}
 {operation==="packages"&&<fieldset className="space-y-2"><legend>{t("multiplePackages")}</legend>{portions.map((p,i)=><div key={i} className="grid sm:grid-cols-3 gap-2"><Select required label={t("packagePortion")} value={p.packageId} onChange={v=>setPortions(old=>old.map((x,j)=>i===j?{...x,packageId:v}:x))} choices={packageChoices}/><Input required label={t("quantity")} type="number" min={1} max={1000000000} value={p.quantity} onChange={v=>setPortions(old=>old.map((x,j)=>i===j?{...x,quantity:Number(v)}:x))}/><ArkButton type="button" disabled={portions.length<=2} onClick={()=>setPortions(old=>old.filter((_,j)=>i!==j))}>{t("remove")}</ArkButton></div>)}<ArkButton type="button" disabled={portions.length>=8} onClick={()=>setPortions(old=>[...old,{packageId:"",quantity:1}])}>{t("addPackagePortion")}</ArkButton></fieldset>}
 {operation==="period"&&<Select required label={t("periodStart")} value={sourceId} onChange={setSourceId} choices={[nullChoice,...catalog.periodObligations.filter(p=>p.workplace_id===session?.workplace_id).map(p=>choice(p.id,p.period_start+" – "+p.period_end+" · "+formatMoney(p.amount_minor,p.currency)+" · "+p.id))]}/>}
 {(operation==="package"||operation==="packages"||operation==="period")&&session?.extras.map(x=><label key={x.id} className="flex items-center gap-2 text-sm"><ArkInput type="checkbox" checked={extras.includes(x.id)} onChange={e=>setExtras(old=>e.target.checked?[...old,x.id]:old.filter(id=>id!==x.id))}/>{x.kind} · {x.amountMinor??"—"}</label>)}
 {(operation==="package"||operation==="packages")&&<label className="flex items-center gap-2"><ArkInput type="checkbox" checked={residual} onChange={e=>setResidual(e.target.checked)}/>{t("allowResidual")}</label>}
 {canSplit&&<fieldset className="space-y-2 rounded-lg border border-border p-3"><legend>{t("splitResidual")}</legend>
 <label className="flex items-center gap-2"><ArkInput type="checkbox" checked={splitResidual} onChange={e=>setSplitResidual(e.target.checked)}/>{t("enableSplitResidual")}</label>
 {splitResidual&&<><p className="text-sm text-muted">{t("splitResidualHelp")}</p>{liabilityPortions.map((p,i)=><div key={i} className="grid sm:grid-cols-2 gap-2">
 <Select required label={t("payer")} value={p.billingAccountId} onChange={v=>editLiability(i,{billingAccountId:v})} choices={[nullChoice,...catalog.accounts.filter(a=>a.id===p.billingAccountId||!liabilityPortions.some(x=>x.billingAccountId===a.id)).map(a=>choice(a.id,a.display_name))]}/>
 <Input required label={t("minorAmount")} type="number" min={1} max={1000000000} value={p.amountMinor} onChange={v=>editLiability(i,{amountMinor:Number(v)})}/>
 <label className="text-sm">{t("reason")}<ArkTextarea className={field} required minLength={8} maxLength={1000} value={p.reason} onChange={e=>editLiability(i,{reason:e.target.value})}/></label>
 <ArkButton type="button" disabled={liabilityPortions.length<=2} onClick={()=>setLiabilityPortions(old=>old.filter((_,j)=>i!==j))}>{t("remove")}</ArkButton></div>)}
 <ArkButton type="button" disabled={liabilityPortions.length>=8} onClick={()=>setLiabilityPortions(old=>[...old,{billingAccountId:"",amountMinor:0,reason:""}])}>{t("addResidualPayer")}</ArkButton></>}
 </fieldset>}
 {(operation==="terms"||operation==="reverse")&&<label className="block text-sm">{t("reason")}<ArkTextarea className={field} value={reason} required minLength={8} maxLength={1000} onChange={e=>setReason(e.target.value)}/></label>}
 {active&&<div className="rounded-lg border border-border p-3 space-y-1 text-sm"><strong>{t("reviewed")}</strong>
 {operation==="terms"?<><p>{t("previousVersion")}: {String(active.previousVersionId??"—")}</p><p>{t("newVersion")}: {String(active.nextVersionId??"—")}</p><p>{t("payer")}: {catalog.accounts.find(a=>a.id===active.nextPayer)?.display_name??String(active.nextPayer??"—")}</p></>:<>
 <p>{t("quantity")}: {String(active.quantity??"—")} {String(active.unitKind??"")}</p><p>{t("minorAmount")}: {formatMoney(Number(active.amountMinor??0),String(active.currency))}</p><p>{t("residual")}: {formatMoney(Number(active.residualMinor??0),String(active.currency))}</p>
 {operation==="packages"&&portions.map(p=><p key={p.packageId}>{t("packagePortion")}: {p.packageId} · {p.quantity}</p>)}
 {canSplit&&splitResidual&&liabilityPortions.map(p=><p key={p.billingAccountId}>{catalog.accounts.find(a=>a.id===p.billingAccountId)?.display_name??p.billingAccountId} · {formatMoney(p.amountMinor,String(active.currency))} · {p.reason}</p>)}
 <p>{t("payer")}: {catalog.accounts.find(a=>a.id===active.accountId)?.display_name??String(active.accountId??"—")}</p></>}</div>}
 <ArkButton className={primary} disabled={cmd.busy||!session||operation==="reverse"&&!session.current_decision_id||(operation==="package"||operation==="period")&&!sourceId||operation==="packages"&&!portionsValid}>{active||operation==="reverse"?t("review"):t("preview")}</ArkButton></form>;
}

export function NativeCreditEditor({studentId,archived=false}:{studentId:string;archived?:boolean}){
 const t=useTranslations("nativeTerms"),cmd=useReviewedCommand(),apiError=useLocalizedApiError();
 const [catalog,setCatalog]=useState<Options>(empty),[page,setPage]=useState<Page<{packages:Package[]}>>({packages:[],total:0,offset:0,limit:pageSize}),[offset,setOffset]=useState(0);
 const [workplace,setWorkplace]=useState(""),[account,setAccount]=useState(""),[group,setGroup]=useState(""),[scope,setScope]=useState("private"),[unit,setUnit]=useState("lesson_count"),[quantity,setQuantity]=useState(4),[deduction,setDeduction]=useState(1),[block,setBlock]=useState(15),[requiredDuration,setRequiredDuration]=useState(""),[basis,setBasis]=useState("contracted_duration"),[rounding,setRounding]=useState("exact"),[price,setPrice]=useState(0),[purchase,setPurchase]=useState(""),[starts,setStarts]=useState(""),[expires,setExpires]=useState(""),[cancelDeduction,setCancelDeduction]=useState(1),[flags,setFlags]=useState(noCancel);
 const [selected,setSelected]=useState<Package|null>(null),[action,setAction]=useState("manual_grant"),[amount,setAmount]=useState(1),[reason,setReason]=useState(""),[newExpiry,setNewExpiry]=useState(""),[destination,setDestination]=useState(""),[target,setTarget]=useState<Package|null>(null),[allocation,setAllocation]=useState(""),[refund,setRefund]=useState(0),[loading,setLoading]=useState(true);
 const [refundAt,setRefundAt]=useState("");
 const generation=useRef(0);
 async function refresh(){
  const gen=++generation.current;setLoading(true);
  try{const [p,c]=await Promise.all([command<Page<{packages:Package[]}>>("package.list",{studentId,workplaceId:null,offset,limit:pageSize}),command<Options>("finance.options",{workplaceId:null,studentId})]);
   if(gen!==generation.current)return;setPage(p);setCatalog(c);
   setSelected(old=>old?p.packages.find(x=>x.packageId===old.packageId)??null:null);setTarget(null);setDestination("");
  }catch(e){if(gen===generation.current)cmd.setError(apiError(e,t("failed")));}
  finally{if(gen===generation.current)setLoading(false);}
 }
 useEffect(()=>{void refresh();return()=>{generation.current++;};},[studentId,offset]); // eslint-disable-line react-hooks/exhaustive-deps
 const wp=catalog.workplaces.find(x=>x.id===workplace);
 async function create(e:FormEvent){
  e.preventDefault();if(!wp||archived)return;
  const payload={studentId,workplaceId:wp.id,billingAccountId:account,groupId:scope==="group"?group||null:null,scope,unit,quantity,
   deduction:["lesson_count","group_seat"].includes(unit)?deduction:null,blockMinutes:unit==="duration_block"?block:null,requiredDuration:requiredDuration?Number(requiredDuration):null,
   durationBasis:unit==="duration_block"||requiredDuration?basis:null,rounding:unit==="duration_block"?rounding:null,currency:wp.currency,priceMinor:price,purchaseOn:price>0?purchase:null,startsOn:starts,expiresOn:expires||null,
   cancellationDeduction:unit!=="monetary_minor_unit"&&[flags.noShow,flags.timelyCancel,flags.lateCancel,flags.teacherCancel].some(Boolean)?cancelDeduction:null,...flags};
  await cmd.submit("package.create",payload,t("confirmPackage",{quantity,unit:unit.replaceAll("_"," "),price:formatMoney(price,wp.currency)}),refresh);
 }
 async function loadTarget(id:string){
  setDestination(id);setTarget(null);if(!id)return;
  try{const p=await command<Package>("package.preview",{packageId:id});setTarget(p);}catch(e){cmd.setError(apiError(e,t("failed")));}
 }
 async function adjust(e:FormEvent){
  e.preventDefault();if(!selected)return;
  const common={reason:reason.trim()};
  let op="package.adjust",payload:object={packageId:selected.packageId,kind:action,quantity:action==="expiry_extension"?0:amount,newExpiry:action==="expiry_extension"?newExpiry:null,expectedBalance:selected.remainingQuantity,...common};
  if(action==="transfer"){if(!target||target.packageId!==destination)return;op="package.transfer";payload={sourceId:selected.packageId,destinationId:target.packageId,quantity:amount,expectedSource:selected.remainingQuantity,expectedDestination:target.remainingQuantity,...common};}
  if(action==="refund"){op="package.refund";payload={packageId:selected.packageId,fundingAllocationId:allocation,quantity:amount,amountMinor:refund,expectedBalance:selected.remainingQuantity,effectiveAt:new Date(refundAt).toISOString(),...common};}
  if(await cmd.submit(op,payload,t("confirmAdjustment",{action:action.replaceAll("_"," "),balance:selected.remainingQuantity}),refresh)){setReason("");setSelected(null);}
 }
 return <section className={panel}><h2 className="text-lg font-semibold"><LibraryIcon name="wallet"/>{t("packages")}</h2><Result error={cmd.error} notice={cmd.notice}/>{page.total>page.limit&&<Paging page={page} change={setOffset}/>}
 {page.packages.map(p=><article className="border border-border p-3 rounded-lg space-y-2" key={p.packageId}><div className="flex justify-between gap-2"><strong>{p.unitKind.replaceAll("_"," ")} · {p.lessonScope} · {p.currency}</strong><ArkButton className="text-primary underline" disabled={cmd.busy} onClick={()=>{setSelected(p);setAction("manual_grant");setDestination("");setTarget(null);setAllocation("");setReason("");}}>{t("adjust")}</ArkButton></div>
 <p>{t("balance",{remaining:p.remainingQuantity,funded:p.fundedQuantity,original:p.originalQuantity})}</p><p className="text-sm">{t("funding",{allocated:formatMoney(p.allocatedFundingMinor,p.currency),due:formatMoney(p.purchaseDueMinor,p.currency)})} · {p.startsOn} – {p.expiresOn??"∞"}</p></article>)}
 {selected&&<form className="space-y-3 border border-border rounded-lg p-3" onSubmit={adjust}><h3>{t("adjust")} · {selected.packageId}</h3>
 <Select label={t("kind")} value={action} onChange={v=>{setAction(v);setDestination("");setTarget(null);setAllocation("");}} choices={options(["manual_grant","forfeiture","expiry_extension","transfer","refund"])}/>
 {action==="expiry_extension"?<Input label={t("to")} type="date" value={newExpiry} onChange={setNewExpiry} required/>:<Input label={t("quantity")} value={amount} onChange={v=>setAmount(Number(v))} type="number" min={1} required/>}
 {action==="transfer"&&<><Input label={t("destination")} value={destination} onChange={v=>{setDestination(v);setTarget(null)}}/><ArkButton type="button" onClick={()=>void loadTarget(destination)}>{t("reviewDestination")}</ArkButton>{target&&<p>{t("balance",{remaining:target.remainingQuantity,funded:target.fundedQuantity,original:target.originalQuantity})}</p>}</>}
 {action==="refund"&&<><Input label={t("refundAt")} value={refundAt} onChange={setRefundAt} type="datetime-local" required/><p className="text-sm text-muted">{t("refundWarning")}</p><Select required label={t("allocation")} value={allocation} onChange={setAllocation} choices={[nullChoice,...selected.fundingAllocations.filter(a=>a.provenance==="teacher_confirmed"&&a.netMinor>0).map(a=>choice(a.id,a.id+" · "+formatMoney(a.netMinor,selected.currency)))]}/><Input label={t("minorAmount")} value={refund} onChange={v=>setRefund(Number(v))} type="number" min={1} required/></>}
 <label className="block text-sm">{t("reason")}<ArkTextarea className={field} minLength={8} required value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <ArkButton className={primary} disabled={cmd.busy||loading||action==="transfer"&&!target}>{t("review")}</ArkButton> <ArkButton type="button" onClick={()=>setSelected(null)}>{t("cancel")}</ArkButton></form>}
 {!archived&&<Disclosure inlineRecord className="sp-tool" label={<><LibraryIcon name="plus"/>{t("newPackage")}</>}><p className="text-sm text-muted">{t("packageIntro")}</p><form onSubmit={create} className="space-y-3"><div className="grid sm:grid-cols-2 gap-3">
 <Select label={t("workplace")} required value={workplace} onChange={v=>{setWorkplace(v);setGroup("");}} choices={ids(catalog.workplaces)}/>
 <Select label={t("payer")} value={account} required onChange={setAccount} choices={[nullChoice,...catalog.accounts.map(x=>choice(x.id,x.display_name))]}/>
 <Select label={t("scope")} value={scope} onChange={v=>{setScope(v);setGroup("");if(v!=="group"&&unit==="group_seat")setUnit("lesson_count");}} choices={options(["any","private","group"])}/>
 {scope==="group"&&<Select label={t("group")} value={group} onChange={setGroup} choices={ids(catalog.groups.filter(g=>g.workplace_id===workplace))}/>}
 <Select label={t("unit")} value={unit} onChange={setUnit} choices={options(["lesson_count",...(scope==="group"?["group_seat"]:[]),"duration_block","monetary_minor_unit"])}/>
 <Input label={t("quantity")} value={quantity} onChange={v=>setQuantity(Number(v))} type="number" min={1} required/>
 {["lesson_count","group_seat"].includes(unit)&&<Input label={t("deduction")} value={deduction} onChange={v=>setDeduction(Number(v))} type="number" min={1} required/>}
 {unit==="duration_block"&&<><Input label={t("block")} value={block} onChange={v=>setBlock(Number(v))} type="number" min={1} max={480} required/><Select label={t("rounding")} value={rounding} onChange={setRounding} choices={options(["exact","round_up"])}/></>}
 <Input label={t("requiredDuration")} value={requiredDuration} onChange={setRequiredDuration} type="number" min={15} max={480}/>
 {(unit==="duration_block"||requiredDuration)&&<Select label={t("durationBasis")} value={basis} onChange={setBasis} choices={options(["instructor_actual","participant_actual","contracted_duration"])}/>}
 <Input label={t("price")} value={price} onChange={v=>setPrice(Number(v))} type="number" min={0} required/>
 {price>0&&<Input label={t("purchase")} value={purchase} onChange={setPurchase} type="date" required/>}
 <Input label={t("from")} value={starts} onChange={setStarts} type="date" required/><Input label={t("to")} value={expires} onChange={setExpires} type="date"/></div>
 <Flags value={flags} change={setFlags}>{unit!=="monetary_minor_unit"&&<Input label={t("cancellationDeduction")} value={cancelDeduction} onChange={v=>setCancelDeduction(Number(v))} type="number" min={1}/>}</Flags>
 <ArkButton className={primary} disabled={cmd.busy||loading||!wp||!account}>{t("review")}</ArkButton></form></Disclosure>}
 <Disclosure inlineRecord className="sp-tool" label={<><LibraryIcon name="lesson"/>{t("settlement")}</>}>
  <ParticipantSettlement studentId={studentId} catalog={catalog} packages={page.packages} refresh={refresh}/>
 </Disclosure>
 </section>;
}
