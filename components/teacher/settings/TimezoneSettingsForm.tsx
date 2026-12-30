"use client";

import {InlineCommitActions} from "@/components/ui/inline-commit-actions";
import {useInlineCommitFocus} from "@/components/ui/use-inline-commit-focus";
import {ArkListSelect} from "@/components/ui/ark-list-select";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import { useMemo, useRef, useState, useTransition } from "react";
import {useTranslations} from "next-intl";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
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
  const t=useTranslations("timezoneForm"),common=useTranslations("account");
  const toUserError=useLocalizedApiError();
  const [value, setValue] = useState(timezone);
  const trigger=useRef<HTMLButtonElement>(null);
  const [saving, setBusy] = useState(false);
  const [refreshing,refreshPolicy]=useTransition();
  const busy=saving||refreshing;
  const restoreFocus=useInlineCommitFocus(trigger,busy);
  const [message, setMessage] = useState<string | null>(null);
  const options = useMemo(()=>timezoneSelectOptions(timezone),[timezone]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if(busy||value===timezone)return;
    restoreFocus();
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
        refreshPolicy(()=>router.refresh());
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
      <div className="ccp-inline-commit-field"><ArkListSelect id="account-timezone" triggerRef={trigger} label={t("studioTimezone")} value={value}
        options={options} onValueChange={setValue} disabled={busy}/><InlineCommitActions saveLabel={t("save")} cancelLabel={common("cancel")} dirty={value!==timezone} busy={busy} onCancel={()=>{setValue(timezone);setMessage(null);trigger.current?.focus();}}/></div>
      {embedded && (
        <p className="text-xs text-muted -mt-1">
          {t("hint")}
        </p>
      )}
      {message && <span role="status" className="text-xs text-muted">{message}</span>}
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
