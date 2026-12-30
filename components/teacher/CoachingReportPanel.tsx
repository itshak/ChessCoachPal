"use client";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";


import {ArkButton,ArkInput,ArkSelect} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {useLocale,useTranslations} from "next-intl";
import {locales,localeDetails, type AppLocale} from "@/i18n/locales";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { reportCsv, reportText, type ReportSummary, type ReportPresentation } from "@/lib/coaching-report";

type Workplace = { id: string; name: string; locale: string };
type ResponseBody = {
  workplace?: { id: string; name: string }|null; report?: ReportSummary;
  presentation?: ReportPresentation;
  error?: string;
};

function saveReport(filename: string, type: string, data: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CoachingReportPanel({initialWorkplaceId,initialWorkplaces}:{initialWorkplaceId?:string|null;initialWorkplaces:Workplace[]|null}) {
  const t=useTranslations("reports"), nav=useTranslations("nav");
  const toUserError=useLocalizedApiError();
  const uiLocale=useLocale();
  const [reportOutputLocale,setReportOutputLocale]=useState<""|AppLocale>("");
  const [fallback,setFallback] = useState<Workplace[]>([]);
  const workplaces=initialWorkplaces??fallback;
  const [workplaceId, setWorkplaceId] = useState(initialWorkplaceId??"all");
  const [from, setFrom] = useState(()=>new Date().toISOString().slice(0,7)+"-01");
  const [to, setTo] = useState(()=>new Date().toISOString().slice(0,10));
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [presentation,setPresentation]=useState<ReportPresentation|null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestGeneration=useRef(0);
  useEffect(() => {
    if(initialWorkplaces)return;
    let cancelled = false;
    fetch("/api/agent/v1", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "workplaces.list" }), cache: "no-store",
    }).then(response => response.json()).then(body => {
      if (cancelled) return;
      if (!body.ok) throw new Error(t("loadFailed"));
      const options = body.data as Workplace[];
      setFallback(options);

    }).catch(() => { if (!cancelled) setError(t("loadFailed")); });
    return () => { cancelled = true; };
  }, [t,initialWorkplaces]);
  useEffect(()=>{setWorkplaceId(initialWorkplaceId??"all");},[initialWorkplaceId]);
  useEffect(()=>{requestGeneration.current++;setReport(null);setPresentation(null);},[workplaceId,from,to,reportOutputLocale]);
  async function generate(event: FormEvent) {
    event.preventDefault();
    if(busy)return;
    const generation=++requestGeneration.current;
    setBusy(true); setError(""); setReport(null);setPresentation(null);
    try {
      const query = new URLSearchParams({ workplaceId, from, to });
      if(reportOutputLocale)query.set("outputLocale",reportOutputLocale);
      const response = await fetch("/api/coaching/report?" + query, { cache: "no-store" });
      const body = await response.json() as ResponseBody;
      if (!response.ok || !body.report) throw new Error(toUserError(body, t("reportFailed")));
      if(generation===requestGeneration.current){setReport(body.report);setPresentation(body.presentation??null);}
    } catch (reason) {
      if(generation===requestGeneration.current)setError(toUserError(reason, t("reportFailed")));
    } finally { setBusy(false); }
  }
  return (
    <section aria-label={t("title")} dir={uiLocale==="he"?"rtl":"ltr"}
      className="min-w-0 space-y-5">
      <p className="text-sm text-muted-foreground">
        {t("description")}
      </p>
      <form onSubmit={generate} className="ccp-form-grid">
        <label className="ccp-form-full flex w-full min-w-0 flex-col gap-1">{t("workplace")}
          <ArkSelect data-testid="report-workplace-select" disabled={busy} value={workplaceId} onChange={event => { setWorkplaceId(event.target.value); setReport(null); }}
            required className="w-full min-w-0 max-w-full rounded border border-border bg-surface p-2">
            <option value="all">{nav("allWorkplaces")}</option>
            {workplaces.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
          </ArkSelect>
        </label>
        <label className="flex w-full min-w-0 flex-col gap-1 sm:w-auto sm:max-w-full">{t("from")}
          <ArkInput type="date" required disabled={busy} value={from} onChange={event => setFrom(event.target.value)}
            className="w-full min-w-0 max-w-full rounded border border-border bg-surface p-2" />
        </label>
        <label className="flex w-full min-w-0 flex-col gap-1 sm:w-auto sm:max-w-full">{t("to")}
          <ArkInput type="date" required disabled={busy} value={to} onChange={event => setTo(event.target.value)}
            className="w-full min-w-0 max-w-full rounded border border-border bg-surface p-2" />
        </label>
        <label className="ccp-form-full flex w-full min-w-0 flex-col gap-1">{t("outputLocale")}
          <ArkSelect disabled={busy} value={reportOutputLocale} onChange={event=>{
              setReportOutputLocale(event.target.value as ""|AppLocale);
              setReport(null);setPresentation(null);
            }}
            className="w-full min-w-0 max-w-full rounded border border-border bg-surface p-2">
            <option value="">{t("workplaceDefault")}</option>
            {locales.map(locale=><option key={locale} value={locale}>{localeDetails[locale].name}</option>)}
          </ArkSelect>
        </label>
        <ArkButton type="submit" disabled={busy || !workplaceId}
          className="ccp-form-full ccp-primary-action disabled:opacity-50">
          <LibraryIcon name="report"/>{busy ? t("generating") : t("generate")}
        </ArkButton>
      </form>
      {error && <p role="alert" className="text-error">{error}</p>}
      {report && presentation && <div
        aria-live="polite" dir={presentation.direction} className="space-y-3">
        <p className="ccp-report-metrics">
          {presentation.metrics.map(item=><span key={item.key}>
            {item.label}: <strong>{item.value}</strong>
          </span>)}
        </p>
        <p className="ccp-report-metrics">
          {presentation.attendance.map(item=><span key={item.status}>
            {item.label}: <strong>{item.value}</strong>
          </span>)}
        </p>
        <p className="text-sm">{presentation.periodLabel}: {presentation.period} ·{" "}
          {presentation.timezoneLabel}: <bdi dir="ltr">{presentation.timezone}</bdi>
        </p>
        <div className="flex flex-wrap gap-3">
          <ArkButton type="button" className="rounded border border-border px-3 py-2"
            onClick={()=>saveReport("chesscoachpal-report.csv","text/csv;charset=utf-8",
              reportCsv(report,presentation.outputLocale))}>
            {t("exportCsv")}
          </ArkButton>
          <ArkButton type="button" className="rounded border border-border px-3 py-2"
            onClick={()=>saveReport("chesscoachpal-report.txt","text/plain;charset=utf-8",
              reportText(report,presentation.outputLocale))}>
            {t("exportText")}
          </ArkButton>
        </div>
      </div>}
    </section>
  );
}
