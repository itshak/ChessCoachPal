/** Civil-date presentation only. Never changes calendar/query ranges. */
export function calendarDateRangeLabel(locale:string,start:string,end:string){
 const a=new Date(start+"T12:00:00Z"),b=new Date(end+"T12:00:00Z");
 const full=new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}).formatRange(a,b);
 const compact=new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",timeZone:"UTC"});
 // Intl may inject both years on a cross-year range; retain full years in the accessible label only.
 const short=a.getUTCFullYear()===b.getUTCFullYear()?compact.formatRange(a,b):compact.format(a)+" – "+compact.format(b);
 return {full,short};
}

/** Localized display zone or offset; exact IANA identity remains separate. */
export function displayTimeZone(locale:string,zone:string,instant:Date,style:"shortOffset"|"longGeneric"="shortOffset"){
 return new Intl.DateTimeFormat(locale,{timeZone:zone,timeZoneName:style,hour:"numeric"})
  .formatToParts(instant).find(part=>part.type==="timeZoneName")?.value??zone;
}
