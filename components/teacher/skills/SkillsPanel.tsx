"use client";

import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import { useEffect, useMemo, useRef, useState } from "react";
import {useTranslations,useLocale} from "next-intl";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {StrengthDial} from "@/components/ui/strength-dial";
import {SkillRadar,SkillHistory} from "@/components/ui/student-visuals";
import { useConfirm } from "@/components/ui/confirm-dialog";

export interface Dimension {
  systemKey?: import("@/lib/server/skills").SkillDimension["systemKey"];
  id: string;
  name: string;
  sort_order: number;
}

export interface Assessment {
  id: string;
  dimension_id: string;
  rating: number;
  assessed_on: string; // YYYY-MM-DD
  created_at: string;
  original_rating?:number|null;
  recorded_scale?:5|10;
}

// The server-rendered profile is safe to prefetch. Initialize a new
// teacher's defaults only when the Skills view is actually mounted.
export function SkillsPanel(props:Parameters<typeof SkillEditor>[0]){
 const [defaults,setDefaults]=useState<Dimension[]|null>(null);
 const [failed,setFailed]=useState(false);
 const [retry,setRetry]=useState(0);
 const common=useTranslations("common"),t=useTranslations("skills");
 const empty=props.dimensions.length===0;
 useEffect(()=>{
  if(!empty)return;
  const controller=new AbortController();
  void fetch("/api/skills/dimensions",{cache:"no-store",signal:controller.signal}).then(async response=>{
   if(!response.ok)throw Error();
   const data=await response.json();
   if(!Array.isArray(data))throw Error();
   if(!controller.signal.aborted)setDefaults(data);
  }).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return ()=>controller.abort();
 },[empty,retry]);
 if(empty&&failed)return <div role="alert">{t("historyUnavailable")} <ArkButton type="button" className="ccp-quiet-action" onClick={()=>{setFailed(false);setRetry(n=>n+1);}}>{common("retry")}</ArkButton></div>;
 if(empty&&!defaults)return <div className="sd-stream" role="status"><span className="sd-pending"/><span className="sr-only">{common("loading")}</span></div>;
 const rows=empty?defaults??[]:props.dimensions;
 return <SkillEditor {...props} dimensions={rows.map(d=>d.systemKey?{...d,name:t(`system.${d.systemKey}` as const)}:d)}/>;
}

function SkillEditor({
  studentId,
  dimensions,
  assessments,max=5,unavailable=false,
}: {
  studentId: string;
  dimensions: Dimension[];
  assessments: Assessment[];
  max?:5|10;
  unavailable?:boolean;
}) {
  const t=useTranslations("skills"),period=useTranslations("ratingHistory"),locale=useLocale();
  const router = useRouter();
  const [activeSkill,setActiveSkill]=useState<string|null>(null);
  const [overrides,setOverrides]=useState<Record<string,number>>({});
  const saveLock=useRef(false);
  const [managing, setManaging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ratingRequestRef = useRef<{signature:string;id:string}|null>(null);

  const dimensionById = useMemo(
    () => new Map(dimensions.map((d) => [d.id, d])),
    [dimensions]
  );

  // Latest rating per dimension (assessments arrive sorted by assessed_on,
  // created_at ascending — last write wins).
  const latest = useMemo(() => {
    const map = new Map<string, Assessment>();
    for (const a of assessments) {
      if (dimensionById.has(a.dimension_id)) map.set(a.dimension_id, a);
    }
    return map;
  }, [assessments, dimensionById]);

  useEffect(()=>{setOverrides({});},[assessments]);
  const bySkill=useMemo(()=>{
    const grouped=new Map<string,Assessment[]>();
    for(const row of assessments){
      const history=grouped.get(row.dimension_id);
      if(history)history.push(row);
      else grouped.set(row.dimension_id,[row]);
    }
    return grouped;
  },[assessments]);
  const series=dimensions.map(d=>({id:d.id,label:d.name,points:(bySkill.get(d.id)??[]).map(a=>({date:a.assessed_on,value:a.rating,originalRating:a.original_rating}))}));
  const axes=dimensions.map(d=>{
    const rows=(bySkill.get(d.id)??[]);
    const current=overrides[d.id]??latest.get(d.id)?.rating??null;
    return {id:d.id,label:d.name,value:current,previous:rows.length>1?rows[rows.length-2].rating:null,original:overrides[d.id]===undefined?latest.get(d.id)?.original_rating:null};
  });
  const tiles=useRef<HTMLDivElement>(null);
  function startRating(){
    const first=axes.findIndex(axis=>axis.value===null);
    const index=Math.max(0,first);
    setActiveSkill(axes[index]?.id??null);
    tiles.current?.querySelectorAll<HTMLElement>('[role="slider"]')[index]?.focus();
  }
  async function saveOne(dimensionId:string,value:number|null){
    if(value===null||saveLock.current||unavailable)return;
    saveLock.current=true;setSaving(true);setError(null);setActiveSkill(null);
    const ratings=[{dimensionId,rating:value}];
    const signature=JSON.stringify(ratings);
    if(ratingRequestRef.current?.signature!==signature)ratingRequestRef.current={signature,id:crypto.randomUUID()};
    try{
      const response=await fetch("/api/students/"+studentId+"/skills",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ratings,idempotencyKey:ratingRequestRef.current.id})});
      if(!response.ok)throw new Error(t("saveFailed"));
      setOverrides(prev=>({...prev,[dimensionId]:value}));ratingRequestRef.current=null;router.refresh();
    }catch{setError(t("saveFailed"));}
    finally{saveLock.current=false;setSaving(false);}
  }

  return (
    <Card padding="sm" className="ccp-skill-panel">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold">{t("title")}</h3>
        <div className="flex items-center gap-2">
          <ArkButton
            className="grid min-h-11 min-w-11 place-items-center text-muted hover:text-foreground cursor-pointer"
            title={managing?t("done"):t("edit")} aria-expanded={managing} onClick={() => setManaging(!managing)}
          >
            <span className="sr-only">{managing?t("done"):t("edit")}</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="2" fill="none">{managing?<path d="M4 12l5 5L20 6"/>:<path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4"/>}</svg>
          </ArkButton>
          {dimensions.length>0&&!unavailable && (
            <Button size="sm" className="min-h-11" variant="secondary" onClick={startRating}>
              {t("rate")}
            </Button>
          )}
        </div>
      </div>

      {managing && (
        <ManageDimensions dimensions={dimensions} onChanged={() => router.refresh()} />
      )}

      {unavailable&&<p role="alert" className="text-sm text-error">{t("historyUnavailable")}</p>}
      {max===10&&assessments.some(a=>a.recorded_scale===5)&&<p className="text-sm text-muted">{t("convertedHistoryHint")}</p>}
      {error&&<p role="alert" className="text-sm text-error">{error}</p>}
      <div className="ccp-skills-overview">{axes.some(a=>a.value!==null)&&<SkillRadar max={max} axes={axes} label={t("title")} previousLabel={t("previousAssessment")}/>}
      <div ref={tiles} className="ccp-skill-tiles my-4">{axes.map((a,i)=><article className="ccp-skill-tile" key={a.id}>
        <h3><bdi>{axes.length>8?String(i+1)+". ":""}{a.label}</bdi></h3>
        <StrengthDial max={max} value={a.value} label={a.label} unsetLabel={t("unassessed")} allowClear={false} disabled={saving||unavailable} editing={activeSkill===a.id} onEditingChange={v=>setActiveSkill(old=>v?a.id:old===a.id?null:old)} onCommit={v=>void saveOne(a.id,v)}/>
        {a.original!=null&&<small className="text-muted">{t("originalGrade",{rating:a.original})}</small>}
        {a.previous!=null&&a.value!=null&&<small className="ccp-skill-change" data-direction={Math.sign(a.value-a.previous)} aria-label={t("previousAssessment")+": "+a.previous+" → "+a.value} title={t("previousAssessment")+": "+a.previous+" → "+a.value}>{a.value>a.previous?"+":""}{a.value-a.previous}</small>}
      </article>)}</div></div>
      {series.some(item=>item.points.length>0)&&<SkillHistory max={max} originalLabel={rating=>t("originalGrade",{rating})} series={series} locale={locale} labels={{skill:t("title"),history:t("overTime"),empty:t("emptyPeriod"),period:period("period"),week:period("week"),month:period("month"),year:period("year"),all:period("allTime")}}/>}
    </Card>
  );
}

