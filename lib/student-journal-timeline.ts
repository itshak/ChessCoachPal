/** Source dates are civil dates; only compare actual instants when both entries supply one.
 * Date-only evidence must not acquire a fabricated time of day. */
export type JournalTimelineKey={id:string;kind:"lesson"|"material"|"progress"|"private"|"goal";date:string;recordedAt?:string};
export function compareJournalTimeline(a:JournalTimelineKey,b:JournalTimelineKey):number {
 return b.date.localeCompare(a.date)||a.kind.localeCompare(b.kind)||
  (a.recordedAt&&b.recordedAt?Date.parse(b.recordedAt)-Date.parse(a.recordedAt):0)||
  (a.kind==="private"||a.kind==="goal"?b.id.localeCompare(a.id):a.id.localeCompare(b.id));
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

/** Each unfinished source is ordered newest first. Only advance the sources
 * at the newest boundary. Within a split day, include the known prefix of
 * the first unfinished kind. Later kinds wait for its remaining rows. */
export function journalWindow<T extends JournalTimelineKey>(sorted:T[],limit:number,
 boundaries:Partial<Record<"material"|"goal"|"private",string>>){
 const dates=Object.values(boundaries);
 const boundary=dates.sort().at(-1);
 const pending=Object.keys(boundaries).filter(key=>boundaries[key as keyof typeof boundaries]===boundary).sort();
 const ready=boundary?sorted.filter(row=>row.date>boundary||
  (row.date===boundary&&row.kind.localeCompare(pending[0])<=0)):sorted;
 const buffered=ready.length>limit;
 const advance=buffered?[]:pending;
 return {entries:ready.slice(0,limit),buffered,advance};
}
