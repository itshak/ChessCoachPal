/** Source dates are civil dates; only compare actual instants when both entries supply one.
 * Date-only evidence must not acquire a fabricated time of day. */
export type JournalTimelineKey={id:string;kind:"lesson"|"material"|"progress"|"private"|"goal";date:string;recordedAt?:string};
export function compareJournalTimeline(a:JournalTimelineKey,b:JournalTimelineKey):number {
 return b.date.localeCompare(a.date)||a.kind.localeCompare(b.kind)||
  (a.recordedAt&&b.recordedAt?Date.parse(b.recordedAt)-Date.parse(a.recordedAt):0)||
  a.id.localeCompare(b.id);
}


export type GoalHistoryRow={id:string;field_name:string;previous_value:unknown;created_at:string};
export type HistoricalGoal={id:string;date:string;recordedAt:string;body:string};
/** Project the replaced value, never the current goal or a guessed start date. */
export function projectHistoricalGoals(rows:GoalHistoryRow[],timeZone:string):HistoricalGoal[]{
 const format=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone});
 return [...new Map(rows.flatMap(row=>{
  if(row.field_name!=="chess_goals"||typeof row.previous_value!=="string"||!row.previous_value.trim()||!Number.isFinite(Date.parse(row.created_at)))return [];
  return [[row.id,{id:row.id,date:format.format(new Date(row.created_at)),recordedAt:row.created_at,body:row.previous_value}] as const];
 })).values()];
}
