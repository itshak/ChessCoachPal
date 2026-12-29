import {teacherRenderAuth} from "@/lib/server/teacher-render-context";
import {getTranslations} from "next-intl/server";
import {notFound} from "next/navigation";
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
 return <div className="coach-tools coach-billing space-y-4"><Link href="/billing" className="text-sm text-muted hover:text-foreground">← {t("back")}</Link><NativeInvoiceDetail initial={invoice as unknown as Parameters<typeof NativeInvoiceDetail>[0]["initial"]} stripeConfigured={policy.payment_provider==="stripe"&&!!policy.stripe_secret_key}/></div>;
}
