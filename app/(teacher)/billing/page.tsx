import {WorkspaceViews} from "@/components/ui/workspace-views";
import {getTranslations} from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getPolicy } from "@/lib/server/scheduling";
import { toLocalDateString } from "@/lib/schedule";
import {
  defaultInvoicePeriod,
  stripeStatusFromPolicy,
  sumAmountCents,
} from "@/lib/billing";
import { oneToOne } from "@/lib/schedule";
import { Card } from "@/components/ui/card";
import { BillingListActions } from "@/components/teacher/billing/BillingList";
import { InvoiceList } from "@/components/teacher/billing/InvoiceList";
import { NativeFinanceLedgerPanel } from "@/components/teacher/NativeFinanceLedgerPanel";
import { PaymentSettingsButton } from "@/components/teacher/billing/PaymentSettingsButton";

export async function generateMetadata(){const t=await getTranslations("billingPage");return {title:t("title")};}

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ paymentSettings?: string }>;
}) {
  const t=await getTranslations("billingPage");
  const v=await getTranslations("workspaceViews");
  const showPaymentCredentials=(await searchParams).paymentSettings==="1";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const policy = await getPolicy(supabase, user.id);
  const today = toLocalDateString(new Date(), policy.timezone);
  const period = defaultInvoicePeriod(today, policy.invoice_cadence);

  const { data: invoices } = await supabase
    .from("invoices")
    .select(
      "id, period_start, period_end, status, subtotal_cents, currency, created_at, billing_accounts ( display_name ), payments ( amount_cents )"
    )
    .eq("teacher_id", user.id)
    .order("created_at", { ascending: false });

  const rows = (invoices ?? []).map((inv) => {
    const account=oneToOne(inv.billing_accounts as
      {display_name:string}|{display_name:string}[]|null);
    return {
      id: inv.id,
      billingAccountName: account?.display_name??t("family"),
      periodStart: inv.period_start,
      periodEnd: inv.period_end,
      status: inv.status,
      subtotalCents: inv.subtotal_cents,
      paidCents: sumAmountCents(
        ((inv.payments as { amount_cents: number }[] | null) ?? []).map(
          (p) => ({ amountCents: p.amount_cents })
        )
      ),
      currency: inv.currency,
    };
  });

  const clientPolicy = {
    ...policy,
    stripe_secret_key: null,
    stripe_publishable_key: null,
    stripe_webhook_secret: null,
    ai_api_key: null,
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <p className="text-muted text-sm mt-1 max-w-2xl">
            {t("description")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PaymentSettingsButton
            initiallyOpen={showPaymentCredentials}
            policy={clientPolicy}
            teacherId={user.id}
            stripeStatus={stripeStatusFromPolicy(policy)}
          />
          <BillingListActions
            defaultStart={period.start}
            defaultEnd={period.end}
            currency={policy.currency}
          />
        </div>
      </div>

<WorkspaceViews label={t("title")} views={[
{id:"invoices",label:v("invoice"),content:<>
<Card padding="sm">
        {!rows.length ? (
          <p className="text-sm text-muted py-4 text-center">
            {t("empty")}
          </p>
        ) : (
          <InvoiceList invoices={rows} />
        )}
      </Card>
</>},
{id:"ledger",label:v("ledger"),content:<>
<NativeFinanceLedgerPanel/>
</>}
]}/>    </div>
  );
}
