import {CompactEmptyState} from "@/components/ui/compact-empty-state";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {Disclosure} from "@/components/ui/disclosure";
import {teacherRenderAuth} from "@/lib/server/teacher-render-context";
import {WorkspaceViews} from "@/components/ui/workspace-views";
import {getLocale,getTranslations} from "next-intl/server";
import {calendarDateRangeLabel} from "@/lib/calendar-display";
import { getPolicy } from "@/lib/server/scheduling";
import { toLocalDateString } from "@/lib/schedule";
import {teacherInvoicesList} from "@/lib/server/teacher-billing-read-service";
import Link from "next/link";
import {
  defaultInvoicePeriod,
  stripeStatusFromPolicy,
} from "@/lib/billing";
import { Card } from "@/components/ui/card";
import {NativeInvoiceDraftEditor} from "@/components/teacher/billing/NativeInvoiceEditor";
import { InvoiceList } from "@/components/teacher/billing/InvoiceList";
import { NativeFinanceLedgerPanel } from "@/components/teacher/NativeFinanceLedgerPanel";
import { PaymentSettingsButton } from "@/components/teacher/billing/PaymentSettingsButton";

const LEDGER_VIEW="ledger";

export async function generateMetadata(){const t=await getTranslations("billingPage");return {title:t("title")};}

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ paymentSettings?: string; offset?: string; reviewReceipt?:string; reviewRefund?:string }>;
}) {
  const params=await searchParams;
  const showPaymentCredentials=params.paymentSettings==="1";
  const refundReview=typeof params.reviewReceipt==="string"&&/^[0-9a-f-]{36}$/i.test(params.reviewReceipt)&&typeof params.reviewRefund==="string"&&/^re_[A-Za-z0-9_]{1,237}$/.test(params.reviewRefund)?{paymentId:params.reviewReceipt,refundId:params.reviewRefund}:null;
  const offset=/^\d{1,5}$/.test(params.offset??"")?Number(params.offset):0;
  const {db:supabase,user}=await teacherRenderAuth();

  if (!user) return null;

  const [policy,{invoices,nextOffset},t,v,draft,billingList,locale]=await Promise.all([
    getPolicy(supabase,user.id),
    teacherInvoicesList(supabase,user.id,{offset,limit:50}),
    getTranslations("billingPage"),getTranslations("workspaceViews"),getTranslations("nativeInvoice"),getTranslations("billingList"),getLocale(),
  ]);
  const today = toLocalDateString(new Date(), policy.timezone);
  const period = defaultInvoicePeriod(today, policy.invoice_cadence);

  const rows=invoices.map(inv=>({
    id:inv.id,billingAccountName:inv.billingAccountName,periodStart:inv.periodStart,periodEnd:inv.periodEnd,
    periodLabel:calendarDateRangeLabel(locale,inv.periodStart,inv.periodEnd).full,
    status:inv.status,subtotalCents:inv.balance.net_due,paidCents:inv.balance.net_allocated,currency:inv.currency,
    pendingMinor:inv.previewTotalMinor-inv.balance.net_due,settled:inv.balance.settled,
  }));

  const clientPolicy = {
    ...policy,
    stripe_secret_key: null,
    stripe_publishable_key: null,
    stripe_webhook_secret: null,
    ai_api_key: null,
  };

  return (
    <div className="coach-tools coach-billing">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <p className="sr-only">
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
          <a href="/api/billing/export" className="coach-icon" aria-label={billingList("exportCsv")} title={billingList("exportCsv")}><LibraryIcon name="download"/></a>
        </div>
      </div>

<WorkspaceViews label={t("title")} initialView={refundReview?LEDGER_VIEW:undefined} views={[
{id:"invoices",label:v("invoice"),content:<>
<Disclosure inlineRecord className="coach-invoice" label={<><LibraryIcon name="plus"/>{draft("newDraft")}</>}>
<NativeInvoiceDraftEditor defaultStart={period.start} defaultEnd={period.end} defaultCurrency={policy.currency}/>
</Disclosure>
<Card padding="sm">
        {!rows.length ? (
          <CompactEmptyState message={t("empty")} icon="wallet"/>
        ) : (
          <InvoiceList invoices={rows} />
        )}
      </Card>
      <nav className="flex justify-between gap-3 mt-3 text-sm">
       {offset>0?<Link href={`/billing?offset=${Math.max(0,offset-50)}`}>← {t("previousPage")}</Link>:<span/>}
       {nextOffset!==null&&<Link href={`/billing?offset=${nextOffset}`}>{t("nextPage")} →</Link>}
      </nav>
</>},
{id:"ledger",label:v("ledger"),content:<>
<NativeFinanceLedgerPanel initialRefund={refundReview}/>
</>}
]}/>    </div>
  );
}
