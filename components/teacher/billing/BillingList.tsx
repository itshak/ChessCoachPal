"use client";
import {useTranslations} from "next-intl";

export function InvoiceStatusBadge({
  status,
  partiallyPaid = false,
}: {
  status: string;
  /** Sent invoice with some, but not all, of its total paid. */
  partiallyPaid?: boolean;
}) {
  const t=useTranslations("billingList");
  const styles: Record<string, string> = {
    draft: "bg-surface-dim text-muted",
    sent: "bg-primary/10 text-primary",
    partial: "bg-warning/25 text-foreground",
    paid: "bg-success/15 text-success",
    void: "bg-surface-dim text-error line-through",
  };
  const partial = partiallyPaid && status === "sent";
  const statusLabel = partial?t("partial"):status==="draft"?t("draft"):status==="sent"?t("sent"):status==="paid"?t("paid"):status==="void"?t("void"):status;
  return (
    <span
      className={`inline-block px-2 py-0.5 rounded text-xs font-semibold capitalize ${
        styles[partial ? "partial" : status] ?? styles.draft
      }`}
    >
      {statusLabel}
    </span>
  );
}
