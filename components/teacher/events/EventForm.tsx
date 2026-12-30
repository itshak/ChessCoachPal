"use client";

import {ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import { useId, useMemo, useState } from "react";
import {useLocale,useTranslations} from "next-intl";
import {eventZoneLabel,fromEventLocalValue} from "@/lib/events";
import { Button } from "@/components/ui/button";

const inputClass =
  "min-w-0 max-w-full w-full px-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/40 text-sm";

export type EventFormStudent = { id: string; name: string };
export type EventFormWorkplace = { id: string; name: string };

export type EventFormInstantValues={startsAt:string;endsAt:string|null};

export type EventFormValues = {
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  description: string;
  sendReminder: boolean;
  workplaceId: string | null;
  studentIds: string[];
  repertoireByStudent: Record<string, string>;
};

export function EventForm({
  students,
  workplaces,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  reminderSentAt = null,timezone,initialInstants,
}: {
  students: EventFormStudent[];
  workplaces: EventFormWorkplace[];
  initial: EventFormValues;
  submitLabel: string;
  onSubmit: (values: EventFormValues,times:EventFormInstantValues) => Promise<void>;
  timezone:string;initialInstants?:EventFormInstantValues;
  onCancel?:()=>void;
  /** ISO timestamp when the day-before reminder was already sent (detail page). */
  reminderSentAt?: string | null;
}) {
  const t=useTranslations("eventForm"),locale=useLocale(),common=useTranslations("common");
  const formId=useId();
  const toUserError=useLocalizedApiError();
  const [title, setTitle] = useState(initial.title);
  const [startsAt, setStartsAt] = useState(initial.startsAt);
  const [endsAt, setEndsAt] = useState(initial.endsAt);
  const [location, setLocation] = useState(initial.location);
  const [description, setDescription] = useState(initial.description);
  const [sendReminder, setSendReminder] = useState(initial.sendReminder);
  const [workplaceId,setWorkplaceId] = useState(initial.workplaceId ?? "");
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(initial.studentIds)
  );
  const [repertoire, setRepertoire] = useState<Record<string, string>>(
    () => ({ ...initial.repertoireByStudent })
  );
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredStudents = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => s.name.toLowerCase().includes(q));
  }, [students, filter]);

  function toggleStudent(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if(loading)return;
    if (!title.trim()) {
      setError(t("titleRequired"));
      return;
    }
    if (!startsAt) {
      setError(t("startRequired"));
      return;
    }
    let times:EventFormInstantValues;
    try{
      times={
        startsAt:fromEventLocalValue(startsAt,timezone,initialInstants?.startsAt),
        endsAt:endsAt?fromEventLocalValue(endsAt,timezone,initialInstants?.endsAt):null,
      };
    }catch{
      setError(t("invalidLocalTime"));return;
    }
    if(times.endsAt&&Date.parse(times.endsAt)<=Date.parse(times.startsAt)){
      setError(t("endAfterStart"));return;
    }

    setLoading(true);
    setError(null);
    try {
      const studentIds = students
        .map((s) => s.id)
        .filter((id) => selected.has(id));
      const repertoireByStudent: Record<string, string> = {};
      for (const id of studentIds) {
        repertoireByStudent[id] = repertoire[id]?.trim() ?? "";
      }
      await onSubmit({
        title: title.trim(),
        startsAt,
        endsAt,
        location: location.trim(),
        description: description.trim(),
        sendReminder,
        workplaceId:workplaceId || null,
        studentIds,
        repertoireByStudent,
      },times);
    } catch (err) {
      setError(toUserError(err, t("unknownError")));
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor={formId+"-title"} className="block text-sm font-medium mb-1">{t("title")}</label>
        <ArkInput id={formId+"-title"}
          className={inputClass}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("titleExample")}
          required
        />
      </div>

      <p className="text-sm text-muted" title={timezone}>{t("displayTimezone",{zone:eventZoneLabel(initialInstants?.startsAt??new Date().toISOString(),timezone,locale)})}</p>
      <div className="ccp-form-grid">
        <div>
          <label htmlFor={formId+"-starts"} className="block text-sm font-medium mb-1">{t("starts")}</label>
          <ArkInput id={formId+"-starts"}
            type="datetime-local"
            className={inputClass}
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor={formId+"-ends"} className="block text-sm font-medium mb-1">
            {t("ends")} <span className="text-muted font-normal">{t("optional")}</span>
          </label>
          <ArkInput id={formId+"-ends"}
            type="datetime-local"
            className={inputClass}
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </div>
      </div>

      <div>
        <label htmlFor="event-workplace-id" className="block text-sm font-medium mb-1">
          {t("workplace")}
        </label>
        <ArkSelect id="event-workplace-id" className={inputClass}
          value={workplaceId} onChange={(e)=>setWorkplaceId(e.target.value)}>
          <option value="">{t("noWorkplace")}</option>
          {workplaces.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
        </ArkSelect>
      </div>

      <div>
        <label htmlFor={formId+"-location"} className="block text-sm font-medium mb-1">
          {t("location")} <span className="text-muted font-normal">{t("optional")}</span>
        </label>
        <ArkInput id={formId+"-location"}
          className={inputClass}
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder={t("locationExample")}
        />
      </div>

      <div>
        <label htmlFor={formId+"-description"} className="block text-sm font-medium mb-1">
          {t("description")} <span className="text-muted font-normal">{t("optional")}</span>
        </label>
        <ArkTextarea id={formId+"-description"}
          className={inputClass}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t("descriptionExample")}
        />
      </div>

      <div className="space-y-1">
        <label className="flex items-start gap-2 text-sm cursor-pointer">
          <ArkInput
            type="checkbox"
            className="mt-0.5"
            checked={sendReminder}
            onChange={(e) => setSendReminder(e.target.checked)}
          />
          <span>
            <span className="font-medium">
              {t("reminder")}
            </span>
            <span className="block text-muted font-normal mt-0.5">
              {t("reminderHint")}
            </span>
          </span>
        </label>
        {reminderSentAt && (
          <p className="text-xs text-muted ps-6">
            {t("reminderAlready")}{" "}
            {new Date(reminderSentAt).toLocaleString(locale, {
              dateStyle: "medium",
              timeStyle: "short",
            })}
            {t("reminderAgain")}
          </p>
        )}
      </div>

      <fieldset className="min-w-0">
        <legend className="font-medium">{t("participants")}</legend>
        <div className="flex flex-wrap items-end justify-between gap-2 mb-2">
          <ArkInput
            className={`${inputClass} max-w-xs`}
            type="search" aria-label={t("searchStudents")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t("searchStudents")}
          />
        </div>
        {students.length === 0 ? (
          <p className="text-sm text-muted">{t("noStudents")}</p>
        ) : (
          <div className="rounded-lg border border-border divide-y divide-border max-h-72 overflow-y-auto">
            {filteredStudents.map((student) => {
              const checked = selected.has(student.id);
              return (
                <div key={student.id} className="p-3 space-y-2">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <ArkInput
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleStudent(student.id)}
                    />
                    <span className="font-medium"><bdi dir="auto">{student.name}</bdi></span>
                  </label>
                  {checked && (
                    <ArkInput
                      className={inputClass}
                      value={repertoire[student.id] ?? ""}
                      onChange={(e) =>
                        setRepertoire((prev) => ({
                          ...prev,
                          [student.id]: e.target.value,
                        }))
                      }
                      aria-label={t("focusOptional")+" · "+student.name}
                      placeholder={t("focusOptional")}
                    />
                  )}
                </div>
              );
            })}
            {filteredStudents.length === 0 && (
              <p className="p-3 text-sm text-muted">{t("noMatches")}</p>
            )}
          </div>
        )}
      </fieldset>

      {error && <p role="alert" className="text-sm text-error">{error}</p>}

      <div className="ccp-context-actions"><Button type="submit" disabled={loading}>
        {loading?t("saving"):submitLabel}
      </Button>{onCancel&&<Button type="button" variant="secondary" disabled={loading} onClick={onCancel}>{common("cancel")}</Button>}</div>
    </form>
  );
}
