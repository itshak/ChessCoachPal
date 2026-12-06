import Link from "next/link";
import {teacherWorkplaceContextGet} from "@/lib/server/teacher-workplace-context";
import {NativeDefaultsEditor} from "@/components/teacher/NativeDefaultsEditor";
import {NativeAgreementEditor} from "@/components/teacher/NativeTermsEditors";
import {WorkspaceViews} from "@/components/ui/workspace-views";
import {getTranslations} from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getPolicy } from "@/lib/server/scheduling";
import { BusinessSettingsForm } from "@/components/teacher/settings/BusinessSettingsForm";
import { PolicySettings } from "@/components/teacher/schedule/PolicySettings";
import { BillingSettingsForm } from "@/components/teacher/settings/BillingSettingsForm";

export async function generateMetadata(){const t=await getTranslations("teacherSettingsPage");return {title:t("title")};}

export default async function TeacherSettingsPage() {
  const t=await getTranslations("teacherSettingsPage");
  const v=await getTranslations("workspaceViews");
  const nav=await getTranslations("nav");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const [policy,context,coach,compensation]=await Promise.all([
    getPolicy(supabase,user.id),teacherWorkplaceContextGet(supabase,user.id),
    getTranslations("coaching"),getTranslations("compensation")
  ]);
  // Never pass raw secrets into client components
  const clientPolicy = {
    ...policy,
    stripe_secret_key: null,
    stripe_publishable_key: null,
    stripe_webhook_secret: null,
    ai_api_key: null,
  };

  return (
    <div className="max-w-5xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-muted text-sm mt-1">
          {t("description")}
        </p>
      </div>

      <WorkspaceViews label={t("title")} views={[
{id:"teaching-policy",label:v("policy"),content:<>
<BusinessSettingsForm policy={clientPolicy}/>
</>},
{id:"scheduling-policy",label:nav("calendar"),content:<>
<PolicySettings policy={clientPolicy} defaultOpen/>
</>},
{id:"billing-policy",label:nav("billing"),content:<>
<BillingSettingsForm policy={clientPolicy}/>
</>},
{id:"workplace-policy",label:coach("workplaces"),content:<><NativeDefaultsEditor initialWorkplaceId={context.selectedWorkplaceId}/><Link className="ccp-primary-action" href="/coaching#manage-workplaces">{coach("workplaces")}</Link></>},
{id:"compensation",label:compensation("title"),content:<NativeAgreementEditor initialWorkplaceId={context.selectedWorkplaceId}/>}
]}/>
    </div>
  );
}
