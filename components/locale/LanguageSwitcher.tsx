"use client";

import {ArkSelect} from "@/components/ui/ark-controls";
import {useEffect,useState} from "react";
import {useLocale, useTranslations} from "next-intl";
import {isAppLocale,locales, localeDetails, type AppLocale} from "@/i18n/locales";

// Inter-tab UI synchronization only; no personal records or login state
// travel over this channel. The server remains the source of truth.
const CHANNEL="ccp-locale-updated";
function notifyOtherTabs(locale:AppLocale){
  // BroadcastChannel is best-effort: another tab may not yet have hydrated
  // its listener, and closing a transient channel immediately after sending
  // is not a reliable delivery guarantee across Chromium/mobile browsers.
  // Always emit a storage event AS WELL, with a new version on every change.
  try{
    localStorage.setItem(CHANNEL,`${locale}:${Date.now()}:${crypto.randomUUID()}`);
  }catch{/* Storage may be disabled; keep BroadcastChannel fallback. */}
  try{
    if(typeof BroadcastChannel!=="undefined"){
      const channel=new BroadcastChannel(CHANNEL);
      channel.postMessage(locale);
      channel.close();
    }
  }catch{/* Current tab still reloads when storage/BroadcastChannel fail. */}
}

export function LanguageSwitcher({authenticated = false, compact = false}: {
  authenticated?: boolean; compact?: boolean;
}) {
  const current = useLocale();
  const t = useTranslations("language");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(()=>{
    let channel:BroadcastChannel|null=null;
    let reloadRequested=false;
    let alive=true;
    const sync=(next:unknown)=>{
      if(alive&&!reloadRequested&&isAppLocale(next)&&next!==current){
        reloadRequested=true;
        window.location.reload();
      }
    };
    const onStorage=(event:StorageEvent)=>{
      if(event.key===CHANNEL)sync(event.newValue?.split(":")[0]);
    };
    const verifyServerLocale=async()=>{
      // If the other tab mounted AFTER the event was sent, its BroadcastChannel
      // and storage listener missed the change. Check the trusted DB-backed
      // teacher setting once after hydration and when the tab is reactivated.
      // No teacher data is put into localStorage or cross-tab messages.
      if(!authenticated)return;
      try{
        const response=await fetch("/api/teacher/context",{cache:"no-store"});
        if(!response.ok)return;
        const data=await response.json();
        sync(data.preferredLocale);
      }catch{/* Offline: do not loop reloads or block the language selector. */}
    };
    const onFocus=()=>void verifyServerLocale();
    const onVisible=()=>{
      if(document.visibilityState==="visible")void verifyServerLocale();
    };
    window.addEventListener("storage",onStorage);
    window.addEventListener("focus",onFocus);
    document.addEventListener("visibilitychange",onVisible);
    try{
      if(typeof BroadcastChannel!=="undefined"){
        channel=new BroadcastChannel(CHANNEL);
        channel.onmessage=event=>sync(event.data);
      }
    }catch{/* Storage listener and trusted context check remain active. */}
    void verifyServerLocale();
    return ()=>{
      alive=false;
      channel?.close();
      window.removeEventListener("storage",onStorage);
      window.removeEventListener("focus",onFocus);
      document.removeEventListener("visibilitychange",onVisible);
    };
  },[current,authenticated]);

  async function select(locale: AppLocale) {
    if (locale === current || pending) return;
    setPending(true); setError("");
    try {
      const response = await fetch(authenticated ? "/api/auth/update-profile" : "/api/preferences/locale", {
        method: authenticated ? "PUT" : "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(authenticated ? {preferredLocale: locale} : {locale}),
        cache: "no-store"
      });
      if (!response.ok) throw new Error(t("failed"));
      // Reload updates root HTML lang/dir without stale direction during
      // hydration; notify other open tabs that they must get the new SSR locale.
      notifyOtherTabs(locale);
      window.location.reload();
    } catch {
      setError(t("failed")); setPending(false);
    }
  }
  return (
    <div className={compact ? "flex items-center gap-2" : "space-y-1"}>
      <label className={compact ? "text-xs text-muted" : "block text-sm font-medium"} htmlFor={compact ? "compact-language" : "account-language"}>
        {t("label")}
      </label>
      <span className="relative inline-grid min-w-0 max-w-full">
        <ArkSelect
          id={compact ? "compact-language" : "account-language"}
          aria-label={t("label")} value={current}
          onChange={event => void select(event.target.value as AppLocale)}
          disabled={pending}
          className="min-h-[44px] w-full min-w-0 appearance-none rounded-lg border border-border bg-surface text-foreground ps-2 pe-8 py-1.5 text-sm"
        >
          {locales.map(locale => <option key={locale} value={locale} lang={locale}>{localeDetails[locale].name}</option>)}
        </ArkSelect>
        <svg aria-hidden="true" className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2" width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </span>
      {error && <p role="alert" className="text-xs text-error">{error}</p>}
    </div>
  );
}
