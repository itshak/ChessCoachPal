"use client";

import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import { useEffect, useMemo, useRef, useState } from "react";
import {useTranslations} from "next-intl";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {StrengthDial} from "@/components/ui/strength-dial";
import {SkillRadar} from "@/components/ui/student-visuals";
import { useConfirm } from "@/components/ui/confirm-dialog";

// Recharts is heavy; load it only when a student actually has ratings.
function LoadingCharts(){const t=useTranslations("skills");return <div className="h-64 flex items-center justify-center text-sm text-muted">{t("loadingCharts")}</div>;}
const SkillsCharts = dynamic(() => import("./SkillsCharts"), {
  ssr: false,
  loading: LoadingCharts,
});

export interface Dimension {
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
}

export function SkillsPanel({
  studentId,
  dimensions,
  assessments,
}: {
  studentId: string;
  dimensions: Dimension[];
  assessments: Assessment[];
}) {
  const t=useTranslations("skills");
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
  const radarData = useMemo(
    () =>
      dimensions.map((d) => ({
        skill: d.name,
        rating: latest.get(d.id)?.rating ?? 0,
      })),
    [dimensions, latest]
  );

  // One trend point per assessment date; each dimension is a line.
  const trendData = useMemo(() => {
    const byDate = new Map<string, Record<string, number | string>>();
    for (const a of assessments) {
      const dim = dimensionById.get(a.dimension_id);
      if (!dim) continue;
      const row = byDate.get(a.assessed_on) ?? { date: a.assessed_on };
      row[dim.name] = a.rating;
      byDate.set(a.assessed_on, row);
    }
    return [...byDate.values()].sort((a, b) =>
      String(a.date) < String(b.date) ? -1 : 1
    );
  }, [assessments, dimensionById]);

  const hasTrend = trendData.length >= 2;

  const axes=dimensions.map(d=>{
    const rows=assessments.filter(a=>a.dimension_id===d.id);
    const current=overrides[d.id]??latest.get(d.id)?.rating??null;
    return {id:d.id,label:d.name,value:current,previous:rows.length>1?rows[rows.length-2].rating:null};
  });
  function startRating(){setActiveSkill(dimensions[0]?.id??null);}
  async function saveOne(dimensionId:string,value:number|null){
    if(value===null||saveLock.current)return;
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
    <Card padding="sm">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold">{t("title")}</h3>
        <div className="flex items-center gap-2">
          <ArkButton
            className="text-xs text-muted hover:text-foreground transition-colors cursor-pointer"
            onClick={() => setManaging(!managing)}
          >
            {managing?t("done"):t("edit")}
          </ArkButton>
          {dimensions.length>0 && (
            <Button size="sm" variant="secondary" onClick={startRating}>
              {t("rate")}
            </Button>
          )}
        </div>
      </div>

      {managing && (
        <ManageDimensions dimensions={dimensions} onChanged={() => router.refresh()} />
      )}

      {error&&<p role="alert" className="text-sm text-error">{error}</p>}
      <SkillRadar axes={axes} label={t("title")} previousLabel={t("previousAssessment")} onSelect={setActiveSkill}/>
      <div className="ccp-skill-tiles my-4">{axes.map(a=><article className="ccp-skill-tile" key={a.id}>
        <h3><bdi>{a.label}</bdi></h3>
        <StrengthDial max={5} value={a.value} label={a.label} unsetLabel={t("unassessed")} allowClear={false} disabled={saving} editing={activeSkill===a.id} onEditingChange={v=>setActiveSkill(old=>v?a.id:old===a.id?null:old)} onCommit={v=>void saveOne(a.id,v)}/>
      </article>)}</div>
      {hasTrend&&<SkillsCharts radarData={radarData} trendData={trendData} dimensions={dimensions} hasTrend={hasTrend} showRadar={false}/>}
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
