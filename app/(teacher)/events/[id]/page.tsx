import {teacherRenderAuth} from "@/lib/server/teacher-render-context";
import {getTranslations} from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventDetailClient } from "@/components/teacher/events/EventDetailClient";
import {getPolicy} from "@/lib/server/scheduling";
import {teacherEventDetail,TeacherEventError} from "@/lib/server/teacher-events-service";

export async function generateMetadata(){
  const t=await getTranslations("eventPage");
  return {title:t("metadataTitle")};
}

export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const {db:supabase,user}=await teacherRenderAuth();
  if (!user) return null;
  const t=await getTranslations("eventPage");

  const [result,{data:allStudents,error:studentError},{data:workplaces,error:workplaceError},policy]=await Promise.all([
    teacherEventDetail(supabase,user.id,id).catch(error=>{
      if(error instanceof TeacherEventError&&error.status===404)notFound();
      throw error;
    }),
    supabase.from("students").select("id,name").eq("teacher_id",user.id).order("name"),
    supabase.from("workplaces").select("id,name").eq("teacher_id",user.id).order("name"),
    getPolicy(supabase,user.id),
  ]);
  if(studentError||workplaceError)throw new Error("Event audience unavailable");
  const event=result.event;
  const students=event.students;
  const rsvps=event.rsvps;

  return (
    <div className="coach-tools coach-event-editor">
      <Link
        href="/events"
        className="text-sm text-muted hover:text-foreground transition-colors"
      >
        <span className="inline-block rtl:rotate-180" aria-hidden="true">←</span> {t("back")}
      </Link>
      <div className="mt-4">
        <EventDetailClient
          eventId={event.id}
          timezone={policy.timezone}
          title={event.title}
          description={event.description}
          location={event.location}
          startsAt={event.startsAt}
          endsAt={event.endsAt}
          sendReminder={event.sendReminder}
          reminderSentAt={event.reminderSentAt}
          workplaceId={event.workplaceId}
          workplaces={workplaces??[]}
          students={students}
          allStudents={allStudents ?? []}
          rsvps={rsvps}
        />
      </div>
    </div>
  );
}
