import {teacherRenderAuth} from "@/lib/server/teacher-render-context";
import Link from "next/link";
import {getTranslations} from "next-intl/server";
import {getPolicy} from "@/lib/server/scheduling";
import {toEventLocalValue} from "@/lib/events";
import { NewEventForm } from "@/components/teacher/events/NewEventForm";

export async function generateMetadata(){const t=await getTranslations("newEventPage");return {title:t("title")};}

function defaultStartsAt(dateParam:string|undefined,timezone:string):string {
 if(dateParam&&/^\d{4}-\d{2}-\d{2}$/.test(dateParam))return dateParam+"T15:00";
 const next=new Date();next.setUTCMinutes(0,0,0);next.setUTCHours(next.getUTCHours()+1);
 return toEventLocalValue(next.toISOString(),timezone);
}

export default async function NewEventPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const t=await getTranslations("newEventPage");
  const params = await searchParams;
  const {db:supabase,user}=await teacherRenderAuth();
  if (!user) return null;

  const [{data:students,error:studentError},{data:workplaces,error:workplaceError},policy] = await Promise.all([
    supabase.from("students").select("id,name").eq("teacher_id",user.id).order("name"),
    supabase.from("workplaces").select("id,name").eq("teacher_id",user.id).order("name"),
    getPolicy(supabase,user.id),
  ]);

  if(studentError||workplaceError)throw new Error("Event audience unavailable");

  return (
    <div className="coach-tools coach-event-editor">
      <div className="mb-6">
        <Link
          href="/events"
          className="text-sm text-muted hover:text-foreground transition-colors"
        >
          <span aria-hidden="true" className="inline-block rtl:rotate-180">←</span> {t("events")}
        </Link>
        <h1 className="text-2xl font-bold mt-2">{t("title")}</h1>
        <p className="sr-only">
          {t("description")}
        </p>
      </div>
      <NewEventForm
        students={students ?? []}
        workplaces={workplaces ?? []}
        timezone={policy.timezone}
        initialStartsAt={defaultStartsAt(params.date,policy.timezone)}
      />
    </div>
  );
}
