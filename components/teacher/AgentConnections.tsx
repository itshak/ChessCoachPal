"use client";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {ArkButton} from "@/components/ui/ark-controls";
import { useCallback, useEffect, useState } from "react";
import {useLocale,useTranslations} from "next-intl";
type Grant = { id:string;client_id:string;scopes:string;created_at:string };
export function AgentConnections() {
 const confirmAction=useConfirm();
  const t=useTranslations("agentConnections"),locale=useLocale();
  const [rows,setRows]=useState<Grant[]|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState("");
  const reload=useCallback(async()=>{
    try {
      const r=await fetch("/api/agent/connections",{cache:"no-store"});
      if (!r.ok) throw Error(t("loadFailed"));
      const data=await r.json();
      setRows(data.connections ?? []);
      setError("");
    } catch {setError(t("loadFailed"));}
  },[t]);
  useEffect(()=>{void reload();},[reload]);
  async function revoke(id:string) {
    if (!(await confirmAction({message:t("revokeConfirm")}))) return;
    setBusy(id);
    try {
      const r=await fetch("/api/agent/connections",{
        method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({id}),
      });
      if (!r.ok) throw Error(t("revokeFailed"));
      await reload();
    } catch {setError(t("revokeFailedRetry"));}
    finally {setBusy("");}
  }
  return <section className="space-y-4" aria-label={t("title")}>
    <h2>{t("title")}</h2>
    {error && <p role="alert" className="text-error">{error}</p>}
    {rows===null&&!error&&<p role="status" className="text-muted">{t("loading")}</p>}
    {rows?.length===0&&!error&&<div className="coach-quiet-line"><LibraryIcon name="link"/><p>{t("empty")}</p></div>}
    {rows?.map(row=><div className="ccp-connection-record" key={row.id}>
      <div className="min-w-0"><p className="font-medium">{t("client")} <bdi dir="ltr">{row.client_id.slice(0,16)}…</bdi></p>
      <p className="text-sm">{t("permissions")} <bdi dir="ltr">{row.scopes}</bdi></p>
      <p className="text-sm text-muted">{t("connected",{date:new Date(row.created_at).toLocaleDateString(locale)})}</p></div>
      <ArkButton className="ccp-connection-revoke" aria-label={t("revoke")} title={t("revoke")} disabled={busy===row.id} onClick={()=>void revoke(row.id)}><LibraryIcon name="close"/></ArkButton>
    </div>)}
  </section>;
}
