"use client";

import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import { useMemo, useRef, useState } from "react";
import {useTranslations} from "next-intl";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
  const [rating, setRating] = useState(false);
  const [managing, setManaging] = useState(false);
  const [draft, setDraft] = useState<Record<string, number>>({});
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

  const hasRatings = latest.size > 0;
  const hasTrend = trendData.length >= 2;

  function startRating() {
    // Pre-fill with the latest known ratings so the teacher adjusts, not re-enters.
    const initial: Record<string, number> = {};
    for (const d of dimensions) {
      const prev = latest.get(d.id);
      if (prev) initial[d.id] = prev.rating;
    }
    setDraft(initial);
    ratingRequestRef.current=null;
    setError(null);
    setRating(true);
  }

  async function saveRatings() {
    const ratings = Object.entries(draft).map(([dimensionId, value]) => ({
      dimensionId,
      rating: value,
    }));
    if (ratings.length === 0) {
      setRating(false);
      return;
    }
    const signature=JSON.stringify(ratings);
    if(ratingRequestRef.current?.signature!==signature)
      ratingRequestRef.current={signature,id:crypto.randomUUID()};
    const idempotencyKey=ratingRequestRef.current.id;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/students/${studentId}/skills`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ratings, idempotencyKey }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        setError(err?.error??t("saveFailed"));
        setSaving(false);
        return;
      }
      ratingRequestRef.current=null;
      setRating(false);
      router.refresh();
    } catch {
      setError(t("saveFailed"));
    }
    setSaving(false);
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
          {!rating && (
            <Button size="sm" variant="secondary" onClick={startRating}>
              {t("rate")}
            </Button>
          )}
        </div>
      </div>

      {managing && (
        <ManageDimensions dimensions={dimensions} onChanged={() => router.refresh()} />
      )}

      {rating ? (
        <div className="space-y-3">
          {dimensions.map((d) => (
            <div
              key={d.id}
              className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3"
            >
              <span className="text-sm w-32 shrink-0">{d.name}</span>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((v) => (
                  <ArkButton
                    key={v}
                    onClick={() =>
                      setDraft((prev) => {
                        const next = { ...prev };
                        if (next[d.id] === v) delete next[d.id];
                        else next[d.id] = v;
                        return next;
                      })
                    }
                    className={`w-9 h-9 rounded-lg border text-sm font-semibold transition-colors cursor-pointer ${
                      draft[d.id] === v
                        ? "bg-primary text-white border-primary"
                        : "bg-surface border-border hover:bg-surface-dim"
                    }`}
                  >
                    {v}
                  </ArkButton>
                ))}
              </div>
            </div>
          ))}
          <p className="text-xs text-muted">
            {t("ratingHint")}
          </p>
          {error && <p className="text-xs text-error">{error}</p>}
          <div className="flex gap-2">
            <Button size="sm" onClick={saveRatings} disabled={saving}>
              {saving?t("saving"):t("saveRatings")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRating(false)}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      ) : !hasRatings ? (
        <p className="text-sm text-muted text-center py-6">
          {t("empty")}
        </p>
      ) : (
        <SkillsCharts
          radarData={radarData}
          trendData={trendData}
          dimensions={dimensions}
          hasTrend={hasTrend}
        />
      )}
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
