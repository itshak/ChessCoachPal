import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {headers} from "next/headers";
import {getLocale,getTranslations} from "next-intl/server";
import {createServiceClient} from "@/lib/supabase/server";
import {toLocalDateString,addDays} from "@/lib/schedule";
import {isAppLocale,languageDirection} from "@/i18n/locales";
import {formatMoney} from "@/lib/billing";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {Card} from "@/components/ui/card";
import {BrandMark} from "@/components/brand/BrandMark";
import {LanguageSwitcher} from "@/components/locale/LanguageSwitcher";
import {PortalCancelButton} from "@/components/portal/PortalCancelButton";
import {PortalEventRsvp} from "@/components/portal/PortalEventRsvp";
import {resolvePortalContext,portalCalendarForContext,
  portalSharedNotesForContext,portalEventsForContext} from "@/lib/server/portal-scope-service";
import {portalScopedInvoices} from "@/lib/server/portal-finance-scope";
import {portalSealedLearnerReports} from "@/lib/server/private-learner-report-audience";
import {rejectIfTokenLookupsBlocked,recordTokenLookupFailure} from "@/lib/server/token-guard";

export const dynamic="force-dynamic";
export const revalidate=0;
export async function generateMetadata():Promise<Metadata>{
  const t=await getTranslations("portal");
  return {title:t("title"),robots:{index:false,follow:false}};
}

/**
 * ONLY explicit scoped contact/student/workplace grants can open this page.
 * Old household/guardian tokens never match the SHA-256 capability store.
 * No inherited Family Studio policies, implicit contact visibility, or
 * cross-workplace invoice totals are queried or rendered.
 */
