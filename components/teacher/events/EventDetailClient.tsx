"use client";

import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import { useState } from "react";
import {useLocale,useTranslations} from "next-intl";
import {useConfirm} from "@/components/ui/confirm-dialog";
import { useRouter } from "next/navigation";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import { Button } from "@/components/ui/button";
import {EventPortalInvitationPanel} from "@/components/teacher/events/EventPortalInvitationPanel";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import {
  EventForm,
  type EventFormStudent,
  type EventFormWorkplace,
  type EventFormValues,type EventFormInstantValues,
} from "@/components/teacher/events/EventForm";
import {
  formatEventWhen,
  eventZoneLabel,toEventLocalValue,
} from "@/lib/events";
import type {Enums} from "@/lib/supabase/successor-database.generated";
type RsvpStatus=Enums<"rsvp_status">;



export function EventDetailClient({
  eventId,
  timezone,
  title,
  description,
  location,
  startsAt,
  endsAt,
  sendReminder,
  reminderSentAt,
  workplaceId,
  workplaces,
  students,
  allStudents,
  rsvps,
}: {
  eventId: string;
  timezone:string;
  title: string;
  description: string;
  location: string;
  startsAt: string;
  endsAt: string | null;
  sendReminder: boolean;
  reminderSentAt: string | null;
  workplaceId:string|null;
  workplaces:EventFormWorkplace[];
  students: {
    studentId: string;
    name: string;
    repertoire: string;
  }[];
  allStudents: EventFormStudent[];
  rsvps: {
    id: string;
    contactName: string;
    status: RsvpStatus;
    partySize: number | null;
    note: string;
  }[];
}) {
  const t=useTranslations("eventDetail"),common=useTranslations("common"),form=useTranslations("eventForm"),locale=useLocale();
  const confirm=useConfirm();
  const [editing,setEditing]=useState(false);
  const toUserError=useLocalizedApiError();
  const router = useRouter();
  const { showToast } = useToast();
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailMessage, setEmailMessage] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const initial: EventFormValues = {
    title,
    startsAt: toEventLocalValue(startsAt,timezone),
    endsAt: endsAt ? toEventLocalValue(endsAt,timezone) : "",
    location,
    description,
    sendReminder,
    workplaceId,
    studentIds: students.map((s) => s.studentId),
    repertoireByStudent: Object.fromEntries(
      students.map((s) => [s.studentId, s.repertoire])
    ),
  };

  async function handleSave(values: EventFormValues,times:EventFormInstantValues) {
    const res = await fetch(`/api/events/${eventId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: values.title,
        description: values.description,
        location: values.location,
        startsAt:times.startsAt,
        endsAt:times.endsAt,
        sendReminder: values.sendReminder,
        workplaceId:values.workplaceId,
        studentIds: values.studentIds,
        repertoireByStudent: values.repertoireByStudent,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(toUserError(data, t("saveFailed")));
    }
    setEditing(false);router.refresh();
  }

  async function handleEmail() {
    setEmailBusy(true);
    setEmailMessage(null);
    try {
      const res = await fetch(`/api/events/${eventId}/email`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmailMessage(toUserError(data, t("sendFailed")));
        return;
      }
      setEmailMessage(
        t("sentToContacts",{count:data.sent,skipped:data.skipped?t("skipped",{count:data.skipped}):""})
      );
      router.refresh();
    } finally {
      setEmailBusy(false);
    }
  }

  async function handleDelete() {
    if(!await confirm({title:t("deleteTitle"),message:t("deleteWarning",{title}),confirmLabel:t("delete"),variant:"danger"}))return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/events/${eventId}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        showToast(err?.error??t("deleteFailed"), "error");
        setDeleting(false);
        return;
      }
      router.push("/events");
      router.refresh();
    } catch {
      showToast(t("deleteFailed"),"error");
      setDeleting(false);
    }
  }

  return (
    <article className="ccp-detail-article" data-event-record={eventId}>
      <header className="ccp-record-title">
        <div>
          <h1 className="text-2xl font-bold"><bdi dir="auto">{title}</bdi></h1>
          <p className="text-muted mt-1"><bdi>{formatEventWhen(startsAt,endsAt,timezone,locale)}</bdi>{" · "}<bdi title={timezone}>{eventZoneLabel(startsAt,timezone,locale)}</bdi></p>
          {location&&<p className="text-muted mt-1"><bdi dir="auto">{location}</bdi></p>}
        </div>
        <div className="ccp-context-actions">
          {!editing&&<Button size="sm" className="coach-icon" aria-label={common("edit")} title={common("edit")} onClick={()=>setEditing(true)} disabled={deleting}><LibraryIcon name="pencil"/></Button>}
          <Button
            variant="secondary"
            size="sm"
            onClick={handleEmail}
            disabled={emailBusy || rsvps.length === 0 || editing}
          >
            {emailBusy?t("sending"):t("emailContacts")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="coach-icon text-error hover:bg-error/10 hover:text-error" aria-label={t("delete")} title={t("delete")}
            onClick={handleDelete}
            disabled={deleting||editing}
          >
            <LibraryIcon name="trash"/>
          </Button>
        </div>
      </header>

      {emailMessage && (
        <p role="status" className="text-sm text-muted">{emailMessage}</p>
      )}

      <section className="ccp-detail-section" aria-label={t("eventDetails")}>
        <h2>{t("eventDetails")}</h2>
        {editing?<EventForm
          key={`${eventId}-${startsAt}-${sendReminder}-${reminderSentAt ?? ""}-${students.map((s) => s.studentId).join(",")}`}
          students={allStudents}
          workplaces={workplaces}
          initial={initial} timezone={timezone} initialInstants={{startsAt,endsAt}}
          submitLabel={t("saveChanges")}
          onSubmit={handleSave}
          reminderSentAt={reminderSentAt}
          onCancel={()=>setEditing(false)}
        />:<div className="space-y-5">
          <dl className="ccp-detail-summary"><div><dt className="ccp-record-meta">{form("workplace")}</dt><dd><bdi dir="auto">{workplaceId?workplaces.find(w=>w.id===workplaceId)?.name??common("unknown"):form("noWorkplace")}</bdi></dd></div><div><dt className="ccp-record-meta">{form("reminder")}</dt><dd>{sendReminder?common("yes"):common("no")}</dd>{reminderSentAt&&<dd className="ccp-record-meta">{form("reminderAlready")}</dd>}</div></dl>
          {description&&<p className="ccp-record-prose">{description}</p>}
          <section aria-label={form("participants")}><h3 className="font-semibold mb-2">{form("participants")} · {students.length}</h3>{students.length?<ul className="ccp-detail-participants">{students.map(student=><li key={student.studentId}><strong><bdi dir="auto">{student.name}</bdi></strong>{student.repertoire&&<p className="ccp-record-prose">{student.repertoire}</p>}</li>)}</ul>:<p className="text-muted">{form("noStudents")}</p>}</section>
        </div>}
      </section>

      <EventPortalInvitationPanel eventId={eventId} workplaceId={workplaceId}
        studentIds={students.map(s=>s.studentId)}/>

      <Card>
        <h2 className="font-semibold mb-3">{t("rsvps")}</h2>
        {rsvps.length === 0 ? (
          <p className="text-sm text-muted">
            {t("noContacts")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-start text-muted border-b border-border">
                  <th className="py-2 pe-3 font-medium">{t("contact")}</th>
                  <th className="py-2 pe-3 font-medium">{t("status")}</th>
                  <th className="py-2 pe-3 font-medium">{t("partySize")}</th>
                  <th className="py-2 font-medium">{t("note")}</th>
                </tr>
              </thead>
              <tbody>
                {rsvps.map((rsvp) => (
                  <tr key={rsvp.id} className="border-b border-border last:border-0">
                    <td className="py-2.5 pe-3 font-medium"><bdi dir="auto">{rsvp.contactName}</bdi></td>
                    <td className="py-2.5 pe-3">
                      {rsvp.status==="pending"?t("pending"):rsvp.status==="yes"?t("yes"):rsvp.status==="no"?t("no"):t("maybe")}
                    </td>
                    <td className="py-2.5 pe-3 tabular-nums">
                      {rsvp.partySize ?? "—"}
                    </td>
                    <td className="py-2.5 text-muted">
                      {rsvp.note?.trim() || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

    </article>
  );
}
