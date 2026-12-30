"use client";

import {RecordLink} from "@/components/ui/record-link";
import {bulkInvoiceResultSchema} from "@/lib/billing-bulk-contract";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import { useMemo, useState } from "react";
import {useLocale,useTranslations} from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {calendarDateRangeLabel} from "@/lib/calendar-display";
import { formatMoney } from "@/lib/billing";
import { InvoiceStatusBadge } from "@/components/teacher/billing/BillingList";

export interface InvoiceListRow {
  id: string;
  billingAccountName: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  subtotalCents: number;
  /** Sum of recorded payments. */
  paidCents: number;
  pendingMinor?:number;
  settled?:boolean;
  currency: string;
}

/**
 * Billing list with multi-select for the monthly send workflow.
 * Bulk delivery is for reviewed drafts only. Void is reviewed per document.
 */
export function InvoiceList({ invoices }: { invoices: InvoiceListRow[] }) {
  const t=useTranslations("invoiceList"),locale=useLocale();
  const money=(minor:number,currency:string)=>formatMoney(minor,currency,locale);
  const toUserError=useLocalizedApiError();
  const router = useRouter();
  const confirm = useConfirm();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const selectedRows = useMemo(
    () => invoices.filter((inv) => selected.has(inv.id)),
    [invoices, selected]
  );

  const allSelected =
    invoices.length > 0 && selected.size === invoices.length;

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(invoices.map((i) => i.id)));
  }

  async function runBulk() {
    const actionable=selectedRows.filter(row=>row.status==="draft");
    if(actionable.length===0)return;
    const ids=actionable.map(row=>row.id),n=ids.length,skipped=selected.size-n;
    setBusy(true);
    setMessage(null);
    try{
      const response=await fetch("/api/billing/invoices/bulk",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"preview",ids,includeRecipients:true,confirmed:true}),
      });
      const body=await response.json();
      if(!response.ok||!body.ok){setMessage(toUserError(body,t("notSendable")));return;}
      const previewDigest=body.previewDigest;
      const recipients=body.results.map((item:{
        id:string;preview:{recipients:string[];subtotalCents:number;currency:string};
      })=>{
        const invoice=actionable.find(row=>row.id===item.id);
        return (invoice?.billingAccountName??item.id)+": "+
          (item.preview.recipients.length?item.preview.recipients.join(", "):t("noEmail"))+
          " · "+money(item.preview.subtotalCents,item.preview.currency);
      }).join("\n");
      if(!await confirm({title:t("sendTitle"),message:t("sendWarning",{
        count:n,recipients,skipped:skipped>0?t("skippedNonDraft",{count:skipped}):"",
      }),confirmLabel:t("send"),variant:"primary"}))return;
      const result=await fetch("/api/billing/invoices/bulk",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"send",ids,confirmed:true,confirmedEmail:true,previewDigest}),
      });
      const data=await result.json().catch(()=>({}));
      if(!result.ok){setMessage(toUserError(data,t("actionFailed",{action:t("send")})));return;}
      const parsed=bulkInvoiceResultSchema.safeParse(data);
      if(!parsed.success||parsed.data.results.length!==ids.length||
       parsed.data.results.some(row=>!ids.includes(row.id))){
        setMessage(t("actionFailed",{action:t("send")}));
        router.refresh();
        return;
      }
      const receipt=parsed.data,failed=receipt.failed.length;
      setMessage(failed===0?t("allSucceeded",{action:t("send"),count:receipt.succeeded}):
        t("partialSuccess",{action:t("send"),count:receipt.succeeded,failed}));
      // A partial delivery must preserve the failed documents for a fresh
      // review, not tempt the coach to resend successful invoices.
      setSelected(new Set(receipt.failed.map(row=>row.id)));
      router.refresh();
    }catch(error){setMessage(toUserError(error,t("actionFailed",{action:t("send")})));}
    finally{setBusy(false);}
  }

  const draftSelected = selectedRows.filter((r) => r.status === "draft").length;
  return (
    <div>
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-3 pb-3 border-b border-border">
          <span className="text-sm text-muted me-1">
            {t("selected",{count:selected.size})}
          </span>
          <Button
            size="sm"
            onClick={() => void runBulk()}
            disabled={busy || draftSelected === 0}
            title={t("sendOnlyDrafts")}
          >
            {t("sendDrafts",{count:draftSelected})}
          </Button>
          <ArkButton
            type="button"
            onClick={() => setSelected(new Set())}
            className="text-xs text-muted hover:text-foreground cursor-pointer ms-auto"
          >
            {t("clear")}
          </ArkButton>
        </div>
      )}

      {message && <p role="status" className="text-sm text-muted mb-3">{message}</p>}

      <div className="flex items-center gap-3 py-2 px-1 border-b border-border text-xs text-muted">
        <ArkInput
          type="checkbox"
          checked={allSelected}
          onChange={toggleAll}
          aria-label={t("selectAll")}
          className="cursor-pointer"
        />
        <span>{t("selectAll")}</span>
      </div>

      {invoices.map((inv,index) => {
        const checked = selected.has(inv.id);
        return (
          <div
            key={inv.id}
            className="flex items-center gap-3 py-3 px-1 border-b border-border last:border-0 hover:bg-surface-dim/50 transition-colors rounded"
          >
            <ArkInput
              type="checkbox"
              checked={checked}
              onChange={() => toggle(inv.id)}
              aria-label={t("selectFamily",{name:inv.billingAccountName})}
              className="cursor-pointer shrink-0"
              onClick={(e) => e.stopPropagation()}
            />
            <RecordLink rank={index+1}
              href={`/billing/${inv.id}`}
              className="ccp-invoice-row flex-1 min-w-0"
            >
              <div className="min-w-0">
                <div className="font-medium [overflow-wrap:anywhere]"><bdi dir="auto">{inv.billingAccountName}</bdi></div>
                <div className="text-xs text-muted">
                  {calendarDateRangeLabel(locale,inv.periodStart,inv.periodEnd).full}
                </div>
              </div>
              <div className="ccp-invoice-amount">
                <InvoiceStatusBadge
                  status={inv.status}
                  partiallyPaid={inv.paidCents > 0&&!inv.settled}
                />
                <span className="text-sm font-semibold tabular-nums text-end">
                  {money(inv.subtotalCents, inv.currency)}
                  {!!inv.pendingMinor&&<span className="block text-xs font-normal text-muted">{t("unpostedPreview",{amount:money(inv.pendingMinor,inv.currency)})}</span>}
                  {inv.settled&&<span className="block text-xs font-normal">{t("settled")}</span>}
                  {inv.status === "sent" &&
                    inv.paidCents > 0 &&
                    inv.paidCents < inv.subtotalCents && (
                      <span className="block text-xs font-normal text-muted">
                        {money(
                          inv.subtotalCents - inv.paidCents,
                          inv.currency
                        )}{" "}
                        {t("due")}
                      </span>
                    )}
                </span>
              </div>
            </RecordLink>
          </div>
        );
      })}
    </div>
  );
}
