import {RecordLink} from "@/components/ui/record-link";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {PreparationWorkspace} from "./PreparationWorkspace";
import {PreparationHandover} from "@/components/teacher/PreparationHandover";
import {teacherRenderAuth} from "@/lib/server/teacher-render-context";
import {AddStudentDialog} from "@/components/teacher/AddStudentForm";
import {Disclosure} from "@/components/ui/disclosure";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import Link from "next/link";
import {RouteMasterDetail} from "@/components/ui/workspace-layout";
import {getLocale,getTranslations} from "next-intl/server";
import { Card } from "@/components/ui/card";
import {WorkspaceStart} from "@/components/ui/workspace-start";
import type {AgendaRow} from "./home-agenda";
import {readMaterialLibrary} from "@/lib/server/material-library-reads";
import {libraryMaterialSummarySchema} from "@/lib/material-library-read-contract";
import {AdaptiveAgenda,RecentTeaching} from "./AdaptiveAgenda";
import {loadHomeAgenda} from "./home-agenda-data";
import {agendaTitle,homeCopy} from "./home-agenda";
import {dailyLessonPreparationInput,DailyPreparationError,teacherDailyLessonPreparation} from "@/lib/server/daily-lesson-preparation";
import { teacherDashboardPageModel, teacherDashboardSummaryInput } from "@/lib/server/teacher-overview-service";

import {professionalCreditExpiryInput,teacherProfessionalCreditExpiry} from "@/lib/server/professional-credit-expiry";

export async function generateMetadata() {return {title:homeCopy(await getLocale()).overview};}

