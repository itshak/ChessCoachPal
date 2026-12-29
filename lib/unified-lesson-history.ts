/** Recording is a read-only projection of the canonical schedule, never a new
 * persisted status or a claim about attendance, delivery, or compensation. */
export function lessonRecordingStatus(status:string,startsAt:string,durationMinutes:number,nowMs:number){
 const start=Date.parse(startsAt);
 return status==="scheduled"&&Number.isFinite(start)&&Number.isFinite(durationMinutes)&&durationMinutes>0&&start+durationMinutes*60_000<=nowMs
  ?"awaiting_recording":status;
}
/** Exact instructor time is an interval union across canonical sessions.
 * Group roster size never multiplies a teacher's actual minutes.
 */
export type LessonTimelineItem={
 id:string;kind:"coaching";title:string;timeZone:string;startsAt:string;durationMinutes:number;
 status:string;recordingStatus:string;supersededBySessionId?:string;studentIds:string[];workplaceId:string|null;
 delivered:boolean;booked:boolean;
 actualStartsAt:string|null;actualDurationMinutes:number|null;
};
export function unionMinutes(input:LessonTimelineItem[],flag:"booked"|"delivered"){
 const intervals=input.filter(item=>item[flag]).map(item=>{
  const start=Date.parse(flag==="booked"?item.startsAt:item.actualStartsAt??"");
  const duration=flag==="booked"?item.durationMinutes:item.actualDurationMinutes;
  const end=duration===null?NaN:start+duration*60_000;
  return {start,end};
 }).filter(item=>Number.isFinite(item.start)&&Number.isFinite(item.end)&&item.end>item.start)
  .sort((a,b)=>a.start-b.start||a.end-b.end);
 let lastStart:number|null=null,lastEnd=0,minutes=0;
 for(const range of intervals){
  if(lastStart===null){lastStart=range.start;lastEnd=range.end;continue;}
  if(range.start<=lastEnd){lastEnd=Math.max(lastEnd,range.end);continue;}
  minutes+=(lastEnd-lastStart)/60_000;
  lastStart=range.start;lastEnd=range.end;
 }
 if(lastStart!==null)minutes+=(lastEnd-lastStart)/60_000;
 return Math.round(minutes);
}
