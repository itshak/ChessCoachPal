import {describe,it,expect} from "vitest";
import {studyRecords,verifiedStudyChapters} from "./lichess-study-content";
const study="StUd1234";
const chapter=(id:string,moves:string)=>['[Event "Training"]','[StudyName "Training"]','[ChapterName "Chapter '+id+'"]','[ChapterURL "https://lichess.org/study/'+study+'/'+id+'"]','[Result "*"]',"",moves].join("\n");
describe("authenticated study export content",async()=>{
 it("keeps comments, alternatives, exact IDs and stable content digests",async()=>{
  const raw=chapter("Ch000001",'1. e4 {comment\n[Event "not a chapter"]\n} e5 (1... c5) *')+"\n\n"+chapter("Ch000002","1. d4 d5 *");
  expect(await studyRecords(raw)).toHaveLength(2);
  const [a,b]=await verifiedStudyChapters(study,raw);
  expect(a.chapterId).toBe("Ch000001");expect(b.chapterNumber).toBe(2);
  expect(a.positions[2].branches[0][1].label).toBe("1... c5");
  expect(a.pgn).toContain("not a chapter");
  expect((await verifiedStudyChapters(study,raw,["Ch000001"]))[0].digest).toBe(a.digest);
 });
 it("rejects duplicate, foreign, missing, illegal and malformed selected chapters",async()=>{
  const a=chapter("Ch000001","1. e4 *");
  await expect(verifiedStudyChapters(study,a+"\n\n"+a)).rejects.toThrow();
  await expect(verifiedStudyChapters("Else1234",a)).rejects.toThrow();
  await expect(verifiedStudyChapters(study,a,["Ch000002"])).rejects.toThrow();
  await expect(verifiedStudyChapters(study,chapter("Ch000001","1. Qa5 *"))).rejects.toThrow();
  await expect(verifiedStudyChapters(study,chapter("Ch000001","1. e4 {unclosed"))).rejects.toThrow();
 });
 it("accepts a position-only chapter and keeps selected imports independent of unsupported unselected variants",async()=>{
  const a=chapter("Ch000001","*"),b=chapter("Ch000002","1. Qa5 *");
  expect((await verifiedStudyChapters(study,a+"\n\n"+b,["Ch000001"]))[0].positions).toHaveLength(1);
 });
});
it("preserves UTF-8 source and rejects ambiguous chapter identity",async()=>{
 const pgn=chapter("Ch000001","1. e4 {שלום шахматы} *").replaceAll("\n","\r\n");
 const [first,second]=await studyRecords(pgn+"\r\n\r\n"+chapter("Ch000002","*"));
 expect(first.pgn).toBe(pgn);
 expect(second.tags.get("ChapterName")).toBe("Chapter Ch000002");
 await expect(studyRecords(pgn.replace("[Result", '[ChapterURL "other"]\n[Result'))).rejects.toThrow();
});
