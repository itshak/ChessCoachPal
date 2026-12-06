type AttendanceDecision = {student_id:string;status:string};
export type AttendanceAffiliation = {student_id:string;decision:AttendanceDecision|AttendanceDecision[]|null};
/** Only the frozen roster is authoritative. PostgREST may expose a
 * unique child FK as an object or an array; neither means a missing row
 * if the nested relationship itself is unavailable. */
export function summarizeFrozenAttendance(roster:AttendanceAffiliation[]){
  const decisions:AttendanceDecision[]=[];
  const seen=new Set<string>();
  for(const participant of roster){
    if(seen.has(participant.student_id)||participant.decision===undefined)
      throw new Error("Daily attendance evidence inconsistent");
    seen.add(participant.student_id);
    const rows=participant.decision===null?[]:Array.isArray(participant.decision)?participant.decision:[participant.decision];
    if(rows.length>1||rows.some(row=>row.student_id!==participant.student_id||!["present","late","absent","excused","student_cancelled","teacher_cancelled"].includes(row.status)))
      throw new Error("Daily attendance evidence inconsistent");
    decisions.push(...rows);
  }
  return {decisions,missingCount:roster.length-decisions.length,
    hasCancellation:decisions.some(row=>row.status==="student_cancelled"||row.status==="teacher_cancelled")};
}
