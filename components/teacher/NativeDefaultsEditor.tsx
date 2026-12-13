"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {useTranslations} from "next-intl";
import {ArkButton,ArkInput,ArkSelect} from "@/components/ui/ark-controls";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
type Scope="workplace"|"group"|"student"|"student_workplace";
type Location={kind:string;delivery_mode:string;label:string|null;address:string|null;remote_platform:string|null;meeting_url:string|null};
type Defaults={id:string;label:string;workplaceId:string|null;studentId:string|null;revision:number;location:Location|null;durationResolution:string;durationMinutes:number|null};
type Page={items:Defaults[];total:number;offset:number;limit:number};
const field="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground";
const clean=(kind="physical_venue",delivery_mode="in_person"):Location=>({kind,delivery_mode,label:null,address:null,remote_platform:null,meeting_url:null});
async function call<T>(op:string,input:object):Promise<T>{
 const response=await fetch("/api/coaching/"+op,{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
 const body=await response.json().catch(()=>null);
 if(!response.ok)throw Object.assign(Error(body?.error??"Request failed"),{code:body?.code});return body as T;
}
export function NativeDefaultsEditor({studentId=null,initialWorkplaceId=null}:{studentId?:string|null;initialWorkplaceId?:string|null}){
 const t=useTranslations("nativeDefaults"),errorText=useLocalizedApiError(),confirm=useConfirm();
 const [scope,setScope]=useState<Scope>(studentId?"student":"workplace"),[page,setPage]=useState<Page>({items:[],total:0,offset:0,limit:30}),[offset,setOffset]=useState(0);
 const [row,setRow]=useState<Defaults|null>(null),[location,setLocation]=useState<Location|null>(null),[resolution,setResolution]=useState("inherit"),[minutes,setMinutes]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const generation=useRef(0),retry=useRef<{key:string;request:string}|null>(null),lock=useRef(false);
 async function load(){
  const gen=++generation.current;setBusy(true);setError("");
  try{
   const p=await call<Page>("defaults.list",{scope,studentId,workplaceId:scope==="group"?initialWorkplaceId:null,offset,limit:30});
   if(gen!==generation.current)return;setPage(p);
   const selected=p.items.find(x=>x.id===row?.id)??null;
   choose(selected);
  }catch(e){if(gen===generation.current)setError(errorText(e,t("failed")));}
  finally{if(gen===generation.current)setBusy(false);}
 }
 function choose(x:Defaults|null){setRow(x);setLocation(x?.location??null);setResolution(x?.durationResolution??"inherit");setMinutes(x?.durationMinutes==null?"":String(x.durationMinutes));}
 useEffect(()=>{void load();return()=>{generation.current++;};},[scope,offset,studentId,initialWorkplaceId]); // eslint-disable-line react-hooks/exhaustive-deps
 function patch(v:Partial<Location>){setLocation(old=>({...old??clean(),...v}));}
 function changeKind(kind:string){
  if(kind==="inherit"){setLocation(null);return;}
  if(kind==="unspecified"){setLocation(clean("unspecified","unspecified"));return;}
  setLocation(clean(kind,kind==="online"?"video":kind==="telephone"?"telephone":"in_person"));
 }
 async function save(e:FormEvent){
  e.preventDefault();if(!row||lock.current)return;lock.current=true;setBusy(true);setError("");setNotice("");
  try{
   const input={scope,scopeId:row.id,expectedRevision:row.revision,location,durationResolution:resolution,durationMinutes:resolution==="specified"?Number(minutes):null};
   if(!await confirm({message:t("confirm",{name:row.label})}))return;
   const key=JSON.stringify(input);if(retry.current?.key!==key)retry.current={key,request:crypto.randomUUID()};
   await call("defaults.save",{...input,idempotencyKey:retry.current.request,confirmed:true});
   retry.current=null;setNotice(t("saved"));await load();
  }catch(e){setError(errorText(e,t("failed")));}finally{lock.current=false;setBusy(false);}
 }
 const kinds=["physical_venue","student_home","coach_home","online","telephone","other","unspecified"] as const;
 const modes=["in_person","video","telephone","hybrid","other","unspecified"] as const;
 const allowed=modes.filter(m=>location?.kind==="online"?["video","other","unspecified"].includes(m):location?.kind==="telephone"?["telephone","other","unspecified"].includes(m):true);
 return <section className="rounded-xl border border-border p-4 space-y-3"><h2 className="font-semibold">{t("title")}</h2><p className="text-sm text-muted">{t("intro")}</p>
 {error&&<p role="alert" className="text-sm text-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <label className="block text-sm">{t("scope")}<ArkSelect className={field} value={scope} disabled={busy} onValueChange={selectedValue=>{setScope(selectedValue as Scope);setOffset(0);choose(null);setPage({items:[],total:0,offset:0,limit:30});}}>
 {(studentId?["student","student_workplace"] as const:["workplace","group","student","student_workplace"] as const).map(k=><option key={k} value={k}>{t(k)}</option>)}</ArkSelect></label>
 <div className="flex items-center gap-3 text-sm"><span>{t("page",{total:page.total,from:page.total?page.offset+1:0,to:Math.min(page.total,page.offset+page.limit)})}</span><ArkButton type="button" disabled={busy||offset===0} onClick={()=>setOffset(Math.max(0,offset-30))}>{t("previous")}</ArkButton><ArkButton type="button" disabled={busy||offset+30>=page.total} onClick={()=>setOffset(offset+30)}>{t("next")}</ArkButton></div>
 <label className="block text-sm">{t("target")}<ArkSelect className={field} value={row?.id??""} disabled={busy} onValueChange={selectedValue=>choose(page.items.find(x=>x.id===selectedValue)??null)}><option value="">—</option>{page.items.map(x=><option key={x.id} value={x.id}>{x.label} · v{x.revision}</option>)}</ArkSelect></label>
 {row&&<form className="space-y-3" onSubmit={save}><div className="grid gap-3 sm:grid-cols-2">
 <label className="block text-sm">{t("location")}<ArkSelect className={field} value={location?.kind??"inherit"} onValueChange={selectedValue=>changeKind(selectedValue)}><option value="inherit">{t("inherit")}</option>{kinds.map(k=><option key={k} value={k}>{t(k)}</option>)}</ArkSelect></label>
 {location&&location.kind!=="unspecified"&&<>
 <label className="block text-sm">{t("delivery")}<ArkSelect className={field} value={location.delivery_mode} onValueChange={selectedValue=>patch({delivery_mode:selectedValue,remote_platform:null,meeting_url:null})}>{allowed.map(k=><option key={k} value={k}>{t(k)}</option>)}</ArkSelect></label>
 <label className="block text-sm">{t("label")}<ArkInput className={field} value={location.label??""} maxLength={160} onChange={e=>patch({label:e.target.value||null})}/></label>
 {!["online","telephone"].includes(location.kind)&&<label className="block text-sm">{t("address")}<ArkInput className={field} value={location.address??""} maxLength={1000} onChange={e=>patch({address:e.target.value||null})}/></label>}
 {["video","hybrid","other"].includes(location.delivery_mode)&&<><label className="block text-sm">{t("platform")}<ArkInput className={field} value={location.remote_platform??""} maxLength={120} onChange={e=>patch({remote_platform:e.target.value||null})}/></label><label className="block text-sm">{t("meeting")}<ArkInput className={field} type="url" pattern="https://.+" value={location.meeting_url??""} maxLength={2048} onChange={e=>patch({meeting_url:e.target.value||null})}/></label></>}
 </>}
 <label className="block text-sm">{t("duration")}<ArkSelect className={field} value={resolution} onValueChange={selectedValue=>setResolution(selectedValue)}><option value="inherit">{t("inherit")}</option><option value="specified">{t("specified")}</option><option value="unspecified">{t("unspecified")}</option></ArkSelect></label>
 {resolution==="specified"&&<label className="block text-sm">{t("minutes")}<ArkInput className={field} type="number" min={15} max={480} step={1} required value={minutes} onChange={e=>setMinutes(e.target.value)}/></label>}</div>
 <ArkButton className="rounded-lg bg-primary px-4 py-2 text-primary-foreground" disabled={busy}>{t("review")}</ArkButton></form>}</section>;
}
