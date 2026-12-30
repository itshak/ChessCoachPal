import {cache} from "react";
import {CompactEmptyState} from "@/components/ui/compact-empty-state";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import "./directory.css";
import {teacherRenderAuth,teacherRenderWorkplaceContext} from "@/lib/server/teacher-render-context";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import Link from "next/link";
import {getTranslations} from "next-intl/server";
import {StudentLink} from "./InstantStudent";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {StudentDirectoryScroll} from "./StudentDirectoryScroll";
import {StudentInitials} from "@/components/teacher/StudentInitials";
import { InlineStudentCreate } from "@/components/teacher/InlineStudentCreate";
import {teacherStudentsRoster} from "@/lib/server/student-profile-service";
import {
  loadAccountEntitlementSummary,
  reachedStudentCapacity,
} from "@/lib/server/entitlements";

interface StudentListRow {
  id: string;
  name: string;
  level: string | null;
  birthdate: string | null;
  archived_at: string | null;
  created_at: string;
  name_aliases?: string[] | null;
  strength:number|null;
  strengthSummary?:{effectiveStrength:number|null;mode:string};
  lichess_rating:number|null;
  chesscom_rating:number|null;
  chess_ratings:unknown;
}

// Also started by profile renders while the inspector reads its own data.
// React scopes this promise to one authenticated server render.
export const directoryData=cache(async(showArchived:boolean,query:string)=>{
  const {db:supabase,user}=await teacherRenderAuth();
  if(!user)throw new Error("Student directory requires teacher authentication");
  // The roster opts into selected workplace context; global identity
  // choosers keep their existing unscoped list.
  // Oversized scoped rosters fail visibly instead of truncating.
  const entitlementPromise=loadAccountEntitlementSummary(supabase).catch(()=>null);
  const students: StudentListRow[] = [];
  const pageSize = 500;
  const maxRows = 20_000;
  let rosterError: string | null = null;
  // Keep one effective selection across all pages in this render.
  let workplaceId:string|null=null;
  const [t,context]=await Promise.all([
    getTranslations("students"),teacherRenderWorkplaceContext().catch(()=>null),
  ]);
  if(context)workplaceId=context.selectedWorkplaceId;
  else rosterError=t("rosterLoadFailed");
  for (let offset = 0; !rosterError&&offset <= maxRows; offset += pageSize) {
    try{
      const page=await teacherStudentsRoster(supabase,user.id,{
        workplaceId,archivedOnly:showArchived,query,offset,limit:pageSize,
      });
      if(offset+page.students.length>maxRows||page.nextOffset!==null&&page.nextOffset>=maxRows){
        rosterError=t("rosterTooLarge");
        break;
      }
      students.push(...page.students as unknown as StudentListRow[]);
      if(page.nextOffset===null)break;
    }catch{
      rosterError=t("rosterLoadFailed");
      break;
    }
  }
  // Contacts are managed independently on each student profile. A student
  // does not need a household/guardian, and no household grants portal rights.
  if(rosterError)students.length=0;

  const [entitlements, tHosted] = await Promise.all([
    entitlementPromise,
    getTranslations("hosted"),
  ]);
  return {students,workplaceId,rosterError,entitlements,tHosted};
});

export async function StudentDirectory({
  searchParams, selectedId,
}: {
  searchParams: Promise<{ show?: string; q?: string; add?: string }>;
  selectedId?: string;
}) {
  const {user}=await teacherRenderAuth();

  if (!user) return null;

  const params = await searchParams;
  const showArchived = params.show === "archived";
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const filterHref = (archived: boolean) => {
    const q = new URLSearchParams();
    if (archived) q.set("show", "archived");
    if (query) q.set("q", query);
    return "/students" + (q.size ? "?" + q.toString() : "");
  };
  const clearHref=showArchived ? "/students?show=archived" : "/students";
  const detailHref = (id: string) => filterHref(showArchived).replace("/students", `/students/${id}`);
  const [t,common,{students,workplaceId,rosterError,entitlements,tHosted}]=await Promise.all([
    getTranslations("students"),getTranslations("common"),directoryData(showArchived,query),
  ]);
  const limit = entitlements ? reachedStudentCapacity(entitlements) : null;
  const emptyIcon=showArchived?"archived":"people";

  return (
    <div className="sd-directory">
      <InlineStudentCreate heading={<>
        {selectedId?<h2 className="sr-only">{t("title")}</h2>:<h1 className="sr-only">{t("title")}</h1>}
        <form action="/students" method="get" role="search" className="sd-find">
          {showArchived&&<ArkInput type="hidden" name="show" value="archived"/>}
          <ArkButton type="submit" title={common("search")} aria-label={common("search")}><LibraryIcon name="search"/></ArkButton>
          <ArkInput name="q" type="search" aria-label={t("search")} placeholder={t("search")} aria-keyshortcuts="Alt+Shift+F" key={query} defaultValue={query} maxLength={80} dir="auto"/>
          {query&&<Link href={clearHref} aria-label={common("cancel")} title={common("cancel")}>
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m6 6 12 12m0-12L6 18"/></svg>
          </Link>}
        </form>
        <Link href={filterHref(!showArchived)} className="sd-archive" data-archived={showArchived}
          title={t(showArchived?"showActive":"showArchived")} aria-label={t(showArchived?"showActive":"showArchived")}>
          {showArchived?<LibraryIcon name="people"/>:<LibraryIcon name="archived"/>}
        </Link>
      </>} returnHref={filterHref(showArchived)} initialOpen={params.add==="1"}>
        {showArchived&&<p className="sd-archive-status"><LibraryIcon name="archived"/>{t("archivedTag")}</p>}
      {selectedId&&!rosterError&&!students.some(student=>student.id===selectedId)&&<p role="status" className="mb-3 text-sm text-muted">{t("selectedOutsideRoster")}</p>}
      {!entitlements && <p role="status" className="mb-4 text-sm">{t("capacityUnavailable")}</p>}
      {entitlements && limit !== null && (
        <p role="status" className="mb-4 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          {tHosted("activeStudents", { count: entitlements.activeStudentCount, limit })}
        </p>
      )}
      {rosterError && <p role="alert" className="mb-4 text-sm text-error">{rosterError}</p>}

      </InlineStudentCreate>
      <div className="min-w-0">
        <div className="min-w-0">
          {rosterError ? null : !students.length ? (
            <CompactEmptyState icon={emptyIcon} message={query?common("noResults"):showArchived?t("noArchived"):t("noStudents")}/>
          ) : (
            <StudentDirectoryScroll ownerId={user.id} scopeKey={JSON.stringify([workplaceId,showArchived,query])}>
            <div className="sd-rows">
              {students.map((student) => {
                const automatic=student.strengthSummary?.mode==="auto";
                const strength=workspaceSchemaCandidateEnabled()?student.strengthSummary?.effectiveStrength??null:student.strength;
                return (
                  <StudentLink key={student.id} href={detailHref(student.id)}
                    row={{id:student.id,name:student.name,level:student.level,archived:!!student.archived_at,
                      strength,automatic,lichess:student.lichess_rating,chesscom:student.chesscom_rating,ratings:student.chess_ratings}}>
                    <StudentInitials name={student.name}/>
                    <strong><bdi dir="auto">{student.name}</bdi>
                      {student.archived_at&&<span className="sr-only"> {t("archivedTag")}</span>}
                    </strong>
                    <LibraryIcon name="next"/>
                  </StudentLink>
                );
              })}
            </div>
            </StudentDirectoryScroll>
          )}
        </div>


      </div>
    </div>
  );
}
