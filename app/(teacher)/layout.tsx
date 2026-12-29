import "./coach-tools.css";
import {teacherWorkplaceContextGet} from "@/lib/server/teacher-workplace-context";
import {teacherRenderAuth,teacherRenderWorkplaceContext} from "@/lib/server/teacher-render-context";
import { cookies } from "next/headers";
import { THEME_COOKIE, themeColorFor, themeModeFromCookie } from "@/lib/pwa";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { requiresBetaCode } from "@/lib/entitlements";
import { stringFromUserMetadata } from "@/lib/onboarding";
import { ensureTeacherForAuthUser } from "@/lib/server/ensure-teacher";
import { OnboardingTour } from "@/components/teacher/OnboardingTour";
import { PushOwnership } from "@/components/teacher/PushOwnership";
import { WorkspaceShell } from "@/components/ui/workspace-shell";
import { LessonDraftProvider } from "@/components/teacher/LessonDraftProvider";
import { TeacherUtilities } from "@/components/teacher/TeacherNav";
import {WorkplaceSwitcher} from "@/components/teacher/WorkplaceSwitcher";
import { TeacherThemeProvider } from "@/components/teacher/TeacherThemeProvider";

/** The installed app's title bar follows the teacher theme. Reading the cookie
 *  here is free: this segment is dynamic already, because the Supabase client
 *  below reads cookies for auth. */
export async function generateViewport() {
  const cookieStore = await cookies();
  return {
    viewportFit: "cover" as const,
    themeColor: themeColorFor(themeModeFromCookie(cookieStore.get(THEME_COOKIE)?.value)),
  };
}

export default async function TeacherLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const {db:supabase,user}=await teacherRenderAuth();

  if (!user) {
    redirect("/login");
  }

  // Both reads are scoped to this authenticated render. A new teacher may
  // not exist yet, so never reuse the early context after provisioning.
  const contextRead=teacherRenderWorkplaceContext().then(
    context=>({ok:true as const,context}),error=>({ok:false as const,error})
  );
  let { data: teacher } = await supabase
    .from("teachers")
    .select("display_name, avatar_url, onboarding_tour_completed_at")
    .eq("id", user.id)
    .maybeSingle();

  const existing=!!teacher;
  if (!teacher && user.email && !requiresBetaCode()) {
    const serviceClient = createServiceClient();
    await ensureTeacherForAuthUser(serviceClient, {
      userId: user.id,
      email: user.email,
      displayName: stringFromUserMetadata(user.user_metadata, "display_name"),
      timezone: stringFromUserMetadata(user.user_metadata, "timezone"),
    });
    const retry = await supabase
      .from("teachers")
      .select("display_name, avatar_url, onboarding_tour_completed_at")
      .eq("id", user.id)
      .maybeSingle();
    teacher = retry.data;
  }

  const result=await contextRead;
  if(existing&&!result.ok)throw result.error;
  const context=!teacher?null:existing&&result.ok?result.context:await teacherWorkplaceContextGet(supabase,user.id);
  const showTour = teacher != null && teacher.onboarding_tour_completed_at == null;

  return (
    <TeacherThemeProvider>
      <PushOwnership />
      <LessonDraftProvider key={user.id}>
      <WorkspaceShell ownerId={user.id} scope={context?.selectedWorkplaceId??"all"} workspace={<WorkplaceSwitcher workplaces={context?.workplaces??[]}
        selectedWorkplaceId={context?.selectedWorkplaceId??null}
        selectionWasStale={context?.selectionWasStale??false}/>}
        utilities={<TeacherUtilities teacherName={teacher?.display_name ?? user.email ?? "Teacher"} avatarUrl={teacher?.avatar_url ?? null}/>}>
        {children}
      </WorkspaceShell>
      </LessonDraftProvider>
      <OnboardingTour initialShow={showTour} />
    </TeacherThemeProvider>
  );
}
