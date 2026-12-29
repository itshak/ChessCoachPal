import { describe, expect, it } from "vitest";
import { reportCsv, reportText, reportPresentation, summarizeTeaching, validateReportRange } from "./coaching-report";

describe("deterministic coaching summaries", () => {
  const sessions = [
    { id: "group", starts_at: "2027-04-01T16:00:00Z", duration_minutes: 60, status: "completed",instructor_outcome:"worked",instructor_outcome_origin:"teacher_observed",actual_duration_minutes:60,actual_duration_origin:"teacher_observed" },
    { id: "private", starts_at: "2027-04-02T14:00:00Z", duration_minutes: 45, status: "cancelled" },
    { id: "outside", starts_at: "2027-04-03T14:00:00Z", duration_minutes: 30, status: "completed" },
  ];
  it("preserves combined sources in history without counting booked time, cancellation or attendance",()=>{
    const date="2027-04-01T12:00:00Z";
    const result=summarizeTeaching([{id:"source1",starts_at:date,duration_minutes:60,status:"superseded"},{id:"source2",starts_at:date,duration_minutes:60,status:"superseded"},{id:"effective",starts_at:date,duration_minutes:60,status:"scheduled"}],[{session_id:"source1",status:"unmarked"},{session_id:"source2",status:"unmarked"},{session_id:"effective",status:"unmarked"}],"2027-04-01","2027-04-01","UTC","en");
    expect(result).toMatchObject({sessions:1,cancelled:0,bookedMinutes:60,teachingMinutes:0,participants:1});
  });
  it("counts a four-person group once and attendance per learner", () => {
    const result = summarizeTeaching(sessions, [
      { session_id: "group", status: "present" },
      { session_id: "group", status: "present" },
      { session_id: "group", status: "absent" },
      { session_id: "group", status: "late" },
      { session_id: "private", status: "present" },
    ], "2027-04-01", "2027-04-02", "Asia/Jerusalem", "he");
    expect(result.teachingMinutes).toBe(60);
    expect(result.sessions).toBe(1);
    expect(result.cancelled).toBe(1);
    expect(result.participants).toBe(4);
    expect(result.attendance).toEqual({ present: 2, absent: 1, late: 1, excused: 0, unmarked: 0 });
    expect(reportCsv(result)).toContain('"דקות הוראה מתועדות","60"');
    expect(reportCsv(result)).toMatch(/^\uFEFF/);
    expect(reportText(result)).toContain("דקות הוראה מתועדות: 60");
    expect(reportCsv(result,"ru")).toContain('"Подтверждённые минуты преподавания","60"');
    expect(reportText(result,"ru")).toContain("Подтверждённые минуты преподавания: 60");
    expect(reportCsv(result,"en")).toContain('"Evidenced teaching minutes","60"');
  });
  it("separates original workplace locale and machine fields from requested output language", () => {
    const r=summarizeTeaching([sessions[0]],[
      {session_id:"group",status:"present"},
      {session_id:"group",status:"absent"}
    ],"2027-04-01","2027-04-02","Asia/Jerusalem","he");
    const before=JSON.stringify(r);
    const hebrew=reportPresentation(r);
    const russian=reportPresentation(r,"ru");
    const english=reportPresentation(r,"en");
    expect(hebrew).toMatchObject({outputLocale:"he",direction:"rtl",timezone:"Asia/Jerusalem"});
    expect(hebrew.metrics.find(x=>x.key==="teachingMinutes")?.label).toBe("דקות הוראה מתועדות");
    expect(russian).toMatchObject({outputLocale:"ru",direction:"ltr"});
    expect(russian.metrics.find(x=>x.key==="teachingMinutes")?.label).toBe("Подтверждённые минуты преподавания");
    expect(english.metrics.find(x=>x.key==="teachingMinutes")?.label).toBe("Evidenced teaching minutes");
    expect(russian.attendance.find(x=>x.status==="absent")?.value).toBe("1");
    expect(english.period).toMatch(/Apr/);
    expect(russian.period).not.toBe(english.period);
    expect(r.locale).toBe("he");
    expect(JSON.stringify(r)).toBe(before);
    expect(reportCsv(r,"ru")).toMatch(/^\uFEFF/);
    expect(reportCsv(r,"ru")).not.toContain("group");
    expect(reportText(r,"en")).toContain("Evidenced teaching minutes: 60");
  });
  it("uses the workplace's local day, not the server's UTC day", () => {
    const rows = [{ id: "late", starts_at: "2027-03-31T22:30:00Z", duration_minutes: 30, status: "scheduled" }];
    expect(summarizeTeaching(rows, [], "2027-04-01", "2027-04-01", "Asia/Jerusalem", "he").bookedMinutes).toBe(30);
    expect(summarizeTeaching(rows, [], "2027-04-01", "2027-04-01", "UTC", "en").teachingMinutes).toBe(0);
  });
  it("does not infer delivered work from attendance, completion or paid availability",()=>{
    const start="2027-04-01T12:00:00Z";
    const rows=[
      {id:"observed",starts_at:start,duration_minutes:60,status:"completed",instructor_outcome:"worked",instructor_outcome_origin:"teacher_observed",actual_duration_minutes:40,actual_duration_origin:"teacher_observed"},
      {id:"unknown",starts_at:start,duration_minutes:60,status:"completed"},
      {id:"available",starts_at:start,duration_minutes:60,status:"completed",instructor_outcome:"available",instructor_outcome_origin:"teacher_observed",actual_duration_minutes:60,actual_duration_origin:"teacher_observed"},
      {id:"unverified",starts_at:start,duration_minutes:60,status:"completed",instructor_outcome:"worked",instructor_outcome_origin:"restored_unverified",actual_duration_minutes:60,actual_duration_origin:"teacher_observed"},
      {id:"no-duration",starts_at:start,duration_minutes:60,status:"completed",instructor_outcome:"worked",instructor_outcome_origin:"teacher_observed"},
      {id:"scheduled",starts_at:start,duration_minutes:60,status:"scheduled"},
    ];
    const result=summarizeTeaching(rows,[{session_id:"unknown",status:"present"}],"2027-04-01","2027-04-01","UTC","en");
    expect(result).toMatchObject({bookedMinutes:360,teachingMinutes:40,unknownTeachingSessions:3});
    expect(result.attendance.present).toBe(1);
  });
  it("rejects invalid or oversized ranges", () => {
    expect(() => validateReportRange("2027-02-29", "2027-03-01")).toThrow();
    expect(() => validateReportRange("2027-04-02", "2027-04-01")).toThrow();
    expect(() => validateReportRange("2020-01-01", "2027-01-01")).toThrow();
  });
});
