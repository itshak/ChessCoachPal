"use client";

import {Disclosure} from "@/components/ui/disclosure";
import {backupImportReviewSchema,type BackupImportReview} from "@/lib/data-transfer";
import {ArkInput} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import { useRef, useState } from "react";
import {useTranslations} from "next-intl";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function DataTransferSettings() {
  const t=useTranslations("dataTransfer");
  const toUserError=useLocalizedApiError();
  const fileRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [review,setReview]=useState<(BackupImportReview&{filename:string})|null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleExport(format: "json" | "csv") {
    setExporting(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/settings/export"+(format==="csv"?"?format=csv":""));
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(toUserError(data, t("exportFailed")));
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match?.[1] ?? (format==="csv"?"chesscoachpal-all-data.zip":"chesscoachpal-export.json");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setMessage(t("exported"));
    } catch (e) {
      setError(toUserError(e, t("exportFailed")));
    } finally {
      setExporting(false);
    }
  }

  async function handleImportFile(file: File) {
    setImporting(true);
    setReview(null);
    setMessage(null);
    setError(null);
    try {
      const raw = JSON.parse(await file.text()) as unknown;
      const headers = { "Content-Type": "application/json" };
      const previewResponse = await fetch("/api/settings/import", {
        method: "PUT",
        headers,
        body: JSON.stringify({ payload: raw }),
      });
      const preview = await previewResponse.json().catch(() => ({}));
      if (!previewResponse.ok) {
        throw new Error(toUserError(preview,t("previewFailed")));
      }
      const checked=backupImportReviewSchema.safeParse(preview);
      if(!checked.success)throw new Error(t("previewFailed"));
      setReview({...checked.data,filename:file.name});
    } catch (e) {
      setError(toUserError(e, t("importFailed")));
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <Card>
      <h2 className="font-semibold text-lg mb-1">{t("title")}</h2>
      <p className="text-sm text-muted mb-4">
{t("description")}
      </p>

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={exporting || importing}
          onClick={()=>void handleExport("json")}
        >
{exporting?t("exporting"):t("exportJson")}
        </Button>
        <Button size="sm" variant="secondary" disabled={exporting||importing}
          onClick={()=>void handleExport("csv")}>
          {exporting?t("exporting"):t("exportCsv")}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={exporting || importing}
          onClick={() => fileRef.current?.click()}
        >
          {importing?t("importing"):t("import")}
        </Button>
        <ArkInput
          ref={fileRef}
          aria-label={t("import")}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            void handleImportFile(file);
          }}
        />
      </div>

      {message && <p role="status" className="text-sm text-success mt-3">{message}</p>}
      {review&&<section aria-label={t("reviewTitle")} className="mt-4 space-y-3 rounded-lg border border-border p-3">
        <h3 className="font-semibold">{t("reviewTitle")}</h3>
        <p role="status" className="text-sm">{t("reviewSummary",{filename:review.filename,total:Object.values(review.counts).reduce((sum,n)=>sum+n,0),bytes:review.bytes})}</p>
        <p className="text-sm">{t("operatorRequired")}</p>
        <p className="text-sm text-muted">{t("reviewLimit")}</p>
        <div className="min-w-0">
          <p className="text-sm font-medium">{t("reviewDigest")}</p>
          <code data-backup-review-digest className="block break-all select-all text-xs" dir="ltr">{review.sha256}</code>
        </div>
        <Disclosure defaultOpen triggerClassName="text-sm font-medium" label={t("reviewCounts")}>
          <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm">
            {Object.entries(review.counts).sort(([a],[b])=>a.localeCompare(b)).map(([table,count])=>
              <div key={table} className="contents">
                <dt className="break-all text-muted" dir="ltr">{table}</dt><dd data-backup-count={table} className="tabular-nums text-end">{count}</dd>
              </div>)}
          </dl>
        </Disclosure>
        <Button size="sm" variant="secondary" onClick={()=>setReview(null)}>{t("dismissReview")}</Button>
      </section>}
      {error && <p role="alert" className="text-sm text-error mt-3">{error}</p>}
    </Card>
  );
}