export default async function DashboardPage({ searchParams }: {
  searchParams: Promise<{ date?: string | string[]; homeworkAfter?: string | string[]; upcomingAfter?: string | string[]; prepareSession?: string | string[]; closeReview?: string | string[]; ratingFreshness?: string | string[]; creditExpiryWorkplace?: string | string[]; agendaStart?: string | string[] }>;
}) {
  const now=new Date();
  const {db:supabase,user}=await teacherRenderAuth();
  if (!user) return null;

  const { date: rawDate, homeworkAfter, upcomingAfter, prepareSession, closeReview: rawCloseReview, ratingFreshness: rawFreshness, creditExpiryWorkplace, agendaStart } = await searchParams;
  const requested=dailyLessonPreparationInput.safeParse({sessionId:prepareSession});
  if(rawDate===undefined&&requested.success){
    const target=await teacherDailyLessonPreparation(supabase,user.id,requested.data.sessionId).catch(()=>null);
    if(target?.history){
      const back="/dashboard"+(typeof agendaStart==="string"?"?agendaStart="+encodeURIComponent(agendaStart):"")+"#agenda-record-"+target.lesson.id;
      return <PreparationWorkspace db={supabase} owner={user.id} prep={target} back={back}/>;
    }
  }
  const filters = teacherDashboardSummaryInput.safeParse({ date: rawDate, homeworkAfter, upcomingAfter,
    closeReview: rawCloseReview === undefined ? undefined : rawCloseReview === "1",
    ratingFreshness: rawFreshness === undefined ? undefined : rawFreshness === "1" });
  // Resolve only a bounded list of library summaries alongside the Home queries.
  const titles=rawDate===undefined&&filters.success?readMaterialLibrary(supabase,user.id,{
    operation:"materials_list",input:{view:"all",archive:"active",limit:9},
  }).then(page=>{
    if(!("items" in page))return [];
    return libraryMaterialSummarySchema.array().parse(page.items).map(({id,title,kind})=>({id,title,kind}));
  }).catch(()=>[]):undefined;
  const [t,locale,v,pageModel]=await Promise.all([
    getTranslations("dashboard"),getLocale(),getTranslations("workspaceViews"),
    teacherDashboardPageModel(supabase, user.id, filters.success ? filters.data.date : undefined,
      filters.success ? filters.data.homeworkAfter : undefined, filters.success && filters.data.closeReview,
      filters.success && filters.data.ratingFreshness, filters.success ? filters.data.upcomingAfter : undefined).catch(()=>null),
  ]);
  const words=homeCopy(locale);
  if(!pageModel)return <div className="space-y-4"><h1 className="text-2xl font-semibold">{words.overview}</h1>
    <p role="alert">{t("dailyUnavailable")}</p><Link className="text-primary underline" href="/schedule">{words.calendar}</Link></div>;
  const {summary,students,daily,nextScheduled}=pageModel;
  const peers=students.map(({id,name,level})=>({id,name,level}));
  const adaptive=rawDate===undefined&&filters.success;
  const creditInput=professionalCreditExpiryInput.safeParse({workplaceId:creditExpiryWorkplace});
  const [home,creditExpiry]=await Promise.all([
    adaptive&&daily?loadHomeAgenda(supabase,user.id,summary.workplaceId,daily,agendaStart,now,nextScheduled):Promise.resolve(null),
    creditInput.success?teacherProfessionalCreditExpiry(supabase,user.id,creditInput.data).catch(()=>null):Promise.resolve(null),
  ]);
  const prepareTarget=prepareSession??(adaptive&&!home?.next?.projection?home?.next?.id:undefined);
  const dashboardState=new URLSearchParams();
  if(daily?.date)dashboardState.set("date",daily.date);
  if(filters.success&&filters.data.closeReview)dashboardState.set("closeReview","1");
  if(filters.success&&filters.data.homeworkAfter)dashboardState.set("homeworkAfter",filters.data.homeworkAfter);
  const creditBaseHref="/dashboard?"+dashboardState.toString();
  if(summary.workplaceId)dashboardState.set("creditExpiryWorkplace",summary.workplaceId);
  const creditOpenHref="/dashboard?"+dashboardState.toString()+"#professional-credit-expiry";
  const preparationInput=dailyLessonPreparationInput.safeParse({sessionId:prepareTarget});
  const preparation=prepareTarget===undefined ? null : !preparationInput.success ? {kind:"invalid" as const}
    : await teacherDailyLessonPreparation(supabase,user.id,preparationInput.data.sessionId)
      .then(data=>({kind:"ready" as const,data}))
      .catch((error:unknown)=>({kind:error instanceof DailyPreparationError && error.status===404
        ? "not_found" as const : "unavailable" as const}));
  // Resolve display names only for the exact already-authorized frozen roster.
  // Names are a website presentation detail, not part of the count-only MCP projection.
  const handoverPeople=preparation?.kind==="ready"&&preparation.data.handover
    ? await supabase.from("session_participants").select("student_id,student:students!session_participants_student_id_teacher_id_fkey(name)")
      .eq("teacher_id",user.id).eq("session_id",preparation.data.lesson.id).limit(51)
      .overrideTypes<{student_id:string;student:{name:string}|null}[],{merge:false}>()
      .then(result=>result.error||!result.data||result.data.length>50?[]:result.data.flatMap(row=>row.student?[{id:row.student_id,name:row.student.name}]:[]))
    : [];
  const dailyTime = daily && new Intl.DateTimeFormat(locale, {
    timeZone: daily.timeZone, timeStyle: "short",
  });
  const closeReview = daily?.closeReview;
  const ratingFreshness = daily?.ratingFreshness;
  const freshnessHref="/dashboard?"+new URLSearchParams({
    ...(daily?.date?{date:daily.date}:{}),ratingFreshness:"1",
    ...(filters.success&&filters.data.closeReview?{closeReview:"1"}:{}),
    ...(filters.success&&filters.data.homeworkAfter?{homeworkAfter:filters.data.homeworkAfter}:{}),
  })+"#daily-rating-freshness";

  function upcomingHref(after?:string,prepare?:string){
    const state=new URLSearchParams();
    if(daily?.date)state.set("date",daily.date);
    else if(typeof rawDate==="string")state.set("date",rawDate);
    if(filters.success){
      if(filters.data.homeworkAfter)state.set("homeworkAfter",filters.data.homeworkAfter);
      if(filters.data.closeReview)state.set("closeReview","1");
      if(filters.data.ratingFreshness)state.set("ratingFreshness","1");
    }
    if(after)state.set("upcomingAfter",after);
    if(prepare)state.set("prepareSession",prepare);
    return "/dashboard?"+state.toString()+(prepare?"#lesson-preparation":"#daily-coaching");
  }

  const pendingShown = new Set(closeReview?.status === "ready" ? closeReview.sessions.map(row => row.id) : []);
  const attendanceTasks = daily?.missingAttendance.status === "ready"
    ? daily.missingAttendance.sessions.filter(row => !pendingShown.has(row.id)) : [];

  const dailyHeadingClass=home?"sr-only":"text-lg font-semibold mb-3";
  const mobileDetail=Boolean(prepareSession!==undefined&&preparation);
  const workspaceKey=typeof prepareTarget==="string"?prepareTarget:"agenda";
  const backHref=home?"/dashboard?"+new URLSearchParams({agendaStart:home.start})+(typeof prepareTarget==="string"?"#agenda-record-"+prepareTarget:"#daily-coaching"):upcomingHref(filters.success?filters.data.upcomingAfter:undefined);
  const attentionItems=[
    (filters.success && daily && dailyTime)?{id:"daily-attendance",expanded:daily.missingAttendance.status!=="ready"||attendanceTasks.length>0||daily.missingAttendance.truncated,content:<section aria-labelledby="daily-attendance" className="ccp-attention-section" data-expanded={daily.missingAttendance.status!=="ready"||attendanceTasks.length>0||daily.missingAttendance.truncated}>
        <h2 id="daily-attendance" className="text-lg font-semibold mb-3">{t("dailyAttendanceHeading")}</h2>
        {daily.missingAttendance.status === "unavailable" ? <p role="alert">{t("dailyAttendanceUnavailable")}</p> : <>
          {!attendanceTasks.length && !pendingShown.size && !daily.missingAttendance.truncated &&
            <p>{t("dailyAttendanceEmpty")}</p>}
          {!!attendanceTasks.length && <ul className="space-y-2">
            {attendanceTasks.map(row => <li key={row.id}>
              <div className="border-b border-border py-3 min-w-0">
                <p className="font-medium break-words"><bdi dir="auto">{row.title}</bdi></p>
                <p className="text-sm">
                  <time dateTime={row.starts_at}>{dailyTime.format(new Date(row.starts_at))}</time>
                  {" · "}{row.reason === "ATTENDANCE_MISSING" ? t("dailyAttendanceMissing", { count: row.missingCount })
                    : row.reason === "ROSTER_NOT_RECORDED" ? t("dailyAttendanceUnknown") : t("dailyAttendanceRosterLimit")}
                </p>
                {row.scheduleHref && <Link href={row.scheduleHref} className="text-primary underline">
                  {t("dailyAttendanceOpen", { title: row.title })}
                </Link>}
                {row.completionHref && <Link href={row.completionHref} className="block text-primary underline">
                  {t("dailyCloseOpen",{title:row.title})}
                </Link>}

              </div>
            </li>)}
          </ul>}
          {daily.missingAttendance.truncated && <p className="mt-2">{t("dailyAttendanceTruncated")}</p>}
        </>}
      </section>}:null,
    (filters.success && daily)?{id:"daily-homework",expanded:daily.homework.status!=="ready"||daily.homework.assignments.length>0||!!daily.homework.nextAfter,content:<section aria-labelledby="daily-homework" className="ccp-attention-section" data-expanded={daily.homework.status!=="ready"||daily.homework.assignments.length>0||!!daily.homework.nextAfter}>
        <h2 id="daily-homework" className="text-lg font-semibold mb-3">{t("dailyHomeworkHeading")}</h2>
        {daily.homework.status === "workplace_scope_unavailable" ? <p>{t("dailyHomeworkAllOnly")}</p>
          : daily.homework.status === "unavailable" ? <p role="alert">{t("dailyHomeworkUnavailable")}</p>
          : <>
            <p className="text-sm text-muted mb-2">{t("dailyHomeworkWindow", { date: daily.homework.dueThrough })}</p>
            {daily.homework.assignments.length === 0 && <p>{t(daily.homework.nextAfter || homeworkAfter
              ? "dailyHomeworkEmptyPage" : "dailyHomeworkEmpty")}</p>}
            {!!daily.homework.assignments.length && <ul className="space-y-2">
              {daily.homework.assignments.map(row => <li key={row.assignmentId}>
                <div className="border-b border-border py-3 min-w-0">
                  <p className="font-medium break-words"><bdi dir="auto">{row.materialTitle ?? t("dailyHomeworkUnknownMaterial")}</bdi></p>
                  <p className="text-sm"><time dateTime={row.dueOn}>{row.dueOn}</time>{" · "}
                    {t(row.reason === "SUBMISSION_AWAITING_REVIEW" ? "dailyHomeworkReview"
                      : row.reason === "REVIEW_NEEDS_WORK" ? "dailyHomeworkNeedsWork"
                      : row.reason === "DUE_AWAITING_SUBMISSION" ? "dailyHomeworkAwaiting" : "dailyHomeworkEvidenceLimit")}</p>
                  <Link className="text-primary underline" prefetch={false}
                    href={"/learning?" + new URLSearchParams({dailyHomework:row.assignmentId,dueThrough:daily.date}) + "#daily-homework-focus"}>
                    {t("dailyHomeworkOpen", { material:row.materialTitle ?? t("dailyHomeworkUnknownMaterial"), date:row.dueOn })}
                  </Link>
                </div>
              </li>)}
            </ul>}
            {daily.homework.nextAfter && <Link className="text-primary underline"
              href={"/dashboard?date=" + daily.date + "&homeworkAfter=" + encodeURIComponent(daily.homework.nextAfter) + "#daily-homework"}>
              {t("dailyHomeworkNext")}
            </Link>}
          </>}
      </section>}:null,
    (filters.success && daily)?{id:"daily-rating-review",expanded:daily.ratingReview.status!=="ready"||daily.ratingReview.issues.length>0||daily.ratingReview.truncated,content:<section aria-labelledby="daily-rating-review" className="ccp-attention-section" data-expanded={daily.ratingReview.status!=="ready"||daily.ratingReview.issues.length>0||daily.ratingReview.truncated}>
        <h2 id="daily-rating-review" className="text-lg font-semibold mb-3">{t("dailyRatingHeading")}</h2>
        {daily.ratingReview.status==="workplace_scope_unavailable" ? <p>{t("dailyRatingAllOnly")}</p>
          : daily.ratingReview.status==="unavailable" ? <p role="alert">{t("dailyRatingUnavailable")}</p>
          : <>
            <p className="text-sm text-muted mb-2">{t("dailyRatingRecordedOnly", {date:daily.date})}</p>
            {!daily.ratingReview.issues.length && !daily.ratingReview.truncated && <p>{t("dailyRatingNone")}</p>}
            {!!daily.ratingReview.issues.length && <ul className="space-y-2">
              {daily.ratingReview.issues.map(row => <li key={row.provider+":"+row.reason}>
                <div className="border-b border-border py-3 min-w-0">
                  <p className="font-medium"><bdi dir="ltr">{row.provider==="lichess" ? t("dailyRatingLichess") : t("dailyRatingChessCom")}</bdi></p>
                  <p>{t(row.reason==="PROVIDER_FAILURE" ? "dailyRatingFailure"
                    : row.reason==="PROVIDER_RETRY_RECORDED" ? "dailyRatingRetry" : "dailyRatingDiscarded",{count:row.count})}</p>
                </div>
              </li>)}
            </ul>}
            {daily.ratingReview.truncated && <p>{t("dailyRatingTruncated")}</p>}
          </>}
      </section>}:null,
    (filters.success && daily)?{id:"daily-rating-freshness",expanded:!!ratingFreshness,content:<section aria-labelledby="daily-rating-freshness" className="ccp-attention-section" data-expanded={!!ratingFreshness}>
        <h2 id="daily-rating-freshness" className="text-lg font-semibold mb-3">{t("dailyFreshness.heading")}</h2>
        {!ratingFreshness ? <Link className="text-primary underline" prefetch={false} href={freshnessHref}>
          {t("dailyFreshness.open")}
        </Link> : ratingFreshness.status==="current_day_only" ? <p>{t("dailyFreshness.currentOnly")}</p>
          : ratingFreshness.status==="workplace_scope_unavailable" ? <p>{t("dailyRatingAllOnly")}</p>
          : ratingFreshness.status==="unavailable" ? <p role="alert">{t("dailyFreshness.unavailable")}</p>
          : <>
            <p className="text-sm text-muted mb-2">{t("dailyFreshness.explanation")}</p>
            <ul className="space-y-2">
              {ratingFreshness.providers.map(row=><li key={row.provider}>
                <div className="border-b border-border py-3 min-w-0">
                  <p className="font-medium"><bdi dir="ltr">{row.provider==="lichess"?t("dailyRatingLichess"):t("dailyRatingChessCom")}</bdi></p>
                  {row.status==="unavailable" ? <p>{t("dailyFreshness.unavailable")}</p> : <>
                    <p>{t("dailyFreshness.recent",{count:row.counts.recent})}</p>
                    <p>{t("dailyFreshness.stale",{count:row.counts.stale})}</p>
                    <p>{t("dailyFreshness.noObservation",{count:row.counts.no_observation})}</p>
                    {row.counts.unknown>0&&<p>{t("dailyFreshness.unknown",{count:row.counts.unknown})}</p>}
                    {row.partial&&<p>{t("dailyFreshness.partial")}</p>}
                  </>}
                </div>
              </li>)}
            </ul>
          </>}
      </section>}:null,
    (filters.success && daily && dailyTime)?{id:"day-end-review",expanded:!!closeReview,content:<section aria-labelledby="day-end-review" className="ccp-attention-section" data-expanded={!!closeReview}>
        <h2 id="day-end-review" className="text-lg font-semibold mb-3">{t("dayEndTitle")}</h2>
        {!closeReview ? <Link href={"/dashboard?date=" + daily.date + "&closeReview=1#day-end-review"}
          className="text-primary underline">{t("dayEndOpen")}</Link> : <>
          <p className="mb-2">{t("dayEndExplanation")}</p>
          {closeReview.status === "unavailable" ? <p role="alert">{t("dayEndUnavailable")}</p> : <>
            {!closeReview.sessions.length && !closeReview.truncated && <p>{t("dayEndEmpty")}</p>}
            {!!closeReview.sessions.length && <ul className="space-y-2">
              {closeReview.sessions.map(row => <li key={row.id}>
                <div className="border-b border-border py-3 min-w-0 [overflow-wrap:anywhere]">
                  <p className="font-medium"><bdi dir="auto">{row.title}</bdi></p>
                  <p className="text-sm"><time dateTime={row.starts_at}>{dailyTime.format(new Date(row.starts_at))}</time>
                    {" · "}{row.attendance === "missing" ? t("dailyAttendanceMissing", {count: row.missingCount ?? 0})
                      : t(row.attendance === "marked" ? "dayEndMarked"
                        : row.attendance === "cancellation_review" ? "dayEndCancellation" : "dayEndUnknown")}</p>
                  {row.completionHref ? <Link href={row.completionHref} className="text-primary underline">
                    {t("dailyCloseOpen", {title: row.title})}</Link> : row.scheduleHref ? <Link href={row.scheduleHref}
                    className="text-primary underline">{t("dailyAttendanceOpen", {title: row.title})}</Link> : null}
                </div>
              </li>)}
            </ul>}
            {closeReview.truncated && <p>{t("dayEndTruncated", {count: closeReview.limit})}</p>}
          </>}
          <Link href={"/dashboard?date=" + daily.date + "#day-end-review"}
            className="text-primary underline">{t("dayEndHide")}</Link>
        </>}
      </section>}:null,
    {id:"professional-credit-expiry",expanded:creditExpiryWorkplace!==undefined,content:<section aria-labelledby="professional-credit-expiry" className="ccp-attention-section" data-expanded={creditExpiryWorkplace!==undefined}>
        <h2 id="professional-credit-expiry" className="text-lg font-semibold mb-3">{t("creditExpiryTitle")}</h2>
        {creditExpiryWorkplace === undefined
          ? summary.workplaceId ? <Link href={creditOpenHref} prefetch={false} className="text-primary underline">
            {t("creditExpiryOpen")}</Link> : <p>{t("creditExpiryChooseWorkplace")}</p>
          : <>
            {!creditExpiry ? <p role="alert">{t("creditExpiryUnavailable")}</p> : <>
              <p className="mb-2"><bdi dir="auto">{creditExpiry.workplaceName}</bdi>{" · "}
                {t("creditExpiryWindow",{from:creditExpiry.asOf,to:creditExpiry.through,zone:creditExpiry.timeZone})}</p>
              <p>{t("creditExpiryExplanation")}</p>
              {creditExpiry.status !== "ready" ? <p role="alert">{t(creditExpiry.status === "scope_too_large"
                ? "creditExpiryLimit" : "creditExpiryUnavailable")}</p> : <>
                {!creditExpiry.packages.length && <p>{t("creditExpiryEmpty")}</p>}
                {!!creditExpiry.packages.length && <ul className="space-y-2">
                  {creditExpiry.packages.map(row => <li key={row.packageId}>
                    <div className="border-b border-border py-3 min-w-0 [overflow-wrap:anywhere]">
                      <p className="font-medium"><bdi dir="auto">{row.studentName}</bdi></p>
                      <p>{t("creditExpiryUnits",{count:row.unredeemedUnits,date:row.expiresOn,unit:row.unitKind.replaceAll("_"," ")+(row.unitKind==="monetary_minor_unit"?" "+row.currency:"")})}</p>
                      <Link href={row.learnerHref+"#student-finance"} className="text-primary underline">
                        {t("creditExpiryLearner",{name:row.studentName})}</Link>
                    </div>
                  </li>)}
                </ul>}
                {creditExpiry.truncated && <p>{t("creditExpiryTruncated",{count:creditExpiry.limit})}</p>}
              </>}
            </>}
            <Link href={creditBaseHref+"#professional-credit-expiry"} className="text-primary underline">
              {t("creditExpiryHide")}</Link>
          </>}
      </section>}
  ].filter(item=>item!==null);
  const activeAttention=attentionItems.filter(item=>item.expanded);
  const quietAttention=attentionItems.filter(item=>!item.expanded);
  const slot=(row:AgendaRow)=>({
    id:row.id,start:row.starts_at,zone:row.sessionTimeZone??home?.timeZone??"UTC",
    title:agendaTitle(row),
    minutes:row.duration_minutes,projection:!!row.projection,
  });
  return (<>
    {home&&<WorkspaceStart owner={user.id} scope={summary.workplaceId??"all"} peers={peers}
      upcoming={home.days.flatMap(day=>day.rows).slice(0,10).map(slot)}
      recent={[...home.days.flatMap(day=>day.rows).filter(row=>!row.projection),...home.completed,...home.otherPast].slice(0,10).map(slot)}
      materials={titles}/>}
    <div className="ccp-home-page" data-mobile-detail={mobileDetail}>
      <h1 className="sr-only">{words.overview}</h1>
      {!home&&<Link href="/schedule" className="ccp-quiet-action"><LibraryIcon name="calendar"/>{words.calendar}</Link>}
      <div className="ccp-home-workspace">
      <RouteMasterDetail key={workspaceKey} mobileDetail={mobileDetail} backHref={backHref} masterLabel={words.agenda} detailLabel={t("dailyPrepareHeading")}
      master={<section aria-labelledby="daily-coaching" className="mb-6 min-w-0">
        <h2 id="daily-coaching" className={dailyHeadingClass}>{t("dailyHeading")}</h2>
        {home&&<AdaptiveAgenda model={home} locale={locale} selectedId={typeof prepareTarget==="string"?prepareTarget:undefined}/>}

        <Disclosure className="ccp-disclosure" defaultOpen={rawDate!==undefined} label={<><LibraryIcon name="calendar"/>{t("dailyDate")}</>}>
        <form action="/dashboard" method="get" className="flex flex-wrap items-end gap-3 my-3">
          <label className="grid gap-1">
            {t("dailyDate")}
            <ArkInput name="date" type="date" min="1900-01-01" max="9998-12-31" required
              defaultValue={daily?.date} className="rounded border px-2 py-1" />
          </label>
          <ArkButton type="submit" className="rounded border px-3 py-1">{t("dailyShow")}</ArkButton>
          {rawDate !== undefined && <Link href="/dashboard" className="text-primary underline">{t("dailyReset")}</Link>}
        </form></Disclosure>
        {home?null:!filters.success ? <p role="alert">{t("dailyInvalid")}</p>
          : !daily || !dailyTime ? <p role="alert">{t("dailyUnavailable")}</p>
          : <>
            <p className="text-sm text-muted mb-2">{t("dailyZone", { zone: daily.timeZone })}</p>
            {daily.sessions.length === 0 ? <p>{t("dailyEmpty")}</p> : (
              <ul className="space-y-2">
                {daily.sessions.map(session => (
                  <li key={session.id}>
                    <div className="border-b border-border py-3 min-w-0">
                      <p className="font-medium break-words"><bdi dir="auto">{session.title}</bdi></p>
                      <p className="text-sm text-muted">
                        <time dateTime={session.starts_at}>{dailyTime.format(new Date(session.starts_at))}</time>
                        {" · "}{t("minutes", { count: session.duration_minutes })}
                      </p>
                      <Link className="text-primary underline" href={upcomingHref(filters.data.upcomingAfter,session.id)}>
                        {t("dailyPrepareOpen",{title:session.title})}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {daily.truncated && !filters.data.upcomingAfter &&
              <p className="mt-2">{t("dailyTruncated", {count:daily.limit})}</p>}
            {daily.nextUpcomingAfter && <Link className="text-primary underline"
              href={upcomingHref(daily.nextUpcomingAfter)}>{t("dailyUpcomingNext")}</Link>}
          </>}
        {upcomingAfter!==undefined && <Link className="text-primary underline"
          href={upcomingHref()}>{t("dailyUpcomingFirst")}</Link>}
      </section>}
      detail={preparation && <section aria-labelledby="lesson-preparation" className="mb-6 min-w-0 [overflow-wrap:anywhere]">
        <h2 id="lesson-preparation" className="text-lg font-semibold mb-3">{t("dailyPrepareHeading")}</h2>
        {preparation.kind !== "ready" ? <p role="alert">{t(preparation.kind === "invalid" ? "dailyPrepareInvalid"
          : preparation.kind === "not_found" ? "dailyPrepareNotFound" : "dailyPrepareUnavailable")}</p> : <>
          <h3 className="text-xl font-semibold leading-snug"><Link className="inline-flex min-h-11 items-center gap-2 text-primary" href={"/dashboard?prepareSession="+preparation.data.lesson.id+"#lesson-preparation"}><bdi dir="auto">{t("dailyPrepareOpen",{title:preparation.data.lesson.title})}</bdi><span aria-hidden="true" className="rtl:rotate-180">→</span></Link></h3>
          <p className="text-muted my-2"><bdi>{new Intl.DateTimeFormat(locale,{dateStyle:"full",timeStyle:"short",timeZone:preparation.data.lesson.timeZone}).format(new Date(preparation.data.lesson.startsAt))}</bdi>{" · "}{t("minutes",{count:preparation.data.lesson.durationMinutes})}</p>
          <p className="text-muted mb-3"><bdi>{preparation.data.lesson.timeZone}</bdi></p>
          {preparation.data.handover&&preparation.data.handoverSessionUpdatedAt&&<PreparationHandover key={preparation.data.lesson.id+":"+preparation.data.handoverSessionUpdatedAt} sessionId={preparation.data.lesson.id} updatedAt={preparation.data.handoverSessionUpdatedAt} timeZone={preparation.data.lesson.timeZone} initial={preparation.data.handover} participants={handoverPeople}/>}
          {!preparation.data.history ? <p>{t(preparation.data.status === "roster_not_recorded"
            ? "dailyPrepareUnknownRoster" : "dailyPrepareRosterLimit")}</p> :
            <Disclosure className="ccp-disclosure" defaultOpen={rawDate!==undefined} label={t("dailyPrepareParticipants",{count:preparation.data.participantCount})}>
             <div className="space-y-3">
              <p>{t("dailyPrepareHistory",{from:preparation.data.history.from,to:preparation.data.history.to})}</p>
              <h4 className="font-semibold border-t border-border pt-3">{words.materials}</h4>
              {preparation.data.history.material.status === "not_recorded" && <p>{t("dailyPrepareNoMaterials")}</p>}
              {preparation.data.history.material.status === "truncated" && <p>{t("dailyPrepareLimited")}</p>}
              {preparation.data.history.material.participantsWithoutEvidence !== null &&
                <p>{t("dailyPrepareUnknownCount",{count:preparation.data.history.material.participantsWithoutEvidence})}</p>}
              {!!preparation.data.history.material.entries.length && <ul className="divide-y divide-border">
                {preparation.data.history.material.entries.map(item=><li className="py-2" key={item.sourceId}>
                  <bdi dir="auto">{item.title ?? t("dailyHomeworkUnknownMaterial")}</bdi>{" · "}
                  <span className="text-muted">{t(item.stage === "assigned" ? "dailyPrepareAssigned" : item.stage === "taught"
                    ? "dailyPrepareTaught" : "dailyPrepareCompleted")}{" · "}<bdi>{item.date}</bdi></span>
                </li>)}
              </ul>}
              <h4 className="font-semibold border-t border-border pt-3">{words.evidence}</h4>
              <p>{t("dailyPrepareAssignments",{count:preparation.data.history.assignments.count})}</p>
              <p>{t("dailyPrepareObservations",{count:preparation.data.history.verifiedObservations.count})}</p>
              {preparation.data.trainingGoals && <p>{preparation.data.trainingGoals.status === "ready"
                ? t("dailyPrepareGoals", {planned:preparation.data.trainingGoals.planned,
                  inProgress:preparation.data.trainingGoals.inProgress})
                : t(preparation.data.trainingGoals.status === "limited" ? "dailyPrepareGoalsLimited"
                  : "dailyPrepareGoalsUnavailable")}</p>}
              <p>{t("dailyPrepareNoMastery")}</p>
             </div>
            </Disclosure>}
        </>}
      </section>}/>
      </div>
      {home&&!home.next&&<div className="ccp-home-history"><RecentTeaching model={home} locale={locale}/></div>}
      {activeAttention.length>0?<><h2 className="text-xl font-semibold mb-3">{words.attention}</h2><div className="ccp-home-attention">{activeAttention.map(item=><div key={item.id}>{item.content}</div>)}</div></>:
        filters.success&&daily?<section className="coach-quiet-line" aria-label={words.attention}><LibraryIcon name="check"/><p>{words.attentionClear}</p></section>:null}
      {quietAttention.length>0&&<Disclosure className="ccp-disclosure ccp-quiet-reviews mb-6" defaultOpen={rawDate!==undefined} label={<><LibraryIcon name="completed"/>{v("review")}</>}>
        <div className="ccp-home-attention">{quietAttention.map(item=><div key={item.id}>{item.content}</div>)}</div>
      </Disclosure>}
      {home&&home.next&&<div className="ccp-home-history"><RecentTeaching model={home} locale={locale}/></div>}
      <Disclosure className="ccp-disclosure mt-6" label={<><LibraryIcon name="adjust"/>{v("administration")}</>}>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-8 mb-6 min-w-0 border-t border-border pt-4">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <div className="text-sm text-muted">{t("activeStudents")}</div>
          <div className="text-lg font-semibold mt-1">{summary.studentCount}</div>
          <Link href="/students" className="text-sm text-primary hover:underline">{t("manageStudents")}</Link>
        </div>
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <Link href="/schedule" className="block rounded-sm hover:underline focus-visible:outline-2"
            aria-label={t("openWorkplaceSchedule",{count:summary.scopedWorkplaceCount})}>
            <div className="text-sm text-muted">{t("workplaces")}</div>
            <div className="text-lg font-semibold mt-1">{summary.scopedWorkplaceCount}</div>
          </Link>
          <Link href="/coaching#manage-workplaces" className="text-sm text-primary hover:underline">{t("manageWorkplaces")}</Link>
        </div>
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <div className="text-sm text-muted">{t("classGroups")}</div>
          <div className="text-lg font-semibold mt-1">{summary.groupCount}</div>
          <Link href="/coaching#manage-workplaces" className="text-sm text-primary hover:underline">{t("viewClasses")}</Link>
        </div>
      </div>

      <section>
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="text-lg font-semibold">{t("studentsSection")}</h2>
          <Link href="/students" className="text-sm text-primary hover:underline">{t("viewAll")}</Link>
        </div>
        {!students.length ? (
          <AddStudentDialog empty returnHref="/students"/>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0">
            {peers.map((student,index) => (
              <Card key={student.id} padding="sm" className="min-w-0 [overflow-wrap:anywhere]">
                <RecordLink rank={index+2} student={{row:student,peers}} href={`/students/${student.id}`} className="font-semibold text-primary hover:underline [overflow-wrap:anywhere]"><bdi dir="auto">{student.name}</bdi></RecordLink>
                {student.level && <p className="text-xs text-muted mt-1">{student.level}</p>}
              </Card>
            ))}
          </div>
        )}
      </section>
      <div className="mt-8">
        <Link href="/learning" className="text-primary hover:underline font-medium">
          {t("reviewLearning")}
        </Link>
      </div>
      </Disclosure>
    </div>
  </>);
}
