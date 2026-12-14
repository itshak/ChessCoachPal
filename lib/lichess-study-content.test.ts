import {describe,it,expect} from "vitest";
import {splitStudyPgn,verifiedStudyChapters} from "./lichess-study-content";
const study="StUd1234";
const chapter=(id:string,moves:string)=>['[Event "Training"]','[StudyName "Training"]','[ChapterName "Chapter '+id+'"]','[ChapterURL "https://lichess.org/study/'+study+'/'+id+'"]','[Result "*"]',"",moves].join("\n");
describe("authenticated study export content",()=>{
 it("keeps comments, alternatives, exact IDs and stable content digests",()=>{
  const raw=chapter("Ch000001",'1. e4 {comment\n[Event "not a chapter"]\n} e5 (1... c5) *')+"\n\n"+chapter("Ch000002","1. d4 d5 *");
  expect(splitStudyPgn(raw)).toHaveLength(2);
  const [a,b]=verifiedStudyChapters(study,raw);
  expect(a.chapterId).toBe("Ch000001");expect(b.chapterNumber).toBe(2);
  expect(a.positions[2].branches[0][1].label).toBe("1... c5");
  expect(a.pgn).toContain("not a chapter");
  expect(verifiedStudyChapters(study,raw,["Ch000001"])[0].digest).toBe(a.digest);
 });
 it("rejects duplicate, foreign, missing, illegal and malformed selected chapters",()=>{
  const a=chapter("Ch000001","1. e4 *");
  expect(()=>verifiedStudyChapters(study,a+"\n\n"+a)).toThrow();
  expect(()=>verifiedStudyChapters("Else1234",a)).toThrow();
  expect(()=>verifiedStudyChapters(study,a,["Ch000002"])).toThrow();
  expect(()=>verifiedStudyChapters(study,chapter("Ch000001","1. Qa5 *"))).toThrow();
  expect(()=>verifiedStudyChapters(study,chapter("Ch000001","1. e4 {unclosed"))).toThrow();
 });
 it("accepts a position-only chapter and keeps selected imports independent of unsupported unselected variants",()=>{
  const a=chapter("Ch000001","*"),b=chapter("Ch000002","1. Qa5 *");
  expect(verifiedStudyChapters(study,a+"\n\n"+b,["Ch000001"])[0].positions).toHaveLength(1);
 });
});
