"use client";

import {RecordDialog} from "@/components/ui/record-dialog";
import { useState } from "react";
import {useTranslations} from "next-intl";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PaymentsSettingsForm } from "@/components/teacher/settings/PaymentsSettingsForm";
import type { TeacherPolicy } from "@/lib/schedule";
import type { StripeKeyStatus } from "@/lib/billing";

export function PaymentSettingsButton({
  policy,
  teacherId,
  stripeStatus,
  initiallyOpen=false,
}: {
  policy: TeacherPolicy;
  teacherId: string;
  stripeStatus: StripeKeyStatus;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const t=useTranslations("paymentModal");

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        type="button"
        onClick={() => setOpen(true)}
      >
        {t("title")}
      </Button>
      <RecordDialog open={open} title={t("title")} description={t("description")}
        onClose={()=>setOpen(false)} wide>
        <Link href="/help#billing-payments" className="text-primary hover:underline text-sm"
          onClick={()=>setOpen(false)}>{t("help")}</Link>
            <PaymentsSettingsForm
              policy={policy}
              teacherId={teacherId}
              stripeStatus={stripeStatus}
              embedded
              onSaved={() => setOpen(false)}
            />
      </RecordDialog>
    </>
  );
}
