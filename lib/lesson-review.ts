type Roster={sessionId:string;updatedAt:string;status:string;participants:{studentId:string}[]};
type Mark={student_id:string;updated_at:string|null};
type Decision={studentId:string;expectedUpdatedAt:string|null;status:string};

/** Match identities independently of display order. A missing row is distinct
 * from an explicit, unmarked register row whose revision is null. */
export function matchesLessonReview(current:Roster & {attendance:Mark[]},review:Roster,choices:Decision[]){
 const ids=new Set(review.participants.map(p=>p.studentId));
 if(current.sessionId!==review.sessionId||current.updatedAt!==review.updatedAt||
    current.status!=="scheduled"||review.status!=="scheduled"||!ids.size||
    ids.size!==review.participants.length)return false;
 const marks=new Map(current.attendance.map(row=>[row.student_id,row.updated_at]));
 return [current.participants.map(p=>p.studentId),current.attendance.map(row=>row.student_id),choices.map(d=>d.studentId)]
  .every(keys=>keys.length===ids.size&&new Set(keys).size===ids.size&&keys.every(id=>ids.has(id)))&&
  choices.every(d=>["present","absent","late","excused"].includes(d.status)&&marks.get(d.studentId)===d.expectedUpdatedAt);
}
