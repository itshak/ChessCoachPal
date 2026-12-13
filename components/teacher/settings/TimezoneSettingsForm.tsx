"use client";

import {ArkListSelect} from "@/components/ui/ark-list-select";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import { useMemo, useState } from "react";
import {useTranslations} from "next-intl";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { timezoneSelectOptions } from "@/lib/timezones";

export function TimezoneSettingsForm({
  timezone,
  embedded = false,
}: {
  timezone: string;
  /** When true, render form only (no Card / section heading). */
  embedded?: boolean;
}) {
  const router = useRouter();
  const t=useTranslations("timezoneForm");
  const toUserError=useLocalizedApiError();
  const [value, setValue] = useState(timezone);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const options = useMemo(()=>timezoneSelectOptions(timezone),[timezone]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/settings/policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timezone: value }),
      });
      if (res.ok) {
        setMessage(t("saved"));
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setMessage(toUserError(data, t("saveFailed")));
      }
    } catch {
      setMessage(t("saveFailed"));
    } finally {
      setBusy(false);
    }
    setTimeout(() => setMessage(null), 2500);
  }

  const form = (
    <form onSubmit={handleSave} className="flex flex-col gap-3">
      <ArkListSelect id="account-timezone" label={t("studioTimezone")} value={value}
        options={options} onValueChange={setValue} disabled={busy}/>
      {embedded && (
        <p className="text-xs text-muted -mt-1">
          {t("hint")}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={busy || value === timezone}>
          {busy?t("saving"):t("save")}
        </Button>
        {message && <span role="status" className="text-xs text-muted">{message}</span>}
      </div>
    </form>
  );

  if (embedded) return form;

  return (
    <Card padding="sm">
      <h2 className="font-semibold mb-1">{t("title")}</h2>
      <p className="text-sm text-muted mb-3">
        {t("studioHint")}
      </p>
      {form}
    </Card>
  );
}
