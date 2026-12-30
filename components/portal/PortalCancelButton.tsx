"use client";

import {ArkButton,ArkTextarea} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import { useState } from "react";
import {useTranslations} from "next-intl";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function PortalCancelButton({
  token,
  lessonId,
  studentId,
  windowHours,
}: {
  token: string;
  lessonId: string;
  studentId: string;
  windowHours: number;
}) {
  const router = useRouter();
  const t=useTranslations("portal");
  const toUserError=useLocalizedApiError();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if(busy)return;
    setBusy(true);
    setError(null);
    let res:Response;
    try{res = await fetch(`/api/portal/${encodeURIComponent(token)}/sessions/${lessonId}/students/${studentId}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note }),
    });}catch(error){setError(toUserError(error,t("couldNotCancel")));setBusy(false);return;}
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(toUserError(data, t("couldNotCancel")));
      return;
    }
    setOpen(false);
    router.refresh();
  }

  if (!open) {
    return (
      <ArkButton
        type="button"
        onClick={() => setOpen(true)}
        className="ccp-portal-cancel text-sm text-error hover:underline cursor-pointer shrink-0"
      >
        {t("cancelLesson")}
      </ArkButton>
    );
  }

  return (
    <Card padding="sm" className="mt-2 w-full basis-full">
      <p className="text-sm font-medium mb-1">{t("cancelTitle")}</p>
      <p className="text-xs text-muted mb-2">
        {t("cancelWarning",{hours:windowHours})}
      </p>
      <ArkTextarea
        value={note}
        aria-label={t("optionalNote")}
        disabled={busy}
        onChange={(e) => setNote(e.target.value)}
        placeholder={t("optionalNote")}
        rows={2}
        className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm mb-2"
      />
      {error && <p role="alert" className="text-sm text-error mb-2">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" disabled={busy} onClick={() => void submit()}>
          {busy ? t("cancelling") : t("confirmCancel")}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
        >
          {t("keepLesson")}
        </Button>
      </div>
    </Card>
  );
}