function ManageDimensions({
  dimensions,
  onChanged,
}: {
  dimensions: Dimension[];
  onChanged: () => void;
}) {
  const t=useTranslations("skills");
  const confirmDialog = useConfirm();
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function addDimension() {
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/skills/dimensions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      setError(err?.error??t("addFailed"));
    } else {
      setNewName("");
      onChanged();
    }
    setBusy(false);
  }

  async function removeDimension(d: Dimension) {
    setBusy(true);
    setError(null);
    try {
      const url="/api/skills/dimensions/"+d.id;
      const preview=await fetch(url);
      if(!preview.ok) {
        setError(t("inspectFailed"));
        return;
      }
      const impact=await preview.json() as {assessmentCount:number;canDelete:boolean};
      if(!impact.canDelete) {
        setError(t("hasHistory",{name:d.name,count:impact.assessmentCount}));
        return;
      }
      const ok=await confirmDialog({
        title:t("deleteTitle"),
        message:t("deleteWarning",{name:d.name}),
        confirmLabel:t("delete"),
        variant:"danger",
      });
      if(!ok) return;
      const res=await fetch(url,{
        method:"DELETE",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({confirmed:true,expectedAssessmentCount:0}),
      });
      if(!res.ok) {
        const err=await res.json().catch(()=>null);
        setError(err?.error??t("deleteFailed"));
      } else {
        onChanged();
      }
    } catch {
      setError(t("inspectOrDeleteFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4 p-3 rounded-lg bg-surface-dim/60 border border-border">
      <p className="text-xs text-muted mb-2">
        {t("shared")}
      </p>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {dimensions.map((d) => (
          <span
            key={d.id}
            className="inline-flex items-center gap-1 text-xs bg-surface border border-border rounded-full px-2.5 py-1"
          >
            {d.name}
            <ArkButton
              onClick={() => removeDimension(d)}
              disabled={busy}
              className="text-muted hover:text-error transition-colors cursor-pointer"
              aria-label={t("deleteNamed",{name:d.name})}
            >
              ×
            </ArkButton>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <ArkInput
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addDimension()}
          placeholder={t("newSkillPlaceholder")}
          className="flex-1 px-3 py-1.5 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/40 text-sm"
        />
        <Button size="sm" variant="secondary" onClick={addDimension} disabled={busy}>
          {t("add")}
        </Button>
      </div>
      {error && <p className="text-xs text-error mt-1">{error}</p>}
    </div>
  );
}
