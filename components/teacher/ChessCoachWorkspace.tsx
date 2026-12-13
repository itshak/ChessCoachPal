"use client";

import {Disclosure} from "@/components/ui/disclosure";
import {ArkButton,ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {LocalizedUiError} from "@/i18n/api-error";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import {useTranslations,useLocale} from "next-intl";
import Link from "next/link";
import {RecordDialog} from "@/components/ui/record-dialog";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {Button} from "@/components/ui/button";
import {WorkspaceViews} from "@/components/ui/workspace-views";
import type {GroupMemberRow} from "@/lib/group-membership";
import { workplaceLocalToUtc } from "@/lib/coaching-time";
import {WorkplaceMembershipEndPanel} from "@/components/teacher/WorkplaceMembershipEndPanel";

type Workplace = { id: string; name: string; timezone: string; currency: string; locale: string; policy: Record<string, unknown>; updated_at:string; cancellation_window_hours:number|null; operational_type:string|null; coaching_contact_id:string|null; coaching_notes:string };
type Student = { id: string; name: string; level: string | null; updated_at:string };
type Group = { id: string; name: string; workplace_id: string; updated_at:string };
type Session = {
  id: string; title: string; starts_at: string; duration_minutes: number; updated_at: string;
  workplace_id: string; group_id: string | null; student_id: string | null;
  sessionTimeZone:string;
  lesson_note: string; studentArchived?:boolean|null; status: "scheduled" | "completed" | "cancelled";
};
type Roster = { student_id: string; students: { name: string } | { name: string }[] };
type Attendance = {
  student_id: string; status: "unmarked" | "present" | "absent" | "late" | "excused" | "student_cancelled" | "teacher_cancelled";
  note: string; updated_at:string|null;session_updated_at:string;
};
type RosterPreview = {
  sessionId:string;updatedAt:string;studentIds:string[];
};
type RosterAudit = {
  id:string;createdAt:string;reason:string;
  previousStudentIds:string[];correctedStudentIds:string[];removedAttendanceCount:number;
};
type Result<T> = { ok?: boolean; data?: T; error?: { code: string; message?: string } };
type AttendanceStatus = Extract<Attendance["status"], "present"|"absent"|"late"|"excused">;

const field = "w-full min-w-0 max-w-full rounded-lg border border-border bg-surface p-2 text-foreground";
const button = "rounded-lg bg-primary px-4 py-2 text-white font-semibold disabled:opacity-50";
const panel = "min-w-0 max-w-full rounded-xl border border-border bg-surface p-5 space-y-3 [overflow-wrap:anywhere]";
const createActionClass=(empty:boolean)=>empty?"ccp-empty-create":"ccp-create-trigger";
const attendanceStatuses: AttendanceStatus[] = ["present", "absent", "late", "excused"];

async function operation<T>(action: string, values: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch("/api/agent/v1", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...values }),
    cache: "no-store",
  });
  const result = (await response.json()) as Result<T>;
  if (!response.ok || !result.ok) {
    throw Object.assign(new Error(result.error?.message ?? result.error?.code ?? "Operation failed"),
      {code:result.error?.code});
  }
  return result.data as T;
}

function rosterName(row: Roster) {
  const student = Array.isArray(row.students) ? row.students[0] : row.students;
  return student?.name ?? row.student_id;
}

