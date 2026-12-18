import {createHash} from "node:crypto";
import {materialReplay,type MaterialPosition} from "@/lib/material-replay";

const id=/^[A-Za-z0-9]{8}$/;
export type VerifiedChapter={studyId:string;chapterId:string;chapterName:string;studyName:string;chapterNumber:number;sourceUrl:string;digest:string;pgn:string;positions:MaterialPosition[]};
export class StudyContentError extends Error {
 constructor(public code:string,message:string){super(message)}
}
function invalid(code:string):never{throw new StudyContentError(code,"Study export cannot be verified completely");}

/** Lichess exports one Event header per chapter. Ignore fake headers inside
 * PGN comments and quoted tag values. Keep the original PGN payload intact. */
export function splitStudyPgn(raw:string):string[]{
 if(Buffer.byteLength(raw,"utf8")>2*1024*1024)invalid("STUDY_TOO_LARGE");
 const starts:number[]=[];let comment=false,quoted=false,tag=false,semicolon=false,escaped=false,atLineStart=true;
 for(let i=0;i<raw.length;i++){
  const c=raw[i];
  if(c==="\n"){semicolon=false;atLineStart=true;continue;}
  if(semicolon)continue;
  if(comment){if(c==="}")comment=false;continue;}
  if(tag){
   if(escaped){escaped=false;continue;}
   if(quoted&&c==="\\"){escaped=true;continue;}
   if(c==='"'){quoted=!quoted;continue;}
   if(!quoted&&c==="]")tag=false;
   continue;
  }
  if(atLineStart&&/[ \t\r]/.test(c))continue;
  if(atLineStart&&c==="["&&/^\[Event\s+"/.test(raw.slice(i,i+16)))starts.push(i);
  atLineStart=false;
  if(c==="{")comment=true;
  else if(c===";")semicolon=true;
  else if(c==="[")tag=true;
 }
 if(comment||quoted||tag||starts.length<1||starts.length>64)invalid("INCOMPLETE_STUDY");
 if(raw.slice(0,starts[0]).trim().replace(/^\uFEFF/,"").trim())invalid("INCOMPLETE_STUDY");
 return starts.map((offset,i)=>raw.slice(offset,starts[i+1]??raw.length).trim());
}
function headerTags(pgn:string){
 const tags=new Map<string,string>();
 const header=pgn.match(/^(?:\s*\[[A-Za-z][A-Za-z0-9]*\s+"(?:[^"\\]|\\.)*"\]\s*)+/)?.[0]??"";
 for(const m of header.matchAll(/\[([A-Za-z][A-Za-z0-9]*)\s+"((?:[^"\\]|\\.)*)"\]/g)){
  if(tags.has(m[1]))invalid("INCOMPLETE_STUDY");
  tags.set(m[1],m[2].replace(/\\(["\\])/g,"$1"));
 }
 return tags;
}
export function verifiedStudyChapters(studyId:string,raw:string,selectedIds?:readonly string[]):VerifiedChapter[]{
 if(!id.test(studyId)||selectedIds?.some(x=>!id.test(x))||selectedIds&&new Set(selectedIds).size!==selectedIds.length)invalid("VALIDATION_ERROR");
 const seen=new Set<string>(),matches:VerifiedChapter[]=[];let totalReplayBytes=0;
 for(const [index,pgn] of splitStudyPgn(raw).entries()){
  const tags=headerTags(pgn),url=tags.get("ChapterURL")??"";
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
