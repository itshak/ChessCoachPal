/** A calendar date has no clock or zone. Never shift it through the device zone. */
export function DayStamp({date,locale,today=false}:{date:string;locale:string;today?:boolean}){
 const value=new Date(date+"T12:00:00Z");
 const part=(options:Intl.DateTimeFormatOptions)=>value.toLocaleDateString(locale,{...options,timeZone:"UTC"});
 return <time dateTime={date} className="coach-stamp" data-today={today} aria-label={part({dateStyle:"full"})}>
  <span>{part({month:"short"})}</span><strong>{part({day:"numeric"})}</strong><small>{part({weekday:"short"})}</small>
 </time>;
}