export function ChessCoachWorkspace({initialWorkplaceId}:{initialWorkplaceId?:string|null}) {
  const t=useTranslations("coaching");
  const lang=useLocale();
  const common=useTranslations("common"),views=useTranslations("workspaceViews");
  const confirm=useConfirm();
  const [createKind,setCreateKind]=useState<"workplace"|"student"|"group"|null>(null);
  const workplaceTrigger=useRef<HTMLButtonElement>(null),studentTrigger=useRef<HTMLButtonElement>(null),groupTrigger=useRef<HTMLButtonElement>(null);
  const toUserError=useLocalizedApiError();
  const [workplaces, setWorkplaces] = useState<Workplace[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [studentSearch, setStudentSearch] = useState("");
  const [activeStudentSearch, setActiveStudentSearch] = useState("");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [workplaceName, setWorkplaceName] = useState("");
  const [groupName, setGroupName] = useState("");
  const [timezone, setTimezone] = useState("Asia/Jerusalem");
  const [currency, setCurrency] = useState("ILS");
  const [locale, setLocale] = useState("en");
  const [editWorkplaceName, setEditWorkplaceName] = useState("");
  const [editTimezone, setEditTimezone] = useState("UTC");
  const [editCurrency, setEditCurrency] = useState("USD");
  const [editLocale, setEditLocale] = useState("en");
  const [editWorkplacePolicy, setEditWorkplacePolicy] = useState("{}");
  const [newCancellationWindow, setNewCancellationWindow] = useState("");
  const [editCancellationWindow, setEditCancellationWindow] = useState("");
  const [operationalType,setOperationalType]=useState("");
  const [coachingNotes,setCoachingNotes]=useState("");
  const [coachingContactId,setCoachingContactId]=useState("");
  const [contactOptions,setContactOptions]=useState<{id:string;displayName:string;status:string}[]>([]);
  const [contactsReady,setContactsReady]=useState(false);
  useEffect(()=>{
    let active=true;
    fetch("/api/contacts",{cache:"no-store"}).then(async r=>{
      if(!r.ok)throw Error("Contacts unavailable");
      const rows=await r.json();
      if(!Array.isArray(rows))throw Error("Invalid contacts");
      if(active){setContactOptions(rows);setContactsReady(true);}
    }).catch(()=>{if(active)setContactsReady(false);});
    return ()=>{active=false;};
  },[]);
  const createNoticeHint=useId(),editNoticeHint=useId();
  const noticeHours=(value:string)=>value===""?null:Number(value);
  const [newStudentName, setNewStudentName] = useState("");
  const [newStudentLevel, setNewStudentLevel] = useState("");
  const [editStudentId, setEditStudentId] = useState("");
  const [editStudentName, setEditStudentName] = useState("");
  const [editStudentLevel, setEditStudentLevel] = useState("");
  const [workplaceStudentId, setWorkplaceStudentId] = useState("");
  const [enrolledIds, setEnrolledIds] = useState<string[]>([]);
  const [editGroupName, setEditGroupName] = useState("");
  const [groupMembers, setGroupMembers] = useState<GroupMemberRow[]>([]);
  const [groupStartsOn,setGroupStartsOn]=useState("");
  const [groupEndsOn,setGroupEndsOn]=useState("");
  const [groupClose,setGroupClose]=useState<{membershipId:string;mode:"end"|"cancel";endsOn:string;reason:string}|null>(null);
  const groupMutationRef=useRef<{signature:string;id:string}|null>(null);
  const workplaceJoinRef=useRef<{signature:string;id:string}|null>(null);
  function groupKey(payload:Record<string,unknown>){
    const signature=JSON.stringify(payload);
    if(groupMutationRef.current?.signature!==signature)groupMutationRef.current={signature,id:crypto.randomUUID()};
    return groupMutationRef.current.id;
  }
  const [groupMembersId, setGroupMembersId] = useState("");
  const workplaceHeadingRef = useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if (window.location.hash === "#manage-workplaces") {
      const heading=workplaceHeadingRef.current;
      const frame=requestAnimationFrame(()=>{heading?.scrollIntoView({block:"start"});heading?.focus({preventScroll:true});});
      return()=>cancelAnimationFrame(frame);
    }
  },[]);
  const groupLoadRef = useRef(0);
  const [workplaceId, setWorkplaceId] = useState(initialWorkplaceId??"");
  const [groupId, setGroupId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [mode, setMode] = useState<"group" | "private" | "ad_hoc">("group");
  const [adHocIds,setAdHocIds]=useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [lessonNote, setLessonNote] = useState("");
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [sessionQuery,setSessionQuery]=useState("");
  const historyText=useTranslations("lessonHistory");
  const [editSessionTitle, setEditSessionTitle] = useState("");
  const [editSessionNote, setEditSessionNote] = useState("");
  const requestRef = useRef<{ signature: string; id: string } | null>(null);
  const [roster, setRoster] = useState<Roster[]>([]);
  const [rosterSessionId, setRosterSessionId] = useState("");
  const [rosterCandidates,setRosterCandidates]=useState<Student[]>([]);
  const [rosterEditIds,setRosterEditIds]=useState<string[]>([]);
  const [rosterRevision,setRosterRevision]=useState("");
  const [rosterReason,setRosterReason]=useState("");
  const [rosterSearch,setRosterSearch]=useState("");
  const [rosterConfirmed,setRosterConfirmed]=useState(false);
  const [rosterAudit,setRosterAudit]=useState<RosterAudit[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    // Workplace context must remain usable even if an unrelated roster,
    // student search, or session request fails. Load the selector independently.
    const w = await operation<Workplace[]>("workplaces.list");
    setWorkplaces(w);
    setWorkplaceId(old=>{
      if(initialWorkplaceId&&w.some(item=>item.id===initialWorkplaceId))
        return initialWorkplaceId;
      return old&&w.some(item=>item.id===old)?old:w[0]?.id??"";
    });
    const [g, s, l] = await Promise.allSettled([
      operation<Group[]>("groups.list"),
      operation<Student[]>("students.search", { query: activeStudentSearch }),
      operation<Session[]>("sessions.list"),
    ]);
    if(g.status==="fulfilled")setGroups(g.value);
    if(s.status==="fulfilled")setStudents(s.value);
    if(l.status==="fulfilled")setSessions(l.value);
    const failed=[g,s,l].find(result=>result.status==="rejected");
    if(failed?.status==="rejected")throw failed.reason;
  }, [activeStudentSearch,initialWorkplaceId]);

  useEffect(()=>{
    if(initialWorkplaceId&&workplaces.some(w=>w.id===initialWorkplaceId))
      setWorkplaceId(initialWorkplaceId);
  },[initialWorkplaceId,workplaces]);

  useEffect(() => {
    void refresh().catch(e => setError(toUserError(e,t("operationFailed"))));
  }, [refresh,t,toUserError]);

  useEffect(() => {
    let active = true;
    setRoster([]);
    setAttendance([]);
    setRosterSessionId("");
    setRosterEditIds([]);setRosterRevision("");setRosterReason("");
    setRosterConfirmed(false);setRosterAudit([]);
    if (selectedSessionId) {
      void Promise.all([
        operation<Roster[]>("sessions.participants", { sessionId: selectedSessionId }),
        operation<Attendance[]>("attendance.list", { sessionId: selectedSessionId }),
        fetch("/api/coaching/sessions/"+encodeURIComponent(selectedSessionId)+"/roster",
          {cache:"no-store"}).then(async response=>{
          if(!response.ok)throw new LocalizedUiError(t("rosterReadFailed"));
          return await response.json() as RosterPreview;
        }),
        fetch("/api/students?limit=1000",{cache:"no-store"}).then(async response=>{
          if(!response.ok)throw new LocalizedUiError(t("studentRosterLoadFailed"));
          const result=await response.json() as {students:Student[]};
          return result.students;
        }),
      ]).then(([people,marks,preview,candidates])=>{
        if(active){
          setRoster(people);setAttendance(marks);
          setRosterSessionId(selectedSessionId);
          setRosterEditIds(preview.studentIds);
          setRosterRevision(preview.updatedAt);
          setRosterCandidates(candidates);
        }
      }).catch(e=>{if(active)setError(toUserError(e,t("operationFailed")));});
    }
    return () => { active = false; };
  }, [selectedSessionId,t,toUserError]);

  async function perform(work: () => Promise<unknown>, success: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      await work();
      await refresh();
      setNotice(success);
    } catch (e) {
      setError(toUserError(e,t("operationFailed")));
    } finally {
      setBusy(false);
    }
  }

  const createDirty=createKind==="workplace"?Boolean(workplaceName||newCancellationWindow||timezone!=="Asia/Jerusalem"||currency!=="ILS"||locale!=="en"):createKind==="student"?Boolean(newStudentName||newStudentLevel):Boolean(groupName);
  async function closeCreate(){
    if(busy||createDirty&&!await confirm({message:views("leaveDraft")}))return;
    setCreateKind(null);setError("");
    if(createKind==="workplace"){setWorkplaceName("");setNewCancellationWindow("");setTimezone("Asia/Jerusalem");setCurrency("ILS");setLocale("en");}
    if(createKind==="student"){setNewStudentName("");setNewStudentLevel("");}
    if(createKind==="group")setGroupName("");
  }
  function beginCreate(kind:"workplace"|"student"|"group"){
    setError("");setNotice("");setCreateKind(kind);
  }

  async function addWorkplace(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await perform(async () => {
      await operation("workplaces.create", { name: workplaceName.trim(), timezone, currency, locale,
        cancellationWindowHours:noticeHours(newCancellationWindow) });
      setWorkplaceName("");
      setNewCancellationWindow("");setCreateKind(null);
    }, t("workplaceCreated"));
  }

  async function updateWorkplace(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const current=workplaces.find(workplace=>workplace.id===workplaceId);
    if(!current){setError(t("reloadWorkplace"));return;}
    await perform(async () => {
      let policy: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(editWorkplacePolicy);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new LocalizedUiError(t("policyMustBeObject"));
        }
        policy = parsed as Record<string, unknown>;
      } catch {
        throw new LocalizedUiError(t("invalidWorkplacePolicy"));
      }
      await operation("workplaces.update", {
        workplaceId, name: editWorkplaceName.trim(), timezone: editTimezone,
        currency: editCurrency, locale: editLocale, policy,
        cancellationWindowHours:noticeHours(editCancellationWindow),
        operationalType:operationalType.trim()||null,coachingNotes,
        ...(contactsReady&&coachingContactId!==(current.coaching_contact_id??"")?{coachingContactId:coachingContactId||null}:{}),
        expectedUpdatedAt:current.updated_at,idempotencyKey:crypto.randomUUID(),
      });
    }, t("workplaceSaved"));
  }

  async function addStudent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await perform(async () => {
      await operation("students.create", { name: newStudentName.trim(), level: newStudentLevel.trim() || null });
      setNewStudentName(""); setNewStudentLevel("");setCreateKind(null);
    }, t("studentCreated"));
  }

  async function updateStudent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const selected=students.find(student=>student.id===editStudentId);
    if(!selected){setError(t("selectCurrentLearner"));return;}
    await perform(() => operation("students.update", {
      studentId: editStudentId, name: editStudentName.trim(), level: editStudentLevel.trim() || null,
      expectedUpdatedAt:selected.updated_at,idempotencyKey:crypto.randomUUID(),
    }), t("studentSaved"));
  }

  async function reloadEnrollments(id: string) {
    if (!id) { setEnrolledIds([]); return; }
    const rows = await operation<{ student_id: string }[]>("workplaces.enrollments", { workplaceId: id });
    setEnrolledIds(rows.map(r => r.student_id));
  }

  async function enrollWorkplace(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await perform(async () => {
      const signature=JSON.stringify([workplaceId,workplaceStudentId]);
      if(workplaceJoinRef.current?.signature!==signature)
        workplaceJoinRef.current={signature,id:crypto.randomUUID()};
      await operation("workplaces.enroll", { workplaceId, studentId: workplaceStudentId,idempotencyKey:workplaceJoinRef.current.id });
      await reloadEnrollments(workplaceId);
      workplaceJoinRef.current=null;
    }, t("workplaceEnrollmentSaved"));
  }

  async function closeGroupMembership(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const member=groupMembersId===groupId&&groupMembers.find(m=>m.id===groupClose?.membershipId);
    if(!member||!groupClose)return;
    if(!await confirm({message:t("confirmGroupClose",{name:rosterName(member)})}))return;
    const input={membershipId:member.id,expectedRevision:member.revision,mode:groupClose.mode,
      endsOn:groupClose.mode==="end"?groupClose.endsOn:null,reason:groupClose.reason.trim(),confirmed:true};
    await perform(async()=>{
      await operation("groups.unenroll",{...input,idempotencyKey:groupKey(input)});
      groupMutationRef.current=null;
      await reloadGroupMembers(groupId);
    },t("groupStudentRemoved"));
  }

  async function reloadGroupMembers(id: string) {
    const request = ++groupLoadRef.current;
    setGroupMembers([]);
    setGroupClose(null);
    setGroupMembersId("");
    if (!id) return;
    const people = await operation<GroupMemberRow[]>("groups.members", { groupId: id,includeHistory:true });
    if (request === groupLoadRef.current) {
      setGroupMembers(people);
      setGroupMembersId(id);
    }
  }

  async function updateGroup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const current=groups.find(group=>group.id===groupId&&group.workplace_id===workplaceId);
    if(!current){setError(t("reloadGroup"));return;}
    await perform(() => operation("groups.update", {
      groupId, workplaceId, name: editGroupName.trim(),
      expectedUpdatedAt:current.updated_at,idempotencyKey:crypto.randomUUID(),
    }), t("groupSaved"));
  }

  async function addGroup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await perform(async () => {
      await operation("groups.create", { name: groupName.trim(), workplaceId });
      setGroupName("");setCreateKind(null);
    }, t("groupCreated"));
  }

  async function enroll(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!groupStartsOn||!groupId||!studentId)return;
    if(!await confirm({message:t("confirmGroupJoin",{date:groupStartsOn})}))return;
    const input={groupId,studentId,startsOn:groupStartsOn,endsOn:groupEndsOn||null,confirmed:true};
    await perform(async () => {
      await operation("groups.enroll", {...input,idempotencyKey:groupKey(input)});
      groupMutationRef.current=null;
      await reloadGroupMembers(groupId);
    }, t("studentEnrolled"));
  }

  async function schedule(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!start || (mode === "group" ? !groupId : mode === "private" ? !studentId : adHocIds.length<2)) {
      setError(t("chooseLessonRoster")); return;
    }
    const zone = workplaces.find(w => w.id === workplaceId)?.timezone ?? "UTC";
    let startsAt: string;
    try { startsAt = workplaceLocalToUtc(start, zone); }
    catch (e) { setError(toUserError(e,t("invalidLessonTime"))); return; }
    const payload = {
      workplaceId, groupId: mode === "group" ? groupId : undefined,
      studentId: mode === "private" ? studentId : undefined,
      studentIds: mode === "ad_hoc" ? [...adHocIds].sort() : undefined,
      title: title.trim(), startsAt, durationMinutes, lessonNote,
    };
    const signature = JSON.stringify(payload);
    if (requestRef.current?.signature !== signature) {
      requestRef.current = { signature, id: crypto.randomUUID() };
    }
    await perform(async () => {
      const created = mode==="ad_hoc"
        ? (await operation<{session:Session}>("sessions.createAdHoc",{
          workplaceId,studentIds:payload.studentIds,title:payload.title,startsAt,durationMinutes,lessonNote,
          idempotencyKey:requestRef.current!.id,confirmed:true,
        })).session
        : (await operation<{session:Session}>("sessions.create",{
          workplaceId,groupId:payload.groupId??null,studentId:payload.studentId??null,adHocStudents:null,
          title:payload.title,startsAt,durationMinutes,lessonNote,location:null,durationResolution:"specified",
          idempotencyKey:requestRef.current!.id,confirmed:true,
        })).session;
      requestRef.current = null;
      setSelectedSessionId(created.id);
      setTitle(""); setLessonNote(""); setStart(""); setAdHocIds([]);
    }, t("lessonCreatedFrozen"));
  }

  async function updateSession(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const current=sessions.find(s=>s.id===selectedSessionId);
    if(!current)return;
    await perform(() => operation("sessions.update", {
      sessionId:current.id,changes:{title:editSessionTitle.trim(),lessonNote:editSessionNote},attendance:[],
      expectedUpdatedAt:current.updated_at,idempotencyKey:crypto.randomUUID(),confirmed:true,
    }),t("sessionChangesSaved"));
  }

  async function correctHistoricalRoster(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(!selectedSessionId||!rosterRevision||!rosterConfirmed)return;
    const url="/api/coaching/sessions/"+encodeURIComponent(selectedSessionId)+"/roster";
    await perform(async()=>{
      const response=await fetch(url,{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          studentIds:rosterEditIds,expectedUpdatedAt:rosterRevision,
          reason:rosterReason.trim(),idempotencyKey:crypto.randomUUID(),
          confirmed:true,
        }),
      });
      const outcome=await response.json() as {error?:string};
      if(!response.ok)throw new Error(outcome.error??t("rosterCorrectionFailed"));
      const [preview,people,marks]=await Promise.all([
        fetch(url,{cache:"no-store"}).then(async r=>{
          if(!r.ok)throw new LocalizedUiError(t("rosterReloadFailed"));
          return await r.json() as RosterPreview;
        }),
        operation<Roster[]>("sessions.participants",{sessionId:selectedSessionId}),
        operation<Attendance[]>("attendance.list",{sessionId:selectedSessionId}),
      ]);
      setRosterEditIds(preview.studentIds);setRosterRevision(preview.updatedAt);
      setRoster(people);setAttendance(marks);setRosterSessionId(selectedSessionId);
      setRosterReason("");setRosterConfirmed(false);setRosterAudit([]);
    },t("rosterCorrectedAudited"));
  }

  async function loadRosterAudit(){
    if(!selectedSessionId)return;
    setError("");
    try{
      const response=await fetch("/api/coaching/sessions/"+
        encodeURIComponent(selectedSessionId)+"/roster?revisions=true",
        {cache:"no-store"});
      if(!response.ok)throw new LocalizedUiError(t("correctionHistoryFailed"));
      const body=await response.json() as {corrections:RosterAudit[]};
      setRosterAudit(body.corrections);
    }catch(e){setError(toUserError(e,t("correctionHistoryFailed")));}
  }

  async function record(student: string, status: AttendanceStatus, note: string) {
    const reviewed=attendance.find(a=>a.student_id===student);
    if(!reviewed||rosterSessionId!==selectedSessionId||["student_cancelled","teacher_cancelled"].includes(reviewed.status))return;
    if(["present","late"].includes(reviewed.status)&&["absent","excused"].includes(status)&&
      !await confirm({message:t("attendanceClearActualConfirm")}))return;
    await perform(async () => {
      await operation("attendance.record", {
        sessionId: selectedSessionId, studentId: student, status, note,
        expectedUpdatedAt:reviewed.updated_at,expectedSessionUpdatedAt:reviewed.session_updated_at,
        idempotencyKey:crypto.randomUUID(),confirmed:true,noticeAt:null,cancelReason:"",
        // Omitted actual fields preserve recorded delivery and duration.

      });
      setAttendance(await operation<Attendance[]>("attendance.list", { sessionId: selectedSessionId }));
    }, t("attendanceSavedNotice"));
  }

  const localGroups = groups.filter(g => g.workplace_id === workplaceId);
  const localSessions = sessions.filter(s => s.workplace_id === workplaceId);
  const displayedSessions=localSessions.filter(item=>item.title.toLocaleLowerCase(lang).includes(sessionQuery.trim().toLocaleLowerCase(lang)));
  const session = localSessions.find(s => s.id === selectedSessionId);
  const [openedAt]=useState(()=>Date.now());
  const historicalArchivedSession=Boolean(session?.studentArchived===true&&Date.parse(session.starts_at)<openedAt);
  const activeWorkplace = workplaces.find(w => w.id === workplaceId);
  const sessionWorkplace = workplaces.find(w => w.id === session?.workplace_id);
  const bookedMinutes = localSessions.reduce((sum, item) =>
    sum + (item.status === "cancelled" ? 0 : item.duration_minutes), 0);

  useEffect(() => {
    const w = workplaces.find(item => item.id === workplaceId);
    if (w) {
      setEditWorkplaceName(w.name); setEditTimezone(w.timezone);
      setEditCurrency(w.currency); setEditLocale(w.locale);
      setEditWorkplacePolicy(JSON.stringify(w.policy ?? {}, null, 2));
      setEditCancellationWindow(w.cancellation_window_hours==null?"":String(w.cancellation_window_hours));
      setOperationalType(w.operational_type??"");setCoachingNotes(w.coaching_notes??"");setCoachingContactId(w.coaching_contact_id??"");
    }
    void reloadEnrollments(workplaceId).catch(e => setError(toUserError(e,t("operationFailed"))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workplaceId, workplaces]);

  useEffect(() => {
    const s = students.find(item => item.id === editStudentId);
    setEditStudentName(s?.name ?? "");
    setEditStudentLevel(s?.level ?? "");
  }, [editStudentId, students]);

  useEffect(() => {
    const g = groups.find(item => item.id === groupId && item.workplace_id === workplaceId);
    setEditGroupName(g?.name ?? "");
    void reloadGroupMembers(g?.id ?? "").catch(e => setError(toUserError(e,t("operationFailed"))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, groups, workplaceId]);

  useEffect(() => {
    if (!session) return;
    setEditSessionTitle(session.title); setEditSessionNote(session.lesson_note);
  }, [session, workplaces]);

  return (
    <div className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
      <div>
        <h2 className="text-2xl font-bold">{t("heading")}</h2>
        <p className="text-sm text-muted mt-1">
          {t("workspaceIntro")}
        </p>
        <p className="text-sm mt-2">
          <Link href="/students" className="text-primary underline">{t("fullRecords")}</Link>
        </p>
      </div>
      {error && !createKind && <div role="alert" className="rounded-lg border border-red-500 p-3 text-sm">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-border p-3 text-sm">{notice}</div>}
      <label className="block text-sm max-w-lg">{t("activeWorkplace")}
        <ArkSelect data-testid="coaching-workplace-select" className={field} value={workplaceId} onValueChange={selectedValue=>{
          setWorkplaceId(selectedValue); setGroupId(""); setSelectedSessionId("");
        }}>
          {workplaces.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </ArkSelect>
      </label>
      <p className="text-sm text-muted">{t("bookedTime",{count:bookedMinutes})}</p>
      <WorkspaceViews label={t("heading")} views={[
        {id:"admin-workplaces",label:t("workplaces"),aliases:["manage-workplaces","manage-workplaces-heading"],content:<section id="manage-workplaces" aria-labelledby="manage-workplaces-heading" className={panel}>
          <h2 ref={workplaceHeadingRef} id="manage-workplaces-heading" tabIndex={-1}
            className="text-lg font-semibold focus-visible:outline-2 focus-visible:outline-primary">{t("workplaces")}</h2>
          <ul className="text-sm space-y-1 [overflow-wrap:anywhere]">
            {workplaces.map(w => <li key={w.id}><bdi dir="auto">{w.name}</bdi> · <span dir="ltr">{w.timezone}</span> · <span dir="ltr">{w.currency}</span></li>)}
          </ul>
          <RecordDialog open={createKind==="workplace"} title={t("createWorkplace")} dirty={createDirty} busy={busy} onClose={closeCreate}
            finalFocusEl={()=>workplaceTrigger.current}
            trigger={<Button type="button" ref={workplaceTrigger} data-testid="admin-create-workplace" aria-haspopup="dialog" className={createActionClass(workplaces.length===0)} disabled={busy} onClick={()=>beginCreate("workplace")}><span aria-hidden="true" className="ccp-create-plus">+</span>{t("createWorkplace")}</Button>}>
            <form onSubmit={addWorkplace} className="ccp-record-form">
            <label className="block text-sm">{t("newWorkplaceName")}
              <ArkInput className={field} value={workplaceName} maxLength={120}
                onChange={e => setWorkplaceName(e.target.value)} required />
            </label>
            <label className="block text-sm">{t("timezone")}
              <ArkInput className={field} value={timezone} onChange={e => setTimezone(e.target.value)}
                maxLength={80} required />
            </label>
            <label className="block text-sm">{t("currency")}
              <ArkInput className={field} value={currency} maxLength={3}
                onChange={e => setCurrency(e.target.value.toUpperCase())} required pattern="[A-Z]{3}" />
            </label>
            <label className="block text-sm">{t("locale")}
              <ArkInput className={field} value={locale} onChange={e => setLocale(e.target.value)} required />
            </label>
            <label className="block text-sm">{t("workplaceMakeupNoticeHours")}
              <ArkInput className={field} type="number" min={0} max={8760} step={1} dir="ltr" aria-describedby={createNoticeHint}
                value={newCancellationWindow} onChange={e=>setNewCancellationWindow(e.target.value)} />
            </label>
            <p id={createNoticeHint} className="text-xs text-muted">{t("workplaceMakeupNoticeHelp")}</p>
            {error&&<p role="alert" className="text-sm text-error">{error}</p>}
            <div className="ccp-record-dialog-actions"><Button type="button" variant="secondary" disabled={busy} onClick={closeCreate}>{common("cancel")}</Button><Button type="submit" disabled={busy}>{t("createWorkplace")}</Button></div>
          </form>
          </RecordDialog>
          {activeWorkplace && <form onSubmit={updateWorkplace} className="space-y-2 border-t border-border pt-3">
            <h3 className="font-semibold">{t("editWorkplace")}</h3>
            <label className="block text-sm">{t("editWorkplaceName")}
              <ArkInput className={field} value={editWorkplaceName} onChange={e => setEditWorkplaceName(e.target.value)} required maxLength={120} />
            </label>
            <label className="block text-sm">{t("editWorkplaceTimezone")}
              <ArkInput className={field} value={editTimezone} onChange={e => setEditTimezone(e.target.value)} required />
            </label>
            <label className="block text-sm">{t("editWorkplaceCurrency")}
              <ArkInput className={field} value={editCurrency} onChange={e => setEditCurrency(e.target.value.toUpperCase())} maxLength={3} required pattern="[A-Z]{3}" />
            </label>
            <label className="block text-sm">{t("editWorkplaceLocale")}
              <ArkInput className={field} value={editLocale} onChange={e => setEditLocale(e.target.value)} required />
            </label>
            <label className="block text-sm">{t("workplaceMakeupNoticeHours")}
              <ArkInput className={field} type="number" min={0} max={8760} step={1} dir="ltr" aria-describedby={editNoticeHint}
                value={editCancellationWindow} onChange={e=>setEditCancellationWindow(e.target.value)} />
            </label>
            <p id={editNoticeHint} className="text-xs text-muted">{t("workplaceMakeupNoticeHelp")}</p>
            <label className="block text-sm">{t("workplaceOperationalType")}
              <ArkInput className={field} value={operationalType} maxLength={80} onChange={e=>setOperationalType(e.target.value)} />
            </label>
            <label className="block text-sm">{t("workplaceCoachingContact")}
              <ArkSelect className={field} value={coachingContactId} disabled={!contactsReady} onValueChange={selectedValue=>setCoachingContactId(selectedValue)}>
                <option value="">{t("workplaceNoContact")}</option>
                {coachingContactId&&!contactOptions.some(c=>c.id===coachingContactId)&&<option value={coachingContactId}>{t("workplaceCurrentContact")}</option>}
                {contactOptions.filter(c=>c.status==="active"||c.id===coachingContactId).map(c=><option key={c.id} value={c.id}>{c.displayName}</option>)}
              </ArkSelect>
            </label>
            <label className="block text-sm">{t("workplaceCoachingNotes")}
              <ArkTextarea className={field} rows={3} maxLength={5000} value={coachingNotes} onChange={e=>setCoachingNotes(e.target.value)} />
            </label>
            <label className="block text-sm">{t("workplacePolicy")}
              <ArkTextarea className={field} rows={4} value={editWorkplacePolicy}
                onChange={e => setEditWorkplacePolicy(e.target.value)} spellCheck={false} />
            </label>
            <ArkButton className={button} disabled={busy}>{t("saveWorkplace")}</ArkButton>
          </form>}
        </section>},
        {id:"admin-students",label:t("students"),content:<section className={panel}>
          <h2 className="text-lg font-semibold">{t("students")}</h2>
          <form className="space-y-2" onSubmit={e => {
            e.preventDefault();
            setActiveStudentSearch(studentSearch.trim());
          }}>
            <label className="block text-sm">{t("findStudent")}
              <ArkInput className={field} value={studentSearch}
                onChange={e => setStudentSearch(e.target.value)} maxLength={80} />
            </label>
            <div className="flex flex-wrap gap-2">
              <ArkButton className={button} type="submit">{t("searchStudents")}</ArkButton>
              <ArkButton className="rounded-lg border border-border px-4 py-2" type="button"
                onClick={() => { setStudentSearch(""); setActiveStudentSearch(""); }}>{t("clearSearch")}</ArkButton>
            </div>
            {activeStudentSearch && <p className="text-xs text-muted">{t("filteringStudents",{query:activeStudentSearch})}</p>}
          </form>
          <RecordDialog open={createKind==="student"} title={t("createStudent")} dirty={createDirty} busy={busy} onClose={closeCreate}
            finalFocusEl={()=>studentTrigger.current}
            trigger={<Button type="button" ref={studentTrigger} data-testid="admin-create-student" aria-haspopup="dialog" className={createActionClass(students.length===0&&!activeStudentSearch)} disabled={busy} onClick={()=>beginCreate("student")}><span aria-hidden="true" className="ccp-create-plus">+</span>{t("createStudent")}</Button>}>
            <form onSubmit={addStudent} className="ccp-record-form">
            <label className="block text-sm">{t("newStudentName")}
              <ArkInput className={field} value={newStudentName} onChange={e => setNewStudentName(e.target.value)} required maxLength={120} />
            </label>
            <label className="block text-sm">{t("newStudentLevel")}
              <ArkInput className={field} value={newStudentLevel} onChange={e => setNewStudentLevel(e.target.value)} maxLength={120} placeholder={t("beginner")} />
            </label>
            {error&&<p role="alert" className="text-sm text-error">{error}</p>}
            <div className="ccp-record-dialog-actions"><Button type="button" variant="secondary" disabled={busy} onClick={closeCreate}>{common("cancel")}</Button><Button type="submit" disabled={busy}>{t("createStudent")}</Button></div>
          </form>
          </RecordDialog>
          <form onSubmit={updateStudent} className="space-y-2 border-t border-border pt-3">
            <label className="block text-sm">{t("studentToEdit")}
              <ArkSelect className={field} value={editStudentId} onValueChange={selectedValue=>setEditStudentId(selectedValue)} required>
                <option value="">{t("chooseStudent")}</option>
                {students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </ArkSelect>
            </label>
            <label className="block text-sm">{t("editStudentName")}
              <ArkInput className={field} value={editStudentName} onChange={e => setEditStudentName(e.target.value)} required />
            </label>
            <label className="block text-sm">{t("editStudentLevel")}
              <ArkInput className={field} value={editStudentLevel} onChange={e => setEditStudentLevel(e.target.value)} maxLength={120} />
            </label>
            <ArkButton className={button} disabled={busy || !editStudentId}>{t("saveStudent")}</ArkButton>
          </form>
          <form onSubmit={enrollWorkplace} className="space-y-2 border-t border-border pt-3">
            <h3 className="font-semibold">{t("enrollInWorkplace")}</h3>
            <label className="block text-sm">{t("studentForWorkplace")}
              <ArkSelect className={field} value={workplaceStudentId} onValueChange={selectedValue=>setWorkplaceStudentId(selectedValue)} required>
                <option value="">{t("chooseStudent")}</option>
                {students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </ArkSelect>
            </label>
            <ArkButton className={button} disabled={busy || !workplaceId}>{t("enrollWorkplaceButton")}</ArkButton>
          </form>
          <p className="text-sm text-muted">{t("enrolledWorkplace",{count:enrolledIds.length})}</p>
          {workplaceId&&<WorkplaceMembershipEndPanel
            key={workplaceId} workplaceId={workplaceId} students={students}
            enrolledIds={enrolledIds} groups={groups} onEnded={refresh}/>}

        </section>},
        {id:"admin-groups",label:t("classGroups"),content:<section className={panel}>
          <h2 className="text-lg font-semibold">{t("classGroups")}</h2>
           <ul className="text-sm space-y-1">
            {localGroups.map(g => <li key={g.id}>{g.name}</li>)}
          </ul>
          <RecordDialog open={createKind==="group"} title={t("createClassGroup")} dirty={createDirty} busy={busy} onClose={closeCreate}
            finalFocusEl={()=>groupTrigger.current}
            trigger={<Button type="button" ref={groupTrigger} data-testid="admin-create-group" aria-haspopup="dialog" className={createActionClass(localGroups.length===0)} disabled={busy || !workplaceId} onClick={()=>beginCreate("group")}><span aria-hidden="true" className="ccp-create-plus">+</span>{t("createClassGroup")}</Button>}>
            <form onSubmit={addGroup} className="ccp-record-form">
            <label className="block text-sm">{t("newGroupName")}
              <ArkInput className={field} maxLength={120} value={groupName}
                onChange={e => setGroupName(e.target.value)} required />
            </label>
            {error&&<p role="alert" className="text-sm text-error">{error}</p>}
            <div className="ccp-record-dialog-actions"><Button type="button" variant="secondary" disabled={busy} onClick={closeCreate}>{common("cancel")}</Button><Button type="submit" disabled={busy || !workplaceId}>{t("createClassGroup")}</Button></div>
          </form>
          </RecordDialog>
          <form onSubmit={updateGroup} className="space-y-2 border-t border-border pt-3">
            <label className="block text-sm">{t("groupToEdit")}
              <ArkSelect className={field} value={groupId} onValueChange={selectedValue=>setGroupId(selectedValue)} required>
                <option value="">{t("chooseGroup")}</option>
                {localGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </ArkSelect>
            </label>
            <label className="block text-sm">{t("editGroupName")}
              <ArkInput className={field} value={editGroupName} onChange={e => setEditGroupName(e.target.value)} required />
            </label>
            <ArkButton className={button} disabled={busy || !groupId}>{t("saveGroup")}</ArkButton>
          </form>
          <form onSubmit={enroll} className="space-y-2 pt-3 border-t border-border">
            <h3 className="font-semibold">{t("enrollStudent")}</h3>
            <label className="block text-sm">{t("groupToEnroll")}
              <ArkSelect className={field} value={groupId} onValueChange={selectedValue=>setGroupId(selectedValue)} required>
                <option value="">{t("selectGroup")}</option>
                {localGroups.map(g => <option value={g.id} key={g.id}>{g.name}</option>)}
              </ArkSelect>
            </label>
            <label className="block text-sm">{t("studentToEnroll")}
              <ArkSelect className={field} value={studentId} onValueChange={selectedValue=>setStudentId(selectedValue)} required>
                <option value="">{t("selectStudent")}</option>
                {students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </ArkSelect>
            </label>
            <p className="text-sm text-muted">{t("groupMembershipParent")}</p>
            <label className="block text-sm">{t("groupMembershipStart")}
              <ArkInput type="date" className={field} value={groupStartsOn} onChange={e=>setGroupStartsOn(e.target.value)} required/>
            </label>
            <label className="block text-sm">{t("groupMembershipEnd")}
              <ArkInput type="date" className={field} min={groupStartsOn||undefined} value={groupEndsOn} onChange={e=>setGroupEndsOn(e.target.value)}/>
            </label>
            <ArkButton className={button} disabled={busy||!groupId||!studentId||!groupStartsOn}>{t("enrollButton")}</ArkButton>
          </form>
          {groupId && <div className="border-t border-border pt-3 text-sm">
            <h3 className="font-semibold">{t("groupMembershipHistory")}</h3>
            {groupMembersId !== groupId && <p>{t("loadingGroupRoster")}</p>}
            <ul className="space-y-2">{(groupMembersId === groupId ? groupMembers : []).map(m=>{
              const canCancel=!m.start_date_unknown&&!!m.starts_on&&m.starts_on>=m.asOf;
              const ended=!!m.ends_on&&m.ends_on<m.asOf;
              return <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                <div><p>{rosterName(m)}</p><p className="text-muted">{m.starts_on??t("groupUnknownStart")} — {m.ends_on??t("groupNoEnd")}</p>
                <p>{t(m.cancelled_at?"groupCancelled":ended?"groupEnded":m.effectiveOnDate?"groupActive":"groupFuture")}</p></div>
                {!m.cancelled_at&&!ended&&<ArkButton type="button" className="rounded border border-border px-2 py-1 text-sm" disabled={busy}
                  onClick={()=>setGroupClose({membershipId:m.id,mode:canCancel?"cancel":"end",endsOn:m.asOf,reason:""})}>{t("groupReviewClose")}</ArkButton>}
              </li>;
            })}</ul>
            {groupMembersId === groupId && !groupMembers.length && <p>{t("noStudentsYet")}</p>}
            {groupClose&&groupMembersId===groupId&&groupMembers.some(m=>m.id===groupClose.membershipId)&&<form onSubmit={closeGroupMembership} className="space-y-2 rounded border border-border p-3">
              <p className="font-semibold">{rosterName(groupMembers.find(m=>m.id===groupClose.membershipId)!)}</p>
              <p className="text-muted">{t("groupCloseHelp")}</p>
              <label className="block">{t("groupCloseMode")}
                <ArkSelect className={field} value={groupClose.mode} onValueChange={selectedValue=>setGroupClose(old=>old?{...old,mode:selectedValue as "end"|"cancel"}:null)}>
                  <option value="end">{t("groupEndMode")}</option>
                  {groupMembers.some(m=>m.id===groupClose.membershipId&&!m.start_date_unknown&&!!m.starts_on&&m.starts_on>=m.asOf)&&<option value="cancel">{t("groupCancelMode")}</option>}
                </ArkSelect>
              </label>
              {groupClose.mode==="end"&&<label className="block">{t("groupMembershipEnd")}
                <ArkInput type="date" className={field} required value={groupClose.endsOn} onChange={e=>setGroupClose(old=>old?{...old,endsOn:e.target.value}:null)}/>
              </label>}
              <label className="block">{t("groupCloseReason")}
                <ArkTextarea className={field} minLength={8} maxLength={1000} required value={groupClose.reason} onChange={e=>setGroupClose(old=>old?{...old,reason:e.target.value}:null)}/>
              </label>
              <div className="flex gap-2"><ArkButton className={button} disabled={busy||groupClose.reason.trim().length<8}>{t("groupReviewClose")}</ArkButton><ArkButton type="button" disabled={busy} onClick={()=>setGroupClose(null)}>{common("cancel")}</ArkButton></div>
            </form>}
          </div>}
        </section>},
        {id:"admin-schedule",label:t("scheduleLesson"),content:<section className={panel}>
          <h2 className="text-lg font-semibold">{t("scheduleLesson")}</h2>
          <form className="space-y-2" onSubmit={schedule}>
            <label className="block text-sm">{t("lessonType")}
              <ArkSelect className={field} value={mode} onValueChange={selectedValue=>setMode(selectedValue as "group" | "private" | "ad_hoc")}>
                <option value="group">{t("groupOption")}</option><option value="private">{t("privateStudent")}</option>
                <option value="ad_hoc">{t("adhocOption")}</option>
              </ArkSelect>
            </label>
            {mode === "group" ?
              <label className="block text-sm">{t("sessionGroup")}
                <ArkSelect className={field} value={groupId} onValueChange={selectedValue=>setGroupId(selectedValue)} required>
                  <option value="">{t("selectGroup")}</option>
                  {localGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </ArkSelect>
              </label> : mode==="ad_hoc" ?
              <fieldset className="space-y-1 rounded-lg border border-border p-3">
                <legend className="text-sm font-medium">{t("chooseMulti")}</legend>
                {students.filter(st=>enrolledIds.includes(st.id)).map(st=><label key={st.id} className="flex items-center gap-2 text-sm">
                  <ArkInput type="checkbox" checked={adHocIds.includes(st.id)}
                    onChange={e=>setAdHocIds(old=>e.target.checked ?
                      [...new Set([...old,st.id])].slice(0,50) : old.filter(id=>id!==st.id))} />
                  {st.name}
                </label>)}
                <p className="text-xs text-muted">{t("adhocSelected",{count:adHocIds.length})}</p>
              </fieldset> :
              <label className="block text-sm">{t("privateStudent")}
                <ArkSelect className={field} value={studentId} onValueChange={selectedValue=>setStudentId(selectedValue)} required>
                  <option value="">{t("selectStudent")}</option>
                  {students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </ArkSelect>
              </label>}
            <label className="block text-sm">{t("topicTitle")}
              <ArkInput className={field} maxLength={160} value={title}
                onChange={e => setTitle(e.target.value)} required placeholder={t("topicPlaceholder")} />
            </label>
            <label className="block text-sm">{t("localDateTime")}
              <ArkInput className={field} type="datetime-local" value={start} onChange={e => setStart(e.target.value)} required />
            </label>
            <label className="block text-sm">{t("duration")}
              <ArkInput className={field} type="number" min={15} max={480} value={durationMinutes}
                onChange={e => setDurationMinutes(Number(e.target.value))} required />
            </label>
            <label className="block text-sm">{t("teachingNote")}
              <ArkTextarea className={field} value={lessonNote} maxLength={10000}
                onChange={e => setLessonNote(e.target.value)} rows={3}
                placeholder={t("notePlaceholder")} />
            </label>
            <ArkButton className={button} disabled={busy || !workplaceId}>{t("createLesson")}</ArkButton>
            <p className="text-xs text-muted">{t("localTimezoneWarning",{zone:activeWorkplace?.timezone ?? "UTC"})}</p>
          </form>
        </section>},
        {id:"admin-sessions",label:t("sessionAttendance"),aliases:["coaching-session-timeline"],content:<div className="space-y-4"><section className={panel} aria-labelledby="coaching-session-timeline">
        <h2 id="coaching-session-timeline" className="text-lg font-semibold">{t("sessionTimeline")}</h2>
        <label className="block text-sm">{historyText("loadedSearch")}
          <ArkInput type="search" dir="auto" value={sessionQuery} onChange={e=>setSessionQuery(e.target.value)} className={field}/>
        </label>
        {displayedSessions.length ? (
          <ol className="space-y-2">
            {displayedSessions.map(item => (
              <li key={item.id}>
                <ArkButton type="button" className="w-full min-h-11 rounded-lg border border-border p-3 text-start text-[15px]"
                  aria-current={selectedSessionId === item.id ? "true" : undefined}
                  onClick={() => setSelectedSessionId(item.id)}>
                  <time dateTime={item.starts_at}>{new Date(item.starts_at).toLocaleString(lang, {
                    timeZone: item.sessionTimeZone,
                  })}</time> · <bdi dir="auto">{item.title}</bdi> · {t(item.status)} · {t("minuteCount",{count:item.duration_minutes})}
                </ArkButton>
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-muted">{t("emptySessions")}</p>}
      </section>
<section className={panel}>
          <h2 className="text-lg font-semibold">{t("sessionAttendance")}</h2>
          <label className="block text-sm">{t("lessonOption")}
            <ArkSelect className={field} value={selectedSessionId}
              onValueChange={selectedValue=>setSelectedSessionId(selectedValue)}>
              <option value="">{t("chooseLesson")}</option>
              {localSessions.map(s => <option key={s.id} value={s.id}>
                {new Date(s.starts_at).toLocaleString(lang, { timeZone: s.sessionTimeZone })} — {s.title} ({s.status})
              </option>)}
            </ArkSelect>
          </label>
          {session && <p className="text-sm text-muted">
            <bdi dir="auto">{sessionWorkplace?.name}</bdi> · {t("minuteCount",{count:session.duration_minutes})} · <bdi dir="auto">{session.sessionTimeZone}</bdi>
            {session.lesson_note && !historicalArchivedSession && <> · {session.lesson_note}</>}
          </p>}
          {!session && <p className="text-sm text-muted">{t("selectSessionHint")}</p>}
          {session&&historicalArchivedSession&&<div className="space-y-2 border-y border-border py-3">
            <p className="text-sm">{t("archivedHistoricalEdits")}</p>
            {session.lesson_note&&<Disclosure triggerClassName="cursor-pointer text-sm" label={<>{t("archivedHistoricalSummary")}</>}>
              <p className="whitespace-pre-wrap break-words text-sm">{session.lesson_note}</p>
            </Disclosure>}
            <Link href={"/schedule?session="+encodeURIComponent(session.id)+"#lesson-notes-"+session.id}
              className="text-primary underline">{t("archivedHistoricalNotes")}</Link>
          </div>}
          {session && !historicalArchivedSession && <form onSubmit={updateSession} className="space-y-2 border-y border-border py-3">
            <h3 className="font-semibold">{t("editSession")}</h3>
            <label className="block text-sm">{t("editSessionTitle")}
              <ArkInput className={field} value={editSessionTitle} onChange={e => setEditSessionTitle(e.target.value)} required maxLength={160} />
            </label>
            <label className="block text-sm">{t("sharedNote")}
              <ArkTextarea className={field} value={editSessionNote} onChange={e => setEditSessionNote(e.target.value)} maxLength={10000} rows={3} />
            </label>
            <Link href="/schedule" className="text-primary underline text-sm">{t("rescheduleLocal")}</Link>
            <p className="text-xs text-muted">{t("finishHint")}</p>
            <ArkButton className={button} disabled={busy}>{t("saveSession")}</ArkButton>
          </form>}
          {session && rosterRevision && <form onSubmit={correctHistoricalRoster}
            className="space-y-3 border-y border-border py-4">
            <h3 className="font-semibold">{t("correctRoster")}</h3>
            <p className="text-xs text-muted">{t("correctionCaution")}</p>
            <label className="block text-sm">{t("findLearner")}
              <ArkInput className={field} value={rosterSearch}
                placeholder={t("searchByName")} onChange={e=>setRosterSearch(e.target.value)}/>
            </label>
            <div className="max-h-44 overflow-y-auto rounded-lg border border-border p-2 space-y-1"
              role="group" aria-label={t("rosterAria")}>
              {rosterCandidates.filter(s=>rosterEditIds.includes(s.id)||
                s.name.toLocaleLowerCase().includes(rosterSearch.toLocaleLowerCase()))
                .slice(0,80).map(s=><label key={s.id}
                className="flex items-center gap-2 text-sm px-1 py-1">
                <ArkInput type="checkbox" checked={rosterEditIds.includes(s.id)}
                  onChange={e=>setRosterEditIds(current=>e.target.checked
                    ? [...current,s.id] : current.filter(id=>id!==s.id))}/>
                <span>{s.name}</span>
              </label>)}
            </div>
            <p className="text-xs text-muted">{t("rosterSelected",{count:rosterEditIds.length})}</p>
            <label className="block text-sm">{t("reasonCorrection")}
              <ArkTextarea className={field} value={rosterReason}
                onChange={e=>setRosterReason(e.target.value)}
                placeholder={t("correctionPlaceholder")}
                minLength={8} maxLength={1000} required rows={2}/>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <ArkInput type="checkbox" checked={rosterConfirmed}
                onChange={e=>setRosterConfirmed(e.target.checked)}/>
              <span>{t("correctionConfirmation")}</span>
            </label>
            <ArkButton className={button} disabled={busy||!rosterRevision||
              !rosterConfirmed||rosterReason.trim().length<8||rosterEditIds.length===0}>
              {t("confirmCorrection")}
            </ArkButton>
            <div>
              <ArkButton type="button" className="text-sm text-primary underline"
                onClick={()=>void loadRosterAudit()}>{t("viewCorrectionHistory")}</ArkButton>
              {rosterAudit.map(entry=><p key={entry.id} className="text-xs text-muted mt-1">
                {new Date(entry.createdAt).toLocaleString(lang,{timeZone:timezone})} — {entry.reason}
                {" · "}{entry.previousStudentIds.length} → {entry.correctedStudentIds.length}
                {" · "}{t("removedAttendanceAudited",{count:entry.removedAttendanceCount})}
              </p>)}
            </div>
          </form>}
          {session && roster.length === 0 &&
            <p className="text-sm text-muted">{t("noParticipants")}</p>}
          {session && rosterSessionId === selectedSessionId && roster.map(person => {
            const marked = attendance.find(a => a.student_id === person.student_id);
            return <AttendanceRow key={selectedSessionId+":"+person.student_id+":"+(marked?.status??"")+":"+(marked?.note??"")}
              name={rosterName(person)} existing={marked} busy={busy}
              onSave={(status, note) => record(person.student_id, status, note)} />;
          })}
        </section></div>}
      ]}/>
    </div>
  );
}

function AttendanceRow({ name, existing, busy, onSave }: {
  name: string;
  existing?: Attendance;
  busy: boolean;
  onSave: (status: AttendanceStatus, note: string) => void;
}) {
  const [status, setStatus] = useState<AttendanceStatus|"">(existing&&attendanceStatuses.includes(existing.status as AttendanceStatus)?existing.status as AttendanceStatus:"");
  const [note, setNote] = useState(existing?.note ?? "");
  const t=useTranslations("coaching");
  if(existing&&["student_cancelled","teacher_cancelled"].includes(existing.status))
    return <div className="rounded-lg border border-border p-3 space-y-2"><div className="font-medium">{name}</div><p>{t("attendanceCancellationReview")}</p></div>;
  return <div className="rounded-lg border border-border p-3 space-y-2">
    <div className="font-medium">{name}</div>
    <label className="block text-sm">{t("attendance")}
      <ArkSelect className={field} value={status}
        onValueChange={selectedValue=>setStatus(selectedValue as AttendanceStatus|"")}>
        <option value="">{t("attendanceChooseExplicit")}</option>
        {attendanceStatuses.map(s => <option key={s} value={s}>{t(s)}</option>)}
      </ArkSelect>
    </label>
    <label className="block text-sm">{t("studentNote")}
      <ArkInput className={field} value={note} maxLength={5000}
        onChange={e => setNote(e.target.value)} />
    </label>
    <ArkButton className={button} disabled={busy||!status} onClick={() => {if(status)onSave(status,note);}}>
      {existing && existing.status !== "unmarked" ? t("updateAttendance") : t("recordAttendance")}
    </ArkButton>
  </div>;
}
