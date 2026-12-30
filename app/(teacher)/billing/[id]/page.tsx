import {teacherRenderAuth} from "@/lib/server/teacher-render-context";
import {getLocale,getTranslations} from "next-intl/server";
import {calendarDateRangeLabel} from "@/lib/calendar-display";
import {notFound} from "next/navigation";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import Link from "next/link";
import {getPolicy} from "@/lib/server/scheduling";
import {teacherInvoiceDetail,TeacherBillingError} from "@/lib/server/teacher-billing-read-service";
import {NativeInvoiceDetail} from "@/components/teacher/billing/NativeInvoiceEditor";
export async function generateMetadata(){const t=await getTranslations("invoicePage");return {title:t("metadataTitle")};}
export default async function InvoiceDetailPage({params}:{params:Promise<{id:string}>}){
 const {id}=await params,{db,user}=await teacherRenderAuth();
 if(!user)return null;
 const t=await getTranslations("invoicePage");
 const [invoice,policy]=await Promise.all([teacherInvoiceDetail(db,user.id,id).catch(e=>{if(e instanceof TeacherBillingError&&e.status===404)notFound();throw e;}),getPolicy(db,user.id)]);
 return <div className="coach-tools coach-billing space-y-4"><Link href="/billing" className="coach-icon coach-direction w-fit" aria-label={t("back")} title={t("back")}><LibraryIcon name="previous"/></Link><NativeInvoiceDetail initial={invoice as unknown as Parameters<typeof NativeInvoiceDetail>[0]["initial"]} initialPeriodLabel={calendarDateRangeLabel(await getLocale(),invoice.periodStart,invoice.periodEnd).full} stripeConfigured={policy.payment_provider==="stripe"&&!!policy.stripe_secret_key}/></div>;
}
