export type CoverageStage="assigned"|"taught"|"completed";
type Claim={material_id:string;student_id:string;stage:string;occurred_on:string;voided_at:string|null;session_id:string|null};
export type Coverage=Record<string,Record<string,CoverageStage>>;

/** A plan link never counts. Repeated claims for a learner contribute at most
 * once. An assignment cannot replace an earlier record of actual teaching. */
export function preparationCoverage(rows:Claim[],students:string[],sessionId:string,through:string):Coverage {
 const roster=new Set(students),result:Coverage={};
 const priority={assigned:1,taught:2,completed:3};
 for(const row of rows){
  if(row.voided_at||row.session_id===sessionId||row.occurred_on>through||!roster.has(row.student_id))continue;
  if(row.stage!=="taught"&&row.stage!=="completed"&&row.stage!=="assigned")continue;
  const claims=result[row.material_id]??={};
  const old=claims[row.student_id];
  if(!old||priority[old]<priority[row.stage])claims[row.student_id]=row.stage;
 }
 return result;
}
