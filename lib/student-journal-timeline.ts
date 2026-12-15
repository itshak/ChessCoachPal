/** Source dates are civil dates; only compare actual instants when both entries supply one.
 * Date-only evidence must not acquire a fabricated time of day. */
export type JournalTimelineKey={id:string;kind:"lesson"|"material"|"progress"|"private";date:string;recordedAt?:string};
export function compareJournalTimeline(a:JournalTimelineKey,b:JournalTimelineKey):number {
 return b.date.localeCompare(a.date)||a.kind.localeCompare(b.kind)||
  (a.recordedAt&&b.recordedAt?Date.parse(b.recordedAt)-Date.parse(a.recordedAt):0)||
  a.id.localeCompare(b.id);
}