export default async function PortalPage({params}:{params:Promise<{token:string}>}){
  // Apply the same failed-token brute-force guard as the ICS and guest
  // mutation endpoints. Do not disclose whether a grant existed or expired.
  const request=new Request("https://portal.invalid/",{headers:await headers()});
  if(rejectIfTokenLookupsBlocked(request))notFound();
  const {token}=await params,db=createServiceClient();
  const ctx=await resolvePortalContext(db,token);
  if(!ctx){recordTokenLookupFailure(request);notFound();}
  const t=await getTranslations("portal"),locale=await getLocale();
  const timezone=ctx.workplace.timezone;
  const today=toLocalDateString(new Date(),timezone);
  const [calendar,invoices,events,reports]=await Promise.all([
    portalCalendarForContext(db,ctx,addDays(today,-90),addDays(today,84)),
    portalScopedInvoices(db,ctx,token),
    portalEventsForContext(db,ctx),
    ctx.grant.permissions.has("shared_notes")?portalSealedLearnerReports(db,token):null,
  ]);
  const notes=await portalSharedNotesForContext(db,ctx,calendar);
  const reportLocales=[...new Set(reports?.reports.map(report=>report.outputLocale)??[])];
  const reportLabels=new Map(await Promise.all(reportLocales.map(async language=>[
    language,await getTranslations({locale:language,namespace:"learnerReportPreview"}),
  ] as const)));
  const upcoming=calendar.filter(s=>s.status!=="cancelled"&&s.status!=="superseded"&&
    s.starts_at>=new Date().toISOString()).slice(0,40);
  const dateTime=(time:string)=>new Intl.DateTimeFormat(locale,{
    dateStyle:"medium",timeStyle:"short",timeZone:timezone,
  }).format(new Date(time));
  const calendarPath=`/api/portal/${encodeURIComponent(token)}/calendar`;
  return (
    <div className="ccp-public-frame ccp-portal-frame" dir={languageDirection(isAppLocale(locale)?locale:"en")}>
      <header className="bg-surface border-b border-border">
        <div className="max-w-3xl mx-auto px-4 min-h-14 py-2 flex flex-wrap items-center gap-2">
          <BrandMark size={28} className="h-7 w-7" alt=""/>
          <span className="text-lg font-semibold text-foreground tracking-tight min-w-0">
            <bdi dir="auto">{ctx.workplace.name}</bdi>
          </span>
          <span className="sr-only">{t("title")}</span>
          <div className="ms-auto"><LanguageSwitcher compact /></div>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 ccp-portal-content">
        <section className="ccp-portal-intro">
          <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">{t("welcome",{name:ctx.contact.displayName})}</h1>
          <p className="text-muted text-sm mt-1">{t("scopedIntro")}</p>
          <p className="text-muted text-xs mt-2" dir="auto">
            {ctx.student.name}
          </p>
          <nav className="ccp-portal-nav mt-4" aria-label={t("title")}>
            {ctx.grant.permissions.has("calendar")&&<a href="#portal-calendar">{t("upcoming")}</a>}
            {ctx.grant.permissions.has("event_rsvp")&&events.length>0&&<a href="#portal-events">{t("events")}</a>}
            {ctx.grant.permissions.has("shared_notes")&&<a href="#portal-notes">{t("teacherNotes")}</a>}
            {!!reports?.reports.length&&<a href="#shared-learner-reports">{t("sharedLearnerReports")}</a>}
            {ctx.grant.permissions.has("finance")&&<a href="#portal-finance">{t("invoices")}</a>}
          </nav>
        </section>
        {ctx.grant.permissions.has("event_rsvp")&&events.length>0&&(
          <section id="portal-events">
            <h2 className="text-lg font-semibold mb-3">{t("events")}</h2>
            <div className="space-y-2">{events.map(event=><Card key={event.id} padding="sm">
              <p className="font-medium" dir="auto">{event.title}</p>
              <p className="text-muted text-sm">{dateTime(event.startsAt)}</p>
              {event.location&&<p className="text-muted text-xs" dir="auto">{event.location}</p>}
              {event.description&&<p className="text-sm whitespace-pre-wrap mt-2" dir="auto">{event.description}</p>}
              <PortalEventRsvp token={token} eventId={event.id}
                initialStatus={event.rsvp.status}
                initialPartySize={event.rsvp.partySize}
                initialNote={event.rsvp.note}/>
            </Card>)}</div>
          </section>
        )}
        {ctx.grant.permissions.has("calendar")&&(
          <section id="portal-calendar">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <h2 className="text-lg font-semibold">{t("upcoming")}</h2>
              <a href={calendarPath} download
                className="ccp-portal-icon" aria-label={t("calendarDownload")} title={t("calendarDownload")}>
                <LibraryIcon name="download"/>
              </a>
            </div>
            {upcoming.length===0?<p role="status" className="ccp-portal-empty">{t("noneLessons")}</p>:
              <div className="space-y-2">{upcoming.map(session=>{
                const person=session.participants[0];
                const cancelled=["teacher_cancelled","student_cancelled"].includes(
                  person.attendanceStatus??"");
                return <Card key={session.id} padding="sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <time dateTime={session.starts_at} className="font-medium">{dateTime(session.starts_at)}</time>
                      <p className="text-muted text-xs">{t("shortMinutes",{count:session.duration_minutes})}</p>
                      <p className="text-muted text-xs" dir="auto">{ctx.student.name}</p>
                    </div>
                    {cancelled?<span className="text-xs text-muted">{t("cancelledStudent")}</span>:
                      ctx.grant.permissions.has("cancel")&&session.status==="scheduled"&&
                      !person.attendanceStatus?<PortalCancelButton token={token}
                        lessonId={session.id} studentId={ctx.grant.studentId}
                        windowHours={ctx.workplace.cancellationWindowHours}/>:null}
                  </div>
                </Card>;
              })}</div>}
            <p className="text-muted text-xs mt-2">{t("calendarHelp")}</p>
          </section>
        )}
        {ctx.grant.permissions.has("shared_notes")&&(
          <section id="portal-notes">
            <h2 className="text-lg font-semibold mb-3">{t("teacherNotes")}</h2>
            {notes.length===0?<p role="status" className="ccp-portal-empty">{t("noneNotes")}</p>:
              <div className="space-y-2">{notes.map(note=><Card key={note.id} padding="sm">
                <p className="text-muted text-xs mb-1">{note.date}</p>
                <p className="text-sm whitespace-pre-wrap" dir="auto">{note.body}</p>
              </Card>)}</div>}
          </section>
        )}
        {!!reports?.reports.length&&(
          <section aria-labelledby="shared-learner-reports">
            <h2 id="shared-learner-reports" className="text-lg font-semibold mb-3">{t("sharedLearnerReports")}</h2>
            <div className="space-y-3">{reports.reports.map((report,index)=>{
              const labels=reportLabels.get(report.outputLocale);
              if(!labels)return null;
              return (
                <article key={index} lang={report.outputLocale} dir={languageDirection(report.outputLocale)}>
                  <Card padding="sm">
                    <h3 className="font-medium">{labels("resultTitle")}</h3>
                    <p className="text-sm text-muted"><bdi>{report.from}</bdi> – <bdi>{report.to}</bdi></p>
                    <p className="text-sm text-muted mt-2">{labels("dateBasis")}</p>
                    <ul className="mt-2 space-y-1">{report.records.map((record,row)=>(
                      <li key={row} className="flex flex-wrap justify-between gap-x-3 text-sm">
                        <time dateTime={record.localDate}><bdi>{record.localDate}</bdi></time>
                        <span>{labels(`outcomes.${record.attendance}`)}</span>
                      </li>
                    ))}</ul>
                  </Card>
                </article>
              );
            })}</div>
            {reports.truncated&&<p className="text-muted text-xs mt-2">{t("sharedLearnerReportsLatest")}</p>}
          </section>
        )}
        {ctx.grant.permissions.has("finance")&&(
          <section id="portal-finance">
            <h2 className="text-lg font-semibold mb-3">{t("invoices")}</h2>
            {invoices.length===0?<p role="status" className="ccp-portal-empty">{t("noneInvoices")}</p>:
              <div className="space-y-2">{invoices.map(invoice=>{
                const due=Math.max(0,invoice.subtotalCents-invoice.paidCents);
                return <Card key={invoice.id} padding="sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      {invoice.kind==="prepaid_purchase"&&<p className="font-medium">{t("prepaidPurchase")}</p>}
                      <p className="font-medium">{invoice.periodStart} – {invoice.periodEnd}</p>
                      <p className="text-muted text-sm">
                        {invoice.status==="paid"?t("paid"):t("sent")} · {formatMoney(invoice.subtotalCents,invoice.currency,locale)}
                      </p>
                      {invoice.paidCents>0&&due>0&&<p className="text-xs">
                        {t("paidAmount",{amount:formatMoney(invoice.paidCents,invoice.currency,locale)})} ·{" "}
                        {t("dueAmount",{amount:formatMoney(due,invoice.currency,locale)})}
                      </p>}
                    </div>
                    {invoice.status==="sent"&&due>0&&(invoice.checkoutUrl?
                      <a href={invoice.checkoutUrl} target="_blank" rel="noreferrer"
                        className="ccp-public-primary">
                        {t("payOnline")}
                      </a>:<p className="text-sm text-muted">{t("contactCoachForPayment")}</p>)}
                  </div>
                </Card>;
              })}</div>}
          </section>
        )}
      </main>
    </div>
  );
}
