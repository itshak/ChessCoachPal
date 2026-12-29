import {createHash} from "node:crypto";
import {materialReplay,type MaterialPosition} from "@/lib/material-replay";

const id=/^[A-Za-z0-9]{8}$/;
export type VerifiedChapter={studyId:string;chapterId:string;chapterName:string;studyName:string;chapterNumber:number;sourceUrl:string;digest:string;pgn:string;positions:MaterialPosition[]};
export class StudyContentError extends Error {
 constructor(public code:string,message:string){super(message)}
}
function invalid(code:string):never{throw new StudyContentError(code,"Study export cannot be verified completely");}

/** Keep exact provider bytes for the digest. PgnVault ranges are UTF-8 offsets.
 * Search can inspect larger studies than the 64 chapter import limit. */
export async function studyRecords(raw:string,limit=64){
 if(Buffer.byteLength(raw,"utf8")>2*1024*1024)invalid("STUDY_TOO_LARGE");
 const {initialize,split,headers}=await import("pgnvault");
 await initialize();
 try{
  const {records,coverage,trailingGap}=split(raw);
  if(!records.length||records.length>limit||coverage.errorRecords||coverage.incompleteRecords||coverage.diagnosticCount)
   invalid("INCOMPLETE_STUDY");
  const bytes=Buffer.from(raw);
  const gapHasContent=({start,end}:{start:number;end:number})=>bytes.subarray(start,end).toString().trim().length>0;
  if(gapHasContent(trailingGap))invalid("INCOMPLETE_STUDY");
  return records.map(record=>{
   if(record.status!=="terminated"||gapHasContent(record.precedingGap))invalid("INCOMPLETE_STUDY");
   const inspected=headers(record.text);
   if(inspected.diagnostics.length||inspected.tags[0]?.name!=="Event")invalid("INCOMPLETE_STUDY");
   const tags=new Map<string,string>();
   for(const {name,value} of inspected.tags){
    if(tags.has(name))invalid("INCOMPLETE_STUDY");
    tags.set(name,value);
   }
   return {pgn:record.text,tags};
  });
 }catch{invalid("INCOMPLETE_STUDY")}
}
export async function verifiedStudyChapters(studyId:string,raw:string,selectedIds?:readonly string[]):Promise<VerifiedChapter[]>{
 if(!id.test(studyId)||selectedIds?.some(x=>!id.test(x))||selectedIds&&new Set(selectedIds).size!==selectedIds.length)invalid("VALIDATION_ERROR");
 const seen=new Set<string>(),matches:VerifiedChapter[]=[];let totalReplayBytes=0;
 for(const [index,{pgn,tags}] of (await studyRecords(raw)).entries()){
  const url=tags.get("ChapterURL")??"";
  const match=/^https:\/\/lichess\.org\/study\/([A-Za-z0-9]{8})\/([A-Za-z0-9]{8})$/.exec(url);
  if(!match||match[1]!==studyId||seen.has(match[2]))invalid("CHAPTER_ID_UNVERIFIED");
  const chapterId=match[2];seen.add(chapterId);
  if(selectedIds&&!selectedIds.includes(chapterId))continue;
  const chapterName=tags.get("ChapterName")?.trim(),studyName=tags.get("StudyName")?.trim();
  if(!chapterName||chapterName.length>160||!studyName||studyName.length>300||Buffer.byteLength(pgn,"utf8")>150000)invalid("UNSUPPORTED_CHAPTER");
  let positions:MaterialPosition[];
  try{positions=materialReplay(undefined,pgn)}catch{invalid("UNSUPPORTED_CHAPTER")}
  const replayBytes=Buffer.byteLength(JSON.stringify(positions),"utf8");totalReplayBytes+=replayBytes;
  if(replayBytes>2*1024*1024||totalReplayBytes>8*1024*1024)invalid("STUDY_TOO_LARGE");
  matches.push({studyId,chapterId,chapterName,studyName,chapterNumber:index+1,sourceUrl:url,digest:createHash("sha256").update(pgn,"utf8").digest("hex"),pgn,positions});
 }
 if(!matches.length||selectedIds&&selectedIds.length!==matches.length)invalid("NOT_FOUND");
 return matches;
}
